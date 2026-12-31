import { Router } from 'express';
import { authController } from '../controllers/auth.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireRoles } from '../middlewares/roles.middleware';
import { Role } from '@prisma/client';

const router = Router();

router.get('/quick-login', (req, res, next) => authController.getQuickLoginUsers(req, res, next));
router.post('/login', (req, res, next) => authController.login(req, res, next));
router.post('/refresh', (req, res, next) => authController.refresh(req, res, next));
router.post('/logout', authenticateToken, (req, res, next) => authController.logout(req, res, next));
router.get('/me', authenticateToken, (req, res, next) => authController.getProfile(req, res, next));
router.post('/change-password', authenticateToken, requireRoles(Role.SUPER_ADMIN), (req, res, next) => authController.changePassword(req, res, next));

export default router;
