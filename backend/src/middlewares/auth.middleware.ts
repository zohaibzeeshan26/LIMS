import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { prisma } from '../config/prisma';
import { AuthUser } from '../types/express';
import { resolveEffectivePermissions } from '../config/rbac';

export async function authenticateToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;

  if (!token) {
    res.status(401).json({
      statusCode: 401,
      message: 'Unauthorized: Authentication token is required',
    });
    return;
  }

  try {
    const decoded = jwt.verify(token, ENV.JWT_SECRET) as { sub: string; email: string; role: any };

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      select: {
        id: true,
        email: true,
        role: true,
        username: true,
        fullName: true,
        employeeId: true,
        department: true,
        isActive: true,
        mustChangePassword: true,
        assignedLab: true,
        allowedLabs: true,
        permissions: {
          select: { permissionKey: true },
        },
        accessAuditsTarget: {
          where: {
            action: { in: ['USER_CREATED', 'PERMISSIONS_CHANGED', 'ROLE_CHANGED'] },
          },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!user || !user.isActive) {
      res.status(401).json({
        statusCode: 401,
        message: 'Unauthorized: Account is inactive or user not found',
      });
      return;
    }

    const explicitKeys = user.permissions.map((p) => p.permissionKey);
    const hasExplicitConfig = explicitKeys.length > 0 || user.accessAuditsTarget.length > 0;
    const effectivePermissions = resolveEffectivePermissions(
      user.role,
      explicitKeys,
      hasExplicitConfig
    );

    const allowedLabs =
      user.allowedLabs && user.allowedLabs.length > 0
        ? user.allowedLabs
        : user.assignedLab
        ? [user.assignedLab]
        : [];

    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
      username: user.username || undefined,
      fullName: user.fullName,
      employeeId: user.employeeId,
      department: user.department,
      isActive: user.isActive,
      mustChangePassword: user.mustChangePassword,
      assignedLab: user.assignedLab,
      allowedLabs,
      permissions: effectivePermissions,
      hasExplicitPermissions: hasExplicitConfig,
    } as AuthUser;

    // Enforce first-login password change before accessing any non-auth resource
    if (user.mustChangePassword) {
      const url = req.originalUrl || req.url || '';
      const allowedDuringPasswordReset =
        url.includes('/auth/me') ||
        url.includes('/auth/logout') ||
        url.includes('/auth/change-password') ||
        url.includes('/auth/refresh');
      if (!allowedDuringPasswordReset) {
        res.status(403).json({
          statusCode: 403,
          code: 'MUST_CHANGE_PASSWORD',
          message: 'Password change required before accessing the system',
        });
        return;
      }
    }

    // RBAC GUARD: HOD role has strictly Read-Only surveillance permissions.
    const isHOD =
      user.role === 'HOD' ||
      (user.role === 'ADMIN' &&
        (user.username === 'admin.office' ||
          user.employeeId?.includes('HOD') ||
          user.fullName?.toUpperCase().includes('HOD')));
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);

    if (isHOD && isMutation) {
      const url = req.originalUrl || req.url || '';
      const isAllowedAudit = url.includes('/audit');
      const isAllowedLogout = url.includes('/auth/logout');
      const isAllowedChangePassword = url.includes('/auth/change-password');
      const isAllowedDocApproval =
        url.includes('/approve-deletion') || url.includes('/reject-deletion');
      const isAllowedUserManagement =
        url.includes('/api/v1/users') || url.startsWith('/users');
      const isAllowedSampleRegistration =
        url.includes('/api/v1/sampling') ||
        url.startsWith('/sampling') ||
        url.includes('/api/v1/samples') ||
        url.startsWith('/samples');
      const isAllowedCalculationApproval =
        url.includes('/api/v1/calculation-executions') ||
        url.startsWith('/calculation-executions') ||
        url.includes('/api/v1/sample-calc-sheets') ||
        url.startsWith('/sample-calc-sheets');

      if (
        !isAllowedAudit &&
        !isAllowedLogout &&
        !isAllowedChangePassword &&
        !isAllowedDocApproval &&
        !isAllowedUserManagement &&
        !isAllowedSampleRegistration &&
        !isAllowedCalculationApproval
      ) {
        res.status(403).json({
          statusCode: 403,
          error: 'Forbidden',
          message:
            'Forbidden: HOD role has strictly Read-Only surveillance permissions across Citi Pharma LIMS. Adding, editing, deleting, assigning, approving, or modifying data is strictly prohibited.',
        });
        return;
      }
    }

    next();
  } catch (err: any) {
    res.status(401).json({
      statusCode: 401,
      message: 'Unauthorized: Invalid or expired token',
    });
  }
}
