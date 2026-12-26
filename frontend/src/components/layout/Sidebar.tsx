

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
import { canAccessDocumentationManagement, getRoleDashboardPath } from '@/lib/roleRouting';
import {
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
  FileSpreadsheet,
  FileCheck2,
  Activity,
  Clock,
  BookOpen,
  ChevronDown,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onOpen?: () => void;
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

function SidebarInner({ isOpen, onOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const isAdmin =
    user?.role === 'ADMIN' ||
    (user?.role as string) === 'SUPER_ADMIN' ||
    (user?.role as string) === 'HOD' ||
    user?.role === 'MANAGER';
  const role = user?.role || 'QC_ANALYST';

  const isOnSamples = pathname.startsWith('/samples');
  const isOnTasks = pathname.startsWith('/tasks');
  const [labsOpen, setLabsOpen] = React.useState<boolean>(isOnSamples);

  React.useEffect(() => {
    if (isOnSamples) {
      setLabsOpen(true);
    }
  }, [isOnSamples]);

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
    enabled: !!user,
    refetchInterval: 30000,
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
    enabled: !!user,
    refetchInterval: 30000,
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
  const userRole = (user?.role || 'QC_ANALYST').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const isSuperAdmin = userRole === 'SUPER_ADMIN';

  const canSeeDocTabs = canAccessDocumentationManagement(user?.role);

  const { data: docDeletionUpdates = [] } = useQuery({
    queryKey: ['doc-deletion-requests'],
    queryFn: () => productService.getDeletionUpdates(),
    enabled: canSeeDocTabs,
    refetchInterval: 30000,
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
    isPriority?: boolean;
  }> = [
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
      },
      {
        name: 'Daily Working Activity',
        href: '/daily-working-activity',
        icon: Clock,
        requiredAny: ['activity.view'],
      },
      {
        name: 'Priority Notice',
        href: '/priority-notice',
        icon: AlertCircle,
        requiredAny: ['priority_notice.view'],
        isPriority: true,
      },
      {
        name: 'User & Access Control',
        href: '/users',
        icon: Users,
        requiredAny: ['users.view', 'users.create', 'users.edit'],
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
    userRole === 'REGISTRATION_ANALYST' ||
    userRole === 'SAMPLE_INTAKE' ||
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
        onMouseEnter={() => {
          if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
            onOpen && onOpen();
          }
        }}
        onMouseLeave={() => {
          if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
            onClose && onClose();
          }
        }}
        className={cn(
          'fixed inset-y-0 left-0 h-dvh max-h-dvh z-50 bg-[#0B1A30] text-slate-100 flex flex-col transition-[width,transform] duration-250 ease-out will-change-[width] overflow-hidden shadow-2xl border-r border-[#152744]',
          isOpen
            ? 'translate-x-0 w-56'
            : '-translate-x-full w-56 lg:translate-x-0 lg:w-[60px]'
        )}
      >
        {/* Brand Header — Dark Navy with Citi Pharma Logo + LIMS (logo locked at 30px rail center) */}
        <div className="h-14 flex items-center justify-between px-3.5 border-b border-white/10 shrink-0 bg-[#0B1A30] overflow-hidden">
          <Link
            href={getRoleDashboardPath(user)}
            title="Citi Pharma LIMS"
            className="flex items-center gap-2.5 group min-w-0 focus:outline-hidden"
          >
            <div className="relative shrink-0 h-8 w-8 rounded-xl bg-white p-1 flex items-center justify-center border border-white/20 shadow-sm group-hover:scale-105 transition-transform overflow-hidden">
              <img
                src="/city-pharma-logo.png"
                alt="Citi Pharma Logo"
                className="h-full w-full object-contain"
              />
            </div>

            <div
              className={cn(
                'flex flex-col leading-tight whitespace-nowrap shrink-0 transition-opacity duration-200',
                isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
              )}
            >
              <div className="flex items-center gap-1.5">
                <span className="font-black text-xs tracking-tight text-white group-hover:text-blue-200 transition-colors whitespace-nowrap">
                  Citi Pharma
                </span>
                <span className="text-[9px] font-bold tracking-wide px-1.5 py-0.5 rounded bg-[#0066FF] text-white shadow-2xs">
                  LIMS
                </span>
              </div>
              <span className="text-[9.5px] text-sky-200/80 font-medium tracking-wide mt-0.5 whitespace-nowrap">
                Care to Cure
              </span>
            </div>
          </Link>

          {/* Mobile drawer close button only */}
          <button
            type="button"
            onClick={() => onClose && onClose()}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0 lg:hidden focus:outline-hidden"
            aria-label="Close sidebar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Content — Fixed row geometry so nothing wraps or jumps during width transition */}
        <div className="flex-1 min-h-0 px-2.5 py-2 space-y-1 overflow-y-auto overflow-x-hidden overscroll-contain custom-scrollbar">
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

            const hasLabDropdown =
              itemBasePath === '/samples' &&
              visibleLaboratories.length > 0 &&
              userRole !== 'DOCUMENTATION_MANAGER' &&
              userRole !== 'QC_ANALYST' &&
              userRole !== 'ANALYST' &&
              userRole !== 'TESTING_ANALYST' &&
              userRole !== 'DEPUTY_MANAGER';

            return (
              <React.Fragment key={item.name}>
                {hasLabDropdown ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setLabsOpen((prev) => !prev)}
                      aria-expanded={labsOpen}
                      title={!isOpen ? item.name : undefined}
                      className={cn(
                        'w-full group h-8 px-3 flex items-center justify-between gap-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap overflow-hidden transition-colors duration-150 focus:outline-hidden cursor-pointer',
                        isActive
                          ? 'bg-[#0066FF] text-white shadow-sm shadow-blue-500/25 font-bold'
                          : labsOpen && isOpen
                          ? 'bg-white/10 text-white font-semibold'
                          : 'text-slate-300 hover:text-white hover:bg-white/10'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
                          <Icon
                            className={cn(
                              'h-4 w-4 transition-colors shrink-0',
                              isActive ? 'text-white' : 'text-slate-300 group-hover:text-white'
                            )}
                          />
                        </div>
                        <span
                          className={cn(
                            'whitespace-nowrap truncate transition-opacity duration-200',
                            isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                          )}
                        >
                          {item.name}
                        </span>
                      </div>
                      <ChevronDown
                        className={cn(
                          'h-3.5 w-3.5 shrink-0 transition-all duration-200',
                          labsOpen ? 'rotate-180' : 'rotate-0',
                          isActive ? 'text-white' : 'text-slate-400 group-hover:text-white',
                          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        )}
                      />
                    </button>

                    {/* Collapsible Laboratory Dropdown under Sample Registration */}
                    <div
                      className={cn(
                        'grid transition-[grid-template-rows,opacity] duration-200 ease-out',
                        isOpen && labsOpen
                          ? 'grid-rows-[1fr] opacity-100'
                          : 'grid-rows-[0fr] opacity-0 pointer-events-none'
                      )}
                    >
                      <div className="overflow-hidden">
                        <div className="mt-1 ml-4 pl-2.5 border-l border-white/15 space-y-0.5 py-0.5">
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
                                  'group h-7 px-2.5 flex items-center gap-2 rounded-md text-[9.5px] whitespace-nowrap overflow-hidden transition-colors duration-150 focus:outline-hidden',
                                  isThisLabActive
                                    ? 'bg-blue-500/25 text-sky-200 font-bold border border-blue-400/30'
                                    : 'text-slate-300 hover:text-white hover:bg-white/10 font-medium'
                                )}
                              >
                                <LabIcon
                                  className={cn(
                                    'h-3.5 w-3.5 shrink-0 transition-colors',
                                    isThisLabActive ? 'text-sky-300' : 'text-slate-400 group-hover:text-blue-300'
                                  )}
                                />
                                <span className="whitespace-nowrap truncate">{lab.name}</span>
                              </Link>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </>
                ) : (
                  <Link
                    href={item.href}
                    prefetch={true}
                    title={!isOpen ? item.name : undefined}
                    onClick={() => {
                      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                        onClose && onClose();
                      }
                    }}
                    className={cn(
                      'group h-8 px-3 flex items-center gap-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap overflow-hidden transition-colors duration-150 focus:outline-hidden',
                      isActive
                        ? item.isPriority
                          ? 'bg-rose-600 text-white shadow-sm shadow-rose-600/30 font-bold'
                          : 'bg-[#0066FF] text-white shadow-sm shadow-blue-500/25 font-bold'
                        : item.isPriority
                        ? 'text-rose-200 hover:text-white hover:bg-rose-950/40'
                        : 'text-slate-300 hover:text-white hover:bg-white/10'
                    )}
                  >
                    <div className="relative flex items-center justify-center w-4 h-4 shrink-0">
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
                    <span
                      className={cn(
                        'whitespace-nowrap truncate transition-opacity duration-200',
                        isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                      )}
                    >
                      {item.name}
                    </span>
                  </Link>
                )}
              </React.Fragment>
            );
          })}

          {/* Documentation Manager 2-Tab Navigation Section (Restricted to Documentation Manager & Admin) */}
          {(isSuperAdmin ||
            userRole === 'ADMIN' ||
            userRole === 'DOCUMENTATION_MANAGER') && (
            <div className="pt-2 mt-1 border-t border-white/10 pb-1">
              <div className="h-5 px-3 flex items-center overflow-hidden">
                <span
                  className={cn(
                    'text-[9px] font-bold tracking-wide text-slate-400 whitespace-nowrap transition-opacity duration-200',
                    isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  )}
                >
                  Documentation Manager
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
                  },
                ].map((docTab: { key: string; name: string; href: string; icon: any }) => {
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
                      title={!isOpen ? docTab.name : undefined}
                      onClick={() => {
                        if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                          onClose && onClose();
                        }
                      }}
                      className={cn(
                        'group h-8 px-3 flex items-center gap-2.5 rounded-lg text-[10px] whitespace-nowrap overflow-hidden transition-colors duration-150 relative focus:outline-hidden',
                        isDocTabActive
                          ? 'bg-[#0066FF] text-white shadow-sm shadow-blue-500/25 font-bold'
                          : 'text-slate-300 hover:text-white hover:bg-white/10 font-semibold'
                      )}
                    >
                      <div className="flex items-center justify-center w-4 h-4 shrink-0">
                        <DocIcon
                          className={cn(
                            'h-4 w-4 shrink-0 transition-colors',
                            isDocTabActive ? 'text-white' : 'text-slate-300 group-hover:text-white'
                          )}
                        />
                      </div>
                      <span
                        className={cn(
                          'whitespace-nowrap truncate transition-opacity duration-200',
                          isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'
                        )}
                      >
                        {docTab.name}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}

          {/* Labs are consolidated directly under Sample Registration above */}
        </div>

      </aside>
    </>
  );
}

export const Sidebar = React.memo(function Sidebar(props: SidebarProps) {
  return (
    <Suspense
      fallback={
        <aside className="fixed top-0 bottom-0 left-0 z-50 w-[60px] bg-[#0B1A30] border-r border-[#152744]" />
      }
    >
      <SidebarInner {...props} />
    </Suspense>
  );
});

export default Sidebar;
