'use client';

import React, { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Product, ProductDocument } from '@/types/lims';
import { productService } from '@/services/product.service';
import { atmService } from '@/services/atm.service';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { matchesDateRangeFilter } from '@/lib/date';
import {
  Folder,
  FileText,
  Download,
  Eye,
  X,
  UploadCloud,
  Calendar,
  Clock,
  Maximize2,
  Minimize2,
  Trash2,
  Plus,
  ExternalLink,
  CheckCircle2,
  Check,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  RotateCcw,
  XCircle,
  ShieldAlert,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Printer,
  Search,
  Edit3,
  Lock,
} from 'lucide-react';

export interface DocumentCategoryConfig {
  key: string;
  name: string;
  shortLabel: string;
  badgeColor: string;
  badgeBg: string;
  badgeBorder: string;
}

export const DOCUMENT_CATEGORIES: DocumentCategoryConfig[] = [
  {
    key: 'STP_METHOD',
    name: 'Standard Testing Procedure (STP / Method)',
    shortLabel: 'STP Method',
    badgeColor: 'text-emerald-700',
    badgeBg: 'bg-emerald-50',
    badgeBorder: 'border-emerald-200',
  },
  {
    key: 'FINISHED_SPEC',
    name: 'Finished Product Specification (FPS)',
    shortLabel: 'Finished Spec',
    badgeColor: 'text-blue-700',
    badgeBg: 'bg-blue-50',
    badgeBorder: 'border-blue-200',
  },
  {
    key: 'CORE_SPEC',
    name: 'Core / In-Process Specification',
    shortLabel: 'Core Spec',
    badgeColor: 'text-amber-700',
    badgeBg: 'bg-amber-50',
    badgeBorder: 'border-amber-200',
  },
  {
    key: 'CALCULATION_GUIDELINE',
    name: 'Calculation Guideline & Working Sheet',
    shortLabel: 'Calc Sheet',
    badgeColor: 'text-purple-700',
    badgeBg: 'bg-purple-50',
    badgeBorder: 'border-purple-200',
  },
  {
    key: 'RAW_MATERIAL_SPEC',
    name: 'Raw Material & Packaging Spec',
    shortLabel: 'RM / PM Spec',
    badgeColor: 'text-rose-700',
    badgeBg: 'bg-rose-50',
    badgeBorder: 'border-rose-200',
  },
  {
    key: 'VALIDATION_REPORT',
    name: 'Method Validation Protocol & Report',
    shortLabel: 'Validation',
    badgeColor: 'text-indigo-700',
    badgeBg: 'bg-indigo-50',
    badgeBorder: 'border-indigo-200',
  },
  {
    key: 'COA',
    name: 'Certificate of Analysis (CoA)',
    shortLabel: 'CoA',
    badgeColor: 'text-teal-700',
    badgeBg: 'bg-teal-50',
    badgeBorder: 'border-teal-200',
  },
  {
    key: 'GENERAL_DOC',
    name: 'General Quality Document',
    shortLabel: 'General Doc',
    badgeColor: 'text-slate-700',
    badgeBg: 'bg-slate-100',
    badgeBorder: 'border-slate-200',
  },
];

// Alias for backwards compatibility
export const DOCUMENT_SLOTS = DOCUMENT_CATEGORIES;

export const DOCUMENT_CATEGORY_OPTIONS: string[] = [
  'Master ATM (STP / Method)',
  'Calculation Sheet',
  'Standard Testing Procedure (STP / Method)',
  'Raw Material & Packaging Spec (RM / PM Spec)',
  'Certificate of Analysis (COA) Template',
  'Method Validation Protocol',
  'Stability Study Protocol',
  'Finished Product Specification (FPS)',
  'Core / In-Process Specification',
  'General Quality Document',
];

interface ProductFolderViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: Product | null;
  readOnly?: boolean;
  activeMonthFilter?: string;
  searchQuery?: string;
  searchBy?: 'ALL' | 'NAME' | 'DOC_NUMBER' | 'VERSION';
  categoryFilter?: string;
  onSelectSlotForUpload?: (product: Product, slotKey: string) => void;
  onOpenMainUploadForProduct?: (product: Product) => void;
  onDocumentDeleted?: () => void;
  onDocumentUploaded?: () => void;
}

export function ProductFolderViewerModal({
  isOpen,
  onClose,
  product,
  readOnly = false,
  activeMonthFilter,
  searchQuery = '',
  searchBy = 'ALL',
  categoryFilter = 'ALL',
  onSelectSlotForUpload,
  onOpenMainUploadForProduct,
  onDocumentDeleted,
  onDocumentUploaded,
}: ProductFolderViewerModalProps) {
  const { user } = useAuth();
  const isHOD =
    (user?.role as string) === 'HOD' ||
    (user?.role === 'ADMIN' &&
      (user?.username === 'admin.office' ||
        user?.fullName?.toUpperCase().includes('HOD')));
  const isAdmin = (user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN') && !isHOD;
  const canApproveDeletion = isAdmin || isHOD;
  const isAnalyst =
    user?.role === 'QC_ANALYST' ||
    user?.role === 'ANALYST' ||
    user?.role === 'TESTING_ANALYST';
  const normRole = String(user?.role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  const isUploaderRole = normRole === 'SUPER_ADMIN' || normRole === 'DOCUMENTATION_MANAGER';
  const isEffectiveReadOnly = readOnly || isAnalyst || !isUploaderRole;

  const [activeViewingDoc, setActiveViewingDoc] = useState<ProductDocument | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Deletion request dialog state for Documentation Manager
  const [requestDeleteDoc, setRequestDeleteDoc] = useState<ProductDocument | null>(null);
  const [deleteReasonInput, setDeleteReasonInput] = useState<string>('');
  const [isSubmittingDeleteRequest, setIsSubmittingDeleteRequest] = useState<boolean>(false);
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  // ATM Edit Request & Replace modal state
  const [requestAtmEditOpen, setRequestAtmEditOpen] = useState(false);
  const [atmEditReason, setAtmEditReason] = useState('');
  const [isSubmittingAtmRequest, setIsSubmittingAtmRequest] = useState(false);
  const [replaceAtmOpen, setReplaceAtmOpen] = useState(false);
  const [replaceAtmFile, setReplaceAtmFile] = useState<File | null>(null);
  const [replaceAtmVersion, setReplaceAtmVersion] = useState('');
  const [replaceAtmNotes, setReplaceAtmNotes] = useState('');
  const [isReplacingAtm, setIsReplacingAtm] = useState(false);

  const isActiveDocAtm = Boolean(
    activeViewingDoc &&
      (((activeViewingDoc as any).docType || '').toUpperCase() === 'ATM' ||
        (activeViewingDoc.category || '').toUpperCase().includes('ATM'))
  );

  const {
    data: atmEditStatus,
    refetch: refetchAtmEditStatus,
  } = useQuery({
    queryKey: ['atm-edit-status', activeViewingDoc?.id],
    queryFn: () => atmService.getEditStatus(activeViewingDoc!.id),
    enabled: Boolean(isOpen && activeViewingDoc && isActiveDocAtm),
  });

  // In-modal direct upload state
  const [isUploadingInModal, setIsUploadingInModal] = useState<boolean>(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState<string>('');
  const [uploadCustomCategory, setUploadCustomCategory] = useState<string>('');
  const [uploadDocumentNumber, setUploadDocumentNumber] = useState<string>('');
  const [uploadVersionNumber, setUploadVersionNumber] = useState<string>('');
  const [uploadTitle, setUploadTitle] = useState<string>('');
  const [uploadNotes, setUploadNotes] = useState<string>('');
  const [isSubmittingUpload, setIsSubmittingUpload] = useState<boolean>(false);
  const [isBulkUploadingCalc, setIsBulkUploadingCalc] = useState<boolean>(false);
  const bulkCalcInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [uploadFormErrors, setUploadFormErrors] = useState<Record<string, string>>({});
  const uploadCategoryRef = useRef<HTMLSelectElement>(null);
  const uploadCustomCategoryRef = useRef<HTMLInputElement>(null);
  const uploadDocNumRef = useRef<HTMLInputElement>(null);
  const uploadVerNumRef = useRef<HTMLInputElement>(null);
  const uploadTitleRef = useRef<HTMLInputElement>(null);
  const uploadDropzoneRef = useRef<HTMLDivElement>(null);
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const [folderSearch, setFolderSearch] = useState<string>('');
  const [folderCategory, setFolderCategory] = useState<string>('ALL');
  const [docPage, setDocPage] = useState<number>(1);
  const DOCS_PER_PAGE = 25;
  const modalFileInputRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (isOpen) {
      setFolderSearch('');
      setFolderCategory('ALL');
      setDocPage(1);
      setIsUploadingInModal(false);
      setUploadCategory('');
      setUploadCustomCategory('');
      setUploadDocumentNumber('');
      setUploadVersionNumber('');
      setUploadTitle('');
      setUploadFile(null);
      setUploadFormErrors({});
    }
  }, [isOpen, product?.id]);

  // Server-side paginated documents query for scalable folders (hundreds/thousands of files)
  const { data: paginatedDocsRes, refetch } = useQuery({
    queryKey: ['product-folder-modal-docs', product?.id, docPage, DOCS_PER_PAGE],
    queryFn: () =>
      product?.id
        ? productService.getDocumentsPaginated(product.id, docPage, DOCS_PER_PAGE)
        : null,
    enabled: isOpen && !!product?.id,
    refetchInterval: 3000,
  });

  const isDocSearchMatch = React.useCallback(
    (doc: ProductDocument) => {
      const catMatch =
        categoryFilter && categoryFilter !== 'ALL'
          ? (doc.category || '').trim().toLowerCase() === categoryFilter.trim().toLowerCase()
          : false;

      const q = (searchQuery || '').trim();
      let queryMatch = false;
      if (q && searchBy !== 'NAME') {
        const docNum = (doc.documentNumber || '').trim().toLowerCase();
        const verNum = (doc.versionNumber || `v${doc.version || 1}.0`).trim().toLowerCase();
        const stripped = q.replace(/^v/i, '').toLowerCase();
        const withV = `v${stripped}`;
        const matchesDocNum = docNum === q.toLowerCase();
        const matchesVer = verNum === withV || verNum === stripped;
        if (searchBy === 'DOC_NUMBER') queryMatch = matchesDocNum;
        else if (searchBy === 'VERSION') queryMatch = matchesVer;
        else queryMatch = matchesDocNum || matchesVer;
      }

      return catMatch || queryMatch;
    },
    [searchQuery, searchBy, categoryFilter]
  );

  // All documents on the active page filtered by in-folder search/category, sorted with exact search matches first
  const productDocs: ProductDocument[] = React.useMemo(() => {
    const raw = paginatedDocsRes?.data || product?.documents || [];
    const q = folderSearch.trim().toLowerCase();
    const selectedCatObj =
      folderCategory !== 'ALL'
        ? DOCUMENT_CATEGORIES.find((c) => c.key === folderCategory)
        : undefined;

    const filtered = raw.filter((doc) => {
      const docCat = (doc.category || '').trim().toLowerCase();
      const matchesCat =
        folderCategory === 'ALL' ||
        docCat === folderCategory.trim().toLowerCase() ||
        (selectedCatObj
          ? docCat === selectedCatObj.name.toLowerCase() ||
            docCat === selectedCatObj.shortLabel.toLowerCase()
          : false);
      if (!matchesCat) return false;
      if (!q) return true;

      const normVer = (val: string) => val.trim().toLowerCase().replace(/^v/i, '');
      const docVer = normVer(doc.versionNumber || `v${doc.version || 1}.0`);
      const matchesVersionValue = (queryStr: string) => {
        const qVer = normVer(queryStr);
        if (!qVer) return false;
        return (
          docVer === qVer ||
          (!qVer.includes('.') && docVer === `${qVer}.0`) ||
          (!docVer.includes('.') && `${docVer}.0` === qVer)
        );
      };

      // 1. If query starts with 'v' + digits (e.g. v1, v2, v1.0), match ONLY against versionNumber
      if (/^v\d+(?:\.\d+)*$/i.test(q)) {
        return matchesVersionValue(q);
      }

      // 2. Bold File Name (fileName / originalName)
      const fname = (doc.fileName || (doc as any).originalName || '').trim().toLowerCase();
      const matchesFileName = fname.includes(q);

      // 3. Document Number (ignore empty/null unless user explicitly types 'n/a')
      const docNum = (doc.documentNumber || '').trim().toLowerCase();
      const matchesDocNum = docNum !== '' ? docNum.includes(q) : q === 'n/a';

      // 4. Version Number (when user types numeric version like '1', '2', '1.0')
      const matchesVer = /^\d+(?:\.\d+)*$/.test(q) ? matchesVersionValue(q) : false;

      return matchesFileName || matchesDocNum || matchesVer;
    });
    return [...filtered].sort((a, b) => {
      const matchDiff = Number(isDocSearchMatch(b)) - Number(isDocSearchMatch(a));
      if (matchDiff !== 0) return matchDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [paginatedDocsRes, product, isDocSearchMatch, folderSearch, folderCategory]);
  const totalDocs = paginatedDocsRes?.total ?? product?.totalDocuments ?? productDocs.length;
  const totalDocPages = paginatedDocsRes?.totalPages ?? 1;

  if (!isOpen || !product) return null;

  const effectiveProduct = product;

  const resetUploadForm = () => {
    setIsUploadingInModal(false);
    setUploadFile(null);
    setUploadCategory('');
    setUploadCustomCategory('');
    setUploadDocumentNumber('');
    setUploadVersionNumber('');
    setUploadTitle('');
    setUploadNotes('');
    setUploadError(null);
    setUploadSuccess(null);
    setUploadFormErrors({});
    if (modalFileInputRef.current) {
      modalFileInputRef.current.value = '';
    }
  };

  const getNextVersionString = (doc: ProductDocument): string => {
    const raw = (doc.versionNumber || '').trim();
    const match = raw.match(/v?(\d+)/i);
    if (match) {
      return `v${parseInt(match[1], 10) + 1}.0`;
    }
    return `v${(doc.version || 1) + 1}.0`;
  };

  const handleModalClose = () => {
    setActiveViewingDoc(null);
    setOpenActionMenuId(null);
    setFolderSearch('');
    setFolderCategory('ALL');
    setDocPage(1);
    resetUploadForm();
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 100 * 1024 * 1024) {
      setUploadError('File size exceeds the 100MB limit.');
      return;
    }

    setUploadFile(file);
    setUploadError(null);
    setUploadFormErrors((prev) => ({ ...prev, uploadFile: '' }));
  };

  const handleModalUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nextErrors: Record<string, string> = {};
    let firstInvalidEl: HTMLElement | null = null;

    if (!uploadCategory.trim()) {
      nextErrors.uploadCategory = 'Please select a document category';
      if (!firstInvalidEl) firstInvalidEl = uploadCategoryRef.current;
    }
    if (uploadCategory === 'OTHER_CUSTOM' && !uploadCustomCategory.trim()) {
      nextErrors.uploadCustomCategory = 'Please fill out this field';
      if (!firstInvalidEl) firstInvalidEl = uploadCustomCategoryRef.current;
    }
    if (!uploadDocumentNumber.trim()) {
      nextErrors.uploadDocumentNumber = 'Please fill out this field';
      if (!firstInvalidEl) firstInvalidEl = uploadDocNumRef.current;
    }
    if (!uploadVersionNumber.trim()) {
      nextErrors.uploadVersionNumber = 'Please fill out this field';
      if (!firstInvalidEl) firstInvalidEl = uploadVerNumRef.current;
    }
    if (!uploadTitle.trim()) {
      nextErrors.uploadTitle = 'Please fill out this field';
      if (!firstInvalidEl) firstInvalidEl = uploadTitleRef.current;
    }
    if (!uploadFile) {
      nextErrors.uploadFile = 'Please fill out this field';
      if (!firstInvalidEl) firstInvalidEl = uploadDropzoneRef.current;
    }

    setUploadFormErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (firstInvalidEl) {
        firstInvalidEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        firstInvalidEl.focus();
      }
      return;
    }

    const effectiveCategory =
      uploadCategory === 'OTHER_CUSTOM' ? uploadCustomCategory.trim() : uploadCategory;
    if (!uploadVersionNumber.trim()) {
      setUploadError('Please enter a Version Number (e.g., v1.0).');
      return;
    }
    if (!uploadFile) {
      setUploadError('Please choose a document file to upload.');
      return;
    }

    setIsSubmittingUpload(true);
    setUploadError(null);
    setUploadSuccess(null);

    try {
      const formData = new FormData();
      formData.append('file', uploadFile);
      formData.append('productId', product.id);
      formData.append('title', uploadTitle.trim() || uploadFile.name);
      formData.append('laboratory', product.laboratory || 'GENERAL');
      formData.append(
        'labName',
        product.laboratory === 'GENERAL'
          ? 'General Lab'
          : product.laboratory === 'PENICILLIN'
          ? 'Penicillin Lab'
          : 'Cephalosporin Lab'
      );
      formData.append('category', effectiveCategory);
      formData.append('docType', effectiveCategory);
      formData.append('documentNumber', uploadDocumentNumber.trim());
      formData.append('versionNumber', uploadVersionNumber.trim());
      if (uploadNotes.trim()) {
        formData.append('versionNotes', uploadNotes.trim());
      }

      await productService.uploadDocument(product.id, formData);

      setUploadSuccess(`File "${uploadFile.name}" added to folder successfully!`);
      if (onDocumentUploaded) {
        onDocumentUploaded();
      }

      // Close upload drawer after brief moment
      setTimeout(() => {
        resetUploadForm();
      }, 1200);
    } catch (err: any) {
      setUploadError(err?.message || 'Failed to upload document. Please try again.');
    } finally {
      setIsSubmittingUpload(false);
    }
  };

  const handleDeleteDocClick = (doc: ProductDocument) => {
    if (doc.deleteStatus === 'PENDING' || (doc.deleteRequested && doc.deleteStatus !== 'APPROVED' && doc.deleteStatus !== 'REJECTED')) {
      setActionNotice({
        type: 'info',
        message: `A deletion request for "${doc.fileName}" has already been submitted to the Administrator and is currently pending review. The file remains active until an Admin approves or rejects the request.`,
      });
      return;
    }

    if (doc.deleteStatus === 'APPROVED') {
      handleExecuteApprovedDelete(doc);
      return;
    }

    if (isHOD) {
      setActionNotice({
        type: 'info',
        message: 'HOD has surveillance and document deletion approval access only. Direct deletion or data modification is not permitted.',
      });
      return;
    }

    if (!isAdmin) {
      // Documentation Manager: Prompt with reason to request deletion from Admin / HOD
      setRequestDeleteDoc(doc);
      setDeleteReasonInput('');
      return;
    }

    // Direct Administrator deletion
    handleAdminDirectDelete(doc.id, doc.fileName);
  };

  const handleExecuteApprovedDelete = async (doc: ProductDocument) => {
    if (
      !window.confirm(
        `EXECUTE APPROVED DELETION:\n\nAdministrator has approved the deletion of:\n"${doc.fileName}" (v${doc.version}.0)\n\nAre you sure you want to permanently delete this document now? This action cannot be undone.`
      )
    ) {
      return;
    }
    try {
      setDeletingId(doc.id);
      await productService.deleteDocument(doc.id);
      setActionNotice({
        type: 'success',
        message: `Approved document "${doc.fileName}" permanently deleted successfully.`,
      });
      if (activeViewingDoc?.id === doc.id) {
        setActiveViewingDoc(null);
      }
      refetch();
      if (onDocumentDeleted) {
        onDocumentDeleted();
      }
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        message: err?.message || 'Failed to delete document.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleAdminDirectDelete = async (docId: string, fileName: string) => {
    if (!window.confirm(`Are you sure you want to permanently delete "${fileName}"? This cannot be undone.`)) {
      return;
    }
    try {
      setDeletingId(docId);
      await productService.deleteDocument(docId);
      setActionNotice({
        type: 'success',
        message: `Document "${fileName}" permanently deleted.`,
      });
      if (activeViewingDoc?.id === docId) {
        setActiveViewingDoc(null);
      }
      refetch();
      if (onDocumentDeleted) {
        onDocumentDeleted();
      }
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        message: err?.message || 'Failed to delete document.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSubmitDeleteRequest = async () => {
    if (!requestDeleteDoc) return;
    setIsSubmittingDeleteRequest(true);
    setActionNotice(null);
    try {
      const res = await productService.deleteDocument(
        requestDeleteDoc.id,
        deleteReasonInput.trim() || undefined
      );
      setActionNotice({
        type: 'info',
        message:
          res.message ||
          `Deletion request for "${requestDeleteDoc.fileName}" submitted to Administrator. The file remains active until reviewed.`,
      });
      setRequestDeleteDoc(null);
      setDeleteReasonInput('');
      refetch();
      if (onDocumentDeleted) {
        onDocumentDeleted();
      }
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        message: err?.message || 'Failed to submit deletion request.',
      });
    } finally {
      setIsSubmittingDeleteRequest(false);
    }
  };

  const handleAdminApproveInModal = async (doc: ProductDocument) => {
    if (
      !window.confirm(
        `APPROVAL CONFIRMATION:\n\nApprove deletion of "${doc.fileName}" (v${doc.version}.0)?\nThis will notify the Documentation Manager and authorize them to permanently delete ONLY this approved document.`
      )
    ) {
      return;
    }
    try {
      setDeletingId(doc.id);
      await productService.approveDeletion(doc.id);
      setActionNotice({
        type: 'success',
        message: `Deletion of "${doc.fileName}" approved! Documentation user has been authorized to delete this document.`,
      });
      refetch();
      if (onDocumentDeleted) onDocumentDeleted();
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        message: err?.message || 'Failed to approve deletion.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleAdminRejectInModal = async (doc: ProductDocument) => {
    const reason = window.prompt(
      `Rejection reason for keeping "${doc.fileName}":`,
      'Document retained by Administrator.'
    );
    if (reason === null) return;
    try {
      setDeletingId(doc.id);
      await productService.rejectDeletion(doc.id, reason);
      setActionNotice({
        type: 'info',
        message: `Deletion request rejected. Document "${doc.fileName}" remains active.`,
      });
      refetch();
      if (onDocumentDeleted) onDocumentDeleted();
    } catch (err: any) {
      setActionNotice({
        type: 'error',
        message: err?.message || 'Failed to reject deletion.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div
        className={cn(
          'bg-white rounded-2xl shadow-2xl border border-slate-200 w-full flex flex-col transition-all duration-200 overflow-hidden mx-4',
          isFullscreen ? 'h-[96vh] max-w-[96vw]' : 'max-h-[90vh] max-w-4xl'
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-teal-50 border border-teal-200 text-teal-700 shrink-0">
              <Folder className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-slate-900">{product.brandName}</h3>
                <span
                  className={cn(
                    'text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                    product.laboratory === 'GENERAL'
                      ? 'bg-blue-50 text-blue-700 border-blue-200'
                      : product.laboratory === 'PENICILLIN'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-purple-50 text-purple-700 border-purple-200'
                  )}
                >
                  {product.laboratory} LAB
                </span>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200">
                  {totalDocs} {totalDocs === 1 ? 'File' : 'Files'} in Folder
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Direct In-Modal Upload Button */}
            {!isEffectiveReadOnly && (
              <button
                onClick={() => {
                  if (onOpenMainUploadForProduct) {
                    onOpenMainUploadForProduct(product);
                    return;
                  }
                  setActiveViewingDoc(null);
                  setIsUploadingInModal((prev) => !prev);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-colors cursor-pointer',
                  isUploadingInModal
                    ? 'bg-slate-200 hover:bg-slate-300 text-slate-700'
                    : 'bg-teal-600 hover:bg-teal-700 text-white'
                )}
              >
                {isUploadingInModal ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Upload</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Upload File</span>
                  </>
                )}
              </button>
            )}

            <button
              onClick={() => setIsFullscreen(!isFullscreen)}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Viewer'}
              className="p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
            <button
              onClick={handleModalClose}
              title="Close Folder"
              className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Action Feedback Notice */}
          {actionNotice && (
            <div
              className={cn(
                'p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2.5',
                actionNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : actionNotice.type === 'info'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-rose-50 border-rose-300 text-rose-800'
              )}
            >
              <div className="flex items-center gap-2">
                {actionNotice.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                ) : actionNotice.type === 'info' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                )}
                <span className="font-semibold">{actionNotice.message}</span>
              </div>
              <button
                onClick={() => setActionNotice(null)}
                className="text-xs underline hover:opacity-80 cursor-pointer font-medium"
              >
                Dismiss
              </button>
            </div>
          )}
          {/* In-Modal Direct File Upload Drawer */}
          {isUploadingInModal && (
            <div className="bg-slate-50/90 border-2 border-teal-500/30 rounded-2xl p-4 sm:p-5 shadow-xs space-y-3.5 animate-in fade-in duration-200">
              <div className="flex items-center justify-between pb-2.5 border-b border-slate-200">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-teal-600 text-white shrink-0">
                    <UploadCloud className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                      Upload New File to {product.brandName}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      File will be linked directly to this product folder in {product.laboratory} Lab
                    </p>
                  </div>
                </div>
              </div>

              {uploadError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{uploadError}</span>
                </div>
              )}

              {uploadSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                  <span>{uploadSuccess}</span>
                </div>
              )}

              <form noValidate autoComplete="new-password" onSubmit={handleModalUploadSubmit} className="space-y-4">
                {/* 1. Product / Material Name (Locked to active folder) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>
                      1. Product / Material Name <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-600">
                      Locked to this folder
                    </span>
                  </label>
                  <input
                    type="text"
                    value={product.brandName}
                    readOnly
                    disabled
                    className="w-full text-xs rounded-lg border border-slate-300 py-2 px-3 bg-slate-100 text-slate-700 font-semibold cursor-not-allowed"
                  />
                </div>

                {/* 2. Target Laboratory (Pre-selected & locked for active folder) */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                    <span>
                      2. Target Laboratory <span className="text-rose-500">*</span>
                    </span>
                    <span className="text-[10px] font-medium text-teal-700">
                      Pre-selected for active folder
                    </span>
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'GENERAL', label: 'General Lab' },
                      { id: 'PENICILLIN', label: 'Penicillin Lab' },
                      { id: 'CEPHALOSPORIN', label: 'Cephalosporin Lab' },
                    ].map((lab) => {
                      const isActiveLab = (product.laboratory || 'GENERAL').toUpperCase() === lab.id;
                      return (
                        <button
                          key={lab.id}
                          type="button"
                          disabled
                          className={cn(
                            'text-xs font-semibold py-2 px-3 rounded-lg border text-center transition-all cursor-not-allowed',
                            isActiveLab
                              ? 'bg-teal-50 border-teal-500 text-teal-800 shadow-xs'
                              : 'bg-slate-100/70 border-slate-200 text-slate-400 opacity-60'
                          )}
                        >
                          {lab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Document Category / Type */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    3. Document Category / Type <span className="text-rose-500">*</span>
                  </label>
                  <select
                    ref={uploadCategoryRef}
                    value={uploadCategory}
                    onChange={(e) => {
                      setUploadCategory(e.target.value);
                      setUploadFormErrors((prev) => ({ ...prev, uploadCategory: '' }));
                      if (e.target.value !== 'OTHER_CUSTOM') {
                        setUploadCustomCategory('');
                        setUploadFormErrors((prev) => ({ ...prev, uploadCustomCategory: '' }));
                      }
                    }}
                    className={cn(
                      'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white font-medium cursor-pointer',
                      uploadCategory ? 'text-slate-900' : 'text-slate-400',
                      uploadFormErrors.uploadCategory
                        ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                        : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                    )}
                  >
                    <option value="" disabled>
                      Select document category...
                    </option>
                    {DOCUMENT_CATEGORIES.map((cat) => (
                      <option key={cat.key} value={cat.key} className="text-slate-900">
                        {cat.name}
                      </option>
                    ))}
                    <option value="OTHER_CUSTOM" className="text-slate-900">
                      Other / Custom (Type Manually)
                    </option>
                  </select>
                  {uploadFormErrors.uploadCategory && (
                    <p className="text-[11px] text-red-600 font-medium mt-1">
                      {uploadFormErrors.uploadCategory}
                    </p>
                  )}
                  {uploadCategory === 'OTHER_CUSTOM' && (
                    <div>
                      <input
                        ref={uploadCustomCategoryRef}
                        type="text"
                        name="lims_folder_custom_cat"
                        autoComplete="new-password"
                        readOnly
                        onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                        required
                        value={uploadCustomCategory}
                        onChange={(e) => {
                          setUploadCustomCategory(e.target.value);
                          if (e.target.value.trim()) {
                            setUploadFormErrors((prev) => ({ ...prev, uploadCustomCategory: '' }));
                          }
                        }}
                        placeholder="Enter custom document category..."
                        className={cn(
                          'mt-2 w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900 font-medium',
                          uploadFormErrors.uploadCustomCategory
                            ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                            : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                        )}
                      />
                      {uploadFormErrors.uploadCustomCategory && (
                        <p className="text-[11px] text-red-600 font-medium mt-1">
                          {uploadFormErrors.uploadCustomCategory}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Document Number & Version Number */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Document Number <span className="text-rose-500">*</span>
                    </label>
                    <input
                      ref={uploadDocNumRef}
                      type="text"
                      name="lims_folder_doc_num"
                      autoComplete="new-password"
                      readOnly
                      onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                      required
                      value={uploadDocumentNumber}
                      onChange={(e) => {
                        setUploadDocumentNumber(e.target.value);
                        if (e.target.value.trim()) {
                          setUploadFormErrors((prev) => ({ ...prev, uploadDocumentNumber: '' }));
                        }
                      }}
                      placeholder="e.g., QC-STP-0042"
                      className={cn(
                        'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                        uploadFormErrors.uploadDocumentNumber
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {uploadFormErrors.uploadDocumentNumber && (
                      <p className="text-[11px] text-red-600 font-medium mt-1">
                        {uploadFormErrors.uploadDocumentNumber}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Version Number <span className="text-rose-500">*</span>
                    </label>
                    <input
                      ref={uploadVerNumRef}
                      type="text"
                      name="lims_folder_ver_num"
                      autoComplete="new-password"
                      readOnly
                      onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                      required
                      value={uploadVersionNumber}
                      onChange={(e) => {
                        setUploadVersionNumber(e.target.value);
                        if (e.target.value.trim()) {
                          setUploadFormErrors((prev) => ({ ...prev, uploadVersionNumber: '' }));
                        }
                      }}
                      placeholder="e.g., v1.0"
                      className={cn(
                        'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                        uploadFormErrors.uploadVersionNumber
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {uploadFormErrors.uploadVersionNumber && (
                      <p className="text-[11px] text-red-600 font-medium mt-1">
                        {uploadFormErrors.uploadVersionNumber}
                      </p>
                    )}
                  </div>
                </div>

                {/* 4. Document Title / Description */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    4. Document Title / Description <span className="text-rose-500">*</span>
                  </label>
                  <input
                    ref={uploadTitleRef}
                    type="text"
                    name="lims_folder_doc_title"
                    autoComplete="new-password"
                    readOnly
                    onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                    required
                    value={uploadTitle}
                    onChange={(e) => {
                      setUploadTitle(e.target.value);
                      if (e.target.value.trim()) {
                        setUploadFormErrors((prev) => ({ ...prev, uploadTitle: '' }));
                      }
                    }}
                    placeholder="e.g., Assay & Dissolution Testing by HPLC"
                    className={cn(
                      'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                      uploadFormErrors.uploadTitle
                        ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                        : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                    )}
                  />
                  {uploadFormErrors.uploadTitle && (
                    <p className="text-[11px] text-red-600 font-medium mt-1">
                      {uploadFormErrors.uploadTitle}
                    </p>
                  )}
                </div>

                {/* 5. Select Document File */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    5. Select Document File <span className="text-rose-500">*</span>
                  </label>
                  <input
                    ref={modalFileInputRef}
                    type="file"
                    accept="*/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*"
                    onChange={handleFileChange}
                    className="hidden"
                  />

                  <div
                    ref={uploadDropzoneRef}
                    tabIndex={-1}
                    onClick={() => modalFileInputRef.current?.click()}
                    className={cn(
                      'border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all focus:outline-none',
                      uploadFormErrors.uploadFile
                        ? 'border-red-500 bg-red-50/30 hover:border-red-600'
                        : uploadFile
                        ? 'border-teal-500 bg-teal-50/50 hover:bg-teal-50/70'
                        : 'border-slate-300 hover:border-teal-400 bg-white hover:bg-teal-50/20'
                    )}
                  >
                    {uploadFile ? (
                      <div className="flex items-center justify-center gap-3">
                        <div className="p-2 rounded-lg bg-teal-600 text-white shrink-0">
                          <CheckCircle2 className="w-5 h-5" />
                        </div>
                        <div className="text-left overflow-hidden">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {uploadFile.name}
                          </p>
                          <p className="text-[10px] text-slate-500">
                            {(uploadFile.size / 1024).toFixed(1)} KB • Click to choose a different file
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center py-2">
                        <UploadCloud className="w-6 h-6 text-teal-600 mb-1" />
                        <p className="text-xs font-semibold text-slate-700">
                          Click to browse or drop any document file here
                        </p>
                        <p className="text-[10px] text-teal-600 font-medium mt-0.5">
                          All formats supported (Word, PDF, Excel, Text, Images) • Up to 100MB
                        </p>
                      </div>
                    )}
                  </div>
                  {uploadFormErrors.uploadFile && (
                    <p className="text-[11px] text-red-600 font-medium mt-1">
                      {uploadFormErrors.uploadFile}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={resetUploadForm}
                    disabled={isSubmittingUpload}
                    className="px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmittingUpload}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {isSubmittingUpload ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Uploading...</span>
                      </>
                    ) : (
                      <>
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>Upload Document</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Active Document Reader/Viewer (if viewing) */}
          {activeViewingDoc ? (
            (() => {
              const currentDocIndex = productDocs.findIndex((d) => d.id === activeViewingDoc.id);
              const hasPrevDoc = currentDocIndex > 0;
              const hasNextDoc = currentDocIndex >= 0 && currentDocIndex < productDocs.length - 1;
              return (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between bg-teal-50/70 p-3 rounded-xl border border-teal-200 gap-3">
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="p-2 rounded-lg bg-teal-600 text-white shrink-0">
                    <FileText className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        className="text-xs font-bold text-slate-900 truncate max-w-full"
                        title={activeViewingDoc.fileName}
                      >
                        {activeViewingDoc.fileName}
                      </span>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold shrink-0">
                        Doc #: {activeViewingDoc.documentNumber || 'N/A'}
                      </span>
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-100/80 text-teal-800 border border-teal-200 text-[10px] font-semibold shrink-0">
                        {activeViewingDoc.versionNumber || `v${activeViewingDoc.version || 1}.0`}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={activeViewingDoc.title}>
                      {activeViewingDoc.title} • {(activeViewingDoc.fileSize / 1024).toFixed(1)} KB
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const win = window.open(
                        productService.getDocumentViewUrl(activeViewingDoc.id),
                        '_blank',
                        'noopener,noreferrer'
                      );
                      if (win) {
                        win.addEventListener('load', () => {
                          try {
                            win.print();
                          } catch {}
                        });
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs transition-colors cursor-pointer"
                    title="Print Document"
                  >
                    <Printer className="w-3.5 h-3.5 text-slate-600" />
                    <span>Print</span>
                  </button>

                  {productDocs.length > 1 && (
                    <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white shadow-2xs overflow-hidden">
                      <button
                        type="button"
                        disabled={!hasPrevDoc}
                        onClick={() => hasPrevDoc && setActiveViewingDoc(productDocs[currentDocIndex - 1])}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer border-r border-slate-200"
                        title="Previous File"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Prev</span>
                      </button>
                      <button
                        type="button"
                        disabled={!hasNextDoc}
                        onClick={() => hasNextDoc && setActiveViewingDoc(productDocs[currentDocIndex + 1])}
                        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        title="Next File"
                      >
                        <span className="hidden sm:inline">Next</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <a
                    href={productService.getDocumentViewUrl(activeViewingDoc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 shadow-2xs transition-colors"
                    title="Open in Full Window / New Tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-teal-600" />
                    <span>New Tab</span>
                  </a>
                  {isActiveDocAtm && atmEditStatus && (
                    atmEditStatus.canDirectEdit || (atmEditStatus.canRequestEdit && atmEditStatus.activeRequest?.status === 'APPROVED') ? (
                      <button
                        type="button"
                        onClick={() => {
                          setReplaceAtmFile(null);
                          setReplaceAtmVersion('');
                          setReplaceAtmNotes('');
                          setReplaceAtmOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit / Replace ATM</span>
                      </button>
                    ) : atmEditStatus.canRequestEdit && atmEditStatus.activeRequest?.status === 'PENDING' ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-800 cursor-not-allowed">
                        <Clock className="w-3.5 h-3.5" />
                        <span>Edit Request Pending (Waiting for Super Admin)</span>
                      </span>
                    ) : atmEditStatus.canRequestEdit ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAtmEditReason('');
                          setRequestAtmEditOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-2xs transition-colors cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Request Edit Access</span>
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 border border-slate-200 text-slate-600">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Read-Only ATM</span>
                      </span>
                    )
                  )}
                  <a
                    href={productService.getDocumentDownloadUrl(activeViewingDoc.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-teal-600 hover:bg-teal-700 text-white shadow-2xs transition-colors"
                    title="Open or download the exact original uploaded file"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Open / Download Original File</span>
                  </a>
                  <button
                    onClick={() => setActiveViewingDoc(null)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close Reader</span>
                  </button>
                </div>
              </div>

              {/* In-App Document Viewer Iframe */}
              <div
                className={cn(
                  'w-full rounded-xl border border-slate-200 overflow-hidden bg-slate-100 shadow-inner transition-all',
                  isFullscreen ? 'h-[78vh]' : 'h-[68vh]'
                )}
              >
                <iframe
                  src={productService.getDocumentViewUrl(activeViewingDoc.id)}
                  className="w-full h-full border-0 bg-white"
                  title={activeViewingDoc.title}
                />
              </div>
            </div>
              );
            })()
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Uploaded Product Documents ({totalDocs})
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      All document files for this product available for laboratory analysts
                    </p>
                  </div>
                  {!readOnly && !isHOD && (
                    <div className="flex items-center gap-2">
                      <input
                        ref={bulkCalcInputRef}
                        type="file"
                        multiple
                        accept=".xlsx,.xlsm,.xls,.docx,.doc"
                        className="hidden"
                        onChange={async (e) => {
                          const files = Array.from(e.target.files || []);
                          e.target.value = '';
                          if (!files.length || !product) return;
                          setIsBulkUploadingCalc(true);
                          setUploadError(null);
                          setUploadSuccess(null);
                          try {
                            const fd = new FormData();
                            for (const f of files) fd.append('files', f);
                            const res = await productService.bulkUploadCalcSheets(product.id, fd);
                            setActionNotice({
                              type: 'success',
                              message: res.message || `Uploaded ${files.length} calculation sheet(s) (Excel / Word) successfully.`,
                            });
                            refetch();
                            if (onDocumentUploaded) onDocumentUploaded();
                          } catch (err: any) {
                            setActionNotice({
                              type: 'error',
                              message: err?.message || 'Failed to upload calculation sheets.',
                            });
                          } finally {
                            setIsBulkUploadingCalc(false);
                          }
                        }}
                      />
                      <button
                        type="button"
                        disabled={isBulkUploadingCalc}
                        onClick={() => bulkCalcInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                        title="Upload multiple Excel (.xlsx, .xlsm, .xls) or Word (.docx, .doc) Calculation Sheets for this product"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>{isBulkUploadingCalc ? 'Uploading Sheets...' : 'Bulk Upload Calc Sheets (Excel / Word)'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* In-Folder Search & Category Filter */}
                {totalDocs > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={folderSearch}
                        onChange={(e) => setFolderSearch(e.target.value)}
                        placeholder="Search files by name, Doc #, or version..."
                        className="w-full text-xs rounded-lg border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>
                    <select
                      value={folderCategory}
                      onChange={(e) => setFolderCategory(e.target.value)}
                      aria-label="Filter folder documents by category"
                      className="text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer sm:w-64"
                    >
                      <option value="ALL">All Categories</option>
                      {DOCUMENT_CATEGORIES.map((cat) => (
                        <option key={cat.key} value={cat.key}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Unlimited Documents List */}
              {productDocs.length === 0 ? (
                totalDocs > 0 && (folderSearch.trim() || folderCategory !== 'ALL') ? (
                  <div className="py-10 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/50 p-5">
                    <p className="text-xs font-semibold text-slate-700">No files match your filter</p>
                    <button
                      type="button"
                      onClick={() => {
                        setFolderSearch('');
                        setFolderCategory('ALL');
                      }}
                      className="mt-2 px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 cursor-pointer"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                <div className="py-16 text-center border-2 border-dashed border-slate-200 rounded-2xl bg-slate-50/50 p-6">
                  <div className="w-12 h-12 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center mx-auto mb-3">
                    <Folder className="w-6 h-6" />
                  </div>
                  <h5 className="text-sm font-semibold text-slate-800">
                    This Product Folder is Currently Empty
                  </h5>
                  <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                    {isEffectiveReadOnly
                      ? 'No documents have been uploaded for this product yet. Only Documentation Manager (Asim) or Super Admin can upload documents.'
                      : 'You can upload as many files as needed (STP methods, specs, calculations, validation reports, etc.). There is no limit.'}
                  </p>
                  {!isEffectiveReadOnly && (
                    <button
                      onClick={() => {
                        if (onOpenMainUploadForProduct) {
                          onOpenMainUploadForProduct(product);
                          return;
                        }
                        setActiveViewingDoc(null);
                        setIsUploadingInModal(true);
                      }}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4" />
                      <span>Upload First Document</span>
                    </button>
                  )}
                </div>
                )
              ) : (
                <div className="space-y-1.5">
                  {productDocs.map((doc, idx) => {
                    const matchedCat = DOCUMENT_CATEGORIES.find(
                      (c) =>
                        c.key.toLowerCase() === (doc.category || '').toLowerCase() ||
                        c.name.toLowerCase() === (doc.category || '').toLowerCase()
                    );
                    const isWord =
                      doc.fileName.toLowerCase().endsWith('.docx') ||
                      doc.fileName.toLowerCase().endsWith('.doc');
                    const isExcel =
                      doc.fileName.toLowerCase().endsWith('.xlsx') ||
                      doc.fileName.toLowerCase().endsWith('.xls') ||
                      doc.fileName.toLowerCase().endsWith('.csv');
                    const isPdf = doc.fileName.toLowerCase().endsWith('.pdf');
                    const fileIcon = isWord ? '📝' : isExcel ? '📊' : isPdf ? '📕' : '📄';
                    const fileTypeLabel = isWord ? 'Word' : isExcel ? 'Excel' : isPdf ? 'PDF' : 'File';
                    const isDeletionPending =
                      doc.deleteStatus === 'PENDING' ||
                      (doc.deleteRequested && doc.deleteStatus !== 'APPROVED' && doc.deleteStatus !== 'REJECTED');
                    const isMenuOpen = openActionMenuId === doc.id;

                    const isMatchedDoc = isDocSearchMatch(doc);
                    return (
                      <React.Fragment key={doc.id || idx}>
                      <div
                        className={cn(
                          'py-3 px-4 rounded-xl border shadow-2xs transition-all flex items-center justify-between gap-3',
                          isMatchedDoc
                            ? 'bg-teal-50/60 border-teal-400 ring-2 ring-teal-500/30'
                            : 'border-slate-200 bg-white hover:border-teal-300'
                        )}
                      >
                        {/* Compact File Details */}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-[11px] font-bold text-slate-400 w-6 shrink-0">
                              #{idx + 1}
                            </span>
                            <span
                              className={cn(
                                'text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider shrink-0',
                                isWord
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : isExcel
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : isPdf
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              )}
                            >
                              {fileIcon} {fileTypeLabel}
                            </span>
                            {matchedCat ? (
                              <span
                                className={cn(
                                  'text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider shrink-0',
                                  matchedCat.badgeBg,
                                  matchedCat.badgeColor,
                                  matchedCat.badgeBorder
                                )}
                              >
                                {matchedCat.shortLabel}
                              </span>
                            ) : doc.category ? (
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded border uppercase tracking-wider bg-slate-100 text-slate-700 border-slate-200 shrink-0">
                                {doc.category}
                              </span>
                            ) : null}
                            <h5 className="text-xs font-bold text-slate-900 truncate flex-1 min-w-0" title={doc.fileName}>
                              {doc.fileName}
                            </h5>
                          </div>

                          {(() => {
                            const cleanTitle = (doc.title || '').trim();
                            if (!cleanTitle || cleanTitle === doc.fileName) return null;
                            const tl = cleanTitle.toLowerCase();
                            const brandLower = (product.brandName || '').trim().toLowerCase();
                            const isRedundantFallback =
                              tl === brandLower ||
                              tl === `${brandLower} document` ||
                              (brandLower && tl.startsWith(`${brandLower} — `)) ||
                              (brandLower && tl.startsWith(`${brandLower} (`) && tl.includes(' — ')) ||
                              (matchedCat &&
                                (tl === matchedCat.name.toLowerCase() ||
                                  tl === matchedCat.shortLabel.toLowerCase())) ||
                              (doc.category && tl === doc.category.trim().toLowerCase());
                            if (isRedundantFallback) return null;
                            return (
                              <p className="text-[11px] text-slate-600 truncate pl-8" title={cleanTitle}>
                                {cleanTitle}
                              </p>
                            );
                          })()}

                          <div className="text-[10px] text-slate-400 flex items-center gap-2 flex-wrap pl-8">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                              Doc #: {doc.documentNumber || 'N/A'}
                            </span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 font-semibold">
                              {doc.versionNumber || `v${doc.version || 1}`}
                            </span>
                            {doc.deleteStatus === 'APPROVED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                <span>Deletion Approved</span>
                              </span>
                            ) : doc.deleteStatus === 'REJECTED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-[10px] font-bold">
                                <XCircle className="w-3 h-3 text-rose-600" />
                                <span>Deletion Rejected</span>
                              </span>
                            ) : isDeletionPending ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-300 text-amber-800 text-[10px] font-bold">
                                <Clock className="w-3 h-3 text-amber-600" />
                                <span>
                                  Deletion Pending{doc.deleteRequestedByName ? ` • ${doc.deleteRequestedByName.split(' ')[0]}` : ''}
                                </span>
                              </span>
                            ) : null}
                            <span>•</span>
                            <span>{(doc.fileSize / 1024).toFixed(1)} KB</span>
                            <span>•</span>
                            <span>{doc.uploadedByName}</span>
                            <span>•</span>
                            <span>
                              {new Date(doc.createdAt).toLocaleDateString('en-GB', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                              })}
                            </span>
                          </div>
                        </div>

                        {/* Compact Actions: Preview + Three-Dots Menu */}
                        <div className="flex items-center gap-1.5 shrink-0 relative">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenActionMenuId(null);
                              setActiveViewingDoc(doc);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-teal-600 hover:bg-teal-700 text-white shadow-2xs transition-colors cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Preview</span>
                          </button>

                          {!isEffectiveReadOnly && (
                            <div className="relative">
                              <button
                                type="button"
                                onClick={() => setOpenActionMenuId(isMenuOpen ? null : doc.id)}
                                className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
                                title="More Actions"
                                aria-label="More Actions"
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>

                              {isMenuOpen && (
                                <div className="absolute right-0 mt-1.5 w-52 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 text-xs">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenActionMenuId(null);
                                      const isBuiltInCat = DOCUMENT_CATEGORIES.some((c) => c.key === doc.category);
                                      if (isBuiltInCat) {
                                        setUploadCategory(doc.category);
                                        setUploadCustomCategory('');
                                      } else if (doc.category) {
                                        setUploadCategory('OTHER_CUSTOM');
                                        setUploadCustomCategory(doc.category);
                                      } else {
                                        setUploadCategory('');
                                        setUploadCustomCategory('');
                                      }
                                      setUploadDocumentNumber(doc.documentNumber || '');
                                      setUploadVersionNumber('');
                                      setUploadTitle('');
                                      setUploadNotes(`Revision update for ${doc.fileName}`);
                                      setUploadError(null);
                                      setUploadSuccess(null);
                                      setIsUploadingInModal(true);
                                    }}
                                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer"
                                  >
                                    <UploadCloud className="w-3.5 h-3.5 text-blue-600" />
                                    <span>Upload New Version</span>
                                  </button>

                                  <a
                                    href={productService.getDocumentDownloadUrl(doc.id)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    onClick={() => setOpenActionMenuId(null)}
                                    className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium"
                                  >
                                    <Download className="w-3.5 h-3.5 text-teal-600" />
                                    <span>Download File</span>
                                  </a>

                                  <div className="my-1 border-t border-slate-100" />

                                  {doc.deleteStatus === 'APPROVED' ? (
                                    <button
                                      type="button"
                                      disabled={deletingId === doc.id}
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleExecuteApprovedDelete(doc);
                                      }}
                                      className="w-full px-3 py-2 text-left flex items-center gap-2 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>Delete (Approved)</span>
                                    </button>
                                  ) : isDeletionPending && canApproveDeletion ? (
                                    <>
                                      <button
                                        type="button"
                                        disabled={deletingId === doc.id}
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          handleAdminApproveInModal(doc);
                                        }}
                                        className="w-full px-3 py-2 text-left flex items-center gap-2 text-emerald-700 hover:bg-emerald-50 font-semibold cursor-pointer disabled:opacity-50"
                                      >
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Approve Deletion</span>
                                      </button>
                                      <button
                                        type="button"
                                        disabled={deletingId === doc.id}
                                        onClick={() => {
                                          setOpenActionMenuId(null);
                                          handleAdminRejectInModal(doc);
                                        }}
                                        className="w-full px-3 py-2 text-left flex items-center gap-2 text-slate-700 hover:bg-slate-50 font-medium cursor-pointer disabled:opacity-50"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                        <span>Reject Deletion</span>
                                      </button>
                                    </>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={deletingId === doc.id || isDeletionPending}
                                      onClick={() => {
                                        setOpenActionMenuId(null);
                                        handleDeleteDocClick(doc);
                                      }}
                                      className={cn(
                                        'w-full px-3 py-2 text-left flex items-center gap-2 font-medium',
                                        isDeletionPending
                                          ? 'text-slate-400 bg-slate-50/70 cursor-not-allowed'
                                          : 'text-rose-600 hover:bg-rose-50 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed'
                                      )}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>
                                        {isDeletionPending
                                          ? 'Deletion Pending'
                                          : isAdmin
                                          ? 'Delete File'
                                          : 'Request Delete'}
                                      </span>
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      </React.Fragment>
                    );
                  })}

                  {totalDocPages > 1 && (
                    <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100 text-xs">
                      <span className="text-slate-500">
                        Showing {(docPage - 1) * DOCS_PER_PAGE + 1}–{Math.min(docPage * DOCS_PER_PAGE, totalDocs)} of{' '}
                        <strong className="text-slate-800">{totalDocs}</strong> files
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={docPage <= 1}
                          onClick={() => setDocPage((p) => Math.max(1, p - 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Previous
                        </button>
                        <span className="px-2 text-slate-600 font-semibold">
                          Page {docPage} of {totalDocPages}
                        </span>
                        <button
                          type="button"
                          disabled={docPage >= totalDocPages}
                          onClick={() => setDocPage((p) => Math.min(totalDocPages, p + 1))}
                          className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between text-xs text-slate-500">
          <span>
            Product: <strong>{product.brandName}</strong> •{' '}
            {folderSearch.trim() || folderCategory !== 'ALL' ? (
              <>
                Showing <strong>{productDocs.length}</strong> of <strong>{totalDocs}</strong> Documents
              </>
            ) : (
              <>
                Total Documents: <strong>{totalDocs}</strong>
              </>
            )}
          </span>
          <button
            onClick={handleModalClose}
            className="px-4 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-medium hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Close Folder
          </button>
        </div>
      </div>

      {/* Deletion Request Confirmation Dialog Modal for Documentation Manager */}
      {requestDeleteDoc && (
        <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto mx-4 p-5 space-y-4 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800 shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-bold text-slate-900 text-sm">
                  Submit Document Deletion Request
                </h4>
                <p className="text-xs text-slate-500">Administrator Approval Required</p>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5 leading-relaxed">
              <p className="font-semibold text-slate-900">
                File: &ldquo;{requestDeleteDoc.fileName}&rdquo;
              </p>
              <p>
                Documentation Manager cannot delete files directly. Once you submit this request, a notification will be dispatched to the <strong>Administrator</strong>.
              </p>
              <p className="text-[11px] text-amber-800 font-medium">
                The file will <strong>remain completely active and accessible</strong> until an Administrator formally reviews and approves the deletion.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for deletion request:
              </label>
              <textarea
                rows={3}
                value={deleteReasonInput}
                onChange={(e) => setDeleteReasonInput(e.target.value)}
                placeholder="e.g. Obsolete STP method version, replaced with approved revision, incorrect monograph uploaded..."
                className="w-full text-xs p-3 rounded-xl border border-slate-200 focus:outline-hidden focus:ring-2 focus:ring-amber-500 text-slate-800"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingDeleteRequest}
                onClick={() => {
                  setRequestDeleteDoc(null);
                  setDeleteReasonInput('');
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingDeleteRequest}
                onClick={handleSubmitDeleteRequest}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSubmittingDeleteRequest ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Submitting to Admin...</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Submit to Admin for Approval</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Request ATM Edit Access Modal (Documentation Manager -> Super Admin) */}
      {requestAtmEditOpen && activeViewingDoc && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-amber-600" />
                <span>Request ATM Edit Access</span>
              </h3>
              <button
                type="button"
                onClick={() => setRequestAtmEditOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 space-y-1">
              <p>
                ATM File: <strong className="text-slate-900">{activeViewingDoc.fileName}</strong>
              </p>
              <p>Super Admin approval is required before replacing this ATM.</p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason for Change <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={atmEditReason}
                onChange={(e) => setAtmEditReason(e.target.value)}
                placeholder="Explain why this ATM file needs to be edited/replaced..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isSubmittingAtmRequest}
                onClick={() => setRequestAtmEditOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingAtmRequest || !atmEditReason.trim()}
                onClick={async () => {
                  setIsSubmittingAtmRequest(true);
                  try {
                    await atmService.requestEdit(activeViewingDoc.id, atmEditReason.trim());
                    setRequestAtmEditOpen(false);
                    setActionNotice({
                      type: 'success',
                      message: 'ATM edit request submitted to Super Admin for approval.',
                    });
                    await refetchAtmEditStatus();
                  } catch (err: any) {
                    setActionNotice({
                      type: 'error',
                      message: err?.message || 'Failed to submit ATM edit request.',
                    });
                  } finally {
                    setIsSubmittingAtmRequest(false);
                  }
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
              >
                {isSubmittingAtmRequest ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Replace ATM Modal (Super Admin or Approved Documentation Manager) */}
      {replaceAtmOpen && activeViewingDoc && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-600" />
                <span>Edit / Replace ATM Document</span>
              </h3>
              <button
                type="button"
                onClick={() => setReplaceAtmOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600">
              Current ATM: <strong className="text-slate-900">{activeViewingDoc.fileName}</strong>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Select Updated ATM File (.pdf / .docx) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="file"
                  accept=".pdf,.docx,.doc"
                  onChange={(e) => setReplaceAtmFile(e.target.files?.[0] || null)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">New Version (Optional)</label>
                <input
                  type="text"
                  value={replaceAtmVersion}
                  onChange={(e) => setReplaceAtmVersion(e.target.value)}
                  placeholder="e.g., v2.0"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Change Summary</label>
                <input
                  type="text"
                  value={replaceAtmNotes}
                  onChange={(e) => setReplaceAtmNotes(e.target.value)}
                  placeholder="Brief note on ATM update"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={isReplacingAtm}
                onClick={() => setReplaceAtmOpen(false)}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isReplacingAtm || !replaceAtmFile}
                onClick={async () => {
                  if (!replaceAtmFile) return;
                  setIsReplacingAtm(true);
                  try {
                    const fd = new FormData();
                    fd.append('file', replaceAtmFile);
                    if (replaceAtmVersion.trim()) fd.append('versionNumber', replaceAtmVersion.trim());
                    if (replaceAtmNotes.trim()) fd.append('versionNotes', replaceAtmNotes.trim());
                    const res = await atmService.replaceAtmDocument(activeViewingDoc.id, fd);
                    setReplaceAtmOpen(false);
                    setActionNotice({
                      type: 'success',
                      message: res.message || 'ATM file replaced successfully.',
                    });
                    if (res.document) {
                      setActiveViewingDoc(res.document);
                    }
                    await refetch();
                    await refetchAtmEditStatus();
                    onDocumentUploaded?.();
                  } catch (err: any) {
                    setActionNotice({
                      type: 'error',
                      message: err?.message || 'Failed to replace ATM document.',
                    });
                  } finally {
                    setIsReplacingAtm(false);
                  }
                }}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer disabled:opacity-50"
              >
                {isReplacingAtm ? 'Uploading...' : 'Upload & Lock ATM'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
