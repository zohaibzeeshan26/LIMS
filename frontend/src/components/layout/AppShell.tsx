'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { Sidebar } from '@/components/layout/Sidebar';
import { NewSampleModal } from '@/components/samples/NewSampleModal';
import { cn } from '@/lib/utils';
import { canAccessPath, getEffectiveUserPermissions, getPermittedWorkAreas } from '@/lib/rbac';
import { canAccessDocumentationManagement, getRoleDashboardPath } from '@/lib/roleRouting';
import {
  FlaskConical,
  Loader2,
  ShieldCheck,
  ArrowLeft,
  LogOut,
  ArrowRight,
  PanelLeft,
} from 'lucide-react';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, isLoading, isLoggingOut, logout } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [isAccessionOpen, setIsAccessionOpen] = useState(false);

  const isPortalPage = pathname === '/' || pathname === '/portal';
  // Sidebar is shown on all workspace pages (dashboard, daily activity, samples, tasks, users, etc.)
  const showSidebar = !isPortalPage && pathname !== '/login';
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (typeof window !== 'undefined') {
      // Dynamic initial check: only open by default on desktop
      const isDesktop = window.innerWidth >= 1024;
      setSidebarOpen(isDesktop);

      // Real-time window resize listener: auto-adapts dynamically on all displays
      const handleResize = () => {
        if (window.innerWidth < 1024) {
          setSidebarOpen(false);
        } else {
          setSidebarOpen(true);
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

  const normalizedRole = (user.role || '').toUpperCase();
  const isQcAnalystUser = normalizedRole === 'QC_ANALYST';
  const isSampleIntakeUser =
    normalizedRole === 'LAB_TECHNICIAN' ||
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

  const hidePortalBackButton =
    normalizedRole === 'DOCUMENTATION_MANAGER' ||
    isSampleIntakeUser ||
    isQcAnalystUser ||
    (normalizedRole !== 'SUPER_ADMIN' &&
      normalizedRole !== 'ADMIN' &&
      getPermittedWorkAreas(user).length <= 1);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Left Slider Navigation Drawer — Shown on all workspace pages */}
      {showSidebar && (
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      )}

      {/* Main Container — Automatically offsets padding-left (lg:pl-64) when left slider is active */}
      <div
        className={cn(
          'flex-1 flex flex-col min-w-0 transition-all duration-300 ease-in-out',
          showSidebar && sidebarOpen ? 'lg:pl-64' : 'pl-0'
        )}
      >
        {/* Workspace Top Header (shown on all pages except Portal Hub which has its own header) */}
        {!isPortalPage && (
          <header className="sticky top-0 z-40 bg-white border-b border-slate-200/90 shadow-2xs px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4 shrink-0">
            {/* Left Actions + Collapsed-Sidebar Brand Mark */}
            <div className="flex items-center gap-2 sm:gap-3">
              <button
                type="button"
                onClick={() => setSidebarOpen(!sidebarOpen)}
                className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50/80 hover:bg-blue-100 text-blue-700 text-xs font-bold shadow-2xs hover:shadow-xs transition-all cursor-pointer"
                title={sidebarOpen ? 'Collapse Sidebar' : 'Open Sidebar'}
              >
                <PanelLeft className="h-4 w-4" />
                <span className="hidden sm:inline">{sidebarOpen ? 'Collapse Sidebar' : 'Sidebar'}</span>
              </button>

              {!hidePortalBackButton && (
                <Link
                  href="/portal"
                  className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-xs font-semibold shadow-2xs transition-all cursor-pointer"
                  title="Return to Main Portal"
                >
                  <ArrowLeft className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Portal Hub</span>
                </Link>
              )}

              {/* Brand Mark (visible on left when sidebar is collapsed) */}
              {(!showSidebar || !sidebarOpen) && (
                <Link
                  href={isSampleIntakeUser ? '/samples' : isQcAnalystUser ? '/testing' : hidePortalBackButton ? '/documentation-manager' : '/'}
                  className="flex items-center gap-2 border-l border-slate-200 pl-3 group"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/city-pharma-logo.png"
                    alt="Citi Pharma Logo"
                    className="h-8 w-8 object-contain shrink-0"
                  />
                  <span className="hidden sm:inline text-slate-900 font-bold text-base tracking-tight">
                    Citi Pharma
                  </span>
                  <span className="bg-teal-50 text-teal-700 border border-teal-200 text-xs font-semibold px-2 py-0.5 rounded-md">
                    LIMS
                  </span>
                </Link>
              )}
            </div>

            {/* Right: Sign Out */}
            <div className="flex items-center gap-1.5 sm:gap-2.5">
              <button
                onClick={() => logout()}
                className="flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-xs font-semibold text-rose-600 transition-colors cursor-pointer shadow-2xs"
                title="Sign Out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </header>
        )}

        {/* Main Full-Width Content View */}
        <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden">
          <div className="w-full max-w-full min-w-0 p-4 lg:p-6">
            {children}
          </div>
        </main>
      </div>

      <NewSampleModal
        isOpen={isAccessionOpen}
        onClose={() => setIsAccessionOpen(false)}
      />
    </div>
  );
}
