import { Request, Response, NextFunction } from 'express';
import { MissionModel } from '../models/Mission';
import { ModelAssetModel } from '../models/ModelAsset';
import { SimulationModel } from '../models/Simulation';
import { TelemetryModel } from '../models/Telemetry';
import { AppError } from '../utils/errors';
import { logActivity } from '../services/activityService';
import {
  startSimulationRun,
  pauseSimulationRun,
  resumeSimulationRun,
  stopSimulationRun
} from '../services/simulationRunner';

export async function createSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { missionId, configOverride } = req.body as {
      missionId: string;
      configOverride?: Record<string, unknown>;
    };
    const mission = await MissionModel.findById(missionId);
    if (!mission) throw new AppError('Mission not found.', 404);

    // Merge saved mission config, linked model engineering params, and per-run Lander Config
    // without mutating the saved mission or CAD revision records.
    const snapshot: Record<string, unknown> = { ...mission.toObject().config };
    if (mission.modelRef) {
      const model = await ModelAssetModel.findById(mission.modelRef).select('engineeringParams');
      const ep = model?.engineeringParams;
      if (ep) {
        snapshot.bodyHeight = ep.bodyHeight;
        snapshot.bodyWidth = ep.bodyWidth;
        snapshot.legLength = ep.legLength;
        snapshot.legSpread = ep.legSpread;
        snapshot.footpadDiameter = ep.footpadDiameter;
        snapshot.groundClearance = ep.groundClearance;
        snapshot.comHeight = ep.comHeight;
        snapshot.springStiffness = snapshot.springStiffness ?? ep.springStiffness;
        snapshot.dampingCoefficient = snapshot.dampingCoefficient ?? ep.dampingCoefficient;
        snapshot.maxCompression = snapshot.maxCompression ?? ep.maxCompression;
        snapshot.surfaceStiffnessFactor = snapshot.surfaceStiffnessFactor ?? ep.surfaceStiffnessFactor;
      }
    }
    if (configOverride) {
      Object.assign(snapshot, configOverride);
    }

    if (snapshot.simulationMode === 'Touchdown Test') {
      const totalMass = typeof snapshot.totalMass === 'number'
        ? snapshot.totalMass
        : Number(snapshot.dryMass) + Number(snapshot.initialFuelMass);
      snapshot.dryMass = totalMass;
      snapshot.initialFuelMass = 0;
      snapshot.initialAltitude = 0.05;
      snapshot.initialDescentVelocity = Math.max(0, Number(snapshot.verticalTouchdownSpeed ?? 0));
      snapshot.surfaceSlope = Number(snapshot.surfaceSlope ?? 0);
      snapshot.horizontalDrift = Number(snapshot.horizontalDrift ?? 0);
      snapshot.duration = Math.max(20, Number(snapshot.duration ?? 30));
    }

    const simulation = await SimulationModel.create({
      missionRef: mission._id,
      userRef: req.user!.sub,
      missionName: mission.name,
      configSnapshot: snapshot,
      status: 'Created',
      landingOutcome: 'Pending',
      metrics: {
        duration: 0,
        touchdownVelocity: null,
        maxDescentSpeed: Number(snapshot.initialDescentVelocity ?? 0),
        maxAccelerationMagnitude: 0,
        fuelConsumed: 0,
        fuelRemaining: Number(snapshot.initialFuelMass ?? 0),
        finalAltitude: Number(snapshot.initialAltitude ?? 0),
        finalMass: Number(snapshot.dryMass) + Number(snapshot.initialFuelMass)
      }
    });

    await logActivity(req.user!.sub, 'SIMULATION_CREATED', 'Simulation', String(simulation._id), mission.name);
    res.status(201).json({ success: true, data: { simulation } });
  } catch (err) {
    next(err);
  }
}

export async function startSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sim = await SimulationModel.findById(req.params.id);
    if (!sim) throw new AppError('Simulation not found.', 404);

    if (sim.status === 'Completed') {
      throw new AppError('Simulation has already completed. Create a new run to simulate again.', 409);
    }

    const initialThrottle = typeof req.body?.initialThrottle === 'number' ? req.body.initialThrottle : 0.6;
    const state = await startSimulationRun(
      String(sim._id),
      String(sim.missionRef),
      sim.configSnapshot,
      initialThrottle
    );

    await logActivity(req.user!.sub, 'SIMULATION_STARTED', 'Simulation', String(sim._id), sim.missionName);
    res.status(200).json({ success: true, data: { simulationId: String(sim._id), state } });
  } catch (err) {
    next(err);
  }
}

export async function pauseSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const state = await pauseSimulationRun(req.params.id);
    if (!state) throw new AppError('No active running simulation found for this ID.', 404);
    res.status(200).json({ success: true, data: { state } });
  } catch (err) {
    next(err);
  }
}

export async function resumeSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const state = await resumeSimulationRun(req.params.id);
    res.status(200).json({ success: true, data: { state } });
  } catch (err) {
    next(new AppError((err as Error).message, 404));
  }
}

export async function stopSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const stopped = await stopSimulationRun(req.params.id);
    if (!stopped) throw new AppError('No active simulation found for this ID.', 404);
    await logActivity(req.user!.sub, 'SIMULATION_STOPPED', 'Simulation', req.params.id, 'Stopped by operator');
    res.status(200).json({ success: true, message: 'Simulation stopped.' });
  } catch (err) {
    next(err);
  }
}

export async function listSimulations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { outcome, search, from, to, page = '1', limit = '25' } = req.query as Record<string, string>;
    const filter: Record<string, unknown> = {};

    if (outcome && outcome !== 'All') {
      filter.landingOutcome = outcome;
    }
    if (search) {
      filter.missionName = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }
    if (from || to) {
      const createdAt: Record<string, Date> = {};
      if (from) createdAt.$gte = new Date(from);
      if (to) createdAt.$lte = new Date(to);
      filter.createdAt = createdAt;
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 25));

    const [simulations, total] = await Promise.all([
      SimulationModel.find(filter)
        .populate('userRef', 'name email role')
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      SimulationModel.countDocuments(filter)
    ]);

    res.status(200).json({
      success: true,
      data: {
        simulations,
        pagination: { page: pageNum, limit: limitNum, total, pages: Math.ceil(total / limitNum) }
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function getSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const simulation = await SimulationModel.findById(req.params.id).populate('userRef', 'name email role');
    if (!simulation) throw new AppError('Simulation not found.', 404);
    res.status(200).json({ success: true, data: { simulation } });
  } catch (err) {
    next(err);
  }
}

export async function getSimulationTelemetry(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sim = await SimulationModel.findById(req.params.id).select('_id');
    if (!sim) throw new AppError('Simulation not found.', 404);

    const telemetry = await TelemetryModel.find({ simulationRef: sim._id })
      .sort({ sequence: 1 })
      .limit(5000);

    res.status(200).json({ success: true, data: { telemetry } });
  } catch (err) {
    next(err);
  }
}

export async function deleteSimulation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sim = await SimulationModel.findById(req.params.id);
    if (!sim) throw new AppError('Simulation not found.', 404);

    if (req.user!.role !== 'Administrator' && String(sim.userRef) !== req.user!.sub) {
      throw new AppError('Insufficient permission to delete this simulation record.', 403);
    }

    await TelemetryModel.deleteMany({ simulationRef: sim._id });
    await sim.deleteOne();
    await logActivity(req.user!.sub, 'SIMULATION_DELETED', 'Simulation', String(sim._id), sim.missionName);
    res.status(200).json({ success: true, message: 'Simulation and telemetry deleted.' });
  } catch (err) {
    next(err);
  }
}
