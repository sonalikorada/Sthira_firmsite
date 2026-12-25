import { Request, Response, NextFunction } from 'express';
import { UserModel } from '../models/User';
import { AppError } from '../utils/errors';
import { logActivity } from '../services/activityService';
import { UserRole } from '../utils/auth';

export async function listUsers(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const users = await UserModel.find().select('name email role createdAt updatedAt').sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: { users } });
  } catch (err) {
    next(err);
  }
}

export async function updateUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { role } = req.body as { role: UserRole };
    const user = await UserModel.findById(req.params.id);
    if (!user) throw new AppError('User not found.', 404);

    user.role = role;
    await user.save();
    await logActivity(req.user!.sub, 'USER_ROLE_UPDATED', 'User', String(user._id), `${user.email} -> ${role}`);

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          updatedAt: user.updatedAt
        }
      }
    });
  } catch (err) {
    next(err);
  }
}
