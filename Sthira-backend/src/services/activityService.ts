import { Types } from 'mongoose';
import { ActivityLogModel } from '../models/ActivityLog';

export async function logActivity(
  userId: string | Types.ObjectId,
  action: string,
  entityType: string,
  entityId = '',
  details = ''
): Promise<void> {
  try {
    await ActivityLogModel.create({
      userRef: userId,
      action,
      entityType,
      entityId: String(entityId),
      details
    });
  } catch (err) {
    console.warn('[activity] Failed to write activity log:', err);
  }
}
