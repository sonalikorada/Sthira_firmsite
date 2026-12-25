import { describe, it, expect } from 'vitest';
import {
  LUNAR_GRAVITY,
  STANDARD_GRAVITY_G0,
  createInitialPhysicsState,
  stepPhysics,
  computeHoverThrottle,
  validatePhysicsConfig,
  classifyLandingOutcome
} from '../src/simulation/physicsEngine';
import type { ISimulationConfig } from '../src/models/Mission';

const baseConfig: ISimulationConfig = {
  initialAltitude: 100,
  initialDescentVelocity: 0,
  dryMass: 900,
  initialFuelMass: 100,
  maxThrust: 4000,
  specificImpulse: 300,
  lunarGravity: LUNAR_GRAVITY,
  landingVelocityThreshold: 2.0,
  duration: 120,
  timeStep: 0.02,
  springStiffness: 120000,
  dampingCoefficient: 9500,
  maxCompression: 0.35,
  surfaceStiffnessFactor: 0.9,
  autoShutdownOnTouchdown: true
};

describe('Backend 1D Lunar Descent & Suspension Contact Physics', () => {
  it('models free fall with zero thrust matching analytical impact time & velocity', () => {
    let state = createInitialPhysicsState(baseConfig, 0);
    while (!state.settled && state.simTime < 30) {
      state = stepPhysics(state, baseConfig, 0);
    }

    const expectedTime = Math.sqrt((2 * baseConfig.initialAltitude) / LUNAR_GRAVITY);
    const expectedImpact = LUNAR_GRAVITY * expectedTime;

    expect(state.hasContacted).toBe(true);
    expect(state.settled).toBe(true);
    expect(state.altitude).toBe(0);
    expect(state.initialContactTime).toBeCloseTo(expectedTime, 2);
    expect(state.touchdownVelocity).toBeCloseTo(expectedImpact, 1);
    expect(state.fuelConsumed).toBe(0);
    expect(state.outcome).toBe('Critical');
  });

  it('maintains near-zero acceleration and altitude under hover throttle', () => {
    const initialMass = baseConfig.dryMass + baseConfig.initialFuelMass;
    const hoverThrottle = computeHoverThrottle(initialMass, baseConfig.maxThrust, LUNAR_GRAVITY);
    const state0 = createInitialPhysicsState(baseConfig, hoverThrottle);
    const state1 = stepPhysics(state0, baseConfig, hoverThrottle);

    expect(state0.acceleration).toBeCloseTo(0, 6);
    expect(state1.altitude).toBeCloseTo(baseConfig.initialAltitude, 2);
    expect(state1.fuel).toBeLessThan(baseConfig.initialFuelMass);
  });

  it('computes fuel consumption and disables thrust cleanly when fuel is depleted', () => {
    const lowFuelConfig: ISimulationConfig = {
      ...baseConfig,
      initialAltitude: 500,
      initialFuelMass: 0.5,
      maxThrust: 3000,
      specificImpulse: 300
    };
    let state = createInitialPhysicsState(lowFuelConfig, 1.0);
    const expectedFlowRate = 3000 / (300 * STANDARD_GRAVITY_G0);
    expect(expectedFlowRate).toBeGreaterThan(1.0);

    for (let i = 0; i < 60 && !state.settled; i++) {
      state = stepPhysics(state, lowFuelConfig, 1.0);
    }

    expect(state.fuel).toBe(0);
    expect(state.fuelDepleted).toBe(true);
    expect(state.thrust).toBe(0);
    expect(state.throttle).toBe(0);
    expect(state.mass).toBeCloseTo(lowFuelConfig.dryMass, 6);
  });

  it('reduces bounce and oscillation when damping coefficient increases', () => {
    const dropBase: ISimulationConfig = {
      ...baseConfig,
      initialAltitude: 3.0,
      initialDescentVelocity: 1.5,
      maxCompression: 1.5
    };

    const runWithDamping = (c: number) => {
      const cfg = { ...dropBase, dampingCoefficient: c };
      let s = createInitialPhysicsState(cfg, 0);
      while (!s.settled && s.simTime < 60) s = stepPhysics(s, cfg, 0);
      return s;
    };

    const lowDamp = runWithDamping(1200);
    const highDamp = runWithDamping(14000);

    expect(lowDamp.bounceCount).toBeGreaterThan(0);
    expect(lowDamp.maxReboundHeight).toBeGreaterThan(highDamp.maxReboundHeight);
    expect(highDamp.bounceCount).toBeLessThanOrEqual(lowDamp.bounceCount);
    expect(lowDamp.settled).toBe(true);
    expect(highDamp.settled).toBe(true);
  });

  it('never generates tensile ground forces or artificial mechanical energy during passive contact', () => {
    const drop: ISimulationConfig = {
      ...baseConfig,
      initialAltitude: 2.0,
      initialDescentVelocity: 2.2,
      dampingCoefficient: 2500,
      maxCompression: 1.5
    };
    let s = createInitialPhysicsState(drop, 0);
    const initialEnergy = 0.5 * s.mass * s.velocity * s.velocity + s.mass * drop.lunarGravity * s.altitude;

    while (!s.settled && s.simTime < 20) {
      s = stepPhysics(s, drop, 0);
      expect(s.groundReactionForce).toBeGreaterThanOrEqual(0);
      if (s.hasContacted) {
        const kEff = drop.springStiffness! * drop.surfaceStiffnessFactor!;
        const mechEnergy =
          0.5 * s.mass * s.velocity * s.velocity +
          s.mass * drop.lunarGravity * Math.max(0, s.rawY) +
          0.5 * kEff * s.suspensionCompression * s.suspensionCompression;
        // Allow small numerical tolerance (~2%)
        expect(mechEnergy).toBeLessThanOrEqual(initialEnergy * 1.02);
      }
    }
    expect(s.energyDissipated).toBeGreaterThan(0);
  });

  it('detects suspension bottoming-out when impact compression exceeds stroke limit', () => {
    const softShort: ISimulationConfig = {
      ...baseConfig,
      initialAltitude: 8.0,
      initialDescentVelocity: 5.0,
      springStiffness: 25000,
      dampingCoefficient: 1000,
      maxCompression: 0.15
    };
    let s = createInitialPhysicsState(softShort, 0);
    while (!s.settled && s.simTime < 20) s = stepPhysics(s, softShort, 0);

    expect(s.bottomedOut).toBe(true);
    expect(s.maxSuspensionCompression).toBeGreaterThan(softShort.maxCompression!);
    expect(s.outcome).toBe('Critical');
  });

  it('rejects invalid simulation and suspension parameters', () => {
    expect(() => validatePhysicsConfig({ ...baseConfig, initialAltitude: -10 })).toThrow();
    expect(() => validatePhysicsConfig({ ...baseConfig, dryMass: 0 })).toThrow();
    expect(() => validatePhysicsConfig({ ...baseConfig, springStiffness: 10 })).toThrow();
    expect(() => validatePhysicsConfig({ ...baseConfig, dampingCoefficient: -5 })).toThrow();
    expect(() => validatePhysicsConfig({ ...baseConfig, maxCompression: 0 })).toThrow();
    expect(() => validatePhysicsConfig({ ...baseConfig, surfaceStiffnessFactor: 1.5 })).toThrow();
  });

  it('resets cleanly and classifies outcomes consistently', () => {
    const reset = createInitialPhysicsState(baseConfig, 0);
    expect(reset.simTime).toBe(0);
    expect(reset.altitude).toBe(baseConfig.initialAltitude);
    expect(reset.phase).toBe('Powered Descent');
    expect(reset.settled).toBe(false);
    expect(classifyLandingOutcome(1.2, 2.0)).toBe('Nominal');
    expect(classifyLandingOutcome(3.1, 2.0)).toBe('Caution');
    expect(classifyLandingOutcome(4.5, 2.0)).toBe('Critical');
    expect(classifyLandingOutcome(1.5, 2.0, true)).toBe('Nominal');
    expect(classifyLandingOutcome(2.5, 2.0, true)).toBe('Critical');
  });
});

