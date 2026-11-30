import { Role } from '@prisma/client';

export interface PermissionMeta {
  key: string;
  label: string;
  action: string;
  isPrivileged?: boolean; // HOD / Admin / Superadmin only
}

export interface PermissionGroup {
  module: string;
  label: string;
  permissions: PermissionMeta[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    module: 'dashboard',
    label: 'Dashboard & Operations',
    permissions: [
      { key: 'dashboard.view', label: 'View QC Dashboard & Analytics', action: 'view' },
      { key: 'lab_operations.view', label: 'View Lab Operations', action: 'view' },
      { key: 'activity.view', label: 'View Daily Working Activity', action: 'view' },
      { key: 'priority_notice.view', label: 'View Priority Notices', action: 'view' },
    ],
  },
  {
    module: 'samples',
    label: 'Sample Registration',
    permissions: [
      { key: 'samples.view', label: 'View Samples', action: 'view' },
      { key: 'samples.create', label: 'Register / Create Samples', action: 'create' },
      { key: 'samples.edit', label: 'Edit / Submit / Archive Samples', action: 'edit' },
    ],
  },
  {
    module: 'tasks',
    label: 'Sample Assignment',
    permissions: [
      { key: 'tasks.view', label: 'View Sample Assignments', action: 'view' },
      { key: 'tasks.assign', label: 'Assign Samples to Analysts', action: 'assign' },
      { key: 'tasks.edit', label: 'Edit Task Assignments', action: 'edit' },
    ],
  },
  {
    module: 'testing',
    label: 'Testing & Worksheets',
    permissions: [
      { key: 'testing.view', label: 'View Testing Worksheets & Specs', action: 'view' },
      { key: 'testing.execute', label: 'Perform Tests & Submit Results', action: 'execute' },
      { key: 'testing.edit', label: 'Edit Test Results', action: 'edit' },
      { key: 'testing.verify', label: 'Verify / Approve Test Results', action: 'approve' },
    ],
  },
  {
    module: 'documents',
    label: 'Documents & Products',
    permissions: [
      { key: 'documents.view', label: 'View Products & PDF Documents', action: 'view' },
      { key: 'documents.create_product', label: 'Create Product Records', action: 'create' },
      { key: 'documents.upload', label: 'Upload / Replace PDF Documents', action: 'upload' },
      { key: 'documents.delete', label: 'Delete Products / Request Doc Deletion', action: 'delete' },
      {
        key: 'documents.approve_deletion',
        label: 'Approve / Reject Document Deletions (Superadmin & HOD only)',
        action: 'approve',
        isPrivileged: true,
      },
    ],
  },
  {
    module: 'batches',
    label: 'Quality Review, Batches & CoA',
    permissions: [
      { key: 'batches.view', label: 'View Batches & CoAs', action: 'view' },
      { key: 'batches.create', label: 'Create Batches & Generate CoAs', action: 'create' },
      { key: 'batches.approve', label: 'Release / Approve Batches & CoAs', action: 'approve' },
    ],
  },
  {
    module: 'oos',
    label: 'OOS Incidents',
    permissions: [
      { key: 'oos.view', label: 'View OOS Incidents', action: 'view' },
      { key: 'oos.create', label: 'Report OOS Incidents', action: 'create' },
      { key: 'oos.edit', label: 'Investigate / Edit OOS Incidents', action: 'edit' },
      { key: 'oos.approve', label: 'Approve / Close OOS Incidents', action: 'approve' },
    ],
  },
  {
    module: 'instruments',
    label: 'Instruments & Laboratories',
    permissions: [
      { key: 'instruments.view', label: 'View Labs, Instruments & Categories', action: 'view' },
      { key: 'instruments.create', label: 'Create Instruments & Categories', action: 'create' },
      { key: 'instruments.edit', label: 'Edit / Log Instrument Calibrations', action: 'edit' },
    ],
  },
  {
    module: 'askprol',
    label: 'Askprol QC Reports',
    permissions: [
      { key: 'askprol.view', label: 'View Askprol QC Reports', action: 'view' },
      { key: 'askprol.create', label: 'Calculate & Create Askprol Reports', action: 'create' },
      { key: 'askprol.delete', label: 'Delete Askprol Reports', action: 'delete' },
    ],
  },
  {
    module: 'audit',
    label: 'Audit Trail (HOD / Admin)',
    permissions: [
      { key: 'audit.view', label: 'View Audit Trail', action: 'view', isPrivileged: true },
      { key: 'audit.create', label: 'Log Audit Entries', action: 'create', isPrivileged: true },
    ],
  },
  {
    module: 'users',
    label: 'User & Role Management (Superadmin / Admin)',
    permissions: [
      { key: 'users.view', label: 'View Users & Access Audits', action: 'view', isPrivileged: true },
      { key: 'users.create', label: 'Create Users', action: 'create', isPrivileged: true },
      { key: 'users.edit', label: 'Edit Users, Status, Password & Permissions', action: 'edit', isPrivileged: true },
      { key: 'users.delete', label: 'Delete / Deactivate Users', action: 'delete', isPrivileged: true },
    ],
  },
];

export const ALL_PERMISSION_KEYS: string[] = PERMISSION_GROUPS.flatMap((g) =>
  g.permissions.map((p) => p.key)
);

export const PRIVILEGED_PERMISSION_KEYS = new Set<string>(
  PERMISSION_GROUPS.flatMap((g) =>
    g.permissions.filter((p) => p.isPrivileged).map((p) => p.key)
  )
);

const OPERATIONAL_ALL_PERMISSIONS = ALL_PERMISSION_KEYS.filter(
  (k) => !PRIVILEGED_PERMISSION_KEYS.has(k)
);

/**
 * Default permissions applied when a role is selected.
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<Role, string[]> = {
  SUPER_ADMIN: [...ALL_PERMISSION_KEYS],
  ADMIN: ALL_PERMISSION_KEYS.filter((k) => k !== 'documents.approve_deletion'),
  HOD: [
    'dashboard.view',
    'lab_operations.view',
    'activity.view',
    'priority_notice.view',
    'samples.view',
    'tasks.view',
    'testing.view',
    'documents.view',
    'documents.approve_deletion',
    'batches.view',
    'oos.view',
    'instruments.view',
    'askprol.view',
    'audit.view',
    'audit.create',
    'users.view',
  ],
  MANAGER: [...OPERATIONAL_ALL_PERMISSIONS],
  DEPUTY_MANAGER: [...OPERATIONAL_ALL_PERMISSIONS],
  SHIFT_INCHARGE: [...OPERATIONAL_ALL_PERMISSIONS],
  ANALYST: ['samples.view', 'tasks.view', 'testing.view', 'testing.execute', 'testing.edit'],
  TESTING_ANALYST: ['samples.view', 'tasks.view', 'testing.view', 'testing.execute', 'testing.edit'],
  QC_ANALYST: ['samples.view', 'tasks.view', 'testing.view', 'testing.execute', 'testing.edit'],
  DATA_ENTRY_OPERATOR: ['documents.view', 'documents.create_product', 'documents.upload'],
  QA_MANAGER: [
    'dashboard.view',
    'activity.view',
    'samples.view',
    'testing.view',
    'testing.verify',
    'documents.view',
    'batches.view',
    'batches.create',
    'batches.approve',
    'oos.view',
    'oos.create',
    'oos.edit',
    'oos.approve',
    'instruments.view',
    'askprol.view',
  ],
  LAB_TECHNICIAN: ['samples.view', 'samples.create', 'samples.edit', 'instruments.view', 'instruments.create'],
  DOCUMENTATION_MANAGER: [
    'documents.view',
    'documents.create_product',
    'documents.upload',
    'documents.delete',
  ],
  PRODUCT_DOCUMENTATION_OFFICER: [
    'documents.view',
    'documents.create_product',
    'documents.upload',
  ],
  AUDITOR: [
    'dashboard.view',
    'activity.view',
    'samples.view',
    'testing.view',
    'documents.view',
    'batches.view',
    'oos.view',
    'instruments.view',
    'askprol.view',
    'audit.view',
  ],
  USER: [],
};

/**
 * Five cGMP operational roles that must NEVER receive HOD, Admin, or Superadmin permissions.
 */
export const OPERATIONAL_CEILING_ROLES = new Set<Role>([
  Role.MANAGER,
  Role.SHIFT_INCHARGE,
  Role.DEPUTY_MANAGER,
  Role.ANALYST,
  Role.TESTING_ANALYST,
  Role.QC_ANALYST,
  Role.DATA_ENTRY_OPERATOR,
  Role.LAB_TECHNICIAN,
  Role.USER,
]);

export function isPermissionAllowedForRole(role: Role, permissionKey: string): boolean {
  if (!ALL_PERMISSION_KEYS.includes(permissionKey)) return false;
  if (role === Role.SUPER_ADMIN) return true;
  if (permissionKey === 'documents.approve_deletion') {
    return role === Role.HOD;
  }
  if (OPERATIONAL_CEILING_ROLES.has(role) && PRIVILEGED_PERMISSION_KEYS.has(permissionKey)) {
    return false;
  }
  return true;
}

export function sanitizePermissionsForRole(role: Role, requestedPermissions: string[]): string[] {
  const unique = Array.from(new Set(requestedPermissions || []));
  return unique.filter((p) => isPermissionAllowedForRole(role, p));
}

export function resolveEffectivePermissions(
  role: Role,
  explicitPermissions: string[],
  hasExplicitConfig: boolean
): string[] {
  if (role === Role.SUPER_ADMIN) {
    return [...ALL_PERMISSION_KEYS];
  }
  if (hasExplicitConfig) {
    return sanitizePermissionsForRole(role, explicitPermissions);
  }
  if (role === Role.USER) {
    return [];
  }
  return ROLE_DEFAULT_PERMISSIONS[role] || [];
}

export function isAssignedOnlyRole(role: Role): boolean {
  return (
    role === Role.ANALYST ||
    role === Role.TESTING_ANALYST ||
    role === Role.QC_ANALYST
  );
}

