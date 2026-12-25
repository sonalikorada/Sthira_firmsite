import { Router } from 'express';
import { generateReport, listReports, downloadReport } from '../controllers/reportController';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/errorMiddleware';
import { generateReportSchema } from '../validators/schemas';

const router = Router();

router.use(authenticate);
router.get('/', listReports);
router.post('/generate', authorize('Administrator', 'Engineer'), validateBody(generateReportSchema), generateReport);
router.get('/:id/download', downloadReport);

export default router;
