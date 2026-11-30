import { Router } from 'express';
import { testsController } from '../controllers/tests.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/specifications', requirePermission('testing.view'), (req, res, next) =>
  testsController.findAllSpecifications(req, res, next)
);
router.post('/specifications', requirePermission('testing.edit'), (req, res, next) =>
  testsController.createSpecification(req, res, next)
);
router.get('/:id', requirePermission('testing.view'), (req, res, next) =>
  testsController.getTestById(req, res, next)
);
router.patch('/:id/record-result', requirePermission('testing.execute'), (req, res, next) =>
  testsController.recordResult(req, res, next)
);
router.patch('/:id/verify', requirePermission('testing.verify'), (req, res, next) =>
  testsController.verifyTest(req, res, next)
);

export default router;
