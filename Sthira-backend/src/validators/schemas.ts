import { z } from 'zod';

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(128)
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1)
});

export const updateRoleSchema = z.object({
  role: z.enum(['Administrator', 'Engineer', 'Viewer'])
});

export const landerEngineeringParamsSchema = z.object({
  bodyHeight: z.number().finite().min(0.2).max(30),
  bodyWidth: z.number().finite().min(0.2).max(30),
  legLength: z.number().finite().min(0.2).max(20),
  legSpread: z.number().finite().min(0.5).max(40),
  footpadDiameter: z.number().finite().min(0.05).max(5),
  groundClearance: z.number().finite().min(0.05).max(15),
  comHeight: z.number().finite().min(0.05).max(30),
  dryMass: z.number().finite().min(1).max(100000),
  fuelMass: z.number().finite().min(0).max(100000),
  springStiffness: z.number().finite().min(1000).max(5000000),
  dampingCoefficient: z.number().finite().min(0).max(500000),
  maxCompression: z.number().finite().min(0.02).max(5),
  surfaceStiffnessFactor: z.number().finite().min(0.1).max(1.0)
});

export const createModelRevisionSchema = z.object({
  modelName: z.string().trim().min(2).max(120),
  version: z.string().trim().min(1).max(32),
  description: z.string().trim().max(1000).optional().default(''),
  revisionNote: z.string().trim().max(500).optional().default(''),
  engineeringParams: landerEngineeringParamsSchema
});

export const simulationConfigSchema = z.object({
  initialAltitude: z.number().finite().min(1).max(50000),
  initialDescentVelocity: z.number().finite().min(0).max(500),
  dryMass: z.number().finite().min(1).max(100000),
  initialFuelMass: z.number().finite().min(0).max(100000),
  maxThrust: z.number().finite().min(0).max(500000),
  specificImpulse: z.number().finite().min(10).max(2000),
  lunarGravity: z.number().finite().min(0.1).max(25).default(1.62),
  landingVelocityThreshold: z.number().finite().min(0.1).max(20).default(2.0),
  duration: z.number().finite().min(5).max(3600).default(300),
  timeStep: z.number().finite().min(0.005).max(0.5).default(0.05),
  springStiffness: z.number().finite().min(1000).max(5000000).optional(),
  dampingCoefficient: z.number().finite().min(0).max(500000).optional(),
  maxCompression: z.number().finite().min(0.02).max(5).optional(),
  surfaceStiffnessFactor: z.number().finite().min(0.1).max(1.0).optional(),
  autoShutdownOnTouchdown: z.boolean().optional(),
  simulationMode: z.enum(['Full Descent', 'Touchdown Test']).optional(),
  totalMass: z.number().finite().min(1).max(100000).optional(),
  legSpread: z.number().finite().min(0.5).max(40).optional(),
  legLength: z.number().finite().min(0.2).max(20).optional(),
  bodyWidth: z.number().finite().min(0.2).max(30).optional(),
  footpadDiameter: z.number().finite().min(0.05).max(5).optional(),
  groundClearance: z.number().finite().min(0.05).max(15).optional(),
  comHeight: z.number().finite().min(0.05).max(30).optional(),
  verticalTouchdownSpeed: z.number().finite().min(0).max(100).optional(),
  horizontalDrift: z.number().finite().min(-30).max(30).optional(),
  surfaceSlope: z.number().finite().min(-45).max(45).optional()
});

export const simulationConfigOverrideSchema = simulationConfigSchema.partial();

export const createMissionSchema = z.object({
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(1500).optional().default(''),
  modelRef: z.string().trim().optional().nullable(),
  status: z.enum(['Draft', 'Ready', 'Active', 'Archived']).optional().default('Ready'),
  config: simulationConfigSchema
});

export const updateMissionSchema = createMissionSchema.partial();

export const createSimulationSchema = z.object({
  missionId: z.string().min(1),
  initialThrottle: z.number().finite().min(0).max(1).optional().default(0.6),
  configOverride: simulationConfigOverrideSchema.optional()
});

export const generateReportSchema = z.object({
  simulationId: z.string().min(1),
  reportType: z.enum(['PDF', 'CSV'])
});
