import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';
import { env } from '../config/env';
import { ISimulation } from '../models/Simulation';
import { ITelemetrySample } from '../models/Telemetry';

export interface GeneratedFileResult {
  filePath: string;
  fileName: string;
  fileSize: number;
}

export interface ReportModelInfo {
  modelName: string;
  fileName: string;
  fileType: string;
  version: string;
}

function csvCell(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export async function generateCsvReport(
  sim: ISimulation,
  telemetry: ITelemetrySample[]
): Promise<GeneratedFileResult> {
  const fileName = `simulation-${sim._id}-telemetry.csv`;
  const filePath = path.join(env.reportsUploadDir, fileName);

  const headerLines = [
    `# Lunar Lander Engineering Platform — Simulated Telemetry Export`,
    `# Educational Lander Engineering Prototype (Full Descent / Touchdown Test) — NOT flight-certified telemetry`,
    `# Simulation ID: ${sim._id}`,
    `# Mission: ${sim.missionName}`,
    `# Outcome: ${sim.landingOutcome}`,
    `# Touchdown Velocity (m/s): ${sim.metrics.touchdownVelocity ?? 'N/A'}`,
    `# Fuel Consumed (kg): ${sim.metrics.fuelConsumed.toFixed(3)}`,
    `# Generated: ${new Date().toISOString()}`,
    ['sequence', 'simTime_s', 'altitude_m', 'velocity_mps', 'acceleration_mps2', 'thrust_N', 'throttle', 'fuel_kg', 'mass_kg', 'suspensionCompression_m', 'groundReactionForce_N', 'reboundHeight_m', 'energyDissipated_J', 'phase'].join(',')
  ];

  const rows = telemetry.map((t) =>
    [
      t.sequence,
      t.simTime.toFixed(3),
      t.altitude.toFixed(3),
      t.velocity.toFixed(4),
      t.acceleration.toFixed(4),
      t.thrust.toFixed(2),
      t.throttle.toFixed(3),
      t.fuel.toFixed(3),
      t.mass.toFixed(3),
      (t.suspensionCompression ?? 0).toFixed(4),
      (t.groundReactionForce ?? 0).toFixed(2),
      (t.reboundHeight ?? 0).toFixed(4),
      (t.energyDissipated ?? 0).toFixed(2),
      t.phase ?? 'Powered Descent'
    ]
      .map(csvCell)
      .join(',')
  );

  const content = [...headerLines, ...rows].join('\n');
  await fs.promises.writeFile(filePath, content, 'utf8');
  const stat = await fs.promises.stat(filePath);
  return { filePath, fileName, fileSize: stat.size };
}

/* ============================================================================
   Professional A4 Aerospace Engineering PDF Report Generator
   - Consistent A4 margins (46 pt L/R, 58 pt T, 50 pt B)
   - Buffered pages for uniform running headers, footers & "Page X of Y"
   - Vector charts for Altitude, Velocity, Acceleration, Thrust & Fuel
   - Structured key-value tables with zero overflow or misaligned text
   ========================================================================== */

const MARGIN_X = 46;
const MARGIN_TOP = 58;
const MARGIN_BOTTOM = 50;
const PAGE_W = 595.28; // A4 width in pt
const PAGE_H = 841.89; // A4 height in pt
const CONTENT_W = PAGE_W - MARGIN_X * 2;

const COLORS = {
  ink: '#0B0D10',
  slate: '#1F2937',
  muted: '#6B7280',
  rule: '#D1D5DB',
  grid: '#E5E7EB',
  zebra: '#F8FAFC',
  panelBg: '#F3F4F6',
  gold: '#B07D2B',
  ok: '#15803D',
  warn: '#B45309',
  crit: '#B91C1C'
};

function outcomeColor(outcome: string): string {
  if (outcome === 'Nominal') return COLORS.ok;
  if (outcome === 'Caution') return COLORS.warn;
  if (outcome === 'Critical' || outcome === 'Aborted') return COLORS.crit;
  return COLORS.slate;
}

function drawSectionHeading(doc: PDFKit.PDFDocument, number: string, title: string, y: number): number {
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.gold).text(number, MARGIN_X, y, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLORS.ink).text(title, MARGIN_X + 26, y - 2, { lineBreak: false });
  const ruleY = y + 16;
  doc.moveTo(MARGIN_X, ruleY).lineTo(MARGIN_X + CONTENT_W, ruleY).strokeColor(COLORS.ink).lineWidth(0.9).stroke();
  return ruleY + 10;
}

function drawKeyValueTable(
  doc: PDFKit.PDFDocument,
  rows: Array<[string, string, string, string] | [string, string]>,
  startY: number
): number {
  const colW = CONTENT_W / 2;
  const rowH = 22;
  let y = startY;

  doc.rect(MARGIN_X, y, CONTENT_W, rows.length * rowH).strokeColor(COLORS.rule).lineWidth(0.6).stroke();

  rows.forEach((row, idx) => {
    if (idx % 2 === 1) {
      doc.rect(MARGIN_X + 0.5, y, CONTENT_W - 1, rowH).fillColor(COLORS.zebra).fill();
    }
    if (idx > 0) {
      doc.moveTo(MARGIN_X, y).lineTo(MARGIN_X + CONTENT_W, y).strokeColor(COLORS.grid).lineWidth(0.5).stroke();
    }

    if (row.length === 2) {
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(row[0], MARGIN_X + 8, y + 7, { width: 130, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink).text(row[1], MARGIN_X + 140, y + 6.5, { width: CONTENT_W - 148, align: 'right', lineBreak: false, ellipsis: true });
    } else {
      doc.moveTo(MARGIN_X + colW, y).lineTo(MARGIN_X + colW, y + rowH).strokeColor(COLORS.grid).lineWidth(0.5).stroke();

      // Left pair
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(row[0], MARGIN_X + 8, y + 7, { width: 122, lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink).text(row[1], MARGIN_X + 130, y + 6.5, { width: colW - 138, align: 'right', lineBreak: false, ellipsis: true });

      // Right pair
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text(row[2], MARGIN_X + colW + 8, y + 7, { width: 122, lineBreak: false, ellipsis: true });
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink).text(row[3], MARGIN_X + colW + 130, y + 6.5, { width: colW - 138, align: 'right', lineBreak: false, ellipsis: true });
    }

    y += rowH;
  });

  return y;
}

function drawVectorChart(
  doc: PDFKit.PDFDocument,
  opts: {
    x: number;
    y: number;
    w: number;
    h: number;
    title: string;
    unit: string;
    stroke: string;
    clampMinZero?: boolean;
    points: Array<{ x: number; y: number }>;
  }
): void {
  const { x, y, w, h, title, unit, stroke, clampMinZero, points } = opts;
  const padL = 42;
  const padR = 12;
  const padT = 22;
  const padB = 22;
  const plotX = x + padL;
  const plotY = y + padT;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  // Outer card frame
  doc.rect(x, y, w, h).fillColor('#FFFFFF').fill();
  doc.rect(x, y, w, h).strokeColor(COLORS.rule).lineWidth(0.6).stroke();

  // Title & unit
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(COLORS.ink).text(title, x + 10, y + 7, { lineBreak: false });
  doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted).text(unit, x + w - 58, y + 8, { width: 48, align: 'right', lineBreak: false });

  if (points.length < 2) {
    doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text('Insufficient telemetry samples.', plotX + 10, plotY + plotH / 2 - 4, { lineBreak: false });
    return;
  }

  let minX = points[0].x;
  let maxX = points[points.length - 1].x;
  if (maxX <= minX) maxX = minX + 1;

  let minY = Math.min(...points.map((p) => p.y));
  let maxY = Math.max(...points.map((p) => p.y));
  if (Math.abs(maxY - minY) < 1e-4) {
    minY -= 1;
    maxY += 1;
  } else {
    const pad = (maxY - minY) * 0.08;
    minY = clampMinZero ? Math.max(0, minY - pad) : minY - pad;
    maxY += pad;
  }

  // Horizontal grid lines (4 intervals)
  doc.font('Helvetica').fontSize(6.5).fillColor(COLORS.muted);
  for (let i = 0; i <= 3; i++) {
    const frac = i / 3;
    const gy = plotY + plotH - frac * plotH;
    const val = minY + frac * (maxY - minY);
    const label = Math.abs(val) < 0.05 ? '0' : Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(1);
    doc.moveTo(plotX, gy).lineTo(plotX + plotW, gy).strokeColor(COLORS.grid).lineWidth(0.5).stroke();
    doc.text(label, x + 4, gy - 3, { width: padL - 8, align: 'right', lineBreak: false });
  }

  // Plot border
  doc.rect(plotX, plotY, plotW, plotH).strokeColor('#CBD5E1').lineWidth(0.6).stroke();

  // X-axis labels
  doc.font('Helvetica').fontSize(6.5).fillColor(COLORS.muted);
  doc.text(`${minX.toFixed(1)}s`, plotX, plotY + plotH + 5, { width: 40, lineBreak: false });
  doc.text(`${((minX + maxX) / 2).toFixed(1)}s`, plotX + plotW / 2 - 20, plotY + plotH + 5, { width: 40, align: 'center', lineBreak: false });
  doc.text(`${maxX.toFixed(1)}s`, plotX + plotW - 40, plotY + plotH + 5, { width: 40, align: 'right', lineBreak: false });

  // Data polyline
  doc.save();
  doc.strokeColor(stroke).lineWidth(1.35);
  points.forEach((p, idx) => {
    const px = plotX + ((p.x - minX) / (maxX - minX)) * plotW;
    const py = plotY + plotH - ((p.y - minY) / (maxY - minY)) * plotH;
    if (idx === 0) doc.moveTo(px, py);
    else doc.lineTo(px, py);
  });
  doc.stroke();
  doc.restore();
}

export async function generatePdfReport(
  sim: ISimulation,
  telemetry: ITelemetrySample[],
  modelInfo?: ReportModelInfo | null
): Promise<GeneratedFileResult> {
  const fileName = `simulation-${sim._id}-report.pdf`;
  const filePath = path.join(env.reportsUploadDir, fileName);

  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: MARGIN_TOP, bottom: MARGIN_BOTTOM, left: MARGIN_X, right: MARGIN_X },
      bufferPages: true,
      info: {
        Title: `Lunar Lander Simulation Report — ${sim.missionName}`,
        Author: 'Sthira Lunar Lander Engineering Platform',
        Subject: 'Educational 1D Vertical Descent Simulation Report'
      }
    });
    const stream = fs.createWriteStream(filePath);

    stream.on('finish', resolve);
    stream.on('error', reject);
    doc.on('error', reject);

    doc.pipe(stream);

    const cfg = sim.configSnapshot;
    const m = sim.metrics;
    const initialThrottlePct =
      telemetry.length > 0 ? `${(telemetry[0].throttle * 100).toFixed(1)}%` : 'N/A';
    const activeSamples = telemetry.filter((t) => t.thrust > 0);
    const avgThrottlePct =
      activeSamples.length > 0
        ? `${((activeSamples.reduce((acc, s) => acc + s.throttle, 0) / activeSamples.length) * 100).toFixed(1)}%`
        : '0.0%';

    // ========================================================================
    // PAGE 1 — EXECUTIVE SUMMARY, CONFIGURATION & CALCULATED RESULTS
    // ========================================================================
    let y = MARGIN_TOP;

    // Title Banner
    doc.rect(MARGIN_X, y, CONTENT_W, 74).fillColor(COLORS.ink).fill();
    doc.rect(MARGIN_X, y, 4, 74).fillColor('#D4A45C').fill();

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#D4A45C').text(
      'STHIRA LUNAR LANDER PLATFORM  ·  FLIGHT SIMULATION REPORT',
      MARGIN_X + 18,
      y + 14,
      { characterSpacing: 0.8, lineBreak: false }
    );
    doc.font('Helvetica-Bold').fontSize(14).fillColor('#FFFFFF').text(sim.missionName, MARGIN_X + 18, y + 30, {
      width: CONTENT_W - 148,
      lineBreak: false,
      ellipsis: true
    });
    doc.font('Helvetica').fontSize(8).fillColor('#9CA3AF').text(
      `Simulation ID: ${sim._id}   |   Generated: ${new Date().toISOString().replace('T', ' ').slice(0, 19)} UTC`,
      MARGIN_X + 18,
      y + 53,
      { width: CONTENT_W - 145, lineBreak: false }
    );

    // Outcome Pill inside banner
    const outCol = outcomeColor(sim.landingOutcome);
    doc.roundedRect(MARGIN_X + CONTENT_W - 116, y + 24, 98, 26, 3).fillColor(outCol).fill();
    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#FFFFFF').text(
      sim.landingOutcome.toUpperCase(),
      MARGIN_X + CONTENT_W - 116,
      y + 32,
      { width: 98, align: 'center', lineBreak: false }
    );

    y += 92;

    // KPI Summary Strip (4 metrics)
    const kpiW = CONTENT_W / 4;
    const kpis: Array<[string, string, string]> = [
      ['DESCENT DURATION', `${m.duration.toFixed(2)} s`, 'Elapsed sim time'],
      ['TOUCHDOWN SPEED', m.touchdownVelocity !== null ? `${m.touchdownVelocity.toFixed(3)} m/s` : 'N/A', `Safe <= ${cfg.landingVelocityThreshold.toFixed(1)} m/s`],
      ['FUEL CONSUMED', `${m.fuelConsumed.toFixed(2)} kg`, `${m.fuelRemaining.toFixed(2)} kg remaining`],
      ['INITIAL / AVG THROTTLE', initialThrottlePct, `Burn avg: ${avgThrottlePct}`]
    ];
    doc.rect(MARGIN_X, y, CONTENT_W, 56).fillColor(COLORS.panelBg).fill();
    doc.rect(MARGIN_X, y, CONTENT_W, 56).strokeColor(COLORS.rule).lineWidth(0.6).stroke();
    kpis.forEach(([lbl, val, sub], idx) => {
      const kx = MARGIN_X + idx * kpiW;
      if (idx > 0) {
        doc.moveTo(kx, y + 8).lineTo(kx, y + 48).strokeColor(COLORS.rule).lineWidth(0.5).stroke();
      }
      doc.font('Helvetica-Bold').fontSize(6.8).fillColor(COLORS.muted).text(lbl, kx + 10, y + 10, { width: kpiW - 20, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(13).fillColor(COLORS.ink).text(val, kx + 10, y + 23, { width: kpiW - 20, lineBreak: false });
      doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted).text(sub, kx + 10, y + 41, { width: kpiW - 20, lineBreak: false });
    });

    y += 78;

    // Section 1 — Mission & Spacecraft Configuration
    y = drawSectionHeading(doc, '01', 'Mission Configuration & Spacecraft Asset (SI Units)', y);
    const modelLabel = modelInfo
      ? `${modelInfo.modelName} (${modelInfo.fileName || modelInfo.fileType})`
      : 'Default / Demo Fallback';

    y = drawKeyValueTable(
      doc,
      [
        ['Mission Name', sim.missionName],
        ['Lander CAD Model', modelLabel],
        ['Initial Altitude (h0)', `${cfg.initialAltitude.toFixed(2)} m`, 'Initial Descent Vel (v0)', `${cfg.initialDescentVelocity.toFixed(2)} m/s`],
        ['Dry Mass', `${cfg.dryMass.toFixed(2)} kg`, 'Initial Fuel Mass', `${cfg.initialFuelMass.toFixed(2)} kg`],
        ['Maximum Thrust (Tmax)', `${cfg.maxThrust.toFixed(0)} N`, 'Specific Impulse (Isp)', `${cfg.specificImpulse.toFixed(1)} s`],
        ['Lunar Gravity (g)', `${cfg.lunarGravity.toFixed(2)} m/s²`, 'Integration Step (dt)', `${cfg.timeStep.toFixed(3)} s`],
        ['Initial Throttle', initialThrottlePct, 'Average Active Throttle', avgThrottlePct],
        ['Nominal Threshold', `<= ${cfg.landingVelocityThreshold.toFixed(2)} m/s`, 'Duration Limit', `${cfg.duration.toFixed(0)} s`]
      ],
      y
    );

    y += 26;

    // Section 2 — Calculated Simulation Results
    y = drawSectionHeading(doc, '02', 'Calculated Simulation Results & Classification', y);
    y = drawKeyValueTable(
      doc,
      [
        ['Simulation Status', sim.status, 'Landing Classification', sim.landingOutcome],
        ['Total Descent Duration', `${m.duration.toFixed(2)} s`, 'Impact / Touchdown v', m.touchdownVelocity !== null ? `${m.touchdownVelocity.toFixed(3)} m/s` : 'No contact'],
        ['Impact Energy', m.impactEnergy !== undefined && m.impactEnergy !== null ? `${(m.impactEnergy / 1000).toFixed(3)} kJ` : 'N/A', 'Energy Dissipated', `${((m.energyDissipated ?? 0) / 1000).toFixed(3)} kJ`],
        ['Max Compression', `${(m.maxSuspensionCompression ?? 0).toFixed(4)} m`, 'Peak Ground Force', `${(m.peakGroundReactionForce ?? 0).toFixed(0)} N`],
        ['Max Rebound Height', `${(m.maxReboundHeight ?? 0).toFixed(4)} m`, 'Bounce Count', `${m.bounceCount ?? 0}`],
        ['Settling Time', m.settlingTime !== undefined && m.settlingTime !== null ? `${m.settlingTime.toFixed(2)} s` : 'N/A', 'Peak Contact |a|', `${(m.peakContactAcceleration ?? 0).toFixed(2)} m/s²`],
        ['Fuel Consumed', `${m.fuelConsumed.toFixed(3)} kg`, 'Bottomed Out', m.bottomedOut ? 'YES (WARNING)' : 'No']
      ],
      y
    );

    y += 18;

    // Classification criteria box
    doc.rect(MARGIN_X, y, CONTENT_W, 48).fillColor(COLORS.zebra).fill();
    doc.rect(MARGIN_X, y, 3, 48).fillColor(outCol).fill();
    doc.rect(MARGIN_X, y, CONTENT_W, 48).strokeColor(COLORS.rule).lineWidth(0.5).stroke();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.ink).text('Landing Classification Criteria (Configured Demonstration Thresholds)', MARGIN_X + 12, y + 9, { lineBreak: false });
    doc.font('Helvetica').fontSize(7.8).fillColor(COLORS.slate).text(
      `Nominal: |v_touch| <= ${cfg.landingVelocityThreshold.toFixed(1)} m/s   ·   Caution: ${cfg.landingVelocityThreshold.toFixed(1)} < |v_touch| <= ${(cfg.landingVelocityThreshold * 2).toFixed(1)} m/s   ·   Critical: |v_touch| > ${(cfg.landingVelocityThreshold * 2).toFixed(1)} m/s   ·   Aborted: prior to contact.`,
      MARGIN_X + 12,
      y + 24,
      { width: CONTENT_W - 22, lineGap: 2 }
    );

    y += 66;

    // Prototype Disclaimer Box (Page 1 bottom)
    doc.rect(MARGIN_X, y, CONTENT_W, 60).fillColor('#FFFBF2').fill();
    doc.rect(MARGIN_X, y, 3, 60).fillColor('#D4A45C').fill();
    doc.rect(MARGIN_X, y, CONTENT_W, 60).strokeColor('#E5D2AE').lineWidth(0.6).stroke();
    doc.font('Helvetica-Bold').fontSize(8).fillColor(COLORS.gold).text('EDUCATIONAL PROTOTYPE — MODEL LIMITATIONS', MARGIN_X + 12, y + 9, { lineBreak: false });
    doc.font('Helvetica').fontSize(7.8).fillColor(COLORS.slate).text(
      'This report documents simulated telemetry generated by an educational 1D vertical descent prototype (constant lunar gravity g = 1.62 m/s², vacuum environment with zero atmospheric drag, no horizontal drift, no attitude/6-DOF dynamics, no terrain slope impact, and no structural damage simulation). It is NOT flight-certified aerospace software and must not be used for real mission operations.',
      MARGIN_X + 12,
      y + 22,
      { width: CONTENT_W - 22, lineGap: 2.2 }
    );

    // ========================================================================
    // PAGE 2 — FIVE TELEMETRY VECTOR GRAPHS
    // ========================================================================
    doc.addPage();
    y = drawSectionHeading(doc, '03', 'Flight Telemetry Profiles (Simulated Data)', MARGIN_TOP);

    const gap = 14;
    const halfW = (CONTENT_W - gap) / 2;
    const chartH = 192;

    drawVectorChart(doc, {
      x: MARGIN_X,
      y,
      w: halfW,
      h: chartH,
      title: 'Altitude vs. Time',
      unit: 'm',
      stroke: '#0B0D10',
      clampMinZero: true,
      points: telemetry.map((p) => ({ x: p.simTime, y: p.altitude }))
    });

    drawVectorChart(doc, {
      x: MARGIN_X + halfW + gap,
      y,
      w: halfW,
      h: chartH,
      title: 'Vertical Velocity vs. Time',
      unit: 'm/s',
      stroke: '#B07D2B',
      points: telemetry.map((p) => ({ x: p.simTime, y: p.velocity }))
    });

    y += chartH + gap;

    drawVectorChart(doc, {
      x: MARGIN_X,
      y,
      w: halfW,
      h: chartH,
      title: 'Net Acceleration vs. Time',
      unit: 'm/s²',
      stroke: '#374151',
      points: telemetry.map((p) => ({ x: p.simTime, y: p.acceleration }))
    });

    drawVectorChart(doc, {
      x: MARGIN_X + halfW + gap,
      y,
      w: halfW,
      h: chartH,
      title: 'Engine Thrust vs. Time',
      unit: 'N',
      stroke: '#15803D',
      clampMinZero: true,
      points: telemetry.map((p) => ({ x: p.simTime, y: p.thrust }))
    });

    y += chartH + gap;

    drawVectorChart(doc, {
      x: MARGIN_X,
      y,
      w: halfW,
      h: 196,
      title: 'Suspension Compression vs. Time',
      unit: 'm',
      stroke: '#B07D2B',
      clampMinZero: true,
      points: telemetry.map((p) => ({ x: p.simTime, y: p.suspensionCompression ?? 0 }))
    });

    drawVectorChart(doc, {
      x: MARGIN_X + halfW + gap,
      y,
      w: halfW,
      h: 196,
      title: 'Ground Reaction Force vs. Time',
      unit: 'N',
      stroke: '#B91C1C',
      clampMinZero: true,
      points: telemetry.map((p) => ({ x: p.simTime, y: p.groundReactionForce ?? 0 }))
    });

    // ========================================================================
    // PAGE 3 — TELEMETRY SAMPLE TABLE & EVENT LOG
    // ========================================================================
    doc.addPage();
    y = drawSectionHeading(doc, '04', 'Sampled Telemetry Summary', MARGIN_TOP);

    const cols = [
      { label: 'TIME (s)', w: 68, align: 'right' as const },
      { label: 'ALTITUDE (m)', w: 80, align: 'right' as const },
      { label: 'VELOCITY (m/s)', w: 86, align: 'right' as const },
      { label: 'ACCEL (m/s²)', w: 82, align: 'right' as const },
      { label: 'THRUST (N)', w: 72, align: 'right' as const },
      { label: 'THROTTLE', w: 58, align: 'right' as const },
      { label: 'FUEL (kg)', w: CONTENT_W - 446, align: 'right' as const }
    ];

    // Table header
    doc.rect(MARGIN_X, y, CONTENT_W, 20).fillColor(COLORS.ink).fill();
    let cx = MARGIN_X;
    cols.forEach((c) => {
      doc.font('Helvetica-Bold').fontSize(7).fillColor('#FFFFFF').text(c.label, cx + 4, y + 6.5, {
        width: c.w - 8,
        align: c.align,
        lineBreak: false
      });
      cx += c.w;
    });
    y += 20;

    // Evenly sample up to 18 rows including first & last points
    const sampled: ITelemetrySample[] = [];
    if (telemetry.length <= 18) {
      sampled.push(...telemetry);
    } else {
      for (let i = 0; i < 18; i++) {
        const idx = Math.round((i / 17) * (telemetry.length - 1));
        sampled.push(telemetry[idx]);
      }
    }

    if (sampled.length === 0) {
      doc.rect(MARGIN_X, y, CONTENT_W, 22).strokeColor(COLORS.rule).lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(8).fillColor(COLORS.muted).text('No telemetry samples recorded.', MARGIN_X + 8, y + 7, { lineBreak: false });
      y += 22;
    } else {
      sampled.forEach((s, idx) => {
        if (idx % 2 === 1) {
          doc.rect(MARGIN_X, y, CONTENT_W, 18).fillColor(COLORS.zebra).fill();
        }
        doc.moveTo(MARGIN_X, y + 18).lineTo(MARGIN_X + CONTENT_W, y + 18).strokeColor(COLORS.grid).lineWidth(0.45).stroke();

        const vals = [
          s.simTime.toFixed(2),
          s.altitude.toFixed(2),
          s.velocity.toFixed(3),
          s.acceleration.toFixed(3),
          s.thrust.toFixed(0),
          `${(s.throttle * 100).toFixed(1)}%`,
          s.fuel.toFixed(2)
        ];
        cx = MARGIN_X;
        vals.forEach((val, ci) => {
          doc.font('Courier').fontSize(7.5).fillColor(COLORS.slate).text(val, cx + 4, y + 5.5, {
            width: cols[ci].w - 8,
            align: cols[ci].align,
            lineBreak: false
          });
          cx += cols[ci].w;
        });
        y += 18;
      });
    }

    y += 24;

    // Section 5 — Event Log with clean pagination check & proper text wrapping
    if (y > PAGE_H - MARGIN_BOTTOM - 90) {
      doc.addPage();
      y = MARGIN_TOP;
    }
    y = drawSectionHeading(doc, '05', 'Simulation Event Log', y);

    if (sim.events.length === 0) {
      doc.font('Helvetica').fontSize(8.5).fillColor(COLORS.muted).text('No events recorded.', MARGIN_X, y, { lineBreak: false });
    } else {
      const timeColW = 58;
      const lvlColW = 46;
      const msgX = MARGIN_X + timeColW + lvlColW + 10;
      const msgW = CONTENT_W - (msgX - MARGIN_X) - 4;

      for (const ev of sim.events) {
        doc.font('Helvetica').fontSize(8.2);
        const msgHeight = doc.heightOfString(ev.message, { width: msgW, lineGap: 1.5 });
        const rowH = Math.max(18, msgHeight + 8);

        if (y + rowH > PAGE_H - MARGIN_BOTTOM) {
          doc.addPage();
          y = drawSectionHeading(doc, '05', 'Simulation Event Log (Continued)', MARGIN_TOP);
        }

        doc.font('Courier-Bold').fontSize(7.5).fillColor(COLORS.muted).text(
          `T+${ev.simTime.toFixed(2)}s`,
          MARGIN_X,
          y + 4,
          { width: timeColW, lineBreak: false }
        );
        const lvlColor =
          ev.level === 'ok' ? COLORS.ok : ev.level === 'warn' ? COLORS.warn : ev.level === 'crit' ? COLORS.crit : COLORS.gold;
        doc.font('Helvetica-Bold').fontSize(7).fillColor(lvlColor).text(
          `[${ev.level.toUpperCase()}]`,
          MARGIN_X + timeColW,
          y + 4.5,
          { width: lvlColW, lineBreak: false }
        );
        doc.font('Helvetica').fontSize(8.2).fillColor(COLORS.slate).text(
          ev.message,
          msgX,
          y + 3.5,
          { width: msgW, lineGap: 1.5 }
        );

        y += rowH;
        doc.moveTo(MARGIN_X, y).lineTo(MARGIN_X + CONTENT_W, y).strokeColor(COLORS.grid).lineWidth(0.45).stroke();
      }
    }

    // Stamp consistent running header, footer & "Page X of Y" on EVERY page
    const pageRange = doc.bufferedPageRange();
    for (let i = 0; i < pageRange.count; i++) {
      doc.switchToPage(pageRange.start + i);

      // Temporarily clear top/bottom margins so header & footer text never triggers an extra blank page
      const savedTop = doc.page.margins.top;
      const savedBottom = doc.page.margins.bottom;
      doc.page.margins.top = 0;
      doc.page.margins.bottom = 0;

      // Running header (pages 2+)
      if (i > 0) {
        doc.font('Helvetica-Bold').fontSize(7).fillColor(COLORS.muted).text(
          'STHIRA LUNAR LANDER PLATFORM  ·  SIMULATION REPORT',
          MARGIN_X,
          28,
          { lineBreak: false }
        );
        doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted).text(
          sim.missionName,
          MARGIN_X + 260,
          28,
          { width: CONTENT_W - 260, align: 'right', lineBreak: false, ellipsis: true }
        );
        doc.moveTo(MARGIN_X, 40).lineTo(MARGIN_X + CONTENT_W, 40).strokeColor(COLORS.rule).lineWidth(0.5).stroke();
      }

      // Running footer (all pages)
      const fy = PAGE_H - 34;
      doc.moveTo(MARGIN_X, fy - 7).lineTo(MARGIN_X + CONTENT_W, fy - 7).strokeColor(COLORS.rule).lineWidth(0.5).stroke();
      doc.font('Helvetica').fontSize(7).fillColor(COLORS.muted).text(
        'Educational 1D Vertical Descent Prototype — Simulated Data (Not Flight-Certified)',
        MARGIN_X,
        fy,
        { lineBreak: false }
      );
      doc.font('Helvetica-Bold').fontSize(7).fillColor(COLORS.slate).text(
        `Page ${i + 1} of ${pageRange.count}`,
        MARGIN_X + CONTENT_W - 80,
        fy,
        { width: 80, align: 'right', lineBreak: false }
      );

      doc.page.margins.top = savedTop;
      doc.page.margins.bottom = savedBottom;
    }

    doc.end();
  });

  const stat = await fs.promises.stat(filePath);
  return { filePath, fileName, fileSize: stat.size };
}
