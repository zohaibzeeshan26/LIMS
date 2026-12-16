

'use client';

import React, { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { getUserLabAccess } from '@/types/lims';
import { samplingService } from '@/services/sampling.service';
import { productService } from '@/services/product.service';
import { cn, formatCompactCount } from '@/lib/utils';
import { getAllowedLabs, hasAnyPermission, hasPermission } from '@/lib/rbac';
import { canAccessDocumentationManagement } from '@/lib/roleRouting';
import {
  Home,
  LayoutDashboard,
  FlaskConical,
  FileText,
  Package,
  X,
  ShieldAlert,
  Microscope,
  Users,
  UserCheck,
  AlertCircle,
  ArrowRight,
  LogOut,
  FileSpreadsheet,
  FileCheck2,
  Activity,
  Clock,
  ChevronLeft,
  BookOpen,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose?: () => void;
}

export const LABORATORIES = [
  {
    id: 'general',
    name: 'General Lab',
    shortLabel: 'General Lab',
    code: 'GENERAL',
    href: '/samples?lab=general',
    icon: FlaskConical,
  },
  {
    id: 'cephalosporin',
    name: 'Cephalosporin Lab',
    shortLabel: 'Cephalosporin Lab',
    code: 'CEPHALOSPORIN',
    href: '/samples?lab=cephalosporin',
    icon: ShieldAlert,
  },
  {
    id: 'penicillin',
    name: 'Penicillin Lab',
    shortLabel: 'Penicillin Lab',
    code: 'PENICILLIN',
    href: '/samples?lab=penicillin',
    icon: Microscope,
  },
];

function SidebarInner({ isOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, logout } = useAuth();
  const isAdmin = user?.role === 'ADMIN' || (user?.role as string) === 'SUPER_ADMIN' || user?.role === 'MANAGER';
  const role = user?.role || 'QC_ANALYST';

  const isOnSamples = pathname.startsWith('/samples');
  const isOnTasks = pathname.startsWith('/tasks');

  const userAccess = getUserLabAccess(user);
  const activeLabParam =
    searchParams.get('lab')?.toLowerCase() ||
    (userAccess === 'ALL' ? 'general' : userAccess.toLowerCase());

  const allowedLabCodes = getAllowedLabs(user);
  const filteredLabs = LABORATORIES.filter((lab) => allowedLabCodes.includes(lab.code));
  const visibleLaboratories =
    (user?.role || '').toUpperCase() === 'LAB_TECHNICIAN' || filteredLabs.length === 0
      ? LABORATORIES
      : filteredLabs;

  const labBadgeLabel = `${visibleLaboratories.length} Lab${visibleLaboratories.length === 1 ? '' : 's'}`;

  // Dedicated query to fetch live laboratory metrics (sample counts per lab) from DB
  const { data: metricsData } = useQuery({
    queryKey: ['sidebar-live-lab-metrics'],
    queryFn: () => samplingService.getMetrics(),
    refetchInterval: 3000,
  });

  // Dedicated query to fetch ALL active expedited (Immediate / STAT & Urgent) samples
  const { data: expeditedSamplesData } = useQuery({
    queryKey: ['active-expedited-urgent-samples'],
    queryFn: () =>
      samplingService.getAll({
        priority: 'STAT,URGENT',
        limit: 100,
        sortBy: 'samplingDate',
        sortOrder: 'desc',
      }),
    refetchInterval: 5000,
  });

  const urgentAdminNotices = React.useMemo(() => {
    const list = Array.isArray(expeditedSamplesData)
      ? expeditedSamplesData
      : (expeditedSamplesData as any)?.data || [];

    const urgentList = list.filter(
      (s: any) =>
        (s.priority === 'STAT' || s.priority === 'URGENT') &&
        s.status !== 'APPROVED' &&
        s.status !== 'REJECTED' &&
        s.status !== 'ARCHIVED'
    );

    // Sort: STAT (Immediate 24h) first, then URGENT (2d), then latest date
    urgentList.sort((a: any, b: any) => {
      if (a.priority === 'STAT' && b.priority !== 'STAT') return -1;
      if (b.priority === 'STAT' && a.priority !== 'STAT') return 1;
      const aTime = new Date(a.samplingDate || a.createdAt || 0).getTime();
      const bTime = new Date(b.samplingDate || b.createdAt || 0).getTime();
      return bTime - aTime;
    });

    const mapped = urgentList.map((s: any) => {
      let labId = 'general';
      let labName = 'General Lab';
      const labType = (s.laboratoryType || s.laboratory?.code || '').toUpperCase();
      const labText = (s.laboratory?.name || s.samplingLocation || '').toUpperCase();
      if (labType === 'SAF' || labType === 'SEF' || labType === 'CP' || labText.includes('CEPH')) {
        labId = 'cephalosporin';
        labName = 'Cephalosporin Lab';
      } else if (labType === 'PENICILLIN' || labType === 'PEN') {
        labId = 'penicillin';
        labName = 'Penicillin Lab';
      }

      return {
        uuid: s.id,
        id: s.sampleCode || s.sampleId || s.accessionNo || s.id,
        product: s.nomenclature || s.materialName || 'Pharmaceutical Sample',
        priority: s.priority || 'URGENT',
        labId,
        labName,
      };
    });

    // If restricted staff, only show samples matching their lab
    if (userAccess === 'GENERAL') {
      return mapped.filter((s: any) => s.labId === 'general');
    }
    if (userAccess === 'CEPHALOSPORIN') {
      return mapped.filter((s: any) => s.labId === 'cephalosporin');
    }
    if (userAccess === 'PENICILLIN') {
      return mapped.filter((s: any) => s.labId === 'penicillin');
    }
    return mapped;
  }, [expeditedSamplesData, userAccess]);

  // Sidebar navigation items tailored to RBAC
  const userRole = (user?.role || 'QC_ANALYST').toUpperCase();
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  const canSeeDocTabs = canAccessDocumentationManagement(user?.role);

  const { data: docDeletionUpdates = [] } = useQuery({
    queryKey: ['doc-deletion-requests'],
    queryFn: () => productService.getDeletionUpdates(),
    enabled: canSeeDocTabs,
    refetchInterval: 10000,
  });

  const pendingDocDeletionCount = React.useMemo(
    () =>
      (Array.isArray(docDeletionUpdates) ? docDeletionUpdates : []).filter(
        (d: any) => d.deleteRequested === true || d.deleteStatus === 'PENDING'
      ).length,
    [docDeletionUpdates]
  );

  const dashboardLabel =
    userRole === 'SUPER_ADMIN'
      ? 'Super Admin Hub'
      : userRole === 'ADMIN' || userRole === 'HOD'
      ? 'HOD Dashboard'
      : 'Dashboard';

  const menuItems: Array<{
    name: string;
    href: string;
    icon: any;
    requiredAny?: string[];
    badge?: string;
    isPriority?: boolean;
  }> = [
      {
        name: 'Portal',
        href: '/portal',
        icon: Home,
      },
      {
        name: dashboardLabel,
        href: '/dashboard',
        icon: LayoutDashboard,
        requiredAny: ['dashboard.view'],
      },
      {
        name: 'Lab Operations',
        href: '/dashboard?tab=lab-operations',
        icon: Activity,
        requiredAny: ['lab_operations.view'],
        badge: labBadgeLabel,
      },
      {
        name: 'Daily Working Activity',
        href: '/daily-working-activity',
        icon: Clock,
        requiredAny: ['activity.view'],
        badge: 'Live',
      },
      {
        name: 'Priority Notice',
        href: '/priority-notice',
        icon: AlertCircle,
        requiredAny: ['priority_notice.view'],
        badge: urgentAdminNotices.length > 0 ? `${urgentAdminNotices.length}` : undefined,
        isPriority: true,
      },
      {
        name: 'User & Access Control',
        href: '/users',
        icon: Users,
        requiredAny: ['users.view', 'users.create', 'users.edit'],
        badge: 'Admin',
      },
      {
        name: 'Sample Registration',
        href: userAccess !== 'ALL' ? `/samples?lab=${userAccess.toLowerCase()}` : '/samples',
        icon: FileText,
        requiredAny: ['samples.view', 'samples.create', 'samples.edit'],
      },
      {
        name: 'Sample Assignment',
        href: '/tasks',
        icon: UserCheck,
        requiredAny: ['tasks.view', 'tasks.assign', 'tasks.edit'],
      },
      {
        name: 'Analyst Execution',
        href: '/testing',
        icon: Microscope,
        requiredAny: ['testing.view', 'testing.execute', 'testing.edit', 'testing.verify'],
      },
      {
        name: 'Sample Executed',
        href: '/sample-executed',
        icon: FileCheck2,
        requiredAny: ['tasks.assign', 'testing.verify', 'batches.approve', 'batches.view'],
      },
      {
        name: 'Reference Documents',
        href: '/testing/documentation',
        icon: BookOpen,
        requiredAny: ['testing.view'],
      },
      {
        name: 'Quality Review & CoA',
        href: '/quality-review',
        icon: FileCheck2,
        requiredAny: ['batches.view', 'batches.create', 'batches.approve'],
      },
    ];

  // Strictly filter menu items to only permitted modules for the active user
  const isSampleIntake =
    userRole === 'LAB_TECHNICIAN' ||
    userRole === 'SAMPLE_REGISTRATION' ||
    userRole === 'SAMPLE_REGISTRATION_ANALYST' ||
    (user?.username || '').toLowerCase() === 'reg.analyst';

  const visibleItems = React.useMemo(() => {
    const hasExplicit = Boolean((user as any)?.hasExplicitPermissions);
    return menuItems.filter((item) => {
      if (isSuperAdmin) return true;
      if (item.requiredAny && item.requiredAny.length > 0 && !hasAnyPermission(user, item.requiredAny)) {
        return false;
      }
      if (hasExplicit) {
        return true;
      }
      if (userRole === 'QC_ANALYST') return item.href === '/testing' || item.href === '/testing/documentation';
      if (
        (userRole === 'ASSISTANT_MANAGER' ||
          userRole === 'SHIFT_INCHARGE' ||
          userRole === 'DEPUTY_MANAGER') &&
        (item.href === '/dashboard' ||
          item.href === '/dashboard?tab=lab-operations' ||
          item.href === '/daily-working-activity' ||
          item.href === '/priority-notice')
      ) {
        return false;
      }
      if ((item.href === '/' || item.href === '/portal') && (userRole === 'DOCUMENTATION_MANAGER' || isSampleIntake)) return false;
      return true;
    });
  }, [menuItems, user, isSuperAdmin, userRole, isSampleIntake]);

  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1A30]/80 backdrop-blur-xs lg:hidden transition-opacity"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 h-dvh max-h-dvh z-50 lg:z-30 w-64 bg-[#0B1A30] text-slate-100 flex flex-col transition-transform duration-300 ease-in-out overflow-hidden shadow-2xl border-r border-[#152744]',
          isOpen ? 'translate-x-0' : '-translate-x-full'
        )}
      >
        {/* Brand Header — Dark Navy with Citi Pharma Logo + LIMS */}
        <div className="h-20 flex items-center justify-between px-4 border-b border-white/10 shrink-0 bg-[#0B1A30]">
          <Link href={isAdmin ? '/' : '/samples'} className="flex items-center gap-3 group">
            <div className="relative h-11 w-11 shrink-0 rounded-xl bg-white p-1 flex items-center justify-center border border-white/20 shadow-sm group-hover:scale-105 transition-transform overflow-hidden">
              <img
                src="/city-pharma-logo.png"
                alt="Citi Pharma Logo"
                className="h-full w-full object-contain"
              />
            </div>

            <div className="flex flex-col leading-tight min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-base tracking-tight text-white group-hover:text-blue-200 transition-colors">
                  Citi Pharma
                </span>
                <span className="text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#0066FF] text-white shadow-2xs">
                  LIMS
                </span>
              </div>
              <span className="text-[11px] text-sky-200/80 font-medium tracking-wide mt-0.5">
                Care to Cure
              </span>
            </div>
          </Link>

          {/* Slider close / collapse button */}
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Collapse slider"
            title="Collapse slider"
          >
            <X className="h-4 w-4 lg:hidden" />
            <ChevronLeft className="h-4 w-4 hidden lg:block" />
          </button>
        </div>

        {/* Navigation Content */}
        <div className="flex-1 min-h-0 px-3 py-3 space-y-1 overflow-y-auto custom-scrollbar">
          {/* Main Top Navigation Items */}
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const itemBasePath = item.href.split('?')[0];
            const isPortalItem = itemBasePath === '/' || itemBasePath === '/portal';
            const isLabOperationsItem = item.href === '/dashboard?tab=lab-operations';
            const isQcDashboardItem = item.href === '/dashboard';
            const currentTab = searchParams?.get('tab');

            let isActive = false;
            if (isPortalItem) {
              isActive = pathname === '/' || pathname === '/portal' || pathname.startsWith('/portal/');
            } else if (isLabOperationsItem) {
              isActive = (pathname === '/dashboard' && currentTab === 'lab-operations') || pathname === '/lab-operations';
            } else if (isQcDashboardItem) {
              isActive = pathname === '/dashboard' && currentTab !== 'lab-operations';
            } else if (itemBasePath === '/testing') {
              isActive = pathname === '/testing';
            } else {
              isActive = pathname === itemBasePath || pathname.startsWith(`${itemBasePath}/`);
            }

            return (
              <React.Fragment key={item.name}>
                <Link
                  href={item.href}
                  prefetch={true}
                  onClick={() => {
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      onClose && onClose();
                    }
                  }}
                  className={cn(
                    'group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150',
                    isActive
                      ? item.isPriority
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30 font-bold ring-1 ring-white/20'
                        : 'bg-[#0066FF] text-white shadow-md shadow-blue-500/25 font-bold'
                      : item.isPriority
                      ? 'text-rose-200 hover:text-white hover:bg-rose-950/40'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  )}
                >
                  <div className="flex items-center gap-3">
                    <div className="relative flex items-center justify-center">
                      <Icon
                        className={cn(
                          'h-4 w-4 transition-colors shrink-0',
                          isActive
                            ? 'text-white'
                            : item.isPriority
                            ? 'text-rose-400 group-hover:text-rose-300'
                            : 'text-slate-300 group-hover:text-white'
                        )}
                      />
                      {item.isPriority && (
                        <span className="absolute -top-0.5 -right-0.5 h-1.5 w-1.5 rounded-full bg-rose-500 animate-ping" />
                      )}
                    </div>
                    <span>{item.name}</span>
                  </div>
                  {item.badge && (
                    <span
                      className={cn(
                        'text-[9px] font-bold px-1.5 py-0.5 rounded uppercase',
                        item.isPriority
                          ? 'bg-rose-600 text-white shadow-2xs font-mono font-bold'
                          : isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-white/10 text-slate-300'
                      )}
                    >
                      {item.badge}
                    </span>
                  )}
                </Link>

                {/* Consolidated Laboratory Sub-Items directly under Sample Registration */}
                {item.href === '/samples' &&
                  userRole !== 'DOCUMENTATION_MANAGER' &&
                  userRole !== 'QC_ANALYST' &&
                  userRole !== 'ANALYST' &&
                  userRole !== 'TESTING_ANALYST' &&
                  userRole !== 'DEPUTY_MANAGER' && (
                    <div className="pl-3 ml-3.5 border-l border-white/10 space-y-1 py-0.5">
                      {visibleLaboratories.map((lab) => {
                        const LabIcon = lab.icon;
                        const currentSection = searchParams?.get('section');
                        const isThisLabActive =
                          (isOnSamples || isOnTasks) &&
                          (activeLabParam === lab.id ||
                            (lab.id === 'cephalosporin' && (activeLabParam === 'ceph' || activeLabParam === 'cp' || activeLabParam === 'saf')) ||
                            (lab.id === 'penicillin' && (activeLabParam === 'pen' || activeLabParam === 'pl')) ||
                            (lab.id === 'general' && (activeLabParam === 'gen' || activeLabParam === 'gl' || (!searchParams?.get('lab') && (pathname === '/samples' || pathname === '/tasks')))));

                        const labHref = isOnTasks
                          ? `/tasks?lab=${lab.id}${currentSection ? `&section=${currentSection}` : ''}`
                          : lab.href;

                        const totalByLab = metricsData?.byLab;
                        const count =
                          lab.id === 'general'
                            ? (totalByLab?.general ?? 0)
                            : lab.id === 'cephalosporin'
                            ? (totalByLab?.cephalosporin ?? 0)
                            : (totalByLab?.penicillin ?? 0);

                        return (
                          <Link
                            key={lab.id}
                            href={labHref}
                            prefetch={true}
                            onClick={() => {
                              if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                                onClose && onClose();
                              }
                            }}
                            className={cn(
                              'group flex items-center justify-between px-2.5 py-2 rounded-lg text-[11px] font-semibold transition-all duration-150',
                              isThisLabActive
                                ? 'bg-blue-600/90 text-white shadow-sm font-bold ring-1 ring-white/20'
                                : 'text-slate-300 hover:text-white hover:bg-white/10'
                            )}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <LabIcon
                                className={cn(
                                  'h-3.5 w-3.5 shrink-0 transition-colors',
                                  isThisLabActive ? 'text-white' : 'text-slate-400 group-hover:text-blue-300'
                                )}
                              />
                              <span className="truncate">{lab.name}</span>
                            </div>
                            <span
                              className={cn(
                                'text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full whitespace-nowrap shrink-0 transition-all duration-150',
                                isThisLabActive
                                  ? 'bg-white text-blue-700 shadow-xs'
                                  : 'bg-white/10 text-slate-200 group-hover:bg-white/20'
                              )}
                              title={`${count.toLocaleString('en-US')} Total Sample${count === 1 ? '' : 's'}`}
                            >
                              {formatCompactCount(count)}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
              </React.Fragment>
            );
          })}

          {/* Documentation Manager 2-Tab Navigation Section (Restricted to Documentation Manager & Admin) */}
          {(isSuperAdmin ||
            userRole === 'ADMIN' ||
            userRole === 'DOCUMENTATION_MANAGER') && (
            <div className="pt-3 pb-1">
              <div className="px-3 pb-1.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Documentation Manager</span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 font-bold">
                  2 Tabs
                </span>
              </div>
              <div className="space-y-1">
                {[
                  {
                    key: 'master-files',
                    name: 'Product Master Files',
                    href: '/documentation-manager?tab=master-files',
                    icon: FileText,
                  },
                  {
                    key: 'approvals',
                    name: 'Approval & Deletion Requests',
                    href: '/documentation-manager?tab=approvals',
                    icon: FileCheck2,
                    count: pendingDocDeletionCount,
                  },
                ].map((docTab: { key: string; name: string; href: string; icon: any; count?: number }) => {
                  const DocIcon = docTab.icon;
                  const currentDocTab =
                    searchParams?.get('tab') === 'approvals' ? 'approvals' : 'master-files';
                  const isDocTabActive =
                    pathname === '/documentation-manager' && currentDocTab === docTab.key;

                  return (
                    <Link
                      key={docTab.key}
                      href={docTab.href}
                      prefetch={true}
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          onClose && onClose();
                        }
                      }}
                      className={cn(
                        'group flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-xs transition-all duration-150',
                        isDocTabActive
                          ? 'bg-[#0066FF] text-white shadow-md shadow-blue-500/25 font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-white/10 font-semibold'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <DocIcon
                          className={cn(
                            'h-4 w-4 shrink-0 transition-colors',
                            isDocTabActive ? 'text-white' : 'text-slate-300 group-hover:text-white'
                          )}
                        />
                        <span className="leading-tight">{docTab.name}</span>
                      </div>
                      {typeof docTab.count === 'number' && docTab.count > 0 && (
                        <span className="shrink-0 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-mono font-bold">
                          {docTab.count}
                        </span>
                      )}
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Labs are consolidated directly under Sample Registration above */}
        </div>

        {/* User Account & Sign Out footer */}
        <div className="px-3.5 py-3 pb-4 border-t border-white/10 bg-[#091527] shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div className="h-8 w-8 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                {user?.fullName?.charAt(0) || 'U'}
              </div>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-xs font-bold text-white leading-snug break-words">
                  {(user?.fullName || 'Lab Staff')
                    .replace(/\s*\([^)]*\)/g, '')
                    .trim()}
                </p>
                <p className="text-[10px] text-sky-300 font-medium leading-snug break-words">
                  {(userRole === 'DOCUMENTATION_MANAGER'
                    ? 'Documentation Manager'
                    : userRole === 'LAB_TECHNICIAN'
                    ? 'Sample Intake'
                    : userRole === 'DEPUTY_MANAGER' &&
                      ((user?.assignedLab || '').toUpperCase().includes('CEPH') ||
                        (user?.username || '').toLowerCase().includes('ceph'))
                    ? 'Manager'
                    : userRole.replace(/_/g, ' '))} &bull; @{user?.username || 'user'}
                </p>
              </div>
            </div>
            <button
              onClick={() => logout()}
              title="Sign Out"
              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              aria-label="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

      </aside>
    </>
  );
}

export function Sidebar(props: SidebarProps) {
  return (
    <Suspense
      fallback={
        <aside className="fixed top-0 bottom-0 left-0 z-50 w-64 bg-[#0B1A30] border-r border-[#152744]" />
      }
    >
      <SidebarInner {...props} />
    </Suspense>
  );
}

export default Sidebar;
