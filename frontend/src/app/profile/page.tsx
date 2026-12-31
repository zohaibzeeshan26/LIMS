'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import { getEffectiveUserPermissions, getAllowedLabs } from '@/lib/rbac';
import { getRoleDashboardPath } from '@/lib/roleRouting';
import {
  User as UserIcon,
  Mail,
  BadgeCheck,
  Building2,
  FlaskConical,
  ShieldCheck,
  KeyRound,
  LayoutDashboard,
} from 'lucide-react';

function formatDisplayRole(role?: string, assignedLab?: string | null, username?: string) {
  const r = (role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (r === 'SUPER_ADMIN') return 'Super Admin';
  if (r === 'ADMIN') return 'Admin';
  if (r === 'HOD') return 'HOD';
  if (r === 'MANAGER' || r === 'QC_MANAGER') return 'QC Manager';
  if (r === 'DEPUTY_MANAGER') {
    const isCeph =
      (assignedLab || '').toUpperCase().includes('CEPH') ||
      (username || '').toLowerCase().includes('ceph');
    return isCeph ? 'Manager' : 'Deputy Manager';
  }
  if (r === 'ASSISTANT_MANAGER' || r === 'SHIFT_INCHARGE') return 'Assistant Manager';
  if (r === 'DOCUMENTATION_MANAGER') return 'Documentation Manager';
  if (r === 'DATA_ENTRY_OPERATOR') return 'Data Entry Operator';
  if (r === 'TESTING_ANALYST' || r === 'SENIOR_ANALYST') return 'Sr. Analyst';
  if (r === 'QC_ANALYST') return 'QC Analyst';
  if (r === 'LAB_TECHNICIAN') return 'Lab Technician';
  return (role || 'Staff')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function ProfilePage() {
  const { user } = useAuth();

  if (!user) return null;

  const cleanName = (user.fullName || 'Lab Staff').replace(/\s*\([^)]*\)/g, '').trim();
  const displayRole = formatDisplayRole(user.role, user.assignedLab, user.username);
  const allowedLabs = getAllowedLabs(user);
  const permissions = getEffectiveUserPermissions(user);
  const dashboardHref = getRoleDashboardPath(user as any);

  return (
    <div className="w-full max-w-4xl mx-auto space-y-4 font-sans pb-8 animate-in fade-in duration-300">
      {/* Top Profile Identity Card */}
      <div className="rounded-2xl bg-gradient-to-r from-[#091E42] via-[#0B3D91] to-[#0E746B] text-white p-5 sm:p-6 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="h-14 w-14 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center text-xl font-black text-white shrink-0 shadow-sm">
            {cleanName.charAt(0).toUpperCase() || <UserIcon className="h-6 w-6" />}
          </div>
          <div className="min-w-0 space-y-1">
            <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white truncate">
              {cleanName}
            </h1>
            <div className="flex items-center gap-2 flex-wrap text-xs text-sky-100">
              <span className="px-2.5 py-0.5 rounded-full bg-white/15 border border-white/20 font-semibold text-white">
                {displayRole}
              </span>
              <span className="font-mono text-sky-200">@{user.username || 'user'}</span>
              <span className="text-sky-200/70">&bull;</span>
              <span className="font-mono text-emerald-300 font-semibold">{user.employeeId || 'N/A'}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Link
            href={dashboardHref}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white text-[#0B3D91] hover:bg-blue-50 text-xs font-bold shadow-xs transition-colors"
          >
            <LayoutDashboard className="h-3.5 w-3.5" />
            <span>Dashboard</span>
          </Link>
          {String(user?.role || '').trim().toUpperCase() === 'SUPER_ADMIN' && (
            <Link
              href="/change-password"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-semibold transition-colors"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>Change Password</span>
            </Link>
          )}
        </div>
      </div>

      {/* Account Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
            <BadgeCheck className="h-4 w-4 text-blue-600" />
            <span>Account Information</span>
          </h2>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <UserIcon className="h-3.5 w-3.5 text-slate-400" />
                Full Name
              </span>
              <span className="font-semibold text-slate-900 text-right">{cleanName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                Email Address
              </span>
              <span className="font-medium text-slate-800 text-right truncate">{user.email || '—'}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-500 flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-slate-400" />
                Department
              </span>
              <span className="font-semibold text-slate-800 text-right">{user.department || 'Quality Control'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
          <h2 className="text-sm font-bold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-emerald-600" />
            <span>Laboratory Scope &amp; Access</span>
          </h2>
          <div className="space-y-3 text-xs">
            <div>
              <span className="text-slate-500 block mb-1.5">Authorized Laboratories</span>
              <div className="flex flex-wrap gap-1.5">
                {allowedLabs.length > 0 ? (
                  allowedLabs.map((lab) => (
                    <span
                      key={lab}
                      className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 font-semibold text-[11px]"
                    >
                      {lab === 'GENERAL'
                        ? 'General Lab'
                        : lab === 'PENICILLIN'
                        ? 'Penicillin Lab'
                        : lab === 'CEPHALOSPORIN'
                        ? 'Cephalosporin Lab'
                        : lab}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400">All Assigned Facilities</span>
                )}
              </div>
            </div>
            <div>
              <span className="text-slate-500 block mb-1">Active Permissions ({permissions.length})</span>
              <div className="flex flex-wrap gap-1 max-h-24 overflow-y-auto">
                {permissions.slice(0, 12).map((perm) => (
                  <span
                    key={perm}
                    className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 font-mono text-[10px]"
                  >
                    {perm}
                  </span>
                ))}
                {permissions.length > 12 && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold text-[10px]">
                    +{permissions.length - 12} more
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Security Notice */}
      <div className="bg-white rounded-2xl border border-slate-200/90 p-4 shadow-2xs flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 text-slate-600">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>21 CFR Part 11 authenticated session active. All analytical actions are audit logged.</span>
        </div>
      </div>
    </div>
  );
}

