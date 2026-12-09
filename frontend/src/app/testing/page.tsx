'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { samplingService, SamplingFilters } from '@/services/sampling.service';
import { useDebounce } from '@/hooks/useDebounce';
import { Sample, SampleStatus, Priority, getSampleSection, Product, ProductDocument } from '@/types/lims';
import { StatusBadge, Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { formatDateTime } from '@/lib/date';
import { cn } from '@/lib/utils';
import { isAssignedToUser, useAllAnalysts } from '@/lib/analysts';
import { getAllowedLabs, hasPermission } from '@/lib/rbac';
import { auditService } from '@/services/audit.service';
import { productService } from '@/services/product.service';
import { LabDocumentationModal } from '@/components/testing/LabDocumentationModal';
import { CalculationWorkbookModal } from '@/components/testing/CalculationWorkbookModal';
import { TestExecutionWorkspaceModal } from '@/components/testing/TestExecutionWorkspaceModal';
import { sampleCalcSheetsService } from '@/services/sample-calc-sheets.service';
import {
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  FlaskConical,
  Search,
  Filter,
  PlusCircle,
  ShieldCheck,
  Beaker,
  Play,
  Loader2,
  FileText,
  Download,
  Eye,
  RotateCcw,
  Clock,
  Sparkles,
  Layers,
  Send,
  Check,
  Folder,
  ExternalLink,
  BookOpen,
  X,
  UserCheck,
  AlertCircle,
} from 'lucide-react';
import {
  ProductFolderViewerModal,
  DOCUMENT_SLOTS,
  DOCUMENT_CATEGORIES,
} from '@/components/documentation/ProductFolderViewerModal';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';

const LAB_TABS = [
  {
    id: 'general',
    legacyIds: ['gen', 'gl'],
    key: 'GENERAL' as const,
    name: 'General Lab',
    shortLabel: 'General Lab',
    heading: 'Analyst Execution / General Lab',
    icon: FlaskConical,
  },
  {
    id: 'penicillin',
    legacyIds: ['pen', 'pl'],
    key: 'PENICILLIN' as const,
    name: 'Penicillin Lab',
    shortLabel: 'Penicillin Lab',
    heading: 'Analyst Execution / Penicillin Lab',
    icon: FlaskConical,
  },
  {
    id: 'cephalosporin',
    legacyIds: ['ceph', 'cp', 'saf', 'sef'],
    key: 'CEPHALOSPORIN' as const,
    name: 'Cephalosporin Lab',
    shortLabel: 'Cephalosporin Lab',
    heading: 'Analyst Execution / Cephalosporin Lab',
    icon: FlaskConical,
  },
];

const COMPLETED_STATUSES = new Set(['COMPLETED', 'APPROVED', 'REVIEW_PENDING', 'TESTING_COMPLETE']);
const IN_PROGRESS_STATUSES = new Set([
  'TESTING_IN_PROGRESS',
  'IN_PROGRESS',
  'IN_ANALYSIS',
  'TESTING',
  'IN_TESTING',
]);

function isSampleCompletedStatus(status?: string | null): boolean {
  return COMPLETED_STATUSES.has((status || '').toUpperCase());
}

function isSampleInProgressStatus(status?: string | null): boolean {
  return IN_PROGRESS_STATUSES.has((status || '').toUpperCase());
}

// Strictly isolates samples so only records belonging to the active lab are displayed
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
      labType.includes('CEPH') ||
      labName.includes('CEPH') ||
      labName.includes('SAF') ||
      code.includes('CEPH') ||
      code.includes('SAF') ||
      code.startsWith('CP/') ||
      code.includes('/CP/')
    );
  }
  return true;
}



function TestingPageContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { analysts: allAnalystsList } = useAllAnalysts();

  const isSuperAdmin = user?.role === 'ADMIN' || (user?.role as string) === 'SUPER_ADMIN' || (user?.role as string) === 'HOD';
  const isManager = isSuperAdmin || user?.role === 'DEPUTY_MANAGER' || user?.role === 'MANAGER' || user?.role === 'SHIFT_INCHARGE' || (user?.role as string) === 'ASSISTANT_MANAGER';
  const isAnalyst = !isManager;
  const isQcAnalyst = (user?.role || '').toUpperCase() === 'QC_ANALYST';
  const canExecuteTesting = hasPermission(user, 'testing.execute') || hasPermission(user, 'testing.edit');
  const canViewDocs = hasPermission(user, 'documents.view');

  // Restrict laboratory tabs for single-lab users (QC_ANALYST, lab-scoped DEPUTY_MANAGER / ASSISTANT_MANAGER)
  const visibleLabTabs = useMemo(() => {
    const allowed = getAllowedLabs(user);
    const hasAll = allowed.includes('GENERAL') && allowed.includes('PENICILLIN') && allowed.includes('CEPHALOSPORIN');
    if (hasAll && !isQcAnalyst) return LAB_TABS;
    const assignedLabStr = ((user as any)?.assignedLab || '').toString().toUpperCase();
    const specificLabs = allowed.filter((l) => l !== 'ALL');
    if (specificLabs.length > 0 && specificLabs.length < LAB_TABS.length) {
      const matched = LAB_TABS.filter((t) =>
        specificLabs.some((al) => al.toUpperCase() === t.key || al.toUpperCase() === t.id.toUpperCase())
      );
      if (matched.length > 0) return matched;
    }
    if (assignedLabStr && assignedLabStr !== 'ALL') {
      const matched = LAB_TABS.filter(
        (t) => t.key === assignedLabStr || t.id.toUpperCase() === assignedLabStr || t.legacyIds.includes(assignedLabStr.toLowerCase())
      );
      if (matched.length > 0) return matched;
    }
    return [LAB_TABS[0]];
  }, [isQcAnalyst, user]);

  // Active Laboratory Tab
  const labParam = (searchParams.get('lab') || 'general').toLowerCase();
  const isAllLabs = !isQcAnalyst && (labParam === 'all' || labParam === 'facility');

  const activeLab = useMemo(() => {
    const found = visibleLabTabs.find((t) => t.id === labParam || t.legacyIds.includes(labParam));
    return found || visibleLabTabs[0] || LAB_TABS[0];
  }, [labParam, visibleLabTabs]);

  // Active Section Filter (All, Semi Basics, Formulation)
  const sectionParam = searchParams.get('section')?.toLowerCase() || 'all';
  const [activeSection, setActiveSection] = useState<'all' | 'semi-base' | 'formulation'>(
    sectionParam === 'semi-base' || sectionParam === 'formulation' ? sectionParam : 'all'
  );

  useEffect(() => {
    if (sectionParam === 'semi-base' || sectionParam === 'formulation') {
      setActiveSection(sectionParam);
    } else {
      setActiveSection('all');
    }
  }, [sectionParam]);

  // Search & Filtering States
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 350);

  const [statusFilter, setStatusFilter] = useState('');
  const [stageFilter, setStageFilter] = useState('');
  const [selectedAnalystFilter, setSelectedAnalystFilter] = useState<string>(() => {
    return isManager ? 'ALL' : 'MY_WORK';
  });



  // Stored tasks synchronization from localStorage (assigned from /tasks)
  const [storedTasks, setStoredTasks] = useState<any[]>([]);

  useEffect(() => {
    const syncTasks = () => {
      try {
        const raw = localStorage.getItem('city_pharma_lims_tasks');
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const cleaned = parsed.filter(
              (t: any) =>
                t.id !== 'tsk-001' &&
                !t.testProtocol?.includes('HPLC Potency Assay & Chromatographic Purity') &&
                !(t.sampleId === 'GL/SB-1' && (t.numericResult === 3 || t.numericResult === '3'))
            );
            if (cleaned.length !== parsed.length) {
              localStorage.setItem('city_pharma_lims_tasks', JSON.stringify(cleaned));
            }
            setStoredTasks(cleaned);
            return;
          }
        }
      } catch (e) {}
    };
    syncTasks();
    window.addEventListener('storage', syncTasks);
    window.addEventListener('lims-tasks-updated', syncTasks);
    return () => {
      window.removeEventListener('storage', syncTasks);
      window.removeEventListener('lims-tasks-updated', syncTasks);
    };
  }, []);

  // Track in-progress execution triggers
  const [executingSampleId, setExecutingSampleId] = useState<string | null>(null);

  // Pagination state
  const [page, setPage] = useState(1);
  const limit = 25;

  // Build unified query filters matching Sample Registration (/samples)
  const queryFilters: SamplingFilters = useMemo(
    () => ({
      laboratory: isAllLabs ? undefined : activeLab.key,
      section: activeSection === 'all' ? undefined : activeSection,
      search: debouncedSearch || undefined,
      status: statusFilter || undefined,
      stage: stageFilter || undefined,
      page,
      limit,
    }),
    [isAllLabs, activeLab.key, activeSection, debouncedSearch, statusFilter, stageFilter, page, limit]
  );

  // Fetch samples from unified sampling service
  const {
    data: responseData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['samples-for-testing', queryFilters],
    queryFn: () => samplingService.getAll(queryFilters),
    placeholderData: (prev) => prev,
    refetchInterval: 5000,
  });

  // All samples strictly matching active laboratory and section
  const allLabSamples: Sample[] = useMemo(() => {
    let raw: Sample[] = [];
    if (responseData) {
      if (Array.isArray(responseData)) raw = responseData;
      else if (Array.isArray((responseData as any).data)) raw = (responseData as any).data;
    }

    return raw.filter((s) => {
      if (!isAllLabs && !isSampleInLab(s, activeLab.key)) return false;
      if (activeSection !== 'all') {
        const sec = getSampleSection(s);
        if (sec !== activeSection) return false;
      }
      return true;
    });
  }, [responseData, isAllLabs, activeLab.key, activeSection]);

  // Count how many samples in the active view are assigned to current logged-in analyst
  const myAssignedCount = useMemo(() => {
    return allLabSamples.filter((s) => {
      return (
        isAssignedToUser(s, user) ||
        storedTasks.some((t) => {
          const matchCode = (t.sampleId || t.accessionNo || '').toUpperCase();
          const sCode = (s.sampleCode || s.accessionNo || s.sampleId || '').toUpperCase();
          return matchCode === sCode && isAssignedToUser(t, user);
        })
      );
    }).length;
  }, [allLabSamples, user, storedTasks]);

  // Extract samples array safely with analyst filtration
  const samplesList: Sample[] = useMemo(() => {
    // STRICT ANALYST ISOLATION: Analysts must ONLY ever see samples assigned directly to them!
    if (isAnalyst || selectedAnalystFilter === 'MY_WORK') {
      return allLabSamples.filter((s) => {
        return (
          isAssignedToUser(s, user) ||
          storedTasks.some((t) => {
            const matchCode = (t.sampleId || t.accessionNo || '').toUpperCase();
            const sCode = (s.sampleCode || s.accessionNo || s.sampleId || '').toUpperCase();
            return matchCode === sCode && isAssignedToUser(t, user);
          })
        );
      });
    }

    if (selectedAnalystFilter !== 'ALL') {
      return allLabSamples.filter((s) => {
        const matchingTask = storedTasks.find((t) => {
          const matchCode = (t.sampleId || t.accessionNo || '').toUpperCase();
          const sCode = (s.sampleCode || s.accessionNo || s.sampleId || '').toUpperCase();
          return matchCode === sCode;
        });
        const assignedId = s.assignedToId || (s.assignedTo as any)?.id || matchingTask?.assignedAnalystId;
        const assignedUsername = (s.assignedTo as any)?.username || matchingTask?.assignedAnalystUsername;
        const assignedName = s.assignedTo?.fullName || matchingTask?.assignedAnalystName;
        return (
          assignedId === selectedAnalystFilter ||
          assignedUsername === selectedAnalystFilter ||
          assignedName === selectedAnalystFilter
        );
      });
    }

    return allLabSamples;
  }, [allLabSamples, selectedAnalystFilter, user, storedTasks, isAnalyst]);

  const meta = useMemo(() => {
    const effectiveTotal = samplesList.length;
    return {
      total: effectiveTotal,
      page,
      limit,
      totalPages: Math.ceil(effectiveTotal / limit) || 1,
    };
  }, [samplesList.length, page, limit]);

  // Load available instruments
  const { data: instrumentsResponse } = useQuery({
    queryKey: ['instruments'],
    queryFn: () => api.get<any>('/instruments'),
  });

  const instruments: any[] = useMemo(() => {
    if (!instrumentsResponse) return [];
    if (Array.isArray(instrumentsResponse)) return instrumentsResponse;
    if (Array.isArray((instrumentsResponse as any).data)) return (instrumentsResponse as any).data;
    return [];
  }, [instrumentsResponse]);

  // Product folder modal state
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [selectedFolderProduct, setSelectedFolderProduct] = useState<Product | null>(null);
  const [isLabDocsModalOpen, setIsLabDocsModalOpen] = useState(false);
  const [calcSampleId, setCalcSampleId] = useState<string | null>(null);
  const [workspaceSampleId, setWorkspaceSampleId] = useState<string | null>(null);
  const [atmModal, setAtmModal] = useState<{
    sampleCode: string;
    productName: string;
    docId: string;
    title: string;
  } | null>(null);
  const [atmLoadingId, setAtmLoadingId] = useState<string | null>(null);

  const handleOpenViewAtm = async (sample: Sample) => {
    setAtmLoadingId(sample.id);
    try {
      const ws = await sampleCalcSheetsService.getWorkspace(sample.id);
      if (ws.masterAtm) {
        setAtmModal({
          sampleCode: sample.sampleCode,
          productName: ws.linkedProduct?.brandName || sample.materialName,
          docId: ws.masterAtm.id,
          title: ws.masterAtm.title || ws.masterAtm.fileName,
        });
      } else {
        openMethodDocsForSample(sample);
      }
    } catch {
      openMethodDocsForSample(sample);
    } finally {
      setAtmLoadingId(null);
    }
  };

  // Test Execution / Worksheet Modal state
  const [worksheetSample, setWorksheetSample] = useState<Sample | null>(null);
  const [worksheetResult, setWorksheetResult] = useState('');
  const [worksheetRemarks, setWorksheetRemarks] = useState('');
  const [worksheetOutcome, setWorksheetOutcome] = useState<'WITHIN_SPEC' | 'OUT_OF_SPEC'>('WITHIN_SPEC');
  const [isSubmittingWorksheet, setIsSubmittingWorksheet] = useState(false);

  // Load commercial products to link official description PDF documents
  const { data: productsList = [] } = useQuery({
    queryKey: ['products'],
    queryFn: productService.getAll,
    staleTime: 30_000,
  });

  // Helper to match full product record for a test or sample
  const getProductForTest = React.useCallback(
    (testOrSample: any): Product | null => {
      if (!productsList || productsList.length === 0 || !testOrSample) return null;
      const mat = (testOrSample?.materialName || testOrSample?.nomenclature || '').toLowerCase().trim();
      const sample = (testOrSample?.sampleCode || testOrSample?.sampleId || '').toLowerCase().trim();
      const specName = (testOrSample?.testSpecification?.name || testOrSample?.testSpecification?.testCode || '').toLowerCase().trim();
      const pId = (testOrSample?.productId || '').toLowerCase().trim();
      const sampleLab = (testOrSample?.laboratoryType || testOrSample?.laboratory || '').toUpperCase().trim();

      // 1. Direct ID / ATM Code Match
      if (pId) {
        const byId = productsList.find((p) => p.id.toLowerCase() === pId || p.atmCode.toLowerCase() === pId);
        if (byId) return byId;
      }

      // 2. Exact Brand / Generic match within the same laboratory
      if (mat && sampleLab) {
        const sameLabMatch = productsList.find(
          (p) =>
            (p.laboratory || 'GENERAL').toUpperCase() === sampleLab &&
            (p.brandName.toLowerCase() === mat ||
              p.genericName.toLowerCase() === mat ||
              mat.includes(p.brandName.toLowerCase()) ||
              p.brandName.toLowerCase().includes(mat))
        );
        if (sameLabMatch) return sameLabMatch;
      }

      // 3. Exact Brand / Generic match across any lab
      if (mat) {
        const exactBrand = productsList.find(
          (p) =>
            p.brandName.toLowerCase() === mat ||
            p.genericName.toLowerCase() === mat ||
            mat.includes(p.brandName.toLowerCase())
        );
        if (exactBrand) return exactBrand;
      }

      // 4. Token-based match (e.g. "Panadol 500mg" matches "Panadol")
      const matchedProduct = productsList.find((p) => {
        const brand = p.brandName.toLowerCase();
        const generic = p.genericName.toLowerCase();
        const atm = p.atmCode.toLowerCase();
        const brandTokens = brand.split(/[\s-]+/).filter((t: string) => t.length > 2);
        const genericTokens = generic.split(/[\s-]+/).filter((t: string) => t.length > 2);

        if (atm && (mat.includes(atm) || sample.includes(atm))) return true;
        if (brandTokens.some((tok: string) => mat.includes(tok) || specName.includes(tok) || sample.includes(tok))) return true;
        if (genericTokens.some((tok: string) => mat.includes(tok) || specName.includes(tok))) return true;
        return false;
      });

      return matchedProduct || null;
    },
    [productsList]
  );

  const getProductDocForTest = React.useCallback(
    (testOrSample: any) => {
      const prod = getProductForTest(testOrSample);
      return prod?.currentDocument || null;
    },
    [getProductForTest]
  );

  const openMethodDocsForSample = React.useCallback(
    (sample: Sample) => {
      const matched = getProductForTest(sample);
      const fallbackProduct = {
        id: '',
        brandName: sample.nomenclature || sample.materialName || 'Product',
        genericName: '',
        atmCode: '',
        dosageForm: sample.stageType || sample.sampleType || '',
        laboratory: (sample.laboratoryType as any) || activeLab.key,
        documents: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      } as unknown as Product;
      setSelectedFolderProduct(matched || fallbackProduct);
      setFolderModalOpen(true);
    },
    [getProductForTest, activeLab.key]
  );

  const handleOpenWorksheetModal = (sample: Sample) => {
    setWorksheetSample(sample);
    setWorksheetResult('');
    setWorksheetRemarks('');
    setWorksheetOutcome('WITHIN_SPEC');
  };

  const handleSubmitWorksheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!worksheetSample) return;
    setIsSubmittingWorksheet(true);
    try {
      await samplingService.update(worksheetSample.id, {
        status: 'TESTING_COMPLETE' as any,
        remarks: worksheetResult
          ? `Result: ${worksheetResult} (${worksheetOutcome})${worksheetRemarks ? ` — ${worksheetRemarks}` : ''}`
          : worksheetRemarks || undefined,
        reasonForChange: `Test result recorded by ${user?.fullName || 'QC Analyst'}`,
      });
      await queryClient.invalidateQueries({ queryKey: ['samples-for-testing'] });
      await refetch();
      setWorksheetSample(null);
    } catch (err) {
      console.error('Failed to submit test result:', err);
    } finally {
      setIsSubmittingWorksheet(false);
    }
  };

  // Helper to extract tests and tasks belonging to a specific sample
  const getTestsForSample = React.useCallback(
    (sample: Sample) => {
      const sCode = (sample.sampleCode || sample.sampleId || sample.accessionNo || sample.id || '').toUpperCase();

      // Database tests attached to sample
      const dbTests = (sample.tests || []).map((t: any) => ({
        ...t,
        sampleCode: sample.sampleCode || sample.sampleId,
        materialName: sample.materialName || sample.nomenclature,
        samplePriority: sample.priority,
        batchNumber: sample.batch?.batchNumber || sample.lotNumber,
        assignedAnalystName: t.analyst?.fullName || sample.assignedTo?.fullName,
        assignedAnalystUsername: t.analyst?.username || (sample.assignedTo as any)?.username,
      }));

      // Merged tasks from task assignment board
      const matchingTasks = storedTasks.filter((t) => {
        const tCode = (t.sampleId || t.accessionNo || '').toUpperCase();
        if (tCode !== sCode) return false;
        if (t.id === 'tsk-001' || (t.testProtocol && t.testProtocol.includes('HPLC Potency Assay & Chromatographic Purity'))) return false;
        return true;
      });

      const taskWorksheets = matchingTasks.map((t: any) => ({
        id: t.id,
        isTaskItem: true,
        taskCode: t.taskCode,
        sampleCode: sample.sampleCode || t.sampleId,
        materialName: sample.materialName || t.sampleName,
        samplePriority: t.priority || sample.priority || 'ROUTINE',
        batchNumber: t.lotNumber || sample.lotNumber || '—',
        status: t.status === 'COMPLETED' ? 'COMPLETED' : t.status === 'IN_PROGRESS' ? 'IN_ANALYSIS' : 'PENDING',
        resultStatus: t.resultStatus || (t.status === 'COMPLETED' ? 'PASSED' : 'PENDING'),
        numericResult: t.numericResult !== undefined ? t.numericResult : null,
        textResult: t.textResult || null,
        unit: '%',
        minLimit: 95.0,
        maxLimit: 105.0,
        targetValue: 100.0,
        instrumentId: t.instrumentId,
        instrument: t.instrument || { equipmentCode: 'HPLC-01', name: 'Agilent 1260 Infinity II HPLC' },
        rawDataReference: t.rawDataReference,
        comments: t.instructions,
        testSpecification: {
          name: t.testProtocol || 'Compendial Potency Assay',
          testCode: t.taskCode,
          pharmacopeiaMethod: 'BP 2024 / USP 44',
          category: (t.testProtocol || '').toLowerCase().includes('dissolution')
            ? 'PHYSICAL'
            : (t.testProtocol || '').toLowerCase().includes('micro')
            ? 'MICROBIOLOGICAL'
            : 'CHROMATOGRAPHY',
        },
        assignedAnalystId: t.assignedAnalystId,
        assignedAnalystName: t.assignedAnalystName,
        assignedAnalystUsername: t.assignedAnalystUsername,
      }));

      const existingNames = new Set(dbTests.map((x: any) => (x.testSpecification?.name || '').toUpperCase()));
      const uniqueTasks = taskWorksheets.filter((tw: any) => !existingNames.has((tw.testSpecification?.name || '').toUpperCase()));

      const combined = [...dbTests, ...uniqueTasks];

      // If sample has no tests generated yet, provide clean compendial default tests
      if (combined.length === 0) {
        return [
          {
            id: `default-assay-${sample.id}`,
            isDefault: true,
            sampleId: sample.id,
            sampleCode: sample.sampleCode,
            materialName: sample.materialName || sample.nomenclature,
            status: sample.status === 'APPROVED' || sample.status === 'REVIEW_PENDING' ? 'COMPLETED' : 'PENDING',
            resultStatus: sample.status === 'APPROVED' ? 'PASSED' : 'PENDING',
            minLimit: 95.0,
            maxLimit: 105.0,
            targetValue: 100.0,
            unit: '%',
            testSpecification: {
              name: 'Chemical Potency Assay (HPLC)',
              testCode: 'SPEC-ASSAY-01',
              pharmacopeiaMethod: 'USP 44 / BP 2024',
              category: 'CHROMATOGRAPHY',
            },
            assignedAnalystName: sample.assignedTo?.fullName || 'Assigned QC Analyst',
          },
          {
            id: `default-ph-${sample.id}`,
            isDefault: true,
            sampleId: sample.id,
            sampleCode: sample.sampleCode,
            materialName: sample.materialName || sample.nomenclature,
            status: sample.status === 'APPROVED' || sample.status === 'REVIEW_PENDING' ? 'COMPLETED' : 'PENDING',
            resultStatus: sample.status === 'APPROVED' ? 'PASSED' : 'PENDING',
            minLimit: 4.5,
            maxLimit: 6.5,
            targetValue: 5.5,
            unit: 'pH',
            testSpecification: {
              name: 'pH Determination',
              testCode: 'SPEC-PH-02',
              pharmacopeiaMethod: 'BP Appendix V L',
              category: 'CHEMICAL',
            },
            assignedAnalystName: sample.assignedTo?.fullName || 'Assigned QC Analyst',
          },
        ];
      }

      return combined;
    },
    [storedTasks]
  );

  const handleExecuteAnalysis = async (sample: Sample) => {
    if (!sample || !sample.id) return;
    setExecutingSampleId(sample.id);

    try {
      // 1. Update backend sample status to TESTING_IN_PROGRESS
      await samplingService.update(sample.id, {
        status: 'TESTING_IN_PROGRESS',
        reasonForChange: `Analysis execution started by ${user?.fullName || 'Analyst'}`,
      });

      // 2. Update local stored tasks if any match this sample
      try {
        const raw = localStorage.getItem('city_pharma_lims_tasks');
        if (raw) {
          const list = JSON.parse(raw);
          const sCode = (sample.sampleCode || sample.accessionNo || sample.sampleId || '').toUpperCase();
          const updated = list.map((t: any) => {
            const tCode = (t.sampleId || t.accessionNo || '').toUpperCase();
            if (tCode === sCode) {
              return { ...t, status: 'IN_PROGRESS' as const };
            }
            return t;
          });
          localStorage.setItem('city_pharma_lims_tasks', JSON.stringify(updated));
          window.dispatchEvent(new Event('lims-tasks-updated'));
        }
      } catch (e) {}

      // 3. Log 21 CFR Part 11 Audit Trail
      auditService.logActivity({
        action: 'ANALYSIS_STARTED',
        entityName: 'Sample',
        entityId: sample.sampleCode || sample.id,
        performedByName: user?.fullName || 'Analyst',
        role: user?.role || 'QC_ANALYST',
        reasonForChange: `Analysis started for sample ${sample.sampleCode || sample.id}`,
        diffPayload: {
          sampleCode: sample.sampleCode,
          previousStatus: sample.status,
          newStatus: 'TESTING_IN_PROGRESS',
        },
      });

      await queryClient.invalidateQueries({ queryKey: ['samples-for-testing'] });
      await refetch();
    } catch (err: any) {
      console.error('Error starting analysis execution:', err);
      await queryClient.invalidateQueries({ queryKey: ['samples-for-testing'] });
      await refetch();
    } finally {
      setExecutingSampleId(null);
    }
  };

  const handleLabChange = (labId: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('lab', labId);
    setPage(1);
    router.push(`/testing?${params.toString()}`);
  };

  const handleSectionChange = (sec: 'all' | 'semi-base' | 'formulation') => {
    setActiveSection(sec);
    const params = new URLSearchParams(searchParams.toString());
    params.set('section', sec);
    setPage(1);
    router.push(`/testing?${params.toString()}`);
  };

  return (
    <RoleRouteGuard
      allowedRoles={[
        'QC_ANALYST',
        'ANALYST',
        'TESTING_ANALYST',
        'SUPER_ADMIN',
        'ADMIN',
        'HOD',
        'MANAGER',
        'DEPUTY_MANAGER',
        'SHIFT_INCHARGE',
        'ASSISTANT_MANAGER',
      ]}
      moduleName="Analytical Testing Workstation"
    >
      <div className="space-y-6">
      {/* Title & Navigation Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-navy-950 tracking-tight flex items-center gap-2">
            <FileSpreadsheet className="h-6 w-6 text-teal-700" />
            <span>Analyst Execution &amp; Testing Worksheets</span>
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsLabDocsModalOpen(true)}
            className="border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 font-bold text-xs cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
            <span>Lab Documentation</span>
          </Button>
        </div>
      </div>

      {/* Laboratory Tabs (All Labs hidden for QC_ANALYST; shows only assigned lab(s)) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {!isQcAnalyst && (
          <button
            onClick={() => handleLabChange('all')}
            className={cn(
              'flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer',
              isAllLabs
                ? 'bg-navy-950 text-white border-navy-950 shadow-sm'
                : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50 hover:text-slate-900'
            )}
          >
            <Layers className={cn('h-3.5 w-3.5', isAllLabs ? 'text-teal-400' : 'text-slate-400')} />
            <span>All Labs</span>
          </button>
        )}

        {visibleLabTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = !isAllLabs && activeLab.id === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => handleLabChange(tab.id)}
              className={cn(
                'flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all border cursor-pointer',
                isActive
                  ? 'bg-navy-950 text-white border-navy-950 shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200/90 hover:bg-slate-50 hover:text-slate-900'
              )}
            >
              <Icon className={cn('h-3.5 w-3.5', isActive ? 'text-teal-400' : 'text-slate-400')} />
              <span>{tab.name}</span>
            </button>
          );
        })}
      </div>

          {/* Section Sub-Tabs (All, Semi Basics, Formulation) */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1">Section:</span>
            {[
              { id: 'all', label: 'All Sections' },
              { id: 'semi-base', label: 'Semi Basics' },
              { id: 'formulation', label: 'Formulation' },
            ].map((sec) => (
              <button
                key={sec.id}
                onClick={() => handleSectionChange(sec.id as any)}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border',
                  activeSection === sec.id
                    ? 'bg-blue-50 text-blue-800 border-blue-200 font-bold shadow-2xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                )}
              >
                {sec.label}
              </button>
            ))}
          </div>

          {/* Work Assignment & View Mode Filter */}
          {isManager ? (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200/90 shadow-2xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assignment:</span>
                <button
                  type="button"
                  onClick={() => setSelectedAnalystFilter('ALL')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border inline-flex items-center gap-1.5',
                    selectedAnalystFilter === 'ALL'
                      ? 'bg-navy-950 text-white border-navy-950 font-bold shadow-2xs'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  )}
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>All Samples</span>
                  <span className={cn(
                    'text-[10px] px-1.5 py-0.2 rounded-full font-mono',
                    selectedAnalystFilter === 'ALL' ? 'bg-teal-500/30 text-teal-200 font-bold' : 'bg-slate-100 text-slate-600'
                  )}>
                    {allLabSamples.length}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedAnalystFilter('MY_WORK')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border inline-flex items-center gap-1.5',
                    selectedAnalystFilter === 'MY_WORK'
                      ? 'bg-teal-700 text-white border-teal-700 font-bold shadow-2xs ring-2 ring-teal-200'
                      : 'bg-white text-teal-800 border-teal-200 hover:bg-teal-50'
                  )}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-teal-400" />
                  <span>Assigned to Me</span>
                  <span className={cn(
                    'text-[10px] px-1.5 py-0.2 rounded-full font-mono font-bold',
                    selectedAnalystFilter === 'MY_WORK' ? 'bg-white text-teal-900' : 'bg-teal-100 text-teal-900'
                  )}>
                    {myAssignedCount}
                  </span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] text-slate-500 font-medium">Filter by Analyst:</span>
                <select
                  value={selectedAnalystFilter}
                  onChange={(e) => setSelectedAnalystFilter(e.target.value)}
                  className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none bg-white font-medium text-slate-700 cursor-pointer"
                >
                  <option value="ALL">All Analysts (Facility)</option>
                  <option value="MY_WORK">★ Assigned to Me ({myAssignedCount})</option>
                  {allAnalystsList.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.lab})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 bg-teal-50/70 p-3 rounded-xl border border-teal-200/80 shadow-2xs">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-teal-700 text-white inline-flex items-center gap-1.5 shadow-2xs">
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>My Assigned Testing Queue</span>
                </span>
                <span className="text-xs font-semibold text-teal-900 bg-white px-2.5 py-1 rounded-lg border border-teal-200 shadow-2xs">
                  Assigned to Me: <strong className="font-mono">{samplesList.length}</strong>
                </span>
                <span className="text-xs font-semibold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200 shadow-2xs">
                  In Progress:{' '}
                  <strong className="font-mono">
                    {samplesList.filter((s) => isSampleInProgressStatus(s.status)).length}
                  </strong>
                </span>
                <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200 shadow-2xs">
                  Completed:{' '}
                  <strong className="font-mono">
                    {samplesList.filter((s) => isSampleCompletedStatus(s.status)).length}
                  </strong>
                </span>
              </div>
              <div className="text-xs font-bold text-teal-900 bg-white px-3 py-1 rounded-lg border border-teal-200 shadow-2xs">
                {samplesList.length} {samplesList.length === 1 ? 'Assigned Sample' : 'Assigned Samples'}
              </div>
            </div>
          )}

          {/* Universal Search & Quick Filters Toolbar */}
          <div className="bg-white rounded-xl border border-slate-200/90 p-4 shadow-2xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by A. No., Sample ID, Product Title, or Batch No..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none text-slate-900 placeholder:text-slate-400 bg-white font-medium"
                />
              </div>

              <div>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none bg-white font-medium text-slate-700 cursor-pointer"
                >
                  <option value="">All Sample Statuses</option>
                  <option value="REGISTERED">Registered / Pending Analysis</option>
                  <option value="IN_TESTING">In Testing / Analysis</option>
                  <option value="TESTING_COMPLETE">Testing Complete</option>
                  <option value="UNDER_REVIEW">Under Quality Review</option>
                  <option value="APPROVED">Approved / Released</option>
                </select>
              </div>

              <div>
                <select
                  value={stageFilter}
                  onChange={(e) => setStageFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none bg-white font-medium text-slate-700 cursor-pointer"
                >
                  <option value="">All Stages / Types</option>
                  <option value="RAW_MATERIAL">Raw Material</option>
                  <option value="PACKING_MATERIAL">Packing Material</option>
                  <option value="INTERMEDIATE">Intermediate / Semi Base</option>
                  <option value="IN_PROCESS">In-Process</option>
                  <option value="FINISHED_PRODUCT">Finished Product</option>
                  <option value="STABILITY">Stability Protocol</option>
                </select>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('');
                    setStageFilter('');
                    setActiveSection('all');
                  }}
                  className="w-full text-xs border-slate-200 text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3 mr-1.5 text-slate-400" />
                  <span>Reset Filters</span>
                </Button>
              </div>
            </div>
          </div>

          {/* MAIN SAMPLES & ANALYST EXECUTION TABLE — EXACT MATCH TO SAMPLE REGISTRATION */}
          <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/90 text-slate-600 uppercase tracking-wider font-bold select-none whitespace-nowrap">
                    {/* 1. A. No. */}
                    <th className="py-2.5 px-2.5">
                      <span>A. No.</span>
                    </th>

                    {/* 2. Date & Time */}
                    <th className="py-2.5 px-2.5">
                      <span>Date &amp; Time</span>
                    </th>

                    {/* 3. Product Title */}
                    <th className="py-2.5 px-2.5 min-w-[150px] max-w-[210px]">
                      <span>Product Title</span>
                    </th>

                    {/* 4. Sample ID */}
                    <th className="py-2.5 px-2.5">
                      <span>Sample ID</span>
                    </th>

                    {/* 5. Stage / Type */}
                    <th className="py-2.5 px-2.5">
                      <span>Stage / Type</span>
                    </th>

                    {/* 6. Qty. of Sample */}
                    <th className="py-2.5 px-2.5">
                      <span>Qty. of Sample</span>
                    </th>

                    {/* 7. Batch No. / Lot No. */}
                    <th className="py-2.5 px-2.5">
                      <span>Batch No. / Lot No.</span>
                    </th>

                    {/* 8. MFG Date */}
                    <th className="py-2.5 px-2.5">
                      <span>MFG Date</span>
                    </th>

                    {/* 9. EXP Date */}
                    <th className="py-2.5 px-2.5">
                      <span>EXP Date</span>
                    </th>

                    {/* 10. Submitted By */}
                    <th className="py-2.5 px-2.5">
                      <span>Submitted By</span>
                    </th>

                    {/* 11. Received By */}
                    <th className="py-2.5 px-2.5">
                      <span>Received By</span>
                    </th>

                    {/* 12. Analyst Execution & Actions */}
                    <th className="py-2.5 px-2.5 text-right">
                      <span>Analysis Execution</span>
                    </th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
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
                        <td className="py-3.5 px-3.5 text-right"><div className="h-7 bg-slate-200 rounded w-28 ml-auto" /></td>
                      </tr>
                    ))
                  ) : isError ? (
                    <tr>
                      <td colSpan={12} className="py-12 px-4 text-center">
                        <div className="max-w-md mx-auto p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 space-y-2">
                          <div className="flex items-center justify-center gap-2 font-bold text-sm">
                            <AlertTriangle className="h-5 w-5 text-rose-600" />
                            <span>Failed to Load Sampling Records</span>
                          </div>
                          <p className="text-xs text-rose-600">
                            Could not synchronize with laboratory database. Please verify backend connection.
                          </p>
                          <Button size="sm" variant="outline" onClick={() => refetch()} className="border-rose-300 text-rose-700 bg-white">
                            <RotateCcw className="h-3.5 w-3.5 mr-1" />
                            <span>Retry</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ) : samplesList.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-14 px-4 text-center">
                        <div className="max-w-sm mx-auto space-y-3">
                          <div className="h-12 w-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto shadow-2xs">
                            <FlaskConical className="h-6 w-6 text-slate-400" />
                          </div>
                          <h4 className="text-sm font-bold text-navy-950">No Assigned Samples in Queue</h4>
                          <p className="text-xs text-slate-500 leading-relaxed">
                            {isAnalyst
                              ? `No active samples are currently assigned to you (${(user?.fullName || 'Personnel').replace(/\s*\([^)]*\)/g, '').trim()}) for ${isAllLabs ? 'any laboratory' : activeLab.name}.`
                              : selectedAnalystFilter === 'MY_WORK'
                              ? `No active samples are currently assigned to you (${(user?.fullName || 'Personnel').replace(/\s*\([^)]*\)/g, '').trim()}) for ${isAllLabs ? 'any laboratory' : activeLab.name}.`
                              : `No analytical samples have been registered for ${isAllLabs ? 'any laboratory' : activeLab.name} yet.`}
                          </p>
                          {isManager && (
                            <Link href="/samples">
                              <Button size="sm" variant="primary" className="bg-navy-900 text-white text-xs font-semibold">
                                <PlusCircle className="h-3.5 w-3.5 text-teal-400 mr-1" />
                                <span>Go to Sample Registration</span>
                              </Button>
                            </Link>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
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
                      const receivedText = sample.accessionedBy?.fullName || sample.assignedTo?.fullName || 'QC Intake Officer';

                      const sampleTests = getTestsForSample(sample);

                      const isAskprolItem =
                        (sample.sampleCode || '').toUpperCase().includes('ASK') ||
                        (sample.nomenclature || '').toLowerCase().includes('askprol') ||
                        (sample.materialName || '').toLowerCase().includes('askprol');

                      return (
                        <React.Fragment key={sample.id}>
                          <tr className="hover:bg-slate-50/90 transition-colors group">
                            {/* 1. A. No. */}
                            <td className="py-2.5 px-2.5 font-mono font-bold text-navy-950 group-hover:text-teal-700 text-xs whitespace-nowrap">
                              <span>{sample.accessionNo || 'A-0001'}</span>
                            </td>

                            {/* 2. Date & Time */}
                            <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {formatDateTime(sample.samplingDate, 'dd/MM/yyyy HH:mm')}
                            </td>

                            {/* 3. Product Title */}
                            <td className="py-2.5 px-2.5 min-w-[150px] max-w-[210px]">
                              <div className="font-semibold text-slate-900 line-clamp-1 group-hover:text-navy-950">
                                {sample.nomenclature || sample.materialName}
                              </div>
                              {sample.submissions && sample.submissions.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1.5">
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
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Assigned Analyst Status Badge */}
                              {(() => {
                                const matchingStoredTask = storedTasks.find((t) => {
                                  const tCode = (t.sampleId || t.accessionNo || '').toUpperCase();
                                  const sCode = (sample.sampleCode || sample.accessionNo || sample.sampleId || '').toUpperCase();
                                  return tCode === sCode;
                                });
                                const isMine = isAssignedToUser(sample, user) || (matchingStoredTask && isAssignedToUser(matchingStoredTask, user));
                                const assignedName = sample.assignedTo?.fullName || matchingStoredTask?.assignedAnalystName;

                                return (
                                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                    {isMine ? (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-bold px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 border border-teal-300 shadow-2xs">
                                        <CheckCircle2 className="w-2.5 h-2.5 text-teal-700" />
                                        <span>Assigned to You</span>
                                      </span>
                                    ) : assignedName ? (
                                      <span className="inline-flex items-center gap-1 text-[9px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                                        <span>👤 {assignedName}</span>
                                      </span>
                                    ) : (
                                      <span className="text-[9px] text-slate-400 italic">Unassigned</span>
                                    )}
                                    {matchingStoredTask?.priority === 'URGENT' && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                        Urgent Task
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>

                            {/* 4. Sample ID */}
                            <td className="py-2.5 px-2.5 font-mono font-bold text-teal-800 whitespace-nowrap">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span>{sample.sampleCode}</span>
                                {(sample.priority === 'URGENT' || sample.priority === 'STAT') && (
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300 animate-pulse">
                                    Urgent
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* 5. Stage / Type */}
                            <td className="py-2.5 px-2.5">
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 inline-block whitespace-nowrap">
                                {(sample.stageType || (sample.sampleType ? sample.sampleType.replace(/_/g, ' ') : '—')).replace(/^\[(Semi Basics?|Semi Base|Formulation)\]\s*/i, '')}
                              </span>
                            </td>

                            {/* 6. Qty. of Sample */}
                            <td className="py-2.5 px-2.5 font-mono text-slate-700 whitespace-nowrap">
                              {sample.sampleQty} {sample.unit}
                            </td>

                            {/* 7. Batch No. / Lot No. */}
                            <td className="py-2.5 px-2.5">
                              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200/70 inline-block whitespace-nowrap">
                                {batchLotText}
                              </span>
                            </td>

                            {/* 8. MFG Date */}
                            <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {mfgFormatted}
                            </td>

                            {/* 9. EXP Date */}
                            <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                              {expFormatted}
                            </td>

                            {/* 10. Submitted By */}
                            <td className="py-2.5 px-2.5 text-slate-700 text-xs max-w-[110px] truncate" title={submittedText}>
                              {submittedText}
                            </td>

                            {/* 11. Received By & Assigned Analyst */}
                            <td className="py-2.5 px-2.5 text-slate-700 text-xs whitespace-nowrap">
                              {(() => {
                                const match = String(receivedText || '').match(/^(.+?)\s*\(([^)]+)\)\s*$/);
                                const recName = match ? match[1].trim() : receivedText;
                                const recRole = match ? match[2].trim() : '';
                                const assignedClean = sample.assignedTo?.fullName
                                  ? sample.assignedTo.fullName.replace(/\s*\([^)]*\)\s*/g, '').trim()
                                  : '';
                                return (
                                  <div className="flex flex-col leading-tight">
                                    <span className="font-medium text-slate-800">{recName}</span>
                                    {recRole && (
                                      <span className="text-[10px] text-slate-500 mt-0.5">{recRole}</span>
                                    )}
                                    {assignedClean && (
                                      <span className="text-[10px] text-teal-700 font-semibold mt-0.5">
                                        Assigned: {assignedClean}
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </td>

                            {/* 12. Analyst Execution Actions */}
                            <td className="py-2.5 px-2.5 text-right whitespace-nowrap">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setCalcSampleId(sample.id)}
                                  className="h-7 px-2.5 rounded-lg text-xs font-bold border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                  title="Open Multi-Sheet Calculation Workbook"
                                >
                                  <FileSpreadsheet className="h-3 w-3 text-indigo-600" />
                                  <span>Calculation Sheet</span>
                                </button>

                                {(() => {
                                  const excelSheets = ((sample as any).sampleCalcSheets || []) as any[];
                                  const doneCount = excelSheets.filter((s) =>
                                    ['SUBMITTED', 'CHECKED', 'APPROVED'].includes(s.status)
                                  ).length;
                                  return (
                                    <>
                                      <button
                                        type="button"
                                        disabled={atmLoadingId === sample.id}
                                        onClick={() => handleOpenViewAtm(sample)}
                                        className="h-7 px-2.5 rounded-lg text-xs font-bold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                                        title="View Linked Master ATM PDF (Read-Only)"
                                      >
                                        <FileText className="h-3 w-3 text-teal-600" />
                                        <span>{atmLoadingId === sample.id ? 'Loading...' : 'View ATM'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setWorkspaceSampleId(sample.id)}
                                        className="h-7 px-2.5 rounded-lg text-xs font-bold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                        title="Open Embedded Excel Calculation Sheets & ATM Workspace"
                                      >
                                        <FileSpreadsheet className="h-3 w-3 text-emerald-600" />
                                        <span>
                                          Calculation Sheets{excelSheets.length > 0 ? ` (${doneCount}/${excelSheets.length})` : ''}
                                        </span>
                                      </button>
                                    </>
                                  );
                                })()}

                                {canViewDocs && (() => {
                                  const statusStr = String(sample.status || '');
                                  const isDone = isSampleCompletedStatus(statusStr);
                                  const isInProgress = isSampleInProgressStatus(statusStr);

                                  if (isDone) {
                                    return (
                                      <span className="h-7 px-2.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-300 inline-flex items-center gap-1 shadow-2xs">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>Completed</span>
                                      </span>
                                    );
                                  }

                                  if (isInProgress) {
                                    return (
                                      <>
                                        <span className="h-7 px-2 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-300 inline-flex items-center gap-1.5 shadow-2xs">
                                          <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                                          <span>In Progress</span>
                                        </span>
                                        {canExecuteTesting && (
                                          <Button
                                            size="sm"
                                            variant="primary"
                                            onClick={() => handleOpenWorksheetModal(sample)}
                                            className="h-7 text-xs bg-navy-900 hover:bg-navy-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                                          >
                                            <FileSpreadsheet className="h-3 w-3 text-teal-400" />
                                            <span>Execute Test</span>
                                          </Button>
                                        )}
                                      </>
                                    );
                                  }

                                  if (!canExecuteTesting) {
                                    return (
                                      <span className="h-7 px-2 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center">
                                        View Only
                                      </span>
                                    );
                                  }

                                  return (
                                    <Button
                                      size="sm"
                                      variant="primary"
                                      onClick={async () => {
                                        await handleExecuteAnalysis(sample);
                                        handleOpenWorksheetModal(sample);
                                      }}
                                      disabled={executingSampleId === sample.id}
                                      className="h-7 text-xs bg-navy-900 hover:bg-navy-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                                    >
                                      {executingSampleId === sample.id ? (
                                        <Loader2 className="h-3 w-3 animate-spin text-teal-300" />
                                      ) : (
                                        <Play className="h-3 w-3 text-teal-400" />
                                      )}
                                      <span>Execute Test</span>
                                    </Button>
                                  );
                                })()}

                                <button
                                  type="button"
                                  onClick={() => setCalcSampleId(sample.id)}
                                  className="h-7 px-2.5 rounded-lg text-xs font-bold border border-indigo-300 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                  title="Open Multi-Sheet Calculation Workbook"
                                >
                                  <FileSpreadsheet className="h-3 w-3 text-indigo-600" />
                                  <span>Calculation Sheet</span>
                                </button>

                                {(() => {
                                  const excelSheets = ((sample as any).sampleCalcSheets || []) as any[];
                                  const doneCount = excelSheets.filter((s) =>
                                    ['SUBMITTED', 'CHECKED', 'APPROVED'].includes(s.status)
                                  ).length;
                                  return (
                                    <>
                                      <button
                                        type="button"
                                        disabled={atmLoadingId === sample.id}
                                        onClick={() => handleOpenViewAtm(sample)}
                                        className="h-7 px-2.5 rounded-lg text-xs font-bold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
                                        title="View Linked Master ATM PDF (Read-Only)"
                                      >
                                        <FileText className="h-3 w-3 text-teal-600" />
                                        <span>{atmLoadingId === sample.id ? 'Loading...' : 'View ATM'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setWorkspaceSampleId(sample.id)}
                                        className="h-7 px-2.5 rounded-lg text-xs font-bold border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                        title="Open Embedded Excel Calculation Sheets & ATM Workspace"
                                      >
                                        <FileSpreadsheet className="h-3 w-3 text-emerald-600" />
                                        <span>
                                          Calculation Sheets{excelSheets.length > 0 ? ` (${doneCount}/${excelSheets.length})` : ''}
                                        </span>
                                      </button>
                                    </>
                                  );
                                })()}

                                {canViewDocs && (() => {
                                  const rowProd = getProductForTest(sample);
                                  const rowDocs = rowProd?.documents || [];
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => openMethodDocsForSample(sample)}
                                      className="h-7 px-2 rounded-lg text-xs font-bold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                                      title="View Product Specification & STP"
                                    >
                                      <FileText className="h-3 w-3 text-teal-600" />
                                      <span>View STP{rowDocs.length > 0 ? ` (${rowDocs.length})` : ''}</span>
                                    </button>
                                  );
                                })()}

                                {isAskprolItem && (
                                  <Link
                                    href={`/askprol?batchNumber=${batchLotText}&sampleCode=${sample.sampleCode}&stage=${sample.stageType || sample.sampleType}`}
                                    className="h-7 px-2 rounded-lg text-xs font-bold bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-300 inline-flex items-center gap-1 transition-colors shadow-2xs"
                                    title="Open official ATM-003 testing worksheet"
                                  >
                                    <Beaker className="h-3 w-3 text-purple-600" />
                                    <span>ATM-003</span>
                                  </Link>
                                )}
                              </div>
                            </td>
                          </tr>
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Bar */}
            <div className="p-4 border-t border-slate-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white text-xs">
              <div className="text-slate-500">
                {meta.total > 0 ? (
                  <span>
                    Showing <strong className="text-slate-800">{(meta.page - 1) * meta.limit + 1}</strong> to{' '}
                    <strong className="text-slate-800">
                      {Math.min(meta.page * meta.limit, meta.total)}
                    </strong>{' '}
                    of <strong className="text-slate-800">{meta.total}</strong> records
                  </span>
                ) : (
                  <span>No records to display</span>
                )}
              </div>

              {meta.totalPages > 1 && (
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={meta.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="h-8 text-xs border-slate-200"
                  >
                    Previous
                  </Button>
                  <span className="px-2 text-slate-600 font-medium">
                    Page {meta.page} of {meta.totalPages}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={meta.page >= meta.totalPages}
                    onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                    className="h-8 text-xs border-slate-200"
                  >
                    Next
                  </Button>
                </div>
              )}
            </div>
          </div>







      {/* Test Execution / Worksheet Modal */}
      {worksheetSample && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden">
            {/* Modal Top Header with View STP Button next to Close */}
            <div className="px-5 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-navy-950 truncate">
                  Test Execution Worksheet — {worksheetSample.sampleCode}
                </h3>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {worksheetSample.nomenclature || worksheetSample.materialName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openMethodDocsForSample(worksheetSample)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  title="View Product Specification & STP"
                >
                  <FileText className="h-3.5 w-3.5 text-teal-600" />
                  <span>View STP</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWorksheetSample(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors cursor-pointer"
                  aria-label="Close modal"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitWorksheet} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Observed Result / Assay Value
                </label>
                <input
                  type="text"
                  value={worksheetResult}
                  onChange={(e) => setWorksheetResult(e.target.value)}
                  placeholder="e.g. 99.4% w/w (Complies with USP)"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none text-slate-900"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Specification Outcome
                </label>
                <select
                  value={worksheetOutcome}
                  onChange={(e) => setWorksheetOutcome(e.target.value as 'WITHIN_SPEC' | 'OUT_OF_SPEC')}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none bg-white text-slate-800 font-medium"
                >
                  <option value="WITHIN_SPEC">Within Specification (Pass)</option>
                  <option value="OUT_OF_SPEC">Out of Specification (OOS)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Analyst Remarks / Observations
                </label>
                <textarea
                  rows={3}
                  value={worksheetRemarks}
                  onChange={(e) => setWorksheetRemarks(e.target.value)}
                  placeholder="Enter instrument notes, dilution details, or compendial observations..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none text-slate-900"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setWorksheetSample(null)}
                  className="text-xs border-slate-200"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={isSubmittingWorksheet}
                  className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold inline-flex items-center gap-1.5"
                >
                  {isSubmittingWorksheet ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  )}
                  <span>Submit Test Result</span>
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Folder Dossier Modal for Analysts */}
      <ProductFolderViewerModal
        isOpen={folderModalOpen}
        onClose={() => {
          setFolderModalOpen(false);
          setSelectedFolderProduct(null);
        }}
        product={selectedFolderProduct}
        readOnly={true}
      />

      <LabDocumentationModal
        isOpen={isLabDocsModalOpen}
        onClose={() => setIsLabDocsModalOpen(false)}
        laboratory={isAllLabs ? 'ALL' : activeLab.key}
      />

      <CalculationWorkbookModal
        isOpen={!!calcSampleId}
        onClose={() => setCalcSampleId(null)}
        sampleId={calcSampleId}
        mode="analyst"
        onUpdated={() => refetch()}
      />

      <TestExecutionWorkspaceModal
        isOpen={!!workspaceSampleId}
        onClose={() => setWorkspaceSampleId(null)}
        sampleId={workspaceSampleId}
        mode="analyst"
        userRole={user?.role}
        onUpdated={() => refetch()}
      />

      {/* Read-Only ATM PDF Viewer Modal (No Download / Edit / Delete) */}
      {atmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-5xl h-[88vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold truncate">
                  Master ATM (Read-Only) — {atmModal.sampleCode} ({atmModal.productName})
                </h3>
                <p className="text-[11px] text-slate-300 truncate">{atmModal.title}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold text-teal-300">
                  View-Only • Download Disabled
                </span>
                <button
                  type="button"
                  onClick={() => setAtmModal(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
                  aria-label="Close ATM Viewer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100">
              <iframe
                src={`${productService.getDocumentViewUrl(atmModal.docId)}#toolbar=0&navpanes=0`}
                className="w-full h-full border-0 bg-white"
                title={atmModal.title}
              />
            </div>
          </div>
        </div>
      )}
    </div>
    </RoleRouteGuard>
  );
}

export default function TestingPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500">
          <FlaskConical className="h-6 w-6 animate-spin mx-auto mb-2 text-teal-600" />
          <span>Loading Analyst Execution Workstation...</span>
        </div>
      }
    >
      <TestingPageContent />
    </Suspense>
  );
}
