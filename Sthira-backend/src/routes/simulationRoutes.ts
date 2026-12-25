import { Router } from 'express';
import {
  createSimulation,
  startSimulation,
  pauseSimulation,
  resumeSimulation,
  stopSimulation,
  listSimulations,
  getSimulation,
  getSimulationTelemetry,
  deleteSimulation
} from '../controllers/simulationController';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/errorMiddleware';
import { createSimulationSchema } from '../validators/schemas';

const router = Router();

router.use(authenticate);
router.get('/', listSimulations);
router.post('/', authorize('Administrator', 'Engineer'), validateBody(createSimulationSchema), createSimulation);
router.post('/:id/start', authorize('Administrator', 'Engineer'), startSimulation);
router.post('/:id/pause', authorize('Administrator', 'Engineer'), pauseSimulation);
router.post('/:id/resume', authorize('Administrator', 'Engineer'), resumeSimulation);
router.post('/:id/stop', authorize('Administrator', 'Engineer'), stopSimulation);
router.get('/:id', getSimulation);
router.get('/:id/telemetry', getSimulationTelemetry);
router.delete('/:id', authorize('Administrator', 'Engineer'), deleteSimulation);

export default router;
