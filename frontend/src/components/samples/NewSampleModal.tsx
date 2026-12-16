'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { samplingService } from '@/services/sampling.service';
import { useDebounce } from '@/hooks/useDebounce';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { SAMPLE_STAGES, SEMI_BASE_STAGES, FORMULATION_STAGES, LabSection, getUserLabAccess, Sample } from '@/types/lims';
import { format } from 'date-fns';
import { formatDateTime } from '@/lib/date';
import QRCode from 'qrcode';
import { QrScannerModal, ScannedSampleData } from '@/components/samples/QrScannerModal';
import { SampleQrLabelModal } from '@/components/samples/SampleQrLabelModal';
import { SampleRoutingChitModal, SampleRoutingChitData } from '@/components/samples/SampleRoutingChitModal';
import {
  ArrowLeft,
  FlaskConical,
  Microscope,
  ShieldAlert,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Clock,
  Sparkles,
  Layers,
  Tag,
  User,
  ShieldCheck,
  Check,
  X,
  AlertTriangle,
  RotateCcw,
  FileText,
  Building,
  Lock,
  Camera,
  ScanLine,
  Search,
  ChevronDown,
  Printer,
  Download,
  QrCode,
  PackageCheck,
  MapPin,
} from 'lucide-react';
import { scrollToFirstError } from '@/hooks/useFormErrorFocus';

// Date helpers for strict dd/mm/yyyy and dd/mm/yyyy HH:mm:ss handling
function formatDigitsToDDMMYYYY(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function parseDateDDMMYYYY(val: string): Date | null {
  const trimmed = (val || '').trim();
  const ddmmyyyy = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (ddmmyyyy) {
    const day = Number(ddmmyyyy[1]);
    const month = Number(ddmmyyyy[2]);
    const year = Number(ddmmyyyy[3]);
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day) {
      return dt;
    }
    return null;
  }
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (iso) {
    const year = Number(iso[1]);
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    const dt = new Date(year, month - 1, day);
    if (dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day) {
      return dt;
    }
  }
  return null;
}

function toISODateString(val: string): string {
  const dt = parseDateDDMMYYYY(val);
  if (!dt) return val;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseSamplingDateTime(val: string): Date | null {
  const trimmed = (val || '').trim();
  const match = /^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(trimmed);
  if (match) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const hour = match[4] ? Number(match[4]) : 0;
    const min = match[5] ? Number(match[5]) : 0;
    const sec = match[6] ? Number(match[6]) : 0;
    if (hour > 23 || min > 59 || sec > 59) return null;
    const dt = new Date(year, month - 1, day, hour, min, sec);
    if (dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day) {
      return dt;
    }
    return null;
  }
  const fallback = new Date(trimmed);
  return isNaN(fallback.getTime()) ? null : fallback;
}

// Strict Zod Validation Schema enforcing cGMP / 21 CFR Part 11 requirements
export const sampleFormSchema = z
  .object({
    laboratory: z.string().trim().min(1, 'Target Laboratory is required'),
    section: z.string().trim().min(1, 'Please select Semi Basics or Formulation'),
    samplingDateTime: z
      .string()
      .trim()
      .min(1, 'Sampling Date & Time is required')
      .refine((v) => parseSamplingDateTime(v) !== null, 'Enter a valid date & time (dd/mm/yyyy HH:mm:ss)'),
    nomenclature: z
      .string({ required_error: 'Material / Product Name is required' })
      .trim()
      .min(3, 'Must be at least 3 characters')
      .max(255, 'Nomenclature cannot exceed 255 characters')
      .refine(
        (v) => v.replace(/[^a-zA-Z0-9]/g, '').length >= 3,
        'Must contain at least 3 alphanumeric characters'
      ),
    idGenerationPolicy: z.enum(['AUTO', 'MANUAL']).default('AUTO').optional(),
    customSampleId: z.string().optional(),
    sampleType: z.string().trim().min(1, 'Please select a category'),
    customStage: z.string().optional(),
    sampleQty: z.preprocess(
      (val) => (val === '' || val === undefined || val === null ? undefined : Number(val)),
      z.number({ required_error: 'Qty. of Sample is required', invalid_type_error: 'Qty. of Sample must be a valid number' })
        .positive('Qty. of Sample must be greater than 0')
    ),
    unit: z.string().trim().min(1, 'Please select a quantity unit'),
    customUnit: z.string().optional(),
    batchId: z.string().optional(),
    lotNumber: z
      .string({ required_error: 'Batch / Lot Number is required' })
      .trim()
      .min(3, 'Batch / Lot Number must be at least 3 characters')
      .refine(
        (v) => /^[a-zA-Z0-9\-\/]+$/.test(v) && v.replace(/[^a-zA-Z0-9]/g, '').length >= 3,
        'Must be at least 3 alphanumeric characters (letters, numbers, - or /)'
      ),
    mfgDate: z
      .string({ required_error: 'Manufacturing Date is required' })
      .trim()
      .min(1, 'Manufacturing Date is required')
      .refine((v) => parseDateDDMMYYYY(v) !== null, 'Enter a valid date (dd/mm/yyyy)'),
    expDate: z
      .string({ required_error: 'Expiry Date is required' })
      .trim()
      .min(1, 'Expiry Date is required')
      .refine((v) => parseDateDDMMYYYY(v) !== null, 'Enter a valid date (dd/mm/yyyy)'),
    submittedBy: z.string().trim().min(1, 'Submitted By is required'),
    batchSize: z
      .string()
      .trim()
      .optional()
      .refine(
        (val) => {
          if (!val) return true;
          const cleaned = val.replace(/,/g, '');
          if (!/^\d+(?:\.\d+)?$/.test(cleaned)) return false;
          const num = Number(cleaned);
          return !isNaN(num) && num > 0;
        },
        'Batch Size must be a positive number'
      ),
    receivedBy: z.string().trim().min(1, 'Received By is required'),
    samplingLocation: z.string().optional(),
    storageCondition: z.string().optional(),
    priority: z
      .string()
      .trim()
      .min(1, 'Please select a priority')
      .refine((v) => ['ROUTINE', 'URGENT', 'STAT', 'STABILITY'].includes(v), 'Please select a valid priority'),
    testSpecificationIds: z.array(z.string()).optional(),
    remarks: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const mfg = data.mfgDate ? parseDateDDMMYYYY(data.mfgDate) : null;
    const exp = data.expDate ? parseDateDDMMYYYY(data.expDate) : null;

    // 1. Manufacturing Date cannot be in the future
    if (mfg && mfg > todayStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Manufacturing Date cannot be in the future',
        path: ['mfgDate'],
      });
    }

    // 2. Expiry Date must be strictly later than Manufacturing Date and not already expired
    if (mfg && exp && exp <= mfg) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expiry Date must be strictly later than Manufacturing Date',
        path: ['expDate'],
      });
    } else if (exp && exp < todayStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Expiry Date cannot be in the past (sample is already expired)',
        path: ['expDate'],
      });
    }

    // 2. Validate custom stage if "Other" is selected
    if (data.sampleType === 'Other') {
      if (!data.customStage || data.customStage.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Please specify the custom stage name when "Other" is selected',
          path: ['customStage'],
        });
      }
    }

    // 3. Validate custom unit if "Other" is selected
    if (data.unit === 'Other') {
      if (!data.customUnit || data.customUnit.trim().length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Please specify custom unit when "Other" is selected',
          path: ['customUnit'],
        });
      }
    }
  });

type SampleFormValues = z.infer<typeof sampleFormSchema>;

interface NewSampleModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultLaboratory?: string;
  defaultSection?: LabSection | null;
  onSampleCreated?: (createdSample: any) => void;
  onProceedToSubmit?: (createdSample: any) => void;
}

export function NewSampleModal({
  isOpen,
  onClose,
  defaultLaboratory = 'GENERAL',
  defaultSection = null,
  onSampleCreated,
  onProceedToSubmit,
}: NewSampleModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const userAccess = getUserLabAccess(user);
  const isRestrictedToLab = userAccess !== 'ALL';

  // Helper to reliably detect the active opened laboratory from props, URL (?lab=...), or user restriction
  const detectOpenedLab = React.useCallback(() => {
    if (isRestrictedToLab) return userAccess;
    if (defaultLaboratory && defaultLaboratory !== 'ALL') {
      const defUpper = defaultLaboratory.toUpperCase();
      if (defUpper === 'GENERAL' || defUpper === 'PENICILLIN' || defUpper === 'CEPHALOSPORIN') {
        return defUpper;
      }
    }
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('lab')?.toLowerCase();
      if (p === 'penicillin' || p === 'pen' || p === 'pl') return 'PENICILLIN';
      if (p === 'cephalosporin' || p === 'ceph' || p === 'cp' || p === 'saf' || p === 'sef') return 'CEPHALOSPORIN';
      if (p === 'general' || p === 'gen' || p === 'gl') return 'GENERAL';
    }
    return (defaultLaboratory || 'GENERAL').toUpperCase();
  }, [defaultLaboratory, isRestrictedToLab, userAccess]);

  const effectiveLab = detectOpenedLab();

  // Selected laboratory state (explicitly controls target laboratory)
  const [selectedLab, setSelectedLab] = useState<string>(effectiveLab);

  // Active lab section: Semi Base vs Formulation (empty when opened from All tab)
  const [selectedSection, setSelectedSection] = useState<LabSection | ''>(
    defaultSection === 'semi-base' || defaultSection === 'formulation' ? defaultSection : ''
  );

  // Post-Creation Sample Routing Chit Modal state (end of sample addition)
  const [createdSampleForChit, setCreatedSampleForChit] = useState<any | null>(null);
  const [isCreatedChitOpen, setIsCreatedChitOpen] = useState(false);

  // Master Product Selector (API | Formulation | Manual)
  const [productMode, setProductMode] = useState<'API' | 'FORMULATION' | 'MANUAL'>('API');
  const [selectedProductCategory, setSelectedProductCategory] = useState<'API' | 'FORMULATION' | 'MANUAL'>('API');
  const [selectedENumber, setSelectedENumber] = useState<string>('');
  const [selectedSpecification, setSelectedSpecification] = useState<string>('');
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);
  const [productSearchText, setProductSearchText] = useState('');
  const productDropdownRef = useRef<HTMLDivElement | null>(null);

  // Confirmation modal state for unsaved changes
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  // Success / Failure notification banner states
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [successInfo, setSuccessInfo] = useState<{
    sampleCode: string;
    accessionNo?: string;
    nomenclature: string;
    laboratory: string;
  } | null>(null);

  // Confirmation Review Modal state (Protected: Opens ONLY when all client validations pass 100%)
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [pendingConfirmationData, setPendingConfirmationData] = useState<SampleFormValues | null>(null);

  // Real-time duplicate ID check states
  const [idCheckStatus, setIdCheckStatus] = useState<
    'idle' | 'checking' | 'available' | 'duplicate'
  >('idle');
  const [duplicateMessage, setDuplicateMessage] = useState<string | null>(null);

  // Fetch batches for selection
  const { data: batches } = useQuery({
    queryKey: ['batches'],
    queryFn: () => api.get<any[]>('/batches'),
    enabled: isOpen,
  });

  // Fetch Unified Master Catalog Products (API + Formulation)
  const { data: catalogResponse, isLoading: isCatalogLoading } = useQuery({
    queryKey: ['master-catalog-products', 'ALL'],
    queryFn: () =>
      api.get<{
        data: Array<{
          id: string;
          name: string;
          category: string;
          eNumber?: string | null;
          specification?: string | null;
        }>;
      }>('/products?category=ALL'),
    enabled: isOpen && productMode !== 'MANUAL',
    staleTime: 60000,
  });

  const filteredCatalogItems = useMemo(() => {
    const items = catalogResponse?.data || [];
    const q = productSearchText.trim().toLowerCase();
    if (!q) {
      return items.filter((item) => item.category === productMode);
    }
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.eNumber && item.eNumber.toLowerCase().includes(q)) ||
        (item.eNumber && `${item.eNumber} - ${item.name}`.toLowerCase().includes(q))
    );
  }, [catalogResponse, productSearchText, productMode]);

  useEffect(() => {
    if (selectedSection === 'formulation') {
      setProductMode((prev) => (prev === 'MANUAL' ? prev : 'FORMULATION'));
    } else if (selectedSection === 'semi-base') {
      setProductMode((prev) => (prev === 'MANUAL' ? prev : 'API'));
    }
  }, [selectedSection]);

  useEffect(() => {
    if (!productDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [productDropdownOpen]);

  // Fetch active users for Received By selection
  const { data: usersList } = useQuery({
    queryKey: ['users-list'],
    queryFn: () => api.get<any[]>('/users'),
    enabled: isOpen,
  });

  // Live real-time clock state for sampling intake
  const [liveDate, setLiveDate] = useState<Date>(new Date());
  const [isLiveClock, setIsLiveClock] = useState<boolean>(true);

  // Helper to format sampling date & time in strict dd/MM/yyyy HH:mm:ss
  const formatSamplingDateTimeDDMMYYYY = (d: Date = new Date()) => {
    return format(d, 'dd/MM/yyyy HH:mm:ss');
  };

  const loggedInReceivedBy = useMemo(() => {
    const raw = (user?.fullName || 'Sami').replace(/\s*\([^)]*\)/g, '').trim();
    return raw || 'Sami';
  }, [user?.fullName]);

  const initialSection: LabSection | '' =
    defaultSection === 'semi-base' || defaultSection === 'formulation' ? defaultSection : '';

  const defaultValues: SampleFormValues = {
    laboratory: effectiveLab,
    section: initialSection,
    samplingDateTime: formatSamplingDateTimeDDMMYYYY(),
    nomenclature: '',
    idGenerationPolicy: 'AUTO',
    customSampleId: '',
    sampleType: '',
    customStage: '',
    sampleQty: '' as any,
    unit: '',
    customUnit: '',
    batchId: '',
    lotNumber: '',
    mfgDate: '',
    expDate: '',
    submittedBy: '',
    batchSize: '',
    receivedBy: loggedInReceivedBy,
    samplingLocation: '',
    storageCondition: '',
    priority: '',
    testSpecificationIds: [],
    remarks: '',
  };

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    reset,
    trigger,
    clearErrors,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<SampleFormValues>({
    resolver: zodResolver(sampleFormSchema),
    defaultValues,
  });

  // Live ticking interval (updates every 1000ms while modal is open & live mode is on)
  useEffect(() => {
    if (!isOpen || !isLiveClock) return;
    const updateTime = () => {
      const now = new Date();
      setLiveDate(now);
      setValue('samplingDateTime', formatSamplingDateTimeDDMMYYYY(now), { shouldDirty: false });
    };
    updateTime();
    const timer = setInterval(updateTime, 1000);
    return () => clearInterval(timer);
  }, [isOpen, isLiveClock, setValue]);

  // Update defaults when modal opens or laboratory switches
  useEffect(() => {
    if (isOpen) {
      setIsLiveClock(true);
      const now = new Date();
      setLiveDate(now);
      const targetSec: LabSection | '' =
        defaultSection === 'formulation' || defaultSection === 'semi-base' ? defaultSection : '';
      setSelectedSection(targetSec);
      const targetLab = detectOpenedLab();
      setSelectedLab(targetLab);
      reset({
        ...defaultValues,
        laboratory: targetLab,
        section: targetSec,
        samplingDateTime: formatSamplingDateTimeDDMMYYYY(now),
        nomenclature: '',
        customSampleId: '',
        sampleType: '',
        customStage: '',
        sampleQty: '' as any,
        unit: '',
        customUnit: '',
        batchId: '',
        lotNumber: '',
        mfgDate: '',
        expDate: '',
        submittedBy: '',
        batchSize: '',
        receivedBy: loggedInReceivedBy,
        samplingLocation: '',
        storageCondition: '',
        priority: '',
        testSpecificationIds: [],
        remarks: '',
      });
      setSubmitError(null);
      setSuccessInfo(null);
      setCompletedSample(null);
      setShowDiscardConfirm(false);
      setIdCheckStatus('idle');
      setDuplicateMessage(null);
    }
  }, [isOpen, defaultLaboratory, defaultSection, user, reset, isRestrictedToLab, userAccess, loggedInReceivedBy]);

  const watchedLab = watch('laboratory');
  const watchedPolicy = watch('idGenerationPolicy');
  const watchedCustomId = watch('customSampleId');
  const watchedSampleType = watch('sampleType');
  const watchedUnit = watch('unit');
  const watchedPriority = watch('priority');
  const watchedBatchId = watch('batchId');
  const debouncedManualId = useDebounce(watchedCustomId, 400);

  // Fetch next sequential Sample ID preview based on active lab & section
  const { data: nextIdData, refetch: refetchNextId } = useQuery({
    queryKey: ['next-sample-id', selectedLab, selectedSection, watchedSampleType],
    queryFn: () =>
      samplingService.getNextSampleId({
        laboratory: selectedLab,
        section: selectedSection as LabSection,
        stageType: watchedSampleType,
      }),
    enabled: isOpen && (selectedSection === 'semi-base' || selectedSection === 'formulation'),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  // Completed accession record state (replaces form with Sample Accession Completed screen after save)
  const [completedSample, setCompletedSample] = useState<{
    sampleCode: string;
    accessionNo: string;
    nomenclature: string;
    lotNumber: string;
    priority: string;
    samplingDate: string;
    mfgDate?: string | null;
    expDate?: string | null;
    sampleQty?: number | string;
    unit?: string;
    laboratoryName: string;
    sectionName: string;
  } | null>(null);

  const nextAutoSampleCode = useMemo(() => {
    const currentLab = selectedLab || watchedLab || 'GENERAL';
    const prefix = currentLab === 'PENICILLIN' ? 'PEN' : currentLab === 'CEPHALOSPORIN' ? 'CEPH' : 'GL';
    if (!selectedSection) return `${prefix}/—`;
    if (nextIdData?.sampleCode) return nextIdData.sampleCode;
    const sec = selectedSection === 'formulation' ? 'F' : 'SB';
    return `${prefix}/${sec}-1`;
  }, [nextIdData, selectedLab, watchedLab, selectedSection]);

  // QR Code & Barcode Integration States
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [isQrLabelModalOpen, setIsQrLabelModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [scannedBarcode, setScannedBarcode] = useState<string | null>(null);

  const activeSampleCode = nextAutoSampleCode;
  const watchedNomenclature = watch('nomenclature');
  const watchedLotNumber = watch('lotNumber');
  const watchedMfgDate = watch('mfgDate');
  const watchedExpDate = watch('expDate');

  // Real-time dynamic QR code generation
  useEffect(() => {
    let isMounted = true;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const mfgDt = watchedMfgDate ? parseDateDDMMYYYY(watchedMfgDate) : null;
    const expDt = watchedExpDate ? parseDateDDMMYYYY(watchedExpDate) : null;
    const mfgStr = mfgDt ? format(mfgDt, 'dd/MM/yyyy') : 'N/A';
    const expStr = expDt ? format(expDt, 'dd/MM/yyyy') : 'N/A';
    const currentLab = selectedLab || watchedLab || 'GENERAL';
    const facilityName =
      currentLab === 'PENICILLIN'
        ? 'Penicillin Laboratory'
        : currentLab === 'CEPHALOSPORIN'
          ? 'Cephalosporin Laboratory'
          : 'General Laboratory';
    const payload = `==============================
CITI PHARMA • LIMS
SAMPLE SLIP
==============================
Sample ID: ${activeSampleCode}
Product: ${watchedNomenclature || 'Pharmaceutical Sample'}
Section: ${selectedSection === 'semi-base' ? 'Semi Basics' : 'Formulation'}
Batch / Lot: ${watchedLotNumber || 'N/A'}
Mfg Date: ${mfgStr}
Exp Date: ${expStr}
Facility: ${facilityName}
==============================
View Details: ${origin}/samples?sampleId=${encodeURIComponent(activeSampleCode)}`;

    QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (isMounted) setQrDataUrl(url);
      })
      .catch((err) => console.error('QR Gen error:', err));

    return () => {
      isMounted = false;
    };
  }, [activeSampleCode, watchedNomenclature, watchedLotNumber, watchedMfgDate, watchedExpDate, watchedLab, selectedSection, scannedBarcode, liveDate]);

  // Handle scanned QR code / Barcode data to autofill form
  const handleScanResult = (data: ScannedSampleData) => {
    if (data.nomenclature) {
      setValue('nomenclature', data.nomenclature, { shouldValidate: true, shouldDirty: true });
    }
    if (data.lotNumber) {
      setValue('lotNumber', data.lotNumber, { shouldValidate: true, shouldDirty: true });
    }
    if (data.sampleQty) {
      setValue('sampleQty', data.sampleQty, { shouldValidate: true, shouldDirty: true });
    }
    if (data.unit) {
      setValue('unit', data.unit, { shouldValidate: true, shouldDirty: true });
    }
    if (data.mfgDate) {
      const mfgParsed = parseDateDDMMYYYY(data.mfgDate.slice(0, 10));
      setValue('mfgDate', mfgParsed ? format(mfgParsed, 'dd/MM/yyyy') : data.mfgDate.slice(0, 10), { shouldValidate: true, shouldDirty: true });
    }
    if (data.expDate) {
      const expParsed = parseDateDDMMYYYY(data.expDate.slice(0, 10));
      setValue('expDate', expParsed ? format(expParsed, 'dd/MM/yyyy') : data.expDate.slice(0, 10), { shouldValidate: true, shouldDirty: true });
    }
    if (data.sampleCode && !data.barcode) {
      setScannedBarcode(data.sampleCode);
    }
    if (data.stageType) {
      setValue('sampleType', data.stageType, { shouldValidate: true, shouldDirty: true });
    }
    if (data.barcode) {
      setScannedBarcode(data.barcode);
    }
  };

  // When a batch is selected from the dropdown, autofill Lot No., MFG Date, EXP Date
  useEffect(() => {
    if (watchedBatchId && batches) {
      const selectedBatch = batches.find((b) => b.id === watchedBatchId);
      if (selectedBatch) {
        setValue('lotNumber', selectedBatch.batchNumber || '');
        if (selectedBatch.manufacturingDate) {
          setValue('mfgDate', selectedBatch.manufacturingDate.substring(0, 10));
        }
        if (selectedBatch.expiryDate) {
          setValue('expDate', selectedBatch.expiryDate.substring(0, 10));
        }
        if (selectedBatch.drugProduct) {
          setValue('nomenclature', selectedBatch.drugProduct);
        }
      }
    }
  }, [watchedBatchId, batches, setValue]);

  // Real-time duplicate ID check when user types custom manual sample ID
  useEffect(() => {
    if (watchedPolicy === 'MANUAL' && debouncedManualId && debouncedManualId.trim().length >= 3) {
      setIdCheckStatus('checking');
      setDuplicateMessage(null);

      samplingService
        .checkSampleId(debouncedManualId.trim())
        .then((res) => {
          if (res.isAvailable) {
            setIdCheckStatus('available');
            setDuplicateMessage(null);
          } else {
            setIdCheckStatus('duplicate');
            setDuplicateMessage(
              `Sample ID '${debouncedManualId.trim()}' is already registered (Accession No: ${res.existingSample?.accessionNo || 'Existing'}).`
            );
          }
        })
        .catch(() => {
          setIdCheckStatus('idle');
        });
    } else {
      setIdCheckStatus('idle');
      setDuplicateMessage(null);
    }
  }, [watchedPolicy, debouncedManualId]);

  // Mutation to persist sample to PostgreSQL through NestJS backend API
  const createMutation = useMutation({
    mutationFn: (payload: any) => samplingService.create(payload),
    onSuccess: (newSample: any) => {
      queryClient.invalidateQueries({ queryKey: ['samples-paginated'] });
      queryClient.invalidateQueries({ queryKey: ['sampling-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['next-sample-id'] });
      queryClient.invalidateQueries({ queryKey: ['sidebar-live-lab-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['portal-metrics'] });
      queryClient.invalidateQueries({ queryKey: ['lab-operations-summary'] });
      queryClient.invalidateQueries({ queryKey: ['samples-for-task-assignment'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-summary'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-audit-logs'] });
      queryClient.invalidateQueries({ queryKey: ['navbar-audit-alerts'] });
      setIsConfirmModalOpen(false);
      setPendingConfirmationData(null);

      // Automatically sync newly registered sample into Task Assignment Registry for that lab
      try {
        if (typeof window !== 'undefined') {
          const stored = localStorage.getItem('city_pharma_lims_tasks');
          const currentTasks = stored ? JSON.parse(stored) : [];

          const labRaw = (
            newSample.laboratory ||
            newSample.laboratoryType ||
            selectedLab ||
            'GENERAL'
          )
            .toString()
            .toUpperCase();
          const labKey = labRaw.includes('PEN')
            ? 'PENICILLIN'
            : labRaw.includes('CEPH') || labRaw.includes('SAF')
              ? 'CEPHALOSPORIN'
              : 'GENERAL';

          const sampleCode = newSample.sampleCode || newSample.accessionNo || `SMP-${Date.now()}`;
          const sampleName =
            newSample.nomenclature ||
            newSample.materialName ||
            pendingConfirmationData?.nomenclature ||
            'Analytical Registered Sample';

          const sec = selectedSection === 'formulation' ? 'formulation' : 'semi-base';

          const defaultAnalyst =
            labKey === 'CEPHALOSPORIN'
              ? { name: 'Cephalosporin Lab Analyst', id: 'EMP-004' }
              : labKey === 'PENICILLIN'
                ? { name: 'Penicillin Lab Analyst', id: 'EMP-005' }
                : { name: 'Rizwan', id: 'EMP-003' };

          const defaultProtocol =
            sec === 'semi-base'
              ? 'HPLC Potency Assay & Chromatographic Purity'
              : 'Uniformity of Dosage Units & Hardness Test';

          const cleanCode = sampleCode.replace(/[^a-zA-Z0-9-]/g, '');
          const taskCode = `TSK-${cleanCode}`;

          const alreadyExists = currentTasks.some(
            (t: any) =>
              (t.sampleId && t.sampleId.toUpperCase() === sampleCode.toUpperCase()) ||
              (t.taskCode && t.taskCode.toUpperCase() === taskCode.toUpperCase())
          );

          if (!alreadyExists) {
            const autoTask = {
              id: `tsk-smp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              taskCode: taskCode,
              sampleId: sampleCode,
              sampleName: sampleName,
              laboratory: labKey,
              section: sec,
              assignedAnalystName: defaultAnalyst.name,
              assignedAnalystId: defaultAnalyst.id,
              testProtocol: defaultProtocol,
              priority: newSample.priority || pendingConfirmationData?.priority || 'URGENT',
              shift: 'Morning Shift (08:00 - 16:00)',
              dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
              assignedDate: new Date().toISOString().split('T')[0],
              status: 'ASSIGNED',
              instructions: `Auto-allocated task generated upon sample registration (${newSample.lotNumber || newSample.batchId || 'Lot verified'}).`,
            };
            const updated = [autoTask, ...currentTasks];
            localStorage.setItem('city_pharma_lims_tasks', JSON.stringify(updated));
            window.dispatchEvent(new Event('lims-tasks-updated'));
          }
        }
      } catch (err) {
        console.error('Error auto-syncing sample to tasks:', err);
      }

      const committedData = pendingConfirmationData;
      const labDisplayName =
        selectedLab === 'PENICILLIN'
          ? 'Penicillin Lab'
          : selectedLab === 'CEPHALOSPORIN'
            ? 'Cephalosporin Lab'
            : 'General Lab';
      const secDisplayName =
        (selectedSection || committedData?.section) === 'formulation' ? 'Formulation' : 'Semi Basics';

      setCompletedSample({
        sampleCode: newSample.sampleCode || committedData?.customSampleId || activeSampleCode,
        accessionNo: newSample.accessionNo || nextIdData?.accessionNo || 'Assigned',
        nomenclature: newSample.nomenclature || newSample.materialName || committedData?.nomenclature || 'Sample',
        lotNumber: newSample.lotNumber || committedData?.lotNumber || 'N/A',
        priority: newSample.priority || committedData?.priority || 'ROUTINE',
        samplingDate: format(new Date(newSample.samplingDate || Date.now()), 'dd/MM/yyyy HH:mm:ss'),
        mfgDate: newSample.mfgDate || (committedData?.mfgDate ? toISODateString(committedData.mfgDate) : null),
        expDate: newSample.expDate || (committedData?.expDate ? toISODateString(committedData.expDate) : null),
        sampleQty: newSample.sampleQty ?? committedData?.sampleQty,
        unit: newSample.unit || committedData?.unit,
        laboratoryName: labDisplayName,
        sectionName: secDisplayName,
      });

      setIsConfirmModalOpen(false);
      setPendingConfirmationData(null);
      setScannedBarcode(null);
      setSelectedSection(
        defaultSection === 'formulation' || defaultSection === 'semi-base' ? defaultSection : ''
      );
      reset({
        ...defaultValues,
        section: defaultSection === 'formulation' || defaultSection === 'semi-base' ? defaultSection : '',
        sampleType: '',
        unit: '',
        priority: '',
        nomenclature: '',
        lotNumber: '',
        sampleQty: '' as any,
        mfgDate: '',
        expDate: '',
        submittedBy: '',
        batchSize: '',
        receivedBy: loggedInReceivedBy,
      });

      if (onSampleCreated) {
        onSampleCreated(newSample);
      }
    },
    onError: (err: any) => {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Failed to register sampling record. Please try again.';
      setSubmitError(Array.isArray(msg) ? msg.join(', ') : msg);
      setIsConfirmModalOpen(false);
    },
  });

  // Step 1: Validation Handler - If valid, refreshes next ID and opens Confirmation Review Modal.
  const handleFormValid = (data: SampleFormValues) => {
    setSubmitError(null);
    setToastMessage(null);
    void refetchNextId();
    setPendingConfirmationData(data);
    setIsConfirmModalOpen(true); // Guaranteed: Confirmation modal NEVER opens if validation fails
  };

  // Step 2: Validation Failure Handler - Prevents submission, auto-scrolls and focuses the first invalid field, displays toast.
  const handleFormInvalid = (formErrors: any) => {
    setIsConfirmModalOpen(false);
    setPendingConfirmationData(null);

    // Show Global Incomplete Form Toast
    setToastMessage('Incomplete Form: Please fill in all required fields before confirming.');
    setTimeout(() => {
      setToastMessage((prev) =>
        prev === 'Incomplete Form: Please fill in all required fields before confirming.' ? null : prev
      );
    }, 5000);

    // Programmatically scroll and focus directly on the first invalid field
    scrollToFirstError(formErrors, '#new-sample-form-modal');
  };

  // Step 3: Final Confirmation Committer - Submits payload after user confirms in dialog
  const handleFinalConfirm = () => {
    if (!pendingConfirmationData) return;

    const data = pendingConfirmationData;
    const finalStage =
      data.sampleType === 'Other'
        ? (data.customStage?.trim() || 'Other')
        : data.sampleType;

    const sectionTag = selectedSection === 'semi-base' ? '[Semi Basics]' : '[Formulation]';
    const finalStageWithTag = `${sectionTag} ${finalStage}`;

    const finalUnit =
      data.unit === 'Other'
        ? (data.customUnit?.trim() || 'units')
        : data.unit;

    const labToSend = selectedLab || data.laboratory || watchedLab || defaultLaboratory || 'GENERAL';
    const activeSec = (selectedSection || data.section || 'semi-base') as LabSection;
    const sectionTagLocal = activeSec === 'formulation' ? '[Formulation]' : '[Semi Basics]';
    const stageWithSection = `${sectionTagLocal} ${finalStage}`;
    const batchSizeText = data.batchSize?.trim() || '';
    const sizeTag = batchSizeText ? `[Batch Size: ${batchSizeText}]` : '';
    const payload: any = {
      laboratory: labToSend,
      section: activeSec,
      barcode: scannedBarcode || undefined,
      samplingDate: new Date().toISOString(),
      nomenclature: data.nomenclature.trim(),
      materialName: data.nomenclature.trim(),
      eNumber: selectedENumber.trim() || undefined,
      productCategory: productMode === 'MANUAL' ? 'MANUAL' : selectedProductCategory,
      specification: selectedSpecification.trim() || undefined,
      stageType: stageWithSection,
      sampleType: stageWithSection,
      sampleCode: nextIdData?.sampleCode || activeSampleCode || undefined,
      accessionNo: nextIdData?.accessionNo || undefined,
      sampleQty: Number(data.sampleQty),
      unit: finalUnit.trim(),
      batchId: data.batchId || undefined,
      lotNumber: data.lotNumber.trim(),
      mfgDate: toISODateString(data.mfgDate.trim()),
      expDate: toISODateString(data.expDate.trim()),
      submittedBy: data.submittedBy.trim(),
      receivedBy: loggedInReceivedBy,
      storageCondition: data.storageCondition ? data.storageCondition.trim() : undefined,
      priority: data.priority,
      testSpecificationIds: data.testSpecificationIds || [],
      remarks: [sectionTagLocal, sizeTag, data.remarks?.trim()].filter(Boolean).join(' '),
    };

    createMutation.mutate(payload);
  };

  // Direct Exit & Reset handler: immediately clears all form state and returns to the active lab list
  const handleExitAndReset = () => {
    setShowDiscardConfirm(false);
    setIsConfirmModalOpen(false);
    setPendingConfirmationData(null);
    setSubmitError(null);
    setToastMessage(null);
    setSuccessInfo(null);
    setCompletedSample(null);
    setScannedBarcode(null);
    setIdCheckStatus('idle');
    setDuplicateMessage(null);
    setSelectedSection('');
    setProductMode('API');
    setSelectedProductCategory('API');
    setSelectedENumber('');
    setSelectedSpecification('');
    setProductSearchText('');
    setProductDropdownOpen(false);
    reset({
      ...defaultValues,
      section: '',
      sampleType: '',
      unit: '',
      priority: '',
      nomenclature: '',
      lotNumber: '',
      sampleQty: '' as any,
      mfgDate: '',
      expDate: '',
      submittedBy: '',
      batchSize: '',
      receivedBy: loggedInReceivedBy,
    });
    onClose();
  };

  const handleConfirmDiscard = () => {
    handleExitAndReset();
  };


  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen || typeof document === 'undefined') return null;

  const activeLabLabel =
    selectedLab === 'PENICILLIN'
      ? 'Penicillin Lab'
      : selectedLab === 'CEPHALOSPORIN'
        ? 'Cephalosporin Lab'
        : 'General Lab';

  return createPortal(
    <>
      {/* Global Incomplete Form Toast Alert */}
      {toastMessage && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[120] flex items-center gap-3 bg-red-600 text-white px-4 py-3 rounded-2xl shadow-2xl border border-red-500 animate-in slide-in-from-top-4 duration-200">
          <AlertCircle className="h-5 w-5 text-white shrink-0 animate-bounce" />
          <p className="text-xs font-bold">{toastMessage}</p>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-red-200 hover:text-white p-1 rounded-md transition-colors ml-2 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Full-Screen Add Sample View: Portal above sidebar/header, shows Citi Pharma + LIMS and Back to [Lab Name] */}
      <div className="fixed inset-0 z-[100] bg-slate-50 flex flex-col overflow-y-auto font-sans animate-in fade-in duration-200">
        {/* Top Header Bar: Flat enterprise navigation bar with Back to [Lab Name] + clean Citi Pharma LIMS brand mark */}
        <header className="sticky top-0 z-30 bg-white border-b border-slate-200/90 shadow-2xs px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-4 shrink-0">
          {/* Left: Back to [Lab Name] */}
          <button
            type="button"
            onClick={handleExitAndReset}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 hover:text-slate-900 text-xs font-bold shadow-2xs transition-all cursor-pointer"
            title={`Back to ${activeLabLabel}`}
            aria-label={`Back to ${activeLabLabel}`}
          >
            <ArrowLeft className="h-4 w-4 text-slate-600" />
            <span>Back to {activeLabLabel}</span>
          </button>

          {/* Center: Clean Official Citi Pharma LIMS Brand Mark (Light/Transparent) */}
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/city-pharma-logo.png"
              alt="Citi Pharma Logo"
              className="h-8 w-8 object-contain shrink-0"
            />
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-[#0B1A30] tracking-tight text-base leading-none">
                Citi Pharma
              </span>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200">
                LIMS
              </span>
            </div>
          </div>

          {/* Right Spacer for balance */}
          <div className="w-28 hidden sm:block" />
        </header>

        {/* Centered Form Body Container */}
        <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 lg:p-8">
          {completedSample ? (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-8 space-y-6 animate-in fade-in duration-200">
              <div className="flex items-start gap-4 pb-5 border-b border-slate-100">
                <div className="h-12 w-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                      Sample Accession Completed
                    </h2>
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {completedSample.laboratoryName} • {completedSample.sectionName}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    The sampling record has been registered and assigned its official laboratory identifiers.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs">
                <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Sample ID
                  </span>
                  <span className="font-mono font-extrabold text-base text-slate-900 mt-0.5 block">
                    {completedSample.sampleCode}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Accession Number
                  </span>
                  <span className="font-mono font-extrabold text-base text-slate-900 mt-0.5 block">
                    {completedSample.accessionNo}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 sm:col-span-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Product / Material Name
                  </span>
                  <span className="font-bold text-sm text-slate-900 mt-0.5 block">
                    {completedSample.nomenclature}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200/80">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                    Batch No.
                  </span>
                  <span className="font-mono font-bold text-sm text-slate-900 mt-0.5 block">
                    {completedSample.lotNumber}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-white border border-slate-200/80 flex items-center justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                      Priority
                    </span>
                    <span
                      className={cn(
                        'inline-flex items-center mt-1 px-2.5 py-0.5 rounded-md text-xs font-bold border',
                        completedSample.priority === 'URGENT' || completedSample.priority === 'STAT'
                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                          : 'bg-blue-50 text-blue-800 border-blue-200'
                      )}
                    >
                      {completedSample.priority}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleExitAndReset}
                  className="text-xs border-slate-300 text-slate-700 cursor-pointer flex items-center gap-1.5"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back to {activeLabLabel}</span>
                </Button>

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setCompletedSample(null);
                      setSubmitError(null);
                      setToastMessage(null);
                      setSuccessInfo(null);
                      void refetchNextId();
                    }}
                    className="text-xs px-4 py-2 font-semibold cursor-pointer"
                  >
                    + Register Another Sample
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => setIsQrLabelModalOpen(true)}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-4 py-2 shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <Printer className="h-4 w-4" />
                    <span>Print Sample QR Label</span>
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm p-6 sm:p-8">
              <div className="pb-4 mb-6 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="text-xl font-bold text-slate-900 tracking-tight">Create Sampling Record</h2>
                </div>
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                  {selectedLab === 'PENICILLIN' ? 'Penicillin Lab' : selectedLab === 'CEPHALOSPORIN' ? 'Cephalosporin Lab' : 'General Lab'}
                </span>
              </div>

              <form
                id="new-sample-form-modal"
                autoComplete="off"
                onSubmit={handleSubmit(handleFormValid, handleFormInvalid)}
                noValidate
                className="space-y-4 text-xs font-sans"
              >
                {/* Explicit hidden inputs ensuring laboratory and section are registered in form */}
                <input type="hidden" {...register('laboratory')} value={selectedLab} />
                <input type="hidden" {...register('section')} value={selectedSection} />
                {/* Success Banner */}
                {successInfo && (
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-start gap-3 animate-in fade-in">
                    <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="font-bold text-sm text-emerald-950">
                        Sample Record Created Successfully!
                      </h5>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        Accession No. <strong>{successInfo.accessionNo || 'Generated'}</strong> • Sample ID{' '}
                        <strong className="font-mono">{successInfo.sampleCode}</strong> has been saved to
                        PostgreSQL in {typeof successInfo.laboratory === 'string' ? successInfo.laboratory : (successInfo.laboratory as any)?.name || 'General'} Lab.
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <Button
                          type="button"
                          variant="primary"
                          onClick={() => setIsQrLabelModalOpen(true)}
                          className="text-xs px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Print Sample QR Label</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Failure / Error Banner */}
                {submitError && (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-3 animate-in fade-in">
                    <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h5 className="font-bold text-sm text-rose-950">Submission Failed</h5>
                      <p className="text-xs text-rose-700 mt-0.5">{submitError}</p>
                    </div>
                  </div>
                )}

                {scannedBarcode && (
                  <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      <span>
                        Scanned Barcode Linked: <strong className="font-mono">{scannedBarcode}</strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setScannedBarcode(null)}
                      className="text-emerald-700 hover:text-emerald-900 text-[11px] underline ml-2 cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                )}

                {/* Section 1: Target Laboratory (Strictly isolated to opened lab only) */}
                <div className="p-3.5 rounded-xl bg-slate-50/80 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2">
                    <FlaskConical className="h-4 w-4 text-blue-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-800">Target Laboratory:</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={cn(
                        'px-4 py-1.5 rounded-lg text-xs font-bold shadow-xs inline-flex items-center gap-1.5 text-center',
                        selectedLab === 'PENICILLIN'
                          ? 'bg-amber-600 text-white'
                          : selectedLab === 'CEPHALOSPORIN'
                            ? 'bg-purple-600 text-white'
                            : 'bg-[#0066FF] text-white'
                      )}
                    >
                      {selectedLab === 'PENICILLIN'
                        ? 'Penicillin Lab'
                        : selectedLab === 'CEPHALOSPORIN'
                          ? 'Cephalosporin Lab'
                          : 'General Lab'}
                    </span>
                  </div>
                </div>

                {/* Section 2: Core Identifiers & Timing */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {/* Sampling Date & Time (ALCOA+ Contemporaneous System Timestamp — Read-Only Locked) */}
                  <div id="samplingDateTime-container">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 text-teal-700" />
                        <span>Sampling Date & Time <span className="text-red-500">*</span></span>
                      </label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                        <Lock className="h-2.5 w-2.5" />
                        <span>System Timestamp</span>
                      </span>
                    </div>

                    <div className="relative">
                      <input
                        type="text"
                        id="samplingDateTime"
                        readOnly
                        tabIndex={-1}
                        autoComplete="off"
                        {...register('samplingDateTime')}
                        className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed outline-none"
                      />
                    </div>

                    {errors.samplingDateTime && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.samplingDateTime.message}</span>
                      </p>
                    )}
                  </div>

                  {/* Sample ID & Accession No. (Auto-Generated upon Section Selection) */}
                  <div id="sampleId-container">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-800 flex items-center gap-1">
                        <span>Sample ID & A. No. <span className="text-red-500">*</span></span>
                      </label>
                    </div>

                    <div
                      className={cn(
                        'px-3 py-2 text-xs font-mono rounded-lg border flex items-center justify-between',
                        selectedSection
                          ? 'border-blue-200 bg-blue-50/70 text-blue-950'
                          : 'border-slate-200 bg-slate-100 text-slate-500'
                      )}
                    >
                      {selectedSection ? (
                        <>
                          <span className="font-extrabold flex items-center gap-1.5 text-blue-900 text-sm">
                            <Sparkles className="h-4 w-4 text-blue-600" />
                            <span>{nextAutoSampleCode}</span>
                            {nextIdData?.accessionNo && (
                              <span className="text-xs font-semibold text-slate-500 font-mono">
                                ({nextIdData.accessionNo})
                              </span>
                            )}
                          </span>
                          <span className="text-[10px] bg-blue-100 text-blue-800 px-2 py-0.5 rounded font-sans font-semibold border border-blue-200">
                            Auto Sequence
                          </span>
                        </>
                      ) : (
                        <span className="font-sans text-xs font-semibold text-slate-500">
                          Select Section to Generate ID
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Section 3: Context-Aware Product / Material Name & Batch Size */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div id="nomenclature-container" ref={productDropdownRef} className="relative">
                    <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                      <label className="block text-xs font-bold text-slate-800">
                        {selectedSection === 'semi-base'
                          ? 'Material / Bulk Name'
                          : selectedSection === 'formulation'
                            ? 'Product / Formulation Name'
                            : 'Material / Product Name'}{' '}
                        <span className="text-red-500">*</span>
                      </label>
                      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                        {(['API', 'FORMULATION', 'MANUAL'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => {
                              setProductMode(mode);
                              if (mode === 'MANUAL') {
                                setSelectedProductCategory('MANUAL');
                              } else {
                                setSelectedProductCategory(mode);
                              }
                              setProductDropdownOpen(mode !== 'MANUAL');
                              setProductSearchText('');
                              setSelectedENumber('');
                              setSelectedSpecification('');
                              setValue('nomenclature', '', { shouldValidate: false });
                            }}
                            className={cn(
                              'px-2 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer',
                              productMode === mode
                                ? 'bg-white text-navy-950 shadow-2xs border border-slate-200/80'
                                : 'text-slate-600 hover:text-slate-900'
                            )}
                          >
                            {mode === 'API' ? 'API' : mode === 'FORMULATION' ? 'Formulation' : 'Manual'}
                          </button>
                        ))}
                      </div>
                    </div>

                    {productMode === 'MANUAL' ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          id="nomenclature"
                          autoComplete="off"
                          placeholder=""
                          {...register('nomenclature')}
                          className={cn(
                            'w-full px-3 py-2 text-xs rounded-lg border outline-none font-medium transition-all',
                            errors.nomenclature
                              ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                              : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-900'
                          )}
                        />
                        <input
                          type="text"
                          autoComplete="off"
                          value={selectedENumber}
                          onChange={(e) => setSelectedENumber(e.target.value)}
                          placeholder=""
                          className="w-full px-3 py-1.5 text-[11px] font-mono rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:border-navy-900 outline-none text-slate-800"
                        />
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          type="hidden"
                          {...register('nomenclature')}
                        />
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            id="nomenclature"
                            autoComplete="off"
                            value={
                              productDropdownOpen
                                ? productSearchText
                                : selectedENumber && selectedProductCategory === 'FORMULATION' && watchedNomenclature
                                  ? `${selectedENumber} - ${watchedNomenclature}`
                                  : watchedNomenclature || productSearchText
                            }
                            placeholder=""
                            onFocus={() => {
                              setProductDropdownOpen(true);
                              if (!productSearchText && watchedNomenclature) {
                                setProductSearchText('');
                              }
                            }}
                            onChange={(e) => {
                              setProductSearchText(e.target.value);
                              setProductDropdownOpen(true);
                              if (!e.target.value.trim()) {
                                setSelectedENumber('');
                                setValue('nomenclature', '', { shouldValidate: true });
                              }
                            }}
                            className={cn(
                              'w-full pl-8 pr-8 py-2 text-xs rounded-lg border outline-none font-medium transition-all',
                              errors.nomenclature
                                ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                                : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-900'
                            )}
                          />
                          <ChevronDown className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>

                        {selectedProductCategory === 'FORMULATION' && (selectedENumber || selectedSpecification) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                            {selectedENumber && (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-teal-50 border border-teal-200 text-[10px] font-bold text-teal-800">
                                <span>E. Number:</span>
                                <span className="font-mono">{selectedENumber}</span>
                              </div>
                            )}
                            {selectedSpecification && (
                              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-[10px] font-bold text-indigo-800">
                                <span>Specification:</span>
                                <span>{selectedSpecification}</span>
                              </div>
                            )}
                          </div>
                        )}

                        {productDropdownOpen && (
                          <div className="absolute z-40 mt-1 w-full max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                            {isCatalogLoading ? (
                              <div className="px-3 py-3 text-xs text-slate-500">
                                Loading products catalog...
                              </div>
                            ) : filteredCatalogItems.length === 0 ? (
                              <div className="px-3 py-3 text-xs text-slate-500">
                                No matching products found. Switch to{' '}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProductMode('MANUAL');
                                    setSelectedProductCategory('MANUAL');
                                    setProductDropdownOpen(false);
                                    setValue('nomenclature', productSearchText, { shouldValidate: true });
                                  }}
                                  className="text-teal-700 font-bold underline cursor-pointer"
                                >
                                  Manual
                                </button>{' '}
                                to enter custom product.
                              </div>
                            ) : (
                              filteredCatalogItems.map((item) => {
                                const isFormulation = item.category === 'FORMULATION';
                                const baseLabel =
                                  isFormulation && item.eNumber
                                    ? `${item.eNumber} - ${item.name}`
                                    : item.name;
                                const displayLabel =
                                  isFormulation && item.specification
                                    ? `${baseLabel} (${item.specification})`
                                    : baseLabel;
                                const isSelected =
                                  watchedNomenclature === item.name &&
                                  selectedProductCategory === item.category;
                                return (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      setValue('nomenclature', item.name, {
                                        shouldValidate: true,
                                        shouldDirty: true,
                                      });
                                      setSelectedProductCategory(
                                        isFormulation ? 'FORMULATION' : 'API'
                                      );
                                      setSelectedENumber(item.eNumber || '');
                                      setSelectedSpecification(item.specification || '');
                                      setProductSearchText(baseLabel);
                                      setProductDropdownOpen(false);
                                    }}
                                    className={cn(
                                      'w-full text-left px-3 py-2 text-xs hover:bg-teal-50/70 transition-colors cursor-pointer flex items-center justify-between gap-2',
                                      isSelected && 'bg-teal-50 font-bold text-teal-900'
                                    )}
                                  >
                                    <span className="truncate">{displayLabel}</span>
                                    {isSelected && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                                  </button>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {errors.nomenclature && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.nomenclature.message}</span>
                      </p>
                    )}
                  </div>

                  <div id="batchSize-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Batch Size
                    </label>
                    <input
                      type="text"
                      inputMode="decimal"
                      id="batchSize"
                      autoComplete="off"
                      {...register('batchSize')}
                      className={cn(
                        'w-full min-w-0 px-2.5 py-2 text-xs font-mono rounded-lg border outline-none transition-all',
                        errors.batchSize
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-800'
                      )}
                    />
                    {errors.batchSize && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.batchSize.message}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Section 4: Lab Subsection (Semi Basics vs Formulation), Stage / Category, Batch / Lot No., Quantity & Units */}
                <div
                  id="section-container"
                  className={cn(
                    'p-3 rounded-xl bg-gradient-to-r from-slate-50 to-blue-50/40 border space-y-2',
                    errors.section ? 'border-red-400 bg-red-50/20' : 'border-slate-200/90'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Layers className="h-4 w-4 text-blue-600" />
                      <span>Laboratory Section</span>
                      <span className="text-red-500">*</span>
                    </label>
                    <span
                      className={cn(
                        'text-[11px] font-semibold px-2 py-0.5 rounded-md border',
                        selectedSection === 'semi-base' || selectedSection === 'formulation'
                          ? 'text-blue-700 bg-blue-100/60 border-blue-200/60'
                          : 'text-slate-500 bg-white border-slate-200'
                      )}
                    >
                      {selectedSection === 'semi-base'
                        ? 'Semi Basics Active'
                        : selectedSection === 'formulation'
                          ? 'Formulation Active'
                          : 'Select Section'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedSection !== 'semi-base') {
                          setSelectedSection('semi-base');
                          setValue('section', 'semi-base', { shouldValidate: true, shouldDirty: true });
                          setValue('sampleType', '', { shouldValidate: false });
                          setValue('customStage', '');
                        }
                      }}
                      className={cn(
                        'px-3 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center gap-2 cursor-pointer',
                        selectedSection === 'semi-base'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-2 ring-blue-500/20'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      )}
                    >
                      <Layers className="h-3.5 w-3.5" />
                      <span>1. Semi Basics (In-Process / Bulk)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedSection !== 'formulation') {
                          setSelectedSection('formulation');
                          setValue('section', 'formulation', { shouldValidate: true, shouldDirty: true });
                          setValue('sampleType', '', { shouldValidate: false });
                          setValue('customStage', '');
                        }
                      }}
                      className={cn(
                        'px-3 py-2 rounded-xl text-xs font-bold transition-all border flex items-center justify-center gap-2 cursor-pointer',
                        selectedSection === 'formulation'
                          ? 'bg-blue-600 text-white border-blue-600 shadow-xs ring-2 ring-blue-500/20'
                          : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>2. Formulation (Finished Product)</span>
                    </button>
                  </div>
                  {errors.section && (
                    <p className="text-[11px] text-red-600 flex items-center gap-1 font-medium">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span>{errors.section.message}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {/* Stage / Type */}
                  <div id="sampleType-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      {selectedSection === 'semi-base'
                        ? 'Semi Basics Category'
                        : selectedSection === 'formulation'
                          ? 'Formulation Category'
                          : 'Category'}{' '}
                      <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="sampleType"
                      {...register('sampleType')}
                      disabled={!selectedSection}
                      className={cn(
                        'w-full px-2.5 py-2 text-xs rounded-lg border outline-none bg-white font-medium transition-all',
                        !watchedSampleType ? 'text-slate-400' : 'text-slate-800',
                        !selectedSection && 'bg-slate-100 cursor-not-allowed',
                        errors.sampleType
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900'
                      )}
                    >
                      <option value="" disabled>
                        {selectedSection ? 'Select Category...' : 'Select Section first...'}
                      </option>
                      {(selectedSection === 'semi-base'
                        ? SEMI_BASE_STAGES
                        : selectedSection === 'formulation'
                          ? FORMULATION_STAGES
                          : []
                      ).map((stg) => (
                        <option key={stg} value={stg} className="text-slate-800">
                          {stg}
                        </option>
                      ))}
                    </select>
                    {errors.sampleType && (
                      <p className="text-[11px] text-red-600 mt-1 font-medium">
                        {errors.sampleType.message}
                      </p>
                    )}

                    {/* When "Other" is selected, render manual text input */}
                    {watchedSampleType === 'Other' && (
                      <div className="mt-2 animate-in fade-in duration-150" id="customStage-container">
                        <label className="block text-[10px] font-bold text-blue-700 mb-0.5">
                          Specify Custom Stage <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          id="customStage"
                          autoComplete="off"
                          {...register('customStage')}
                          placeholder="Enter stage name"
                          className={cn(
                            'w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none font-medium text-slate-900',
                            errors.customStage
                              ? 'border-red-500 focus:border-red-500 bg-red-50/20'
                              : 'border-blue-400 bg-blue-50/40 focus:border-blue-600'
                          )}
                        />
                        {errors.customStage && (
                          <p className="text-[10px] text-red-600 mt-0.5">
                            {errors.customStage.message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Batch / Lot No. */}
                  <div id="lotNumber-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Batch No. / Lot No. <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      id="lotNumber"
                      autoComplete="off"
                      {...register('lotNumber')}
                      onChange={(e) => {
                        setValue('lotNumber', e.target.value.toUpperCase(), { shouldValidate: true, shouldDirty: true });
                      }}
                      className={cn(
                        'w-full px-2.5 py-2 text-xs font-mono uppercase rounded-lg border outline-none transition-all',
                        errors.lotNumber
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-800'
                      )}
                    />
                    {errors.lotNumber && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.lotNumber.message}</span>
                      </p>
                    )}
                  </div>

                  {/* Qty. of Sample */}
                  <div id="sampleQty-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Qty. of Sample <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="number"
                      id="sampleQty"
                      autoComplete="off"
                      step="any"
                      min="0.01"
                      {...register('sampleQty')}
                      className={cn(
                        'w-full px-2.5 py-2 text-xs font-mono rounded-lg border outline-none transition-all',
                        errors.sampleQty
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-800'
                      )}
                    />
                    {errors.sampleQty && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.sampleQty.message}</span>
                      </p>
                    )}
                  </div>

                  {/* Quantity Unit */}
                  <div id="unit-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1">
                      Quantity Unit <span className="text-red-500">*</span>
                    </label>
                    <select
                      id="unit"
                      {...register('unit')}
                      className={cn(
                        'w-full px-2.5 py-2 text-xs rounded-lg border outline-none bg-white font-medium transition-all',
                        !watchedUnit ? 'text-slate-400' : 'text-slate-800',
                        errors.unit
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900'
                      )}
                    >
                      <option value="" disabled>
                        Select Unit...
                      </option>
                      <option value="tablets" className="text-slate-800">Tablets</option>
                      <option value="capsules" className="text-slate-800">Capsules</option>
                      <option value="kg" className="text-slate-800">Kilograms (kg)</option>
                      <option value="g" className="text-slate-800">Grams (g)</option>
                      <option value="L" className="text-slate-800">Liters (L)</option>
                      <option value="mL" className="text-slate-800">Milliliters (mL)</option>
                      <option value="vials" className="text-slate-800">Vials</option>
                      <option value="ampoules" className="text-slate-800">Ampoules</option>
                      <option value="strips" className="text-slate-800">Strips</option>
                      <option value="Other" className="text-slate-800">Other</option>
                    </select>
                    {errors.unit && (
                      <p className="text-[11px] text-red-600 mt-1 font-medium">
                        {errors.unit.message}
                      </p>
                    )}

                    {/* When "Other" is selected, render manual text input */}
                    {watchedUnit === 'Other' && (
                      <div className="mt-2 animate-in fade-in duration-150" id="customUnit-container">
                        <label className="block text-[10px] font-bold text-blue-700 mb-0.5">
                          Specify Custom Unit <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          id="customUnit"
                          autoComplete="off"
                          {...register('customUnit')}
                          placeholder="Enter custom unit"
                          className={cn(
                            'w-full px-2.5 py-1.5 text-xs rounded-lg border outline-none font-medium text-slate-900',
                            errors.customUnit
                              ? 'border-red-500 focus:border-red-500 bg-red-50/20'
                              : 'border-blue-400 bg-blue-50/40 focus:border-blue-600'
                          )}
                        />
                        {errors.customUnit && (
                          <p className="text-[10px] text-red-600 mt-0.5">
                            {errors.customUnit.message}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Section 5: Dates with Validation (Never accept expiry earlier than manufacturing) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
                  <div id="mfgDate-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-navy-900" />
                      <span>Manufacturing Date (MFG Date) <span className="text-red-500">*</span></span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="dd/mm/yyyy"
                      autoComplete="off"
                      id="mfgDate"
                      {...register('mfgDate')}
                      onChange={(e) => {
                        const formatted = formatDigitsToDDMMYYYY(e.target.value);
                        setValue('mfgDate', formatted, { shouldValidate: false, shouldDirty: true });
                        clearErrors('mfgDate');
                        if (formatted.length === 10) {
                          void trigger('mfgDate');
                          if (watch('expDate')?.length === 10) {
                            void trigger('expDate');
                          }
                        }
                      }}
                      onBlur={(e) => {
                        if (e.target.value.trim().length > 0) {
                          void trigger('mfgDate');
                          if (watch('expDate')?.length === 10) {
                            void trigger('expDate');
                          }
                        }
                      }}
                      className={cn(
                        'w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none bg-white placeholder:text-slate-400 transition-all',
                        errors.mfgDate
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 text-slate-800'
                      )}
                    />
                    {errors.mfgDate && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.mfgDate.message}</span>
                      </p>
                    )}
                  </div>

                  <div id="expDate-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <Calendar className="h-3.5 w-3.5 text-navy-900" />
                      <span>Expiry Date (EXP Date) <span className="text-red-500">*</span></span>
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="dd/mm/yyyy"
                      autoComplete="off"
                      id="expDate"
                      {...register('expDate')}
                      onChange={(e) => {
                        const formatted = formatDigitsToDDMMYYYY(e.target.value);
                        setValue('expDate', formatted, { shouldValidate: false, shouldDirty: true });
                        clearErrors('expDate');
                        if (formatted.length === 10) {
                          void trigger('expDate');
                        }
                      }}
                      onBlur={(e) => {
                        if (e.target.value.trim().length > 0) {
                          void trigger('expDate');
                        }
                      }}
                      className={cn(
                        'w-full px-3 py-2 text-xs font-mono rounded-lg border outline-none bg-white placeholder:text-slate-400 transition-all',
                        errors.expDate
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 text-slate-800'
                      )}
                    />
                    {errors.expDate && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.expDate.message}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Section 7: Personnel & Traceability (Submitted By & Locked Received By) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div id="submittedBy-container">
                    <label className="block text-xs font-bold text-slate-800 mb-1 flex items-center gap-1.5">
                      <User className="h-3.5 w-3.5 text-navy-900" />
                      <span>Submitted By <span className="text-red-500">*</span></span>
                    </label>
                    <input
                      type="text"
                      id="submittedBy"
                      autoComplete="off"
                      {...register('submittedBy')}
                      className={cn(
                        'w-full px-3 py-2 text-xs rounded-lg border outline-none transition-all',
                        errors.submittedBy
                          ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20 text-slate-900'
                          : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 bg-white text-slate-800'
                      )}
                    />
                    {errors.submittedBy && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.submittedBy.message}</span>
                      </p>
                    )}
                  </div>

                  <div id="receivedBy-container">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-teal-700" />
                        <span>Received By <span className="text-red-500">*</span></span>
                      </label>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 bg-teal-50 px-1.5 py-0.5 rounded border border-teal-200">
                        <Lock className="h-2.5 w-2.5" />
                        <span>Session Locked</span>
                      </span>
                    </div>
                    <input
                      type="text"
                      id="receivedBy"
                      readOnly
                      tabIndex={-1}
                      autoComplete="off"
                      {...register('receivedBy')}
                      className="w-full px-3 py-2 text-xs rounded-lg border border-slate-200 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed outline-none"
                    />
                    {errors.receivedBy && (
                      <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                        <AlertCircle className="h-3 w-3 shrink-0" />
                        <span>{errors.receivedBy.message}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Section 8: Testing Priority */}
                <div id="priority-container">
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-800">
                      Priority <span className="text-red-500">*</span>
                    </label>
                    {watchedPriority && (
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-bold font-mono border',
                          watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                            ? 'bg-amber-100 text-amber-800 border-amber-300 animate-pulse'
                            : 'bg-blue-100 text-blue-800 border-blue-300'
                        )}
                      >
                        {watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                          ? '1 Hr - 2 Days'
                          : '5 - 15 Days'}
                      </span>
                    )}
                  </div>
                  <select
                    id="priority"
                    {...register('priority')}
                    className={cn(
                      'w-full px-3 py-2 text-xs rounded-lg border outline-none bg-white font-medium transition-all',
                      !watchedPriority ? 'text-slate-400' : 'text-slate-800',
                      errors.priority
                        ? 'border-red-500 focus:border-red-500 focus:ring-2 focus:ring-red-500/20 bg-red-50/20'
                        : 'border-slate-300 focus:border-navy-900 focus:ring-1 focus:ring-navy-900'
                    )}
                  >
                    <option value="" disabled>
                      Select Priority...
                    </option>
                    <option value="ROUTINE" className="text-slate-800">Routine (5 - 15 Days)</option>
                    <option value="URGENT" className="text-slate-800">Urgent (1 Hr - 2 Days)</option>
                  </select>
                  {errors.priority && (
                    <p className="text-[11px] text-red-600 mt-1 flex items-center gap-1 font-medium">
                      <AlertCircle className="h-3 w-3 shrink-0" />
                      <span>{errors.priority.message}</span>
                    </p>
                  )}
                </div>

                {/* Priority SLA Turnaround Notice (Shown once Priority is selected) */}
                {watchedPriority && (
                  <div
                    className={cn(
                      'p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition-all',
                      watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                        ? 'bg-amber-50/90 border-amber-300 text-amber-950 shadow-2xs'
                        : 'bg-blue-50/80 border-blue-200 text-blue-950'
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={cn(
                          'h-8 w-8 rounded-lg flex items-center justify-center shrink-0 font-bold',
                          watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                            ? 'bg-amber-500 text-white animate-pulse'
                            : 'bg-blue-600 text-white'
                        )}
                      >
                        {watchedPriority === 'URGENT' || watchedPriority === 'STAT' ? (
                          <AlertTriangle className="h-4 w-4" />
                        ) : (
                          <Clock className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">
                            {watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                              ? 'Urgent Fast-Track Testing Target (1 Hr - 2 Days)'
                              : 'Standard Routine Testing Target (5 - 15 Days)'}
                          </span>
                          {(watchedPriority === 'URGENT' || watchedPriority === 'STAT') && (
                            <span className="px-1.5 py-0.2 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-600 text-white">
                              Analyst Alert Active
                            </span>
                          )}
                        </div>
                        {(watchedPriority === 'URGENT' || watchedPriority === 'STAT') && (
                          <p className="text-[11px] text-amber-800 mt-0.5">
                            Live notification and top header alert will be sent directly to the QC Analyst and Administration.
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span
                        className={cn(
                          'inline-flex items-center px-3 py-1.5 rounded-lg font-mono font-bold text-xs shadow-2xs',
                          watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                            ? 'bg-amber-500 text-white animate-pulse'
                            : 'bg-blue-600 text-white'
                        )}
                      >
                        {watchedPriority === 'URGENT' || watchedPriority === 'STAT'
                          ? '1 Hr - 2 Days'
                          : '5 - 15 Days'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Footer Actions */}
                <div className="flex items-center justify-between pt-3.5 border-t border-slate-200">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleExitAndReset}
                    disabled={isSubmitting || createMutation.isPending}
                    className="text-xs border-slate-300 text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </Button>

                  <div className="flex items-center gap-2">
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={isSubmitting || createMutation.isPending || idCheckStatus === 'duplicate'}
                      className="bg-navy-900 hover:bg-navy-800 text-white font-semibold text-xs shadow-xs cursor-pointer px-4 py-2"
                    >
                      {isSubmitting || createMutation.isPending ? (
                        <div className="flex items-center gap-2">
                          <div className="h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          <span>Submitting to PostgreSQL...</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <Sparkles className="h-3.5 w-3.5 text-teal-400 mr-1" />
                          <span>Review & Confirm Details</span>
                        </div>
                      )}
                    </Button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Protected Confirmation Modal: Opens ONLY when all client-side validations pass with 100% valid state */}
      {isConfirmModalOpen && pendingConfirmationData && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 sm:p-6 overflow-y-auto animate-in fade-in duration-200">
          <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs transition-opacity" onClick={() => setIsConfirmModalOpen(false)} />

          <div className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-10 flex flex-col my-auto animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 bg-gradient-to-r from-slate-900 via-slate-800 to-navy-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-teal-500/20 text-teal-400 flex items-center justify-center border border-teal-500/30">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white tracking-tight">Confirm Sample Registration Details</h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="text-slate-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Verified Details Summary */}
            <div className="p-6 space-y-3.5 max-h-[70vh] overflow-y-auto text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Sample ID:</span>
                  <span className="font-mono font-bold text-slate-900 text-sm">{activeSampleCode}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Accession Number:</span>
                  <span className="font-mono font-bold text-slate-900">{nextIdData?.accessionNo || 'Auto-Generated'}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">System Intake Timestamp:</span>
                  <span className="font-mono font-semibold text-slate-900">{pendingConfirmationData.samplingDateTime}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">
                    {selectedSection === 'formulation'
                      ? 'Product / Formulation Name:'
                      : selectedSection === 'semi-base'
                        ? 'Material / Bulk Name:'
                        : 'Material / Product Name:'}
                  </span>
                  <span className="font-bold text-slate-900 text-right max-w-[220px] truncate">{pendingConfirmationData.nomenclature}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Batch / Lot Number:</span>
                  <span className="font-mono font-bold text-slate-900">{pendingConfirmationData.lotNumber}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Target Laboratory:</span>
                  <span className="font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                    {selectedLab === 'PENICILLIN'
                      ? 'Penicillin Lab'
                      : selectedLab === 'CEPHALOSPORIN'
                        ? 'Cephalosporin Lab'
                        : 'General Lab'}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Stage / Lab Section:</span>
                  <span className="font-semibold text-slate-900">
                    {selectedSection === 'semi-base' ? 'Semi Basics' : 'Formulation'} • {pendingConfirmationData.sampleType}
                  </span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Received Quantity & UoM:</span>
                  <span className="font-bold text-slate-900">{pendingConfirmationData.sampleQty} {pendingConfirmationData.unit}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Manufacturing & Expiry:</span>
                  <span className="font-mono text-slate-900">MFG: {pendingConfirmationData.mfgDate} | EXP: {pendingConfirmationData.expDate}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Submitted By:</span>
                  <span className="font-semibold text-slate-900">{pendingConfirmationData.submittedBy}</span>
                </div>
                <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                  <span className="text-slate-500 font-medium">Received By:</span>
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <span>{pendingConfirmationData.receivedBy || loggedInReceivedBy}</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-600">
                      Session Verified
                    </span>
                  </span>
                </div>
                {pendingConfirmationData.batchSize && (
                  <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                    <span className="text-slate-500 font-medium">Batch Size:</span>
                    <span className="font-mono font-semibold text-slate-900">
                      {pendingConfirmationData.batchSize}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 font-medium">Priority SLA:</span>
                  <span
                    className={cn(
                      'font-bold px-2 py-0.5 rounded border',
                      pendingConfirmationData.priority === 'URGENT' || pendingConfirmationData.priority === 'STAT'
                        ? 'text-amber-700 bg-amber-50 border-amber-200'
                        : 'text-blue-700 bg-blue-50 border-blue-200'
                    )}
                  >
                    {pendingConfirmationData.priority} (
                    {pendingConfirmationData.priority === 'URGENT' || pendingConfirmationData.priority === 'STAT'
                      ? '1 Hr - 2 Days'
                      : '5 - 15 Days'}
                    )
                  </span>
                </div>
              </div>
            </div>

            {/* Confirmation Action Buttons */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsConfirmModalOpen(false)}
                disabled={createMutation.isPending}
                className="text-xs"
              >
                Keep Editing
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleFinalConfirm}
                disabled={createMutation.isPending}
                className="bg-navy-900 hover:bg-navy-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                {createMutation.isPending ? (
                  <div className="flex items-center gap-1.5">
                    <div className="h-3 w-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Committing to Database...</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" />
                    <span>Confirm & Accession Sample</span>
                  </div>
                )}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Changes Confirmation Modal */}
      {showDiscardConfirm && (
        <Modal
          isOpen={showDiscardConfirm}
          onClose={() => setShowDiscardConfirm(false)}
          title="Discard Unsaved Changes?"
          subtitle="Form data has not been submitted"
          maxWidth="md"
        >
          <div className="space-y-4 text-xs text-slate-700">
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-amber-950">You have entered unsaved sample data.</p>
                <p className="text-xs text-amber-800 mt-1 leading-relaxed">
                  Are you sure you want to discard this record? All entered fields will be cleared and no data will be saved.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDiscardConfirm(false)}
                className="text-xs"
              >
                Keep Editing
              </Button>
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleConfirmDiscard}
                className="bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
              >
                Discard Changes
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* QR Code Scanner Modal */}
      <QrScannerModal
        isOpen={isQrScannerOpen}
        onClose={() => setIsQrScannerOpen(false)}
        onScan={handleScanResult}
      />

      {/* QR Code Label Print / Preview Modal */}
      <SampleQrLabelModal
        isOpen={isQrLabelModalOpen}
        onClose={() => setIsQrLabelModalOpen(false)}
        qrDataUrl={qrDataUrl}
        sampleCode={completedSample?.sampleCode || activeSampleCode}
        accessionNo={completedSample?.accessionNo || nextIdData?.accessionNo}
        nomenclature={completedSample?.nomenclature || watchedNomenclature || 'Pharmaceutical Sample'}
        lotNumber={completedSample?.lotNumber || watchedLotNumber || 'N/A'}
        mfgDate={completedSample ? completedSample.mfgDate : watchedMfgDate}
        expDate={completedSample ? completedSample.expDate : watchedExpDate}
        laboratoryName={
          completedSample?.laboratoryName ||
          (watchedLab === 'PENICILLIN'
            ? 'Penicillin Lab'
            : watchedLab === 'CEPHALOSPORIN'
              ? 'Cephalosporin Lab'
              : 'General Lab')
        }
        sectionName={
          completedSample?.sectionName ||
          (selectedSection === 'semi-base' ? 'Semi Basics' : 'Formulation')
        }
        samplingDate={completedSample?.samplingDate || format(liveDate, 'dd/MM/yyyy HH:mm:ss')}
        sampleQty={completedSample?.sampleQty ?? watch('sampleQty')}
        unit={completedSample?.unit || watch('unit')}
        priority={completedSample?.priority || watchedPriority}
      />

      {/* Official Post-Creation Container Chit Modal (End of Sample Addition) */}
      {isCreatedChitOpen && createdSampleForChit && (
        <SampleRoutingChitModal
          isOpen={isCreatedChitOpen}
          onClose={() => {
            setIsCreatedChitOpen(false);
            setCreatedSampleForChit(null);
            reset(defaultValues);
            onClose();
          }}
          chitData={{
            sample: createdSampleForChit,
            destinationLab: 'PENDING_WORKFLOW',
            submittedByName: createdSampleForChit.submittedBy || user?.fullName || 'Sampling Officer',
            submittedAt: createdSampleForChit.samplingDate || new Date().toISOString(),
          }}
          onProceedToSubmit={(sample) => {
            setIsCreatedChitOpen(false);
            setCreatedSampleForChit(null);
            reset(defaultValues);
            onClose();
            if (onProceedToSubmit) {
              onProceedToSubmit(sample);
            }
          }}
          onViewSampleDetails={(sample) => {
            setIsCreatedChitOpen(false);
            setCreatedSampleForChit(null);
            reset(defaultValues);
            onClose();
            if (onSampleCreated) {
              onSampleCreated(sample);
            }
          }}
        />
      )}
    </>,
    document.body
  );
}
