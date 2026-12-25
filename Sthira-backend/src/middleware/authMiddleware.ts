import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/errors';
import { AuthTokenPayload, UserRole, verifyAuthToken } from '../utils/auth';

declare global {
  namespace Express {
    interface Request {
      user?: AuthTokenPayload;
    }
  }
}

export function extractTokenFromRequest(req: Request): string | null {
  const cookieToken = req.cookies?.[env.cookieName];
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function authenticate(req: Request, _res: Response, next: NextFunction): void {
  const token = extractTokenFromRequest(req);
  if (!token) {
    next(new AppError('Authentication required.', 401));
    return;
  }

  try {
    req.user = verifyAuthToken(token);
    next();
  } catch {
    next(new AppError('Invalid or expired session token.', 401));
  }
}

export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError('Authentication required.', 401));
      return;
    }
    if (!roles.includes(req.user.role)) {
      next(new AppError('Insufficient permissions for this action.', 403));
      return;
    }
    next();
  };
}

/**
 * Double-submit CSRF check for state-changing requests authenticated via cookies.
 * Requests without auth cookies (e.g. login/register) or using explicit Bearer header bypass.
 */
export function verifyCsrf(req: Request, _res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const hasCookieAuth = Boolean(req.cookies?.[env.cookieName]);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));
  if (!hasCookieAuth || hasBearer) {
    next();
    return;
  }

  const csrfCookie = req.cookies?.[env.csrfCookieName];
  const csrfHeader = req.headers['x-csrf-token'];
  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) {
    next(new AppError('Invalid CSRF token.', 403));
    return;
  }

  next();
}
