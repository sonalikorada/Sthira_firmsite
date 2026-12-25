import mongoose from 'mongoose';
import fs from 'fs';
import { env } from './env';

export function ensureUploadDirs(): void {
  fs.mkdirSync(env.modelsUploadDir, { recursive: true });
  fs.mkdirSync(env.reportsUploadDir, { recursive: true });
}

export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.mongoUri);
  console.log(`[db] Connected to MongoDB: ${mongoose.connection.host}/${mongoose.connection.name}`);
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
