import mongoose, { Schema, Document, Types } from 'mongoose';

export interface ITelemetrySample extends Document {
  simulationRef: Types.ObjectId;
  sequence: number;
  simTime: number;
  altitude: number;
  velocity: number;
  acceleration: number;
  thrust: number;
  throttle: number;
  fuel: number;
  mass: number;
  // Post-contact & suspension dynamics telemetry
  suspensionCompression?: number;
  groundReactionForce?: number;
  reboundHeight?: number;
  impactEnergy?: number;
  energyDissipated?: number;
  phase?: string;
  bottomedOut?: boolean;
  maxSuspensionCompression?: number;
  peakGroundReactionForce?: number;
  maxReboundHeight?: number;
  firstBounceHeight?: number;
  bounceCount?: number;
  settlingTime?: number | null;
  touchdownVelocity?: number | null;
  horizontalPosition?: number;
  horizontalVelocity?: number;
  rollAngle?: number;
  supportMargin?: number;
  tippingRisk?: string;
  contactLegs?: number;
}

const telemetrySchema = new Schema<ITelemetrySample>(
  {
    simulationRef: { type: Schema.Types.ObjectId, ref: 'Simulation', required: true },
    sequence: { type: Number, required: true },
    simTime: { type: Number, required: true },
    altitude: { type: Number, required: true },
    velocity: { type: Number, required: true },
    acceleration: { type: Number, required: true },
    thrust: { type: Number, required: true },
    throttle: { type: Number, required: true },
    fuel: { type: Number, required: true },
    mass: { type: Number, required: true },
    suspensionCompression: { type: Number, default: 0 },
    groundReactionForce: { type: Number, default: 0 },
    reboundHeight: { type: Number, default: 0 },
    impactEnergy: { type: Number, default: 0 },
    energyDissipated: { type: Number, default: 0 },
    phase: { type: String, default: 'Powered Descent' },
    bottomedOut: { type: Boolean, default: false },
    maxSuspensionCompression: { type: Number, default: 0 },
    peakGroundReactionForce: { type: Number, default: 0 },
    maxReboundHeight: { type: Number, default: 0 },
    firstBounceHeight: { type: Number, default: 0 },
    bounceCount: { type: Number, default: 0 },
    settlingTime: { type: Number, default: null },
    touchdownVelocity: { type: Number, default: null },
    horizontalPosition: { type: Number, default: 0 },
    horizontalVelocity: { type: Number, default: 0 },
    rollAngle: { type: Number, default: 0 },
    supportMargin: { type: Number, default: 0 },
    tippingRisk: { type: String, default: 'Low' },
    contactLegs: { type: Number, default: 0 }
  },
  { versionKey: false }
);

telemetrySchema.index({ simulationRef: 1, sequence: 1 }, { unique: true });

export const TelemetryModel = mongoose.model<ITelemetrySample>('Telemetry', telemetrySchema);
