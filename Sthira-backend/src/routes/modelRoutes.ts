import { Router } from 'express';
import {
  listModels,
  getModel,
  uploadModel,
  downloadModel,
  createModelRevision,
  deleteModel
} from '../controllers/modelController';
import { authenticate, authorize } from '../middleware/authMiddleware';
import { validateBody } from '../middleware/errorMiddleware';
import { createModelRevisionSchema } from '../validators/schemas';
import { modelUpload } from '../middleware/uploadMiddleware';

const router = Router();

router.use(authenticate);
router.get('/', listModels);
router.post('/upload', authorize('Administrator', 'Engineer'), modelUpload.single('file'), uploadModel);
router.get('/:id', getModel);
router.get('/:id/download', downloadModel);
router.post('/:id/revisions', authorize('Administrator', 'Engineer'), validateBody(createModelRevisionSchema), createModelRevision);
router.delete('/:id', authorize('Administrator', 'Engineer'), deleteModel);

export default router;
