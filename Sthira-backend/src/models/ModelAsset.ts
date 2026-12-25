import mongoose, { Schema, Document, Types } from 'mongoose';

export type ModelFileType = 'GLB' | 'GLTF' | 'STL' | 'STEP';

export interface ILanderEngineeringParams {
  bodyHeight: number;             // m
  bodyWidth: number;              // m
  legLength: number;              // m
  legSpread: number;              // m (footpad span diameter)
  footpadDiameter: number;        // m
  groundClearance: number;        // m
  comHeight: number;              // m (reference metadata; not used for 1D tipping)
  dryMass: number;                // kg
  fuelMass: number;               // kg
  springStiffness: number;        // N/m (total vertical equivalent leg stiffness k)
  dampingCoefficient: number;     // N·s/m (total vertical equivalent damping c)
  maxCompression: number;         // m (suspension stroke travel limit)
  surfaceStiffnessFactor: number; // (0..1] effective lunar regolith compliance factor
}

export const DEFAULT_LANDER_PARAMS: ILanderEngineeringParams = {
  bodyHeight: 2.2,
  bodyWidth: 2.1,
  legLength: 1.9,
  legSpread: 4.3,
  footpadDiameter: 0.65,
  groundClearance: 0.85,
  comHeight: 1.65,
  dryMass: 850,
  fuelMass: 250,
  springStiffness: 120000,
  dampingCoefficient: 9500,
  maxCompression: 0.35,
  surfaceStiffnessFactor: 0.9
};

export interface IModelAsset extends Document {
  modelName: string;
  description: string;
  filePath: string;
  originalFileName: string;
  fileType: ModelFileType;
  fileSize: number;
  version: string;
  parentModelRef?: Types.ObjectId | null;
  revisionNote?: string;
  engineeringParams?: ILanderEngineeringParams;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const landerParamsSchema = new Schema<ILanderEngineeringParams>(
  {
    bodyHeight: { type: Number, min: 0.2, max: 30, default: DEFAULT_LANDER_PARAMS.bodyHeight },
    bodyWidth: { type: Number, min: 0.2, max: 30, default: DEFAULT_LANDER_PARAMS.bodyWidth },
    legLength: { type: Number, min: 0.2, max: 20, default: DEFAULT_LANDER_PARAMS.legLength },
    legSpread: { type: Number, min: 0.5, max: 40, default: DEFAULT_LANDER_PARAMS.legSpread },
    footpadDiameter: { type: Number, min: 0.05, max: 5, default: DEFAULT_LANDER_PARAMS.footpadDiameter },
    groundClearance: { type: Number, min: 0.05, max: 15, default: DEFAULT_LANDER_PARAMS.groundClearance },
    comHeight: { type: Number, min: 0.05, max: 30, default: DEFAULT_LANDER_PARAMS.comHeight },
    dryMass: { type: Number, min: 1, max: 100000, default: DEFAULT_LANDER_PARAMS.dryMass },
    fuelMass: { type: Number, min: 0, max: 100000, default: DEFAULT_LANDER_PARAMS.fuelMass },
    springStiffness: { type: Number, min: 1000, max: 5000000, default: DEFAULT_LANDER_PARAMS.springStiffness },
    dampingCoefficient: { type: Number, min: 0, max: 500000, default: DEFAULT_LANDER_PARAMS.dampingCoefficient },
    maxCompression: { type: Number, min: 0.02, max: 5, default: DEFAULT_LANDER_PARAMS.maxCompression },
    surfaceStiffnessFactor: { type: Number, min: 0.1, max: 1.0, default: DEFAULT_LANDER_PARAMS.surfaceStiffnessFactor }
  },
  { _id: false }
);

const modelAssetSchema = new Schema<IModelAsset>(
  {
    modelName: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: '', trim: true, maxlength: 1000 },
    filePath: { type: String, required: true },
    originalFileName: { type: String, required: true },
    fileType: { type: String, enum: ['GLB', 'GLTF', 'STL', 'STEP'], required: true },
    fileSize: { type: Number, required: true, min: 1 },
    version: { type: String, default: '1.0.0', trim: true, maxlength: 32 },
    parentModelRef: { type: Schema.Types.ObjectId, ref: 'Model', default: null },
    revisionNote: { type: String, default: '', trim: true, maxlength: 500 },
    engineeringParams: { type: landerParamsSchema, default: () => ({ ...DEFAULT_LANDER_PARAMS }) },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

modelAssetSchema.index({ fileType: 1, createdAt: -1 });
modelAssetSchema.index({ uploadedBy: 1 });
modelAssetSchema.index({ parentModelRef: 1 });

export const ModelAssetModel = mongoose.model<IModelAsset>('Model', modelAssetSchema);
