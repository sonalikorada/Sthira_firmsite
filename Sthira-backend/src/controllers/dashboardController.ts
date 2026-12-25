import { Request, Response, NextFunction } from 'express';
import { MissionModel } from '../models/Mission';
import { SimulationModel } from '../models/Simulation';
import { ModelAssetModel } from '../models/ModelAsset';
import { ReportModel } from '../models/Report';

export async function getDashboardOverview(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [
      activeMission,
      totalSimulations,
      nominalCount,
      cautionCount,
      criticalCount,
      abortedCount,
      modelCount,
      recentSimulations,
      recentReports
    ] = await Promise.all([
      MissionModel.findOne({ status: { $in: ['Active', 'Ready'] } })
        .sort({ updatedAt: -1 })
        .select('name status config updatedAt'),
      SimulationModel.countDocuments(),
      SimulationModel.countDocuments({ landingOutcome: 'Nominal' }),
      SimulationModel.countDocuments({ landingOutcome: 'Caution' }),
      SimulationModel.countDocuments({ landingOutcome: 'Critical' }),
      SimulationModel.countDocuments({ landingOutcome: 'Aborted' }),
      ModelAssetModel.countDocuments(),
      SimulationModel.find()
        .populate('userRef', 'name')
        .sort({ createdAt: -1 })
        .limit(8)
        .select('missionName status landingOutcome metrics createdAt userRef'),
      ReportModel.find()
        .populate('simulationRef', 'missionName landingOutcome')
        .sort({ createdAt: -1 })
        .limit(5)
        .select('reportType fileName fileSize createdAt simulationRef')
    ]);

    res.status(200).json({
      success: true,
      data: {
        activeMission,
        stats: {
          totalSimulations,
          successfulLandings: nominalCount,
          failedLandings: criticalCount + abortedCount,
          cautionLandings: cautionCount,
          availableModels: modelCount
        },
        outcomeDistribution: [
          { outcome: 'Nominal', count: nominalCount },
          { outcome: 'Caution', count: cautionCount },
          { outcome: 'Critical', count: criticalCount },
          { outcome: 'Aborted', count: abortedCount }
        ],
        recentSimulations,
        recentReports
      }
    });
  } catch (err) {
    next(err);
  }
}
