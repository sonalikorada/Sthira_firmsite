import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const isProd = process.env.NODE_ENV === 'production';

if (isProd && (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'replace_with_secure_secret')) {
  throw new Error('JWT_SECRET must be set to a strong unique secret in production.');
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lunar_lander',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-insecure-secret-change-in-env',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  uploadMaxBytes: (Number(process.env.UPLOAD_MAX_MB) || 50) * 1024 * 1024,
  modelsUploadDir: path.resolve(process.cwd(), 'uploads', 'models'),
  reportsUploadDir: path.resolve(process.cwd(), 'uploads', 'reports'),
  cookieName: 'll_auth_token',
  csrfCookieName: 'll_csrf_token'
};
