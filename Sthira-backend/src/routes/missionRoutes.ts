import { Router } from 'express';
import {
  listMissions,
  getMission,
  createMission,
  updateMission,
  deleteMission
} from '../controllers/missionController';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/errorMiddleware';
import { createMissionSchema, updateMissionSchema } from '../validators/schemas';

const router = Router();

router.use(authenticate);
router.get('/', listMissions);
router.get('/:id', getMission);
router.post('/', authorize('Administrator', 'Engineer'), validateBody(createMissionSchema), createMission);
router.patch('/:id', authorize('Administrator', 'Engineer'), validateBody(updateMissionSchema), updateMission);
router.delete('/:id', authorize('Administrator', 'Engineer'), deleteMission);

export default router;
