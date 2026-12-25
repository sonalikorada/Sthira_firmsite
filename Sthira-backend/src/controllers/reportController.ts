import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import { SimulationModel } from '../models/Simulation';
import { MissionModel } from '../models/Mission';
import { TelemetryModel } from '../models/Telemetry';
import { ReportModel } from '../models/Report';
import { AppError } from '../utils/errors';
import { generateCsvReport, generatePdfReport, ReportModelInfo } from '../services/reportService';
import { logActivity } from '../services/activityService';

export async function generateReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { simulationId, reportType } = req.body as { simulationId: string; reportType: 'PDF' | 'CSV' };
    const sim = await SimulationModel.findById(simulationId);
    if (!sim) throw new AppError('Simulation not found.', 404);

    // Fetch linked CAD model metadata safely without modifying existing DB records
    let modelInfo: ReportModelInfo | null = null;
    try {
      const mission = await MissionModel.findById(sim.missionRef)
        .populate('modelRef', 'modelName originalFileName fileType version')
        .select('modelRef');
      const populated = mission?.modelRef as unknown as
        | { modelName?: string; originalFileName?: string; fileType?: string; version?: string }
        | null
        | undefined;
      if (populated && populated.modelName) {
        modelInfo = {
          modelName: populated.modelName,
          fileName: populated.originalFileName || '',
          fileType: populated.fileType || '',
          version: populated.version || ''
        };
      }
    } catch {
      modelInfo = null;
    }

    const telemetry = await TelemetryModel.find({ simulationRef: sim._id }).sort({ sequence: 1 });
    const fileResult =
      reportType === 'PDF'
        ? await generatePdfReport(sim, telemetry, modelInfo)
        : await generateCsvReport(sim, telemetry);

    const report = await ReportModel.create({
      simulationRef: sim._id,
      generatedBy: req.user!.sub,
      reportType,
      filePath: fileResult.filePath,
      fileName: fileResult.fileName,
      fileSize: fileResult.fileSize
    });

    await logActivity(
      req.user!.sub,
      'REPORT_GENERATED',
      'Report',
      String(report._id),
      `${reportType} report for ${sim.missionName}`
    );

    res.status(201).json({ success: true, data: { report } });
  } catch (err) {
    next(err);
  }
}

export async function listReports(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const reports = await ReportModel.find()
      .populate('simulationRef', 'missionName landingOutcome status createdAt')
      .populate('generatedBy', 'name email role')
      .sort({ createdAt: -1 })
      .limit(100);

    res.status(200).json({ success: true, data: { reports } });
  } catch (err) {
    next(err);
  }
}

export async function downloadReport(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const report = await ReportModel.findById(req.params.id);
    if (!report) throw new AppError('Report not found.', 404);

    if (!fs.existsSync(report.filePath)) {
      throw new AppError('Stored report file is missing on server.', 404);
    }

    res.download(report.filePath, report.fileName);
  } catch (err) {
    next(err);
  }
}
