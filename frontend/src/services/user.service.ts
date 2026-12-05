import { api } from '@/lib/api';
import { User, Role } from '@/types/lims';

export interface CreateUserData {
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

export interface UpdateUserData {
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

export interface DeleteUserResponse {
  success?: boolean;
  deleted?: boolean;
  deactivated?: boolean;
  message: string;
}

export interface AccessAuditRecord {
  id: string;
  action: string;
  oldRole?: string | null;
  newRole?: string | null;
  changes?: any;
  createdAt: string;
  actor?: { id: string; fullName: string; employeeId: string; role: string } | null;
  targetUser?: { id: string; fullName: string; employeeId: string; role: string } | null;
}

export const userService = {
  getAll: () => api.get<User[]>('/users'),

  getById: (id: string) => api.get<User>(`/users/${id}`),

  getPermissionsCatalog: () => api.get<any>('/users/permissions-catalog'),

  getAccessAudits: (userId?: string) =>
    api.get<AccessAuditRecord[]>(userId ? `/users/access-audits?userId=${encodeURIComponent(userId)}` : '/users/access-audits'),

  create: (data: CreateUserData) => api.post<User>('/users', data),

  update: (id: string, data: UpdateUserData) => api.put<User>(`/users/${id}`, data),

  updateRole: (id: string, role: Role, permissions?: string[]) =>
    api.patch<User>(`/users/${id}/role`, { role, permissions }),

  updateRolePermissions: (role: string, permissions: string[]) =>
    api.put<{ role: string; updatedCount: number; permissions: string[] }>(
      `/users/role-permissions/${encodeURIComponent(role)}`,
      { permissions }
    ),

  delete: (id: string, permanent = false) =>
    api.delete<DeleteUserResponse>(`/users/${id}${permanent ? '?permanent=true' : ''}`),
};
