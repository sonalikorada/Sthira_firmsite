import { Request, Response, NextFunction } from 'express';
import { MissionModel } from '../models/Mission';
import { AppError } from '../utils/errors';
import { logActivity } from '../services/activityService';
import { validatePhysicsConfig } from '../simulation/physicsEngine';

export async function listMissions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const missions = await MissionModel.find()
      .populate('owner', 'name email role')
      .populate('modelRef', 'modelName fileType version')
      .sort({ createdAt: -1 })
      .limit(100);

    res.status(200).json({ success: true, data: { missions } });
  } catch (err) {
    next(err);
  }
}

export async function getMission(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mission = await MissionModel.findById(req.params.id)
      .populate('owner', 'name email role')
      .populate('modelRef', 'modelName fileType version originalFileName');
    if (!mission) throw new AppError('Mission not found.', 404);
    res.status(200).json({ success: true, data: { mission } });
  } catch (err) {
    next(err);
  }
}

export async function createMission(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    validatePhysicsConfig(req.body.config);
    const mission = await MissionModel.create({
      name: req.body.name,
      description: req.body.description ?? '',
      modelRef: req.body.modelRef || null,
      status: req.body.status ?? 'Ready',
      config: req.body.config,
      owner: req.user!.sub
    });

    await logActivity(req.user!.sub, 'MISSION_CREATED', 'Mission', String(mission._id), mission.name);
    res.status(201).json({ success: true, data: { mission } });
  } catch (err) {
    if (err instanceof Error && !('statusCode' in err)) {
      next(new AppError(err.message, 400));
      return;
    }
    next(err);
  }
}

export async function updateMission(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mission = await MissionModel.findById(req.params.id);
    if (!mission) throw new AppError('Mission not found.', 404);

    if (req.user!.role !== 'Administrator' && String(mission.owner) !== req.user!.sub) {
      throw new AppError('You do not have permission to edit this mission.', 403);
    }

    if (req.body.config) {
      const mergedConfig = { ...mission.config, ...req.body.config };
      validatePhysicsConfig(mergedConfig);
      mission.config = mergedConfig;
    }
    if (req.body.name !== undefined) mission.name = req.body.name;
    if (req.body.description !== undefined) mission.description = req.body.description;
    if (req.body.status !== undefined) mission.status = req.body.status;
    if (req.body.modelRef !== undefined) mission.modelRef = req.body.modelRef || null;

    await mission.save();
    await logActivity(req.user!.sub, 'MISSION_UPDATED', 'Mission', String(mission._id), mission.name);
    res.status(200).json({ success: true, data: { mission } });
  } catch (err) {
    if (err instanceof Error && !('statusCode' in err)) {
      next(new AppError(err.message, 400));
      return;
    }
    next(err);
  }
}

export async function deleteMission(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mission = await MissionModel.findById(req.params.id);
    if (!mission) throw new AppError('Mission not found.', 404);

    if (req.user!.role !== 'Administrator' && String(mission.owner) !== req.user!.sub) {
      throw new AppError('You do not have permission to delete this mission.', 403);
    }

    await mission.deleteOne();
    await logActivity(req.user!.sub, 'MISSION_DELETED', 'Mission', String(mission._id), mission.name);
    res.status(200).json({ success: true, message: 'Mission deleted.' });
  } catch (err) {
    next(err);
  }
}
