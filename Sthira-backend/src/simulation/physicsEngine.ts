/**
 * Deterministic 1D Vertical Lunar Descent + Unilateral Spring-Damper
 * Touchdown, Suspension Compression, Rebound & Settling Physics Engine (SI Units)
 *
 * Educational engineering prototype — NOT flight-certified structural software.
 * Does NOT simulate 3D tipping, rotational inertia, or individual asymmetric leg loads.
 *
 * Coordinate system: +y upward from the lunar surface datum (y = 0 m).
 *
 * Airborne equations (y >= 0):
 *   a = (T / m) - g
 *   massFlowRate = T / (Isp * g0)
 *
 * Post-contact unilateral spring-damper equations (y < 0, compression x = -y, xDot = -v):
 *   k_eff = springStiffness * surfaceStiffnessFactor
 *   c_eff = dampingCoefficient * sqrt(surfaceStiffnessFactor)
 *   F_ground = max(0, k_eff * x + c_eff * xDot)  // unilateral: zero tensile force
 *   If x > maxCompression -> bottoming-out flag + stiff structural stop resistance
 *   a = (T + F_ground) / m - g
 */

import { ISimulationConfig } from '../models/Mission';
import { LandingOutcome, LandingPhase } from '../models/Simulation';
import { DEFAULT_LANDER_PARAMS } from '../models/ModelAsset';
import {
  TouchdownPhysicsState,
  createInitialTouchdownState,
  stepTouchdownPhysics,
  TippingRisk
} from './touchdownPhysics';

export const LUNAR_GRAVITY = 1.62;
export const STANDARD_GRAVITY_G0 = 9.80665;

export interface ResolvedSuspensionConfig {
  springStiffness: number;
  dampingCoefficient: number;
  maxCompression: number;
  surfaceStiffnessFactor: number;
  autoShutdownOnTouchdown: boolean;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/**
 * Derives suspension/contact defaults from lander dimensions when explicit values are missing.
 * This keeps landing behavior dimension-aware while preserving explicit mission overrides.
 */
export function deriveSuspensionFromDimensions(config: ISimulationConfig): Partial<ResolvedSuspensionConfig> {
  const anyCfg = config as unknown as Record<string, unknown>;
  const legLength = typeof anyCfg.legLength === 'number' ? anyCfg.legLength : DEFAULT_LANDER_PARAMS.legLength;
  const legSpread = typeof anyCfg.legSpread === 'number' ? anyCfg.legSpread : DEFAULT_LANDER_PARAMS.legSpread;
  const footpadDiameter = typeof anyCfg.footpadDiameter === 'number' ? anyCfg.footpadDiameter : DEFAULT_LANDER_PARAMS.footpadDiameter;
  const groundClearance = typeof anyCfg.groundClearance === 'number' ? anyCfg.groundClearance : DEFAULT_LANDER_PARAMS.groundClearance;
  const bodyWidth = typeof anyCfg.bodyWidth === 'number' ? anyCfg.bodyWidth : DEFAULT_LANDER_PARAMS.bodyWidth;
  const mass = Math.max(1, (config.dryMass || 0) + (config.initialFuelMass || 0));

  const stabilityRatio = clamp((legSpread / Math.max(0.2, bodyWidth) - 1) * 0.08, -0.15, 0.25);
  const footpadFactor = clamp(0.75 + (footpadDiameter / 0.6) * 0.25, 0.75, 1.35);
  const stiffness = clamp((mass * 95) * (1.8 / Math.max(0.4, legLength)) * footpadFactor * (1 + stabilityRatio), 1000, 5000000);
  const maxCompression = clamp(Math.max(0.08, Math.min(groundClearance * 0.75, legLength * 0.35)), 0.02, 5);
  const damping = clamp(2 * 0.45 * Math.sqrt(stiffness * mass), 0, 500000); // ~45% critical damping baseline

  return {
    springStiffness: stiffness,
    dampingCoefficient: damping,
    maxCompression,
  };
}

export function resolveSuspensionConfig(config: ISimulationConfig): ResolvedSuspensionConfig {
  const derived = deriveSuspensionFromDimensions(config);
  return {
    springStiffness: config.springStiffness ?? derived.springStiffness ?? DEFAULT_LANDER_PARAMS.springStiffness,
    dampingCoefficient: config.dampingCoefficient ?? derived.dampingCoefficient ?? DEFAULT_LANDER_PARAMS.dampingCoefficient,
    maxCompression: config.maxCompression ?? derived.maxCompression ?? DEFAULT_LANDER_PARAMS.maxCompression,
    surfaceStiffnessFactor: config.surfaceStiffnessFactor ?? DEFAULT_LANDER_PARAMS.surfaceStiffnessFactor,
    autoShutdownOnTouchdown: config.autoShutdownOnTouchdown ?? true
  };
}

export interface PhysicsState {
  simTime: number;
  rawY: number;                    // signed footpad height [m] (< 0 during suspension compression)
  altitude: number;                // max(0, rawY) [m]
  velocity: number;                // m/s (+ upward, - descending)
  acceleration: number;            // m/s² (+ upward)
  dryMass: number;                 // kg
  fuel: number;                    // kg (>= 0)
  mass: number;                    // kg (= dryMass + fuel)
  thrust: number;                  // N (>= 0)
  throttle: number;                // [0..1]
  // Contact & suspension state
  inContact: boolean;
  hasContacted: boolean;
  initialContactTime: number | null;
  settled: boolean;
  landed: boolean;                 // true once physically settled (post-contact complete)
  fuelDepleted: boolean;
  phase: LandingPhase;
  outcome: LandingOutcome;
  touchdownVelocity: number | null; // exact pre-impact speed |v| at initial contact [m/s]
  impactVelocity: number | null;
  impactEnergy: number | null;      // 0.5 * m * v_impact^2 [J]
  suspensionCompression: number;    // current x = max(0, -rawY) [m]
  maxSuspensionCompression: number; // peak compression [m]
  groundReactionForce: number;      // current unilateral F_ground >= 0 [N]
  peakGroundReactionForce: number;  // peak F_ground [N]
  reboundHeight: number;            // current airborne height after initial contact [m]
  maxReboundHeight: number;         // peak rebound height after initial contact [m]
  bounceCount: number;              // number of contact-loss rebounds detected
  settlingTimer: number;            // consecutive seconds inside settle envelope
  settlingTime: number | null;      // elapsed seconds from initial contact to settled
  peakContactAcceleration: number;  // max |a| during contact/post-contact [m/s²]
  energyDissipated: number;         // cumulative damper dissipation [J]
  bottomedOut: boolean;             // true if suspension compression exceeded maxCompression
  maxDescentSpeed: number;
  maxAccelerationMagnitude: number;
  fuelConsumed: number;
  horizontalPosition?: number;
  horizontalVelocity?: number;
  rollAngle?: number;
  angularVelocity?: number;
  firstBounceHeight?: number;
  maxRollAngle?: number;
  supportMargin?: number;
  tippingRisk?: TippingRisk;
  contactLegs?: number;
}

export function validatePhysicsConfig(config: ISimulationConfig): void {
  const numericFields: Array<[string, number]> = [
    ['initialAltitude', config.initialAltitude],
    ['initialDescentVelocity', config.initialDescentVelocity],
    ['dryMass', config.dryMass],
    ['initialFuelMass', config.initialFuelMass],
    ['maxThrust', config.maxThrust],
    ['specificImpulse', config.specificImpulse],
    ['lunarGravity', config.lunarGravity],
    ['landingVelocityThreshold', config.landingVelocityThreshold],
    ['duration', config.duration],
    ['timeStep', config.timeStep],
    ...(['totalMass', 'legSpread', 'legLength', 'bodyWidth', 'footpadDiameter', 'groundClearance',
      'comHeight', 'verticalTouchdownSpeed', 'horizontalDrift', 'surfaceSlope'] as const)
      .filter((key) => config[key] !== undefined)
      .map((key) => [key, config[key] as number] as [string, number])
  ];

  for (const [key, value] of numericFields) {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid non-finite value for ${key}.`);
    }
  }

  if (config.initialAltitude <= 0) throw new Error('initialAltitude must be greater than 0 m.');
  if (config.initialDescentVelocity < 0) throw new Error('initialDescentVelocity must be >= 0 m/s.');
  if (config.dryMass <= 0) throw new Error('dryMass must be greater than 0 kg.');
  if (config.initialFuelMass < 0) throw new Error('initialFuelMass cannot be negative.');
  if (config.maxThrust < 0) throw new Error('maxThrust cannot be negative.');
  if (config.specificImpulse <= 0) throw new Error('specificImpulse must be greater than 0 s.');
  if (config.lunarGravity <= 0) throw new Error('lunarGravity must be greater than 0 m/s².');
  if (config.landingVelocityThreshold <= 0) throw new Error('landingVelocityThreshold must be greater than 0 m/s.');
  if (config.timeStep <= 0 || config.timeStep > 0.5) throw new Error('timeStep must be in (0, 0.5] seconds.');
  if (config.duration <= 0) throw new Error('duration must be greater than 0 s.');

  const susp = resolveSuspensionConfig(config);
  if (!Number.isFinite(susp.springStiffness) || susp.springStiffness < 1000) {
    throw new Error('springStiffness must be >= 1000 N/m.');
  }
  if (!Number.isFinite(susp.dampingCoefficient) || susp.dampingCoefficient < 0) {
    throw new Error('dampingCoefficient cannot be negative.');
  }
  if (!Number.isFinite(susp.maxCompression) || susp.maxCompression < 0.02) {
    throw new Error('maxCompression must be >= 0.02 m.');
  }
  if (!Number.isFinite(susp.surfaceStiffnessFactor) || susp.surfaceStiffnessFactor <= 0 || susp.surfaceStiffnessFactor > 1) {
    throw new Error('surfaceStiffnessFactor must be in (0, 1].');
  }
}

export function classifyLandingOutcome(
  touchdownSpeed: number,
  safeThreshold: number,
  bottomedOut = false
): LandingOutcome {
  if (bottomedOut && touchdownSpeed > safeThreshold) return 'Critical';
  if (touchdownSpeed <= safeThreshold) return 'Nominal';
  if (touchdownSpeed <= safeThreshold * 2) return 'Caution';
  return 'Critical';
}

export function createInitialPhysicsState(
  config: ISimulationConfig,
  initialThrottle = 0
): PhysicsState {
  validatePhysicsConfig(config);

  if (config.simulationMode === 'Touchdown Test') {
    return createInitialTouchdownState(config);
  }

  const clampedThrottle = Math.max(0, Math.min(1, initialThrottle));
  const fuel = config.initialFuelMass;
  const mass = config.dryMass + fuel;
  const effectiveThrottle = fuel > 0 ? clampedThrottle : 0;
  const thrust = effectiveThrottle * config.maxThrust;
  const acceleration = thrust / mass - config.lunarGravity;
  const velocity = -Math.abs(config.initialDescentVelocity);

  return {
    simTime: 0,
    rawY: config.initialAltitude,
    altitude: config.initialAltitude,
    velocity,
    acceleration,
    dryMass: config.dryMass,
    fuel,
    mass,
    thrust,
    throttle: effectiveThrottle,
    inContact: false,
    hasContacted: false,
    initialContactTime: null,
    settled: false,
    landed: false,
    fuelDepleted: fuel <= 0,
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
    maxDescentSpeed: Math.abs(velocity),
    maxAccelerationMagnitude: Math.abs(acceleration),
    fuelConsumed: 0
  };
}

export function computeHoverThrottle(
  mass: number,
  maxThrust: number,
  gravity = LUNAR_GRAVITY
): number {
  if (maxThrust <= 0) return 0;
  return Math.max(0, Math.min(1, (mass * gravity) / maxThrust));
}

/**
 * Integrate one post-contact symplectic Euler substep of duration subDt [s].
 * Unilateral spring-damper contact guarantees F_ground >= 0 and passive energy dissipation.
 */
function integrateContactSubstep(
  state: PhysicsState,
  config: ISimulationConfig,
  susp: ResolvedSuspensionConfig,
  subDt: number
): void {
  const kEff = susp.springStiffness * susp.surfaceStiffnessFactor;
  const cEff = susp.dampingCoefficient * Math.sqrt(susp.surfaceStiffnessFactor);

  // Engine stays cut off after touchdown if autoShutdownOnTouchdown is enabled
  const thrust = susp.autoShutdownOnTouchdown ? 0 : state.thrust;
  const wasInContact = state.inContact;

  const compression = Math.max(0, -state.rawY);
  const compVelocity = -state.velocity; // positive downward into surface
  let fGround = 0;

  if (state.rawY < 0) {
    // Unilateral spring-damper: clamp strictly >= 0 to prevent tensile/sticky force
    const fSpring = kEff * compression;
    const fDamp = cEff * compVelocity;
    fGround = Math.max(0, fSpring + fDamp);

    // Track passive viscous damping energy dissipation only while in compressive contact
    if (fGround > 0 && cEff > 0) {
      const damperPower = cEff * compVelocity * compVelocity;
      state.energyDissipated += damperPower * subDt;
    }

    // Check suspension stroke travel limit (bottoming-out)
    if (compression > susp.maxCompression) {
      state.bottomedOut = true;
      const excess = compression - susp.maxCompression;
      const stopForce = Math.max(0, 12 * kEff * excess + 3 * cEff * Math.max(0, compVelocity));
      fGround += stopForce;
      if (compVelocity > 0 && cEff > 0) {
        state.energyDissipated += 3 * cEff * compVelocity * compVelocity * subDt;
      }
    }
  }

  const a = (thrust + fGround) / state.mass - config.lunarGravity;

  // Semi-implicit (symplectic) Euler update preserves stability & prevents artificial energy gain
  const vNext = state.velocity + a * subDt;
  const yNext = state.rawY + vNext * subDt;

  state.simTime += subDt;
  state.velocity = vNext;
  state.rawY = yNext;
  state.altitude = Math.max(0, yNext);
  state.acceleration = a;
  state.groundReactionForce = fGround;
  state.suspensionCompression = Math.max(0, -yNext);
  state.reboundHeight = Math.max(0, yNext);
  state.thrust = thrust;
  if (thrust === 0) state.throttle = 0;

  const isNowInContact = yNext <= 0;
  state.inContact = isNowInContact;

  // Update peaks
  if (state.suspensionCompression > state.maxSuspensionCompression) {
    state.maxSuspensionCompression = state.suspensionCompression;
  }
  if (fGround > state.peakGroundReactionForce) {
    state.peakGroundReactionForce = fGround;
  }
  if (state.reboundHeight > state.maxReboundHeight) {
    state.maxReboundHeight = state.reboundHeight;
  }
  const absA = Math.abs(a);
  if (absA > state.peakContactAcceleration) {
    state.peakContactAcceleration = absA;
  }
  if (absA > state.maxAccelerationMagnitude) {
    state.maxAccelerationMagnitude = absA;
  }
  if (vNext < 0 && Math.abs(vNext) > state.maxDescentSpeed) {
    state.maxDescentSpeed = Math.abs(vNext);
  }

  // Real physical phase transitions
  if (wasInContact && !isNowInContact && vNext > 0.02) {
    state.bounceCount += 1;
    state.phase = 'Rebound';
    state.settlingTimer = 0;
  } else if (!wasInContact && isNowInContact) {
    state.phase = state.bounceCount > 0 ? 'Secondary Contact' : 'Initial Contact';
    state.settlingTimer = 0;
  } else if (!isNowInContact) {
    state.phase = 'Rebound';
    state.settlingTimer = 0;
  } else if (state.bounceCount > 0) {
    state.phase = 'Damped Oscillation';
  } else if (vNext < -0.02) {
    state.phase = 'Suspension Compression';
  } else {
    state.phase = 'Damped Oscillation';
  }

  // Static equilibrium compression: x_eq = m * g / k_eff
  const xEq = (state.mass * config.lunarGravity) / kEff;
  const nearEquilibrium =
    isNowInContact &&
    Math.abs(vNext) < 0.04 &&
    Math.abs(state.suspensionCompression - xEq) < Math.max(0.008, xEq * 0.15) &&
    thrust === 0;

  if (nearEquilibrium) {
    state.settlingTimer += subDt;
    if (state.settlingTimer >= 0.45) {
      state.settled = true;
      state.landed = true;
      state.phase = 'Settled';
      state.settlingTime = state.initialContactTime !== null ? state.simTime - state.initialContactTime : 0;
      state.velocity = 0;
      state.acceleration = 0;
      state.rawY = -xEq;
      state.altitude = 0;
      state.suspensionCompression = xEq;
      state.groundReactionForce = state.mass * config.lunarGravity;
      state.outcome = classifyLandingOutcome(
        state.impactVelocity ?? 0,
        config.landingVelocityThreshold,
        state.bottomedOut
      );
    }
  } else {
    state.settlingTimer = 0;
  }
}

/**
 * Advance simulation state by one outer step dt [s].
 * Uses fixed kinematic stepping while airborne, exact quadratic crossing at initial contact,
 * and fine symplectic substeps (subDt <= 0.001 s) throughout contact, rebound, and settling.
 */
export function stepPhysics(
  state: PhysicsState,
  config: ISimulationConfig,
  requestedThrottle: number,
  dtOverride?: number
): PhysicsState {
  if (state.settled) return state;

  if (config.simulationMode === 'Touchdown Test') {
    return stepTouchdownPhysics(state as TouchdownPhysicsState, config, dtOverride);
  }

  const dt = dtOverride ?? config.timeStep;
  if (!Number.isFinite(dt) || dt <= 0) {
    throw new Error('Simulation time step dt must be positive and finite.');
  }

  const susp = resolveSuspensionConfig(config);
  const next: PhysicsState = { ...state };

  // POST-CONTACT PHASE: integrate with fine stability substeps
  if (next.hasContacted) {
    const kEff = susp.springStiffness * susp.surfaceStiffnessFactor;
    const omegaN = Math.sqrt(kEff / Math.max(1, next.mass));
    const maxStableSubDt = Math.min(0.001, 0.04 / Math.max(omegaN, 1));
    const subSteps = Math.max(1, Math.ceil(dt / maxStableSubDt));
    const subDt = dt / subSteps;

    for (let i = 0; i < subSteps && !next.settled; i++) {
      integrateContactSubstep(next, config, susp, subDt);
    }
    return next;
  }

  // AIRBORNE POWERED DESCENT PHASE
  let throttle = Math.max(0, Math.min(1, requestedThrottle));
  let thrust = 0;
  let fuelUsed = 0;
  let nextFuel = next.fuel;
  let fuelDepleted = next.fuelDepleted || next.fuel <= 0;

  if (!fuelDepleted && throttle > 0 && config.maxThrust > 0) {
    const desiredThrust = throttle * config.maxThrust;
    const massFlowRate = desiredThrust / (config.specificImpulse * STANDARD_GRAVITY_G0);
    const maxPossibleFuelUse = massFlowRate * dt;

    if (maxPossibleFuelUse >= next.fuel) {
      const burnFraction = next.fuel / maxPossibleFuelUse;
      fuelUsed = next.fuel;
      nextFuel = 0;
      thrust = desiredThrust * burnFraction;
      throttle = 0;
      fuelDepleted = true;
    } else {
      fuelUsed = maxPossibleFuelUse;
      nextFuel = next.fuel - fuelUsed;
      thrust = desiredThrust;
    }
  } else {
    throttle = 0;
    thrust = 0;
  }

  const avgMass = next.dryMass + Math.max(0, next.fuel - 0.5 * fuelUsed);
  const nextMass = next.dryMass + Math.max(0, nextFuel);
  const acceleration = thrust / avgMass - config.lunarGravity;

  const vNext = next.velocity + acceleration * dt;
  const hNext = next.rawY + next.velocity * dt + 0.5 * acceleration * dt * dt;

  // Detect initial surface crossing at y = 0 m
  if (hNext <= 0) {
    const h0 = next.rawY;
    const v0 = next.velocity;
    let tau = dt;

    if (Math.abs(acceleration) < 1e-9) {
      tau = v0 < 0 ? Math.min(dt, Math.max(0, -h0 / v0)) : dt;
    } else {
      const disc = v0 * v0 - 2 * acceleration * h0;
      if (disc >= 0) {
        const sqrtD = Math.sqrt(disc);
        const r1 = (-v0 - sqrtD) / acceleration;
        const r2 = (-v0 + sqrtD) / acceleration;
        const valid = [r1, r2].filter((r) => r >= 0 && r <= dt + 1e-6);
        if (valid.length > 0) {
          tau = Math.min(...valid);
        }
      }
    }

    const vTouch = v0 + acceleration * tau;
    const impactSpeed = Math.abs(vTouch);
    const partialFuel = fuelUsed * (tau / dt);
    const touchFuel = Math.max(0, next.fuel - partialFuel);
    const touchMass = next.dryMass + touchFuel;
    const impactEnergy = 0.5 * touchMass * impactSpeed * impactSpeed;

    next.simTime += tau;
    next.rawY = -1e-6; // enter contact cleanly
    next.altitude = 0;
    next.velocity = -impactSpeed;
    next.acceleration = acceleration;
    next.fuel = touchFuel;
    next.mass = touchMass;
    next.fuelConsumed += partialFuel;
    next.fuelDepleted = fuelDepleted || touchFuel <= 0;
    next.thrust = susp.autoShutdownOnTouchdown ? 0 : thrust;
    next.throttle = susp.autoShutdownOnTouchdown ? 0 : throttle;
    next.hasContacted = true;
    next.inContact = true;
    next.initialContactTime = next.simTime;
    next.touchdownVelocity = impactSpeed;
    next.impactVelocity = impactSpeed;
    next.impactEnergy = impactEnergy;
    next.phase = 'Initial Contact';
    next.outcome = classifyLandingOutcome(impactSpeed, config.landingVelocityThreshold, false);
    next.maxDescentSpeed = Math.max(next.maxDescentSpeed, impactSpeed);
    next.maxAccelerationMagnitude = Math.max(next.maxAccelerationMagnitude, Math.abs(acceleration));

    // Integrate remaining portion of step dt with fine contact substeps
    const remDt = Math.max(0, dt - tau);
    if (remDt > 1e-6) {
      const kEff = susp.springStiffness * susp.surfaceStiffnessFactor;
      const omegaN = Math.sqrt(kEff / Math.max(1, next.mass));
      const maxStableSubDt = Math.min(0.001, 0.04 / Math.max(omegaN, 1));
      const subSteps = Math.max(1, Math.ceil(remDt / maxStableSubDt));
      const subDt = remDt / subSteps;
      for (let i = 0; i < subSteps && !next.settled; i++) {
        integrateContactSubstep(next, config, susp, subDt);
      }
    }

    return next;
  }

  // Still airborne
  next.simTime += dt;
  next.rawY = hNext;
  next.altitude = hNext;
  next.velocity = vNext;
  next.acceleration = acceleration;
  next.fuel = Math.max(0, nextFuel);
  next.mass = nextMass;
  next.thrust = thrust;
  next.throttle = throttle;
  next.fuelDepleted = fuelDepleted;
  next.fuelConsumed += fuelUsed;
  next.phase = 'Powered Descent';
  next.maxDescentSpeed = Math.max(next.maxDescentSpeed, vNext < 0 ? Math.abs(vNext) : 0);
  next.maxAccelerationMagnitude = Math.max(next.maxAccelerationMagnitude, Math.abs(acceleration));

  return next;
}
