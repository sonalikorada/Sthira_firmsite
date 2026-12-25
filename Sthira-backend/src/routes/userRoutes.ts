import { Router } from 'express';
import { listUsers, updateUserRole } from '../controllers/userController';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/errorMiddleware';
import { updateRoleSchema } from '../validators/schemas';

const router = Router();

router.use(authenticate, authorize('Administrator'));
router.get('/', listUsers);
router.patch('/:id/role', validateBody(updateRoleSchema), updateUserRole);

export default router;
