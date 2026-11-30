import { Router } from 'express';
import { oosController } from '../controllers/oos.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/', requirePermission('oos.view'), (req, res, next) =>
  oosController.findAll(req, res, next)
);
router.get('/:id', requirePermission('oos.view'), (req, res, next) =>
  oosController.findOne(req, res, next)
);
router.post('/', requirePermission('oos.create'), (req, res, next) =>
  oosController.create(req, res, next)
);
router.patch('/:id', requireAnyPermission('oos.edit', 'oos.approve'), (req, res, next) =>
  oosController.update(req, res, next)
);

export default router;
