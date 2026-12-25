import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { ModelAssetModel, ModelFileType, DEFAULT_LANDER_PARAMS } from '../models/ModelAsset';
import { AppError } from '../utils/errors';
import { logActivity } from '../services/activityService';

function extToModelType(filename: string): ModelFileType {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.glb') return 'GLB';
  if (ext === '.gltf') return 'GLTF';
  if (ext === '.stl') return 'STL';
  return 'STEP';
}

export async function listModels(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const models = await ModelAssetModel.find()
      .populate('uploadedBy', 'name email role')
      .sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: { models } });
  } catch (err) {
    next(err);
  }
}

export async function getModel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const model = await ModelAssetModel.findById(req.params.id).populate('uploadedBy', 'name email role');
    if (!model) throw new AppError('Model asset not found.', 404);
    res.status(200).json({ success: true, data: { model } });
  } catch (err) {
    next(err);
  }
}

export async function uploadModel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.file) {
      throw new AppError('No model file received. Provide field "file".', 400);
    }

    const fileType = extToModelType(req.file.originalname);
    const modelName = String(req.body.modelName || path.basename(req.file.originalname, path.extname(req.file.originalname))).trim();
    const description = String(req.body.description || '').trim();
    const version = String(req.body.version || '1.0.0').trim();

    const asset = await ModelAssetModel.create({
      modelName,
      description,
      filePath: req.file.path,
      originalFileName: req.file.originalname,
      fileType,
      fileSize: req.file.size,
      version,
      uploadedBy: req.user!.sub
    });

    await logActivity(req.user!.sub, 'MODEL_UPLOADED', 'Model', String(asset._id), `${asset.modelName} (${fileType})`);
    res.status(201).json({ success: true, data: { model: asset } });
  } catch (err) {
    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlink(req.file.path, () => undefined);
    }
    next(err);
  }
}

const MODEL_MIME_TYPES: Record<ModelFileType, string> = {
  GLB: 'model/gltf-binary',
  GLTF: 'model/gltf+json',
  STL: 'model/stl',
  STEP: 'application/step'
};

function sanitizeHeaderFilename(name: string): string {
  return name.replace(/[\r\n"]/g, '_');
}

export async function downloadModel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const model = await ModelAssetModel.findById(req.params.id);
    if (!model) throw new AppError('Model asset not found.', 404);

    const resolvedPath = path.resolve(model.filePath);
    if (!fs.existsSync(resolvedPath)) {
      throw new AppError('Stored model file is missing from server storage.', 404);
    }

    const mimeType = MODEL_MIME_TYPES[model.fileType] || 'application/octet-stream';
    const safeName = sanitizeHeaderFilename(model.originalFileName || path.basename(resolvedPath));
    const isInline = req.query.inline === '1' || req.query.inline === 'true';

    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
    res.setHeader('Cache-Control', 'private, no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    res.sendFile(resolvedPath, (err) => {
      if (err && !res.headersSent) {
        next(err);
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function createModelRevision(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const source = await ModelAssetModel.findById(req.params.id);
    if (!source) throw new AppError('Base model asset not found.', 404);

    // Creates a separate revision record in MongoDB referencing the same stored GLB/CAD file
    // without modifying or deleting the original record or asset binary.
    const revision = await ModelAssetModel.create({
      modelName: req.body.modelName,
      description: req.body.description || source.description,
      revisionNote: req.body.revisionNote || '',
      filePath: source.filePath,
      originalFileName: source.originalFileName,
      fileType: source.fileType,
      fileSize: source.fileSize,
      version: req.body.version,
      parentModelRef: source.parentModelRef || source._id,
      engineeringParams: {
        ...DEFAULT_LANDER_PARAMS,
        ...req.body.engineeringParams
      },
      uploadedBy: req.user!.sub
    });

    await logActivity(
      req.user!.sub,
      'MODEL_REVISION_CREATED',
      'Model',
      String(revision._id),
      `${revision.modelName} v${revision.version}`
    );

    res.status(201).json({ success: true, data: { model: revision } });
  } catch (err) {
    next(err);
  }
}

export async function deleteModel(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const model = await ModelAssetModel.findById(req.params.id);
    if (!model) throw new AppError('Model asset not found.', 404);

    if (req.user!.role !== 'Administrator' && String(model.uploadedBy) !== req.user!.sub) {
      throw new AppError('You do not have permission to delete this model.', 403);
    }

    // Only unlink file from disk if no other revision document references the same filePath
    const refCount = await ModelAssetModel.countDocuments({ filePath: model.filePath, _id: { $ne: model._id } });
    if (refCount === 0 && fs.existsSync(model.filePath)) {
      fs.unlink(model.filePath, () => undefined);
    }

    await model.deleteOne();
    await logActivity(req.user!.sub, 'MODEL_DELETED', 'Model', String(model._id), model.modelName);
    res.status(200).json({ success: true, message: 'Model deleted.' });
  } catch (err) {
    next(err);
  }
}
