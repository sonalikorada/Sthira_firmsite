import multer from 'multer';
import path from 'path';
import crypto from 'crypto';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

const ALLOWED_EXTENSIONS = new Set(['.glb', '.gltf', '.stl', '.step', '.stp']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, env.modelsUploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const base = path
      .basename(file.originalname, ext)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 48);
    const id = crypto.randomBytes(6).toString('hex');
    cb(null, `${base || 'model'}-${Date.now()}-${id}${ext}`);
  }
});

export const modelUpload = multer({
  storage,
  limits: {
    fileSize: env.uploadMaxBytes,
    files: 1
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(ext)) {
      cb(new AppError(`Unsupported file type "${ext}". Allowed: GLB, GLTF, STL, STEP, STP.`, 400));
      return;
    }
    cb(null, true);
  }
});
