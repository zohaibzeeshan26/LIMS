import bcrypt from 'bcrypt';
import { Role } from '@prisma/client';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';
import {
  PERMISSION_GROUPS,
  ROLE_DEFAULT_PERMISSIONS,
  resolveEffectivePermissions,
  sanitizePermissionsForRole,
} from '../config/rbac';

export interface CreateUserInput {
  fullName: string;
  email?: string;
  username?: string;
  employeeId?: string;
  department?: string;
  role: Role;
  assignedLab?: string | null;
  allowedLabs?: string[];
  displayTitle?: string | null;
  showInQuickLogin?: boolean;
  permissions?: string[];
  password: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
}

export interface UpdateUserInput {
  fullName?: string;
  email?: string;
  username?: string;
  employeeId?: string;
  department?: string;
  role?: Role;
  assignedLab?: string | null;
  allowedLabs?: string[];
  displayTitle?: string | null;
  showInQuickLogin?: boolean;
  permissions?: string[];
  isActive?: boolean;
  mustChangePassword?: boolean;
  password?: string;
}

export interface ActorContext {
  id: string;
  role: Role;
  fullName?: string;
  employeeId?: string;
}

export class UsersService {
  getPermissionsCatalog() {
    return {
      groups: PERMISSION_GROUPS,
      roleDefaults: ROLE_DEFAULT_PERMISSIONS,
    };
  }

  async getAccessAudits(targetUserId?: string) {
    const where: any = {};
    if (targetUserId) where.targetUserId = targetUserId;

    return prisma.userAccessAudit.findMany({
      where,
      include: {
        actor: {
          select: { id: true, fullName: true, employeeId: true, role: true },
        },
        targetUser: {
          select: { id: true, fullName: true, employeeId: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private mapUserWithPermissions(u: any) {
    const explicitKeys = (u.permissions || []).map((p: any) => p.permissionKey);
    const hasExplicitConfig =
      explicitKeys.length > 0 || (u.accessAuditsTarget?.length || 0) > 0;
    const permissions = resolveEffectivePermissions(u.role, explicitKeys, hasExplicitConfig);
    const allowedLabs =
      u.allowedLabs && u.allowedLabs.length > 0
        ? u.allowedLabs
        : u.assignedLab
        ? [u.assignedLab]
        : [];
    const { permissions: _p, accessAuditsTarget: _a, ...rest } = u;
    return {
      ...rest,
      permissions,
      allowedLabs,
    };
  }

  async findAll(requestingUserRole?: string) {
    const canViewAll =
      requestingUserRole === 'SUPER_ADMIN' ||
      requestingUserRole === 'HOD' ||
      requestingUserRole === 'ADMIN';
    const where: any = {};
    if (!canViewAll) {
      where.role = { not: 'SUPER_ADMIN' };
    }

    const users = await prisma.user.findMany({
      where,
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        employeeId: true,
        department: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        assignedLab: true,
        allowedLabs: true,
        displayTitle: true,
        showInQuickLogin: true,
        lastLogin: true,
        createdAt: true,
        updatedAt: true,
        permissions: {
          select: { permissionKey: true },
        },
        accessAuditsTarget: {
          where: { action: { in: ['USER_CREATED', 'PERMISSIONS_CHANGED', 'ROLE_CHANGED'] } },
          select: { id: true },
          take: 1,
        },
        _count: {
          select: {
            accessionedSamples: true,
            performedTests: true,
            calibrations: true,
          },
        },
      },
      orderBy: { fullName: 'asc' },
    });

    const getRoleRank = (u: any) => {
      const r = (u.role || '').toUpperCase();
      if (r === 'SUPER_ADMIN') return 1;
      if (r === 'ADMIN') return 2;
      if (r === 'HOD') return 3;
      if (r === 'MANAGER') return 4;
      if (r === 'DEPUTY_MANAGER') return 5;
      if (r === 'SHIFT_INCHARGE') return 6;
      if (r === 'DOCUMENTATION_MANAGER') return 7;
      if (r === 'DATA_ENTRY_OPERATOR') return 8;
      if (r === 'TESTING_ANALYST') return 9;
      if (r === 'ANALYST' || r === 'QC_ANALYST') return 10;
      if (r === 'QA_MANAGER') return 11;
      if (r === 'LAB_TECHNICIAN') return 12;
      if (r === 'AUDITOR') return 13;
      if (r === 'USER') return 14;
      return 99;
    };

    return users
      .map((u) => this.mapUserWithPermissions(u))
      .sort((a, b) => {
        const rankA = getRoleRank(a);
        const rankB = getRoleRank(b);
        if (rankA !== rankB) return rankA - rankB;
        return a.fullName.localeCompare(b.fullName);
      });
  }

  async findOne(id: string, requestingUserRole?: string) {
    const isSuperAdmin = requestingUserRole === 'SUPER_ADMIN';
    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        employeeId: true,
        department: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        assignedLab: true,
        allowedLabs: true,
        displayTitle: true,
        showInQuickLogin: true,
        lastLogin: true,
        createdAt: true,
        updatedAt: true,
        permissions: {
          select: { permissionKey: true },
        },
        accessAuditsTarget: {
          where: { action: { in: ['USER_CREATED', 'PERMISSIONS_CHANGED', 'ROLE_CHANGED'] } },
          select: { id: true },
          take: 1,
        },
        _count: {
          select: {
            accessionedSamples: true,
            performedTests: true,
            calibrations: true,
          },
        },
      },
    });

    if (!user) {
      throw new AppError('User not found', 404);
    }

    if (user.role === 'SUPER_ADMIN' && !isSuperAdmin) {
      throw new AppError('Access Denied: Super Admin data is restricted', 403);
    }

    return this.mapUserWithPermissions(user);
  }

  async create(data: CreateUserInput, actor?: ActorContext) {
    if (!data.fullName || !data.role || !data.password) {
      throw new AppError('Full Name, Role, and Password are required', 400);
    }

    const cleanEmployeeId = data.employeeId?.trim()
      ? data.employeeId.trim()
      : `EMP-${Date.now().toString().slice(-6)}`;
    if (!/^[a-zA-Z0-9._-]+$/.test(cleanEmployeeId)) {
      throw new AppError('Employee ID may only contain letters, numbers, dots, underscores, or hyphens', 400);
    }

    if (data.password.length < 4) {
      throw new AppError('Password must be at least 4 characters long', 400);
    }

    const actorRole = actor?.role;
    const isAdminOrSuperAdmin =
      actorRole === Role.SUPER_ADMIN || actorRole === Role.ADMIN;
    if (
      (data.role === Role.SUPER_ADMIN || data.role === Role.ADMIN) &&
      !isAdminOrSuperAdmin
    ) {
      throw new AppError('Access Denied: Only Super Admin or Admin can create Admin or Super Admin accounts', 403);
    }

    const cleanUsername = data.username ? data.username.trim().toLowerCase() : null;
    let cleanEmail = data.email?.trim().toLowerCase();
    if (!cleanEmail) {
      const basePrefix = (cleanUsername || cleanEmployeeId || 'user')
        .toLowerCase()
        .replace(/[^a-z0-9._-]/g, '');
      cleanEmail = `${basePrefix}@citypharma.local`;
      let counter = 1;
      while (await prisma.user.findUnique({ where: { email: cleanEmail } })) {
        cleanEmail = `${basePrefix}${counter}@citypharma.local`;
        counter++;
      }
    } else {
      const existingEmail = await prisma.user.findUnique({ where: { email: cleanEmail } });
      if (existingEmail) {
        throw new AppError(`User with email "${cleanEmail}" already exists`, 409);
      }
    }

    const existingEmployee = await prisma.user.findUnique({
      where: { employeeId: cleanEmployeeId },
    });
    if (existingEmployee) {
      throw new AppError(`User with Employee ID "${cleanEmployeeId}" already exists`, 409);
    }

    if (cleanUsername) {
      const existingUsername = await prisma.user.findUnique({
        where: { username: cleanUsername },
      });
      if (existingUsername) {
        throw new AppError(`User with username "${cleanUsername}" already exists`, 409);
      }
    }

    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(data.password, salt);

    const requestedPermissions =
      data.permissions !== undefined
        ? data.permissions
        : data.role === Role.USER
        ? []
        : ROLE_DEFAULT_PERMISSIONS[data.role] || [];
    const safePermissions = sanitizePermissionsForRole(data.role, requestedPermissions);
    const allowedLabs = Array.isArray(data.allowedLabs)
      ? data.allowedLabs.filter(Boolean)
      : data.assignedLab
      ? [data.assignedLab.trim()]
      : [];

    const newUser = await prisma.user.create({
      data: {
        fullName: data.fullName.trim(),
        email: cleanEmail,
        username: cleanUsername,
        employeeId: cleanEmployeeId,
        department: (data.department || 'Quality Control').trim(),
        role: data.role,
        assignedLab: allowedLabs[0] || (data.assignedLab ? data.assignedLab.trim() : null),
        allowedLabs,
        displayTitle: data.displayTitle ? data.displayTitle.trim() : null,
        showInQuickLogin: Boolean(data.showInQuickLogin),
        isActive: data.isActive !== undefined ? data.isActive : true,
        mustChangePassword: data.mustChangePassword !== undefined ? data.mustChangePassword : true,
        passwordHash,
        permissions: {
          create: safePermissions.map((permissionKey) => ({
            permissionKey,
            assignedById: actor?.id || null,
          })),
        },
      },
      select: {
        id: true,
        email: true,
        username: true,
        fullName: true,
        employeeId: true,
        department: true,
        role: true,
        isActive: true,
        mustChangePassword: true,
        assignedLab: true,
        allowedLabs: true,
        displayTitle: true,
        showInQuickLogin: true,
        lastLogin: true,
        createdAt: true,
        updatedAt: true,
        permissions: { select: { permissionKey: true } },
      },
    });

    await prisma.userAccessAudit.create({
      data: {
        actorId: actor?.id || null,
        targetUserId: newUser.id,
        action: 'USER_CREATED',
        oldRole: null,
        newRole: newUser.role,
        changes: {
          fullName: newUser.fullName,
          employeeId: newUser.employeeId,
          isActive: newUser.isActive,
          permissions: safePermissions,
          allowedLabs,
        },
      },
    });

    const userIdentifier = newUser.username ? `@${newUser.username}` : newUser.employeeId;
    await prisma.auditTrail.create({
      data: {
        entityName: 'User',
        entityId: newUser.id,
        action: 'USER_CREATED',
        performedById: actor?.id || null,
        performedByName: actor?.fullName || 'Administrator',
        role: actor?.role || 'ADMIN',
        ipAddress: '127.0.0.1',
        reasonForChange: `Personnel ${newUser.fullName} (${userIdentifier}) provisioned with role ${newUser.role}`,
        diffPayload: JSON.stringify({
          employeeId: newUser.employeeId,
          role: newUser.role,
          permissions: safePermissions,
          allowedLabs,
        }),
      },
    });

    return {
      ...newUser,
      permissions: safePermissions,
    };
  }

  async update(id: string, data: UpdateUserInput, actor?: ActorContext) {
    const existing = await prisma.user.findUnique({
      where: { id },
      include: { permissions: { select: { permissionKey: true } } },
    });

    if (!existing) {
      throw new AppError('User not found', 404);
    }

    const actorRole = actor?.role;
    const isSelf = actor?.id === id;
    const isAdminOrSuperAdmin =
      actorRole === Role.SUPER_ADMIN || actorRole === Role.ADMIN;

    // Hierarchy protection: HOD cannot modify Admin or Super Admin accounts
    if (!isAdminOrSuperAdmin) {
      if (existing.role === Role.SUPER_ADMIN || existing.role === Role.ADMIN) {
        throw new AppError('Access Denied: HOD cannot modify, disable, or reset Admin or Super Admin accounts', 403);
      }
      if (data.role && (data.role === Role.SUPER_ADMIN || data.role === Role.ADMIN)) {
        throw new AppError('Access Denied: Only Super Admin or Admin can assign Admin or Super Admin roles', 403);
      }
    }
    if (
      isSelf &&
      actorRole !== Role.SUPER_ADMIN &&
      (data.role !== undefined ||
        data.permissions !== undefined ||
        data.allowedLabs !== undefined ||
        data.isActive !== undefined)
    ) {
      throw new AppError('Access Denied: You cannot modify your own role, permissions, or active status', 403);
    }

    if (data.employeeId !== undefined && data.employeeId !== existing.employeeId) {
      const cleanEmpId = data.employeeId.trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(cleanEmpId)) {
        throw new AppError('Employee ID may only contain letters, numbers, dots, underscores, or hyphens', 400);
      }
      const dupEmp = await prisma.user.findUnique({ where: { employeeId: cleanEmpId } });
      if (dupEmp && dupEmp.id !== id) {
        throw new AppError(`Employee ID "${cleanEmpId}" is already assigned`, 409);
      }
    }

    if (data.email && data.email.trim().toLowerCase() !== existing.email) {
      const dupEmail = await prisma.user.findUnique({
        where: { email: data.email.trim().toLowerCase() },
      });
      if (dupEmail && dupEmail.id !== id) {
        throw new AppError(`Email "${data.email}" is already registered`, 409);
      }
    }

    const targetRole = data.role || existing.role;
    const updateData: any = {};
    if (data.fullName !== undefined) updateData.fullName = data.fullName.trim();
    if (data.email !== undefined) updateData.email = data.email.trim().toLowerCase();
    if (data.username !== undefined) updateData.username = data.username ? data.username.trim().toLowerCase() : null;
    if (data.employeeId !== undefined) updateData.employeeId = data.employeeId.trim();
    if (data.department !== undefined) updateData.department = data.department.trim();
    if (data.role !== undefined) updateData.role = data.role;
    if (data.isActive !== undefined) updateData.isActive = data.isActive;
    if (data.mustChangePassword !== undefined) updateData.mustChangePassword = data.mustChangePassword;
    if (data.displayTitle !== undefined) updateData.displayTitle = data.displayTitle ? data.displayTitle.trim() : null;
    if (data.showInQuickLogin !== undefined) updateData.showInQuickLogin = Boolean(data.showInQuickLogin);

    if (data.allowedLabs !== undefined) {
      const cleanLabs = data.allowedLabs.filter(Boolean);
      updateData.allowedLabs = cleanLabs;
      updateData.assignedLab = cleanLabs[0] || null;
    } else if (data.assignedLab !== undefined) {
      updateData.assignedLab = data.assignedLab ? data.assignedLab.trim() : null;
      updateData.allowedLabs = updateData.assignedLab ? [updateData.assignedLab] : [];
    }

    if (data.password && data.password.trim().length > 0) {
      const actorRoleStr = String(actor?.role || '').trim().toUpperCase();
      if (actorRoleStr !== 'SUPER_ADMIN') {
        throw new AppError('Access denied: Only Super Admin can change or reset user passwords.', 403);
      }
      if (data.password.trim().length < 4) {
        throw new AppError('Password must be at least 4 characters long', 400);
      }
      const salt = await bcrypt.genSalt(10);
      updateData.passwordHash = await bcrypt.hash(data.password.trim(), salt);
      updateData.mustChangePassword = true;
    }

    const oldPermissions = existing.permissions.map((p) => p.permissionKey);
    let nextPermissions: string[] | null = null;
    if (data.permissions !== undefined) {
      nextPermissions = sanitizePermissionsForRole(targetRole, data.permissions);
    } else if (data.role && data.role !== existing.role) {
      nextPermissions = sanitizePermissionsForRole(
        targetRole,
        ROLE_DEFAULT_PERMISSIONS[targetRole] || []
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (nextPermissions !== null) {
        await tx.userPermission.deleteMany({ where: { userId: id } });
        if (nextPermissions.length > 0) {
          await tx.userPermission.createMany({
            data: nextPermissions.map((permissionKey) => ({
              userId: id,
              permissionKey,
              assignedById: actor?.id || null,
            })),
          });
        }
      }

      return tx.user.update({
        where: { id },
        data: updateData,
        select: {
          id: true,
          email: true,
          username: true,
          fullName: true,
          employeeId: true,
          department: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          assignedLab: true,
          allowedLabs: true,
          displayTitle: true,
          showInQuickLogin: true,
          lastLogin: true,
          createdAt: true,
          updatedAt: true,
          permissions: { select: { permissionKey: true } },
          accessAuditsTarget: {
            where: { action: { in: ['USER_CREATED', 'PERMISSIONS_CHANGED', 'ROLE_CHANGED'] } },
            select: { id: true },
            take: 1,
          },
        },
      });
    });

    // Record granular access audit logs
    if (data.role && data.role !== existing.role) {
      await prisma.userAccessAudit.create({
        data: {
          actorId: actor?.id || null,
          targetUserId: id,
          action: 'ROLE_CHANGED',
          oldRole: existing.role,
          newRole: data.role,
          changes: {
            oldRole: existing.role,
            newRole: data.role,
            oldPermissions,
            newPermissions: nextPermissions ?? oldPermissions,
          },
        },
      });
    }

    if (nextPermissions !== null && JSON.stringify(oldPermissions.sort()) !== JSON.stringify([...nextPermissions].sort())) {
      await prisma.userAccessAudit.create({
        data: {
          actorId: actor?.id || null,
          targetUserId: id,
          action: 'PERMISSIONS_CHANGED',
          oldRole: existing.role,
          newRole: updated.role,
          changes: {
            added: nextPermissions.filter((p) => !oldPermissions.includes(p)),
            removed: oldPermissions.filter((p) => !nextPermissions!.includes(p)),
            permissions: nextPermissions,
          },
        },
      });
    }

    if (data.isActive !== undefined && data.isActive !== existing.isActive) {
      await prisma.userAccessAudit.create({
        data: {
          actorId: actor?.id || null,
          targetUserId: id,
          action: 'STATUS_CHANGED',
          oldRole: existing.role,
          newRole: updated.role,
          changes: { isActive: { from: existing.isActive, to: data.isActive } },
        },
      });
    }

    if (data.password && data.password.trim().length > 0) {
      await prisma.userAccessAudit.create({
        data: {
          actorId: actor?.id || null,
          targetUserId: id,
          action: 'PASSWORD_RESET',
          oldRole: existing.role,
          newRole: updated.role,
          changes: { mustChangePassword: true },
        },
      });
    }

    return this.mapUserWithPermissions(updated);
  }

  async updateRole(id: string, newRole: Role, actor?: ActorContext, permissions?: string[]) {
    return this.update(id, { role: newRole, permissions }, actor);
  }

  async updateRolePermissions(targetRole: Role, permissions: string[], actor?: ActorContext) {
    if (targetRole === Role.SUPER_ADMIN) {
      throw new AppError('Security Violation: Super Admin permissions cannot be revoked or modified', 403);
    }

    const isAdminOrSuperAdmin =
      actor?.role === Role.SUPER_ADMIN || actor?.role === Role.ADMIN;
    if (targetRole === Role.ADMIN && !isAdminOrSuperAdmin) {
      throw new AppError('Access Denied: HOD cannot modify Admin or Super Admin permissions', 403);
    }

    const safePermissions = sanitizePermissionsForRole(targetRole, permissions || []);
    const targetUsers = await prisma.user.findMany({
      where: { role: targetRole },
      select: { id: true, role: true },
    });

    await prisma.$transaction(async (tx) => {
      for (const u of targetUsers) {
        await tx.userPermission.deleteMany({ where: { userId: u.id } });
        if (safePermissions.length > 0) {
          await tx.userPermission.createMany({
            data: safePermissions.map((permissionKey) => ({
              userId: u.id,
              permissionKey,
              assignedById: actor?.id || null,
            })),
          });
        }
        await tx.userAccessAudit.create({
          data: {
            actorId: actor?.id || null,
            targetUserId: u.id,
            action: 'PERMISSIONS_CHANGED',
            oldRole: u.role,
            newRole: u.role,
            changes: {
              scope: 'ROLE_WIDE_MATRIX',
              role: targetRole,
              permissions: safePermissions,
            },
          },
        });
      }
    });

    return {
      role: targetRole,
      updatedCount: targetUsers.length,
      permissions: safePermissions,
    };
  }

  async delete(id: string, actor?: ActorContext, permanent: boolean = false) {
    if (actor?.id === id) {
      throw new AppError('Security Violation: You cannot delete or deactivate your own account', 403);
    }

    const existing = await prisma.user.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            submittedSamples: true,
            receivedSamples: true,
            accessionedSamples: true,
            assignedSamples: true,
            supervisedAssignments: true,
            performedTests: true,
            calibrations: true,
            reportedOos: true,
            approvedOos: true,
          },
        },
      },
    });
    if (!existing) {
      throw new AppError('User not found', 404);
    }

    const isAdminOrSuperAdmin =
      actor?.role === Role.SUPER_ADMIN || actor?.role === Role.ADMIN;
    if (!isAdminOrSuperAdmin && (existing.role === Role.SUPER_ADMIN || existing.role === Role.ADMIN)) {
      throw new AppError('Access Denied: HOD cannot deactivate or delete Admin or Super Admin accounts', 403);
    }

    if (permanent) {
      const counts = existing._count;
      const totalRefs =
        counts.submittedSamples +
        counts.receivedSamples +
        counts.accessionedSamples +
        counts.assignedSamples +
        counts.supervisedAssignments +
        counts.performedTests +
        counts.calibrations +
        counts.reportedOos +
        counts.approvedOos;

      if (totalRefs > 0) {
        throw new AppError(
          `Cannot permanently delete "${existing.fullName}" because ${totalRefs} historical sample/test/OOS record(s) reference this account. Please Deactivate/Suspend instead to preserve cGMP audit integrity.`,
          409
        );
      }

      await prisma.user.delete({ where: { id } });

      return {
        message: `User "${existing.fullName}" permanently deleted`,
        deleted: true,
        id,
      };
    }

    const deactivated = await prisma.user.update({
      where: { id },
      data: { isActive: false, showInQuickLogin: false },
      select: {
        id: true,
        email: true,
        fullName: true,
        employeeId: true,
        role: true,
        isActive: true,
        showInQuickLogin: true,
      },
    });

    await prisma.userAccessAudit.create({
      data: {
        actorId: actor?.id || null,
        targetUserId: id,
        action: 'STATUS_CHANGED',
        oldRole: existing.role,
        newRole: existing.role,
        changes: { isActive: { from: existing.isActive, to: false } },
      },
    });

    return {
      message: 'User account deactivated successfully (audit trail preserved)',
      user: deactivated,
    };
  }
}

export const usersService = new UsersService();
