'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { NewSampleModal } from '@/components/samples/NewSampleModal';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { canAccessPath, getEffectiveUserPermissions, getPermittedWorkAreas, hasPermission } from '@/lib/rbac';
import { canAccessDocumentationManagement, getRoleDashboardPath } from '@/lib/roleRouting';
import {
  Loader2,
  ShieldCheck,
  ArrowLeft,
  LogOut,
  User,
  LayoutDashboard,
  UserCheck,
} from 'lucide-react';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, isLoading, isLoggingOut, logout } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [isAccessionOpen, setIsAccessionOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isConfirmingLogout, setIsConfirmingLogout] = useState(false);

  const isPortalPage = pathname === '/' || pathname === '/portal';
  // Sidebar is shown on all workspace pages (dashboard, daily activity, samples, tasks, users, etc.)
  const showSidebar = !isPortalPage && pathname !== '/login';
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      // Hover-driven sidebar starts collapsed on all viewports
      const handleResize = () => {
        if (window.innerWidth < 1024) {
          setSidebarOpen(false);
        }
      };

      window.addEventListener('resize', handleResize);
      return () => window.removeEventListener('resize', handleResize);
    }
  }, []);

  // Auto-close sidebar on mobile/tablet navigation
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
  }, [pathname]);

  // Auto-redirect if unauthenticated on protected routes
  useEffect(() => {
    if (!mounted || isLoggingOut) return;
    if (pathname === '/login') return;
    if (!user && !isLoading) {
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.replace('/login');
      }
    }
  }, [user, isLoading, isLoggingOut, pathname, mounted]);

  // If on login or change-password route, render bare layout without header or sidebar
  if (pathname === '/login' || pathname === '/change-password') {
    return <>{children}</>;
  }

  // Suppress "Authentication Required" or loading flash while logging out
  if (isLoggingOut) {
    return null;
  }

  // During SSR or initial client hydration / auth check, show loading spinner
  if (!mounted || isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // If mounted and auth finished loading without an active user, render visible action instead of endless spinner
  if (!user) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-3">
          <div className="mx-auto h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h2 className="text-sm font-bold text-slate-900">Authentication Required</h2>
          <p className="text-xs text-slate-500">
            Your session is not active or has expired. Please sign in to continue.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => window.location.replace('/login')}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
            >
              Go to Sign In
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Enforce first-login password change
  if (user.mustChangePassword) {
    if (typeof window !== 'undefined') {
      window.location.replace('/change-password');
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // User with 0 permissions: show only a message to contact the admin and a Logout button
  const effectivePermissions = getEffectiveUserPermissions(user);
  if (effectivePermissions.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mb-4">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">No Access Assigned</h1>
          <p className="mt-2 text-sm text-slate-600">
            Your account does not currently have any module permissions assigned. Please contact your system administrator to request access.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="mt-6 w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    );
  }

  const normalizedRole = (user.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const isQcAnalystUser = normalizedRole === 'QC_ANALYST';
  const isSampleIntakeUser =
    normalizedRole === 'LAB_TECHNICIAN' ||
    normalizedRole === 'REGISTRATION_ANALYST' ||
    normalizedRole === 'SAMPLE_INTAKE' ||
    normalizedRole === 'SAMPLE_REGISTRATION' ||
    normalizedRole === 'SAMPLE_REGISTRATION_ANALYST' ||
    (user.username || '').toLowerCase() === 'reg.analyst';

  // Enforce direct route restriction: QC Analyst (@qc.analyst) always lands on Analyst Execution (/testing)
  if (
    isQcAnalystUser &&
    (pathname === '/' ||
      pathname.startsWith('/portal') ||
      pathname.startsWith('/dashboard') ||
      pathname.startsWith('/samples') ||
      pathname.startsWith('/tasks') ||
      pathname.startsWith('/assignments') ||
      pathname.startsWith('/documentation-manager') ||
      pathname.startsWith('/product-documentation'))
  ) {
    if (typeof window !== 'undefined') {
      window.location.replace('/testing');
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // Enforce direct route restriction: Assistant Manager & Deputy Manager cannot access Dashboard, Lab Operations, Daily Working Activity, or Priority Notice
  if (
    (normalizedRole === 'ASSISTANT_MANAGER' ||
      normalizedRole === 'SHIFT_INCHARGE' ||
      normalizedRole === 'DEPUTY_MANAGER') &&
    (pathname.startsWith('/daily-working-activity') ||
      pathname.startsWith('/daily-activity') ||
      pathname.startsWith('/priority-notice') ||
      pathname.startsWith('/lab-operations') ||
      pathname.startsWith('/dashboard'))
  ) {
    if (typeof window !== 'undefined') {
      window.location.replace('/portal');
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // Enforce direct route restriction: Documentation Management is restricted to HOD, QC_MANAGER, ADMIN, SUPER_ADMIN, and DOCUMENTATION_MANAGER
  if (
    !canAccessDocumentationManagement(user.role) &&
    (pathname.startsWith('/documentation-manager') ||
      pathname.startsWith('/product-documentation'))
  ) {
    const fallbackRoute = getRoleDashboardPath(user as any);
    if (typeof window !== 'undefined') {
      window.location.replace(fallbackRoute);
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // Enforce direct route restriction: Sample Intake (@reg.analyst) cannot access Portal (/ or /portal)
  if (isSampleIntakeUser && (pathname === '/' || pathname === '/portal')) {
    if (typeof window !== 'undefined') {
      window.location.replace('/samples');
    }
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </div>
    );
  }

  // Route-level permission guard (prevents direct URL navigation to unauthorized pages)
  if (!canAccessPath(user, pathname)) {
    const safeHome = getRoleDashboardPath(user);
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-lg p-8 text-center">
          <div className="mx-auto h-12 w-12 rounded-xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center mb-4">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">403 — Access Denied</h1>
          <p className="mt-2 text-sm text-slate-600">
            You do not have permission to access this module.
          </p>
          <div className="mt-6 flex items-center justify-center gap-3">
            <Link
              href={safeHome === pathname ? '/' : safeHome}
              className="px-4 py-2.5 rounded-xl bg-[#004EB3] hover:bg-[#004098] text-white text-xs font-semibold"
            >
              Go to My Workspace
            </Link>
            <button
              type="button"
              onClick={() => logout()}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  const dashboardTarget = hasPermission(user, 'dashboard.view')
    ? '/dashboard'
    : getRoleDashboardPath(user as any);

  const getPreviousRouteTarget = (): string | null => {
    const cleanPath = pathname.replace(/\/+$/, '') || '/';
    const segments = cleanPath.split('/').filter(Boolean);
    const searchTab =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null;

    // 1. Sub-tab on /dashboard (e.g. /dashboard?tab=lab-operations) steps back to /dashboard
    if (cleanPath === '/dashboard' && searchTab) {
      return '/dashboard';
    }

    // 2. Multi-segment nested routes (e.g. /testing/documentation -> /testing)
    if (segments.length > 1) {
      const parentPath = `/${segments.slice(0, -1).join('/')}`;
      if (canAccessPath(user, parentPath)) {
        return parentPath;
      }
    }

    // 3. Top portal root does not step back to /login
    if (cleanPath === '/' || cleanPath === '/portal') {
      return null;
    }

    // 4. Dashboard steps back to /portal when allowed
    if (cleanPath === '/dashboard') {
      if (!isQcAnalystUser && !isSampleIntakeUser && canAccessPath(user, '/portal')) {
        return '/portal';
      }
      return null;
    }

    // 5. Top-level module routes step back to /dashboard (if allowed) or role workspace home
    if (
      hasPermission(user, 'dashboard.view') &&
      normalizedRole !== 'ASSISTANT_MANAGER' &&
      normalizedRole !== 'SHIFT_INCHARGE' &&
      normalizedRole !== 'DEPUTY_MANAGER' &&
      canAccessPath(user, '/dashboard')
    ) {
      return '/dashboard';
    }

    const fallbackRoot = isQcAnalystUser
      ? '/testing'
      : isSampleIntakeUser
      ? '/samples'
      : '/portal';

    return cleanPath === fallbackRoot ? null : fallbackRoot;
  };

  const previousRouteTarget = getPreviousRouteTarget();

  const handleConfirmLogout = async () => {
    setIsConfirmingLogout(true);
    try {
      await logout();
    } finally {
      setIsConfirmingLogout(false);
      setIsLogoutConfirmOpen(false);
    }
  };

  return (
    <div className="h-dvh w-full max-w-full overflow-hidden bg-slate-50 flex flex-col font-sans">
      {/* Left Slider Navigation Drawer — Shown on all workspace pages */}
      {showSidebar && (
        <Sidebar
          isOpen={sidebarOpen}
          onOpen={() => setSidebarOpen(true)}
          onClose={() => setSidebarOpen(false)}
        />
      )}

      {/* Main Container — Resizes smoothly in sync with sidebar expand/collapse */}
      <div
        className={cn(
          'flex-1 flex flex-col h-full min-h-0 min-w-0 w-full max-w-full overflow-hidden transition-[padding-left] duration-250 ease-out will-change-[padding-left]',
          showSidebar ? (sidebarOpen ? 'lg:pl-56' : 'lg:pl-[60px]') : 'pl-0'
        )}
      >
        {/* Universal Minimal Top Header (Left: Route Back button, Right: Profile Icon with hover-flip & dropdown) */}
        <header className="sticky top-0 z-40 h-12 bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-3 sm:px-5 flex items-center justify-between shrink-0 w-full">
          {previousRouteTarget ? (
            <button
              type="button"
              onClick={() => router.push(previousRouteTarget)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
              title={`Back to ${previousRouteTarget}`}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          ) : (
            <div />
          )}

          <div
            className="relative"
            onMouseEnter={() => setIsProfileMenuOpen(true)}
            onMouseLeave={() => setIsProfileMenuOpen(false)}
          >
            <button
              type="button"
              onClick={() => setIsProfileMenuOpen((prev) => !prev)}
              aria-label="Profile menu"
              aria-expanded={isProfileMenuOpen}
              className="group h-9 w-9 rounded-full bg-gradient-to-br from-[#0B3D91] to-[#0066FF] text-white flex items-center justify-center shadow-xs hover:shadow-md ring-2 ring-blue-100 transition-all cursor-pointer"
            >
              <User
                className={cn(
                  'h-4 w-4 transition-transform duration-300 ease-in-out',
                  isProfileMenuOpen ? 'rotate-180' : 'group-hover:rotate-180'
                )}
              />
            </button>

            {isProfileMenuOpen && (
              <div className="absolute right-0 top-full pt-1.5 w-44 z-50">
                <div className="bg-white rounded-xl border border-slate-200 shadow-xl py-1 text-xs overflow-hidden">
                  <div className="p-1 space-y-0.5">
                    <Link
                      href={dashboardTarget}
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-blue-50 hover:text-blue-700 font-semibold transition-colors"
                    >
                      <LayoutDashboard className="h-3.5 w-3.5 text-blue-600" />
                      <span>Dashboard</span>
                    </Link>

                    <Link
                      href="/profile"
                      onClick={() => setIsProfileMenuOpen(false)}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 font-semibold transition-colors"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Profile</span>
                    </Link>

                    <div className="my-1 border-t border-slate-100" />

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setIsLogoutConfirmOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 font-semibold transition-colors cursor-pointer text-left"
                    >
                      <LogOut className="h-3.5 w-3.5 text-rose-600" />
                      <span>Logout</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Main Full-Width Content View — Scrolls independently from sidebar */}
        <main className="flex-1 min-h-0 w-full min-w-0 overflow-y-auto overflow-x-hidden overscroll-contain">
          <div className={cn('w-full max-w-full min-w-0', isPortalPage ? 'p-3 sm:p-4 lg:px-6 lg:py-4' : 'p-2.5 sm:p-4 lg:p-5')}>
            {children}
          </div>
        </main>
      </div>

      <NewSampleModal
        isOpen={isAccessionOpen}
        onClose={() => setIsAccessionOpen(false)}
      />

      {/* Logout Confirmation Modal */}
      <Modal
        isOpen={isLogoutConfirmOpen}
        onClose={() => !isConfirmingLogout && setIsLogoutConfirmOpen(false)}
        title="Confirm Logout"
        maxWidth="sm"
      >
        <div className="space-y-4 text-xs">
          <p className="text-slate-600">Are you sure you want to log out?</p>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={isConfirmingLogout}
              onClick={() => setIsLogoutConfirmOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isConfirmingLogout}
              onClick={handleConfirmLogout}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
            >
              {isConfirmingLogout ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Logging out...</span>
                </>
              ) : (
                <>
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Logout</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
