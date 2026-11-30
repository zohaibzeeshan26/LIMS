import { Router } from 'express';
import { askprolController } from '../controllers/askprol.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.post('/calculate', requirePermission('askprol.create'), (req, res, next) =>
  askprolController.calculate(req, res, next)
);
router.post('/reports', requirePermission('askprol.create'), (req, res, next) =>
  askprolController.createReport(req, res, next)
);
router.get('/reports', requirePermission('askprol.view'), (req, res, next) =>
  askprolController.findAll(req, res, next)
);
router.get('/reports/:id', requirePermission('askprol.view'), (req, res, next) =>
  askprolController.findById(req, res, next)
);
router.delete('/reports/:id', requirePermission('askprol.delete'), (req, res, next) =>
  askprolController.delete(req, res, next)
);

export default router;
