/* ==========================================================================
   simulation.js — Educational Landing Simulation UI & Canvas Visualizer
   Separates DOM / rendering logic from physics calculations (js/physics.js).
   ========================================================================== */

(function () {
  'use strict';

  const P = window.LunarPhysics;
  if (!P) return;

  // Fixed physics step for numerical stability (seconds)
  const FIXED_DT = 0.02;
  const CHART_SAMPLE_INTERVAL = 0.1; // s — keeps charts smooth & responsive

  // DOM References
  const el = {
    altInput: document.getElementById('sim-init-alt'),
    altRange: document.getElementById('sim-init-alt-range'),
    velInput: document.getElementById('sim-init-vel'),
    velRange: document.getElementById('sim-init-vel-range'),
    massInput: document.getElementById('sim-mass'),
    massRange: document.getElementById('sim-mass-range'),
    thrustInput: document.getElementById('sim-thrust'),
    thrustRange: document.getElementById('sim-thrust-range'),
    gravityInput: document.getElementById('sim-gravity'),
    hoverHint: document.getElementById('sim-hover-hint'),

    btnStart: document.getElementById('sim-btn-start'),
    btnPause: document.getElementById('sim-btn-pause'),
    btnReset: document.getElementById('sim-btn-reset'),

    outAlt: document.getElementById('tel-alt'),
    outVel: document.getElementById('tel-vel'),
    outAcc: document.getElementById('tel-acc'),
    outThrust: document.getElementById('tel-thrust'),
    outTime: document.getElementById('tel-time'),
    outStatus: document.getElementById('tel-status'),
    stageReadout: document.getElementById('sim-stage-mode'),

    canvas: document.getElementById('sim-canvas'),
    logBody: document.getElementById('sim-log-body'),
    btnClearLog: document.getElementById('sim-log-clear'),
    altChartCanvas: document.getElementById('chart-altitude'),
    velChartCanvas: document.getElementById('chart-velocity')
  };

  if (!el.canvas) return;

  const ctx = el.canvas.getContext('2d');
  const charts = window.LunarCharts
    ? window.LunarCharts.createSimulationCharts(el.altChartCanvas, el.velChartCanvas)
    : null;

  let state = null;
  let maxAltitudeRef = 100;
  let running = false;
  let rafId = null;
  let lastFrameMs = 0;
  let accumulator = 0;
  let lastChartTime = -CHART_SAMPLE_INTERVAL;

  function readParams() {
    return {
      initialAltitude: Math.max(1, parseFloat(el.altInput.value) || 100),
      initialDescentVelocity: Math.max(0, parseFloat(el.velInput.value) || 0),
      mass: Math.max(1, parseFloat(el.massInput.value) || 1000),
      thrust: Math.max(0, parseFloat(el.thrustInput.value) || 0),
      gravity: Math.max(0.01, parseFloat(el.gravityInput.value) || P.DEFAULT_LUNAR_GRAVITY)
    };
  }

  function updateHoverHint() {
    if (!el.hoverHint) return;
    const p = readParams();
    const hover = P.computeHoverThrust(p.mass, p.gravity);
    el.hoverHint.textContent = `Hover thrust (a = 0): ${hover.toFixed(0)} N`;
  }

  function appendLog(t, level, message) {
    if (!el.logBody) return;
    const row = document.createElement('div');
    row.className = 'log-entry';

    const tSpan = document.createElement('span');
    tSpan.className = 'log-entry__time';
    tSpan.textContent = `T+${t.toFixed(2)}s`;

    const lSpan = document.createElement('span');
    lSpan.className = `log-entry__level--${level}`;
    lSpan.textContent = level.toUpperCase();

    const mSpan = document.createElement('span');
    mSpan.textContent = message;

    row.appendChild(tSpan);
    row.appendChild(lSpan);
    row.appendChild(mSpan);
    el.logBody.appendChild(row);
    el.logBody.scrollTop = el.logBody.scrollHeight;
  }

  function clearLog() {
    if (el.logBody) {
      el.logBody.innerHTML = '';
    }
  }

  function setStatusBadge(text, modifier) {
    el.outStatus.className = 'telemetry-status__badge';
    if (modifier) {
      el.outStatus.classList.add(modifier);
    }
    el.outStatus.textContent = text;
  }

  function renderTelemetry() {
    el.outAlt.textContent = state.altitude.toFixed(2);
    el.outVel.textContent = state.velocity.toFixed(2);
    el.outAcc.textContent = state.acceleration.toFixed(2);
    el.outThrust.textContent = state.thrust.toFixed(0);
    el.outTime.textContent = state.t.toFixed(2);

    if (state.landed && state.outcome) {
      const mod =
        state.outcome.severity === 'ok'
          ? 'is-nominal'
          : state.outcome.severity === 'warn'
            ? 'is-warning'
            : 'is-critical';
      setStatusBadge(state.outcome.label, mod);
      if (el.stageReadout) el.stageReadout.textContent = `TOUCHDOWN: ${state.touchdownSpeed.toFixed(2)} m/s`;
    } else if (running) {
      setStatusBadge('Descending (Simulated)', 'is-active');
      if (el.stageReadout) el.stageReadout.textContent = 'SIMULATION RUNNING';
    } else if (state.t > 0) {
      setStatusBadge('Paused', 'is-warning');
      if (el.stageReadout) el.stageReadout.textContent = 'PAUSED';
    } else {
      setStatusBadge('Ready', '');
      if (el.stageReadout) el.stageReadout.textContent = 'STANDBY — EDUCATIONAL PROTOTYPE';
    }
  }

  function resizeCanvas() {
    const wrap = el.canvas.parentElement;
    if (!wrap) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = wrap.clientWidth;
    const height = Math.max(460, wrap.clientHeight);
    el.canvas.width = Math.floor(width * dpr);
    el.canvas.height = Math.floor(height * dpr);
    el.canvas.style.width = `${width}px`;
    el.canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function drawScene() {
    const wrap = el.canvas.parentElement;
    const w = wrap ? wrap.clientWidth : el.canvas.clientWidth;
    const h = wrap ? Math.max(460, wrap.clientHeight) : 490;

    // Background space
    ctx.fillStyle = '#090B0E';
    ctx.fillRect(0, 0, w, h);

    // Subtle engineering reference grid
    ctx.strokeStyle = 'rgba(229, 231, 235, 0.045)';
    ctx.lineWidth = 1;
    const gridStep = 40;
    for (let x = 0; x < w; x += gridStep) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += gridStep) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(w, y + 0.5);
      ctx.stroke();
    }

    const groundY = h - 78;
    const topMargin = 48;
    const usableH = Math.max(120, groundY - topMargin);
    const centerX = w * 0.52;

    // Altitude Ruler on the left
    const rulerX = Math.max(54, w * 0.14);
    ctx.strokeStyle = 'rgba(229, 231, 235, 0.2)';
    ctx.beginPath();
    ctx.moveTo(rulerX, topMargin);
    ctx.lineTo(rulerX, groundY);
    ctx.stroke();

    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.fillStyle = '#6B7280';
    ctx.textAlign = 'right';
    const ticks = 5;
    for (let i = 0; i <= ticks; i++) {
      const frac = i / ticks;
      const tickY = groundY - frac * usableH;
      const altLabel = (frac * maxAltitudeRef).toFixed(0);
      ctx.strokeStyle = 'rgba(229, 231, 235, 0.25)';
      ctx.beginPath();
      ctx.moveTo(rulerX - 6, tickY);
      ctx.lineTo(rulerX, tickY);
      ctx.stroke();
      ctx.fillText(`${altLabel} m`, rulerX - 10, tickY + 3);
    }

    // Lunar Surface Datum (slightly cratered regolith silhouette)
    ctx.fillStyle = '#14171C';
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w * 0.18, groundY);
    ctx.lineTo(w * 0.24, groundY - 4);
    ctx.lineTo(w * 0.34, groundY);
    ctx.lineTo(w * 0.68, groundY);
    ctx.lineTo(w * 0.76, groundY - 5);
    ctx.lineTo(w * 0.85, groundY - 2);
    ctx.lineTo(w, groundY + 1);
    ctx.lineTo(w, h);
    ctx.lineTo(0, h);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(229, 231, 235, 0.42)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, groundY);
    ctx.lineTo(w, groundY);
    ctx.stroke();

    // Label datum
    ctx.fillStyle = '#9CA3AF';
    ctx.textAlign = 'right';
    ctx.fillText('LUNAR SURFACE  Y = 0.0 m', w - 18, groundY + 20);

    // Clamp displayed altitude ratio cleanly to [0, 1]
    // If lander climbs slightly above initial maxAltitudeRef, expand scale dynamically
    if (state.altitude > maxAltitudeRef) {
      maxAltitudeRef = Math.ceil(state.altitude / 50) * 50;
    }
    const altFrac = Math.max(0, Math.min(1, state.altitude / Math.max(1, maxAltitudeRef)));
    const footpadY = groundY - altFrac * usableH;

    // Horizontal dashed altitude marker from ruler to lander
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(212, 164, 92, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rulerX, footpadY);
    ctx.lineTo(centerX - 38, footpadY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw simplified engineering lander silhouette (bottom of footpads at footpadY)
    ctx.save();
    ctx.translate(centerX, footpadY);

    // Thrust Plume (only when thrust > 0 and not landed)
    if (!state.landed && state.thrust > 0 && (running || state.t > 0)) {
      const hoverThrust = Math.max(1, P.computeHoverThrust(state.mass, state.gravity));
      const ratio = Math.min(2.2, state.thrust / hoverThrust);
      const plumeLen = 14 + ratio * 26;
      const grad = ctx.createLinearGradient(0, -14, 0, plumeLen);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      grad.addColorStop(0.35, 'rgba(212, 164, 92, 0.65)');
      grad.addColorStop(1, 'rgba(212, 164, 92, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-7, -14);
      ctx.lineTo(7, -14);
      ctx.lineTo(10 + ratio * 4, plumeLen);
      ctx.lineTo(-(10 + ratio * 4), plumeLen);
      ctx.closePath();
      ctx.fill();
    }

    // Contact shadow on lunar surface
    const shadowScale = 1 - altFrac * 0.55;
    ctx.fillStyle = `rgba(0, 0, 0, ${0.45 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(0, groundY - footpadY + 2, 34 * shadowScale, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Landing Legs
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 2;
    ctx.beginPath();
    // Left leg
    ctx.moveTo(-14, -26);
    ctx.lineTo(-28, -2);
    ctx.moveTo(-15, -20);
    ctx.lineTo(-24, -10);
    // Right leg
    ctx.moveTo(14, -26);
    ctx.lineTo(28, -2);
    ctx.moveTo(15, -20);
    ctx.lineTo(24, -10);
    ctx.stroke();

    // Footpads
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-34, -1);
    ctx.lineTo(-22, -1);
    ctx.moveTo(22, -1);
    ctx.lineTo(34, -1);
    ctx.stroke();

    // Engine Bell
    ctx.fillStyle = '#191D23';
    ctx.strokeStyle = '#D4A45C';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-5, -22);
    ctx.lineTo(5, -22);
    ctx.lineTo(8, -12);
    ctx.lineTo(-8, -12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Main Bus / Descent Stage
    ctx.fillStyle = '#191D23';
    ctx.strokeStyle = '#E5E7EB';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.rect(-17, -40, 34, 18);
    ctx.fill();
    ctx.stroke();

    // Upper Payload Module / Sensor Deck
    ctx.fillStyle = '#21262E';
    ctx.strokeStyle = '#D4A45C';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.rect(-11, -50, 22, 10);
    ctx.fill();
    ctx.stroke();

    // Velocity vector arrow next to lander
    if (!state.landed && Math.abs(state.velocity) > 0.05) {
      const arrowLen = Math.max(-44, Math.min(44, -state.velocity * 2.2));
      const vx = 48;
      const vy = -30;
      ctx.strokeStyle = '#D4A45C';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(vx, vy);
      ctx.lineTo(vx, vy + arrowLen);
      ctx.stroke();
      const dir = arrowLen >= 0 ? 1 : -1;
      ctx.fillStyle = '#D4A45C';
      ctx.beginPath();
      ctx.moveTo(vx, vy + arrowLen + dir * 5);
      ctx.lineTo(vx - 3.5, vy + arrowLen - dir * 1);
      ctx.lineTo(vx + 3.5, vy + arrowLen - dir * 1);
      ctx.closePath();
      ctx.fill();
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`v = ${state.velocity.toFixed(1)} m/s`, vx + 8, vy + 3);
    }

    ctx.restore();

    // Subtle ground contact ring on critical/nominal touchdown
    if (state.landed && state.outcome) {
      const color =
        state.outcome.severity === 'ok'
          ? '#22C55E'
          : state.outcome.severity === 'warn'
            ? '#F59E0B'
            : '#DC2626';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(centerX - 42, groundY - 62, 84, 62);
      ctx.fillStyle = color;
      ctx.font = '10px "IBM Plex Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(state.outcome.code, centerX, groundY - 70);
    }
  }

  function resetSimulation() {
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    const params = readParams();
    maxAltitudeRef = Math.max(10, params.initialAltitude);
    state = P.createInitialState(params);
    accumulator = 0;
    lastChartTime = -CHART_SAMPLE_INTERVAL;

    if (charts) {
      charts.reset();
      charts.push(state.t, state.altitude, state.velocity);
    }

    clearLog();
    appendLog(
      0,
      'info',
      `Initialized: h0=${state.altitude.toFixed(1)} m, v0=${state.velocity.toFixed(1)} m/s, m=${state.mass.toFixed(0)} kg, g=${state.gravity.toFixed(2)} m/s².`
    );
    updateHoverHint();
    renderTelemetry();
    drawScene();

    el.btnStart.textContent = 'Start Simulation';
    el.btnPause.disabled = true;
  }

  function startSimulation() {
    if (state.landed) {
      resetSimulation();
    }
    if (running) return;
    running = true;
    lastFrameMs = performance.now();
    el.btnStart.textContent = 'Running...';
    el.btnPause.disabled = false;
    appendLog(state.t, 'info', state.t === 0 ? 'Simulation started.' : 'Simulation resumed.');
    renderTelemetry();
    rafId = requestAnimationFrame(loop);
  }

  function pauseSimulation() {
    if (!running) return;
    running = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    el.btnStart.textContent = 'Resume';
    el.btnPause.disabled = true;
    appendLog(state.t, 'warn', `Simulation paused at h=${state.altitude.toFixed(2)} m.`);
    renderTelemetry();
    drawScene();
  }

  function loop(nowMs) {
    if (!running) return;
    const rawDt = Math.min(0.05, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    accumulator += rawDt;

    const liveControls = readParams();

    while (accumulator >= FIXED_DT && !state.landed) {
      state = P.stepState(state, FIXED_DT, liveControls);
      accumulator -= FIXED_DT;

      if (charts && state.t - lastChartTime >= CHART_SAMPLE_INTERVAL) {
        charts.push(state.t, state.altitude, state.velocity);
        lastChartTime = state.t;
      }
    }

    if (state.landed) {
      if (charts) {
        charts.push(state.t, 0, -state.touchdownSpeed);
      }
      running = false;
      el.btnStart.textContent = 'Start Simulation';
      el.btnPause.disabled = true;
      appendLog(state.t, state.outcome.severity, state.outcome.detail);
      renderTelemetry();
      drawScene();
      return;
    }

    renderTelemetry();
    drawScene();
    rafId = requestAnimationFrame(loop);
  }

  // Pair number input and range slider bidirectionally
  function bindPair(numInput, rangeInput, onChange) {
    if (!numInput || !rangeInput) return;
    numInput.addEventListener('input', () => {
      rangeInput.value = numInput.value;
      onChange();
    });
    rangeInput.addEventListener('input', () => {
      numInput.value = rangeInput.value;
      onChange();
    });
  }

  bindPair(el.altInput, el.altRange, () => {
    if (!running && state.t === 0) resetSimulation();
  });
  bindPair(el.velInput, el.velRange, () => {
    if (!running && state.t === 0) resetSimulation();
  });
  bindPair(el.massInput, el.massRange, () => {
    updateHoverHint();
    if (!running && state.t === 0) resetSimulation();
  });
  bindPair(el.thrustInput, el.thrustRange, () => {
    if (running) {
      const tVal = Math.max(0, parseFloat(el.thrustInput.value) || 0);
      state.thrust = tVal;
    } else if (state.t === 0) {
      resetSimulation();
    }
  });
  el.gravityInput.addEventListener('input', () => {
    updateHoverHint();
    if (!running && state.t === 0) resetSimulation();
  });

  el.btnStart.addEventListener('click', startSimulation);
  el.btnPause.addEventListener('click', pauseSimulation);
  el.btnReset.addEventListener('click', resetSimulation);
  if (el.btnClearLog) {
    el.btnClearLog.addEventListener('click', clearLog);
  }

  window.addEventListener('resize', () => {
    resizeCanvas();
    drawScene();
  });

  resizeCanvas();
  resetSimulation();
})();
