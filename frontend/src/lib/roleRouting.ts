import { Role } from '@/types/lims';
import { getEffectiveUserPermissions, getPermittedWorkAreas } from './rbac';

export interface UserRoutingInfo {
  role?: Role | string;
  department?: string;
  username?: string;
  email?: string;
  permissions?: string[];
  allowedLabs?: string[];
  mustChangePassword?: boolean;
}

export function normalizeRoleKey(role?: string | null): string {
  return (role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
}

export const PORTAL_LANDING_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'HOD',
  'MANAGER',
  'QC_MANAGER',
  'DEPUTY_MANAGER',
  'ASSISTANT_MANAGER',
  'SHIFT_INCHARGE',
]);

export function isPortalLandingRole(role?: string | null): boolean {
  return PORTAL_LANDING_ROLES.has(normalizeRoleKey(role));
}

export const DOC_MANAGEMENT_ALLOWED_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'HOD',
  'MANAGER',
  'QC_MANAGER',
  'DOCUMENTATION_MANAGER',
  'DATA_ENTRY_OPERATOR',
]);

export function canAccessDocumentationManagement(role?: string | null): boolean {
  return DOC_MANAGEMENT_ALLOWED_ROLES.has(normalizeRoleKey(role));
}

/**
 * Maps an authenticated user to their role-based / permission-based landing page.
 */
export function getRoleDashboardPath(user: UserRoutingInfo | null | undefined): string {
  if (!user || !user.role) return '/login';

  if (user.mustChangePassword) {
    return '/change-password';
  }

  const role = normalizeRoleKey(user.role);

  // Senior management & administrative roles -> Portal Hub (/portal)
  if (PORTAL_LANDING_ROLES.has(role)) {
    return '/portal';
  }

  // Analyst & Sr. Analyst -> Assigned Testing Work
  if (
    role === 'ANALYST' ||
    role === 'TESTING_ANALYST' ||
    role === 'QC_ANALYST' ||
    role === 'SR_EXECUTIVE_ANALYST' ||
    role === 'SENIOR_ANALYST' ||
    role === 'SR_ANALYST'
  ) {
    return '/testing';
  }

  // Sample Intake (@reg.analyst / LAB_TECHNICIAN / REGISTRATION_ANALYST) -> Sample Registration
  if (
    role === 'LAB_TECHNICIAN' ||
    role === 'REGISTRATION_ANALYST' ||
    role === 'SAMPLE_INTAKE' ||
    role === 'SAMPLE_REGISTRATION' ||
    role === 'SAMPLE_REGISTRATION_ANALYST' ||
    (user.username || '').toLowerCase() === 'reg.analyst'
  ) {
    return '/samples';
  }

  // Data Entry Operator & Documentation roles -> Document Work
  if (
    role === 'DATA_ENTRY_OPERATOR' ||
    role === 'DOCUMENTATION_MANAGER'
  ) {
    return '/documentation-manager';
  }

  // Permission-based routing for custom/standard USER accounts
  const perms = getEffectiveUserPermissions(user);
  if (perms.length === 0) {
    return '/'; // AppShell shows "No Access - Contact Admin" screen with Logout button
  }

  const areas = getPermittedWorkAreas(user);
  if (areas.length === 1) {
    return areas[0].href;
  }

  return '/';
}
