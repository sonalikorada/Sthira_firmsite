import { Request, Response, NextFunction } from 'express';
import bcrypt from 'bcrypt';
import { UserModel } from '../models/User';
import { AppError } from '../utils/errors';
import { signAuthToken, setAuthCookies, clearAuthCookies } from '../utils/auth';
import { logActivity } from '../services/activityService';

const SALT_ROUNDS = 10;

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { name, email, password } = req.body as { name: string; email: string; password: string };
    const normalizedEmail = email.toLowerCase();

    const existing = await UserModel.findOne({ email: normalizedEmail });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
    // New self-registered users default to Engineer role; Administrator is granted via seed/admin only.
    const user = await UserModel.create({
      name,
      email: normalizedEmail,
      passwordHash,
      role: 'Engineer'
    });

    const payload = {
      sub: String(user._id),
      email: user.email,
      role: user.role,
      name: user.name
    };
    const token = signAuthToken(payload);
    const csrfToken = setAuthCookies(res, token);

    await logActivity(user._id, 'USER_REGISTERED', 'User', String(user._id), `Registered ${user.email}`);

    res.status(201).json({
      success: true,
      data: {
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt
        },
        csrfToken
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { email, password } = req.body as { email: string; password: string };
    const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash');

    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new AppError('Invalid email or password.', 401);
    }

    const payload = {
      sub: String(user._id),
      email: user.email,
      role: user.role,
      name: user.name
    };
    const token = signAuthToken(payload);
    const csrfToken = setAuthCookies(res, token);

    await logActivity(user._id, 'USER_LOGIN', 'User', String(user._id), 'Signed in');

    res.status(200).json({
      success: true,
      data: {
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt
        },
        csrfToken
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function logout(req: Request, res: Response): Promise<void> {
  if (req.user) {
    await logActivity(req.user.sub, 'USER_LOGOUT', 'User', req.user.sub, 'Signed out');
  }
  clearAuthCookies(res);
  res.status(200).json({ success: true, message: 'Signed out.' });
}

export async function me(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError('Authentication required.', 401);
    }
    const user = await UserModel.findById(req.user.sub);
    if (!user) {
      clearAuthCookies(res);
      throw new AppError('Account no longer exists.', 401);
    }
    res.status(200).json({
      success: true,
      data: {
        user: {
          id: String(user._id),
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt
        }
      }
    });
  } catch (err) {
    next(err);
  }
}
