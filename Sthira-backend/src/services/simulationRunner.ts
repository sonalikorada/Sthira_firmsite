import { Server as SocketServer } from 'socket.io';
import { SimulationModel, ISimulationEvent } from '../models/Simulation';
import { TelemetryModel } from '../models/Telemetry';
import { ISimulationConfig } from '../models/Mission';
import {
  PhysicsState,
  createInitialPhysicsState,
  stepPhysics
} from '../simulation/physicsEngine';

interface TelemetryBatchItem {
  simulationRef: string;
  sequence: number;
  simTime: number;
  altitude: number;
  velocity: number;
  acceleration: number;
  thrust: number;
  throttle: number;
  fuel: number;
  mass: number;
  suspensionCompression: number;
  groundReactionForce: number;
  reboundHeight: number;
  impactEnergy: number;
  energyDissipated: number;
  phase: string;
  bottomedOut: boolean;
  maxSuspensionCompression: number;
  peakGroundReactionForce: number;
  maxReboundHeight: number;
  firstBounceHeight: number;
  bounceCount: number;
  settlingTime: number | null;
  touchdownVelocity: number | null;
  horizontalPosition: number;
  horizontalVelocity: number;
  rollAngle: number;
  supportMargin: number;
  tippingRisk: string;
  contactLegs: number;
}

interface ActiveRun {
  simId: string;
  missionId: string;
  config: ISimulationConfig;
  state: PhysicsState;
  throttle: number;
  speedMultiplier: number;
  simTimeAccumulator: number;
  paused: boolean;
  sequence: number;
  lastPersistAt: number;
  batch: TelemetryBatchItem[];
  events: ISimulationEvent[];
  timer: NodeJS.Timeout | null;
  fuelWarned: boolean;
  lowAltWarned: boolean;
  contactLogged: boolean;
  reboundLoggedCount: number;
  bottomedOutLogged: boolean;
}

const activeRuns = new Map<string, ActiveRun>();
let ioInstance: SocketServer | null = null;

export function attachSocketServer(io: SocketServer): void {
  ioInstance = io;
}

function roomForMission(missionId: string): string {
  return `mission:${missionId}`;
}

function emitTelemetry(run: ActiveRun): void {
  if (!ioInstance) return;
  ioInstance.to(roomForMission(run.missionId)).emit('telemetry', {
    simulationId: run.simId,
    missionId: run.missionId,
    sequence: run.sequence,
    simTime: run.state.simTime,
    altitude: run.state.altitude,
    velocity: run.state.velocity,
    acceleration: run.state.acceleration,
    thrust: run.state.thrust,
    throttle: run.state.throttle,
    fuel: run.state.fuel,
    mass: run.state.mass,
    landed: run.state.landed,
    hasContacted: run.state.hasContacted,
    fuelDepleted: run.state.fuelDepleted,
    outcome: run.state.outcome,
    phase: run.state.phase,
    touchdownVelocity: run.state.touchdownVelocity,
    impactVelocity: run.state.impactVelocity,
    impactEnergy: run.state.impactEnergy,
    suspensionCompression: run.state.suspensionCompression,
    maxSuspensionCompression: run.state.maxSuspensionCompression,
    groundReactionForce: run.state.groundReactionForce,
    peakGroundReactionForce: run.state.peakGroundReactionForce,
    reboundHeight: run.state.reboundHeight,
    maxReboundHeight: run.state.maxReboundHeight,
    bounceCount: run.state.bounceCount,
    settlingTime: run.state.settlingTime,
    peakContactAcceleration: run.state.peakContactAcceleration,
    energyDissipated: run.state.energyDissipated,
    bottomedOut: run.state.bottomedOut,
    firstBounceHeight: run.state.firstBounceHeight ?? 0,
    horizontalPosition: run.state.horizontalPosition ?? 0,
    horizontalVelocity: run.state.horizontalVelocity ?? 0,
    rollAngle: run.state.rollAngle ?? 0,
    supportMargin: run.state.supportMargin ?? 0,
    tippingRisk: run.state.tippingRisk ?? 'Low',
    contactLegs: run.state.contactLegs ?? 0,
    status: run.paused ? 'Paused' : run.state.settled ? 'Completed' : 'Running',
    isSimulated: true
  });
}

function pushEvent(run: ActiveRun, level: ISimulationEvent['level'], message: string): void {
  const ev: ISimulationEvent = {
    simTime: Number(run.state.simTime.toFixed(2)),
    level,
    message
  };
  run.events.push(ev);
  if (ioInstance) {
    ioInstance.to(roomForMission(run.missionId)).emit('simulation:event', {
      simulationId: run.simId,
      event: ev
    });
  }
}

async function flushBatch(run: ActiveRun): Promise<void> {
  if (run.batch.length === 0) return;
  const items = run.batch.splice(0, run.batch.length);
  try {
    await TelemetryModel.insertMany(items, { ordered: false });
  } catch (err) {
    console.warn('[sim] Telemetry batch insert warning:', err);
  }
}

function sampleState(run: ActiveRun): void {
  run.sequence += 1;
  run.batch.push({
    simulationRef: run.simId,
    sequence: run.sequence,
    simTime: run.state.simTime,
    altitude: run.state.altitude,
    velocity: run.state.velocity,
    acceleration: run.state.acceleration,
    thrust: run.state.thrust,
    throttle: run.state.throttle,
    fuel: run.state.fuel,
    mass: run.state.mass,
    suspensionCompression: run.state.suspensionCompression,
    groundReactionForce: run.state.groundReactionForce,
    reboundHeight: run.state.reboundHeight,
    impactEnergy: run.state.impactEnergy ?? 0,
    energyDissipated: run.state.energyDissipated,
    phase: run.state.phase,
    bottomedOut: run.state.bottomedOut,
    maxSuspensionCompression: run.state.maxSuspensionCompression,
    peakGroundReactionForce: run.state.peakGroundReactionForce,
    maxReboundHeight: run.state.maxReboundHeight,
    firstBounceHeight: run.state.firstBounceHeight ?? 0,
    bounceCount: run.state.bounceCount,
    settlingTime: run.state.settlingTime ?? null,
    touchdownVelocity: run.state.touchdownVelocity ?? null,
    horizontalPosition: run.state.horizontalPosition ?? 0,
    horizontalVelocity: run.state.horizontalVelocity ?? 0,
    rollAngle: run.state.rollAngle ?? 0,
    supportMargin: run.state.supportMargin ?? 0,
    tippingRisk: run.state.tippingRisk ?? 'Low',
    contactLegs: run.state.contactLegs ?? 0
  });
}

async function finalizeRun(
  run: ActiveRun,
  finalStatus: 'Completed' | 'Stopped',
  outcomeOverride?: 'Aborted'
): Promise<void> {
  if (run.timer) {
    clearInterval(run.timer);
    run.timer = null;
  }
  activeRuns.delete(run.simId);

  sampleState(run);
  await flushBatch(run);

  const outcome = outcomeOverride ?? run.state.outcome;
  await SimulationModel.findByIdAndUpdate(run.simId, {
    status: finalStatus,
    endTime: new Date(),
    landingOutcome: outcome === 'Pending' ? 'Aborted' : outcome,
    events: run.events,
    metrics: {
      duration: run.state.simTime,
      touchdownVelocity: run.state.touchdownVelocity,
      maxDescentSpeed: run.state.maxDescentSpeed,
      maxAccelerationMagnitude: run.state.maxAccelerationMagnitude,
      fuelConsumed: run.state.fuelConsumed,
      fuelRemaining: run.state.fuel,
      finalAltitude: run.state.altitude,
      finalMass: run.state.mass,
      impactVelocity: run.state.impactVelocity,
      impactEnergy: run.state.impactEnergy,
      maxSuspensionCompression: run.state.maxSuspensionCompression,
      peakGroundReactionForce: run.state.peakGroundReactionForce,
      maxReboundHeight: run.state.maxReboundHeight,
      bounceCount: run.state.bounceCount,
      settlingTime: run.state.settlingTime,
      peakContactAcceleration: run.state.peakContactAcceleration,
      energyDissipated: run.state.energyDissipated,
      bottomedOut: run.state.bottomedOut,
      finalPhase: run.state.phase,
      firstBounceHeight: run.state.firstBounceHeight ?? 0,
      horizontalPosition: run.state.horizontalPosition ?? 0,
      horizontalVelocity: run.state.horizontalVelocity ?? 0,
      rollAngle: run.state.rollAngle ?? 0,
      maxRollAngle: run.state.maxRollAngle ?? 0,
      supportMargin: run.state.supportMargin ?? 0,
      tippingRisk: run.state.tippingRisk ?? 'Low',
      contactLegs: run.state.contactLegs ?? 0
    }
  });

  emitTelemetry(run);
  if (ioInstance) {
    ioInstance.to(roomForMission(run.missionId)).emit('simulation:completed', {
      simulationId: run.simId,
      status: finalStatus,
      landingOutcome: outcome === 'Pending' ? 'Aborted' : outcome,
      touchdownVelocity: run.state.touchdownVelocity,
      impactEnergy: run.state.impactEnergy,
      maxSuspensionCompression: run.state.maxSuspensionCompression,
      bounceCount: run.state.bounceCount,
      settlingTime: run.state.settlingTime,
      bottomedOut: run.state.bottomedOut,
      firstBounceHeight: run.state.firstBounceHeight ?? 0,
      peakGroundReactionForce: run.state.peakGroundReactionForce,
      tippingRisk: run.state.tippingRisk ?? 'Low'
    });
  }
}

function startLoop(run: ActiveRun): void {
  if (run.timer) clearInterval(run.timer);

  const REAL_TICK_MS = 50;
  run.timer = setInterval(async () => {
    if (run.paused) return;

    const stepDt = run.config.timeStep;
    run.simTimeAccumulator += (REAL_TICK_MS / 1000) * run.speedMultiplier;

    let stepsRun = 0;
    const MAX_STEPS_PER_TICK = 40;
    while (run.simTimeAccumulator >= stepDt && stepsRun < MAX_STEPS_PER_TICK) {
      run.simTimeAccumulator -= stepDt;
      stepsRun += 1;
      run.state = stepPhysics(run.state, run.config, run.throttle, stepDt);

      if (!run.fuelWarned && run.state.fuelDepleted) {
        run.fuelWarned = true;
        pushEvent(run, 'warn', 'Propellant exhausted — thrust disabled (free fall).');
      }

      if (!run.lowAltWarned && run.state.altitude <= 25 && !run.state.hasContacted) {
        run.lowAltWarned = true;
        pushEvent(run, 'info', 'Terminal descent zone reached (altitude <= 25 m).');
      }

      if (!run.contactLogged && run.state.hasContacted) {
        run.contactLogged = true;
        pushEvent(
          run,
          run.state.outcome === 'Nominal' ? 'ok' : run.state.outcome === 'Caution' ? 'warn' : 'crit',
          `Initial ground contact at ${run.state.impactVelocity?.toFixed(2)} m/s (Impact energy: ${((run.state.impactEnergy ?? 0) / 1000).toFixed(2)} kJ). Engine shutdown executed.`
        );
      }

      if (run.state.bounceCount > run.reboundLoggedCount) {
        run.reboundLoggedCount = run.state.bounceCount;
        pushEvent(run, 'warn', `Rebound #${run.state.bounceCount} detected (contact lost after compression).`);
      }

      if (!run.bottomedOutLogged && run.state.bottomedOut) {
        run.bottomedOutLogged = true;
        pushEvent(
          run,
          'crit',
          `Suspension bottomed out (compression ${run.state.maxSuspensionCompression.toFixed(3)} m exceeded stroke limit).`
        );
      }

      if (run.state.settled) {
        const sev = run.state.outcome === 'Nominal' ? 'ok' : run.state.outcome === 'Caution' ? 'warn' : 'crit';
        pushEvent(
          run,
          sev,
          `Settled landing — Outcome: ${run.state.outcome} | Bounces: ${run.state.bounceCount} | Max compression: ${run.state.maxSuspensionCompression.toFixed(3)} m | Settling time: ${run.state.settlingTime?.toFixed(2)} s.`
        );
        await finalizeRun(run, 'Completed');
        return;
      }

      if (run.state.simTime >= run.config.duration) {
        pushEvent(run, 'warn', `Simulation duration limit (${run.config.duration} s) reached.`);
        await finalizeRun(run, 'Stopped', run.state.hasContacted ? undefined : 'Aborted');
        return;
      }
    }

    if (stepsRun === 0) return;

    sampleState(run);
    emitTelemetry(run);

    if (run.batch.length >= 20 || Date.now() - run.lastPersistAt > 1000) {
      run.lastPersistAt = Date.now();
      await flushBatch(run);
    }
  }, REAL_TICK_MS);
}

export async function startSimulationRun(
  simId: string,
  missionId: string,
  config: ISimulationConfig,
  initialThrottle = 0.6
): Promise<PhysicsState> {
  const existing = activeRuns.get(simId);
  if (existing && existing.paused) {
    return resumeSimulationRun(simId);
  }
  if (existing) {
    return existing.state;
  }

  const initialState = createInitialPhysicsState(config, initialThrottle);
  const run: ActiveRun = {
    simId,
    missionId,
    config,
    state: initialState,
    throttle: Math.max(0, Math.min(1, initialThrottle)),
    speedMultiplier: 1,
    simTimeAccumulator: 0,
    paused: false,
    sequence: 0,
    lastPersistAt: Date.now(),
    batch: [],
    events: [],
    timer: null,
    fuelWarned: initialState.fuelDepleted,
    lowAltWarned: initialState.altitude <= 25,
    contactLogged: false,
    reboundLoggedCount: 0,
    bottomedOutLogged: false
  };

  activeRuns.set(simId, run);
  await SimulationModel.findByIdAndUpdate(simId, {
    status: 'Running',
    startTime: new Date(),
    landingOutcome: 'Pending'
  });

  pushEvent(
    run,
    'info',
    `Simulation started: h0=${config.initialAltitude} m, v0=${config.initialDescentVelocity} m/s, throttle=${(initialThrottle * 100).toFixed(1)}%, g=${config.lunarGravity} m/s².`
  );
  sampleState(run);
  emitTelemetry(run);
  startLoop(run);
  return run.state;
}

export async function pauseSimulationRun(simId: string): Promise<PhysicsState | null> {
  const run = activeRuns.get(simId);
  if (!run) return null;
  run.paused = true;
  pushEvent(run, 'warn', `Simulation paused at h=${run.state.altitude.toFixed(2)} m (${run.state.phase}).`);
  await flushBatch(run);
  await SimulationModel.findByIdAndUpdate(simId, { status: 'Paused', events: run.events });
  emitTelemetry(run);
  return run.state;
}

export async function resumeSimulationRun(simId: string): Promise<PhysicsState> {
  const run = activeRuns.get(simId);
  if (!run) {
    throw new Error('Active simulation session not found in memory.');
  }
  run.paused = false;
  pushEvent(run, 'info', 'Simulation resumed.');
  await SimulationModel.findByIdAndUpdate(simId, { status: 'Running' });
  emitTelemetry(run);
  return run.state;
}

export async function stopSimulationRun(simId: string): Promise<boolean> {
  const run = activeRuns.get(simId);
  if (!run) return false;
  pushEvent(run, 'warn', 'Simulation stopped by operator.');
  await finalizeRun(run, 'Stopped', run.state.hasContacted ? undefined : 'Aborted');
  return true;
}

export function setSimulationThrottle(simId: string, throttle: number): boolean {
  const run = activeRuns.get(simId);
  if (!run) return false;
  run.throttle = Math.max(0, Math.min(1, throttle));
  return true;
}

export function setSimulationSpeed(simId: string, speed: number): boolean {
  const run = activeRuns.get(simId);
  if (!run) return false;
  run.speedMultiplier = Math.max(0.25, Math.min(10, speed));
  return true;
}

export function getActiveSimulationState(simId: string): PhysicsState | null {
  return activeRuns.get(simId)?.state ?? null;
}

export function stopAllSimulations(): void {
  for (const run of activeRuns.values()) {
    if (run.timer) clearInterval(run.timer);
  }
  activeRuns.clear();
}
