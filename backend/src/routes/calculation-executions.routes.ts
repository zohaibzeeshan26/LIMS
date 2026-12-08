import { Router } from 'express';
import { calculationExecutionsController } from '../controllers/calculation-executions.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requireRoles } from '../middlewares/roles.middleware';
import { Role } from '@prisma/client';

const router = Router();
router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission('testing.view', 'testing.verify', 'tasks.assign', 'batches.view', 'samples.view'),
  (req, res, next) => calculationExecutionsController.findAll(req, res, next)
);

router.get(
  '/by-sample/:sampleId',
  requireAnyPermission('testing.view', 'testing.execute', 'testing.verify', 'tasks.assign', 'batches.view'),
  (req, res, next) => calculationExecutionsController.getBySample(req, res, next)
);

router.post(
  '/by-sample/:sampleId/draft',
  requireAnyPermission('testing.execute', 'testing.edit'),
  (req, res, next) => calculationExecutionsController.saveDraft(req, res, next)
);

router.post(
  '/by-sample/:sampleId/submit',
  requireAnyPermission('testing.execute', 'testing.edit'),
  (req, res, next) => calculationExecutionsController.submitExecution(req, res, next)
);

router.post(
  '/:id/check',
  requireAnyPermission('tasks.assign', 'testing.verify', 'batches.approve'),
  (req, res, next) => calculationExecutionsController.checkVerify(req, res, next)
);

router.post(
  '/:id/approve',
  requireRoles(Role.HOD, Role.SUPER_ADMIN, Role.ADMIN),
  (req, res, next) => calculationExecutionsController.approveExecution(req, res, next)
);

export default router;

