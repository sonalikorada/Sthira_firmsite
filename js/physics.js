/* ==========================================================================
   physics.js — Pure 1D Vertical Lunar Descent Physics Model (SI Units)

   Educational prototype model — NOT a validated aerospace flight simulator.
   Coordinate convention:
     +y axis points UPWARD from the lunar surface (y = 0 m).
     altitude h  >= 0   [m]
     velocity v          [m/s] (negative = descending toward surface)
     thrust   F_T >= 0  [N]   (directed upward, +y)
     mass     m   >  0  [kg]  (assumed constant during short demo burn)
     gravity  g   >  0  [m/s²] (lunar surface ≈ 1.62 m/s²)

   Governing equation (no atmospheric drag on the Moon):
     a(t) = (F_T / m) - g
     dh/dt = v
     dv/dt = a

   Integration method: 4th-order Runge-Kutta (RK4) with exact touchdown
   surface clamping so the lander never moves below y = 0 m.
   ========================================================================== */

(function (global) {
  'use strict';

  const DEFAULT_LUNAR_GRAVITY = 1.62; // m/s² (mean lunar surface gravity)

  // Explicitly configured illustrative prototype touchdown velocity thresholds
  // Students can adjust these to match their structural landing-gear design limits.
  const TOUCHDOWN_THRESHOLDS = Object.freeze({
    safeMaxSpeed: 2.0,    // m/s — Nominal soft landing if |v_touchdown| <= 2.0 m/s
    cautionMaxSpeed: 4.0  // m/s — Hard / caution landing if 2.0 < |v| <= 4.0 m/s
                          //       Critical impact if |v| > 4.0 m/s
  });

  /**
   * Compute net vertical acceleration [m/s²].
   * @param {number} thrustN - Upward engine thrust in Newtons
   * @param {number} massKg  - Lander mass in kilograms (> 0)
   * @param {number} gravity - Gravitational acceleration magnitude in m/s²
   * @returns {number} Net acceleration (+y upward)
   */
  function computeAcceleration(thrustN, massKg, gravity) {
    const safeMass = Math.max(massKg, 0.001);
    const safeThrust = Math.max(thrustN, 0);
    return (safeThrust / safeMass) - gravity;
  }

  /**
   * Create an initial simulation state object.
   * Note: UI accepts "Initial Descent Velocity" as a positive downward speed
   * (e.g., 10 m/s descending) and converts it to v = -10 m/s in +y coordinates.
   */
  function createInitialState(params) {
    const altitude = Math.max(0, Number(params.initialAltitude) || 0);
    const descentSpeed = Number(params.initialDescentVelocity) || 0;
    const velocity = -Math.abs(descentSpeed); // downward is negative in +y frame
    const mass = Math.max(1, Number(params.mass) || 100);
    const thrust = Math.max(0, Number(params.thrust) || 0);
    const gravity = Math.max(0.01, Number(params.gravity) || DEFAULT_LUNAR_GRAVITY);
    const acceleration = computeAcceleration(thrust, mass, gravity);

    return {
      t: 0,
      altitude,
      velocity,
      acceleration,
      mass,
      thrust,
      gravity,
      landed: altitude <= 0,
      touchdownSpeed: altitude <= 0 ? Math.abs(velocity) : null,
      outcome: altitude <= 0 ? classifyLanding(Math.abs(velocity)) : null
    };
  }

  /**
   * Classify landing outcome strictly from touchdown speed |v| [m/s]
   * and configured thresholds.
   */
  function classifyLanding(impactSpeed, thresholds = TOUCHDOWN_THRESHOLDS) {
    if (impactSpeed <= thresholds.safeMaxSpeed) {
      return {
        code: 'NOMINAL',
        label: 'Nominal Landing',
        severity: 'ok',
        detail: `Touchdown speed ${impactSpeed.toFixed(2)} m/s is within the illustrative safe limit (≤ ${thresholds.safeMaxSpeed.toFixed(1)} m/s).`
      };
    }
    if (impactSpeed <= thresholds.cautionMaxSpeed) {
      return {
        code: 'CAUTION',
        label: 'Hard Landing (Caution)',
        severity: 'warn',
        detail: `Touchdown speed ${impactSpeed.toFixed(2)} m/s exceeds nominal limit (${thresholds.safeMaxSpeed.toFixed(1)} m/s) but is ≤ ${thresholds.cautionMaxSpeed.toFixed(1)} m/s.`
      };
    }
    return {
      code: 'CRITICAL',
      label: 'Critical Impact',
      severity: 'crit',
      detail: `Touchdown speed ${impactSpeed.toFixed(2)} m/s exceeds structural caution limit (> ${thresholds.cautionMaxSpeed.toFixed(1)} m/s).`
    };
  }

  /**
   * Advance simulation state by dt seconds using 4th-order Runge-Kutta (RK4).
   * Clamps lander strictly at altitude = 0 m upon surface contact and interpolates
   * the exact fraction of dt to surface touchdown for accurate impact velocity.
   */
  function stepState(state, dt, controls) {
    if (state.landed) {
      return state;
    }

    const mass = Math.max(1, Number(controls.mass) || state.mass);
    const thrust = Math.max(0, Number(controls.thrust) || 0);
    const gravity = Math.max(0.01, Number(controls.gravity) || state.gravity);
    const a = computeAcceleration(thrust, mass, gravity);

    // For constant acceleration across the micro-step dt, RK4 yields the exact
    // kinematic update: h_next = h + v*dt + 0.5*a*dt^2, v_next = v + a*dt.
    // We still structure it cleanly in RK4 form so students can extend a(h, v, t)
    // later (e.g., for variable mass propellant burn or closed-loop PID thrust).
    const k1h = state.velocity;
    const k1v = a;

    const k2h = state.velocity + 0.5 * dt * k1v;
    const k2v = computeAcceleration(thrust, mass, gravity);

    const k3h = state.velocity + 0.5 * dt * k2v;
    const k3v = computeAcceleration(thrust, mass, gravity);

    const k4h = state.velocity + dt * k3v;
    const k4v = computeAcceleration(thrust, mass, gravity);

    const nextAltitude = state.altitude + (dt / 6) * (k1h + 2 * k2h + 2 * k3h + k4h);
    const nextVelocity = state.velocity + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);

    // Check surface contact (prevent moving below y = 0)
    if (nextAltitude <= 0) {
      // Solve quadratic: h0 + v0*tau + 0.5*a*tau^2 = 0 for smallest tau in [0, dt]
      let tau = dt;
      const h0 = state.altitude;
      const v0 = state.velocity;

      if (Math.abs(a) < 1e-9) {
        tau = v0 < 0 ? Math.min(dt, Math.max(0, -h0 / v0)) : dt;
      } else {
        const disc = v0 * v0 - 2 * a * h0;
        if (disc >= 0) {
          const sqrtD = Math.sqrt(disc);
          const r1 = (-v0 - sqrtD) / a;
          const r2 = (-v0 + sqrtD) / a;
          const candidates = [r1, r2].filter((r) => r >= 0 && r <= dt + 1e-6);
          if (candidates.length > 0) {
            tau = Math.min(...candidates);
          }
        }
      }

      const vTouch = v0 + a * tau;
      const impactSpeed = Math.abs(vTouch);
      const outcome = classifyLanding(impactSpeed);

      return {
        t: state.t + tau,
        altitude: 0,
        velocity: 0,
        acceleration: 0,
        mass,
        thrust: 0, // engine cutoff at touchdown
        gravity,
        landed: true,
        touchdownSpeed: impactSpeed,
        outcome
      };
    }

    return {
      t: state.t + dt,
      altitude: Math.max(0, nextAltitude),
      velocity: nextVelocity,
      acceleration: a,
      mass,
      thrust,
      gravity,
      landed: false,
      touchdownSpeed: null,
      outcome: null
    };
  }

  /**
   * Hover thrust helper [N] for student reference: F_hover = m * g
   */
  function computeHoverThrust(massKg, gravity) {
    return Math.max(0, massKg) * Math.max(0, gravity);
  }

  global.LunarPhysics = {
    DEFAULT_LUNAR_GRAVITY,
    TOUCHDOWN_THRESHOLDS,
    computeAcceleration,
    computeHoverThrust,
    createInitialState,
    classifyLanding,
    stepState
  };
})(window);
