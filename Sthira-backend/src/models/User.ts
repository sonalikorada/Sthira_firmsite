import mongoose, { Schema, Document } from 'mongoose';
import { UserRole } from '../utils/auth';

export interface IUser extends Document {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['Administrator', 'Engineer', 'Viewer'], default: 'Engineer' }
  },
  { timestamps: true }
);

userSchema.index({ role: 1 });

export const UserModel = mongoose.model<IUser>('User', userSchema);
