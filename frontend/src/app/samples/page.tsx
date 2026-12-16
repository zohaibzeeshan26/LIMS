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
import { Sample, SampleType, Priority, SampleStatus, SAMPLE_STAGES, SEMI_BASE_STAGES, FORMULATION_STAGES, LabSection, getSampleSection, getUserLabAccess } from '@/types/lims';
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
  const [limit] = useState(25);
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
        (s.priority === 'STAT' || s.priority === 'URGENT') &&
        s.status !== 'APPROVED' &&
        s.status !== 'REJECTED' &&
        s.status !== 'ARCHIVED' &&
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
        const sid = (s.sampleCode || s.sampleId || s.accessionNo || s.recordNumber || '').toLowerCase();
        if (!sid.includes(q)) return false;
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
        'LAB_TECHNICIAN',
      ]}
      moduleName="Sample Registration & Accessioning"
    >
      <div className="space-y-2.5 font-sans">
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
      {/* Active Laboratory Banner (Strict Laboratory Isolation — Only active lab is shown) */}
      <div className="bg-white px-4 py-2 sm:py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-8 w-8 sm:h-9 sm:w-9 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-blue-500/20">
            <FlaskConical className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 leading-none">
                Analytical Laboratory
              </span>
            </div>
            <h2 className="text-sm sm:text-base font-black text-slate-900 tracking-tight truncate leading-tight">
              {activeLab.name}
            </h2>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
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
              'text-xs font-bold px-2.5 py-1 rounded-lg border shadow-2xs whitespace-nowrap shrink-0 transition-all cursor-pointer',
              isTodayFilterActive
                ? 'bg-blue-50 text-blue-800 border-blue-500 ring-1 ring-blue-500/20'
                : 'bg-slate-50 text-slate-800 border-slate-200/90 hover:border-blue-300 hover:bg-blue-50/40'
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
                    'text-[11px] font-semibold px-2.5 py-1 rounded-lg border whitespace-nowrap shrink-0 inline-flex items-center gap-1 transition-all cursor-pointer',
                    selectedMonthFilter
                      ? 'bg-blue-50 text-blue-800 border-blue-500 ring-1 ring-blue-500/20 font-bold'
                      : 'bg-slate-100/80 text-slate-600 border-slate-200/80 hover:border-blue-300 hover:bg-blue-50/40'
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
                  <div className="absolute right-0 mt-1.5 w-60 rounded-xl bg-white border border-slate-200 shadow-xl py-1.5 z-50 max-h-72 overflow-y-auto">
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
                      <span>All Time (Clear Month Filter)</span>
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
        </div>
      </div>

      {/* Sub-Section Options under Laboratory: All Samples, Semi Basics, and Formulation */}
      <div className="bg-slate-50/90 p-2 rounded-xl border border-slate-200/90">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {/* Option 1: All Laboratory Samples */}
          <button
            type="button"
            onClick={() => selectSection('all')}
            className={cn(
              'relative group flex items-center justify-between px-3 py-2 rounded-lg text-left transition-all duration-200 border cursor-pointer',
              activeSection === 'all'
                ? 'bg-white border-blue-400 shadow-sm ring-1 ring-blue-400/20'
                : 'bg-white/70 hover:bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
            )}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors shadow-2xs',
                  activeSection === 'all'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-600'
                )}
              >
                <FlaskConical className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-[13px] font-bold tracking-tight text-slate-900">
                    All {activeLab.name}
                  </h4>
                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap shrink-0"
                    title={`${allLabCount.toLocaleString('en-US')} Total Samples`}
                  >
                    {formatCompactCount(allLabCount)} {allLabCount === 1 ? 'Sample' : 'Samples'}
                  </span>
                  {allUrgentSamples.length > 0 && (
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs flex items-center gap-1 animate-pulse whitespace-nowrap shrink-0"
                      title={`${allUrgentSamples.length.toLocaleString('en-US')} Total Urgent Samples`}
                    >
                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                      <span>{formatCompactCount(allUrgentSamples.length)} Urgent</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {activeSection === 'all' ? (
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
              ) : (
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600 transition-colors" />
              )}
            </div>
          </button>

          {/* Option 2: Semi Basics */}
          <button
            type="button"
            onClick={() => selectSection('semi-base')}
            className={cn(
              'relative group flex items-center justify-between px-3 py-2 rounded-lg text-left transition-all duration-200 border cursor-pointer',
              activeSection === 'semi-base'
                ? 'bg-white border-blue-400 shadow-sm ring-1 ring-blue-400/20'
                : 'bg-white/70 hover:bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
            )}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors shadow-2xs',
                  activeSection === 'semi-base'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-600'
                )}
              >
                <Layers className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-[13px] font-bold tracking-tight text-slate-900">
                    Semi Basics
                  </h4>
                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap shrink-0"
                    title={`${semiBaseCount.toLocaleString('en-US')} Total Semi Basics Samples`}
                  >
                    {formatCompactCount(semiBaseCount)} {semiBaseCount === 1 ? 'Sample' : 'Samples'}
                  </span>
                  {semiBaseUrgentSamples.length > 0 && (
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs flex items-center gap-1 animate-pulse whitespace-nowrap shrink-0"
                      title={`${semiBaseUrgentSamples.length.toLocaleString('en-US')} Total Urgent Semi Basics Samples`}
                    >
                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                      <span>{formatCompactCount(semiBaseUrgentSamples.length)} Urgent</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {activeSection === 'semi-base' ? (
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
              ) : (
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600 transition-colors" />
              )}
            </div>
          </button>

          {/* Option 3: Formulation */}
          <button
            type="button"
            onClick={() => selectSection('formulation')}
            className={cn(
              'relative group flex items-center justify-between px-3 py-2 rounded-lg text-left transition-all duration-200 border cursor-pointer',
              activeSection === 'formulation'
                ? 'bg-white border-blue-400 shadow-sm ring-1 ring-blue-400/20'
                : 'bg-white/70 hover:bg-white border-slate-200 hover:border-slate-300 shadow-2xs'
            )}
          >
            <div className="flex items-center gap-2.5">
              <div
                className={cn(
                  'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 transition-colors shadow-2xs',
                  activeSection === 'formulation'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 group-hover:bg-blue-50 group-hover:text-blue-600'
                )}
              >
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h4 className="text-[13px] font-bold tracking-tight text-slate-900">
                    Formulation
                  </h4>
                  <span
                    className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 whitespace-nowrap shrink-0"
                    title={`${formulationCount.toLocaleString('en-US')} Total Formulation Samples`}
                  >
                    {formatCompactCount(formulationCount)} {formulationCount === 1 ? 'Sample' : 'Samples'}
                  </span>
                  {formulationUrgentSamples.length > 0 && (
                    <span
                      className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 shadow-2xs flex items-center gap-1 animate-pulse whitespace-nowrap shrink-0"
                      title={`${formulationUrgentSamples.length.toLocaleString('en-US')} Total Urgent Formulation Samples`}
                    >
                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                      <span>{formatCompactCount(formulationUrgentSamples.length)} Urgent</span>
                    </span>
                  )}
                </div>
              </div>
            </div>
            <div className="shrink-0">
              {activeSection === 'formulation' ? (
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
              ) : (
                <ArrowRight className="h-4 w-4 text-slate-300 group-hover:text-blue-600 transition-colors" />
              )}
            </div>
          </button>
        </div>
      </div>

      {/* 2. Page Title Header: Selected Laboratory in Heading & Actions */}
      <div className="bg-white rounded-xl border border-slate-200/90 px-4 py-2.5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider leading-none">
              {activeLab.name}
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight leading-tight">
            {activeSection === 'all'
              ? `${activeLab.name} — All Samples`
              : activeSection === 'semi-base'
              ? `${activeLab.name} — Semi Basics`
              : `${activeLab.name} — Formulation`}
          </h1>
        </div>

        {/* Action Buttons */}
        {hasPermission(user, 'samples.create') && (
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <Button
              onClick={() => setIsAccessionModalOpen(true)}
              variant="primary"
              className="bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs sm:text-sm px-3.5 py-1.5 rounded-lg shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <PlusCircle className="h-4 w-4 text-white" />
              <span>
                Add New Sample (
                {activeSection === 'semi-base'
                  ? 'Semi Basics'
                  : activeSection === 'formulation'
                  ? 'Formulation'
                  : activeLab.name}
                )
              </span>
            </Button>
          </div>
        )}
      </div>

      {/* 3. Clean 2-Row Search & Filter Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200/90 px-3.5 py-2.5 shadow-xs space-y-2">
        <div className="flex items-center justify-between border-b border-slate-100 pb-1.5">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-blue-600" />
            <span className="text-[11px] font-bold text-slate-900 uppercase tracking-wider">
              Search & Filter Sampling Records
            </span>
          </div>
        </div>

        {/* Row 1: 3 Equal Search Columns (A. No. / Sample ID, Product Title, Batch / Lot No.) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {/* Search by A. No. / Sample ID */}
          <div className="relative">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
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
                className="w-full h-9 pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 font-mono text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
              />
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              {sampleIdSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setSampleIdSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Search by Product Title */}
          <div className="relative">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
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
                className="w-full h-9 pl-8 pr-7 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
              />
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              {nomenclatureSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setNomenclatureSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Search by Batch / Lot No. */}
          <div className="relative">
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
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
                className="w-full h-9 pl-8 pr-7 py-1.5 text-xs font-mono rounded-lg border border-slate-200 text-slate-800 placeholder:font-sans placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
              />
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
              {batchSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setBatchSearch('');
                    setPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Row 2: 4 Columns (From Date, To Date, Category Preset, Clear Filters) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1.5 border-t border-slate-100 items-end">
          {/* Sampling Start Date */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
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
              className="w-full h-9 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 text-slate-700 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white"
            />
          </div>

          {/* Sampling End Date */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5 flex items-center gap-1">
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
              className="w-full h-9 px-2.5 py-1.5 text-xs font-mono rounded-lg border border-slate-200 text-slate-700 placeholder:text-slate-400 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white"
            />
          </div>

          {/* Filter by Stage / Type Dropdown */}
          <div>
            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
              Category Preset
            </label>
            <select
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value);
                setPage(1);
              }}
              className="w-full h-9 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 text-slate-700 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none bg-white font-medium"
            >
              <option value="">
                All Preset Categories
              </option>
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
                'w-full h-9 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap',
                hasActiveFilters
                  ? 'border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 cursor-pointer'
                  : 'border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed'
              )}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Clear Filters</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4. Professional Sampling Records Data Table */}
      <div className="bg-white rounded-xl border border-slate-200/90 shadow-xs overflow-hidden">
        {/* Table Top Bar */}
        <div className="px-3.5 py-2 border-b border-slate-200/80 flex items-center justify-between gap-2 bg-slate-50/50">
          <div className="flex items-center gap-2">
            <span className="font-bold text-xs text-navy-950 uppercase tracking-wider">
              {isAllLabs
                ? `All Sampling Records — ${activeSection === 'all' ? 'All' : activeSection === 'semi-base' ? 'Semi Basics' : 'Formulation'}`
                : `${activeLab.name} — ${activeSection === 'all' ? 'All Samples' : activeSection === 'semi-base' ? 'Semi Basics' : 'Formulation'} Records`}
            </span>
            <span className="text-xs text-slate-400 font-medium">
              ({meta.total} {meta.total === 1 ? 'record' : 'records'} total)
            </span>
          </div>
        </div>

        {/* Scrollable Data Table Container */}
        <div className="overflow-x-auto min-w-full">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/90 text-slate-600 uppercase tracking-wider font-bold select-none">
                {/* 1. A. No. */}
                <th
                  onClick={() => handleSort('accessionNo')}
                  className="py-2 px-2 min-w-[140px] whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>A. No.</span>
                    {renderSortIcon('accessionNo')}
                  </div>
                </th>

                {/* 2. Date & Time */}
                <th
                  onClick={() => handleSort('samplingDate')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Date & Time</span>
                    {renderSortIcon('samplingDate')}
                  </div>
                </th>

                {/* 3. Product Title */}
                <th
                  onClick={() => handleSort('nomenclature')}
                  className="py-2 px-2 min-w-[160px] max-w-[205px] cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Product Title</span>
                    {renderSortIcon('nomenclature')}
                  </div>
                </th>

                {/* 4. Sample ID */}
                <th
                  onClick={() => handleSort('sampleCode')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Sample ID</span>
                    {renderSortIcon('sampleCode')}
                  </div>
                </th>

                {/* 5. Stage / Type */}
                <th
                  onClick={() => handleSort('sampleType')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Stage / Type</span>
                    {renderSortIcon('sampleType')}
                  </div>
                </th>

                {/* 6. Qty. of Sample */}
                <th
                  onClick={() => handleSort('sampleQty')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Qty. of Sample</span>
                    {renderSortIcon('sampleQty')}
                  </div>
                </th>

                {/* 7. Batch No. / Lot No. */}
                <th
                  onClick={() => handleSort('lotNumber')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Batch No. / Lot No.</span>
                    {renderSortIcon('lotNumber')}
                  </div>
                </th>

                {/* 8. MFG Date */}
                <th
                  onClick={() => handleSort('mfgDate')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>MFG Date</span>
                    {renderSortIcon('mfgDate')}
                  </div>
                </th>

                {/* 9. EXP Date */}
                <th
                  onClick={() => handleSort('expDate')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>EXP Date</span>
                    {renderSortIcon('expDate')}
                  </div>
                </th>

                {/* 10. Submitted By */}
                <th
                  onClick={() => handleSort('submittedBy')}
                  className="py-2 px-2 whitespace-nowrap cursor-pointer hover:bg-slate-100/80 transition-colors group"
                >
                  <div className="flex items-center gap-1">
                    <span>Submitted By</span>
                    {renderSortIcon('submittedBy')}
                  </div>
                </th>

                {/* 11. Received By */}
                <th className="py-2 px-2 whitespace-nowrap">
                  <span>Received By</span>
                </th>

                {/* 12. Dossier */}
                <th className="py-2 px-2 text-right whitespace-nowrap">
                  <span>Dossier</span>
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {/* State A: Loading State */}
              {isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} className="animate-pulse">
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-14" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-44" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-5 bg-slate-200 rounded-full w-20" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-16" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-20" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-16" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-16" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-24" /></td>
                    <td className="py-3.5 px-3.5"><div className="h-4 bg-slate-200 rounded w-20" /></td>
                    <td className="py-3.5 px-3.5 text-right"><div className="h-6 bg-slate-200 rounded w-20 ml-auto" /></td>
                  </tr>
                ))
              ) : isError ? (
                /* State B: Error State */
                <tr>
                  <td colSpan={12} className="py-12 px-4 text-center">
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
                  <td colSpan={12} className="py-14 px-4 text-center">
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
                /* State D: Data Rows */
                samplesList.map((sample) => {
                  const mfgFormatted = sample.mfgDate
                    ? formatDateTime(sample.mfgDate, 'dd/MM/yyyy')
                    : sample.batch?.manufacturingDate
                    ? formatDateTime(sample.batch.manufacturingDate, 'dd/MM/yyyy')
                    : '—';

                  const expFormatted = sample.expDate
                    ? formatDateTime(sample.expDate, 'dd/MM/yyyy')
                    : sample.batch?.expiryDate
                    ? formatDateTime(sample.batch.expiryDate, 'dd/MM/yyyy')
                    : '—';

                  const batchLotText = sample.lotNumber || sample.batch?.batchNumber || '—';
                  const submittedText = sample.submittedBy || 'Plant Production';
                  const rawReceived = sample.accessionedBy?.fullName || sample.assignedTo?.fullName || 'Sample Intake';
                  const receivedName = rawReceived.replace(/\s*\([^)]*\)/g, '').trim() || 'Sample Intake';
                  const receivedRoleLabel = formatReceiverRoleLabel(
                    rawReceived,
                    (sample.accessionedBy as { role?: string } | undefined)?.role
                  );

                  return (
                    <tr
                      key={sample.id}
                      onClick={() => setSelectedSampleId(sample.id)}
                      className="hover:bg-slate-50/90 transition-colors cursor-pointer group"
                    >
                      {/* 1. A. No. (Readable serial number, not primary key) */}
                      <td className="py-1.5 px-2 font-mono font-bold text-navy-950 group-hover:text-teal-700 text-xs whitespace-nowrap">
                        {sample.accessionNo || 'A-0001'}
                      </td>

                      {/* 2. Date & Time */}
                      <td className="py-1.5 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {formatDateTime(sample.samplingDate, 'dd/MM/yyyy HH:mm')}
                      </td>

                      {/* 3. Nomenclature */}
                      <td className="py-1.5 px-2 min-w-[160px] max-w-[205px]">
                        <div className="font-semibold text-slate-900 line-clamp-1 group-hover:text-navy-950 leading-tight">
                          {sample.nomenclature || sample.materialName}
                        </div>
                        {sample.submissions && sample.submissions.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-0.5">
                            {sample.submissions.slice(0, 2).map((s) => (
                              <span
                                key={s.id}
                                className="inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded-sm bg-teal-50 text-teal-800 border border-teal-200"
                              >
                                <Send className="h-2 w-2" />
                                <span>
                                  {s.destinationLab === 'MICROBIOLOGY'
                                    ? 'Microbiology'
                                    : s.destinationLab === 'CHEMICAL'
                                    ? 'Chemical'
                                    : 'Physical'}
                                </span>
                                <span className="text-slate-400 font-medium">({s.status})</span>
                              </span>
                            ))}
                            {sample.submissions.length > 2 && (
                              <span className="text-[9px] text-slate-400 font-medium">
                                +{sample.submissions.length - 2} more
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* 4. Sample ID */}
                      <td className="py-1.5 px-3 font-mono font-bold text-teal-800 whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5 flex-nowrap">
                          <span>{sample.sampleCode}</span>
                          {(sample.priority === 'URGENT' || sample.priority === 'STAT') && (
                            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 leading-none shrink-0">
                              Urgent
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 5. Stage / Type */}
                      <td className="py-1.5 px-3">
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 inline-block whitespace-nowrap">
                          {(sample.stageType || (sample.sampleType ? sample.sampleType.replace(/_/g, ' ') : '—')).replace(/^\[(Semi Basics?|Semi Base|Formulation)\]\s*/i, '')}
                        </span>
                      </td>

                      {/* 6. Qty. of Sample */}
                      <td className="py-1.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                        {sample.sampleQty} {sample.unit}
                      </td>

                      {/* 7. Batch No. / Lot No. */}
                      <td className="py-1.5 px-3">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/70 inline-block whitespace-nowrap">
                          {batchLotText}
                        </span>
                      </td>

                      {/* 8. MFG Date */}
                      <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {mfgFormatted}
                      </td>

                      {/* 9. EXP Date */}
                      <td className="py-1.5 px-3 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                        {expFormatted}
                      </td>

                      {/* 10. Submitted By */}
                      <td className="py-1.5 px-2 text-slate-700 text-xs max-w-[115px] truncate" title={submittedText}>
                        {submittedText}
                      </td>

                      {/* 11. Received By */}
                      <td className="py-1.5 px-2 text-slate-700 text-xs whitespace-nowrap">
                        <div className="font-medium text-slate-800 leading-tight">{receivedName}</div>
                        {receivedRoleLabel && (
                          <div className="text-[10px] text-slate-400 font-medium leading-tight mt-0.5">
                            {receivedRoleLabel}
                          </div>
                        )}
                      </td>

                      {/* 12. Dossier */}
                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSampleId(sample.id);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 hover:text-blue-700 text-slate-600 transition-colors cursor-pointer shadow-2xs"
                          title="Open Sample Record Dossier & QR Label"
                        >
                          <Eye className="h-3 w-3" />
                          <span>Dossier</span>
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
          limit={meta.limit}
          total={meta.total}
          totalPages={meta.totalPages}
          onPageChange={setPage}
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
            <div className="space-y-5">
              {/* Top Banner with Barcode, Laboratory Assignment & Actions */}
              <div className="flex flex-wrap items-center justify-between p-4 rounded-xl bg-slate-50 border border-slate-200/80 gap-3">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <span className="text-sm font-bold font-mono px-2 py-0.5 rounded bg-navy-900 text-white whitespace-nowrap shrink-0">
                    {activeDossier.accessionNo || 'A-0001'}
                  </span>
                  <span className="text-base font-bold font-mono text-navy-950 whitespace-nowrap shrink-0">
                    {activeDossier.sampleCode}
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider bg-teal-50 text-teal-800 border border-teal-200 whitespace-nowrap shrink-0">
                    {typeof activeDossier.laboratory === 'string'
                      ? `${activeDossier.laboratory} LAB`
                      : (activeDossier.laboratory as any)?.name
                      ? (activeDossier.laboratory as any).name
                      : activeDossier.laboratoryType
                      ? `${activeDossier.laboratoryType} LAB`
                      : 'GENERAL LAB'}
                  </span>
                  <div className="shrink-0 whitespace-nowrap">
                    <StatusBadge status={activeDossier.status} />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setQrLabelSample(activeDossier)}
                    className="text-xs border-blue-300 bg-blue-50/60 text-blue-800 hover:bg-blue-100 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <QrCode className="h-3.5 w-3.5 mr-1 text-blue-700" />
                    <span>Print Sample QR Label</span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setPrintingSample(activeDossier);
                    }}
                    className="text-xs border-slate-300 text-slate-700 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5 mr-1" />
                    <span>Print Dossier</span>
                  </Button>
                </div>
              </div>

              {/* Complete Analytical Intake Record Fields */}
              <div>
                <h4 className="text-xs font-bold text-navy-950 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-teal-700" />
                  <span>Analytical Intake Record Fields</span>
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">A. No. (Serial No.)</span>
                    <span className="font-mono font-bold text-navy-950">{activeDossier.accessionNo || 'A-0001'}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Date & Time</span>
                    <span className="font-mono text-slate-800">{formatDateTime(activeDossier.samplingDate, 'dd/MM/yyyy HH:mm')}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 col-span-2">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                      {dossierSection === 'formulation' ? 'Product / Formulation Name' : 'Material / Bulk Name'}
                    </span>
                    <span className="font-bold text-navy-950 break-words">{dossierProductName}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Sample ID</span>
                    <span className="font-mono font-bold text-teal-800">{activeDossier.sampleCode}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Stage / Type</span>
                    <span className="font-medium text-slate-800">{formattedStageType}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Qty. of Sample</span>
                    <span className="font-mono text-slate-800">{activeDossier.sampleQty} {activeDossier.unit}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Batch No. / Lot No.</span>
                    <span className="font-mono font-bold text-slate-800">{activeDossier.lotNumber || activeDossier.batch?.batchNumber || 'N/A'}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">MFG Date</span>
                    <span className="font-mono text-slate-800">
                      {activeDossier.mfgDate ? formatDateTime(activeDossier.mfgDate, 'dd/MM/yyyy') : '—'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">EXP Date</span>
                    <span className="font-mono text-slate-800">
                      {activeDossier.expDate ? formatDateTime(activeDossier.expDate, 'dd/MM/yyyy') : '—'}
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Submitted By</span>
                    <span className="text-slate-800 font-medium break-words block">{activeDossier.submittedBy || 'Plant Production'}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Received By</span>
                    <div className="font-medium text-slate-800 leading-tight">{cleanDossierReceivedName}</div>
                    {dossierReceivedRole && (
                      <div className="text-[10px] text-slate-400 font-medium leading-tight mt-0.5">
                        {dossierReceivedRole}
                      </div>
                    )}
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold">Batch Size</span>
                    <span className="font-mono font-semibold text-slate-800">{batchSizeText}</span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] uppercase font-semibold mb-0.5">Priority SLA</span>
                    <span
                      className={cn(
                        'inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold border',
                        isDossierUrgent
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                      )}
                    >
                      {dossierPriority} {isDossierUrgent ? '(1 Hr - 2 Days)' : '(5 - 15 Days)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer with Close Button */}
              <div className="flex items-center justify-end pt-3 border-t border-slate-200">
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
