'use client';

import React, { useState, useMemo, useEffect } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { samplingService } from '@/services/sampling.service';
import { productService } from '@/services/product.service';
import { auditService } from '@/services/audit.service';
import { userService, CreateUserData, UpdateUserData } from '@/services/user.service';
import { useAuth } from '@/context/AuthContext';
import { ROLE_DEFAULT_PERMISSIONS } from '@/lib/rbac';
import {
  ShieldCheck,
  Users,
  Settings,
  Activity,
  Layers,
  FileText,
  UserPlus,
  KeyRound,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Search,
  ExternalLink,
  Shield,
  Lock,
  Building2,
  Microscope,
  FlaskConical,
  Check,
  X,
  FileCheck2,
  Sliders,
  Sparkles,
  RefreshCw,
  Plus,
  UserCheck,
  ToggleLeft,
  ToggleRight,
  ChevronRight,
  Beaker,
  Clock,
  Eye,
  Award,
  Filter,
  CheckCircle,
  XCircle,
  HelpCircle,
  Save,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date';
import { Role, User, LaboratoryAccess } from '@/types/lims';
import { NewSampleModal } from '@/components/samples/NewSampleModal';
import { PendingDocumentDeletionsCard } from '@/components/dashboard/PendingDocumentDeletionsCard';
import { PendingAtmEditRequestsCard } from '@/components/dashboard/PendingAtmEditRequestsCard';

interface SystemSettingsState {
  electronicSignatureEnforced: boolean;
  auditTrailReasonRequired: boolean;
  dualAuthCoaRelease: boolean;
  automaticOosQuarantine: boolean;
  sessionTimeoutMinutes: number;
  labContainmentLockout: boolean;
  passwordExpiryDays: number;
}

const DEFAULT_SETTINGS: SystemSettingsState = {
  electronicSignatureEnforced: true,
  auditTrailReasonRequired: true,
  dualAuthCoaRelease: true,
  automaticOosQuarantine: true,
  sessionTimeoutMinutes: 30,
  labContainmentLockout: true,
  passwordExpiryDays: 90,
};

export interface SuperAdminDashboardProps {
  dateFilter?: string;
  onSelectDateFilter?: (date: string) => void;
}

export function SuperAdminDashboard({ dateFilter = 'ALL', onSelectDateFilter }: SuperAdminDashboardProps = {}) {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();

  // Active Sub-Tab
  const [adminTab, setAdminTab] = useState<'overview' | 'users' | 'laboratories' | 'rbac' | 'settings'>('overview');

  // Modals
  const [isSampleModalOpen, setIsSampleModalOpen] = useState(false);
  const [isAddUserModalOpen, setIsAddUserModalOpen] = useState(false);
  const [roleModalUser, setRoleModalUser] = useState<User | null>(null);
  const [labModalUser, setLabModalUser] = useState<User | null>(null);
  const [passwordModalUser, setPasswordModalUser] = useState<User | null>(null);

  // Modal form states
  const [selectedRole, setSelectedRole] = useState<Role>('QC_ANALYST');
  const [selectedLab, setSelectedLab] = useState<string>('ALL');
  const [newPassword, setNewPassword] = useState<string>('');
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // User filters
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [labFilter, setLabFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // System Settings state
  const [systemSettings, setSystemSettings] = useState<SystemSettingsState>(DEFAULT_SETTINGS);
  const [settingsSaved, setSettingsSaved] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('citi_lims_system_settings');
      if (saved) {
        setSystemSettings(JSON.parse(saved));
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSaveSettings = () => {
    try {
      localStorage.setItem('citi_lims_system_settings', JSON.stringify(systemSettings));
      setSettingsSaved(true);
      setTimeout(() => setSettingsSaved(false), 3000);
    } catch (e) {
      console.error(e);
    }
  };

  // 1. Fetch Users
  const {
    data: usersData,
    refetch: refetchUsers,
    isLoading: isUsersLoading,
  } = useQuery({
    queryKey: ['superadmin-users-list'],
    queryFn: () => userService.getAll(),
    refetchInterval: 10000,
  });

  const users: User[] = useMemo(() => {
    return Array.isArray(usersData) ? usersData : [];
  }, [usersData]);

  // 2. Fetch Metrics
  const { data: metrics } = useQuery({
    queryKey: ['superadmin-metrics'],
    queryFn: () => samplingService.getMetrics(),
    refetchInterval: 10000,
  });

  // 3. Fetch Products
  const { data: products = [] } = useQuery({
    queryKey: ['superadmin-products'],
    queryFn: () => productService.getAll(),
  });

  // 4. Fetch Audit Logs
  const { data: auditLogsData } = useQuery({
    queryKey: ['superadmin-audit-recent'],
    queryFn: () => auditService.getAll({ limit: 8 }),
    refetchInterval: 10000,
  });

  const auditLogs = useMemo(() => {
    if (Array.isArray(auditLogsData)) return auditLogsData;
    if (Array.isArray((auditLogsData as any)?.data)) return (auditLogsData as any).data;
    return [];
  }, [auditLogsData]);

  // 5. Add User form state
  const [newUser, setNewUser] = useState<CreateUserData>({
    username: '',
    email: '',
    fullName: '',
    employeeId: '',
    role: 'QC_ANALYST',
    department: 'Quality Control',
    assignedLab: 'GENERAL',
    password: '',
  });

  // Handle Add User
  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await userService.create(newUser);
      setIsAddUserModalOpen(false);
      setNewUser({
        username: '',
        email: '',
        fullName: '',
        employeeId: '',
        role: 'QC_ANALYST',
        department: 'Quality Control',
        assignedLab: 'GENERAL',
        password: '',
      });
      refetchUsers();
      queryClient.invalidateQueries({ queryKey: ['analysts'] });
      showActionMsg('success', 'User account created successfully.');
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to create user account');
    }
  };

  // Handle Change Role
  const handleSaveRole = async () => {
    if (!roleModalUser) return;
    try {
      await userService.updateRole(roleModalUser.id, selectedRole);
      setRoleModalUser(null);
      refetchUsers();
      queryClient.invalidateQueries({ queryKey: ['analysts'] });
      showActionMsg('success', `Role for ${roleModalUser.fullName} updated to ${selectedRole}.`);
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to update user role');
    }
  };

  // Handle Change Lab
  const handleSaveLab = async () => {
    if (!labModalUser) return;
    try {
      await userService.update(labModalUser.id, {
        assignedLab: selectedLab === 'ALL' ? null : selectedLab,
      });
      setLabModalUser(null);
      refetchUsers();
      showActionMsg('success', `Laboratory assignment updated for ${labModalUser.fullName}.`);
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to update laboratory assignment');
    }
  };

  // Handle Toggle Active/Inactive
  const handleToggleUserStatus = async (targetUser: User) => {
    if (targetUser.id === user?.id) {
      showActionMsg('error', 'Security Violation: You cannot disable your own logged-in account.');
      return;
    }
    const nextStatus = !targetUser.isActive;
    const confirmMsg = nextStatus
      ? `Reactivate account for ${targetUser.fullName}?`
      : `Deactivate account for ${targetUser.fullName}? User will not be able to log in and will be hidden from Quick 1-Click Login.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      await userService.update(targetUser.id, {
        isActive: nextStatus,
        ...(nextStatus ? {} : { showInQuickLogin: false }),
      });
      refetchUsers();
      showActionMsg('success', `Account for ${targetUser.fullName} is now ${nextStatus ? 'ACTIVE' : 'DEACTIVATED'}.`);
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to toggle account status');
    }
  };

  // Handle Permanent Delete User
  const handleDeleteUser = async (targetUser: User) => {
    if (targetUser.id === user?.id) {
      showActionMsg('error', 'Security Violation: You cannot delete your own logged-in account.');
      return;
    }
    const confirmMsg = `Permanently delete user "${targetUser.fullName}" (@${targetUser.username || targetUser.employeeId})? This removes them from login, Quick 1-Click Login, and assignment dropdowns.`;
    if (!window.confirm(confirmMsg)) return;

    try {
      const res = await userService.delete(targetUser.id, true);
      refetchUsers();
      showActionMsg('success', res.message || `User "${targetUser.fullName}" permanently deleted.`);
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to delete user.');


    }
  };

  // Handle Reset Password
  const handleSavePassword = async () => {
    if (!passwordModalUser || !newPassword) return;
    if (newPassword.length < 6) {
      showActionMsg('error', 'Password must be at least 6 characters long');
      return;
    }
    try {
      await userService.update(passwordModalUser.id, { password: newPassword });
      setPasswordModalUser(null);
      setNewPassword('');
      showActionMsg('success', `Password successfully reset for ${passwordModalUser.fullName}.`);
    } catch (err: any) {
      showActionMsg('error', err.message || 'Failed to reset password');
    }
  };

  const showActionMsg = (type: 'success' | 'error', text: string) => {
    setActionMessage({ type, text });
    setTimeout(() => setActionMessage(null), 4000);
  };

  const isAdminOrSuperAdmin = ['SUPER_ADMIN', 'ADMIN'].includes((user?.role || '').toUpperCase());

  // Filtered Users
  const filteredUsers = useMemo(() => {
    return users.filter((u) => {
      const term = searchTerm.toLowerCase();
      const matchSearch =
        u.fullName?.toLowerCase().includes(term) ||
        u.username?.toLowerCase().includes(term) ||
        u.email?.toLowerCase().includes(term) ||
        u.employeeId?.toLowerCase().includes(term);

      const matchRole = !roleFilter || u.role === roleFilter;
      const matchLab = !labFilter || (u.assignedLab || 'ALL') === labFilter || (labFilter === 'ALL' && !u.assignedLab);
      const matchStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'ACTIVE' && u.isActive) ||
        (statusFilter === 'INACTIVE' && !u.isActive);

      return matchSearch && matchRole && matchLab && matchStatus;
    });
  }, [users, searchTerm, roleFilter, labFilter, statusFilter]);

  // Laboratory Stats
  const labStats = useMemo(() => {
    const glUsers = users.filter((u) => u.assignedLab === 'GENERAL' || !u.assignedLab).length;
    const penUsers = users.filter((u) => u.assignedLab === 'PENICILLIN').length;
    const cephUsers = users.filter((u) => u.assignedLab === 'CEPHALOSPORIN').length;
    return { glUsers, penUsers, cephUsers };
  }, [users]);

  // RBAC Matrix Definitions (mapped to live backend/frontend permission keys)
  type AccessLevel = 'FULL' | 'VIEW' | 'NONE';

  const RBAC_MODULES: Array<{
    id: string;
    label: string;
    fullKeys: string[];
    viewKeys: string[];
  }> = [
      {
        id: 'user_mgmt',
        label: 'User & Role Administration',
        fullKeys: ['users.view', 'users.create', 'users.edit', 'users.delete'],
        viewKeys: ['users.view'],
      },
      {
        id: 'system_settings',
        label: 'Dashboard & Lab Operations',
        fullKeys: ['dashboard.view', 'lab_operations.view', 'activity.view', 'priority_notice.view'],
        viewKeys: ['dashboard.view'],
      },
      {
        id: 'sample_logging',
        label: 'Sample Registration & Accessioning',
        fullKeys: ['samples.view', 'samples.create', 'samples.edit'],
        viewKeys: ['samples.view'],
      },
      {
        id: 'task_assignment',
        label: 'Sample Task Allocation to Analysts',
        fullKeys: ['tasks.view', 'tasks.assign', 'tasks.edit'],
        viewKeys: ['tasks.view'],
      },
      {
        id: 'stp_upload',
        label: 'Product STP / SOP Dossier Upload',
        fullKeys: ['documents.view', 'documents.create_product', 'documents.upload', 'documents.delete', 'documents.approve_deletion'],
        viewKeys: ['documents.view'],
      },
      {
        id: 'doc_view',
        label: 'Document Preview & Download',
        fullKeys: ['documents.view'],
        viewKeys: ['documents.view'],
      },
      {
        id: 'testing_entry',
        label: 'Testing Execution & Worksheet Entry',
        fullKeys: ['testing.view', 'testing.execute', 'testing.edit'],
        viewKeys: ['testing.view'],
      },
      {
        id: 'qc_review',
        label: 'Quality Review & Supervisor Sign-off',
        fullKeys: ['testing.verify', 'batches.view'],
        viewKeys: ['batches.view'],
      },
      {
        id: 'coa_release',
        label: 'Certificate of Analysis (CoA) Release',
        fullKeys: ['batches.view', 'batches.create', 'batches.approve'],
        viewKeys: ['batches.view'],
      },
      {
        id: 'audit_trail',
        label: '21 CFR Part 11 Audit Trail Oversight',
        fullKeys: ['audit.view', 'audit.create'],
        viewKeys: ['audit.view'],
      },
    ];

  const MATRIX_ROLES: Array<{ role: Role; label: string; color: string }> = [
    { role: 'SUPER_ADMIN', label: 'Super Admin', color: 'bg-rose-50 text-rose-800 border-rose-300' },
    { role: 'HOD', label: 'HOD', color: 'bg-blue-50 text-blue-800 border-blue-300' },
    { role: 'MANAGER', label: 'QC Manager', color: 'bg-indigo-50 text-indigo-800 border-indigo-300' },
    { role: 'DEPUTY_MANAGER', label: 'Deputy Mgr', color: 'bg-purple-50 text-purple-800 border-purple-300' },
    { role: 'ASSISTANT_MANAGER', label: 'Asst Mgr', color: 'bg-cyan-50 text-cyan-800 border-cyan-300' },
    { role: 'DOCUMENTATION_MANAGER', label: 'Doc Manager', color: 'bg-teal-50 text-teal-800 border-teal-300' },
    { role: 'LAB_TECHNICIAN', label: 'Reg Analyst', color: 'bg-amber-50 text-amber-800 border-amber-300' },
    { role: 'QC_ANALYST', label: 'QC Analyst', color: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
  ];

  const deriveModuleLevel = (perms: string[], mod: (typeof RBAC_MODULES)[number]): AccessLevel => {
    const permSet = new Set(perms || []);
    const hasWrite = mod.fullKeys.some((k) => !mod.viewKeys.includes(k) && permSet.has(k));
    if (hasWrite) return 'FULL';
    if (mod.id === 'doc_view' && permSet.has('documents.view')) return 'FULL';
    if (mod.viewKeys.some((k) => permSet.has(k))) return 'VIEW';
    return 'NONE';
  };

  const buildPermissionsFromMatrix = (
    basePerms: string[],
    modLevels: Record<string, AccessLevel>
  ): string[] => {
    const nextSet = new Set(basePerms || []);
    for (const mod of RBAC_MODULES) {
      const level = modLevels[mod.id] || 'NONE';
      for (const k of mod.fullKeys) nextSet.delete(k);
      for (const k of mod.viewKeys) nextSet.delete(k);
      if (level === 'FULL') {
        for (const k of mod.fullKeys) nextSet.add(k);
      } else if (level === 'VIEW') {
        for (const k of mod.viewKeys) nextSet.add(k);
      }
    }
    return Array.from(nextSet);
  };

  const [rbacScope, setRbacScope] = useState<'ROLE_WIDE' | 'INDIVIDUAL'>('ROLE_WIDE');
  const [selectedOverrideUserId, setSelectedOverrideUserId] = useState<string>('');
  const [roleMatrixDraft, setRoleMatrixDraft] = useState<Record<string, Record<string, AccessLevel>>>({});
  const [dirtyRoles, setDirtyRoles] = useState<Record<string, boolean>>({});
  const [individualMatrixDraft, setIndividualMatrixDraft] = useState<Record<string, AccessLevel>>({});
  const [isIndividualDirty, setIsIndividualDirty] = useState(false);
  const [isSavingRbac, setIsSavingRbac] = useState(false);

  const overrideEligibleUsers = useMemo(() => {
    return users.filter((u) => {
      if (u.isActive === false) return false;
      const r = (u.role || '').toUpperCase();
      if (r === 'SUPER_ADMIN') return false;
      if (!isAdminOrSuperAdmin && r === 'ADMIN') return false;
      return true;
    });
  }, [users, isAdminOrSuperAdmin]);

  useEffect(() => {
    if (!selectedOverrideUserId && overrideEligibleUsers.length > 0) {
      setSelectedOverrideUserId(overrideEligibleUsers[0].id);
    }
  }, [overrideEligibleUsers, selectedOverrideUserId]);

  // Sync live Role-Wide matrix from PostgreSQL users (or defaults)
  useEffect(() => {
    const nextDraft: Record<string, Record<string, AccessLevel>> = {};
    for (const r of MATRIX_ROLES) {
      const sampleUser = users.find((u) => (u.role || '').toUpperCase() === r.role && u.isActive !== false);
      const perms =
        (sampleUser as any)?.permissions && Array.isArray((sampleUser as any).permissions)
          ? (sampleUser as any).permissions
          : ROLE_DEFAULT_PERMISSIONS[r.role] || [];
      nextDraft[r.role] = {};
      for (const mod of RBAC_MODULES) {
        nextDraft[r.role][mod.id] = deriveModuleLevel(perms, mod);
      }
    }
    setRoleMatrixDraft(nextDraft);
    setDirtyRoles({});
  }, [users]);

  // Sync selected Individual User permissions
  useEffect(() => {
    const target = users.find((u) => u.id === selectedOverrideUserId);
    if (!target) return;
    const perms =
      (target as any).permissions && Array.isArray((target as any).permissions)
        ? (target as any).permissions
        : ROLE_DEFAULT_PERMISSIONS[target.role] || [];
    const nextInd: Record<string, AccessLevel> = {};
    for (const mod of RBAC_MODULES) {
      nextInd[mod.id] = deriveModuleLevel(perms, mod);
    }
    setIndividualMatrixDraft(nextInd);
    setIsIndividualDirty(false);
  }, [selectedOverrideUserId, users]);

  const handleSaveRbacPolicy = async () => {
    setIsSavingRbac(true);
    try {
      if (rbacScope === 'ROLE_WIDE') {
        const rolesToSave = Object.keys(dirtyRoles).filter((r) => dirtyRoles[r]);
        if (rolesToSave.length === 0) {
          showActionMsg('success', 'All role permissions are already up to date.');
          return;
        }
        let totalUpdated = 0;
        for (const r of rolesToSave) {
          const sampleUser = users.find((u) => (u.role || '').toUpperCase() === r);
          const basePerms =
            (sampleUser as any)?.permissions || ROLE_DEFAULT_PERMISSIONS[r as Role] || [];
          const nextPerms = buildPermissionsFromMatrix(basePerms, roleMatrixDraft[r] || {});
          const res = await userService.updateRolePermissions(r, nextPerms);
          totalUpdated += res.updatedCount || 0;
        }
        await refetchUsers();
        await refreshUser();
        setDirtyRoles({});
        showActionMsg(
          'success',
          `RBAC policy saved to PostgreSQL (${rolesToSave.length} role(s), ${totalUpdated} user account(s) updated).`
        );
      } else {
        const target = users.find((u) => u.id === selectedOverrideUserId);
        if (!target) return;
        const basePerms =
          (target as any).permissions || ROLE_DEFAULT_PERMISSIONS[target.role] || [];
        const nextPerms = buildPermissionsFromMatrix(basePerms, individualMatrixDraft);
        await userService.update(target.id, { permissions: nextPerms });
        await refetchUsers();
        await refreshUser();
        setIsIndividualDirty(false);
        showActionMsg('success', `Individual permissions saved for ${target.fullName}.`);
      }
    } catch (err: any) {
      showActionMsg('error', err?.message || 'Failed to save RBAC policy.');
    } finally {
      setIsSavingRbac(false);
    }
  };

  const handleResetRbacDefaults = () => {
    if (rbacScope === 'ROLE_WIDE') {
      const nextDraft: Record<string, Record<string, AccessLevel>> = {};
      const nextDirty: Record<string, boolean> = {};
      for (const r of MATRIX_ROLES) {
        const perms = ROLE_DEFAULT_PERMISSIONS[r.role] || [];
        nextDraft[r.role] = {};
        for (const mod of RBAC_MODULES) {
          nextDraft[r.role][mod.id] = deriveModuleLevel(perms, mod);
        }
        if (r.role !== 'SUPER_ADMIN' && (isAdminOrSuperAdmin || r.role !== 'ADMIN')) {
          nextDirty[r.role] = true;
        }
      }
      setRoleMatrixDraft(nextDraft);
      setDirtyRoles(nextDirty);
      showActionMsg('success', 'Default role permissions loaded. Click "Save RBAC Policy" to apply.');
    } else {
      const target = users.find((u) => u.id === selectedOverrideUserId);
      if (!target) return;
      const perms = ROLE_DEFAULT_PERMISSIONS[target.role] || [];
      const nextInd: Record<string, AccessLevel> = {};
      for (const mod of RBAC_MODULES) {
        nextInd[mod.id] = deriveModuleLevel(perms, mod);
      }
      setIndividualMatrixDraft(nextInd);
      setIsIndividualDirty(true);
      showActionMsg('success', `Default permissions loaded for ${target.fullName}. Click "Save RBAC Policy" to apply.`);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-4 pb-6 animate-in fade-in duration-300">
      {/* Action Notification Toast */}
      {actionMessage && (
        <div
          className={cn(
            'p-3.5 rounded-2xl border text-xs font-semibold flex items-center justify-between shadow-md transition-all',
            actionMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
              : 'bg-rose-50 border-rose-300 text-rose-900'
          )}
        >
          <div className="flex items-center gap-2">
            {actionMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{actionMessage.text}</span>
          </div>
          <button
            onClick={() => setActionMessage(null)}
            className="text-slate-400 hover:text-slate-600 text-xs font-bold px-2 py-0.5"
          >
            &times;
          </button>
        </div>
      )}

      {/* 1. Super Admin Chief Command Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#031333] via-[#072a6b] to-[#041a42] text-white p-3.5 sm:p-4 shadow-md relative overflow-hidden border border-blue-900/60">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white shadow-2xs inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Super Admin Command Center</span>
              </span>
            </div>

            <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
              Enterprise Governance, RBAC &amp; Laboratory Oversight
            </h1>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <Button
              size="sm"
              onClick={() => setIsSampleModalOpen(true)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] px-2.5 py-1.5 h-auto shadow-sm inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Register Sample</span>
            </Button>
            <Button
              size="sm"
              onClick={() => setIsAddUserModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] px-2.5 py-1.5 h-auto shadow-sm inline-flex items-center gap-1"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add User</span>
            </Button>
            <Link
              href="/audit-trail"
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/10 hover:bg-white/20 text-white border border-white/20 transition-all inline-flex items-center gap-1"
            >
              <Activity className="w-3.5 h-3.5 text-teal-400" />
              <span>Audit Trail</span>
            </Link>
          </div>
        </div>

        {/* Sub-Tabs Navigation */}
        <div className="mt-3 pt-2.5 border-t border-white/15 flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setAdminTab('overview')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              adminTab === 'overview'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            )}
          >
            <Layers className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            <span>1. Overview</span>
          </button>

          <button
            onClick={() => setAdminTab('users')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              adminTab === 'users'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            )}
          >
            <Users className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
            <span>2. Users ({users.length})</span>
          </button>

          <button
            onClick={() => setAdminTab('rbac')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              adminTab === 'rbac'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            )}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-rose-600 shrink-0" />
            <span>3. RBAC Matrix</span>
          </button>

          <button
            onClick={() => setAdminTab('laboratories')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              adminTab === 'laboratories'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            )}
          >
            <Building2 className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
            <span>4. Laboratories</span>
          </button>

          <button
            onClick={() => setAdminTab('settings')}
            className={cn(
              'px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all flex items-center gap-1.5 cursor-pointer',
              adminTab === 'settings'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-200 hover:bg-white/10 hover:text-white'
            )}
          >
            <Sliders className="w-3.5 h-3.5 text-purple-600 shrink-0" />
            <span>5. Settings</span>
          </button>
        </div>
      </div>

      {/* ================= TAB 1: COMMAND OVERVIEW & MODULE LAUNCHPAD ================= */}
      {adminTab === 'overview' && (
        <div className="space-y-3.5 sm:space-y-4">
          {/* Pending Document Deletion Requests & ATM Edit Requests (Admin Approval Gate) */}
          <PendingDocumentDeletionsCard />
          <PendingAtmEditRequestsCard />

          {/* Key System Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-0.5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Active Personnel</span>
                <Users className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">{users.length}</div>
              <p className="text-[11px] text-slate-400">Governed across active roles</p>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-0.5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Facility QC Samples</span>
                <FlaskConical className="w-4 h-4 text-emerald-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">{metrics?.total || 0}</div>
              <p className="text-[11px] text-slate-400">Total samples registered in system</p>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-0.5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Active STP Dossiers</span>
                <FileText className="w-4 h-4 text-purple-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">{products.length}</div>
              <p className="text-[11px] text-slate-400">Products with verified testing methods</p>
            </div>

            <div className="bg-white p-3.5 rounded-xl border border-slate-200/90 shadow-2xs space-y-0.5">
              <div className="flex items-center justify-between text-slate-500 text-xs font-medium">
                <span>Part 11 Audit Trail</span>
                <ShieldCheck className="w-4 h-4 text-teal-600" />
              </div>
              <div className="text-xl font-extrabold text-slate-900">{auditLogs.length}+</div>
              <p className="text-[11px] text-slate-400">Immutable electronic log entries</p>
            </div>
          </div>

          {/* Full Module Access Launchpad for Super Admin */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-500" />
                  <span>Unrestricted Module Launchpad</span>
                </h3>
                <p className="text-[11px] text-slate-500">
                  Authorized execution authority across all integrated LIMS modules
                </p>
              </div>
              <span className="text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-full">
                8 Integrated Modules Online
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              <Link
                href="/samples"
                className="p-3 rounded-xl border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
                    <FlaskConical className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-blue-800">
                    Sample Management
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Accession, inspect, track and manage QC samples across all stages
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-blue-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/tasks"
                className="p-3 rounded-xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                    <UserCheck className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-indigo-800">
                    Sample Allocation Board
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Assign samples to specific analysts and monitor workload
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-indigo-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/documentation-manager"
                className="p-3 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
                    <FileText className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-teal-800">
                    Documentation Manager
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Manage product folders, upload PDF/Word STPs, and SOP revisions
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-teal-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/testing"
                className="p-3 rounded-xl border border-slate-200 hover:border-emerald-400 hover:bg-emerald-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <Microscope className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-emerald-800">
                    Testing Worksheets
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Live analytical testing worksheets, result recording &amp; submission
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-emerald-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/quality-review"
                className="p-3 rounded-xl border border-slate-200 hover:border-purple-400 hover:bg-purple-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
                    <Award className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-purple-800">
                    Quality Review &amp; CoA
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Verify test results, approve batches &amp; release Certificates of Analysis
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-purple-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/sample-executed"
                className="p-3 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-amber-800">
                    Sample Executed
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Review analyst-submitted workbooks, Checked By &amp; HOD Approved sign-off
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-amber-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/dashboard?tab=lab-operations"
                className="p-3 rounded-xl border border-slate-200 hover:border-cyan-400 hover:bg-cyan-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-cyan-100 text-cyan-700 flex items-center justify-center font-bold">
                    <Building2 className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-cyan-800">
                    Lab Operations (3 Labs)
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Multi-laboratory comparison across General, Penicillin &amp; Cephalosporin
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-cyan-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <Link
                href="/audit-trail"
                className="p-3 rounded-xl border border-slate-200 hover:border-rose-400 hover:bg-rose-50/40 transition-all flex flex-col justify-between group"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                    <Shield className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-rose-800">
                    21 CFR Audit Trail
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Immutable electronic signature records, user actions &amp; event history
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-rose-600">
                  <span>Open Module</span>
                  <ExternalLink className="w-3 h-3" />
                </div>
              </Link>

              <button
                type="button"
                onClick={() => setAdminTab('users')}
                className="p-3 rounded-xl border border-slate-200 hover:border-amber-400 hover:bg-amber-50/40 transition-all flex flex-col justify-between text-left group cursor-pointer"
              >
                <div className="space-y-1">
                  <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
                    <Users className="w-3.5 h-3.5" />
                  </div>
                  <div className="font-bold text-xs text-slate-900 group-hover:text-amber-800">
                    User &amp; Role Management
                  </div>
                  <p className="text-[11px] text-slate-500 leading-tight line-clamp-2">
                    Provision personnel, assign laboratory access, and configure roles
                  </p>
                </div>
                <div className="pt-2 flex items-center justify-between text-[11px] font-semibold text-amber-600">
                  <span>Manage Users</span>
                  <ChevronRight className="w-3 h-3" />
                </div>
              </button>
            </div>
          </div>

          {/* Bottom Grid: Recent Audit Feed & Laboratory Containment Quick Overview */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {/* Laboratory Containment Status */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-cyan-600" />
                  <span>Facility Laboratory Status</span>
                </h3>
                <button
                  onClick={() => setAdminTab('laboratories')}
                  className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
                >
                  View Details &rarr;
                </button>
              </div>

              <div className="space-y-2">
                <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-xs text-slate-900 flex items-center gap-2">
                      <span>General Laboratory (GL)</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-blue-100 text-blue-800 font-bold">
                        Class D cGMP
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Non-beta-lactam testing &bull; {labStats.glUsers} Authorized Personnel
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Active
                  </span>
                </div>

                <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-xs text-slate-900 flex items-center gap-2">
                      <span>Penicillin Laboratory (PEN)</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-amber-100 text-amber-900 font-bold">
                        Negative Pressure
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Dedicated AHU-02 &bull; Strict cross-contamination barrier &bull; {labStats.penUsers} Personnel
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Active
                  </span>
                </div>

                <div className="p-3.5 rounded-xl border border-purple-200 bg-purple-50/40 flex items-center justify-between">
                  <div>
                    <div className="font-bold text-xs text-slate-900 flex items-center gap-2">
                      <span>Cephalosporin Laboratory (CEPH)</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] bg-purple-100 text-purple-900 font-bold">
                        Dedicated Isolation
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Dedicated AHU-03 &bull; HEPA H14 filtration &bull; {labStats.cephUsers} Personnel
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800">
                    Active
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Audit Events */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 space-y-2.5">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>Recent Security &amp; Compliance Audit Logs</span>
                </h3>
                <Link href="/audit-trail" className="text-xs font-semibold text-blue-600 hover:underline">
                  Full Log &rarr;
                </Link>
              </div>

              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {auditLogs.length === 0 ? (
                  <p className="text-xs text-slate-400 py-4 text-center">No recent audit events recorded.</p>
                ) : (
                  auditLogs.map((log: any, idx: number) => (
                    <div
                      key={log.id || idx}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-800">{log.action || 'LOGGED_EVENT'}</span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          {formatDateTime(log.timestamp || log.createdAt, 'HH:mm dd/MM/yyyy')}
                        </span>
                      </div>
                      <p className="text-slate-600 truncate">{log.reasonForChange || log.details || 'Event logged'}</p>
                      <div className="text-[10px] text-slate-400 flex items-center gap-2">
                        <span>By: {log.performedByName || 'System User'}</span>
                        <span>&bull;</span>
                        <span className="font-mono">
                          Role:{' '}
                          {String(log.role || 'User')
                            .replace(/_/g, ' ')
                            .toLowerCase()
                            .replace(/\b\w/g, (c) => c.toUpperCase())}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 2: USER & ROLE MANAGEMENT ================= */}
      {adminTab === 'users' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-blue-600" />
                <span>Personnel Roster &amp; Access Control</span>
              </h2>
              <p className="text-xs text-slate-500">
                Manage accounts, reassign roles, configure laboratory containment, and reset credentials
              </p>
            </div>

            <Button
              size="sm"
              onClick={() => setIsAddUserModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-md inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add New User</span>
            </Button>
          </div>

          {/* Search & Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by name, emp ID, email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 focus:outline-none"
              >
                <option value="">All Roles</option>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="ADMIN">Admin</option>
                <option value="MANAGER">Manager (QC Manager)</option>
                <option value="DEPUTY_MANAGER">Deputy Manager</option>
                <option value="ASSISTANT_MANAGER">Assistant Manager</option>
                <option value="DOCUMENTATION_MANAGER">Documentation Manager</option>
                <option value="DATA_ENTRY_OPERATOR">Data Entry Operator</option>
                <option value="TESTING_ANALYST">Sr. Analyst (Senior Analyst)</option>
                <option value="ANALYST">Analyst</option>
                <option value="HOD">HOD (Head of Department)</option>
                <option value="QC_ANALYST">Testing Analyst (QC Analyst)</option>
                <option value="LAB_TECHNICIAN">Sample Registration Analyst</option>
                <option value="USER">Custom User</option>
              </select>
            </div>

            <div>
              <select
                value={labFilter}
                onChange={(e) => setLabFilter(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 focus:outline-none"
              >
                <option value="">All Laboratories</option>
                <option value="GENERAL">General Lab</option>
                <option value="PENICILLIN">Penicillin Lab</option>
                <option value="CEPHALOSPORIN">Cephalosporin Lab</option>
                <option value="ALL">Facility-wide (ALL)</option>
              </select>
            </div>

            <div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white font-medium text-slate-700 focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Accounts Only</option>
                <option value="INACTIVE">Deactivated Accounts Only</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          <div className="overflow-x-auto border border-slate-100 rounded-2xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 font-bold bg-slate-50/80">
                  <th className="py-3 px-3.5">Personnel</th>
                  <th className="py-3 px-3.5">Username / Email</th>
                  <th className="py-3 px-3.5">Current Role</th>
                  <th className="py-3 px-3.5">Assigned Laboratory</th>
                  <th className="py-3 px-3.5 text-center">Status</th>
                  <th className="py-3 px-3.5 text-right">Administrative Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      No personnel matching current filters.
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((u) => {
                    const roleBadgeColor =
                      u.role === 'SUPER_ADMIN'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : u.role === 'ADMIN'
                          ? 'bg-blue-50 text-blue-700 border-blue-200'
                          : u.role === 'DEPUTY_MANAGER'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : u.role === 'DOCUMENTATION_MANAGER'
                              ? 'bg-teal-50 text-teal-700 border-teal-200'
                              : u.role === 'LAB_TECHNICIAN'
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200';

                    return (
                      <tr key={u.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3 px-3.5">
                          <div className="font-bold text-slate-900">{u.fullName}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{u.employeeId}</div>
                        </td>

                        <td className="py-3 px-3.5">
                          <div className="font-mono text-slate-700">@{u.username || '—'}</div>
                          <div className="text-[10px] text-slate-400">{u.email || '—'}</div>
                        </td>

                        <td className="py-2.5 px-3.5">
                          <span className={cn('text-[10px] font-bold px-2 py-0.5 rounded-full border', roleBadgeColor)}>
                            {String(u.role || 'User')
                              .replace(/_/g, ' ')
                              .toLowerCase()
                              .replace(/\b\w/g, (c) => c.toUpperCase())}
                          </span>
                        </td>

                        <td className="py-3 px-3.5 font-medium text-slate-600">
                          {u.assignedLab ? (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                              {u.assignedLab}
                            </span>
                          ) : (
                            <span className="text-slate-400 italic">Facility ALL</span>
                          )}
                        </td>

                        <td className="py-3 px-3.5 text-center">
                          {u.isActive ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                              <CheckCircle className="w-3 h-3" /> Active
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                              <XCircle className="w-3 h-3" /> Deactivated
                            </span>
                          )}
                        </td>

                        <td className="py-3 px-3.5 text-right">
                          {!isAdminOrSuperAdmin && ['SUPER_ADMIN', 'ADMIN'].includes((u.role || '').toUpperCase()) ? (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200">
                              Protected System Account
                            </span>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => {
                                  setRoleModalUser(u);
                                  setSelectedRole(u.role);
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 transition-colors cursor-pointer"
                                title="Reassign Role"
                              >
                                Role
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setLabModalUser(u);
                                  setSelectedLab(u.assignedLab || 'ALL');
                                }}
                                className="px-2 py-1 rounded-lg text-[10px] font-bold text-purple-700 bg-purple-50 hover:bg-purple-100 border border-purple-200 transition-colors cursor-pointer"
                                title="Assign Laboratory"
                              >
                                Lab
                              </button>

                              {String(user?.role || '').trim().toUpperCase() === 'SUPER_ADMIN' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPasswordModalUser(u);
                                    setNewPassword('');
                                  }}
                                  className="px-2 py-1 rounded-lg text-[10px] font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 transition-colors cursor-pointer"
                                  title="Reset Password"
                                >
                                  Password
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={u.id === user?.id}
                                onClick={() => handleToggleUserStatus(u)}
                                className={cn(
                                  'px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors',
                                  u.id === user?.id
                                    ? 'opacity-40 cursor-not-allowed text-slate-400 bg-slate-50 border-slate-200'
                                    : u.isActive
                                      ? 'text-amber-700 bg-amber-50 hover:bg-amber-100 border-amber-200 cursor-pointer'
                                      : 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-200 cursor-pointer'
                                )}
                                title={u.id === user?.id ? 'Cannot disable your own account' : u.isActive ? 'Deactivate User' : 'Reactivate User'}
                              >
                                {u.isActive ? 'Disable' : 'Enable'}
                              </button>

                              <button
                                type="button"
                                disabled={u.id === user?.id}
                                onClick={() => handleDeleteUser(u)}
                                className={cn(
                                  'px-2 py-1 rounded-lg text-[10px] font-bold border transition-colors',
                                  u.id === user?.id
                                    ? 'opacity-40 cursor-not-allowed text-slate-400 bg-slate-50 border-slate-200'
                                    : 'text-rose-700 bg-rose-50 hover:bg-rose-100 border-rose-200 cursor-pointer'
                                )}
                                title={u.id === user?.id ? 'Cannot delete your own account' : 'Permanently Delete User'}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= TAB 3: RBAC & PERMISSIONS MATRIX ================= */}
      {adminTab === 'rbac' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-rose-600" />
                <span>Role-Based Access Control (RBAC) Governance Matrix</span>
              </h2>
              <p className="text-xs text-slate-500">
                Click any role or user cell to Grant, downgrade to Supervised, or Restrict module access in real time
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setRbacScope('ROLE_WIDE')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg transition-all cursor-pointer',
                    rbacScope === 'ROLE_WIDE'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  Role-Wide Defaults
                </button>
                <button
                  type="button"
                  onClick={() => setRbacScope('INDIVIDUAL')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg transition-all cursor-pointer',
                    rbacScope === 'INDIVIDUAL'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-500 hover:text-slate-700'
                  )}
                >
                  Individual User Override
                </button>
              </div>

              <button
                type="button"
                onClick={handleResetRbacDefaults}
                className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset to Default</span>
              </button>

              <button
                type="button"
                disabled={
                  isSavingRbac ||
                  (rbacScope === 'ROLE_WIDE'
                    ? Object.values(dirtyRoles).every((v) => !v)
                    : !isIndividualDirty)
                }
                onClick={handleSaveRbacPolicy}
                className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isSavingRbac ? 'Saving...' : 'Save RBAC Policy'}</span>
              </button>
            </div>
          </div>

          {rbacScope === 'INDIVIDUAL' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="text-xs font-bold text-slate-700">
                Select User for Granular Permission Override:
              </div>
              <select
                value={selectedOverrideUserId}
                onChange={(e) => setSelectedOverrideUserId(e.target.value)}
                className="sm:min-w-[340px] px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800"
              >
                {overrideEligibleUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    @{u.username || u.employeeId} — {u.fullName} ({u.role} • {u.assignedLab || 'ALL'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {rbacScope === 'ROLE_WIDE' ? (
            <div className="overflow-x-auto border border-slate-100 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 font-bold bg-slate-50/90">
                    <th className="py-3 px-4 min-w-[210px]">System Operation / Module</th>
                    {MATRIX_ROLES.map((r) => {
                      const isLockedCol = r.role === 'SUPER_ADMIN';
                      return (
                        <th key={r.role} className="py-3 px-2.5 text-center min-w-[115px]">
                          <div className="inline-flex items-center gap-1">
                            <span className={cn('px-2 py-0.5 rounded-full text-[10px] font-bold border', r.color)}>
                              {r.label}
                            </span>
                            {isLockedCol && <Lock className="w-3 h-3 text-slate-400" />}
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {RBAC_MODULES.map((mod) => (
                    <tr key={mod.id} className="hover:bg-slate-50/60 transition-colors">
                      <td className="py-2.5 px-4 font-semibold text-slate-800">{mod.label}</td>
                      {MATRIX_ROLES.map((r) => {
                        const perm = roleMatrixDraft[r.role]?.[mod.id] || 'NONE';
                        const isLockedCell =
                          r.role === 'SUPER_ADMIN' ||
                          (!isAdminOrSuperAdmin && (r.role === 'ADMIN' || (r.role === 'HOD' && mod.id === 'user_mgmt')));
                        return (
                          <td key={r.role} className="py-2.5 px-2 text-center">
                            {isLockedCell ? (
                              <span
                                title="Protected System Role"
                                className={cn(
                                  'inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold border opacity-85',
                                  perm === 'FULL'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                    : perm === 'VIEW'
                                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                                )}
                              >
                                <Lock className="w-2.5 h-2.5" />
                                <span>{perm === 'FULL' ? 'Protected' : perm === 'VIEW' ? 'Supervised' : 'Restricted'}</span>
                              </span>
                            ) : (
                              <select
                                value={perm}
                                onChange={(e) => {
                                  const nextLevel = e.target.value as AccessLevel;
                                  setRoleMatrixDraft((prev) => ({
                                    ...prev,
                                    [r.role]: {
                                      ...(prev[r.role] || {}),
                                      [mod.id]: nextLevel,
                                    },
                                  }));
                                  setDirtyRoles((prev) => ({ ...prev, [r.role]: true }));
                                }}
                                className={cn(
                                  'px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer outline-none transition-colors',
                                  perm === 'FULL'
                                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                    : perm === 'VIEW'
                                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                                      : 'bg-slate-100 text-slate-500 border-slate-200'
                                )}
                              >
                                <option value="FULL">✓ Granted</option>
                                <option value="VIEW">👁 Supervised</option>
                                <option value="NONE">✕ Restricted</option>
                              </select>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto border border-slate-100 rounded-2xl">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600 font-bold bg-slate-50/90">
                    <th className="py-3 px-4">System Operation / Module</th>
                    <th className="py-3 px-4 text-right">User Access Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {RBAC_MODULES.map((mod) => {
                    const perm = individualMatrixDraft[mod.id] || 'NONE';
                    return (
                      <tr key={mod.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-2.5 px-4 font-semibold text-slate-800">{mod.label}</td>
                        <td className="py-2.5 px-4 text-right">
                          <select
                            value={perm}
                            onChange={(e) => {
                              const nextLevel = e.target.value as AccessLevel;
                              setIndividualMatrixDraft((prev) => ({ ...prev, [mod.id]: nextLevel }));
                              setIsIndividualDirty(true);
                            }}
                            className={cn(
                              'px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer outline-none transition-colors',
                              perm === 'FULL'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : perm === 'VIEW'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-slate-100 text-slate-500 border-slate-200'
                            )}
                          >
                            <option value="FULL">✓ Granted</option>
                            <option value="VIEW">👁 Supervised</option>
                            <option value="NONE">✕ Restricted</option>
                          </select>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ================= TAB 4: LABORATORIES & CONTAINMENT ================= */}
      {adminTab === 'laboratories' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* General Lab */}
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">General QC Laboratory</h3>
                    <p className="text-[10px] text-slate-500 font-mono">Code: GL-01 &bull; Class D cGMP</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                  Active
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Facility Type</span>
                  <span className="font-bold text-slate-800">Non-Beta-Lactam Testing</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Sections</span>
                  <span className="font-semibold text-slate-800">Semi-Base &amp; Formulation</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">HVAC Control</span>
                  <span className="font-semibold text-slate-800">Standard Positive Pressure (+15 Pa)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Assigned Analysts</span>
                  <span className="font-bold text-blue-700">{labStats.glUsers} Analysts</span>
                </div>
              </div>

              <Link
                href="/dashboard?tab=lab-operations"
                className="w-full py-2.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Inspect General Lab Operations</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Penicillin Lab */}
            <div className="bg-white rounded-2xl border border-amber-200 shadow-2xs p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-amber-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
                    <FlaskConical className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Penicillin Testing Suite</h3>
                    <p className="text-[10px] text-amber-600 font-mono">Code: PEN-02 &bull; Bio-Containment</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900">
                  Isolated
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Facility Type</span>
                  <span className="font-bold text-slate-800">Beta-Lactam Penicillin Suite</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Containment Mode</span>
                  <span className="font-bold text-amber-800">Negative Pressure (-15 Pa)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Air Handling Unit</span>
                  <span className="font-semibold text-slate-800">Dedicated AHU-02 &bull; Exhaust 100%</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Assigned Analysts</span>
                  <span className="font-bold text-amber-700">{labStats.penUsers} Dedicated Staff</span>
                </div>
              </div>

              <Link
                href="/dashboard?tab=lab-operations"
                className="w-full py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Inspect Penicillin Lab Operations</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>

            {/* Cephalosporin Lab */}
            <div className="bg-white rounded-2xl border border-purple-200 shadow-2xs p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-purple-100">
                <div className="flex items-center gap-2.5">
                  <div className="p-2.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200">
                    <Microscope className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm">Cephalosporin Suite</h3>
                    <p className="text-[10px] text-purple-600 font-mono">Code: CEPH-03 &bull; Bio-Containment</p>
                  </div>
                </div>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-900">
                  Isolated
                </span>
              </div>

              <div className="space-y-2 text-xs text-slate-600">
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Facility Type</span>
                  <span className="font-bold text-slate-800">Beta-Lactam Cephalosporin Suite</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Filtration</span>
                  <span className="font-bold text-purple-800">HEPA H14 (99.995% efficiency)</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Air Handling Unit</span>
                  <span className="font-semibold text-slate-800">Dedicated AHU-03 &bull; Separate Ducting</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-50">
                  <span className="text-slate-400">Assigned Analysts</span>
                  <span className="font-bold text-purple-700">{labStats.cephUsers} Dedicated Staff</span>
                </div>
              </div>

              <Link
                href="/dashboard?tab=lab-operations"
                className="w-full py-2.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 font-bold text-xs flex items-center justify-center gap-1.5 transition-colors"
              >
                <span>Inspect Cephalosporin Lab Operations</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* ================= TAB 5: SYSTEM SETTINGS & COMPLIANCE ================= */}
      {adminTab === 'settings' && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-5 sm:p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="w-5 h-5 text-purple-600" />
                <span>21 CFR Part 11 Regulatory &amp; Security Settings</span>
              </h2>
              <p className="text-xs text-slate-500">
                Configure facility compliance policies, electronic signature requirements, and session controls
              </p>
            </div>

            <Button
              size="sm"
              onClick={handleSaveSettings}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md inline-flex items-center gap-1.5 self-start sm:self-auto"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{settingsSaved ? 'Saved!' : 'Save System Policies'}</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
            {/* Policy Block 1: Regulatory Electronic Records */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
              <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Electronic Signatures &amp; Audit Trail</span>
              </h4>

              <div className="space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">Enforce Electronic Signatures</span>
                    <span className="text-[11px] text-slate-500">
                      Require password verification upon worksheet submission and CoA release
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemSettings.electronicSignatureEnforced}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, electronicSignatureEnforced: e.target.checked })
                    }
                    className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">Mandatory Reason for Change</span>
                    <span className="text-[11px] text-slate-500">
                      Prompt operator for audit reason before modifying any test result or sample
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemSettings.auditTrailReasonRequired}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, auditTrailReasonRequired: e.target.checked })
                    }
                    className="w-4 h-4 text-blue-600 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Policy Block 2: Quality Release & Dual-Approval */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
              <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                <Award className="w-4 h-4 text-purple-600" />
                <span>Quality Release &amp; OOS Quarantine</span>
              </h4>

              <div className="space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">Dual-Authorization for CoA Release</span>
                    <span className="text-[11px] text-slate-500">
                      Require both Deputy Manager and Administrator sign-off before Certificate release
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemSettings.dualAuthCoaRelease}
                    onChange={(e) => setSystemSettings({ ...systemSettings, dualAuthCoaRelease: e.target.checked })}
                    className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">Automatic OOS Quarantine Flag</span>
                    <span className="text-[11px] text-slate-500">
                      Instantly quarantine sample and alert Deputy Manager if test falls out of limits
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemSettings.automaticOosQuarantine}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, automaticOosQuarantine: e.target.checked })
                    }
                    className="w-4 h-4 text-purple-600 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>

            {/* Policy Block 3: Security & Session Inactivity */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
              <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                <span>Session Lockout &amp; Password Policy</span>
              </h4>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Inactivity Auto-Logout</span>
                    <span className="text-[11px] text-slate-500">Session terminates after idle period</span>
                  </div>
                  <select
                    value={systemSettings.sessionTimeoutMinutes}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, sessionTimeoutMinutes: Number(e.target.value) })
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
                  >
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-800 block">Password Rotation Policy</span>
                    <span className="text-[11px] text-slate-500">Force operator password change</span>
                  </div>
                  <select
                    value={systemSettings.passwordExpiryDays}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, passwordExpiryDays: Number(e.target.value) })
                    }
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white font-semibold text-slate-800"
                  >
                    <option value={90}>Every 90 Days</option>
                    <option value={180}>Every 180 Days</option>
                    <option value={0}>Never Expire</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Policy Block 4: Containment Lockdown */}
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
              <h4 className="font-bold text-slate-900 text-xs flex items-center gap-2">
                <Lock className="w-4 h-4 text-rose-600" />
                <span>Containment Lockout &amp; Cross-Contamination</span>
              </h4>

              <div className="space-y-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <div>
                    <span className="font-bold text-slate-800 block">Strict Laboratory Containment Enforcement</span>
                    <span className="text-[11px] text-slate-500">
                      Block Penicillin staff from entering General / Cephalosporin worksheets without decontamination
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={systemSettings.labContainmentLockout}
                    onChange={(e) =>
                      setSystemSettings({ ...systemSettings, labContainmentLockout: e.target.checked })
                    }
                    className="w-4 h-4 text-rose-600 rounded cursor-pointer"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= MODALS ================= */}

      {/* 1. Register Sample Modal */}
      {isSampleModalOpen && (
        <NewSampleModal
          isOpen={isSampleModalOpen}
          onClose={() => setIsSampleModalOpen(false)}
          onSampleCreated={() => {
            setIsSampleModalOpen(false);
            queryClient.invalidateQueries({ queryKey: ['samples'] });
            queryClient.invalidateQueries({ queryKey: ['superadmin-metrics'] });
            showActionMsg('success', 'Sample registered successfully.');
          }}
        />
      )}

      {/* 2. Add User Modal */}
      {isAddUserModalOpen && (
        <Modal
          isOpen={isAddUserModalOpen}
          onClose={() => setIsAddUserModalOpen(false)}
          title="Add New System Personnel"
          subtitle="Provision analytical credentials, department, and initial authorization role"
          maxWidth="lg"
        >
          <form onSubmit={handleCreateUser} className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUser.fullName}
                  onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="e.g. Dr. Asif Mehmood"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Employee ID <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUser.employeeId}
                  onChange={(e) => setNewUser({ ...newUser, employeeId: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  placeholder="EMP-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Username <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newUser.username}
                  onChange={(e) => setNewUser({ ...newUser, username: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono"
                  placeholder="asif.qc"
                />
              </div>
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Email Address <span className="text-rose-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  value={newUser.email}
                  onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="asif@citypharma.com"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Assigned cGMP Role <span className="text-rose-500">*</span>
                </label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as Role })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                >
                  {isAdminOrSuperAdmin && (
                    <>
                      <option value="SUPER_ADMIN">Super Admin</option>
                      <option value="ADMIN">Admin</option>
                    </>
                  )}
                  <option value="MANAGER">Manager (QC Manager)</option>
                  <option value="DEPUTY_MANAGER">Deputy Manager</option>
                  <option value="ASSISTANT_MANAGER">Assistant Manager</option>
                  <option value="DOCUMENTATION_MANAGER">Documentation Manager</option>
                  <option value="DATA_ENTRY_OPERATOR">Data Entry Operator</option>
                  <option value="TESTING_ANALYST">Sr. Analyst (Senior Analyst)</option>
                  <option value="ANALYST">Analyst</option>
                  <option value="HOD">HOD (Head of Department)</option>
                  <option value="QC_ANALYST">Testing Analyst (QC Analyst)</option>
                  <option value="LAB_TECHNICIAN">Sample Registration Analyst</option>
                  <option value="USER">Custom User (No Default Access)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Assigned Laboratory</label>
                <select
                  value={newUser.assignedLab || 'GENERAL'}
                  onChange={(e) => setNewUser({ ...newUser, assignedLab: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
                >
                  <option value="GENERAL">General Lab (GL)</option>
                  <option value="PENICILLIN">Penicillin Lab (PEN)</option>
                  <option value="CEPHALOSPORIN">Cephalosporin Lab (CEPH)</option>
                  <option value="">Facility-Wide / All</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Department</label>
                <input
                  type="text"
                  value={newUser.department}
                  onChange={(e) => setNewUser({ ...newUser, department: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="Quality Control"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Initial Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200"
                  placeholder="Min 6 characters"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setIsAddUserModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary">
                Create User
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {/* 3. Change Role Modal */}
      {roleModalUser && (
        <Modal
          isOpen={!!roleModalUser}
          onClose={() => setRoleModalUser(null)}
          title={`Update Role for ${roleModalUser.fullName}`}
          subtitle={`Current Role: ${roleModalUser.role} • Employee ID: ${roleModalUser.employeeId}`}
          maxWidth="sm"
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-600">
              Changing this role will immediately update the operator's authorized modules, sidebar navigation, and testing actions.
            </p>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Select New Role</label>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as Role)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
              >
                {isAdminOrSuperAdmin && (
                  <>
                    <option value="SUPER_ADMIN">Super Admin (Full Governance)</option>
                    <option value="ADMIN">Admin (System Administrator)</option>
                  </>
                )}
                <option value="MANAGER">Manager (QC Manager)</option>
                <option value="DEPUTY_MANAGER">Deputy Manager (Supervision &amp; Allocation)</option>
                <option value="ASSISTANT_MANAGER">Assistant Manager</option>
                <option value="DOCUMENTATION_MANAGER">Documentation Manager (STP Dossier)</option>
                <option value="DATA_ENTRY_OPERATOR">Data Entry Operator</option>
                <option value="TESTING_ANALYST">Sr. Analyst (Senior Analyst)</option>
                <option value="ANALYST">Analyst</option>
                <option value="HOD">HOD (Head of Department)</option>
                <option value="QC_ANALYST">Testing Analyst (Worksheet Execution)</option>
                <option value="LAB_TECHNICIAN">Sample Registration Analyst (Specimen Intake)</option>
                <option value="USER">Custom User (No Default Access)</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setRoleModalUser(null)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" onClick={handleSaveRole}>
                Save Role
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 4. Assign Laboratory Modal */}
      {labModalUser && (
        <Modal
          isOpen={!!labModalUser}
          onClose={() => setLabModalUser(null)}
          title={`Assign Laboratory for ${labModalUser.fullName}`}
          subtitle="Enforce cGMP cross-contamination and containment boundaries"
          maxWidth="sm"
        >
          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Select Laboratory</label>
              <select
                value={selectedLab}
                onChange={(e) => setSelectedLab(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold text-slate-800"
              >
                <option value="GENERAL">General Laboratory — Non-Beta-Lactam</option>
                <option value="PENICILLIN">Penicillin Laboratory — Bio-Containment Suite</option>
                <option value="CEPHALOSPORIN">Cephalosporin Laboratory — Bio-Containment Suite</option>
                <option value="ALL">All Laboratories / Facility-wide Access</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setLabModalUser(null)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" onClick={handleSaveLab}>
                Save Laboratory
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* 5. Reset Password Modal */}
      {passwordModalUser && (
        <Modal
          isOpen={!!passwordModalUser}
          onClose={() => setPasswordModalUser(null)}
          title={`Reset Password for ${passwordModalUser.fullName}`}
          subtitle={`Username: @${passwordModalUser.username || passwordModalUser.employeeId}`}
          maxWidth="sm"
        >
          <div className="space-y-4 text-xs">
            <div>
              <label className="font-bold text-slate-700 block mb-1">
                New Password <span className="text-rose-500">*</span>
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Min 6 characters"
                className="w-full px-3 py-2 rounded-xl border border-slate-200"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setPasswordModalUser(null)}>
                Cancel
              </Button>
              <Button type="button" variant="primary" onClick={handleSavePassword}>
                Update Password
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
