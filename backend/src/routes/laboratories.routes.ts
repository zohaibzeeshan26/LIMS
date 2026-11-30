import { Router } from 'express';
import { laboratoriesController } from '../controllers/laboratories.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission('instruments.view', 'samples.view', 'tasks.view', 'testing.view', 'dashboard.view', 'lab_operations.view'),
  (req, res, next) => laboratoriesController.findAllLaboratories(req, res, next)
);
router.get('/instruments', requirePermission('instruments.view'), (req, res, next) =>
  laboratoriesController.findAllInstruments(req, res, next)
);
router.get('/instruments/:id', requirePermission('instruments.view'), (req, res, next) =>
  laboratoriesController.findOneInstrument(req, res, next)
);
router.post('/instruments', requirePermission('instruments.create'), (req, res, next) =>
  laboratoriesController.createInstrument(req, res, next)
);
router.post('/instruments/:id/calibration', requirePermission('instruments.edit'), (req, res, next) =>
  laboratoriesController.logCalibration(req, res, next)
);

router.get(
  '/operations/summary',
  requireAnyPermission('lab_operations.view', 'dashboard.view'),
  (req, res, next) => laboratoriesController.getLabOperationsSummary(req, res, next)
);

router.get(
  '/operations/:labId',
  requireAnyPermission('lab_operations.view', 'dashboard.view'),
  (req, res, next) => laboratoriesController.getIndividualLabOperations(req, res, next)
);

router.get(
  '/:laboratoryId/samples',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'lab_operations.view', 'dashboard.view'),
  (req, res, next) => laboratoriesController.findLaboratorySamples(req, res, next)
);

export default router;
