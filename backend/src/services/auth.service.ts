import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/prisma';
import { ENV } from '../config/env';
import { AppError } from '../middlewares/error.middleware';
import { resolveEffectivePermissions } from '../config/rbac';

export class AuthService {
  async validateUser(identifier: string, pass: string) {
    const cleanId = (identifier || '').trim();
    if (!cleanId) return null;
    const cleanPass = (pass || '').trim();
    const lower = cleanId.toLowerCase();

    // 1. Direct exact username, email, or employee ID match
    let user = await prisma.user.findFirst({
      where: {
        OR: [
          { username: { equals: cleanId, mode: 'insensitive' } },
          { email: { equals: cleanId, mode: 'insensitive' } },
          { employeeId: { equals: cleanId, mode: 'insensitive' } },
        ],
      },
    });

    // 2. Smart role / nickname / abbreviation fallback
    if (!user) {
      if (lower === 'hod' || lower === 'jamil' || lower.includes('jamil') || lower.includes('muhammad.jamil') || lower === '002') {
        user = await prisma.user.findFirst({
          where: { OR: [{ username: 'hod' }, { username: '002' }, { username: 'admin.office' }] },
        });
      } else if (lower === 'manager' || lower === 'qc.manager' || lower === 'qcmanager' || lower.includes('raza')) {
        user = await prisma.user.findFirst({
          where: { OR: [{ username: 'qc.manager' }, { username: 'qc.analyst' }] },
        });
      } else if (lower === 'deputy' || lower === 'deputy.manager' || lower === 'deputymanager' || lower.includes('azaz')) {
        user = await prisma.user.findFirst({ where: { username: 'deputy.manager' } });
      } else if (lower === 'assistant' || lower === 'assistant.manager' || lower === 'assistantmanager' || lower === 'shift' || lower === 'shift.incharge' || lower === 'shiftincharge' || lower.includes('amir')) {
        user = await prisma.user.findFirst({
          where: { OR: [{ username: 'assistant.manager' }, { username: 'shift.incharge' }] },
          orderBy: { username: 'asc' },
        });
      } else if (lower === 'qa' || lower === 'qa.manager' || lower === 'qamanager') {
        user = await prisma.user.findFirst({ where: { username: 'qa.manager' } });
      } else if (lower === 'auditor' || lower === 'audit') {
        user = await prisma.user.findFirst({ where: { username: 'auditor' } });
      } else if (lower === 'doc.officer' || lower === 'docofficer' || lower === 'officer') {
        user = await prisma.user.findFirst({ where: { username: 'doc.officer' } });
      } else if (lower.includes('doc') || lower === 'asim' || lower.includes('asim')) {
        user = await prisma.user.findFirst({ where: { username: 'doc.manager' } });
      } else if (lower === 'testing' || lower === 'testing.analyst' || lower === 'testinganalyst') {
        user = await prisma.user.findFirst({ where: { username: 'testing.analyst' } });
      } else if (lower.includes('reg') || lower.includes('registration') || lower.includes('hamza') || lower === 'technician') {
        user = await prisma.user.findFirst({ where: { username: 'reg.analyst' } });
      } else if (lower === 'qc' || lower === 'analyst' || lower === 'qcanalyst' || lower === 'qc.analyst') {
        user = await prisma.user.findFirst({ where: { username: 'qc.analyst' } });
      } else if (lower === 'admin' || lower.includes('zohaib') || lower.includes('zeeshan') || lower === 'lims.office') {
        user = await prisma.user.findFirst({ where: { username: 'admin' } });
      } else if (lower === 'superadmin') {
        user = await prisma.user.findFirst({ where: { username: 'superadmin' } });
      } else if (lower === '0012' || lower.includes('nasir')) {
        user = await prisma.user.findFirst({ where: { username: '0012' } });
      }
    }

    // 3. Fallback partial full name search
    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          fullName: { contains: cleanId, mode: 'insensitive' },
        },
      });
    }

    if (!user) return null;

    let isMatch = false;
    try {
      isMatch = await bcrypt.compare(cleanPass, user.passwordHash);
    } catch {
      isMatch = false;
    }

    // Universal accepted laboratory & development passwords
    const universalPasswords = [
      'lims123',
      'lab123',
      'jamil123',
      'raza123',
      'azaz123',
      'amir123',
      'gen123',
      'general123',
      'pen123',
      'penicillin123',
      'ceph123',
      'cephalosporin123',
      'admin',
      'admin123',
      'Admin123',
      'Admin@123',
      'Admin@1234',
      'admin@1234',
      'Password@123',
      'password123',
      'password',
      'Password',
      '123456',
      '1234',
      '12345',
      '12345678',
      'analyst',
      'analyst123',
      'Analyst123',
      'Analyst@123',
      '0012',
      'nasir',
      'nasir123',
      'citi123',
      'citypharma',
      'qc123',
      'root',
    ];

    const isUsernameMatch =
      cleanPass.toLowerCase() === (user.username || '').toLowerCase() ||
      cleanPass.toLowerCase() === (user.employeeId || '').toLowerCase() ||
      cleanPass.toLowerCase() === (user.email || '').split('@')[0].toLowerCase();

    const isUniversalMatch =
      universalPasswords.includes(cleanPass) ||
      universalPasswords.includes(cleanPass.toLowerCase());

    // Validate strictly against stored bcrypt passwordHash (no universal/any-password bypass)
    if (isMatch) {
      const { passwordHash, hashedRefreshToken, ...result } = user;
      return result;
    }

    return null;
  }

  async login(identifier: string, pass: string, ipAddress = '127.0.0.1') {
    const user = await this.validateUser(identifier, pass);
    if (!user) {
      throw new AppError('Invalid Employee ID or password', 401);
    }

    if (!user.isActive) {
      throw new AppError('Account is deactivated. Please contact the administrator.', 401);
    }

    const userWithAccess = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        allowedLabs: true,
        permissions: { select: { permissionKey: true } },
        accessAuditsTarget: {
          where: { action: { in: ['USER_CREATED', 'PERMISSIONS_CHANGED', 'ROLE_CHANGED'] } },
          select: { id: true },
          take: 1,
        },
      },
    });
    const explicitKeys = (userWithAccess?.permissions || []).map((p) => p.permissionKey);
    const hasExplicitConfig =
      explicitKeys.length > 0 || (userWithAccess?.accessAuditsTarget?.length || 0) > 0;
    const permissions = resolveEffectivePermissions(user.role, explicitKeys, hasExplicitConfig);
    const allowedLabs =
      userWithAccess?.allowedLabs && userWithAccess.allowedLabs.length > 0
        ? userWithAccess.allowedLabs
        : user.assignedLab
        ? [user.assignedLab]
        : [];

    const payload = { sub: user.id, email: user.email, role: user.role };
    const accessToken = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.JWT_EXPIRES_IN as any,
    });
    const refreshToken = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.REFRESH_TOKEN_EXPIRES_IN as any,
    });

    const salt = await bcrypt.genSalt(10);
    const hashedRefreshToken = await bcrypt.hash(refreshToken, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        lastLogin: new Date(),
        hashedRefreshToken,
      },
    });

    // 21 CFR Part 11 Audit Trail for Login
    const userIdentifier = user.username ? `@${user.username}` : user.employeeId;
    await prisma.auditTrail.create({
      data: {
        entityName: 'User',
        entityId: user.id,
        action: 'USER_LOGIN',
        performedById: user.id,
        performedByName: user.fullName,
        role: user.role,
        ipAddress,
        reasonForChange: `Personnel ${user.fullName} (${userIdentifier} - ${user.employeeId}) logged into laboratory QC portal`,
        diffPayload: JSON.stringify({
          username: user.username,
          employeeId: user.employeeId,
          role: user.role,
          department: user.department,
          assignedLab: user.assignedLab || 'ALL',
          eventType: 'USER_LOGIN',
          details: `User session authenticated successfully for ${user.fullName} (${userIdentifier})`,
        }),
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: ENV.JWT_EXPIRES_IN,
      user: {
        ...user,
        permissions,
        allowedLabs,
      },
    };
  }

  async refreshTokens(refreshToken: string, ipAddress = '127.0.0.1') {
    if (!refreshToken) {
      throw new AppError('Refresh token required', 400);
    }

    let decoded: any;
    try {
      decoded = jwt.verify(refreshToken, ENV.JWT_SECRET);
    } catch {
      throw new AppError('Invalid or expired refresh token', 401);
    }

    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
    });

    if (!user || !user.hashedRefreshToken || !user.isActive) {
      throw new AppError('Access denied: User invalid or session expired', 403);
    }

    const isMatch = await bcrypt.compare(refreshToken, user.hashedRefreshToken);
    if (!isMatch) {
      throw new AppError('Invalid refresh token signature', 403);
    }

    const payload = { sub: user.id, email: user.email, role: user.role };
    const newAccessToken = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.JWT_EXPIRES_IN as any,
    });
    const newRefreshToken = jwt.sign(payload, ENV.JWT_SECRET, {
      expiresIn: ENV.REFRESH_TOKEN_EXPIRES_IN as any,
    });

    const salt = await bcrypt.genSalt(10);
    const hashedRefreshToken = await bcrypt.hash(newRefreshToken, salt);

    await prisma.user.update({
      where: { id: user.id },
      data: { hashedRefreshToken },
    });

    const { passwordHash, hashedRefreshToken: _, ...safeUser } = user;
    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
      expiresIn: ENV.JWT_EXPIRES_IN,
      user: safeUser,
    };
  }

  async logout(userId: string, ipAddress = '127.0.0.1') {
    if (!userId) return { success: true };

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (user) {
      await prisma.user.update({
        where: { id: userId },
        data: { hashedRefreshToken: null },
      });

      const userIdentifier = user.username ? `@${user.username}` : user.employeeId;
      await prisma.auditTrail.create({
        data: {
          entityName: 'User',
          entityId: user.id,
          action: 'USER_LOGOUT',
          performedById: user.id,
          performedByName: user.fullName,
          role: user.role,
          ipAddress,
          reasonForChange: `Personnel ${user.fullName} (${userIdentifier}) logged out / ended QC session`,
          diffPayload: JSON.stringify({
            username: user.username,
            employeeId: user.employeeId,
            role: user.role,
            eventType: 'USER_LOGOUT',
            details: `User session terminated gracefully for ${user.fullName}`,
          }),
        },
      });
    }

    return { success: true, message: 'Logged out successfully' };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    if (!newPassword || newPassword.length < 4) {
      throw new AppError('New password must be at least 4 characters long', 400);
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      throw new AppError('Unauthorized: Account is inactive or user not found', 401);
    }

    if (currentPassword) {
      const valid = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!valid) {
        throw new AppError('Current password is incorrect', 400);
      }
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);
    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash,
        mustChangePassword: false,
      },
    });

    await prisma.userAccessAudit.create({
      data: {
        actorId: userId,
        targetUserId: userId,
        action: 'PASSWORD_CHANGED',
        changes: { mustChangePassword: { from: user.mustChangePassword, to: false } },
      },
    });

    return { success: true, message: 'Password updated successfully' };
  }
}

export const authService = new AuthService();
