'use client';

import React, { useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { hasPermission } from '@/lib/rbac';
import { useAuth } from '@/context/AuthContext';
import { samplingService, SamplingFilters } from '@/services/sampling.service';
import { useDebounce } from '@/hooks/useDebounce';
import { Sample, SampleType, Priority, SampleStatus, SAMPLE_STAGES, SEMI_BASE_STAGES, FORMULATION_STAGES, LabSection, getSampleSection, getUserLabAccess, isSamplePriorityAlert, getRoutineEscalationInfo } from '@/types/lims';
import { StatusBadge, Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { TablePagination } from '@/components/ui/TablePagination';
import { NewSampleModal } from '@/components/samples/NewSampleModal';
import { EditSampleModal } from '@/components/samples/EditSampleModal';
import { PrintSampleModal } from '@/components/samples/PrintSampleModal';
import { SubmitSampleModal } from '@/components/samples/SubmitSampleModal';
import { QrScannerModal, ScannedSampleData } from '@/components/samples/QrScannerModal';
import { SampleRoutingChitModal, SampleRoutingChitData } from '@/components/samples/SampleRoutingChitModal';
import { SampleQrLabelModal } from '@/components/samples/SampleQrLabelModal';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { formatDateTime } from '@/lib/date';
import { cn, formatCompactCount } from '@/lib/utils';
import {
  FlaskConical,
  Microscope,
  ShieldAlert,
  PlusCircle,
  Search,
  Filter,
  QrCode,
  ArrowRight,
  UserCheck,
  Building,
  CheckCircle2,
  AlertTriangle,
  History,
  X,
  Layers,
  Sparkles,
  MapPin,
  Clock,
  ShieldCheck,
  Eye,
  Edit3,
  Printer,
  Send,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Calendar,
  Tag,
  Hash,
  FileText,
  User,
  Lock,
  Users,
} from 'lucide-react';

const LAB_TABS = [
  {
    id: 'general',
    legacyIds: ['gen', 'gl'],
    key: 'GENERAL' as const,
    name: 'General Lab',
    shortLabel: 'General Lab',
    heading: 'Sampling / General Lab',
    icon: FlaskConical,
  },
  {
    id: 'penicillin',
    legacyIds: ['pen', 'pl'],
    key: 'PENICILLIN' as const,
    name: 'Penicillin Lab',
    shortLabel: 'Penicillin Lab',
    heading: 'Sampling / Penicillin Lab',
    icon: FlaskConical,
  },
  {
    id: 'cephalosporin',
    legacyIds: ['ceph', 'cp', 'saf', 'sef'],
    key: 'CEPHALOSPORIN' as const,
    name: 'Cephalosporin Lab',
    shortLabel: 'Cephalosporin Lab',
    heading: 'Sampling / Cephalosporin Lab',
    icon: FlaskConical,
  },
];

// Helper function: Strictly isolates samples to ensure only records belonging to the active lab are displayed
function isSampleInLab(s: Sample, labKey: 'GENERAL' | 'PENICILLIN' | 'CEPHALOSPORIN'): boolean {
  const labType = (s.laboratoryType || (typeof s.laboratory === 'string' ? s.laboratory : '')).toString().toUpperCase();
  const labName = ((s.laboratory as any)?.name || (s.laboratory as any)?.code || '').toString().toUpperCase();
  const code = (s.sampleCode || s.sampleId || s.accessionNo || '').toString().toUpperCase();

  if (labKey === 'GENERAL') {
    return (
      labType === 'GENERAL' ||
      labName === 'GENERAL' ||
      labName === 'GL' ||
      code.includes('GEN') ||
      code.startsWith('GL/') ||
      code.includes('/GL/')
    );
  }
  if (labKey === 'PENICILLIN') {
    return (
      labType === 'PENICILLIN' ||
      labName.includes('PEN') ||
      code.includes('PEN') ||
      code.startsWith('PEN/') ||
      code.includes('/PEN/')
    );
  }
  if (labKey === 'CEPHALOSPORIN') {
    return (
      labType === 'CEPHALOSPORIN' ||
      labType === 'SAF' ||
      labName.includes('CEPH') ||
      labName.includes('SAF') ||
      code.includes('CEP') ||
      code.startsWith('CEPH/') ||
      code.includes('/CEPH/')
    );
  }
  return false;
}

function SamplesPageInner() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Permissions check: Strict RBAC — HOD has strictly Read-Only access across all records
  const isHOD = user?.role === 'ADMIN' || (user?.role as string) === 'HOD';
  const canEdit = !isHOD && user?.role === 'SUPER_ADMIN';

  // 3-Laboratory System: General Lab, Penicillin Lab, Cephalosporin Lab
  const userLabAccess = useMemo(() => getUserLabAccess(user), [user]);
  const isRestrictedToLab = userLabAccess !== 'ALL';
  const authorizedLabId =
    userLabAccess === 'PENICILLIN'
      ? 'penicillin'
      : userLabAccess === 'CEPHALOSPORIN'
        ? 'cephalosporin'
        : 'general';

  const rawLabParam = searchParams.get('lab')?.toLowerCase();
  const labParam = isRestrictedToLab ? authorizedLabId : (rawLabParam || 'general');
  const isAllLabs = false;

  const activeLab = useMemo(() => {
    const found = LAB_TABS.find(
      (l) => l.id === labParam || l.legacyIds.includes(labParam) || l.key.toLowerCase() === labParam
    );
    return found || LAB_TABS[0];
  }, [labParam]);

  // Intercept unauthorized lab navigation via URL query parameters
  React.useEffect(() => {
    if (isRestrictedToLab) {
      const currentInUrl = searchParams.get('lab')?.toLowerCase();
      if (currentInUrl && currentInUrl !== authorizedLabId) {
        const params = new URLSearchParams(searchParams.toString());
        params.set('lab', authorizedLabId);
        router.replace(`/samples?${params.toString()}`);
      }
    }
  }, [isRestrictedToLab, authorizedLabId, searchParams, router]);

  // Active laboratory subsection: 'all' | 'semi-base' | 'formulation' (defaults to 'all' to show all samples for selected lab)
  const sectionParam = searchParams.get('section')?.toLowerCase();
  const activeSection: 'all' | 'semi-base' | 'formulation' =
    sectionParam === 'semi-base'
      ? 'semi-base'
      : sectionParam === 'formulation'
        ? 'formulation'
        : 'all';

  const selectSection = (section: 'all' | 'semi-base' | 'formulation') => {
    const params = new URLSearchParams(searchParams.toString());
    if (section === 'all') {
      params.delete('section');
    } else {
      params.set('section', section);
    }
    setPage(1);
    router.push(`/samples?${params.toString()}`);
  };

  // Dedicated Search & Filter states as per specification:
  // 1. Search by Sample ID
  // 2. Search by nomenclature
  // 3. Search by batch/lot number
  // 4. Filter by date range (startDate, endDate)
  // 5. Filter by stage/type
  // 6. Pagination & Sorting & Granular Search Filters
  const [sampleIdSearch, setSampleIdSearch] = useState('');
  const [nomenclatureSearch, setNomenclatureSearch] = useState('');
  const [batchSearch, setBatchSearch] = useState('');
  const [mfgDateFilter, setMfgDateFilter] = useState('');
  const [expDateFilter, setExpDateFilter] = useState('');
  const [startDateInput, setStartDateInput] = useState('');
  const [endDateInput, setEndDateInput] = useState('');
  const [startDateFilter, setStartDateFilter] = useState('');
  const [endDateFilter, setEndDateFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [isTodayFilterActive, setIsTodayFilterActive] = useState(false);
  const [selectedMonthFilter, setSelectedMonthFilter] = useState('');
  const [isMonthDropdownOpen, setIsMonthDropdownOpen] = useState(false);
  const monthDropdownRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!isMonthDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (monthDropdownRef.current && !monthDropdownRef.current.contains(e.target as Node)) {
        setIsMonthDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isMonthDropdownOpen]);

  // Format numeric input as dd/mm/yyyy and convert valid dates to YYYY-MM-DD for API
  const handleDateFilterInput = (
    raw: string,
    setDisplay: (v: string) => void,
    setIso: (v: string) => void
  ) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    let formatted = digits;
    if (digits.length > 4) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
    } else if (digits.length > 2) {
      formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
    }
    setDisplay(formatted);
    setIsTodayFilterActive(false);
    setSelectedMonthFilter('');
    if (digits.length === 8) {
      const dd = Number(digits.slice(0, 2));
      const mm = Number(digits.slice(2, 4));
      const yyyy = Number(digits.slice(4, 8));
      const candidate = new Date(yyyy, mm - 1, dd);
      if (
        candidate.getFullYear() === yyyy &&
        candidate.getMonth() === mm - 1 &&
        candidate.getDate() === dd
      ) {
        setIso(`${digits.slice(4, 8)}-${digits.slice(2, 4)}-${digits.slice(0, 2)}`);
        setPage(1);
      } else {
        setIso('');
      }
    } else {
      setIso('');
      if (digits.length === 0) setPage(1);
    }
    setPage(1);
  };

  // Pagination & Sorting state
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Debounced search terms for smooth server queries
  const debouncedSampleId = useDebounce(sampleIdSearch, 300);
  const debouncedNomenclature = useDebounce(nomenclatureSearch, 300);
  const debouncedBatch = useDebounce(batchSearch, 300);
  const debouncedMfg = useDebounce(mfgDateFilter, 300);
  const debouncedExp = useDebounce(expDateFilter, 300);

  // Modals state
  const [isAccessionModalOpen, setIsAccessionModalOpen] = useState(false);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [editingSample, setEditingSample] = useState<Sample | null>(null);
  const [printingSample, setPrintingSample] = useState<Sample | null>(null);
  const [submittingSample, setSubmittingSample] = useState<Sample | null>(null);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [chitSample, setChitSample] = useState<Sample | null>(null);
  const [qrLabelSample, setQrLabelSample] = useState<Sample | null>(null);

  const handleScanSample = (data: ScannedSampleData) => {
    const code = data.sampleCode || data.barcode;
    if (code) {
      setSelectedSampleId(code);
      setSampleIdSearch(code);
    }
  };

  // Auto-open sample dossier if sampleId is present in URL (e.g. redirected from Dashboard Pending Samples)
  const querySampleParam = searchParams.get('sampleId') || searchParams.get('id') || searchParams.get('sample');
  const queryStatusParam = searchParams.get('status');

  React.useEffect(() => {
    if (querySampleParam) {
      const trimmed = querySampleParam.trim();
      setSelectedSampleId(trimmed);
    }
  }, [querySampleParam]);

  React.useEffect(() => {
    if (queryStatusParam) {
      setStatusFilter(queryStatusParam.toUpperCase());
    }
  }, [queryStatusParam]);

  const handleCloseDetailModal = () => {
    setSelectedSampleId(null);
    if (searchParams.has('sampleId') || searchParams.has('id') || searchParams.has('sample')) {
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.delete('sampleId');
      nextParams.delete('id');
      nextParams.delete('sample');
      const newQuery = nextParams.toString();
      router.replace(newQuery ? `/samples?${newQuery}` : '/samples');
    }
  };

  // Switch laboratory function
  const selectLaboratory = (labId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('lab', labId);
    params.delete('section'); // Show all samples of selected lab
    setPage(1); // Reset to page 1 on lab switch
    router.push(`/samples?${params.toString()}`);
  };

  // Reset all filters
  const handleResetFilters = () => {
    setSampleIdSearch('');
    setNomenclatureSearch('');
    setBatchSearch('');
    setMfgDateFilter('');
    setExpDateFilter('');
    setStartDateInput('');
    setEndDateInput('');
    setStartDateFilter('');
    setEndDateFilter('');
    setStageFilter('');
    setStatusFilter('');
    setIsTodayFilterActive(false);
    setSelectedMonthFilter('');
    setIsMonthDropdownOpen(false);
    setPage(1);
  };

  const hasActiveFilters = Boolean(
    sampleIdSearch ||
    nomenclatureSearch ||
    batchSearch ||
    mfgDateFilter ||
    expDateFilter ||
    startDateInput ||
    endDateInput ||
    startDateFilter ||
    endDateFilter ||
    stageFilter ||
    statusFilter ||
    isTodayFilterActive ||
    selectedMonthFilter
  );

  // Fetch live sample metrics (with count by laboratory)
  const { data: metrics } = useQuery({
    queryKey: ['sampling-metrics'],
    queryFn: () => samplingService.getMetrics(),
  });

  // Today (00:00 local) & Current month operational count scopes
  const { todayStartISO, currentMonthStartISO, currentMonthLabel } = useMemo(() => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return {
      todayStartISO: `${yyyy}-${mm}-${dd}`,
      currentMonthStartISO: `${yyyy}-${mm}-01`,
      currentMonthLabel: now.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    };
  }, []);

  const { data: allLabCountData } = useQuery({
    queryKey: ['samples-count-all', isAllLabs ? 'all' : activeLab.key],
    queryFn: () =>
      samplingService.getAll({
        laboratory: isAllLabs ? undefined : activeLab.key,
        limit: 1,
      }),
  });

  const { data: allLabTodayCountData } = useQuery({
    queryKey: ['samples-count-today', isAllLabs ? 'all' : activeLab.key, todayStartISO],
    queryFn: () =>
      samplingService.getAll({
        laboratory: isAllLabs ? undefined : activeLab.key,
        startDate: todayStartISO,
        limit: 1,
      }),
  });

  const { data: allLabMonthCountData } = useQuery({
    queryKey: ['samples-count-month', isAllLabs ? 'all' : activeLab.key, currentMonthStartISO],
    queryFn: () =>
      samplingService.getAll({
        laboratory: isAllLabs ? undefined : activeLab.key,
        startDate: currentMonthStartISO,
        limit: 1,
      }),
  });

  const { data: monthlyCountsData } = useQuery({
    queryKey: ['samples-monthly-counts', isAllLabs ? 'all' : activeLab.key],
    queryFn: () => samplingService.getMonthlyCounts(isAllLabs ? undefined : activeLab.key),
  });

  const monthOptions = useMemo(() => {
    const countsMap = monthlyCountsData?.months || {};
    const currentYear = new Date().getFullYear();
    const keysSet = new Set<string>();
    for (let m = 12; m >= 1; m--) {
      keysSet.add(`${currentYear}-${String(m).padStart(2, '0')}`);
    }
    Object.keys(countsMap).forEach((k) => {
      if (/^\d{4}-\d{2}$/.test(k)) keysSet.add(k);
    });
    return Array.from(keysSet)
      .sort((a, b) => b.localeCompare(a))
      .map((key) => {
        const [yStr, mStr] = key.split('-');
        const dt = new Date(Number(yStr), Number(mStr) - 1, 1);
        const label = dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
        return {
          key,
          label,
          count: countsMap[key] ?? 0,
        };
      });
  }, [monthlyCountsData]);

  const { data: semiBaseCountData } = useQuery({
    queryKey: ['samples-count-sb', isAllLabs ? 'all' : activeLab.key],
    queryFn: () =>
      samplingService.getAll({
        laboratory: isAllLabs ? undefined : activeLab.key,
        section: 'semi-base',
        limit: 1,
      }),
  });

  const { data: formulationCountData } = useQuery({
    queryKey: ['samples-count-fm', isAllLabs ? 'all' : activeLab.key],
    queryFn: () =>
      samplingService.getAll({
        laboratory: isAllLabs ? undefined : activeLab.key,
        section: 'formulation',
        limit: 1,
      }),
  });

  const semiBaseCount = semiBaseCountData?.meta?.total ?? 0;
  const formulationCount = formulationCountData?.meta?.total ?? 0;
  const allLabCount = allLabCountData?.meta?.total ?? (semiBaseCount + formulationCount);
  const allLabTodayCount = allLabTodayCountData?.meta?.total ?? 0;
  const allLabMonthCount = allLabMonthCountData?.meta?.total ?? 0;

  const effectiveDateRange = useMemo(() => {
    if (isTodayFilterActive) {
      return { startDate: todayStartISO, endDate: todayStartISO };
    }
    if (selectedMonthFilter && /^\d{4}-\d{2}$/.test(selectedMonthFilter)) {
      const [yStr, mStr] = selectedMonthFilter.split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      const lastDay = new Date(y, m, 0).getDate();
      return {
        startDate: `${yStr}-${mStr}-01`,
        endDate: `${yStr}-${mStr}-${String(lastDay).padStart(2, '0')}`,
      };
    }
    return {
      startDate: startDateFilter || undefined,
      endDate: endDateFilter || undefined,
    };
  }, [isTodayFilterActive, todayStartISO, selectedMonthFilter, startDateFilter, endDateFilter]);

  // Query laboratory records with server-side filtering, sorting, and pagination
  const queryFilters: SamplingFilters = useMemo(
    () => ({
      laboratory: isAllLabs ? undefined : activeLab.key,
      section: isAllLabs || activeSection === 'all' ? undefined : (activeSection as any),
      sampleId: debouncedSampleId.trim() || undefined,
      nomenclature: debouncedNomenclature.trim() || undefined,
      batchNumber: debouncedBatch.trim() || undefined,
      mfgDate: debouncedMfg.trim() || undefined,
      expDate: debouncedExp.trim() || undefined,
      startDate: effectiveDateRange.startDate,
      endDate: effectiveDateRange.endDate,
      sampleType: stageFilter || undefined,
      status: statusFilter || undefined,
      page,
      limit,
      sortBy,
      sortOrder,
    }),
    [
      isAllLabs,
      activeLab.key,
      activeSection,
      debouncedSampleId,
      debouncedNomenclature,
      debouncedBatch,
      debouncedMfg,
      debouncedExp,
      effectiveDateRange.startDate,
      effectiveDateRange.endDate,
      stageFilter,
      statusFilter,
      page,
      limit,
      sortBy,
      sortOrder,
    ]
  );

  const [apiErrorToast, setApiErrorToast] = useState<string | null>(null);

  const {
    data: responseData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['samples-paginated', queryFilters],
    queryFn: async () => {
      try {
        const res = await samplingService.getAll(queryFilters);
        setApiErrorToast(null);
        return res;
      } catch (err: any) {
        const msg = err?.message || 'Failed to load sampling records';
        setApiErrorToast(msg);
        throw err instanceof Error ? err : new Error(msg);
      }
    },
    retry: 1,
  });

  // Live query for active Urgent & STAT Priority samples (1 Hr - 2 Days SLA)
  const { data: urgentAlertsResponse } = useQuery({
    queryKey: ['active-expedited-urgent-samples', isAllLabs ? 'all' : activeLab.key],
    queryFn: () =>
      samplingService.getAll({
        priority: 'STAT,URGENT',
        laboratory: isAllLabs ? undefined : activeLab.key,
        limit: 100,
      }),
    refetchInterval: 5000,
  });

  const allUrgentSamples: Sample[] = useMemo(() => {
    if (!urgentAlertsResponse) return [];
    const list: Sample[] = Array.isArray(urgentAlertsResponse)
      ? urgentAlertsResponse
      : (urgentAlertsResponse as any).data || [];
    return list.filter(
      (s: Sample) =>
        isSamplePriorityAlert(s) &&
        isSampleInLab(s, activeLab.key)
    );
  }, [urgentAlertsResponse, activeLab.key]);

  // Section-specific urgent sample distribution
  const semiBaseUrgentSamples: Sample[] = useMemo(() => {
    return allUrgentSamples.filter((s) => getSampleSection(s) === 'semi-base');
  }, [allUrgentSamples]);

  const formulationUrgentSamples: Sample[] = useMemo(() => {
    return allUrgentSamples.filter((s) => getSampleSection(s) === 'formulation');
  }, [allUrgentSamples]);

  // Active section urgent samples (matches whether All, Semi Basics or Formulation is selected)
  const urgentSamples: Sample[] = useMemo(() => {
    if (activeSection === 'semi-base') return semiBaseUrgentSamples;
    if (activeSection === 'formulation') return formulationUrgentSamples;
    return allUrgentSamples;
  }, [activeSection, semiBaseUrgentSamples, formulationUrgentSamples, allUrgentSamples]);

  // Extract samples array and strictly filter by active laboratory, section, and live search fields
  const samplesList: Sample[] = useMemo(() => {
    let raw: Sample[] = [];
    if (responseData) {
      if (Array.isArray(responseData)) raw = responseData;
      else if (Array.isArray((responseData as any).data)) raw = (responseData as any).data;
    }
    return raw.filter((s: Sample) => {
      // 1. Strict Laboratory Isolation: only show samples of the active laboratory
      if (!isSampleInLab(s, activeLab.key)) {
        return false;
      }
      // 2. Section filter: if 'semi-base' or 'formulation', filter accordingly; if 'all', show all samples of this lab
      if (activeSection === 'semi-base' || activeSection === 'formulation') {
        if (getSampleSection(s) !== activeSection) return false;
      }

      // 3. Live Batch Number Search
      if (batchSearch) {
        const q = batchSearch.trim().toLowerCase();
        const lot = (s.lotNumber || s.batchLotNumber || '').toLowerCase();
        if (!lot.includes(q)) return false;
      }

      // 4. Live Sample ID / Accession No Search
      if (sampleIdSearch) {
        const q = sampleIdSearch.trim().toLowerCase();
        const matchesId =
          (s.sampleCode || '').toLowerCase().includes(q) ||
          (s.sampleId || '').toLowerCase().includes(q) ||
          (s.accessionNo || '').toLowerCase().includes(q) ||
          (s.recordNumber || '').toLowerCase().includes(q);
        if (!matchesId) return false;
      }

      // 5. Live Nomenclature Search
      if (nomenclatureSearch) {
        const q = nomenclatureSearch.trim().toLowerCase();
        const nom = (s.nomenclature || s.materialName || '').toLowerCase();
        if (!nom.includes(q)) return false;
      }

      // 7. Category Dropdown Filter
      if (stageFilter) {
        const q = stageFilter.trim().toLowerCase();
        const cat = (s.stageType || s.sampleType || '').toLowerCase();
        if (!cat.includes(q)) return false;
      }

      // 8. Live MFG Date Search / Filter
      if (mfgDateFilter) {
        const q = mfgDateFilter.trim().toLowerCase();
        const mfg = (s.mfgDate || s.manufacturingDate || '').toString().toLowerCase();
        if (!mfg.includes(q)) return false;
      }

      // 9. Live EXP Date Search / Filter
      if (expDateFilter) {
        const q = expDateFilter.trim().toLowerCase();
        const exp = (s.expDate || s.expiryDate || '').toString().toLowerCase();
        if (!exp.includes(q)) return false;
      }

      // 10. Live Status Filter
      if (statusFilter) {
        if (s.status?.toUpperCase() !== statusFilter.toUpperCase()) return false;
      }

      // 11. Strict Sampling Date Range Filter (From Date / To Date inclusive)
      if (effectiveDateRange.startDate || effectiveDateRange.endDate) {
        const rawSampleDate = s.samplingDate || s.sampledAt || s.createdAt;
        if (!rawSampleDate) return false;
        const sampleDt = new Date(rawSampleDate);
        if (isNaN(sampleDt.getTime())) return false;

        const parseIsoBoundary = (iso: string, endOfDay: boolean): Date | null => {
          const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
          if (!m) return null;
          return endOfDay
            ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59, 999)
            : new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 0, 0, 0, 0);
        };

        if (effectiveDateRange.startDate) {
          const startDt = parseIsoBoundary(effectiveDateRange.startDate, false);
          if (startDt && sampleDt.getTime() < startDt.getTime()) return false;
        }
        if (effectiveDateRange.endDate) {
          const endDt = parseIsoBoundary(effectiveDateRange.endDate, true);
          if (endDt && sampleDt.getTime() > endDt.getTime()) return false;
        }
      }

      return true;
    });
  }, [
    responseData,
    activeLab.key,
    activeSection,
    batchSearch,
    sampleIdSearch,
    nomenclatureSearch,
    stageFilter,
    mfgDateFilter,
    expDateFilter,
    statusFilter,
    effectiveDateRange.startDate,
    effectiveDateRange.endDate,
    stageFilter,
    mfgDateFilter,
    expDateFilter,
    statusFilter,
  ]);

  const meta = useMemo(() => {
    if (responseData && 'meta' in (responseData as any)) {
      return (responseData as any).meta;
    }
    return {
      total: samplesList.length,
      page,
      limit,
      totalPages: Math.ceil(samplesList.length / limit) || 1,
    };
  }, [responseData, samplesList.length, page, limit]);

  // Load single sample detail if selected
  const {
    data: sampleDetail,
    isLoading: isDetailLoading,
    isError: isDetailError,
    error: detailError,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ['sample', selectedSampleId],
    queryFn: async () => {
      if (!selectedSampleId) return null;
      try {
        return await samplingService.getById(selectedSampleId);
      } catch (err: any) {
        const msg = err?.message || 'Failed to load sample details';
        setApiErrorToast(msg);
        throw err instanceof Error ? err : new Error(msg);
      }
    },
    enabled: !!selectedSampleId,
    retry: 1,
  });

  const fallbackSampleFromList = useMemo(() => {
    if (!selectedSampleId) return null;
    const trimmed = selectedSampleId.trim().toLowerCase();
    const allFetched: Sample[] = [];
    if (responseData) {
      if (Array.isArray(responseData)) allFetched.push(...responseData);
      else if (Array.isArray((responseData as any).data)) allFetched.push(...(responseData as any).data);
    }
    return (
      allFetched.find(
        (s) =>
          s.id?.toLowerCase() === trimmed ||
          s.sampleCode?.toLowerCase() === trimmed ||
          s.sampleId?.toLowerCase() === trimmed ||
          s.accessionNo?.toLowerCase() === trimmed
      ) || null
    );
  }, [selectedSampleId, responseData]);

  const activeDossier = (sampleDetail || fallbackSampleFromList) as any;

  // Status transition mutation with 21 CFR Part 11 electronic reason
  const updateStatusMutation = useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: string; reason: string }) =>
      samplingService.update(id, { status, reasonForChange: reason }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['samples-paginated'] });
      queryClient.invalidateQueries({ queryKey: ['sample', selectedSampleId] });
      queryClient.invalidateQueries({ queryKey: ['sampling-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
    },
  });

  // Compute live lab counts from metrics API
  const labCounts = useMemo(() => {
    const total = metrics?.total ?? 0;
    return {
      general: total,
      total,
    };
  }, [metrics]);

  // Handle column header sorting
  const handleSort = (columnKey: string) => {
    if (sortBy === columnKey) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(columnKey);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const renderSortIcon = (columnKey: string) => {
    if (sortBy !== columnKey) {
      return <ArrowUpDown className="h-3 w-3 text-slate-300 group-hover:text-slate-500 transition-colors" />;
    }
    return sortOrder === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-teal-600 font-bold" />
    ) : (
      <ArrowDown className="h-3 w-3 text-teal-600 font-bold" />
    );
  };

  return (
    <RoleRouteGuard
      allowedRoles={[
        'SUPER_ADMIN',
        'ADMIN',
        'HOD',
        'MANAGER',
        'QC_MANAGER' as any,
        'DEPUTY_MANAGER',
        'ASSISTANT_MANAGER',
        'SHIFT_INCHARGE',
        'SAMPLE_INTAKE' as any,
        'SAMPLE_REGISTRATION' as any,
        'SAMPLE_REGISTRATION_ANALYST' as any,
        'REGISTRATION_ANALYST' as any,
        'LAB_TECHNICIAN',
      ]}
      moduleName="Sample Registration & Accessioning"
    >
      <div className="space-y-2 font-sans w-full max-w-full min-w-0">
        {/* Clear API Error Toast */}
        {apiErrorToast && (
          <div className="fixed top-4 right-4 z-50 max-w-md bg-rose-600 text-white px-4 py-3 rounded-xl shadow-lg border border-rose-700 flex items-start gap-3 text-xs">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-100" />
            <div className="flex-1 min-w-0">
              <p className="font-bold">Samples Request Failed</p>
              <p className="text-rose-100 mt-0.5 break-words">{apiErrorToast}</p>
              <div className="mt-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setApiErrorToast(null);
                    refetch();
                  }}
                  className="px-2.5 py-1 rounded-md bg-white/15 hover:bg-white/25 font-bold cursor-pointer"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setApiErrorToast(null)}
                  className="px-2 py-1 rounded-md hover:bg-white/10 font-medium cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}
        {/* 1. Unified Compact Laboratory Header & Primary Actions */}
        <div className="bg-white px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-blue-500/20">
              <FlaskConical className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate leading-tight">
                {activeSection === 'all'
                  ? `${activeLab.name} — All Samples`
                  : activeSection === 'semi-base'
                    ? `${activeLab.name} — Semi Basics`
                    : `${activeLab.name} — Formulation`}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
            {/* Interactive Today Toggle Pill */}
            <button
              type="button"
              onClick={() => {
                setIsTodayFilterActive((prev) => !prev);
                setSelectedMonthFilter('');
                setIsMonthDropdownOpen(false);
                setPage(1);
              }}
              aria-pressed={isTodayFilterActive}
              className={cn(
                'text-[11px] font-bold px-2.5 py-1.5 rounded-lg border shadow-2xs whitespace-nowrap shrink-0 transition-all cursor-pointer',
                isTodayFilterActive
                  ? 'bg-blue-50 text-blue-800 border-blue-500 ring-1 ring-blue-500/20'
                  : 'bg-slate-50 text-slate-700 border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/40'
              )}
              title={
                isTodayFilterActive
                  ? 'Click to clear Today filter'
                  : `Filter table to today's ${allLabTodayCount.toLocaleString('en-US')} samples`
              }
            >
              Today: {formatCompactCount(allLabTodayCount)} {allLabTodayCount === 1 ? 'Sample' : 'Samples'}
            </button>

            {/* Interactive Month Selector Dropdown Pill */}
            {(() => {
              const selectedMonthOpt = selectedMonthFilter
                ? monthOptions.find((m) => m.key === selectedMonthFilter)
                : null;
              const activeMonthLabel = selectedMonthOpt ? selectedMonthOpt.label : currentMonthLabel;
              const activeMonthCount = selectedMonthOpt ? selectedMonthOpt.count : allLabMonthCount;
              return (
                <div className="relative" ref={monthDropdownRef}>
                  <button
                    type="button"
                    onClick={() => setIsMonthDropdownOpen((prev) => !prev)}
                    aria-expanded={isMonthDropdownOpen}
                    className={cn(
                      'text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all cursor-pointer',
                      selectedMonthFilter
                        ? 'bg-blue-50 text-blue-800 border-blue-500 ring-1 ring-blue-500/20 font-bold'
                        : 'bg-slate-100/80 text-slate-700 border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/40'
                    )}
                    title={`${activeMonthCount.toLocaleString('en-US')} samples in ${activeMonthLabel}`}
                  >
                    <span>
                      {activeMonthLabel}: {formatCompactCount(activeMonthCount)}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-3 w-3 transition-transform',
                        isMonthDropdownOpen && 'rotate-180'
                      )}
                    />
                  </button>

                  {isMonthDropdownOpen && (
                    <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-xl py-1 z-50 max-h-64 overflow-y-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMonthFilter('');
                          setIsTodayFilterActive(false);
                          setIsMonthDropdownOpen(false);
                          setPage(1);
                        }}
                        className={cn(
                          'w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer',
                          !selectedMonthFilter ? 'font-bold text-blue-700 bg-blue-50/50' : 'text-slate-700 font-medium'
                        )}
                      >
                        <span>All Time (Clear Month)</span>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      {monthOptions.map((opt) => {
                        const isSel = selectedMonthFilter === opt.key;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => {
                              setSelectedMonthFilter(opt.key);
                              setIsTodayFilterActive(false);
                              setIsMonthDropdownOpen(false);
                              setPage(1);
                            }}
                            className={cn(
                              'w-full px-3 py-1.5 text-left text-xs flex items-center justify-between hover:bg-slate-50 transition-colors cursor-pointer',
                              isSel ? 'font-bold text-blue-700 bg-blue-50/60' : 'text-slate-700'
                            )}
                          >
                            <span>{opt.label}</span>
                            <span
                              className={cn(
                                'font-mono text-[11px] px-1.5 py-0.5 rounded',
                                isSel ? 'bg-blue-100 text-blue-800 font-bold' : 'bg-slate-100 text-slate-600'
                              )}
                            >
                              {formatCompactCount(opt.count)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {hasPermission(user, 'samples.create') && (
              <Button
                onClick={() => setIsAccessionModalOpen(true)}
                variant="primary"
                size="sm"
                className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs px-3 py-1.5 h-auto rounded-lg shadow-xs inline-flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
              >
                <PlusCircle className="h-3.5 w-3.5 text-white" />
                <span>Add New Sample</span>
              </Button>
            )}
          </div>
        </div>

        {/* 2. Compact Section Tabs: All Samples, Semi Basics, Formulation */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            {
              key: 'all' as const,
              label: `All ${activeLab.name}`,
              icon: FlaskConical,
              count: allLabCount,
              countTitle: `${allLabCount.toLocaleString('en-US')} Total Samples`,
              urgentCount: allUrgentSamples.length,
              urgentTitle: `${allUrgentSamples.length.toLocaleString('en-US')} Total Urgent Samples`,
              inactiveBadgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            },
            {
              key: 'semi-base' as const,
              label: 'Semi Basics',
              icon: Layers,
              count: semiBaseCount,
              countTitle: `${semiBaseCount.toLocaleString('en-US')} Total Semi Basics Samples`,
              urgentCount: semiBaseUrgentSamples.length,
              urgentTitle: `${semiBaseUrgentSamples.length.toLocaleString('en-US')} Total Urgent Semi Basics Samples`,
              inactiveBadgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            },
            {
              key: 'formulation' as const,
              label: 'Formulation',
              icon: Sparkles,
              count: formulationCount,
              countTitle: `${formulationCount.toLocaleString('en-US')} Total Formulation Samples`,
              urgentCount: formulationUrgentSamples.length,
              urgentTitle: `${formulationUrgentSamples.length.toLocaleString('en-US')} Total Urgent Formulation Samples`,
              inactiveBadgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
            },
          ].map((tab) => {
            const TabIcon = tab.icon;
            const isTabActive = activeSection === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => selectSection(tab.key)}
                className={cn(
                  'group flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left transition-all duration-150 border cursor-pointer min-w-0',
                  isTabActive
                    ? 'bg-gradient-to-r from-[#0B3D91] to-[#0066FF] border-[#0052CC] text-white shadow-md shadow-blue-600/20'
                    : 'bg-white hover:bg-slate-50 border-slate-200 hover:border-blue-300 text-slate-900'
                )}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={cn(
                      'h-7 w-7 rounded-lg flex items-center justify-center shrink-0 transition-colors',
                      isTabActive
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-600'
                    )}
                  >
                    <TabIcon className="h-3.5 w-3.5" />
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span
                      className={cn(
                        'text-xs font-bold truncate',
                        isTabActive ? 'text-white' : 'text-slate-900'
                      )}
                    >
                      {tab.label}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap',
                        isTabActive
                          ? 'bg-white/20 text-white border-white/30'
                          : tab.inactiveBadgeClass
                      )}
                      title={tab.countTitle}
                    >
                      {formatCompactCount(tab.count)}
                    </span>
                    {tab.urgentCount > 0 && (
                      <span
                        className={cn(
                          'text-[10px] font-bold px-1.5 py-0.5 rounded-full border inline-flex items-center gap-0.5 whitespace-nowrap',
                          isTabActive
                            ? 'bg-amber-400 text-amber-950 border-amber-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        )}
                        title={tab.urgentTitle}
                      >
                        <AlertTriangle
                          className={cn(
                            'h-2.5 w-2.5 shrink-0',
                            isTabActive ? 'text-amber-950' : 'text-amber-600'
                          )}
                        />
                        <span>{formatCompactCount(tab.urgentCount)} Urgent</span>
                      </span>
                    )}
                  </div>
                </div>
                {isTabActive && <CheckCircle2 className="h-4 w-4 text-white shrink-0" />}
              </button>
            );
          })}
        </div>

        {/* 3. Compact Responsive Search & Filter Toolbar */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-2xs space-y-2">
          {/* Row 1: 3 Equal Search Columns */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {/* Search by A. No. / Sample ID */}
            <div className="relative">
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                <Hash className="h-3 w-3 text-slate-400" />
                <span>A. No. / Sample ID</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="e.g. ACC-2026 or GL/F-8"
                  value={sampleIdSearch}
                  onChange={(e) => {
                    setSampleIdSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-8 pl-7 pr-7 py-1 text-[11px] rounded-lg border border-slate-200 font-mono text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
                />
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                {sampleIdSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setSampleIdSearch('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Search by Product Title */}
            <div className="relative">
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                <FileText className="h-3 w-3 text-slate-400" />
                <span>Product Title</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search product name..."
                  value={nomenclatureSearch}
                  onChange={(e) => {
                    setNomenclatureSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-8 pl-7 pr-7 py-1 text-[11px] rounded-lg border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
                />
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                {nomenclatureSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setNomenclatureSearch('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Search by Batch / Lot No. */}
            <div className="relative">
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                <Tag className="h-3 w-3 text-slate-400" />
                <span>Batch / Lot No.</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search batch or lot..."
                  value={batchSearch}
                  onChange={(e) => {
                    setBatchSearch(e.target.value);
                    setPage(1);
                  }}
                  className="w-full h-8 pl-7 pr-7 py-1 text-[11px] font-mono rounded-lg border border-slate-200 text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
                />
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3 w-3 text-slate-400" />
                {batchSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setBatchSearch('');
                      setPage(1);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Row 2: Dates, Category Preset & Clear Filters */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-1.5 border-t border-slate-100 items-end">
            {/* Sampling Start Date */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                <Calendar className="h-3 w-3 text-slate-400" />
                <span>From Date</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="dd/mm/yyyy"
                value={startDateInput}
                onChange={(e) => handleDateFilterInput(e.target.value, setStartDateInput, setStartDateFilter)}
                className="w-full h-8 px-2.5 py-1 text-[11px] font-mono rounded-lg border border-slate-200 text-slate-700 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white"
              />
            </div>

            {/* Sampling End Date */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5 flex items-center gap-1">
                <Calendar className="h-3 w-3 text-slate-400" />
                <span>To Date</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={10}
                placeholder="dd/mm/yyyy"
                value={endDateInput}
                onChange={(e) => handleDateFilterInput(e.target.value, setEndDateInput, setEndDateFilter)}
                className="w-full h-8 px-2.5 py-1 text-[11px] font-mono rounded-lg border border-slate-200 text-slate-700 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white"
              />
            </div>

            {/* Filter by Stage / Type Dropdown */}
            <div>
              <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                Category Preset
              </label>
              <select
                value={stageFilter}
                onChange={(e) => {
                  setStageFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 px-2 py-1 text-[11px] rounded-lg border border-slate-200 text-slate-700 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white font-medium"
              >
                <option value="">All Preset Categories</option>
                {(activeSection === 'semi-base'
                  ? SEMI_BASE_STAGES
                  : activeSection === 'formulation'
                    ? FORMULATION_STAGES
                    : Array.from(new Set([...SEMI_BASE_STAGES, ...FORMULATION_STAGES]))
                ).map((stg) => (
                  <option key={stg} value={stg}>
                    {stg}
                  </option>
                ))}
              </select>
            </div>

            {/* Clear Filters Action */}
            <div>
              <button
                type="button"
                disabled={!hasActiveFilters}
                onClick={handleResetFilters}
                className={cn(
                  'w-full h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap',
                  hasActiveFilters
                    ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer'
                    : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
                )}
              >
                <RotateCcw className="h-3 w-3" />
                <span>Clear Filters</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4. Sampling Records Data Table */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          {/* Table Top Bar */}
          <div className="px-3 py-1.5 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap bg-slate-50/50">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold text-xs text-slate-800">
                {isAllLabs
                  ? `All Sampling Records — ${activeSection === 'all' ? 'All' : activeSection === 'semi-base' ? 'Semi Basics' : 'Formulation'}`
                  : `${activeLab.name} — ${activeSection === 'all' ? 'All Samples' : activeSection === 'semi-base' ? 'Semi Basics' : 'Formulation'}`}
              </span>
              <span className="text-[11px] text-slate-500 font-medium">
                ({meta.total} {meta.total === 1 ? 'record' : 'records'})
              </span>
            </div>
          </div>

          {/* Scrollable Data Table Container */}
          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-100/85 text-slate-700 font-bold select-none">
                  {/* 1. A. No. */}
                  <th
                    onClick={() => handleSort('accessionNo')}
                    className="py-2 px-2.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>A. No.</span>
                      {renderSortIcon('accessionNo')}
                    </div>
                  </th>

                  {/* 2. Sample ID */}
                  <th
                    onClick={() => handleSort('sampleCode')}
                    className="py-2 px-2.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>Sample ID</span>
                      {renderSortIcon('sampleCode')}
                    </div>
                  </th>

                  {/* 3. Product Title */}
                  <th
                    onClick={() => handleSort('nomenclature')}
                    className="py-2 px-2.5 min-w-[160px] cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>Product Title</span>
                      {renderSortIcon('nomenclature')}
                    </div>
                  </th>

                  {/* 4. Batch No. / Lot No. */}
                  <th
                    onClick={() => handleSort('lotNumber')}
                    className="py-2 px-2.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>Batch / Lot No.</span>
                      {renderSortIcon('lotNumber')}
                    </div>
                  </th>

                  {/* 5. Stage / Type */}
                  <th
                    onClick={() => handleSort('sampleType')}
                    className="py-2 px-2.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>Stage / Type</span>
                      {renderSortIcon('sampleType')}
                    </div>
                  </th>

                  {/* 6. Date & Time */}
                  <th
                    onClick={() => handleSort('samplingDate')}
                    className="py-2 px-2.5 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                  >
                    <div className="flex items-center gap-1">
                      <span>Date & Time</span>
                      {renderSortIcon('samplingDate')}
                    </div>
                  </th>

                  {/* 7. Action */}
                  <th className="py-2 px-2.5 text-right whitespace-nowrap">
                    <span>Action</span>
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {/* State A: Loading State */}
                {isLoading ? (
                  Array.from({ length: 6 }).map((_, idx) => (
                    <tr key={`skeleton-${idx}`} className="animate-pulse">
                      <td className="py-3 px-2.5"><div className="h-4 bg-slate-200 rounded w-14" /></td>
                      <td className="py-3 px-2.5"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                      <td className="py-3 px-2.5"><div className="h-4 bg-slate-200 rounded w-40" /></td>
                      <td className="py-3 px-2.5"><div className="h-4 bg-slate-200 rounded w-20" /></td>
                      <td className="py-3 px-2.5"><div className="h-5 bg-slate-200 rounded-full w-20" /></td>
                      <td className="py-3 px-2.5"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                      <td className="py-3 px-2.5 text-right"><div className="h-6 bg-slate-200 rounded w-16 ml-auto" /></td>
                    </tr>
                  ))
                ) : isError ? (
                  /* State B: Error State */
                  <tr>
                    <td colSpan={7} className="py-12 px-4 text-center">
                      <div className="max-w-md mx-auto p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2">
                        <div className="flex items-center justify-center gap-2 font-bold text-sm">
                          <AlertTriangle className="h-5 w-5 text-rose-600" />
                          <span>Failed to Load Sampling Records</span>
                        </div>
                        <p className="text-xs text-rose-600">
                          {(error as any)?.message || 'An error occurred while communicating with the City Pharma LIMS API.'}
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => refetch()}
                          className="text-xs border-rose-300 text-rose-700 hover:bg-rose-100"
                        >
                          <RotateCcw className="h-3.5 w-3.5 mr-1" />
                          <span>Retry Loading</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : samplesList.length === 0 ? (
                  /* State C: Empty State */
                  <tr>
                    <td colSpan={7} className="py-14 px-4 text-center">
                      <div className="max-w-sm mx-auto space-y-3">
                        <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto shadow-2xs">
                          <FlaskConical className="h-6 w-6 text-slate-400" />
                        </div>
                        <h4 className="text-sm font-bold text-navy-950">No Sampling Records Found</h4>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          {hasActiveFilters
                            ? 'No samples match the active search criteria or filters. Try adjusting your search term, date range, or stage.'
                            : `No analytical samples have been registered for ${isAllLabs ? 'any laboratory' : activeLab.name} yet.`}
                        </p>
                        <div className="flex items-center justify-center gap-2 pt-1">
                          {hasActiveFilters ? (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={handleResetFilters}
                              className="text-xs border-slate-200 text-slate-700"
                            >
                              <RotateCcw className="h-3.5 w-3.5 mr-1" />
                              <span>Clear All Filters</span>
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => setIsAccessionModalOpen(true)}
                              className="bg-navy-900 text-white text-xs font-semibold"
                            >
                              <PlusCircle className="h-3.5 w-3.5 text-teal-400 mr-1" />
                              <span>Add New Sample</span>
                            </Button>
                          )}
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  /* State D: Clean Essential Data Rows (Full details open inside View modal) */
                  samplesList.map((sample) => {
                    const batchLotText = sample.lotNumber || sample.batch?.batchNumber || '—';
                    const routineEsc = getRoutineEscalationInfo(sample);
                    const isUrgent = sample.priority === 'URGENT' || sample.priority === 'STAT' || routineEsc.isEscalatedRoutine;

                    return (
                      <tr
                        key={sample.id}
                        onClick={() => setSelectedSampleId(sample.id)}
                        className={cn(
                          'transition-colors cursor-pointer group',
                          isUrgent
                            ? 'bg-amber-50/30 hover:bg-amber-50/65'
                            : 'odd:bg-white even:bg-slate-100/55 hover:bg-blue-50/60'
                        )}
                      >
                        {/* 1. A. No. */}
                        <td
                          className={cn(
                            'py-2 px-2.5 font-mono font-bold text-navy-950 group-hover:text-blue-700 text-xs whitespace-nowrap border-l-4',
                            isUrgent ? 'border-l-amber-400' : 'border-l-transparent'
                          )}
                        >
                          {sample.accessionNo || 'A-0001'}
                        </td>

                        {/* 2. Sample ID */}
                        <td className="py-2 px-2.5 font-mono font-bold text-teal-800 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5 flex-nowrap">
                            <span>{sample.sampleCode}</span>
                            {(sample.priority === 'URGENT' || sample.priority === 'STAT') ? (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 leading-none shrink-0">
                                Urgent
                              </span>
                            ) : routineEsc.isEscalatedRoutine ? (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 leading-none shrink-0" title={routineEsc.label}>
                                {routineEsc.daysRemaining === 0 ? 'Due Today' : `${routineEsc.daysRemaining}d Left`}
                              </span>
                            ) : null}
                          </div>
                        </td>

                        {/* 3. Product Title */}
                        <td className="py-2 px-2.5 min-w-[160px] max-w-[260px]">
                          <div className="font-semibold text-slate-900 truncate group-hover:text-navy-950 leading-tight" title={sample.nomenclature || sample.materialName}>
                            {sample.nomenclature || sample.materialName}
                          </div>
                        </td>

                        {/* 4. Batch No. / Lot No. */}
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-white/90 text-slate-800 border border-slate-200 inline-block whitespace-nowrap shadow-2xs">
                            {batchLotText}
                          </span>
                        </td>

                        {/* 5. Stage / Type */}
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50/70 text-blue-800 border border-blue-200/80 inline-block whitespace-nowrap">
                            {(sample.stageType || (sample.sampleType ? sample.sampleType.replace(/_/g, ' ') : '—')).replace(/^\[(Semi Basics?|Semi Base|Formulation)\]\s*/i, '')}
                          </span>
                        </td>

                        {/* 6. Date & Time */}
                        <td className="py-2 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                          {formatDateTime(sample.samplingDate, 'dd/MM/yyyy HH:mm')}
                        </td>

                        {/* 7. Action (View Full Dossier Modal) */}
                        <td className="py-2 px-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedSampleId(sample.id);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white hover:bg-blue-600 hover:border-blue-600 hover:text-white text-slate-700 transition-colors cursor-pointer shadow-2xs"
                            title="View all sample details"
                          >
                            <Eye className="h-3 w-3" />
                            <span>View</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 5. Pagination Bar (Server-Side) */}
          <TablePagination
            page={meta.page}
            limit={limit}
            total={meta.total}
            totalPages={meta.totalPages}
            onPageChange={setPage}
            onLimitChange={(nextLimit) => {
              setLimit(nextLimit);
              setPage(1);
            }}
            isLoading={isLoading}
            itemLabel="records"
          />
        </div>

        {/* 6. View Record Details Dossier Modal */}
        {selectedSampleId && (() => {
          const dossierSection = activeDossier ? getSampleSection(activeDossier) : null;
          const dossierProductName = activeDossier?.nomenclature || activeDossier?.materialName || '';
          const dossierSubtitle = activeDossier
            ? `${dossierSection === 'formulation' ? 'Product' : 'Material'}: ${dossierProductName}`
            : 'Loading record...';

          return (
            <Modal
              isOpen={!!selectedSampleId}
              onClose={handleCloseDetailModal}
              title={`Sample Record Dossier: ${activeDossier?.accessionNo || activeDossier?.sampleCode || (isDetailLoading ? 'Loading...' : 'Sample Record')}`}
              subtitle={dossierSubtitle}
              maxWidth="3xl"
            >
              {isDetailLoading && !activeDossier ? (
                <div className="py-20 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="h-10 w-10 border-3 border-blue-600 border-t-transparent rounded-full animate-spin" />
                  <div className="text-sm font-bold text-slate-800">
                    Loading Sample Record Dossier...
                  </div>
                  <div className="text-xs text-slate-500 font-mono">
                    Retrieving record for identifier: {selectedSampleId}
                  </div>
                </div>
              ) : isDetailError && !activeDossier ? (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                  <AlertTriangle className="h-8 w-8 text-rose-600" />
                  <div className="text-sm font-bold text-rose-800">
                    Failed to Load Sample Record
                  </div>
                  <p className="text-xs text-rose-600 max-w-md">
                    {(detailError as any)?.message || 'Unable to retrieve sample details from server.'}
                  </p>
                  <Button size="sm" variant="outline" onClick={() => refetchDetail()}>
                    Retry
                  </Button>
                </div>
              ) : activeDossier ? (() => {
                const rawStage = activeDossier.stageType || (activeDossier.sampleType ? activeDossier.sampleType.replace(/_/g, ' ') : '—');
                const cleanStage = rawStage.replace(/^\[(Semi Basics?|Semi Base|Formulation)\]\s*/i, '').trim() || '—';
                const sectionDisplay = dossierSection === 'formulation' ? 'Formulation' : 'Semi Basics';
                const formattedStageType = cleanStage !== '—' ? `${sectionDisplay} • ${cleanStage}` : sectionDisplay;

                const rawDossierReceived = activeDossier.accessionedBy?.fullName || activeDossier.assignedTo?.fullName || 'Sample Intake';
                const cleanDossierReceivedName = rawDossierReceived.replace(/\s*\([^)]*\)/g, '').trim() || 'Sample Intake';
                const dossierReceivedRole = formatReceiverRoleLabel(
                  rawDossierReceived,
                  (activeDossier.accessionedBy as { role?: string } | undefined)?.role
                );

                const remarksStr = activeDossier.remarks || '';
                const deptFromRemarks = /\[Dept:\s*([^\]]+)\]/i.exec(remarksStr)?.[1]?.trim();
                const sourceDepartmentText =
                  deptFromRemarks ||
                  (activeDossier.samplingLocation && activeDossier.samplingLocation !== 'Laboratory Receiving Bay'
                    ? activeDossier.samplingLocation
                    : activeDossier.samplingLocation || '—');
                const batchSizeText = /\[Batch Size:\s*([^\]]+)\]/i.exec(remarksStr)?.[1]?.trim() || '—';
                const dossierPriority = (activeDossier.priority || 'ROUTINE').toUpperCase();
                const isDossierUrgent = dossierPriority === 'URGENT' || dossierPriority === 'STAT';

                return (
                  <div className="space-y-3.5">
                    {/* Top Banner with Barcode, Laboratory Assignment & Actions */}
                    <div className="flex flex-wrap items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-200/80 gap-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-xs font-bold font-mono px-2 py-0.5 rounded bg-navy-900 text-white whitespace-nowrap shrink-0">
                          {activeDossier.accessionNo || 'A-0001'}
                        </span>
                        <span className="text-sm font-bold font-mono text-navy-950 whitespace-nowrap shrink-0">
                          {activeDossier.sampleCode}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap shrink-0">
                          {typeof activeDossier.laboratory === 'string'
                            ? `${activeDossier.laboratory.replace(/\b\w/g, (c) => c.toUpperCase())} Lab`
                            : (activeDossier.laboratory as any)?.name
                              ? (activeDossier.laboratory as any).name
                              : activeDossier.laboratoryType
                                ? `${activeDossier.laboratoryType.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} Lab`
                                : 'General Lab'}
                        </span>
                        <div className="shrink-0 whitespace-nowrap">
                          <StatusBadge status={activeDossier.status} />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setQrLabelSample(activeDossier)}
                          className="text-[11px] h-7 px-2.5 border-blue-300 bg-blue-50/60 text-blue-800 hover:bg-blue-100 font-semibold cursor-pointer whitespace-nowrap"
                        >
                          <QrCode className="h-3.5 w-3.5 mr-1 text-blue-700" />
                          <span>QR Label</span>
                        </Button>

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setPrintingSample(activeDossier);
                          }}
                          className="text-[11px] h-7 px-2.5 border-slate-300 text-slate-700 cursor-pointer whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5 mr-1" />
                          <span>Print</span>
                        </Button>
                      </div>
                    </div>

                    {/* Complete Analytical Intake Record Fields */}
                    <div>
                      <h4 className="text-xs font-bold text-navy-950 mb-2 flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-teal-700" />
                        <span>Analytical Intake Record Fields</span>
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-xs">
                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">A. No. (Serial No.)</span>
                          <span className="font-mono font-bold text-navy-950">{activeDossier.accessionNo || 'A-0001'}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Date & Time</span>
                          <span className="font-mono text-slate-800">{formatDateTime(activeDossier.samplingDate, 'dd/MM/yyyy HH:mm')}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200 col-span-2">
                          <span className="text-slate-400 block text-[10px] font-semibold">
                            {dossierSection === 'formulation' ? 'Product / Formulation Name' : 'Material / Bulk Name'}
                          </span>
                          <span className="font-bold text-navy-950 break-words">{dossierProductName}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Sample ID</span>
                          <span className="font-mono font-bold text-teal-800">{activeDossier.sampleCode}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Stage / Type</span>
                          <span className="font-medium text-slate-800">{formattedStageType}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Qty. of Sample</span>
                          <span className="font-mono text-slate-800">{activeDossier.sampleQty} {activeDossier.unit}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Batch No. / Lot No.</span>
                          <span className="font-mono font-bold text-slate-800">{activeDossier.lotNumber || activeDossier.batch?.batchNumber || 'N/A'}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">MFG Date</span>
                          <span className="font-mono text-slate-800">
                            {activeDossier.mfgDate ? formatDateTime(activeDossier.mfgDate, 'dd/MM/yyyy') : '—'}
                          </span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">EXP Date</span>
                          <span className="font-mono text-slate-800">
                            {activeDossier.expDate ? formatDateTime(activeDossier.expDate, 'dd/MM/yyyy') : '—'}
                          </span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Submitted By</span>
                          <span className="text-slate-800 font-medium break-words block">{activeDossier.submittedBy || 'Plant Production'}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Received By</span>
                          <div className="font-medium text-slate-800 leading-tight">{cleanDossierReceivedName}</div>
                          {dossierReceivedRole && (
                            <div className="text-[10px] text-slate-400 font-medium leading-tight mt-0.5">
                              {dossierReceivedRole}
                            </div>
                          )}
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Batch Size</span>
                          <span className="font-mono font-semibold text-slate-800">{batchSizeText}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold">Source Department</span>
                          <span className="font-medium text-slate-800 break-words block">{sourceDepartmentText}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-white border border-slate-200">
                          <span className="text-slate-400 block text-[10px] font-semibold mb-0.5">Priority SLA</span>
                          <span
                            className={cn(
                              'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border',
                              isDossierUrgent
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-blue-50 text-blue-800 border-blue-200'
                            )}
                          >
                            {dossierPriority.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} {isDossierUrgent ? '(1 Hr - 2 Days)' : '(5 - 15 Days)'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Lab Submissions & Remarks */}
                    {activeDossier.submissions && activeDossier.submissions.length > 0 && (
                      <div>
                        <h4 className="text-xs font-bold text-navy-950 mb-1.5 flex items-center gap-1.5">
                          <Send className="h-3.5 w-3.5 text-teal-700" />
                          <span>Laboratory Submissions</span>
                        </h4>
                        <div className="flex flex-wrap gap-1.5">
                          {activeDossier.submissions.map((s) => (
                            <span
                              key={s.id}
                              className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200"
                            >
                              <Send className="h-3 w-3 shrink-0" />
                              <span>
                                {s.destinationLab === 'MICROBIOLOGY'
                                  ? 'Microbiology'
                                  : s.destinationLab === 'CHEMICAL'
                                    ? 'Chemical'
                                    : 'Physical'}
                              </span>
                              <span className="text-teal-600/80 font-medium">({s.status})</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {(() => {
                      const cleanedRemarks = remarksStr
                        .replace(/\[Dept:\s*[^\]]+\]/gi, '')
                        .replace(/\[Batch Size:\s*[^\]]+\]/gi, '')
                        .trim();
                      if (!cleanedRemarks) return null;
                      return (
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                          <span className="text-slate-400 block text-[10px] font-semibold mb-0.5">Remarks</span>
                          <p className="text-slate-700 break-words">{cleanedRemarks}</p>
                        </div>
                      );
                    })()}

                    {/* Modal Footer with Close Button */}
                    <div className="flex items-center justify-end pt-2.5 border-t border-slate-200">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCloseDetailModal}
                        className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Close
                      </Button>
                    </div>
                  </div>
                );
              })() : (
                <div className="py-16 flex flex-col items-center justify-center text-center space-y-3">
                  <div className="h-12 w-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600">
                    <AlertTriangle className="h-6 w-6" />
                  </div>
                  <div className="text-sm font-bold text-slate-900">
                    Sample Record Not Found
                  </div>
                  <div className="text-xs text-slate-500 max-w-sm">
                    No sample record was found matching &ldquo;{selectedSampleId}&rdquo;. Please verify the sample code or accession number.
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => refetchDetail()}
                    className="mt-2 text-xs"
                  >
                    Retry Lookup
                  </Button>
                </div>
              )}
            </Modal>
          );
        })()}

        {/* 7. Edit Sample Record Modal (Permissions Enforced) */}
        <EditSampleModal
          isOpen={!!editingSample}
          onClose={() => setEditingSample(null)}
          sample={editingSample}
        />

        {/* 8. Print-Friendly Sample Record Modal */}
        <PrintSampleModal
          isOpen={!!printingSample}
          onClose={() => setPrintingSample(null)}
          sample={printingSample}
        />

        {/* 9. Submit Sample Workflow Modal */}
        <SubmitSampleModal
          isOpen={!!submittingSample}
          onClose={() => setSubmittingSample(null)}
          sample={submittingSample}
        />

        {/* 10. Accession Modal pre-targeted with current active laboratory and section */}
        <NewSampleModal
          isOpen={isAccessionModalOpen}
          onClose={() => setIsAccessionModalOpen(false)}
          defaultLaboratory={isAllLabs ? 'GENERAL' : activeLab.key}
          defaultSection={activeSection === 'all' ? undefined : activeSection}
          onSampleCreated={(newSample) => {
            handleResetFilters();
            setSelectedSampleId(newSample.id);
            queryClient.invalidateQueries({ queryKey: ['samples-paginated'] });
            queryClient.invalidateQueries({ queryKey: ['samples-count-all'] });
            queryClient.invalidateQueries({ queryKey: ['samples-count-today'] });
            queryClient.invalidateQueries({ queryKey: ['samples-count-month'] });
            queryClient.invalidateQueries({ queryKey: ['samples-monthly-counts'] });
            queryClient.invalidateQueries({ queryKey: ['samples-count-sb'] });
            queryClient.invalidateQueries({ queryKey: ['samples-count-fm'] });
            queryClient.invalidateQueries({ queryKey: ['sampling-metrics'] });
          }}
          onProceedToSubmit={(createdSample) => {
            setSubmittingSample(createdSample);
          }}
        />

        {/* 11. Live QR Code & Barcode Scanner Modal */}
        {isQrScannerOpen && (
          <QrScannerModal
            isOpen={isQrScannerOpen}
            onClose={() => setIsQrScannerOpen(false)}
            onScan={handleScanSample}
          />
        )}

        {/* 12. Sample Container Routing Chit Modal */}
        {chitSample && (
          <SampleRoutingChitModal
            isOpen={!!chitSample}
            onClose={() => setChitSample(null)}
            chitData={{
              sample: chitSample,
              destinationLab: chitSample.submissions?.[0]?.destinationLab || null,
              submissionNumber: chitSample.submissions?.[0]?.id
                ? `SUB-${chitSample.submissions[0].id.substring(0, 6).toUpperCase()}`
                : undefined,
              submittedByName: chitSample.submissions?.[0]?.submittedByName || chitSample.submittedBy,
              submittedAt: chitSample.submissions?.[0]?.submissionDate || chitSample.samplingDate,
            }}
            onProceedToSubmit={(sample) => {
              setChitSample(null);
              setSubmittingSample(sample);
            }}
            onViewSampleDetails={(sample) => {
              setChitSample(null);
              setSelectedSampleId(sample.id || sample.sampleCode);
            }}
          />
        )}
        {/* 13. Unified Pharmaceutical Sample QR Label Preview Modal */}
        {qrLabelSample && (
          <SampleQrLabelModal
            isOpen={!!qrLabelSample}
            onClose={() => setQrLabelSample(null)}
            sampleCode={qrLabelSample.sampleCode}
            accessionNo={qrLabelSample.accessionNo}
            nomenclature={qrLabelSample.nomenclature || qrLabelSample.materialName}
            lotNumber={qrLabelSample.lotNumber || qrLabelSample.batch?.batchNumber || 'N/A'}
            mfgDate={qrLabelSample.mfgDate || qrLabelSample.batch?.manufacturingDate || null}
            expDate={qrLabelSample.expDate || qrLabelSample.batch?.expiryDate || null}
            laboratoryName={
              typeof qrLabelSample.laboratory === 'string'
                ? `${qrLabelSample.laboratory} Lab`
                : (qrLabelSample.laboratory as any)?.name ||
                (qrLabelSample.laboratoryType ? `${qrLabelSample.laboratoryType} Lab` : 'General Lab')
            }
            sectionName={getSampleSection(qrLabelSample) === 'formulation' ? 'Formulation' : 'Semi Basics'}
            samplingDate={formatDateTime(qrLabelSample.samplingDate, 'dd/MM/yyyy HH:mm:ss')}
            sampleQty={qrLabelSample.sampleQty}
            unit={qrLabelSample.unit}
            priority={qrLabelSample.priority}
          />
        )}
      </div>
    </RoleRouteGuard>
  );
}

function formatReceiverRoleLabel(rawName: string, role?: string | null): string | null {
  const r = (role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  if (r === 'LAB_TECHNICIAN' || r === 'SAMPLE_INTAKE' || r === 'SAMPLE_REGISTRATION' || r === 'SAMPLE_REGISTRATION_ANALYST') return 'Sample Intake';
  if (r === 'ASSISTANT_MANAGER' || r === 'SHIFT_INCHARGE') return 'Assistant Manager';
  if (r === 'DEPUTY_MANAGER') return rawName.toLowerCase().includes('shahbaz') ? 'Manager' : 'Deputy Manager';
  if (r === 'MANAGER' || r === 'QC_MANAGER') return 'QC Manager';
  if (r === 'HOD') return 'HOD';
  if (r === 'ADMIN') return 'Admin';
  if (r === 'SUPER_ADMIN') return 'Super Admin';
  if (r === 'QC_ANALYST' || r === 'ANALYST' || r === 'TESTING_ANALYST') return 'QC Analyst';
  if (r) return r.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const parenMatch = /\(([^)]+)\)/.exec(rawName);
  if (parenMatch && parenMatch[1]) {
    return parenMatch[1].trim();
  }
  const lower = rawName.toLowerCase();
  if (lower.includes('sample intake') || lower.includes('lab analyst') || lower.includes('sami') || lower.includes('hamza')) return 'Sample Intake';
  if (lower.includes('amir') || lower.includes('mehwish') || lower.includes('numra')) return 'Assistant Manager';
  if (lower.includes('azaz')) return 'Deputy Manager';
  if (lower.includes('raza')) return 'QC Manager';
  if (lower.includes('jamil')) return 'HOD';
  if (lower.includes('zohaib')) return 'Super Admin';
  return null;
}

export default function SamplesPage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 text-center text-slate-400">Loading sampling records...</div>
      }
    >
      <SamplesPageInner />
    </Suspense>
  );
}
