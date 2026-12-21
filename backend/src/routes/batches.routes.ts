import { Router } from 'express';
import { batchesController } from '../controllers/batches.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission, requireAnyPermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/', requireAnyPermission('batches.view', 'samples.view', 'samples.create', 'samples.edit', 'dashboard.view'), (req, res, next) =>
  batchesController.findAll(req, res, next)
);
router.get('/coas', requireAnyPermission('batches.view', 'batches.approve'), (req, res, next) =>
  batchesController.getAllCoas(req, res, next)
);
router.get('/:id', requireAnyPermission('batches.view', 'samples.view', 'dashboard.view'), (req, res, next) =>
  batchesController.findOne(req, res, next)
);
router.post('/', requirePermission('batches.create'), (req, res, next) =>
  batchesController.create(req, res, next)
);
router.patch('/:id/release', requirePermission('batches.approve'), (req, res, next) =>
  batchesController.releaseBatch(req, res, next)
);
router.post('/coa', requirePermission('batches.approve'), (req, res, next) =>
  batchesController.issueCoa(req, res, next)
);

export default router;
