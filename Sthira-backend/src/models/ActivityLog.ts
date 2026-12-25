import mongoose, { Schema, Document, Types } from 'mongoose';

export interface IActivityLog extends Document {
  userRef: Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  details?: string;
  timestamp: Date;
}

const activityLogSchema = new Schema<IActivityLog>(
  {
    userRef: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true, trim: true },
    entityType: { type: String, required: true, trim: true },
    entityId: { type: String, default: '' },
    details: { type: String, default: '' },
    timestamp: { type: Date, default: Date.now }
  },
  { versionKey: false }
);

activityLogSchema.index({ timestamp: -1 });
activityLogSchema.index({ userRef: 1, timestamp: -1 });

export const ActivityLogModel = mongoose.model<IActivityLog>('ActivityLog', activityLogSchema);
