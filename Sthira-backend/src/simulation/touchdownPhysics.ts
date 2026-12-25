/**
 * Deterministic planar (x, y, roll) multi-leg lunar touchdown physics.
 *
 * Educational engineering prototype — NOT flight-certified structural software.
 * Models four footpads projected onto the slope plane, unilateral normal spring-damper
 * contact per leg, Coulomb lateral friction, lumped roll inertia, terrain slope,
 * horizontal drift, rebound counting and a planar tipping-stability margin.
 *
 * Coordinate frame: +y upward from datum; surface plane y = x * tan(slope).
 */

import { ISimulationConfig } from '../models/Mission';
import { LandingOutcome, LandingPhase } from '../models/Simulation';
import {
  PhysicsState,
  classifyLandingOutcome,
  resolveSuspensionConfig
} from './physicsEngine';

export type TippingRisk = 'Low' | 'Moderate' | 'High' | 'Tipped';

export interface TouchdownPhysicsState extends PhysicsState {
  horizontalPosition: number;
  horizontalVelocity: number;
  rollAngle: number;
  angularVelocity: number;
  firstBounceHeight: number;
  maxRollAngle: number;
  supportMargin: number;
  tippingRisk: TippingRisk;
  contactLegs: number;
}

const REGOLITH_FRICTION = 0.35;
const FRICTION_REGULARIZATION = 0.02;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function worstTippingRisk(risk: TippingRisk, candidate: TippingRisk): TippingRisk {
  const order: TippingRisk[] = ['Low', 'Moderate', 'High', 'Tipped'];
  return order.indexOf(candidate) > order.indexOf(risk) ? candidate : risk;
}

export function computeTippingAssessment(
  rollRelativeToSurface: number,
  supportHalfWidth: number,
  comHeight: number
): { margin: number; ratio: number; risk: TippingRisk } {
  const safeComHeight = Math.max(0.05, comHeight);
  const criticalAngle = Math.atan(supportHalfWidth / safeComHeight);
  const tilt = Math.abs(Math.tan(clamp(rollRelativeToSurface, -1.45, 1.45)));
  const ratio = tilt / Math.max(1e-4, supportHalfWidth / safeComHeight);
  const margin = supportHalfWidth - safeComHeight * tilt;

  let risk: TippingRisk = 'Low';
  if (Math.abs(rollRelativeToSurface) >= criticalAngle || margin <= 0) risk = 'Tipped';
  else if (ratio >= 0.75) risk = 'High';
  else if (ratio >= 0.4) risk = 'Moderate';

  return { margin, ratio, risk };
}

function legOffsets(comHeight: number, supportHalfWidth: number): Array<{ dx: number; dy: number }> {
  return [
    { dx: -supportHalfWidth, dy: -comHeight },
    { dx: -supportHalfWidth, dy: -comHeight },
    { dx: supportHalfWidth, dy: -comHeight },
    { dx: supportHalfWidth, dy: -comHeight }
  ];
}

function inertiaEstimate(mass: number, supportHalfWidth: number, comHeight: number): number {
  return Math.max(1, mass * (0.5 * supportHalfWidth * supportHalfWidth + 0.25 * comHeight * comHeight));
}

export function createInitialTouchdownState(config: ISimulationConfig): TouchdownPhysicsState {
  const mass = Math.max(1, Number(config.totalMass ?? config.dryMass + config.initialFuelMass));
  const comHeight = clamp(config.comHeight ?? 1.65, 0.05, 30);
  const legSpread = clamp(config.legSpread ?? 4.3, 0.5, 40);
  const supportHalfWidth = legSpread / (2 * Math.SQRT2);
  const slopeRad = clamp((config.surfaceSlope ?? 0) * Math.PI / 180, -Math.PI / 4, Math.PI / 4);
  const initialAltitude = Math.max(0, config.initialAltitude);
  const drift = clamp(config.horizontalDrift ?? 0, -30, 30);
  const verticalSpeed = Math.abs(config.verticalTouchdownSpeed ?? config.initialDescentVelocity ?? 0);

  const assess = computeTippingAssessment(-slopeRad, supportHalfWidth, comHeight);

  return {
    simTime: 0,
    rawY: initialAltitude,
    altitude: initialAltitude,
    velocity: -verticalSpeed,
    acceleration: -config.lunarGravity,
    dryMass: mass,
    fuel: 0,
    mass,
    thrust: 0,
    throttle: 0,
    inContact: false,
    hasContacted: false,
    initialContactTime: null,
    settled: false,
    landed: false,
    fuelDepleted: true,
    phase: 'Powered Descent',
    outcome: 'Pending',
    touchdownVelocity: null,
    impactVelocity: null,
    impactEnergy: null,
    suspensionCompression: 0,
    maxSuspensionCompression: 0,
    groundReactionForce: 0,
    peakGroundReactionForce: 0,
    reboundHeight: 0,
    maxReboundHeight: 0,
    bounceCount: 0,
    settlingTimer: 0,
    settlingTime: null,
    peakContactAcceleration: 0,
    energyDissipated: 0,
    bottomedOut: false,
    maxDescentSpeed: verticalSpeed,
    maxAccelerationMagnitude: config.lunarGravity,
    fuelConsumed: 0,
    horizontalPosition: 0,
    horizontalVelocity: drift,
    rollAngle: 0,
    angularVelocity: 0,
    firstBounceHeight: 0,
    maxRollAngle: 0,
    supportMargin: assess.margin,
    tippingRisk: assess.risk,
    contactLegs: 0
  };
}

function integrateTouchdownSubstep(
  state: TouchdownPhysicsState,
  config: ISimulationConfig,
  subDt: number
): void {
  const susp = resolveSuspensionConfig(config);
  const kEff = susp.springStiffness * susp.surfaceStiffnessFactor;
  const cEff = susp.dampingCoefficient * Math.sqrt(susp.surfaceStiffnessFactor);
  const kLeg = kEff / 4;
  const cLeg = cEff / 4;
  const xEq = (state.mass * config.lunarGravity) / kEff;

  const comHeight = clamp(config.comHeight ?? 1.65, 0.05, 30);
  const legSpread = clamp(config.legSpread ?? 4.3, 0.5, 40);
  const supportHalfWidth = legSpread / (2 * Math.SQRT2);
  const slopeRad = clamp((config.surfaceSlope ?? 0) * Math.PI / 180, -Math.PI / 4, Math.PI / 4);
  const sinA = Math.sin(slopeRad);
  const cosA = Math.cos(slopeRad);
  const tanA = Math.tan(slopeRad);
  const I = inertiaEstimate(state.mass, supportHalfWidth, comHeight);
  const offsets = legOffsets(comHeight, supportHalfWidth);

  const wasContacting = state.contactLegs > 0;
  let totalFx = 0;
  let totalFy = -state.mass * config.lunarGravity;
  let totalTorque = 0;
  let contactLegs = 0;
  let maxCompression = 0;
  let nCompression = 0;

  const cosT = Math.cos(state.rollAngle);
  const sinT = Math.sin(state.rollAngle);

  for (const off of offsets) {
    const rx = off.dx * cosT - off.dy * sinT;
    const ry = off.dx * sinT + off.dy * cosT;
    const fx = state.horizontalPosition + rx;
    const fy = state.rawY + ry;

    const signedDist = cosA * (fy - fx * tanA);
    const compression = Math.max(0, -signedDist);

    const vFootX = state.horizontalVelocity - state.angularVelocity * ry;
    const vFootY = state.velocity + state.angularVelocity * rx;
    const compRate = sinA * vFootX - cosA * vFootY;
    const vt = cosA * vFootX + sinA * vFootY;

    if (compression > 0 || (signedDist <= 1e-4 && compRate > 0)) {
      let fN = Math.max(0, kLeg * compression + cLeg * compRate);
      if (compression > susp.maxCompression) {
        state.bottomedOut = true;
        fN += Math.max(0, 12 * kLeg * (compression - susp.maxCompression) + 3 * cLeg * Math.max(0, compRate));
      }
      if (fN > 0) {
        const fT = -clamp(vt / FRICTION_REGULARIZATION, -1, 1) * REGOLITH_FRICTION * fN;
        const forceX = -sinA * fN + cosA * fT;
        const forceY = cosA * fN + sinA * fT;
        totalFx += forceX;
        totalFy += forceY;
        totalTorque += rx * forceY - ry * forceX;
        contactLegs += 1;

        if (cLeg > 0 && compRate > 0) {
          state.energyDissipated += cLeg * compRate * compRate * subDt;
        }
      }
    }

    if (compression > maxCompression) maxCompression = compression;
    if (compression > 0) nCompression += compression;
  }

  const aX = totalFx / state.mass;
  const aY = totalFy / state.mass;
  const alphaAng = totalTorque / I;

  state.horizontalVelocity += aX * subDt;
  state.velocity += aY * subDt;
  state.angularVelocity += alphaAng * subDt;
  state.horizontalPosition += state.horizontalVelocity * subDt;
  state.rawY += state.velocity * subDt;
  state.rollAngle = clamp(state.rollAngle + state.angularVelocity * subDt, -1.5, 1.5);

  state.simTime += subDt;
  state.altitude = Math.max(0, state.rawY);
  state.acceleration = aY;
  state.suspensionCompression = contactLegs > 0 ? nCompression / contactLegs : 0;
  state.groundReactionForce = Math.max(0, totalFy + state.mass * config.lunarGravity);
  state.reboundHeight = Math.max(0, state.rawY * cosA - state.horizontalPosition * sinA);
  state.contactLegs = contactLegs;

  if (state.suspensionCompression > state.maxSuspensionCompression) {
    state.maxSuspensionCompression = state.suspensionCompression;
  }
  if (state.groundReactionForce > state.peakGroundReactionForce) {
    state.peakGroundReactionForce = state.groundReactionForce;
  }
  const absA = Math.hypot(aX, aY);
  if (absA > state.peakContactAcceleration) state.peakContactAcceleration = absA;
  if (absA > state.maxAccelerationMagnitude) state.maxAccelerationMagnitude = absA;
  if (state.velocity < 0 && Math.abs(state.velocity) > state.maxDescentSpeed) {
    state.maxDescentSpeed = Math.abs(state.velocity);
  }
  if (Math.abs(state.rollAngle) > state.maxRollAngle) {
    state.maxRollAngle = Math.abs(state.rollAngle);
  }

  const rollRelative = state.rollAngle - slopeRad;
  const assess = computeTippingAssessment(rollRelative, supportHalfWidth, comHeight);
  state.supportMargin = assess.margin;
  state.tippingRisk = worstTippingRisk(state.tippingRisk, assess.risk);

  let minFootClearance = Infinity;
  for (const off of offsets) {
    const rx = off.dx * cosT - off.dy * sinT;
    const ry = off.dx * sinT + off.dy * cosT;
    const fx = state.horizontalPosition + rx;
    const fy = state.rawY + ry;
    minFootClearance = Math.min(minFootClearance, cosA * (fy - fx * tanA));
  }
  const clearance = Math.max(0, minFootClearance);
  if (state.bounceCount === 1) {
    state.firstBounceHeight = Math.max(state.firstBounceHeight, clearance);
  }
  if (state.hasContacted && clearance > state.maxReboundHeight) {
    state.maxReboundHeight = clearance;
  }

  if (wasContacting && contactLegs === 0 && state.velocity * cosA - state.horizontalVelocity * sinA > 0.02) {
    state.bounceCount += 1;
    state.phase = 'Rebound';
    state.settlingTimer = 0;
  } else if (!wasContacting && contactLegs > 0) {
    state.phase = state.bounceCount > 0 ? 'Secondary Contact' : 'Initial Contact';
    state.settlingTimer = 0;
  } else if (contactLegs === 0) {
    state.phase = 'Rebound';
    state.settlingTimer = 0;
  } else if (state.bounceCount > 0) {
    state.phase = 'Damped Oscillation';
  } else {
    state.phase = 'Suspension Compression';
  }

  const nearEquilibrium =
    contactLegs >= 2 &&
    Math.abs(state.velocity) < 0.05 &&
    Math.abs(state.horizontalVelocity) < 0.06 &&
    Math.abs(state.angularVelocity) < 0.04 &&
    Math.abs(state.suspensionCompression - xEq) < Math.max(0.02, xEq * 0.25) &&
    maxCompression < susp.maxCompression * 1.05;

  if (nearEquilibrium) {
    state.settlingTimer += subDt;
    if (state.settlingTimer >= 0.5) {
      state.settled = true;
      state.landed = true;
      state.phase = 'Settled';
      state.settlingTime = state.initialContactTime !== null ? state.simTime - state.initialContactTime : 0;
      state.velocity = 0;
      state.horizontalVelocity = 0;
      state.angularVelocity = 0;
      state.acceleration = 0;
      state.outcome = classifyLandingOutcome(
        state.impactVelocity ?? 0,
        config.landingVelocityThreshold,
        state.bottomedOut || state.tippingRisk === 'Tipped'
      );
    }
  } else {
    state.settlingTimer = 0;
  }
}

export function stepTouchdownPhysics(
  state: TouchdownPhysicsState,
  config: ISimulationConfig,
  dtOverride?: number
): TouchdownPhysicsState {
  if (state.settled) return state;

  const dt = dtOverride ?? config.timeStep;
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error('Simulation time step dt must be positive and finite.');
  }

  const susp = resolveSuspensionConfig(config);
  const kLeg = (susp.springStiffness * susp.surfaceStiffnessFactor) / 4;
  const omegaN = Math.sqrt(kLeg / Math.max(1, state.mass / 4));
  const maxStableSubDt = Math.min(0.0005, 0.03 / Math.max(omegaN, 1));
  const subSteps = Math.max(1, Math.ceil(dt / maxStableSubDt));
  const subDt = dt / subSteps;
  const next: TouchdownPhysicsState = { ...state };

  for (let i = 0; i < subSteps && !next.settled; i++) {
    const prevContact = next.contactLegs > 0;
    integrateTouchdownSubstep(next, config, subDt);

    if (!next.hasContacted && next.contactLegs > 0) {
      const impactSpeed = Math.abs(next.velocity);
      const totalSpeed = Math.hypot(next.horizontalVelocity, next.velocity);
      next.hasContacted = true;
      next.initialContactTime = next.simTime;
      next.inContact = true;
      next.touchdownVelocity = impactSpeed;
      next.impactVelocity = impactSpeed;
      next.impactEnergy = 0.5 * next.mass * totalSpeed * totalSpeed;
      next.phase = 'Initial Contact';
      next.outcome = classifyLandingOutcome(impactSpeed, config.landingVelocityThreshold, false);
      next.maxDescentSpeed = Math.max(next.maxDescentSpeed, impactSpeed);
    } else if (prevContact && next.contactLegs === 0 && next.bounceCount === 0) {
      next.bounceCount = 1;
    }
  }

  return next;
}

export function touchdownStateToPhase(state: TouchdownPhysicsState): LandingPhase {
  return state.phase;
}

export function touchdownStateToOutcome(state: TouchdownPhysicsState): LandingOutcome {
  return state.outcome;
}
