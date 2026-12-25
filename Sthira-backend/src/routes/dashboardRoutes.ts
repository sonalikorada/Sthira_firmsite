import { Router } from 'express';
import { getDashboardOverview } from '../controllers/dashboardController';
import { authenticate } from '../middleware/authMiddleware';

const router = Router();

router.get('/overview', authenticate, getDashboardOverview);

export default router;
