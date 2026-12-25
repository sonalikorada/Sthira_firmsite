import { Request, Response, NextFunction } from 'express';
import { ZodError, ZodSchema } from 'zod';
import { AppError } from '../utils/errors';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: err.message,
      details: err.details
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: 'Validation failed',
      details: err.flatten().fieldErrors
    });
    return;
  }

  const anyErr = err as { code?: number; name?: string; message?: string };
  if (anyErr?.code === 11000) {
    res.status(409).json({
      success: false,
      error: 'A record with that unique value already exists.'
    });
    return;
  }

  if (anyErr?.name === 'CastError') {
    res.status(400).json({
      success: false,
      error: 'Invalid identifier format.'
    });
    return;
  }

  console.error('[error]', err);
  res.status(500).json({
    success: false,
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : anyErr?.message || 'Internal server error'
  });
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    error: 'API route not found.'
  });
}

export function validateBody(schema: ZodSchema) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      next(parsed.error);
      return;
    }
    req.body = parsed.data;
    next();
  };
}
