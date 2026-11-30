import { Router } from 'express';
import { laboratoriesController } from '../controllers/laboratories.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/', requirePermission('instruments.view'), (req, res, next) =>
  laboratoriesController.findAllInstruments(req, res, next)
);
router.get('/:id', requirePermission('instruments.view'), (req, res, next) =>
  laboratoriesController.findOneInstrument(req, res, next)
);
router.post('/', requirePermission('instruments.create'), (req, res, next) =>
  laboratoriesController.createInstrument(req, res, next)
);
router.post('/:id/calibration', requirePermission('instruments.edit'), (req, res, next) =>
  laboratoriesController.logCalibration(req, res, next)
);

export default router;
