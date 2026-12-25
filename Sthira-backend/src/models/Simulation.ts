import mongoose, { Schema, Document, Types } from 'mongoose';
import { ISimulationConfig } from './Mission';

export type SimulationStatus = 'Created' | 'Running' | 'Paused' | 'Completed' | 'Stopped';
export type LandingOutcome = 'Pending' | 'Nominal' | 'Caution' | 'Critical' | 'Aborted';
export type LandingPhase =
  | 'Powered Descent'
  | 'Initial Contact'
  | 'Suspension Compression'
  | 'Rebound'
  | 'Secondary Contact'
  | 'Damped Oscillation'
  | 'Settled';

export interface ISimulationEvent {
  simTime: number;
  level: 'info' | 'ok' | 'warn' | 'crit';
  message: string;
}

export interface ISimulationMetrics {
  duration: number;
  touchdownVelocity: number | null;
  maxDescentSpeed: number;
  maxAccelerationMagnitude: number;
  fuelConsumed: number;
  fuelRemaining: number;
  finalAltitude: number;
  finalMass: number;
  // Post-contact & suspension dynamics metrics (SI units)
  impactVelocity?: number | null;
  impactEnergy?: number | null;
  maxSuspensionCompression?: number;
  peakGroundReactionForce?: number;
  maxReboundHeight?: number;
  bounceCount?: number;
  settlingTime?: number | null;
  peakContactAcceleration?: number;
  energyDissipated?: number;
  bottomedOut?: boolean;
  finalPhase?: LandingPhase;
  firstBounceHeight?: number;
  horizontalPosition?: number;
  horizontalVelocity?: number;
  rollAngle?: number;
  maxRollAngle?: number;
  supportMargin?: number;
  tippingRisk?: string;
  contactLegs?: number;
}

export interface ISimulation extends Document {
  missionRef: Types.ObjectId;
  userRef: Types.ObjectId;
  missionName: string;
  configSnapshot: ISimulationConfig;
  startTime?: Date | null;
  endTime?: Date | null;
  status: SimulationStatus;
  landingOutcome: LandingOutcome;
  metrics: ISimulationMetrics;
  events: ISimulationEvent[];
  createdAt: Date;
  updatedAt: Date;
}

const simulationEventSchema = new Schema<ISimulationEvent>(
  {
    simTime: { type: Number, required: true },
    level: { type: String, enum: ['info', 'ok', 'warn', 'crit'], required: true },
    message: { type: String, required: true }
  },
  { _id: false }
);

const simulationSchema = new Schema<ISimulation>(
  {
    missionRef: { type: Schema.Types.ObjectId, ref: 'Mission', required: true },
    userRef: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    missionName: { type: String, required: true },
    configSnapshot: { type: Schema.Types.Mixed, required: true },
    startTime: { type: Date, default: null },
    endTime: { type: Date, default: null },
    status: {
      type: String,
      enum: ['Created', 'Running', 'Paused', 'Completed', 'Stopped'],
      default: 'Created'
    },
    landingOutcome: {
      type: String,
      enum: ['Pending', 'Nominal', 'Caution', 'Critical', 'Aborted'],
      default: 'Pending'
    },
    metrics: {
      duration: { type: Number, default: 0 },
      touchdownVelocity: { type: Number, default: null },
      maxDescentSpeed: { type: Number, default: 0 },
      maxAccelerationMagnitude: { type: Number, default: 0 },
      fuelConsumed: { type: Number, default: 0 },
      fuelRemaining: { type: Number, default: 0 },
      finalAltitude: { type: Number, default: 0 },
      finalMass: { type: Number, default: 0 },
      impactVelocity: { type: Number, default: null },
      impactEnergy: { type: Number, default: null },
      maxSuspensionCompression: { type: Number, default: 0 },
      peakGroundReactionForce: { type: Number, default: 0 },
      maxReboundHeight: { type: Number, default: 0 },
      bounceCount: { type: Number, default: 0 },
      settlingTime: { type: Number, default: null },
      peakContactAcceleration: { type: Number, default: 0 },
      energyDissipated: { type: Number, default: 0 },
      bottomedOut: { type: Boolean, default: false },
      finalPhase: { type: String, default: 'Powered Descent' },
      firstBounceHeight: { type: Number, default: 0 },
      horizontalPosition: { type: Number, default: 0 },
      horizontalVelocity: { type: Number, default: 0 },
      rollAngle: { type: Number, default: 0 },
      maxRollAngle: { type: Number, default: 0 },
      supportMargin: { type: Number, default: 0 },
      tippingRisk: { type: String, default: 'Low' },
      contactLegs: { type: Number, default: 0 }
    },
    events: { type: [simulationEventSchema], default: [] }
  },
  { timestamps: true }
);

simulationSchema.index({ missionRef: 1, createdAt: -1 });
simulationSchema.index({ userRef: 1, createdAt: -1 });
simulationSchema.index({ landingOutcome: 1, status: 1 });

export const SimulationModel = mongoose.model<ISimulation>('Simulation', simulationSchema);
