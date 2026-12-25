/**
 * Development seed script — configurable via backend/.env variables.
 * Never run with default passwords in production.
 */

import dotenv from 'dotenv';
import bcrypt from 'bcrypt';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { UserModel } from '../models/User';
import { MissionModel } from '../models/Mission';
import { UserRole } from '../utils/auth';

dotenv.config();

interface SeedUser {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

async function seed(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed script in production environment.');
  }

  await connectDatabase();

  const users: SeedUser[] = [
    {
      name: 'Development Admin',
      email: process.env.SEED_ADMIN_EMAIL || 'admin@lunarlander.local',
      password: process.env.SEED_ADMIN_PASSWORD || 'ChangeMeAdmin123!',
      role: 'Administrator'
    },
    {
      name: 'Development Engineer',
      email: process.env.SEED_ENGINEER_EMAIL || 'engineer@lunarlander.local',
      password: process.env.SEED_ENGINEER_PASSWORD || 'ChangeMeEng123!',
      role: 'Engineer'
    },
    {
      name: 'Development Viewer',
      email: process.env.SEED_VIEWER_EMAIL || 'viewer@lunarlander.local',
      password: process.env.SEED_VIEWER_PASSWORD || 'ChangeMeView123!',
      role: 'Viewer'
    }
  ];

  let engineerId = '';
  for (const u of users) {
    const existing = await UserModel.findOne({ email: u.email.toLowerCase() });
    if (!existing) {
      const passwordHash = await bcrypt.hash(u.password, 10);
      const created = await UserModel.create({
        name: u.name,
        email: u.email.toLowerCase(),
        passwordHash,
        role: u.role
      });
      console.log(`[seed] Created ${u.role}: ${created.email}`);
      if (u.role === 'Engineer') engineerId = String(created._id);
    } else {
      console.log(`[seed] Exists ${u.role}: ${existing.email}`);
      if (u.role === 'Engineer') engineerId = String(existing._id);
    }
  }

  // Create one clearly labeled sample mission if none exist
  const missionCount = await MissionModel.countDocuments();
  if (missionCount === 0 && engineerId) {
    const sample = await MissionModel.create({
      name: 'Sample Descent Baseline (Demo Parameters)',
      description:
        'Illustrative sample vertical descent profile using educational engineering parameters (SI units). Replace values with finalized spacecraft mass properties.',
      owner: engineerId,
      status: 'Ready',
      config: {
        initialAltitude: 150,
        initialDescentVelocity: 12,
        dryMass: 850,
        initialFuelMass: 250,
        maxThrust: 3800,
        specificImpulse: 310,
        lunarGravity: 1.62,
        landingVelocityThreshold: 2.0,
        duration: 180,
        timeStep: 0.05
      }
    });
    console.log(`[seed] Created sample mission: ${sample.name}`);
  }

  await disconnectDatabase();
  console.log('[seed] Completed.');
}

seed().catch((err) => {
  console.error('[seed] Failed:', err);
  process.exit(1);
});
