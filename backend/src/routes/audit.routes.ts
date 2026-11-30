import { Router } from 'express';
import { auditController } from '../controllers/audit.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/', requirePermission('audit.view'), (req, res, next) =>
  auditController.findAll(req, res, next)
);
router.get('/:entityName/:entityId', requirePermission('audit.view'), (req, res, next) =>
  auditController.getByEntity(req, res, next)
);
router.post('/', requirePermission('audit.create'), (req, res, next) =>
  auditController.create(req, res, next)
);

export default router;
