'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  User as UserIcon,
  Lock,
  Eye,
  EyeOff,
  LogIn,
  AlertCircle,
  Loader2,
  Sparkles,
  X,
  FlaskConical,
  UserCheck,
  FileText,
  Microscope,
  Award,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getRoleDashboardPath } from '@/lib/roleRouting';
import { api } from '@/lib/api';

function getRoleCardColor(role: string): string {
  const r = (role || '').toUpperCase();
  if (r === 'SUPER_ADMIN') return 'border-blue-300 text-blue-700 bg-blue-50';
  if (r === 'HOD' || r === 'ADMIN') return 'border-purple-300 text-purple-700 bg-purple-50';
  if (r === 'MANAGER' || r === 'QC_MANAGER') return 'border-indigo-300 text-indigo-700 bg-indigo-50';
  if (r === 'DEPUTY_MANAGER') return 'border-sky-300 text-sky-700 bg-sky-50';
  if (r === 'ASSISTANT_MANAGER' || r === 'SHIFT_INCHARGE') return 'border-cyan-300 text-cyan-700 bg-cyan-50';
  if (r === 'LAB_TECHNICIAN' || r === 'SAMPLE_INTAKE') return 'border-amber-300 text-amber-700 bg-amber-50';
  return 'border-emerald-300 text-emerald-700 bg-emerald-50';
}

function formatQuickRoleLabel(role: string, displayTitle?: string | null, lab?: string): string {
  if (displayTitle && displayTitle.trim()) return displayTitle.trim();
  const r = (role || '').toUpperCase();
  const base =
    r === 'SUPER_ADMIN'
      ? 'Super Admin'
      : r === 'HOD'
      ? 'HOD (Executive)'
      : r === 'MANAGER' || r === 'QC_MANAGER'
      ? 'QC Manager'
      : r === 'DEPUTY_MANAGER'
      ? lab === 'CEPHALOSPORIN'
        ? 'Manager'
        : 'Deputy Manager'
      : r === 'ASSISTANT_MANAGER'
      ? 'Assistant Manager'
      : r === 'DOCUMENTATION_MANAGER'
      ? 'Documentation Manager'
      : r === 'LAB_TECHNICIAN'
      ? 'Sample Intake / Tech'
      : r === 'QC_ANALYST' || r === 'ANALYST' || r === 'TESTING_ANALYST'
      ? 'QC Analyst'
      : r.replace(/_/g, ' ');
  if (lab === 'PENICILLIN') return `${base} (Penicillin)`;
  if (lab === 'CEPHALOSPORIN') return `${base} (Cephalosporin)`;
  return base;
}

const DEMO_ACCOUNTS = [
  { role: 'Super Admin', name: 'Zohaib Zeeshan', id: 'superadmin', pass: 'admin123', color: 'border-blue-300 text-blue-700 bg-blue-50' },
  { role: 'Admin', name: 'Zohaib Zeeshan', id: 'admin', pass: 'Admin@123', color: 'border-slate-300 text-slate-700 bg-slate-50' },
  { role: 'HOD (Executive)', name: 'Dr. Muhammad Jamil', id: 'hod', pass: 'admin123', color: 'border-purple-300 text-purple-700 bg-purple-50' },
  { role: 'QC Manager', name: 'Raza', id: 'qc.manager', pass: 'admin123', color: 'border-indigo-300 text-indigo-700 bg-indigo-50' },
  { role: 'Deputy Manager QC', name: 'Azaz', id: 'deputy.manager', pass: 'admin123', color: 'border-sky-300 text-sky-700 bg-sky-50' },
  { role: 'Assistant Manager', name: 'Amir', id: 'assistant.manager', pass: 'admin123', color: 'border-cyan-300 text-cyan-700 bg-cyan-50' },
  { role: 'Assistant Manager', name: 'Mehwish', id: 'mehwish.am', pass: 'admin123', color: 'border-cyan-300 text-cyan-700 bg-cyan-50' },
  { role: 'Assistant Manager', name: 'Numra', id: 'numra.am', pass: 'admin123', color: 'border-cyan-300 text-cyan-700 bg-cyan-50' },
  { role: 'Documentation Manager', name: 'Asim', id: 'doc.manager', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'Sample Intake / Tech', name: 'Sami', id: 'reg.analyst', pass: 'analyst123', color: 'border-amber-300 text-amber-700 bg-amber-50' },
  { role: 'Sr. Executive Analyst', name: 'Abtisam', id: 'abtisam.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Rizwan', id: 'qc.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Shagufta', id: 'shagufta.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Sania', id: 'sania.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Amna', id: 'amna.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Zubair', id: 'zubair.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Tayyaba', id: 'tayyaba.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Asif Ayoub', id: 'asif.ayoub', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Kamran', id: 'kamran.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Asif Abbas', id: 'asif.abbas', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Sibgha', id: 'sibgha.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Sadaf', id: 'sadaf.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Nimra', id: 'nimra.analyst', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst', name: 'Ali Hamza', id: 'ali.hamza', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
];

const PENICILLIN_DEMO_ACCOUNTS = [
  { role: 'Deputy Manager (Penicillin)', name: 'Muqadas', id: 'muqadas.pen', pass: 'admin123', color: 'border-sky-300 text-sky-700 bg-sky-50' },
  { role: 'Deputy Manager (Penicillin)', name: 'Ahsan', id: 'ahsan.pen', pass: 'admin123', color: 'border-sky-300 text-sky-700 bg-sky-50' },
  { role: 'Sample Intake / Tech (Penicillin)', name: 'Waleed', id: 'waleed.pen', pass: 'admin123', color: 'border-amber-300 text-amber-700 bg-amber-50' },
  { role: 'QC Analyst (Penicillin)', name: 'Tahir', id: 'tahir.pen', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst (Penicillin)', name: 'Saba', id: 'saba.pen', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
];

const CEPHALOSPORIN_DEMO_ACCOUNTS = [
  { role: 'Manager (Cephalosporin)', name: 'Shahbaz', id: 'shahbaz.ceph', pass: 'admin123', color: 'border-sky-300 text-sky-700 bg-sky-50' },
  { role: 'Sample Intake / Tech (Cephalosporin)', name: 'Nadeem', id: 'nadeem.ceph', pass: 'admin123', color: 'border-amber-300 text-amber-700 bg-amber-50' },
  { role: 'QC Analyst (Cephalosporin)', name: 'Ehsan', id: 'ehsan.ceph', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst (Cephalosporin)', name: 'Aqsa', id: 'aqsa.ceph', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
  { role: 'QC Analyst (Cephalosporin)', name: 'Bushra', id: 'bushra.ceph', pass: 'admin123', color: 'border-emerald-300 text-emerald-700 bg-emerald-50' },
];

interface LoginCardFormProps {
  idPrefix: string;
  identifier: string;
  password: string;
  showPassword: boolean;
  errorMessage: string | null;
  isSubmitting: boolean;
  onIdentifierChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onToggleShowPassword: () => void;
  onClearError: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

function LoginCardForm({
  idPrefix,
  identifier,
  password,
  showPassword,
  errorMessage,
  isSubmitting,
  onIdentifierChange,
  onPasswordChange,
  onToggleShowPassword,
  onClearError,
  onSubmit,
}: LoginCardFormProps) {
  const inputClassName =
    'lims-auth-input w-full h-[42px] lg:h-[40px] xl:h-[46px] 2xl:h-[48px] rounded-[10px] border border-[#D0D7E2] bg-white pl-[42px] xl:pl-[44px] pr-[16px] text-[13px] xl:text-[14px] text-[#111827] placeholder:text-[13px] xl:placeholder:text-[14px] placeholder:text-[#6B7280] focus:border-[#0B3D91] focus:shadow-[0_0_0_3px_rgba(11,61,145,0.15)] focus:outline-none transition-[border-color,box-shadow] duration-150 disabled:opacity-60';

  return (
    <div className="w-full max-w-[440px] flex flex-col">
      {/* Subtitle with responsive vertical spacing */}
      <div className="mt-2 lg:mt-2 xl:mt-4 mb-2.5 lg:mb-2.5 xl:mb-4 flex items-center gap-3 w-full">
        <span className="h-px flex-1 bg-[#93B4E2]" />
        <span className="text-[12px] xl:text-[14px] font-medium text-[#15325B] whitespace-nowrap">
          Please sign in to your account
        </span>
        <span className="h-px flex-1 bg-[#93B4E2]" />
      </div>

      <form onSubmit={onSubmit} noValidate autoComplete="off" className="w-full flex flex-col">
        {/* Employee ID Field */}
        <div className="w-full flex flex-col">
          <label
            htmlFor={`${idPrefix}-identifier`}
            className="block text-[12px] xl:text-[13px] font-semibold text-[#1F2937] leading-tight mb-1.5 xl:mb-2 select-none"
          >
            Employee ID
          </label>
          <div className="relative w-full">
            <UserIcon
              className="absolute left-[14px] top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#0B3D91] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              id={`${idPrefix}-identifier`}
              type="text"
              name={`${idPrefix}-emp-id-nofill`}
              value={identifier}
              onChange={(e) => onIdentifierChange(e.target.value)}
              placeholder="Enter your Employee ID"
              disabled={isSubmitting}
              autoComplete="new-password"
              readOnly
              onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
              className={inputClassName}
            />
          </div>
        </div>

        {/* Password Field */}
        <div className="mt-2 xl:mt-3.5 w-full flex flex-col">
          <label
            htmlFor={`${idPrefix}-password`}
            className="block text-[12px] xl:text-[13px] font-semibold text-[#1F2937] leading-tight mb-1.5 xl:mb-2 select-none"
          >
            Password
          </label>
          <div className="relative w-full">
            <Lock
              className="absolute left-[14px] top-1/2 -translate-y-1/2 h-[18px] w-[18px] text-[#0B3D91] pointer-events-none"
              strokeWidth={1.8}
            />
            <input
              id={`${idPrefix}-password`}
              type={showPassword ? 'text' : 'password'}
              name={`${idPrefix}-pass-nofill`}
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              placeholder="Enter your password"
              disabled={isSubmitting}
              autoComplete="new-password"
              readOnly
              onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
              className={`${inputClassName} !pr-[52px] [&::-ms-reveal]:hidden [&::-ms-clear]:hidden`}
            />
            <button
              type="button"
              onClick={onToggleShowPassword}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-[8px] top-1/2 -translate-y-1/2 h-[34px] w-[34px] flex items-center justify-center rounded-md text-[#6B7280] hover:text-[#374151] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B3D91] focus-visible:ring-offset-1 cursor-pointer transition-colors"
            >
              {showPassword ? (
                <EyeOff className="h-[18px] w-[18px]" strokeWidth={1.8} />
              ) : (
                <Eye className="h-[18px] w-[18px]" strokeWidth={1.8} />
              )}
            </button>
          </div>
        </div>

        {/* Error message displayed neatly below the fields in normal document flow */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-2.5 w-full px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-300 flex items-center justify-between gap-2 text-rose-700 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              <span className="truncate">{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={onClearError}
              className="text-rose-400 hover:text-rose-600 p-0.5 shrink-0 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Login Button */}
        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-3.5 xl:mt-5 w-full h-[40px] xl:h-[44px] rounded-[10px] bg-[#004EB3] hover:bg-[#004098] text-white font-semibold text-[14px] xl:text-[15px] flex items-center justify-center gap-2 shadow-sm active:scale-[0.99] transition-all disabled:opacity-75 cursor-pointer"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Signing in...</span>
            </>
          ) : (
            <>
              <LogIn className="h-4 w-4" />
              <span>Login</span>
            </>
          )}
        </button>
      </form>

      {/* Secure & Encrypted Connection Footer */}
      <div className="mt-2.5 xl:mt-4 flex items-center gap-3 w-full">
        <span className="h-px flex-1 bg-[#CBD5E1]" />
        <div className="flex items-center gap-1.5 text-[10px] xl:text-[11px] font-medium text-[#15325B] whitespace-nowrap">
          <Lock className="h-3.5 w-3.5 text-[#004098]" />
          <span>Secure &amp; Encrypted Connection</span>
        </div>
        <span className="h-px flex-1 bg-[#CBD5E1]" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  const { user, isLoading, isLoggingOut, login } = useAuth();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showQuickDemo, setShowQuickDemo] = useState(false);
  const [quickDemoTab, setQuickDemoTab] = useState<'click1' | 'click2' | 'click3'>('click1');
  const [dbQuickUsers, setDbQuickUsers] = useState<any[] | null>(null);

  useEffect(() => {
    setIdentifier('');
    setPassword('');
    api
      .get<any[]>('/auth/quick-login')
      .then((rows) => {
        if (Array.isArray(rows)) setDbQuickUsers(rows);
      })
      .catch(() => {
        // Fallback to static quick-login arrays if API is unreachable
      });
  }, []);

  const quickLoginLists = useMemo(() => {
    if (!dbQuickUsers) {
      return {
        click1: DEMO_ACCOUNTS,
        click2: PENICILLIN_DEMO_ACCOUNTS,
        click3: CEPHALOSPORIN_DEMO_ACCOUNTS,
      };
    }

    const activeUsernames = new Set(
      dbQuickUsers.map((u) => String(u.username || '').toLowerCase()).filter(Boolean)
    );

    const filterStatic = (list: typeof DEMO_ACCOUNTS) =>
      list.filter((acc) => activeUsernames.has(acc.id.toLowerCase()));

    const click1 = filterStatic(DEMO_ACCOUNTS);
    const click2 = filterStatic(PENICILLIN_DEMO_ACCOUNTS);
    const click3 = filterStatic(CEPHALOSPORIN_DEMO_ACCOUNTS);

    const staticIds = new Set([
      ...DEMO_ACCOUNTS.map((a) => a.id.toLowerCase()),
      ...PENICILLIN_DEMO_ACCOUNTS.map((a) => a.id.toLowerCase()),
      ...CEPHALOSPORIN_DEMO_ACCOUNTS.map((a) => a.id.toLowerCase()),
    ]);

    for (const u of dbQuickUsers) {
      const handle = String(u.username || '').trim();
      if (!handle || staticIds.has(handle.toLowerCase())) continue;

      const labRaw = String(u.assignedLab || u.allowedLabs?.[0] || 'GENERAL').toUpperCase();
      const lab = labRaw.includes('PEN')
        ? 'PENICILLIN'
        : labRaw.includes('CEPH')
        ? 'CEPHALOSPORIN'
        : 'GENERAL';

      const card = {
        role: formatQuickRoleLabel(u.role, u.displayTitle, lab),
        name: String(u.fullName || handle).replace(/\s*\([^)]*\)/g, '').trim(),
        id: handle,
        pass: 'admin123',
        color: getRoleCardColor(u.role),
      };

      if (lab === 'PENICILLIN') click2.push(card);
      else if (lab === 'CEPHALOSPORIN') click3.push(card);
      else click1.push(card);
    }

    return { click1, click2, click3 };
  }, [dbQuickUsers]);

  useEffect(() => {
    if (!isLoading && !isLoggingOut && user) {
      router.replace(getRoleDashboardPath(user as any));
    }
  }, [user, isLoading, isLoggingOut, router]);

  const handleIdentifierChange = (value: string) => {
    setIdentifier(value);
    if (errorMessage) setErrorMessage(null);
  };

  const handlePasswordChange = (value: string) => {
    setPassword(value);
    if (errorMessage) setErrorMessage(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim() && !password.trim()) {
      setErrorMessage('Employee ID and Password are required');
      return;
    }
    if (!identifier.trim()) {
      setErrorMessage('Employee ID is required');
      return;
    }
    if (!password.trim()) {
      setErrorMessage('Password is required');
      return;
    }

    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const loggedUser = await login(identifier.trim(), password.trim(), rememberMe);
      const targetDashboard = getRoleDashboardPath(loggedUser as any);
      router.replace(targetDashboard);
    } catch (err: any) {
      console.error('Login error:', err);
      const rawMsg = err.message || '';
      const msg =
        !rawMsg || rawMsg.toLowerCase().includes('invalid email, employee id, or password')
          ? 'Invalid Employee ID or password'
          : rawMsg;
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const handleDirectLogin = async (id: string, pass: string) => {
    setIdentifier(id);
    setPassword(pass);
    setErrorMessage(null);
    setIsSubmitting(true);

    try {
      const loggedUser = await login(id, pass, true);
      const targetDashboard = getRoleDashboardPath(loggedUser as any);
      router.replace(targetDashboard);
    } catch (err: any) {
      console.error('Direct login error:', err);
      const msg = err.message || 'Authentication failed. Please check your credentials.';
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  return (
    <main className="relative w-full min-h-screen bg-white font-sans overflow-x-hidden">
      {/* =================================================================== */}
      {/* 1. DESKTOP & LAPTOP VIEWPORT (Full-Bleed Edge-to-Edge Dynamic Fit)  */}
      {/* =================================================================== */}
      <div className="hidden lg:flex relative w-full h-screen min-h-[560px] items-stretch justify-center overflow-hidden bg-white">
        {/* Background Graphic — spans 100% width and height with zero side bars */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/Citi%20Pharma%20LIMS%20Login%20Banner%20(1).png"
          alt="Citi Pharma LIMS"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none"
        />

        {/* Clean Vertical Flexbox Login Group positioned cleanly below "Welcome to Citi Pharma LIMS" */}
        <div
          className="absolute z-20 bg-white flex flex-col items-center justify-center px-4 lg:px-6 xl:px-8 pb-2 overflow-y-auto"
          style={{
            left: '66.5%',
            right: '1.5%',
            top: '38.5%',
            bottom: '5.5%',
          }}
        >
          <LoginCardForm
            idPrefix="desktop"
            identifier={identifier}
            password={password}
            showPassword={showPassword}
            errorMessage={errorMessage}
            isSubmitting={isSubmitting}
            onIdentifierChange={handleIdentifierChange}
            onPasswordChange={handlePasswordChange}
            onToggleShowPassword={() => setShowPassword((prev) => !prev)}
            onClearError={() => setErrorMessage(null)}
            onSubmit={handleSubmit}
          />
        </div>
      </div>

      {/* =================================================================== */}
      {/* 2. TABLET SPLIT VIEWPORT (md: 768px - 1023px, Zero Side Space)     */}
      {/* =================================================================== */}
      <div className="hidden md:grid lg:hidden md:grid-cols-12 w-full min-h-screen bg-white overflow-hidden">
        {/* Left Hero Panel */}
        <div className="md:col-span-6 relative flex flex-col justify-between p-7 bg-gradient-to-br from-[#e7f1ff] via-[#f4f8ff] to-[#e7f6ee] overflow-hidden border-r border-slate-200/80">
          {/* Subtle Lab Microscope Vector Backdrop */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/portal-hero-microscope.svg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-contain object-right-bottom opacity-35 pointer-events-none select-none"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#eef6ff]/95 via-[#f4f9ff]/80 to-transparent pointer-events-none" />

          {/* Top Brand */}
          <div className="relative z-10 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/official-citi-pharma-logo-transparent.png"
              alt="Citi Pharma"
              className="h-12 w-auto object-contain"
            />
            <div className="border-l border-slate-300 pl-3">
              <div className="text-sm font-extrabold text-[#004098] leading-tight">Citi Pharma</div>
              <div className="text-[11px] font-bold tracking-[0.22em] text-[#15325B] uppercase">LIMS</div>
            </div>
          </div>

          {/* Middle Copy & 5 Module Chips */}
          <div className="relative z-10 space-y-4 my-auto py-6">
            <div>
              <h1 className="text-3xl font-black tracking-tight leading-tight">
                <span className="text-[#004098]">Citi Pharma </span>
                <span className="text-[#169C46]">LIMS</span>
              </h1>
              <p className="text-base font-bold text-[#0B3D91] mt-1">
                Smarter Labs. Better Results.
              </p>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed max-w-sm">
                A modern Laboratory Information Management System for accurate testing, seamless workflow and compliance excellence.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {[
                { label: 'Sample Registration', icon: FlaskConical, color: 'text-[#004EB3]' },
                { label: 'Sample Assignment', icon: UserCheck, color: 'text-[#169C46]' },
                { label: 'Document Control', icon: FileText, color: 'text-[#169C46]' },
                { label: 'Test Execution', icon: Microscope, color: 'text-[#0B3D91]' },
                { label: 'COA Generation', icon: Award, color: 'text-[#004EB3]' },
                { label: 'GMP Compliant', icon: ShieldCheck, color: 'text-[#169C46]' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="flex items-center gap-2 rounded-xl bg-white/85 backdrop-blur-xs border border-white shadow-xs px-3 py-2.5"
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${item.color}`} />
                    <span className="text-[11px] font-bold text-[#15325B] leading-tight">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom Accent Ribbon */}
          <div className="relative z-10 flex items-center gap-2 text-[11px] font-semibold text-[#15325B]">
            <span className="inline-block h-2 w-8 rounded-full bg-[#004EB3]" />
            <span className="inline-block h-2 w-5 rounded-full bg-[#169C46]" />
            <span className="ml-1">Quality Control &amp; Compliance Directorate</span>
          </div>
        </div>

        {/* Right Login Form Panel */}
        <div className="md:col-span-6 bg-white flex flex-col items-center justify-center px-8 py-8">
          <div className="w-full max-w-[400px] flex flex-col items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/official-citi-pharma-logo-transparent.png"
              alt="Citi Pharma"
              className="h-14 w-auto object-contain"
            />
            <span className="mt-1 text-xs font-bold text-[#169C46]">Care to Cure</span>

            <div className="mt-3 text-center">
              <p className="text-base font-bold text-[#004098]">Welcome to</p>
              <h2 className="text-2xl font-extrabold tracking-tight">
                <span className="text-[#004098]">Citi Pharma </span>
                <span className="text-[#169C46]">LIMS</span>
              </h2>
            </div>

            <LoginCardForm
              idPrefix="tablet"
              identifier={identifier}
              password={password}
              showPassword={showPassword}
              errorMessage={errorMessage}
              isSubmitting={isSubmitting}
              onIdentifierChange={handleIdentifierChange}
              onPasswordChange={handlePasswordChange}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onClearError={() => setErrorMessage(null)}
              onSubmit={handleSubmit}
            />
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 3. MOBILE VIEWPORT (< md: < 768px, Edge-to-Edge Responsive)         */}
      {/* =================================================================== */}
      <div className="md:hidden w-full min-h-screen bg-white flex flex-col overflow-x-hidden">
        {/* Top Full-Bleed Hero Header */}
        <div className="relative w-full overflow-hidden bg-gradient-to-br from-[#062B6E] via-[#0B3D91] to-[#117A4B] px-5 pt-6 pb-8 text-white">
          {/* Subtle Lab Backdrop */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/portal-hero-microscope.svg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-contain object-right-bottom opacity-25 pointer-events-none select-none"
          />
          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="h-11 w-11 rounded-xl bg-white p-1 flex items-center justify-center shadow-sm shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/images/official-citi-pharma-logo-transparent.png"
                  alt="Citi Pharma"
                  className="h-full w-full object-contain"
                />
              </div>
              <div>
                <h1 className="text-lg font-black tracking-tight text-white leading-tight">
                  Citi Pharma <span className="text-[#4ADE80]">LIMS</span>
                </h1>
                <p className="text-[11px] text-sky-100 font-medium">
                  Smarter Labs. Better Results.
                </p>
              </div>
            </div>
            <span className="text-[10px] font-bold px-2 py-1 rounded-full bg-white/15 border border-white/25 text-white shrink-0">
              GMP LIMS
            </span>
          </div>

          <div className="relative z-10 mt-4 flex flex-wrap gap-1.5">
            {['Sample Intake', 'Assignment', 'Docs', 'Testing', 'CoA'].map((tag) => (
              <span
                key={tag}
                className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white/15 border border-white/20 text-white/95"
              >
                {tag}
              </span>
            ))}
          </div>
        </div>

        {/* Full-Width Mobile Login Form Area (Zero Left/Right Card Squeeze) */}
        <div className="w-full flex-1 bg-white -mt-3 rounded-t-3xl relative z-20 px-5 sm:px-8 pt-6 pb-14 flex flex-col items-center justify-center">
          <div className="w-full max-w-[440px] flex flex-col items-center">
            <div className="text-center">
              <p className="text-sm font-bold text-[#004098]">Welcome to</p>
              <h2 className="text-2xl font-extrabold tracking-tight">
                <span className="text-[#004098]">Citi Pharma </span>
                <span className="text-[#169C46]">LIMS</span>
              </h2>
            </div>

            <LoginCardForm
              idPrefix="mobile"
              identifier={identifier}
              password={password}
              showPassword={showPassword}
              errorMessage={errorMessage}
              isSubmitting={isSubmitting}
              onIdentifierChange={handleIdentifierChange}
              onPasswordChange={handlePasswordChange}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onClearError={() => setErrorMessage(null)}
              onSubmit={handleSubmit}
            />
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* 4. QUICK DEMO ACCOUNTS HELPER (All Roles 1-Click Login)             */}
      {/* =================================================================== */}
      <div className="fixed bottom-3 right-3 z-50 max-w-[calc(100vw-24px)]">
        {!showQuickDemo ? (
          <button
            type="button"
            onClick={() => setShowQuickDemo(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900/90 hover:bg-slate-900 text-white text-[11px] font-bold shadow-lg backdrop-blur-md border border-slate-700 hover:scale-105 transition-all cursor-pointer"
          >
            <Sparkles className="h-3 w-3 text-amber-400" />
            <span>Demo Logins</span>
          </button>
        ) : (
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 p-3.5 w-72 max-w-[calc(100vw-24px)]">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                Quick 1-Click Login
              </span>
              <button
                type="button"
                onClick={() => setShowQuickDemo(false)}
                className="text-slate-400 hover:text-slate-600 p-0.5 cursor-pointer"
                aria-label="Close demo logins"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 mt-2 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setQuickDemoTab('click1')}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  quickDemoTab === 'click1'
                    ? 'bg-white text-[#0B3D91] shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                General
              </button>
              <button
                type="button"
                onClick={() => setQuickDemoTab('click2')}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  quickDemoTab === 'click2'
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Penicillin
              </button>
              <button
                type="button"
                onClick={() => setQuickDemoTab('click3')}
                className={`py-1 px-2 rounded-lg text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  quickDemoTab === 'click3'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Ceph
              </button>
            </div>
            <div className="space-y-1.5 mt-2 max-h-60 overflow-y-auto">
              {(quickDemoTab === 'click1'
                ? quickLoginLists.click1
                : quickDemoTab === 'click2'
                ? quickLoginLists.click2
                : quickLoginLists.click3
              ).map((acc) => (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => handleDirectLogin(acc.id, acc.pass)}
                  className={`w-full text-left p-2 rounded-xl border text-xs flex items-center justify-between transition-all hover:shadow-xs cursor-pointer ${acc.color}`}
                >
                  <div>
                    <div className="font-bold leading-tight">{acc.name}</div>
                    <div className="text-[10px] opacity-80">{acc.role}</div>
                  </div>
                  <span className="text-[10px] font-mono bg-white/80 px-1.5 py-0.5 rounded border border-slate-200 font-bold">
                    @{acc.id}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
