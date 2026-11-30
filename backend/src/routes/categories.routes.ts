import { Router } from 'express';
import { categoriesController } from '../controllers/categories.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get(
  '/',
  requireAnyPermission('instruments.view', 'samples.view', 'testing.view', 'documents.view'),
  (req, res, next) => categoriesController.findAll(req, res, next)
);
router.post('/', requirePermission('instruments.create'), (req, res, next) =>
  categoriesController.create(req, res, next)
);

export default router;
