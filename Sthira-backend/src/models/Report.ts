import mongoose, { Schema, Document, Types } from 'mongoose';

export type ReportType = 'PDF' | 'CSV';

export interface IReport extends Document {
  simulationRef: Types.ObjectId;
  generatedBy: Types.ObjectId;
  reportType: ReportType;
  filePath: string;
  fileName: string;
  fileSize: number;
  createdAt: Date;
}

const reportSchema = new Schema<IReport>(
  {
    simulationRef: { type: Schema.Types.ObjectId, ref: 'Simulation', required: true },
    generatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reportType: { type: String, enum: ['PDF', 'CSV'], required: true },
    filePath: { type: String, required: true },
    fileName: { type: String, required: true },
    fileSize: { type: Number, required: true, min: 0 }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

reportSchema.index({ simulationRef: 1, createdAt: -1 });
reportSchema.index({ generatedBy: 1 });

export const ReportModel = mongoose.model<IReport>('Report', reportSchema);
