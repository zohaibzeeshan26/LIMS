'use client';

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { samplingService } from '@/services/sampling.service';
import { userService } from '@/services/user.service';
import { Modal } from '@/components/ui/Modal';
import { cn } from '@/lib/utils';
import { getSampleSection, getUserLabAccess, getRoutineEscalationInfo } from '@/types/lims';
import { hasPermission } from '@/lib/rbac';
import { formatDateTime } from '@/lib/date';
import { AnalystUserOption, isAnalystRole } from '@/lib/analysts';
import { auditService } from '@/services/audit.service';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import {
  UserCheck,
  PlusCircle,
  Search,
  Filter,
  FlaskConical,
  ShieldAlert,
  Microscope,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Calendar,
  Layers,
  Sparkles,
  FileText,
  User,
  Tag,
  Eye,
  Check,
  ChevronDown,
  Lock,
} from 'lucide-react';

export interface TaskItem {
  id: string;
  taskCode: string;
  sampleId: string;
  sampleName: string;
  laboratory: 'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN';
  section?: 'semi-base' | 'formulation';
  assignedAnalystName: string;
  assignedAnalystId: string;
  testProtocol: string;
  priority: 'STAT' | 'URGENT' | 'ROUTINE';
  shift: string;
  dueDate: string;
  assignedDate: string;
  status: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED';
  instructions?: string;
  isAssignedByManager?: boolean;
  // All Sampling fields matching /samples
  accessionNo?: string;
  samplingDate?: string;
  stageType?: string;
  sampleQty?: number | string;
  unit?: string;
  lotNumber?: string;
  mfgDate?: string;
  expDate?: string;
  submittedBy?: string;
  receivedBy?: string;
}

function getSampleLabKey(s: any): 'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN' {
  const labRaw = (
    s.laboratoryType ||
    (typeof s.laboratory === 'string'
      ? s.laboratory
      : (s.laboratory as any)?.name || (s.laboratory as any)?.code) ||
    ''
  ).toString().toUpperCase();
  const code = (s.sampleCode || s.accessionNo || s.sampleId || '').toString().toUpperCase();

  if (labRaw.includes('PEN') || code.includes('PEN') || code.startsWith('PEN/')) {
    return 'PENICILLIN';
  }
  if (
    labRaw.includes('CEPH') ||
    labRaw.includes('SAF') ||
    labRaw.includes('SEF') ||
    labRaw.includes('CEP') ||
    code.includes('CEPH') ||
    code.includes('CEP') ||
    code.startsWith('CEPH/')
  ) {
    return 'CEPHALOSPORIN';
  }
  return 'GENERAL';
}

function normalizeLabKey(lab: any): 'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN' {
  if (!lab) return 'GENERAL';
  if (typeof lab === 'object') {
    return getSampleLabKey(lab);
  }
  const str = String(lab).trim().toUpperCase();
  if (str.includes('PEN')) return 'PENICILLIN';
  if (str.includes('CEPH') || str.includes('CEP') || str.includes('SAF') || str.includes('SEF')) return 'CEPHALOSPORIN';
  return 'GENERAL';
}

const LAB_FACILITIES = [
  {
    id: 'general',
    key: 'GENERAL' as const,
    name: 'General Lab',
    shortLabel: 'General Lab',
    icon: FlaskConical,
    activeBorder: 'border-indigo-500',
    activeBg: 'bg-indigo-50/50 ring-1 ring-indigo-400/30 shadow-sm',
    iconBgActive: 'bg-indigo-600 text-white',
    badgeActive: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  },
  {
    id: 'cephalosporin',
    key: 'CEPHALOSPORIN' as const,
    name: 'Cephalosporin Lab',
    shortLabel: 'Cephalosporin Lab',
    icon: ShieldAlert,
    activeBorder: 'border-emerald-500',
    activeBg: 'bg-emerald-50/50 ring-1 ring-emerald-400/30 shadow-sm',
    iconBgActive: 'bg-emerald-600 text-white',
    badgeActive: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  {
    id: 'penicillin',
    key: 'PENICILLIN' as const,
    name: 'Penicillin Lab',
    shortLabel: 'Penicillin Lab',
    icon: Microscope,
    activeBorder: 'border-purple-500',
    activeBg: 'bg-purple-50/50 ring-1 ring-purple-400/30 shadow-sm',
    iconBgActive: 'bg-purple-600 text-white',
    badgeActive: 'bg-purple-100 text-purple-800 border-purple-200',
  },
];

function getTaskSection(task: Partial<TaskItem>): 'semi-base' | 'formulation' {
  if (task.section) return task.section;
  const sampleId = (task.sampleId || '').toUpperCase();
  const sampleName = (task.sampleName || '').toLowerCase();
  if (
    sampleId.includes('/SB-') ||
    sampleId.includes('/SB/') ||
    sampleId.includes('/SB') ||
    sampleId.includes('SB-') ||
    sampleId.includes('SEMI') ||
    sampleName.includes('raw material') ||
    sampleName.includes('active')
  ) {
    return 'semi-base';
  }
  return 'formulation';
}

const DEFAULT_INITIAL_TASKS: TaskItem[] = [];



const TEST_PROTOCOLS = [
  'HPLC Potency Assay & Chromatographic Purity',
  'Dissolution Profile & Drug Release Rate',
  'Sterility & Bacterial Endotoxin Test (LAL)',
  'Uniformity of Dosage Units & Weight Variation',
  'Loss on Drying (LOD) & Water Content by KF',
  'Related Substances & Organic Impurities',
  'Particulate Matter & Clarity of Solution',
  'pH & Optical Rotation Verification',
];

function TaskAssignmentPageInner() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const labParam = searchParams.get('lab')?.toLowerCase();
  const sectionParam = searchParams.get('section')?.toLowerCase();
  const userLabAccess = useMemo(() => getUserLabAccess(user), [user]);
  const isRestrictedToLab = userLabAccess !== 'ALL';

  // Strict Laboratory Identification from query parameter (enforced to assigned lab when restricted)
  const activeLabKey: 'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN' = useMemo(() => {
    if (isRestrictedToLab) return userLabAccess as 'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN';
    if (labParam === 'cephalosporin' || labParam === 'ceph' || labParam === 'saf' || labParam === 'cp' || labParam === 'sef') return 'CEPHALOSPORIN';
    if (labParam === 'penicillin' || labParam === 'pen' || labParam === 'pl') return 'PENICILLIN';
    return 'GENERAL';
  }, [labParam, isRestrictedToLab, userLabAccess]);

  useEffect(() => {
    if (isRestrictedToLab) {
      const targetLabId = userLabAccess.toLowerCase();
      if (labParam && labParam !== targetLabId) {
        const params = new URLSearchParams(searchParams.toString());
        params.set('lab', targetLabId);
        router.replace(`/tasks?${params.toString()}`);
      }
    }
  }, [isRestrictedToLab, userLabAccess, labParam, searchParams, router]);

  const activeLabName = useMemo(() => {
    if (activeLabKey === 'CEPHALOSPORIN') return 'Cephalosporin Lab';
    if (activeLabKey === 'PENICILLIN') return 'Penicillin Lab';
    return 'General Lab';
  }, [activeLabKey]);

  // Section Selector: 'all' | 'semi-base' | 'formulation'
  const activeSection: 'all' | 'semi-base' | 'formulation' = useMemo(() => {
    if (sectionParam === 'semi-base' || sectionParam === 'semi_base' || sectionParam === 'sb') return 'semi-base';
    if (sectionParam === 'formulation' || sectionParam === 'form' || sectionParam === 'f') return 'formulation';
    return 'all';
  }, [sectionParam]);

  const selectLab = (labId: 'general' | 'cephalosporin' | 'penicillin') => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('lab', labId);
    router.push(`/tasks?${params.toString()}`);
  };

  const selectSection = (section: 'all' | 'semi-base' | 'formulation') => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('lab', activeLabKey.toLowerCase());
    if (section === 'all') {
      params.delete('section');
    } else {
      params.set('section', section);
    }
    router.push(`/tasks?${params.toString()}`);
  };

  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [isMounted, setIsMounted] = useState(false);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedPriority, setSelectedPriority] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');

  // Modal State
  const [isNewTaskModalOpen, setIsNewTaskModalOpen] = useState(false);
  const [activeTaskDetails, setActiveTaskDetails] = useState<TaskItem | null>(null);

  // New Task Form Fields (pre-targeted with active laboratory & section)
  const [newSampleId, setNewSampleId] = useState('');
  const [newSampleName, setNewSampleName] = useState('');
  const [newLab, setNewLab] = useState<'GENERAL' | 'CEPHALOSPORIN' | 'PENICILLIN'>(activeLabKey);
  const [newSection, setNewSection] = useState<'semi-base' | 'formulation'>('semi-base');
  const [newAnalystId, setNewAnalystId] = useState('');
  const [newProtocol, setNewProtocol] = useState(TEST_PROTOCOLS[0]);
  const [newPriority, setNewPriority] = useState<'URGENT' | 'ROUTINE'>('URGENT');
  const [newShift, setNewShift] = useState('Morning Shift (08:00 - 16:00)');
  const [newDueDate, setNewDueDate] = useState('2026-10-30');
  const [newInstructions, setNewInstructions] = useState('');

  // Keep newLab and newSection aligned
  useEffect(() => {
    setNewLab(activeLabKey);
  }, [activeLabKey]);

  // Check role permission: Super Admin, HOD, Manager, Deputy Manager, and Assistant Manager can assign samples (including self-assignment)
  const isHOD = user?.role === 'ADMIN' || (user?.role as string) === 'HOD';
  const canAssign = hasPermission(user, 'tasks.assign');

  const queryClient = useQueryClient();

  // Real Database Analysts Query (combined with system analysts)
  const { data: dbPersonnelData } = useQuery({
    queryKey: ['users-list-for-tasks'],
    queryFn: () => userService.getAll(),
    enabled: !!user && canAssign,
  });

  const allPersonnelList = useMemo<AnalystUserOption[]>(() => {
    if (!dbPersonnelData || !Array.isArray(dbPersonnelData)) return [];
    const analystRoles = new Set(['QC_ANALYST', 'ANALYST', 'TESTING_ANALYST']);
    return dbPersonnelData
      .filter((u: any) => {
        if (u.isActive === false) return false;
        const r = (u.role || '').toUpperCase();
        const rawLab = (u.assignedLab || u.allowedLabs?.[0] || '').toString().toUpperCase();
        if (!rawLab || rawLab === 'ALL') return false;
        const uLab = normalizeLabKey(rawLab);
        if (uLab !== activeLabKey) return false;

        if (analystRoles.has(r)) return true;
        if (r === 'DEPUTY_MANAGER' && (activeLabKey === 'CEPHALOSPORIN' || activeLabKey === 'PENICILLIN')) {
          return true;
        }
        if ((r === 'ASSISTANT_MANAGER' || r === 'SHIFT_INCHARGE') && activeLabKey === 'GENERAL') {
          return true;
        }
        return false;
      })
      .map((u: any) => ({
        id: u.id,
        employeeId: u.employeeId,
        name: u.fullName,
        username: u.username || u.employeeId?.toLowerCase() || '',
        email: u.email,
        role: u.role,
        department: u.department || 'Analytical QC',
        lab: normalizeLabKey(u.assignedLab || activeLabKey) as any,
      }));
  }, [dbPersonnelData, activeLabKey]);

  const formatPersonnelOptionLabel = (a: AnalystUserOption) => {
    const r = (a.role || '').toUpperCase();
    const roleLabel =
      r === 'DEPUTY_MANAGER'
        ? a.lab === 'CEPHALOSPORIN'
          ? 'Manager'
          : 'Deputy Manager'
        : r === 'ASSISTANT_MANAGER' || r === 'SHIFT_INCHARGE'
        ? 'Assistant Manager'
        : r === 'TESTING_ANALYST'
        ? 'Sr. Analyst'
        : 'QC Analyst';
    const labLabel =
      a.lab === 'CEPHALOSPORIN'
        ? 'Cephalosporin Lab'
        : a.lab === 'PENICILLIN'
        ? 'Penicillin Lab'
        : 'General Lab';
    const handle = a.username ? `@${a.username}` : a.employeeId || a.name;
    const isSelf = a.id === user?.id || (a.username && a.username.toLowerCase() === (user?.username || '').toLowerCase());
    return `${handle} — ${a.name} (${roleLabel} • ${labLabel})${isSelf ? ' [Self]' : ''}`;
  };

  // Row-level Sample Assignment Modal State
  const [isRowAssignModalOpen, setIsRowAssignModalOpen] = useState(false);
  const [targetSampleTask, setTargetSampleTask] = useState<TaskItem | null>(null);
  const [selectedAnalystId, setSelectedAnalystId] = useState<string>('');
  const [selectedProtocol, setSelectedProtocol] = useState<string>(TEST_PROTOCOLS[0]);
  const [selectedPriorityVal, setSelectedPriorityVal] = useState<'URGENT' | 'ROUTINE'>('URGENT');
  const [selectedShiftVal, setSelectedShiftVal] = useState<string>('Morning Shift (08:00 - 16:00)');
  const [selectedDueDateVal, setSelectedDueDateVal] = useState<string>('2026-10-30');
  const [selectedInstructionsVal, setSelectedInstructionsVal] = useState<string>('');
  const [assignError, setAssignError] = useState<string | null>(null);
  const [isAssignSubmitting, setIsAssignSubmitting] = useState(false);
  const [createTaskError, setCreateTaskError] = useState<string | null>(null);
  const [isCreatingTask, setIsCreatingTask] = useState(false);

  const openRowAssignModal = (task: TaskItem) => {
    setAssignError(null);
    setTargetSampleTask(task);
    const existing = allPersonnelList.find(
      (a) => a.id === task.assignedAnalystId || a.name === task.assignedAnalystName
    );
    setSelectedAnalystId(existing ? existing.id : allPersonnelList[0]?.id || '');
    setSelectedProtocol(task.testProtocol || TEST_PROTOCOLS[0]);
    setSelectedPriorityVal(task.priority === 'ROUTINE' ? 'ROUTINE' : 'URGENT');
    setSelectedShiftVal(task.shift || 'Morning Shift (08:00 - 16:00)');
    setSelectedDueDateVal(task.dueDate || new Date(Date.now() + 86400000 * 2).toISOString().split('T')[0]);

    // Special Instructions should NEVER auto-fill on Assign click — always start blank for manual input
    setSelectedInstructionsVal('');
    setIsRowAssignModalOpen(true);
  };

  const handleConfirmRowAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetSampleTask || isAssignSubmitting) return;

    const chosen = allPersonnelList.find((a) => a.id === selectedAnalystId) || allPersonnelList[0];
    if (!chosen) {
      setAssignError('Please select a qualified analyst or deputy/assistant manager.');
      return;
    }

    setAssignError(null);
    setIsAssignSubmitting(true);

    try {
      // Sync assignment directly to backend sample database if matched
      const matchingSample = availableSamples.find((s: any) =>
        s.id === targetSampleTask.sampleId ||
        s.sampleCode === targetSampleTask.sampleId ||
        s.accessionNo === targetSampleTask.sampleId ||
        s.accessionNo === targetSampleTask.accessionNo
      );

      if (matchingSample?.id) {
        await samplingService.update(matchingSample.id, {
          assignedToId: chosen.id,
          status: 'ASSIGNED_FOR_TESTING' as any,
          priority: selectedPriorityVal,
        });
      }

      const updated = tasks.map((t) => {
        if (t.id === targetSampleTask.id) {
          return {
            ...t,
            assignedAnalystId: chosen.id,
            assignedAnalystName: chosen.name,
            assignedAnalystUsername: chosen.username,
            testProtocol: selectedProtocol || t.testProtocol || 'Standard QC Verification Protocol',
            priority: selectedPriorityVal,
            shift: selectedShiftVal,
            dueDate: selectedDueDateVal,
            instructions: selectedInstructionsVal,
            status: 'IN_PROGRESS' as const,
            isAssignedByManager: true,
          };
        }
        return t;
      });

      saveTasks(updated);

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['samples-for-task-assignment'] }),
        queryClient.invalidateQueries({ queryKey: ['samples-paginated'] }),
        queryClient.invalidateQueries({ queryKey: ['samples-for-testing'] }),
      ]);

      // Notify other panels like testing & execution
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('lims-tasks-updated'));
      }

      // 21 CFR Part 11 Audit Trail for Task Assignment
      auditService.logActivity({
        action: 'TASK_ASSIGNED',
        entityName: 'SampleTask',
        entityId: targetSampleTask.id || targetSampleTask.sampleId,
        performedByName: user?.fullName || 'Deputy Manager',
        role: user?.role || 'DEPUTY_MANAGER',
        reasonForChange: `Assigned sample ${targetSampleTask.sampleId} (${targetSampleTask.sampleName}) to analyst ${chosen.name} (@${chosen.username || chosen.id}) for ${selectedProtocol}`,
        diffPayload: {
          details: `Assigned sample ${targetSampleTask.sampleId} to ${chosen.name} (@${chosen.username || chosen.id}) — Protocol: ${selectedProtocol} (${selectedPriorityVal})`,
          sampleId: targetSampleTask.sampleId,
          analystName: chosen.name,
          analystUsername: chosen.username,
          protocol: selectedProtocol,
          priority: selectedPriorityVal,
          assignedBy: user?.fullName,
        },
      });

      setIsRowAssignModalOpen(false);
      setTargetSampleTask(null);
    } catch (err: any) {
      setAssignError(err?.message || 'Failed to save sample assignment to PostgreSQL.');
    } finally {
      setIsAssignSubmitting(false);
    }
  };

  // Fetch real samples for sample picker and automatic task sync
  const { data: samplesData } = useQuery({
    queryKey: ['samples-for-task-assignment'],
    queryFn: () => samplingService.getAll({ limit: 100 }),
    refetchInterval: 4000,
  });

  const availableSamples = useMemo(() => {
    if (!samplesData) return [];
    if (Array.isArray(samplesData)) return samplesData;
    if (Array.isArray((samplesData as any)?.data)) return (samplesData as any).data;
    return [];
  }, [samplesData]);

  // Registered samples filtered for the active laboratory
  const labSpecificSamples = useMemo(() => {
    return availableSamples.filter((s: any) => getSampleLabKey(s) === activeLabKey);
  }, [availableSamples, activeLabKey]);

  // Clear any legacy localStorage mock tasks on mount
  useEffect(() => {
    setIsMounted(true);
    if (typeof window !== 'undefined') {
      localStorage.removeItem('city_pharma_lims_tasks');
    }
  }, []);

  // Sync tasks strictly from live registered database samples (no hardcoded/dummy tasks)
  useEffect(() => {
    if (!samplesData) return;

    setTasks((prevTasks) => {
      const prevBySampleId = new Map<string, TaskItem>();
      for (const pt of prevTasks) {
        if (pt.sampleId) prevBySampleId.set(pt.sampleId.trim().toUpperCase(), pt);
      }

      const syncedTasks: TaskItem[] = [];
      for (const s of availableSamples) {
        const sId = (s.sampleCode || s.accessionNo || s.sampleId || '').trim();
        if (!sId) continue;

        const existing = prevBySampleId.get(sId.toUpperCase());
        const sampleLab = getSampleLabKey(s);
        const sampleSec = getSampleSection(s);
        const sampleName = s.nomenclature || s.materialName || 'Analytical Sample Verification';

        const isTestsCompleted =
          Array.isArray(s.tests) &&
          s.tests.length > 0 &&
          s.tests.every((testItem: any) => testItem.status === 'COMPLETED' || testItem.status === 'VERIFIED');

        const hasAssignedAnalyst = Boolean(s.assignedToId);
        const targetStatus: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED' = isTestsCompleted
          ? 'COMPLETED'
          : s.status === 'COMPLETED' || s.status === 'REVIEW_PENDING' || s.status === 'APPROVED'
            ? 'COMPLETED'
            : hasAssignedAnalyst ||
              s.status === 'IN_PROGRESS' ||
              s.status === 'TESTING_IN_PROGRESS' ||
              s.status === 'TESTING' ||
              s.status === 'ASSIGNED_FOR_TESTING'
              ? 'IN_PROGRESS'
              : 'ASSIGNED';

        const cleanCode = sId.replace(/[^a-zA-Z0-9-]/g, '');
        const taskCode = existing?.taskCode || `TSK-${cleanCode}`;

        syncedTasks.push({
          id: existing?.id || `tsk-smp-${s.id}`,
          taskCode,
          sampleId: sId,
          sampleName,
          laboratory: sampleLab,
          section: sampleSec,
          assignedAnalystName: hasAssignedAnalyst
            ? s.assignedTo?.fullName || existing?.assignedAnalystName || 'Assigned Analyst'
            : 'Unassigned',
          assignedAnalystId: hasAssignedAnalyst ? s.assignedToId : '',
          testProtocol:
            existing?.testProtocol ||
            (sampleSec === 'semi-base'
              ? 'HPLC Potency Assay & Chromatographic Purity'
              : 'Uniformity of Dosage Units & Hardness Test'),
          priority: s.priority === 'ROUTINE' ? 'ROUTINE' : 'URGENT',
          shift: existing?.shift || 'Morning Shift (08:00 - 16:00)',
          dueDate:
            existing?.dueDate ||
            new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
          assignedDate: s.samplingDate
            ? new Date(s.samplingDate).toISOString().split('T')[0]
            : new Date().toISOString().split('T')[0],
          status: targetStatus,
          isAssignedByManager: targetStatus === 'IN_PROGRESS' || targetStatus === 'COMPLETED',
          instructions: existing?.instructions || '',
          accessionNo: s.accessionNo || s.sampleCode || '—',
          samplingDate: s.samplingDate || s.createdAt || new Date().toISOString(),
          stageType:
            s.stageType ||
            s.sampleType ||
            (sampleSec === 'semi-base' ? 'Raw Material' : 'Finished Product'),
          sampleQty: s.sampleQty || s.quantity || 100,
          unit: s.unit || s.quantityUnit || 'units',
          lotNumber: s.lotNumber || s.batchLotNumber || s.batch?.batchNumber || '—',
          mfgDate: s.mfgDate || s.manufacturingDate || s.batch?.manufacturingDate,
          expDate: s.expDate || s.expiryDate || s.batch?.expiryDate,
          submittedBy: s.submittedBy || s.submittedByUser?.fullName || 'Plant Production',
          receivedBy: s.accessionedBy?.fullName || s.receivedByUser?.fullName || 'QC Intake Officer',
        });
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('city_pharma_lims_tasks', JSON.stringify(syncedTasks));
      }
      return syncedTasks;
    });
  }, [samplesData, availableSamples]);

  // Listen to custom task updates across components and windows
  useEffect(() => {
    const handleSync = () => {
      const saved = localStorage.getItem('city_pharma_lims_tasks');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const normalized = parsed.map((item: any) => {
              const isAssigned =
                item.isAssignedByManager === true ||
                item.status === 'IN_PROGRESS' ||
                item.status === 'COMPLETED' ||
                (item.assignedAnalystName &&
                  !item.assignedAnalystName.toLowerCase().includes('rizwan') &&
                  !item.assignedAnalystName.toLowerCase().includes('lab analyst'));
              return {
                ...item,
                isAssignedByManager: isAssigned ? true : false,
                status: isAssigned && item.status === 'ASSIGNED' ? ('IN_PROGRESS' as const) : item.status,
              };
            });
            setTasks(normalized);
            return;
          }
        } catch (e) { }
      }
    };
    window.addEventListener('storage', handleSync);
    window.addEventListener('lims-tasks-updated', handleSync);
    return () => {
      window.removeEventListener('storage', handleSync);
      window.removeEventListener('lims-tasks-updated', handleSync);
    };
  }, []);

  const saveTasks = (newTaskList: TaskItem[]) => {
    setTasks(newTaskList);
    if (typeof window !== 'undefined') {
      localStorage.setItem('city_pharma_lims_tasks', JSON.stringify(newTaskList));
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateTaskError(null);
    setIsCreatingTask(true);

    try {
      const selectedAnalyst =
        allPersonnelList.find((a) => a.id === newAnalystId) ||
        allPersonnelList[0] || {
          id: 'UNASSIGNED',
          name: 'Unassigned Analyst',
          username: 'unassigned',
          email: '',
          role: 'Analyst',
          department: 'QC',
          lab: 'ALL',
        };
      const generatedCode = `TSK-2026-${String(tasks.length + 1).padStart(3, '0')}`;
      const match = labSpecificSamples.find(
        (s: any) =>
          s.accessionNo === newSampleId ||
          s.sampleCode === newSampleId ||
          s.sampleId === newSampleId ||
          s.id === newSampleId
      );

      // Sync task assignment to backend sample database if matched
      if (match?.id && selectedAnalyst?.id && selectedAnalyst.id !== 'UNASSIGNED') {
        await samplingService.update(match.id, {
          assignedToId: selectedAnalyst.id,
          status: 'ASSIGNED_FOR_TESTING' as any,
          reasonForChange: `Task ${generatedCode} assigned to ${selectedAnalyst.name}`,
        });
        await queryClient.invalidateQueries({ queryKey: ['samples-for-task-assignment'] });
      }

      const newTask: TaskItem = {
        id: `tsk-${Date.now()}`,
        taskCode: generatedCode,
        sampleId: newSampleId || (newSection === 'semi-base' ? 'GL/SB-NEW' : 'GL/F-NEW'),
        sampleName: newSampleName || 'Analytical Sample Verification',
        laboratory: newLab,
        section: newSection,
        assignedAnalystName: selectedAnalyst.name,
        assignedAnalystId: selectedAnalyst.id,
        testProtocol: newProtocol,
        priority: newPriority,
        shift: newShift,
        dueDate: newDueDate,
        assignedDate: new Date().toISOString().split('T')[0],
        status: 'ASSIGNED',
        instructions: newInstructions,
        accessionNo: match?.accessionNo || `A-${String(tasks.length + 1).padStart(4, '0')}`,
        samplingDate: match?.samplingDate || new Date().toISOString(),
        stageType:
          match?.stageType ||
          match?.sampleType ||
          (newSection === 'semi-base' ? 'Raw Material' : 'Finished Product'),
        sampleQty: match?.sampleQty || match?.quantity || 100,
        unit: match?.unit || match?.quantityUnit || 'units',
        lotNumber: match?.lotNumber || match?.batchLotNumber || match?.batch?.batchNumber || 'BTH-2026-NEW',
        mfgDate: match?.mfgDate || match?.manufacturingDate || new Date().toISOString(),
        expDate: match?.expDate || match?.expiryDate || new Date(Date.now() + 730 * 24 * 60 * 60 * 1000).toISOString(),
        submittedBy: match?.submittedBy || match?.submittedByUser?.fullName || user?.fullName || 'Plant Production',
        receivedBy: match?.accessionedBy?.fullName || 'QC Intake Officer',
      };

      const updated = [newTask, ...tasks];
      saveTasks(updated);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('lims-tasks-updated'));
      }

      // 21 CFR Part 11 Audit Trail for Task Assignment Creation
      auditService.logActivity({
        action: 'TASK_ASSIGNED',
        entityName: 'SampleTask',
        entityId: newTask.id || newTask.taskCode,
        performedByName: user?.fullName || 'Deputy Manager',
        role: user?.role || 'DEPUTY_MANAGER',
        reasonForChange: `Created and assigned QC task ${newTask.taskCode} (${newTask.sampleName}) to analyst ${selectedAnalyst.name} (@${selectedAnalyst.username || selectedAnalyst.id})`,
        diffPayload: {
          details: `Task ${newTask.taskCode} assigned to ${selectedAnalyst.name} (@${selectedAnalyst.username || selectedAnalyst.id}) — Protocol: ${newTask.testProtocol} (${newTask.priority})`,
          taskCode: newTask.taskCode,
          sampleId: newTask.sampleId,
          analystName: selectedAnalyst.name,
          analystUsername: selectedAnalyst.username,
          protocol: newTask.testProtocol,
          priority: newTask.priority,
          shift: newTask.shift,
        },
      });

      setIsNewTaskModalOpen(false);
      setNewSampleId('');
      setNewSampleName('');
      setNewInstructions('');
    } catch (err: any) {
      setCreateTaskError(err?.message || 'Failed to assign analytical task.');
    } finally {
      setIsCreatingTask(false);
    }
  };

  const handleStatusChange = (taskId: string, newStatus: 'ASSIGNED' | 'IN_PROGRESS' | 'COMPLETED') => {
    const targetTask = tasks.find((t) => t.id === taskId);
    const isAssigned = newStatus === 'IN_PROGRESS' || newStatus === 'COMPLETED';
    const updated = tasks.map((t) => (t.id === taskId ? {
      ...t,
      status: newStatus,
      isAssignedByManager: isAssigned ? true : false,
    } : t));
    saveTasks(updated);

    if (targetTask) {
      // 21 CFR Part 11 Audit Trail for Task Status Change
      auditService.logActivity({
        action: 'TASK_STATUS_UPDATED',
        entityName: 'SampleTask',
        entityId: targetTask.id || targetTask.taskCode,
        performedByName: user?.fullName || 'QC Analyst',
        role: user?.role || 'ANALYST',
        reasonForChange: `Updated task ${targetTask.taskCode} status from ${targetTask.status} to ${newStatus}`,
        diffPayload: {
          details: `Task ${targetTask.taskCode} (${targetTask.sampleId}) status transitioned: ${targetTask.status} → ${newStatus}`,
          taskCode: targetTask.taskCode,
          sampleId: targetTask.sampleId,
          previousStatus: targetTask.status,
          newStatus: newStatus,
        },
      });
    }
  };

  // Tasks belonging specifically to the active laboratory
  const labTasks = useMemo(() => {
    return tasks.filter((t) => normalizeLabKey(t.laboratory) === activeLabKey);
  }, [tasks, activeLabKey]);

  // Section breakdown for active laboratory
  const allLabCount = labTasks.length;
  const semiBaseTasks = useMemo(() => labTasks.filter((t) => getTaskSection(t) === 'semi-base'), [labTasks]);
  const formulationTasks = useMemo(() => labTasks.filter((t) => getTaskSection(t) === 'formulation'), [labTasks]);

  const semiBaseCount = semiBaseTasks.length;
  const formulationCount = formulationTasks.length;

  const urgentTasksCount = useMemo(() => labTasks.filter((t) => t.priority === 'URGENT' || (t.priority as any) === 'STAT').length, [labTasks]);
  const semiBaseUrgentCount = useMemo(() => semiBaseTasks.filter((t) => t.priority === 'URGENT' || (t.priority as any) === 'STAT').length, [semiBaseTasks]);
  const formulationUrgentCount = useMemo(() => formulationTasks.filter((t) => t.priority === 'URGENT' || (t.priority as any) === 'STAT').length, [formulationTasks]);

  // Filtered task items strictly isolated by active laboratory AND selected section
  const filteredTasks = useMemo(() => {
    return tasks.filter((t) => {
      // 1. Strict Laboratory Isolation: only show tasks of the active lab
      if (normalizeLabKey(t.laboratory) !== activeLabKey) {
        return false;
      }

      // 2. Section Isolation: all, semi-base, formulation
      if (activeSection === 'semi-base' || activeSection === 'formulation') {
        if (getTaskSection(t) !== activeSection) {
          return false;
        }
      }

      const matchesSearch =
        searchTerm === '' ||
        (t.taskCode || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.sampleId || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.accessionNo || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.sampleName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.assignedAnalystName || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
        (t.testProtocol || '').toLowerCase().includes(searchTerm.toLowerCase());

      const matchesPriority = selectedPriority === 'ALL' || t.priority === selectedPriority;
      const matchesStatus = selectedStatus === 'ALL' || t.status === selectedStatus;

      return matchesSearch && matchesPriority && matchesStatus;
    });
  }, [tasks, activeLabKey, activeSection, searchTerm, selectedPriority, selectedStatus]);

  // Metrics for active section view
  const stats = useMemo(() => {
    const scope = activeSection === 'semi-base' ? semiBaseTasks : activeSection === 'formulation' ? formulationTasks : labTasks;
    const total = scope.length;
    const urgentCount = scope.filter((t) => t.priority === 'URGENT' || (t.priority as any) === 'STAT').length;
    const inProgress = scope.filter((t) => t.status === 'IN_PROGRESS').length;
    const assigned = scope.filter((t) => t.status === 'ASSIGNED').length;
    const completed = scope.filter((t) => t.status === 'COMPLETED').length;
    return { total, urgentCount, inProgress, assigned, completed };
  }, [activeSection, semiBaseTasks, formulationTasks, labTasks]);

  if (!isMounted) {
    return (
      <div className="flex items-center justify-center min-h-[300px]">
        <div className="h-6 w-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <RoleRouteGuard
      allowedRoles={[
        'SUPER_ADMIN',
        'ADMIN',
        'HOD',
        'MANAGER',
        'DEPUTY_MANAGER',
        'SHIFT_INCHARGE',
        'ASSISTANT_MANAGER',
      ]}
      requiredPermissions={['tasks.view', 'tasks.assign', 'tasks.edit']}
      moduleName="Sample Assignment & Task Board"
    >
      <div className="space-y-2.5 w-full max-w-full min-w-0 animate-in fade-in duration-300">
        {/* 1. Compact Header Banner with Inline Lab Switcher */}
        <div className="bg-white px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-blue-500/20">
              <UserCheck className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight truncate leading-tight">
                  {activeLabName} — Sample Assignment
                </h1>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 whitespace-nowrap">
                  {stats.total} {stats.total === 1 ? 'Task' : 'Tasks'}
                </span>
              </div>
            </div>
          </div>

          {!isRestrictedToLab && (
            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
              {LAB_FACILITIES.map((facility) => {
                const FacilityIcon = facility.icon;
                const isFacilityActive = activeLabKey === facility.key;
                const facilityTasksCount = tasks.filter(
                  (t) => normalizeLabKey(t.laboratory) === facility.key
                ).length;

                return (
                  <button
                    key={facility.id}
                    type="button"
                    onClick={() => selectLab(facility.id as any)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap',
                      isFacilityActive
                        ? 'bg-gradient-to-r from-[#0B3D91] to-[#0066FF] border-[#0052CC] text-white shadow-xs'
                        : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700 hover:border-blue-300'
                    )}
                  >
                    <FacilityIcon className={cn('h-3.5 w-3.5 shrink-0', isFacilityActive ? 'text-white' : 'text-slate-500')} />
                    <span>{facility.name}</span>
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.2 rounded-full font-mono',
                        isFacilityActive ? 'bg-white/20 text-white' : 'bg-slate-200/70 text-slate-700'
                      )}
                    >
                      {facilityTasksCount}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 2. Compact Section Tabs: All, Semi Basics, Formulation */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {[
            {
              key: 'all' as const,
              label: `All ${activeLabName}`,
              icon: FlaskConical,
              count: allLabCount,
              urgentCount: urgentTasksCount,
              inactiveBadgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            },
            {
              key: 'semi-base' as const,
              label: 'Semi Basics',
              icon: Layers,
              count: semiBaseCount,
              urgentCount: semiBaseUrgentCount,
              inactiveBadgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
            },
            {
              key: 'formulation' as const,
              label: 'Formulation',
              icon: Sparkles,
              count: formulationCount,
              urgentCount: formulationUrgentCount,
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
                    <span className={cn('text-xs font-bold truncate', isTabActive ? 'text-white' : 'text-slate-900')}>
                      {tab.label}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap',
                        isTabActive ? 'bg-white/20 text-white border-white/30' : tab.inactiveBadgeClass
                      )}
                    >
                      {tab.count}
                    </span>
                    {tab.urgentCount > 0 && (
                      <span
                        className={cn(
                          'text-[10px] font-bold px-1.5 py-0.5 rounded-full border inline-flex items-center gap-0.5 whitespace-nowrap',
                          isTabActive
                            ? 'bg-amber-400 text-amber-950 border-amber-300'
                            : 'bg-amber-50 text-amber-800 border-amber-300'
                        )}
                      >
                        <AlertTriangle className={cn('h-2.5 w-2.5 shrink-0', isTabActive ? 'text-amber-950' : 'text-amber-600')} />
                        <span>{tab.urgentCount} Urgent</span>
                      </span>
                    )}
                  </div>
                </div>
                {isTabActive && <CheckCircle2 className="h-4 w-4 text-white shrink-0" />}
              </button>
            );
          })}
        </div>

        {/* 3. Compact KPI Cards Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="px-3 py-2 rounded-xl border border-slate-200/90 bg-white shadow-2xs flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Total Tasks</div>
              <div className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">{stats.total}</div>
            </div>
            <span className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <UserCheck className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl border border-amber-200/70 bg-white shadow-2xs flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Pending Start</div>
              <div className="text-base sm:text-lg font-extrabold text-amber-700 leading-tight">{stats.assigned}</div>
            </div>
            <span className="h-7 w-7 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Clock className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl border border-blue-200/70 bg-white shadow-2xs flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">In Testing</div>
              <div className="text-base sm:text-lg font-extrabold text-blue-700 leading-tight">{stats.inProgress}</div>
            </div>
            <span className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <FlaskConical className="h-3.5 w-3.5" />
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl border border-rose-200/70 bg-white shadow-2xs flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-semibold text-slate-500">Urgent (48h)</div>
              <div className="text-base sm:text-lg font-extrabold text-rose-700 leading-tight">{stats.urgentCount}</div>
            </div>
            <span className="h-7 w-7 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
              <AlertTriangle className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>

        {/* 4. Compact Filter and Search Bar */}
        <div className="bg-white rounded-xl border border-slate-200/90 p-2.5 sm:p-3 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
          {/* Search */}
          <div className="relative flex-1 min-w-0">
            <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-slate-400">
              <Search className="h-3.5 w-3.5" />
            </div>
            <input
              type="text"
              placeholder="Search Task ID, Sample ID, product, or analyst..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-8 pl-8 pr-3 py-1 text-[11px] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 text-slate-800 placeholder:text-slate-400"
            />
          </div>

          {/* Filter Dropdowns */}
          <div className="flex items-center gap-2 flex-wrap">
            {/* Priority Filter */}
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="h-8 text-[11px] px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-slate-700 font-medium focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Priorities</option>
              <option value="URGENT">Urgent (48h)</option>
              <option value="ROUTINE">Routine (5d)</option>
            </select>

            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="h-8 text-[11px] px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-slate-700 font-medium focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="ASSIGNED">Assigned</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="COMPLETED">Completed</option>
            </select>

            {(searchTerm || selectedPriority !== 'ALL' || selectedStatus !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedPriority('ALL');
                  setSelectedStatus('ALL');
                }}
                className="h-8 text-[11px] px-2.5 text-rose-600 hover:bg-rose-50 border border-rose-200 rounded-lg font-semibold transition-colors cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* 5. Streamlined Tasks Table (Essential columns + Zebra striping) */}
        <div className="bg-white rounded-xl border border-slate-200/90 shadow-2xs overflow-hidden">
          <div className="px-3 py-1.5 border-b border-slate-200/80 flex items-center justify-between gap-2 flex-wrap bg-slate-50/50">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs font-bold text-slate-800">
                {activeLabName} — {activeSection === 'all' ? 'All Tasks' : activeSection === 'semi-base' ? 'Semi Basics' : 'Formulation'}
              </h2>
              <span className="text-[11px] text-slate-500 font-medium">
                ({filteredTasks.length} {filteredTasks.length === 1 ? 'task' : 'tasks'})
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-100/85 border-b border-slate-200 font-bold text-slate-700 whitespace-nowrap select-none">
                  <th className="py-2 px-2.5">Task ID</th>
                  <th className="py-2 px-2.5">Sample ID</th>
                  <th className="py-2 px-2.5 min-w-[160px]">Product Title</th>
                  <th className="py-2 px-2.5">Assigned Analyst</th>
                  <th className="py-2 px-2.5">Priority</th>
                  <th className="py-2 px-2.5">Due Date</th>
                  <th className="py-2 px-2.5">Status</th>
                  <th className="py-2 px-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-400">
                      <div className="h-9 w-9 mx-auto rounded-full bg-slate-100 flex items-center justify-center text-slate-400 mb-2">
                        <UserCheck className="h-4 w-4" />
                      </div>
                      <p className="font-semibold text-slate-600 text-xs">No assigned tasks found.</p>
                      <p className="text-[11px] text-slate-400 mt-0.5">Use the Assign button to allocate testing work.</p>
                    </td>
                  </tr>
                ) : (
                  filteredTasks.map((t) => {
                    const isUrgent = t.priority === 'URGENT' || (t.priority as any) === 'STAT';
                    const taskSec = getTaskSection(t);

                    const matchedSample = availableSamples.find((s: any) => {
                      const sCode = (s.sampleCode || s.accessionNo || s.sampleId || s.id || '').toString().toUpperCase();
                      const tCode = (t.sampleId || '').toString().toUpperCase();
                      return (
                        sCode === tCode ||
                        (s.accessionNo && s.accessionNo.toUpperCase() === tCode) ||
                        (s.sampleCode && s.sampleCode.toUpperCase() === tCode)
                      );
                    });

                    const aNo = matchedSample?.accessionNo || t.accessionNo || 'A-0001';
                    const samplingDateVal = matchedSample?.samplingDate || t.samplingDate || t.assignedDate;
                    const nomenclature = matchedSample?.nomenclature || matchedSample?.materialName || t.sampleName;
                    const sampleIdCode = matchedSample?.sampleCode || matchedSample?.sampleId || t.sampleId;
                    const stageType = (
                      matchedSample?.stageType ||
                      matchedSample?.sampleType ||
                      t.stageType ||
                      (taskSec === 'semi-base' ? 'Raw Material' : 'Finished Product')
                    ).replace(/^\[(Semi Basics?|Semi Base|Formulation)\]\s*/i, '');
                    const sampleQtyNum = matchedSample?.sampleQty || matchedSample?.quantity || t.sampleQty || 100;
                    const sampleUnitText = matchedSample?.unit || matchedSample?.quantityUnit || t.unit || 'units';
                    const batchLotText = matchedSample?.lotNumber || matchedSample?.batchLotNumber || matchedSample?.batch?.batchNumber || t.lotNumber || '—';
                    const mfgDateVal = matchedSample?.mfgDate || matchedSample?.batch?.manufacturingDate || t.mfgDate;
                    const expDateVal = matchedSample?.expDate || matchedSample?.batch?.expiryDate || t.expDate;
                    const submittedText = matchedSample?.submittedBy || matchedSample?.submittedByUser?.fullName || t.submittedBy || 'Plant Production';
                    const receivedText = (matchedSample?.accessionedBy?.fullName || matchedSample?.receivedByUser?.fullName || t.receivedBy || 'Sample Intake').replace(/\s*\([^)]*\)/g, '').trim();

                    const enrichedTask: TaskItem = {
                      ...t,
                      accessionNo: aNo,
                      samplingDate: samplingDateVal,
                      sampleName: nomenclature,
                      sampleId: sampleIdCode,
                      stageType,
                      sampleQty: sampleQtyNum,
                      unit: sampleUnitText,
                      lotNumber: batchLotText,
                      mfgDate: mfgDateVal,
                      expDate: expDateVal,
                      submittedBy: submittedText,
                      receivedBy: receivedText,
                    };

                    const routineEsc = matchedSample ? getRoutineEscalationInfo(matchedSample) : { isEscalatedRoutine: false, daysRemaining: 0, label: '' };
                    const isRowUrgent = t.priority === 'URGENT' || matchedSample?.priority === 'URGENT' || matchedSample?.priority === 'STAT' || routineEsc.isEscalatedRoutine;

                    return (
                      <tr
                        key={t.id}
                        onClick={() => setActiveTaskDetails(enrichedTask)}
                        className={cn(
                          'transition-colors cursor-pointer group',
                          isRowUrgent
                            ? 'bg-amber-50/30 hover:bg-amber-50/65'
                            : 'odd:bg-white even:bg-slate-100/55 hover:bg-blue-50/60'
                        )}
                      >
                        {/* 1. Task ID */}
                        <td className={cn('py-2 px-2.5 whitespace-nowrap border-l-4', isRowUrgent ? 'border-l-amber-400' : 'border-l-transparent')}>
                          <span className="font-mono font-bold text-blue-700">{t.taskCode}</span>
                        </td>

                        {/* 2. Sample ID */}
                        <td className="py-2 px-2.5 font-mono font-bold text-teal-800 whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <span>{sampleIdCode}</span>
                            <span className="text-[10px] text-slate-400 font-normal">({aNo})</span>
                            {routineEsc.isEscalatedRoutine && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 leading-none shrink-0" title={routineEsc.label}>
                                {routineEsc.daysRemaining === 0 ? 'Due Today' : `${routineEsc.daysRemaining}d Left`}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 3. Product Title */}
                        <td className="py-2 px-2.5 min-w-[160px] max-w-[240px]">
                          <div className="font-semibold text-slate-900 truncate" title={nomenclature}>
                            {nomenclature}
                          </div>
                        </td>

                        {/* 4. Assigned Analyst */}
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          {!t.assignedAnalystId || t.assignedAnalystName === 'Unassigned' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                              Unassigned
                            </span>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <div className="h-5 w-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-[10px] font-bold shrink-0">
                                {t.assignedAnalystName.charAt(0)}
                              </div>
                              <span className="font-semibold text-slate-800 truncate max-w-[130px]">
                                {t.assignedAnalystName}
                              </span>
                            </div>
                          )}
                        </td>

                        {/* 5. Priority */}
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          {isUrgent ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                              Urgent
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/90 text-slate-600 border border-slate-200">
                              Routine
                            </span>
                          )}
                        </td>

                        {/* 6. Due Date */}
                        <td className="py-2 px-2.5 font-mono text-slate-600 whitespace-nowrap">
                          {t.dueDate}
                        </td>

                        {/* 7. Status */}
                        <td className="py-2 px-2.5 whitespace-nowrap">
                          {t.status === 'COMPLETED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              <span>Completed</span>
                            </span>
                          ) : (t.status === 'IN_PROGRESS' || t.isAssignedByManager) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                              <span>In Progress</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                              <span>Pending Start</span>
                            </span>
                          )}
                        </td>

                        {/* 8. Action */}
                        <td className="py-2 px-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1.5">
                            {canAssign && (
                              (t.isAssignedByManager || t.status === 'IN_PROGRESS' || t.status === 'COMPLETED') ? (
                                <button
                                  type="button"
                                  onClick={() => openRowAssignModal(t)}
                                  className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold shadow-2xs transition-all inline-flex items-center gap-1 cursor-pointer"
                                  title={`Assigned to ${t.assignedAnalystName}. Click to modify or re-assign.`}
                                >
                                  <CheckCircle2 className="h-3 w-3" />
                                  <span>Assigned</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openRowAssignModal(t)}
                                  className="px-2 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold shadow-2xs transition-all inline-flex items-center gap-1 cursor-pointer"
                                  title="Assign this sample to a testing analyst"
                                >
                                  <UserCheck className="h-3 w-3" />
                                  <span>Assign</span>
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => setActiveTaskDetails(enrichedTask)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-blue-600 hover:border-blue-600 hover:text-white text-[10px] font-semibold transition-colors cursor-pointer shadow-2xs"
                            >
                              <Eye className="h-3 w-3" />
                              <span>View</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ================= MODAL: ASSIGN NEW TASK ================= */}
        <Modal
          isOpen={isNewTaskModalOpen}
          onClose={() => setIsNewTaskModalOpen(false)}
          title="Assign New Analytical Task"
          subtitle="Allocate a testing protocol or worksheet to an analytical chemist"
          maxWidth="xl"
        >
          <form onSubmit={handleCreateTask} className="space-y-4">
            {createTaskError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                {createTaskError}
              </div>
            )}
            {/* Sample Identification */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sample Accession ID *
                </label>
                {labSpecificSamples.length > 0 ? (
                  <select
                    value={newSampleId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setNewSampleId(id);
                      const match = labSpecificSamples.find(
                        (s: any) =>
                          s.accessionNo === id ||
                          s.sampleCode === id ||
                          s.sampleId === id ||
                          s.id === id
                      );
                      if (match) {
                        const name =
                          match.nomenclature ||
                          match.materialName ||
                          match.drugName ||
                          match.productName ||
                          match.sampleName ||
                          '';
                        setNewSampleName(name);
                        setNewSection(getSampleSection(match));
                        if (match.priority) {
                          setNewPriority(
                            match.priority === 'ROUTINE' ? 'ROUTINE' : 'URGENT'
                          );
                        }
                      }
                    }}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                    required
                  >
                    <option value="">Select Sample from {activeLabName}...</option>
                    {labSpecificSamples.map((s: any) => {
                      const code = s.sampleCode || s.accessionNo || s.sampleId || s.id;
                      const name =
                        s.nomenclature || s.materialName || s.sampleName || 'Sample Record';
                      const sec =
                        getSampleSection(s) === 'semi-base' ? 'Semi Basics' : 'Formulation';
                      return (
                        <option key={s.id || code} value={code}>
                          {code} — {name} [{sec}]
                        </option>
                      );
                    })}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={newSampleId}
                    onChange={(e) => setNewSampleId(e.target.value)}
                    placeholder="e.g. GL/SB-12"
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                    required
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Drug / Material Nomenclature *
                </label>
                <input
                  type="text"
                  value={newSampleName}
                  onChange={(e) => setNewSampleName(e.target.value)}
                  placeholder="e.g. Amoxicillin 500mg Oral Suspension"
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                  required
                />
              </div>
            </div>

            {/* Section Selection */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Laboratory Section / Classification *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewSection('semi-base')}
                  className={cn(
                    'px-3 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                    newSection === 'semi-base'
                      ? 'bg-indigo-50 border-indigo-500 text-indigo-700 shadow-2xs font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>Semi Basics</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewSection('formulation')}
                  className={cn(
                    'px-3 py-2 rounded-xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-all cursor-pointer',
                    newSection === 'formulation'
                      ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-2xs font-bold'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Formulation</span>
                </button>
              </div>
            </div>

            {/* Laboratory & Assignee */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Analytical Laboratory *
                </label>
                <select
                  value={newLab}
                  onChange={(e) => setNewLab(e.target.value as any)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                >
                  <option value="GENERAL">General Lab (GL)</option>
                  <option value="CEPHALOSPORIN">Cephalosporin Lab (CEPH)</option>
                  <option value="PENICILLIN">Penicillin Lab (PEN)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Assignee Analyst *
                </label>
                <select
                  value={newAnalystId}
                  onChange={(e) => setNewAnalystId(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                >
                  {allPersonnelList.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatPersonnelOptionLabel(a)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Priority */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Priority Level *
              </label>
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as any)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
              >
                <option value="URGENT">URGENT (48h Standard)</option>
                <option value="ROUTINE">ROUTINE (5-Day Turnaround)</option>
              </select>
            </div>

            {/* Shift & Due Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Allocated Shift
                </label>
                <select
                  value={newShift}
                  onChange={(e) => setNewShift(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                >
                  <option value="Morning Shift (08:00 - 16:00)">Morning Shift (08:00 - 16:00)</option>
                  <option value="Evening Shift (16:00 - 00:00)">Evening Shift (16:00 - 00:00)</option>
                  <option value="Night Shift (00:00 - 08:00)">Night Shift (00:00 - 08:00)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Completion Due Date *
                </label>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                  required
                />
              </div>
            </div>

            {/* Instructions */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Analytical Instructions & Reference
              </label>
              <textarea
                rows={2}
                value={newInstructions}
                onChange={(e) => setNewInstructions(e.target.value)}
                className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>

            {/* Form Actions */}
            <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsNewTaskModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isCreatingTask}
                className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                <PlusCircle className="h-4 w-4" />
                <span>{isCreatingTask ? 'Assigning...' : 'Assign & Notify Analyst'}</span>
              </button>
            </div>
          </form>
        </Modal>

        {/* ================= MODAL: DIRECT ROW SAMPLE ASSIGNMENT ================= */}
        {isRowAssignModalOpen && targetSampleTask && (
          <Modal
            isOpen={isRowAssignModalOpen}
            onClose={() => {
              setIsRowAssignModalOpen(false);
              setTargetSampleTask(null);
            }}
            title="Assign Sample to Testing Analyst"
            subtitle={`Designate an analytical chemist for ${targetSampleTask.sampleId}`}
            maxWidth="xl"
          >
            <form onSubmit={handleConfirmRowAssignment} className="space-y-4">
              {assignError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {assignError}
                </div>
              )}
              {/* Target Sample Summary Card */}
              <div className="p-3.5 rounded-xl bg-gradient-to-r from-indigo-50/90 to-blue-50/70 border border-indigo-200">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold text-blue-700 font-mono">
                      Sample Accession #{targetSampleTask.sampleId}
                    </span>
                    <h4 className="text-sm font-black text-slate-900 mt-0.5">
                      {targetSampleTask.sampleName}
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white text-indigo-700 border border-indigo-200 shadow-2xs">
                      {typeof targetSampleTask.laboratory === 'string'
                        ? targetSampleTask.laboratory
                        : (targetSampleTask.laboratory as any)?.name || 'General'}
                    </span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white text-emerald-700 border border-emerald-200 shadow-2xs">
                      {targetSampleTask.section === 'semi-base' ? 'Semi Basics' : 'Formulation'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Select Analyst from 10+ Accounts */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                    <span>Select Testing Analyst ({allPersonnelList.length} Qualified Personnel) *</span>
                  </label>
                </div>
                <select
                  value={selectedAnalystId}
                  onChange={(e) => setSelectedAnalystId(e.target.value)}
                  className="w-full text-xs px-3.5 py-2.5 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 shadow-2xs cursor-pointer"
                  required
                >
                  {allPersonnelList.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatPersonnelOptionLabel(a)}
                    </option>
                  ))}
                </select>
              </div>

              {/* Workflow Priority */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Workflow Priority *
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSelectedPriorityVal('ROUTINE')}
                    className={cn(
                      'px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center flex items-center justify-center gap-1.5',
                      selectedPriorityVal === 'ROUTINE'
                        ? 'bg-slate-100 border-slate-400 text-slate-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                    )}
                  >
                    <span>Routine (5-Day Turnaround)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPriorityVal('URGENT')}
                    className={cn(
                      'px-3 py-2.5 rounded-xl text-xs font-bold border transition-all cursor-pointer text-center flex items-center justify-center gap-1.5',
                      selectedPriorityVal === 'URGENT'
                        ? 'bg-amber-50 border-amber-500 text-amber-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                    )}
                  >
                    <span>Urgent (48h Priority)</span>
                  </button>
                </div>
              </div>

              {/* Shift & Due Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Allocated Shift
                  </label>
                  <select
                    value={selectedShiftVal}
                    onChange={(e) => setSelectedShiftVal(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                  >
                    <option value="Morning Shift (08:00 - 16:00)">Morning Shift (08:00 - 16:00)</option>
                    <option value="Evening Shift (16:00 - 00:00)">Evening Shift (16:00 - 00:00)</option>
                    <option value="Night Shift (00:00 - 08:00)">Night Shift (00:00 - 08:00)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Due Date *
                  </label>
                  <input
                    type="date"
                    value={selectedDueDateVal}
                    onChange={(e) => setSelectedDueDateVal(e.target.value)}
                    className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium"
                    required
                  />
                </div>
              </div>

              {/* Instructions */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Special Instructions for Analyst
                </label>
                <textarea
                  rows={2}
                  value={selectedInstructionsVal}
                  onChange={(e) => setSelectedInstructionsVal(e.target.value)}
                  className="w-full text-xs px-3 py-2 border border-slate-300 rounded-xl bg-white text-slate-900 font-medium focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              {/* Form Actions */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsRowAssignModalOpen(false);
                    setTargetSampleTask(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-sm hover:shadow-md transition-all cursor-pointer"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>Confirm &amp; Assign to Analyst</span>
                </button>
              </div>
            </form>
          </Modal>
        )}

        {/* ================= MODAL: TASK DETAILS (FULL RECORD VIEW) ================= */}
        {activeTaskDetails && (
          <Modal
            isOpen={!!activeTaskDetails}
            onClose={() => setActiveTaskDetails(null)}
            title={`Task Record: ${activeTaskDetails.taskCode}`}
            subtitle="Complete assignment parameters and sample intake details"
            maxWidth="2xl"
          >
            <div className="space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                      {typeof activeTaskDetails.laboratory === 'string'
                        ? `${activeTaskDetails.laboratory.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())} Lab`
                        : (activeTaskDetails.laboratory as any)?.name || 'General Lab'}
                    </span>
                    <span
                      className={cn(
                        'text-[10px] font-bold px-2 py-0.5 rounded border',
                        getTaskSection(activeTaskDetails) === 'semi-base'
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                          : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      )}
                    >
                      {getTaskSection(activeTaskDetails) === 'semi-base' ? 'Semi Basics' : 'Formulation'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 mt-1 font-mono">
                    {activeTaskDetails.sampleId}
                  </h4>
                  <p className="text-xs font-medium text-slate-700">{activeTaskDetails.sampleName}</p>
                </div>
                <span
                  className={cn(
                    'text-[11px] font-bold px-2.5 py-1 rounded-lg border shrink-0',
                    activeTaskDetails.priority === 'URGENT' || (activeTaskDetails.priority as any) === 'STAT'
                      ? 'bg-amber-50 text-amber-800 border-amber-200'
                      : 'bg-blue-50 text-blue-800 border-blue-200'
                  )}
                >
                  {(activeTaskDetails.priority || 'ROUTINE').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60">
                  <span className="text-slate-400 block text-[10px] font-semibold">Assigned Analyst</span>
                  <span className="font-bold text-slate-800">{activeTaskDetails.assignedAnalystName}</span>
                  <span className="text-slate-500 block text-[11px]">
                    {allPersonnelList.find((a) => a.id === activeTaskDetails.assignedAnalystId)?.employeeId || activeTaskDetails.assignedAnalystId}
                  </span>
                </div>

                <div className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60">
                  <span className="text-slate-400 block text-[10px] font-semibold">Allocated Shift & Due Date</span>
                  <span className="font-bold text-slate-800">{activeTaskDetails.shift}</span>
                  <span className="text-slate-500 block text-[11px]">Due: {activeTaskDetails.dueDate}</span>
                </div>
              </div>

              <div className="p-2.5 rounded-lg border border-slate-200">
                <span className="text-slate-400 block text-[10px] font-semibold mb-0.5">Testing Protocol</span>
                <p className="text-xs font-semibold text-slate-800">{activeTaskDetails.testProtocol}</p>
                {activeTaskDetails.instructions && (
                  <p className="text-[11px] text-slate-600 mt-2 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    <strong>Notes:</strong> {activeTaskDetails.instructions}
                  </p>
                )}
              </div>

              {/* Sample Intake Parameters */}
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <div className="font-bold text-slate-800 text-xs">
                  Sample Intake Parameters
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Accession No.</span>
                    <span className="font-mono font-bold text-slate-800">{activeTaskDetails.accessionNo || 'A-0001'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Sampling Date</span>
                    <span className="font-mono text-slate-700">
                      {activeTaskDetails.samplingDate ? formatDateTime(activeTaskDetails.samplingDate, 'dd/MM/yyyy HH:mm') : '—'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Batch / Lot No.</span>
                    <span className="font-mono font-bold text-slate-800">{activeTaskDetails.lotNumber || '—'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Stage / Type</span>
                    <span className="font-semibold text-slate-700">{activeTaskDetails.stageType || 'Finished Product'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Qty. of Sample</span>
                    <span className="font-mono font-semibold text-slate-700">
                      {activeTaskDetails.sampleQty} {activeTaskDetails.unit || 'units'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">MFG Date</span>
                    <span className="font-mono text-slate-700">
                      {activeTaskDetails.mfgDate ? formatDateTime(activeTaskDetails.mfgDate, 'dd/MM/yyyy') : '—'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">EXP Date</span>
                    <span className="font-mono text-slate-700">
                      {activeTaskDetails.expDate ? formatDateTime(activeTaskDetails.expDate, 'dd/MM/yyyy') : '—'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200">
                    <span className="text-slate-400 block text-[10px] font-semibold">Submitted By</span>
                    <span className="text-slate-700 break-words">{activeTaskDetails.submittedBy || 'Plant Production'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-slate-200 col-span-2 sm:col-span-4">
                    <span className="text-slate-400 block text-[10px] font-semibold">Received By</span>
                    <span className="text-slate-700">{activeTaskDetails.receivedBy || 'Sample Intake'}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                <span className="text-xs font-semibold text-slate-500">
                  Status: {(activeTaskDetails.status || '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTaskDetails(null)}
                  className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </RoleRouteGuard>
  );
}

export default function TaskAssignmentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px]">
          <div className="h-6 w-6 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <TaskAssignmentPageInner />
    </Suspense>
  );
}

