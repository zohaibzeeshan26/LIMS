import { Router } from 'express';
import { usersController } from '../controllers/users.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission, requireAnyPermission } from '../middlewares/roles.middleware';

const router = Router();

// All user management routes require authentication
router.use(authenticateToken);

router.get(
  '/permissions-catalog',
  requirePermission('users.view'),
  (req, res) => usersController.getPermissionsCatalog(req, res)
);

router.get(
  '/access-audits',
  requirePermission('users.view'),
  (req, res, next) => usersController.getAccessAudits(req, res, next)
);

router.put(
  '/role-permissions/:role',
  requirePermission('users.edit'),
  (req, res, next) => usersController.updateRolePermissions(req, res, next)
);

router.get(
  '/',
  requireAnyPermission('users.view', 'tasks.assign', 'samples.create', 'samples.edit'),
  (req, res, next) => usersController.findAll(req, res, next)
);

router.get(
  '/:id',
  requirePermission('users.view'),
  (req, res, next) => usersController.findOne(req, res, next)
);

router.post(
  '/',
  requirePermission('users.create'),
  (req, res, next) => usersController.create(req, res, next)
);

router.put(
  '/:id',
  requirePermission('users.edit'),
  (req, res, next) => usersController.update(req, res, next)
);

router.patch(
  '/:id',
  requirePermission('users.edit'),
  (req, res, next) => usersController.update(req, res, next)
);

router.patch(
  '/:id/role',
  requirePermission('users.edit'),
  (req, res, next) => usersController.updateRole(req, res, next)
);

router.delete(
  '/:id',
  requirePermission('users.delete'),
  (req, res, next) => usersController.delete(req, res, next)
);

export default router;
