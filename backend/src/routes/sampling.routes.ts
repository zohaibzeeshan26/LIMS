import { Router } from 'express';
import { samplingController } from '../controllers/sampling.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.post('/', requirePermission('samples.create'), (req, res, next) =>
  samplingController.create(req, res, next)
);

router.get(
  '/',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'dashboard.view', 'activity.view', 'priority_notice.view', 'documents.view'),
  (req, res, next) => samplingController.findAll(req, res, next)
);
router.get(
  '/metrics',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'dashboard.view', 'activity.view', 'priority_notice.view'),
  (req, res, next) => samplingController.getMetrics(req, res, next)
);
router.get(
  '/monthly-counts',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'dashboard.view'),
  (_req, res) => res.json({ months: {} })
);
router.get(
  '/next-sample-id',
  requireAnyPermission('samples.create', 'samples.view'),
  (req, res, next) => samplingController.getNextSampleId(req, res, next)
);
router.get(
  '/check-sample-id/:sampleCode',
  requireAnyPermission('samples.create', 'samples.view'),
  (req, res, next) => samplingController.checkSampleId(req, res, next)
);
router.get(
  '/submissions/all',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'dashboard.view'),
  (req, res, next) => samplingController.getAllSubmissions(req, res, next)
);
router.patch(
  '/submissions/:submissionId/status',
  requireAnyPermission('samples.edit', 'tasks.assign', 'tasks.edit', 'testing.execute', 'testing.edit'),
  (req, res, next) => samplingController.updateSubmissionStatus(req, res, next)
);

router.post(
  '/:id/submit',
  requireAnyPermission('samples.edit', 'tasks.assign', 'testing.execute'),
  (req, res, next) => samplingController.submitToWorkflow(req, res, next)
);

router.get(
  '/:id/submissions',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view'),
  (req, res, next) => samplingController.getSampleSubmissions(req, res, next)
);
router.get(
  '/by-code',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view'),
  (req, res, next) => samplingController.findByCode(req, res, next)
);
router.get(
  '/:id',
  requireAnyPermission('samples.view', 'tasks.view', 'testing.view', 'dashboard.view'),
  (req, res, next) => samplingController.findOne(req, res, next)
);
router.patch(
  '/:id',
  requireAnyPermission('samples.edit', 'tasks.assign', 'tasks.edit', 'testing.execute', 'testing.edit'),
  (req, res, next) => samplingController.update(req, res, next)
);

export default router;
