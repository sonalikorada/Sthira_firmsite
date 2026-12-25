import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ISimulationConfig {
  initialAltitude: number;          // m
  initialDescentVelocity: number;   // m/s (positive downward input)
  dryMass: number;                  // kg
  initialFuelMass: number;          // kg
  maxThrust: number;                // N
  specificImpulse: number;          // s
  lunarGravity: number;             // m/s² (default 1.62)
  landingVelocityThreshold: number; // m/s (max nominal safe speed)
  duration: number;                 // s (max simulation duration)
  timeStep: number;                 // s (dt)
  // Optional suspension & contact parameters (backwards-compatible with existing records)
  springStiffness?: number;         // N/m
  dampingCoefficient?: number;      // N·s/m
  maxCompression?: number;          // m
  surfaceStiffnessFactor?: number;  // (0..1]
  autoShutdownOnTouchdown?: boolean;
  // Optional Lander Configuration & simulation mode fields
  simulationMode?: 'Full Descent' | 'Touchdown Test';
  totalMass?: number;               // kg (Touchdown Test override)
  legSpread?: number;               // m (footpad span diameter)
  legLength?: number;               // m
  bodyWidth?: number;               // m
  footpadDiameter?: number;         // m
  groundClearance?: number;         // m
  comHeight?: number;               // m
  verticalTouchdownSpeed?: number;  // m/s
  horizontalDrift?: number;         // m/s
  surfaceSlope?: number;            // degrees
}

export interface IMission extends Document {
  name: string;
  description: string;
  owner: Types.ObjectId;
  modelRef?: Types.ObjectId | null;
  config: ISimulationConfig;
  status: 'Draft' | 'Ready' | 'Active' | 'Archived';
  createdAt: Date;
  updatedAt: Date;
}

const simConfigSchema = new Schema<ISimulationConfig>(
  {
    initialAltitude: { type: Number, required: true, min: 1, max: 50000 },
    initialDescentVelocity: { type: Number, required: true, min: 0, max: 500 },
    dryMass: { type: Number, required: true, min: 1, max: 100000 },
    initialFuelMass: { type: Number, required: true, min: 0, max: 100000 },
    maxThrust: { type: Number, required: true, min: 0, max: 500000 },
    specificImpulse: { type: Number, required: true, min: 10, max: 2000 },
    lunarGravity: { type: Number, required: true, default: 1.62, min: 0.1, max: 25 },
    landingVelocityThreshold: { type: Number, required: true, default: 2.0, min: 0.1, max: 20 },
    duration: { type: Number, required: true, default: 300, min: 5, max: 3600 },
    timeStep: { type: Number, required: true, default: 0.05, min: 0.005, max: 0.5 },
    springStiffness: { type: Number, min: 1000, max: 5000000, default: 120000 },
    dampingCoefficient: { type: Number, min: 0, max: 500000, default: 9500 },
    maxCompression: { type: Number, min: 0.02, max: 5, default: 0.35 },
    surfaceStiffnessFactor: { type: Number, min: 0.1, max: 1.0, default: 0.9 },
    autoShutdownOnTouchdown: { type: Boolean, default: true },
    simulationMode: { type: String, enum: ['Full Descent', 'Touchdown Test'], default: 'Full Descent' },
    totalMass: { type: Number, min: 1, max: 100000 },
    legSpread: { type: Number, min: 0.5, max: 40 },
    legLength: { type: Number, min: 0.2, max: 20 },
    bodyWidth: { type: Number, min: 0.2, max: 30 },
    footpadDiameter: { type: Number, min: 0.05, max: 5 },
    groundClearance: { type: Number, min: 0.05, max: 15 },
    comHeight: { type: Number, min: 0.05, max: 30 },
    verticalTouchdownSpeed: { type: Number, min: 0, max: 100 },
    horizontalDrift: { type: Number, min: -30, max: 30 },
    surfaceSlope: { type: Number, min: -45, max: 45 }
  },
  { _id: false }
);

const missionSchema = new Schema<IMission>(
  {
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, default: '', trim: true, maxlength: 1500 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    modelRef: { type: Schema.Types.ObjectId, ref: 'Model', default: null },
    config: { type: simConfigSchema, required: true },
    status: { type: String, enum: ['Draft', 'Ready', 'Active', 'Archived'], default: 'Ready' }
  },
  { timestamps: true }
);

missionSchema.index({ owner: 1, createdAt: -1 });
missionSchema.index({ status: 1 });

export const MissionModel = mongoose.model<IMission>('Mission', missionSchema);
