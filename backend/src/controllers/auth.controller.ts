import { Request, Response, NextFunction } from 'express';
import { authService } from '../services/auth.service';
import { prisma } from '../config/prisma';

export class AuthController {
  async getQuickLoginUsers(_req: Request, res: Response, next: NextFunction) {
    try {
      const users = await prisma.user.findMany({
        where: { isActive: true, showInQuickLogin: true },
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          displayTitle: true,
          assignedLab: true,
          allowedLabs: true,
        },
        orderBy: { createdAt: 'asc' },
      });
      res.json(users);
    } catch (err) {
      next(err);
    }
  }
  async login(req: Request, res: Response, next: NextFunction) {
    try {
      const email = req.body.email || req.body.username || req.body.identifier || req.body.emailOrUsername;
      const { password } = req.body;
      const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
      console.log(`[AUTH LOGIN] Attempt received for identifier: "${email}"`);
      const result = await authService.login(email, password, ipAddress);
      console.log(`[AUTH LOGIN] Success for user "${result.user.username || result.user.email}" (${result.user.fullName})`);
      res.json(result);
    } catch (err: any) {
      console.warn(`[AUTH LOGIN ERROR] ${err?.message || err}`);
      next(err);
    }
  }

  async refresh(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
      const result = await authService.refreshTokens(refreshToken, ipAddress);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async logout(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req.user as any)?.id || '';
      const ipAddress = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
      const result = await authService.logout(userId, ipAddress);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getProfile(req: Request, res: Response, next: NextFunction) {
    try {
      res.json(req.user);
    } catch (err) {
      next(err);
    }
  }

  async changePassword(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = (req.user as any)?.id;
      const { currentPassword, newPassword } = req.body;
      const result = await authService.changePassword(userId, currentPassword || '', newPassword);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const authController = new AuthController();
