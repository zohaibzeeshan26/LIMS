'use client';

import React, { useState, useMemo, useRef, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { productService } from '@/services/product.service';
import { Product, getUserLabAccess } from '@/types/lims';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { hasPermission } from '@/lib/rbac';
import {
  ProductFolderViewerModal,
  DOCUMENT_SLOTS,
} from '@/components/documentation/ProductFolderViewerModal';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { Modal } from '@/components/ui/Modal';
import { TablePagination } from '@/components/ui/TablePagination';
import {
  FileText,
  UploadCloud,
  FileCheck2,
  Download,
  AlertCircle,
  CheckCircle2,
  Search,
  Filter,
  Sparkles,
  Building2,
  Calendar,
  Clock,
  Layers,
  ShieldCheck,
  RefreshCw,
  ExternalLink,
  ChevronRight,
  FileCode,
  Tag,
  ArrowRight,
  Trash2,
  Folder,
  Eye,
  FileSpreadsheet,
  X,
} from 'lucide-react';

function DocumentationManagerContent() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const rawTab = searchParams?.get('tab');
  const activeTab: 'master-files' | 'approvals' =
    rawTab === 'approvals' ? 'approvals' : 'master-files';

  const canApproveDeletion = hasPermission(user, 'documents.approve_deletion');
  const canUploadDocs =
    hasPermission(user, 'documents.upload') || hasPermission(user, 'documents.create_product');
  const userLabAccess = getUserLabAccess(user);
  const isLabRestricted = userLabAccess !== 'ALL';

  const { data: deletionRequests = [], isLoading: isLoadingDeletions } = useQuery({
    queryKey: ['doc-deletion-requests'],
    queryFn: async () => {
      try {
        const res = await productService.getDeletionUpdates();
        return Array.isArray(res) ? res : [];
      } catch (err: any) {
        console.warn('[Docs] Deletion requests fetch failed:', err?.message || err);
        return [];
      }
    },
    retry: 1,
  });

  // Form states
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productInput, setProductInput] = useState<string>('');
  const [selectedLab, setSelectedLab] = useState<string>('GENERAL');
  const [selectedCategory, setSelectedCategory] = useState<string>('');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [documentNumber, setDocumentNumber] = useState<string>('');
  const [versionNumber, setVersionNumber] = useState<string>('');
  const [docTitle, setDocTitle] = useState<string>('');
  const [versionNotes, setVersionNotes] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [selectedCalcFiles, setSelectedCalcFiles] = useState<File[]>([]);
  const calcFilesInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const productInputRef = useRef<HTMLInputElement>(null);
  const categorySelectRef = useRef<HTMLSelectElement>(null);
  const customCategoryRef = useRef<HTMLInputElement>(null);
  const documentNumberRef = useRef<HTMLInputElement>(null);
  const versionNumberRef = useRef<HTMLInputElement>(null);
  const docTitleRef = useRef<HTMLInputElement>(null);
  const fileDropzoneRef = useRef<HTMLDivElement>(null);

  // Folder & Upload Modal states
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [selectedFolderProduct, setSelectedFolderProduct] = useState<Product | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkFiles, setBulkFiles] = useState<File[]>([]);
  const [bulkLab, setBulkLab] = useState<string>('GENERAL');
  const [bulkDocType, setBulkDocType] = useState<string>('Calculation Sheet');
  const [isBulkUploading, setIsBulkUploading] = useState(false);
  const [bulkResultMsg, setBulkResultMsg] = useState<string | null>(null);
  const [withdrawingDocId, setWithdrawingDocId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const resetUploadForm = () => {
    setProductInput('');
    setSelectedProductId('');
    setSelectedLab(isLabRestricted ? userLabAccess : 'GENERAL');
    setSelectedCategory('');
    setCustomCategory('');
    setDocumentNumber('');
    setVersionNumber('');
    setDocTitle('');
    setVersionNotes('');
    setSelectedFile(null);
    setSelectedCalcFiles([]);
    setFileError(null);
    setFormErrors({});
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (calcFilesInputRef.current) calcFilesInputRef.current.value = '';
  };

  // Filter & Pagination states
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [searchBy, setSearchBy] = useState<'ALL' | 'NAME' | 'DOC_NUMBER' | 'VERSION'>('ALL');
  const [labFilter, setLabFilter] = useState(isLabRestricted ? userLabAccess : 'ALL');
  const [docTypeFilter, setDocTypeFilter] = useState<string>('ALL');
  const [recentlyUpdatedOnly, setRecentlyUpdatedOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 25;

  useEffect(() => {
    if (isLabRestricted) {
      setLabFilter(userLabAccess);
      setSelectedLab(userLabAccess);
    }
  }, [isLabRestricted, userLabAccess]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Format Date & Time helper
  const formatDateTime = (dateStr?: string) => {
    if (!dateStr) return { date: '—', time: '' };
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return { date: '—', time: '' };
      return {
        date: d.toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        }),
        time: d.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
      };
    } catch {
      return { date: '—', time: '' };
    }
  };

  const [catalogLoading, setCatalogLoading] = useState(false);

  // Server-Side Paginated Products Query
  const {
    data: paginatedResponse,
    isLoading,
    isError: isCatalogError,
    error: catalogError,
    refetch: refetchCatalog,
  } = useQuery({
    queryKey: [
      'products-paginated',
      currentPage,
      ITEMS_PER_PAGE,
      debouncedSearch,
      searchBy,
      labFilter,
      docTypeFilter,
      recentlyUpdatedOnly,
    ],
    queryFn: async () => {
      setCatalogLoading(true);
      try {
        const res = await productService.getPaginated({
          page: currentPage,
          limit: ITEMS_PER_PAGE,
          search: debouncedSearch,
          searchBy,
          laboratory: labFilter,
          category: docTypeFilter,
          recentlyUpdated: recentlyUpdatedOnly,
        });
        return {
          ...res,
          data: Array.isArray(res?.data) ? res.data : [],
        };
      } catch (err: any) {
        const msg = err?.message || 'Failed to load commercial products catalog.';
        setStatusMessage({ type: 'error', text: msg });
        throw err instanceof Error ? err : new Error(msg);
      } finally {
        setCatalogLoading(false);
      }
    },
    retry: 1,
    placeholderData: (prev) => prev,
  });

  const products = useMemo(() => paginatedResponse?.data || [], [paginatedResponse]);
  const totalFilteredProducts = paginatedResponse?.total ?? products.length;

  // Selected product object
  const activeProduct = useMemo(() => {
    return (
      products.find(
        (p) =>
          (p.id === selectedProductId ||
            p.brandName.toLowerCase() === productInput.trim().toLowerCase()) &&
          (p.laboratory || 'GENERAL').toUpperCase() === selectedLab.toUpperCase()
      ) || null
    );
  }, [products, selectedProductId, productInput, selectedLab]);

  // When target laboratory is changed
  const handleLabChange = (newLab: string) => {
    setSelectedLab(newLab);
    if (productInput.trim()) {
      const clean = productInput.trim().toLowerCase();
      const matched = products.find(
        (p) =>
          p.brandName.toLowerCase() === clean &&
          (p.laboratory || 'GENERAL').toUpperCase() === newLab.toUpperCase()
      );
      if (matched) {
        setSelectedProductId(matched.id);
      } else {
        setSelectedProductId(productInput.trim());
      }
    }
  };

  // When selected product changes or is manually typed
  const handleProductInputChange = (val: string) => {
    setProductInput(val);
    setStatusMessage(null);
    setFileError(null);
    const clean = val.trim().toLowerCase();
    const matched = products.find(
      (p) =>
        (p.id === val || p.brandName.toLowerCase() === clean) &&
        (p.laboratory || 'GENERAL').toUpperCase() === selectedLab.toUpperCase()
    );
    if (matched) {
      setSelectedProductId(matched.id);
      if (!docTitle) {
        setDocTitle(`${matched.brandName} (${matched.strength}) — Finished Product Specification & Method Description`);
      }
      if (!versionNotes) {
        setVersionNotes(
          matched.currentDocument
            ? `Revision update: replacement document for Version ${matched.currentDocument.version + 1}.0`
            : 'Initial approved document specification upload'
        );
      }
    } else {
      setSelectedProductId(val);
    }
  };

  const handleProductSelect = (prodId: string) => {
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      setSelectedLab(
        prod.laboratory === 'PENICILLIN'
          ? 'PENICILLIN'
          : prod.laboratory === 'CEPHALOSPORIN'
            ? 'CEPHALOSPORIN'
            : 'GENERAL'
      );
      setProductInput(prod.brandName);
      setSelectedProductId(prod.id);
      if (!docTitle) {
        setDocTitle(`${prod.brandName} (${prod.strength}) — Finished Product Specification & Method Description`);
      }
    } else {
      handleProductInputChange(prodId);
    }
  };

  const handleSelectSlotForUpload = (prod: Product, slotKey: string) => {
    handleProductSelect(prod.id);
    setSelectedCategory(slotKey);
    setCustomCategory('');
    const slot = DOCUMENT_SLOTS.find((s) => s.key === slotKey);
    setDocTitle(`${prod.brandName} (${prod.strength}) — ${slot?.name || 'Document'}`);
    setUploadModalOpen(true);
  };

  // File selection handler supporting all document types
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFileError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    // 100MB check
    if (file.size > 100 * 1024 * 1024) {
      setFileError('File size exceeds the 100MB maximum limit.');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setSelectedFile(file);
    setFormErrors((prev) => ({ ...prev, selectedFile: '' }));
  };

  // Duplicate Document Number + Version Number check for selected product & lab
  const isDuplicateDocVersion = useMemo(() => {
    const cleanName = productInput.trim().toLowerCase();
    const docNum = documentNumber.trim().toLowerCase();
    const verNum = versionNumber.trim().toLowerCase();
    if (!cleanName || !docNum || !verNum) return false;

    const matchedInLab = products.find(
      (p) =>
        (p.id === selectedProductId || p.brandName.toLowerCase() === cleanName) &&
        (p.laboratory || 'GENERAL').toUpperCase() === selectedLab.toUpperCase()
    );
    if (!matchedInLab) return false;

    const docs =
      matchedInLab.documents && matchedInLab.documents.length > 0
        ? matchedInLab.documents
        : matchedInLab.currentDocument
        ? [matchedInLab.currentDocument]
        : [];

    return docs.some(
      (d) =>
        (d.documentNumber || '').trim().toLowerCase() === docNum &&
        (d.versionNumber || `v${d.version || 1}.0`).trim().toLowerCase() === verNum
    );
  }, [products, productInput, selectedProductId, selectedLab, documentNumber, versionNumber]);

  // Upload mutation
  const uploadMutation = useMutation({
    mutationFn: async () => {
      const cleanName = productInput.trim();
      const effectiveCategory =
        selectedCategory === 'OTHER_CUSTOM' ? customCategory.trim() : selectedCategory;
      if (!cleanName) {
        throw new Error('Please enter a product name, drug substance, or select from database.');
      }
      if (!effectiveCategory) {
        throw new Error('Please enter a custom document category.');
      }
      if (!documentNumber.trim()) {
        throw new Error('Please enter a Document Number (e.g., QC-STP-0042).');
      }
      if (!versionNumber.trim()) {
        throw new Error('Please enter a Version Number (e.g., v1.0).');
      }
      if (isDuplicateDocVersion) {
        throw new Error('This Document Number and Version already exists for this product.');
      }
      if (!docTitle.trim()) {
        throw new Error('Please enter a Document Title / Description.');
      }
      if (!selectedFile && selectedCalcFiles.length === 0) {
        throw new Error('Please choose a primary ATM/Document file or at least one .xlsx Calculation Sheet.');
      }

      // Check if product exists specifically in the target lab
      const matchedInLab = products.find(
        (p) =>
          (p.id === selectedProductId || p.brandName.toLowerCase() === cleanName.toLowerCase()) &&
          (p.laboratory || 'GENERAL').toUpperCase() === selectedLab.toUpperCase()
      );

      let resolvedProductId = matchedInLab ? matchedInLab.id : cleanName;
      let res: any = null;
      let remainingCalcFiles = [...selectedCalcFiles];

      const labLabel =
        selectedLab === 'GENERAL'
          ? 'General Lab'
          : selectedLab === 'PENICILLIN'
            ? 'Penicillin Lab'
            : 'Cephalosporin Lab';

      if (selectedFile) {
        const formData = new FormData();
        formData.append('file', selectedFile);
        formData.append('productId', resolvedProductId);
        formData.append('title', docTitle.trim() || `${cleanName} Document`);
        formData.append('laboratory', selectedLab);
        formData.append('labName', labLabel);
        formData.append('category', effectiveCategory);
        formData.append('docType', effectiveCategory);
        formData.append('documentNumber', documentNumber.trim());
        formData.append('versionNumber', versionNumber.trim());
        if (versionNotes.trim()) {
          formData.append('versionNotes', versionNotes.trim());
        }
        res = await productService.uploadDocument(resolvedProductId, formData);
        if ((res as any)?.productId) {
          resolvedProductId = (res as any).productId;
        } else if ((res as any)?.data?.productId) {
          resolvedProductId = (res as any).data.productId;
        }
      } else if (remainingCalcFiles.length > 0) {
        const firstCalc = remainingCalcFiles.shift()!;
        const formData = new FormData();
        formData.append('file', firstCalc);
        formData.append('productId', resolvedProductId);
        formData.append('title', firstCalc.name.replace(/\.[^/.]+$/, ''));
        formData.append('testTitle', firstCalc.name.replace(/\.[^/.]+$/, ''));
        formData.append('laboratory', selectedLab);
        formData.append('labName', labLabel);
        formData.append('category', 'Calculation Sheet');
        formData.append('docType', 'CALC_SHEET');
        formData.append('documentNumber', documentNumber.trim());
        formData.append('versionNumber', versionNumber.trim());
        if (versionNotes.trim()) {
          formData.append('versionNotes', versionNotes.trim());
        }
        res = await productService.uploadDocument(resolvedProductId, formData);
        if ((res as any)?.productId) {
          resolvedProductId = (res as any).productId;
        } else if ((res as any)?.data?.productId) {
          resolvedProductId = (res as any).data.productId;
        }
      }

      if (remainingCalcFiles.length > 0) {
        const calcFd = new FormData();
        calcFd.append('documentNumber', documentNumber.trim());
        calcFd.append('versionNumber', versionNumber.trim());
        if (versionNotes.trim()) calcFd.append('versionNotes', versionNotes.trim());
        for (const cf of remainingCalcFiles) {
          calcFd.append('files', cf);
        }
        await productService.bulkUploadCalcSheets(resolvedProductId, calcFd);
      }

      return { res, isUpdate: Boolean(matchedInLab) };
    },
    onSuccess: ({ isUpdate }) => {
      const targetLabLabel =
        selectedLab === 'PENICILLIN'
          ? 'Penicillin Lab'
          : selectedLab === 'CEPHALOSPORIN'
            ? 'Cephalosporin Lab'
            : 'General Lab';

      setStatusMessage({
        type: 'success',
        text: `Document uploaded and saved into ${targetLabLabel} successfully!`,
      });
      // Switch active view to the lab where it was uploaded so it appears right there
      setLabFilter(selectedLab);
      resetUploadForm();
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
    },
    onError: (err: any) => {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to upload document. Please try again.',
      });
    },
  });

  // Delete product mutation
  const deleteProductMutation = useMutation({
    mutationFn: async (prodId: string) => {
      return await productService.deleteProduct(prodId);
    },
    onSuccess: () => {
      setStatusMessage({
        type: 'success',
        text: 'Product and associated files deleted successfully.',
      });
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
    },
    onError: (err: any) => {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to delete product.',
      });
    },
  });

  const handleDeleteProduct = (p: Product) => {
    if (window.confirm(`Are you sure you want to delete "${p.brandName}" and its documents?`)) {
      deleteProductMutation.mutate(p.id);
    }
  };

  // Lab Counts for 3 Labs + All (from server-side SQL COUNT/GROUP BY)
  const labCounts = useMemo(() => {
    return (
      paginatedResponse?.counts?.labs || {
        ALL: products.length,
        GENERAL: products.filter((p) => (p.laboratory || 'GENERAL').toUpperCase() === 'GENERAL').length,
        PENICILLIN: products.filter((p) => (p.laboratory || '').toUpperCase() === 'PENICILLIN').length,
        CEPHALOSPORIN: products.filter((p) => (p.laboratory || '').toUpperCase() === 'CEPHALOSPORIN').length,
      }
    );
  }, [paginatedResponse, products]);

  const filteredProducts = products;
  const totalPages = paginatedResponse?.totalPages ?? 1;
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedProducts = products;

  // Statistics (4 summary cards from server-side SQL COUNTs)
  const stats = useMemo(() => {
    if (paginatedResponse?.counts) {
      return {
        totalProducts: paginatedResponse.counts.totalProducts,
        totalAttachedFiles: paginatedResponse.counts.totalAttachedFiles,
        pendingDeletions: paginatedResponse.counts.pendingDeletions,
        recentlyUpdated: paginatedResponse.counts.recentlyUpdated,
      };
    }
    const totalProducts = products.length;
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let totalAttachedFiles = 0;
    let recentlyUpdated = 0;

    products.forEach((p) => {
      const docs = p.documents && p.documents.length > 0 ? p.documents : p.currentDocument ? [p.currentDocument] : [];
      totalAttachedFiles += docs.length;
      docs.forEach((d) => {
        const ts = new Date(d.updatedAt || d.createdAt).getTime();
        if (!isNaN(ts) && ts >= sevenDaysAgo) {
          recentlyUpdated += 1;
        }
      });
    });

    const pendingDeletions = deletionRequests.filter(
      (d: any) => d.deleteRequested === true || d.deleteStatus === 'PENDING'
    ).length;

    return { totalProducts, totalAttachedFiles, pendingDeletions, recentlyUpdated };
  }, [products, deletionRequests]);

  const canUpload =
    user?.role === 'DOCUMENTATION_MANAGER' ||
    user?.role === 'ADMIN' ||
    (user?.role as string) === 'SUPER_ADMIN';

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      const [freshDeletions, freshProducts] = await Promise.all([
        productService.getDeletionUpdates(true),
        productService.getPaginated({
          page: currentPage,
          limit: ITEMS_PER_PAGE,
          search: debouncedSearch,
          searchBy,
          laboratory: labFilter,
          category: docTypeFilter,
          recentlyUpdated: recentlyUpdatedOnly,
          noCache: true,
        }),
      ]);
      queryClient.setQueryData(['doc-deletion-requests'], freshDeletions);
      queryClient.setQueryData(
        [
          'products-paginated',
          currentPage,
          ITEMS_PER_PAGE,
          debouncedSearch,
          searchBy,
          labFilter,
          docTypeFilter,
          recentlyUpdatedOnly,
        ],
        freshProducts
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['doc-deletion-requests'] }),
        queryClient.invalidateQueries({ queryKey: ['products'] }),
        queryClient.invalidateQueries({ queryKey: ['products-paginated'] }),
      ]);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to refresh approval and deletion requests.',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  return (
    <RoleRouteGuard
      allowedRoles={['SUPER_ADMIN', 'ADMIN', 'HOD', 'MANAGER', 'QC_MANAGER' as any, 'DOCUMENTATION_MANAGER']}
      moduleName="Product Documentation Repository"
    >
      <div className="space-y-6 pb-16">
        {/* Page Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2.5 mb-1">
              <div className="p-2 rounded-xl bg-teal-50 text-teal-700 border border-teal-200">
                <FileText className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Documentation Manager Dashboard
                </h1>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 text-xs font-semibold">
              <ShieldCheck className="w-4 h-4 text-teal-600" />
              <span>
                Role:{' '}
                {(user?.role || '').toUpperCase() === 'DOCUMENTATION_MANAGER'
                  ? 'Documentation Manager'
                  : (user?.role || 'DOCUMENTATION_MANAGER').replace(/_/g, ' ')}
              </span>
            </div>
          </div>
        </div>

        {/* 4-Column Summary Metrics Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">Total Products</p>
              <p className="text-2xl font-bold text-slate-900 mt-1">{stats.totalProducts}</p>
              <p className="text-xs text-slate-400 mt-0.5">Commercial catalog</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600 shrink-0">
              <Layers className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm flex items-center justify-between">
            <div>
              <p className="text-[11px] font-semibold text-teal-700 uppercase tracking-wider">Total Attached Files</p>
              <p className="text-2xl font-bold text-teal-900 mt-1">{stats.totalAttachedFiles}</p>
              <p className="text-xs text-teal-600 mt-0.5">STP, Excel, PDF &amp; COA</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-600 shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => router.replace('/documentation-manager?tab=approvals', { scroll: false })}
            className="bg-white p-4 rounded-xl border border-slate-200 hover:border-amber-300 shadow-sm flex items-center justify-between text-left transition-colors cursor-pointer"
          >
            <div>
              <p className="text-[11px] font-semibold text-amber-700 uppercase tracking-wider">
                Pending Deletion / Approvals
              </p>
              <p className="text-2xl font-bold text-amber-900 mt-1">{stats.pendingDeletions}</p>
              <p className="text-xs text-amber-600 mt-0.5">Click to review requests</p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600 shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              const nextVal = !recentlyUpdatedOnly;
              setRecentlyUpdatedOnly(nextVal);
              setCurrentPage(1);
              if (activeTab !== 'master-files') {
                router.replace('/documentation-manager?tab=master-files', { scroll: false });
              }
            }}
            className={cn(
              'bg-white p-4 rounded-xl border shadow-sm flex items-center justify-between text-left transition-all cursor-pointer',
              recentlyUpdatedOnly
                ? 'border-indigo-400 ring-2 ring-indigo-500/25 bg-indigo-50/30'
                : 'border-slate-200 hover:border-indigo-300'
            )}
          >
            <div>
              <p className="text-[11px] font-semibold text-indigo-700 uppercase tracking-wider">Recently Updated</p>
              <p className="text-2xl font-bold text-indigo-900 mt-1">{stats.recentlyUpdated}</p>
              <p className="text-xs text-indigo-600 mt-0.5">
                {recentlyUpdatedOnly ? 'Filtered: Last 7 days (Click to clear)' : 'Click to filter last 7 days'}
              </p>
            </div>
            <div className="w-11 h-11 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-center text-indigo-600 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
          </button>
        </div>

        {/* TAB 1: Product Master Files (Existing Full-Width Table + Upload Modal) */}
        {activeTab === 'master-files' && (
          <div className="w-full">
            <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                <div>
                  <h2 className="font-semibold text-slate-900 text-sm">
                    Commercial Products &amp; Quality Master Documents
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Search By Selector + Search Input */}
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Search by"
                      value={searchBy}
                      onChange={(e) => {
                        setSearchBy(e.target.value as 'ALL' | 'NAME' | 'DOC_NUMBER' | 'VERSION');
                        setCurrentPage(1);
                      }}
                      className="text-xs rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
                    >
                      <option value="ALL">Search by: All</option>
                      <option value="NAME">Product Name</option>
                      <option value="DOC_NUMBER">Document Number</option>
                      <option value="VERSION">Version Number</option>
                    </select>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => {
                          setSearchQuery(e.target.value);
                          setCurrentPage(1);
                        }}
                        placeholder="Search by Name, Doc #, or Version..."
                        className="text-xs rounded-lg border border-slate-200 pl-8 pr-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500 w-48 sm:w-60"
                      />
                    </div>
                  </div>

                  {canUploadDocs && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setBulkFiles([]);
                          setBulkResultMsg(null);
                          setBulkLab(isLabRestricted ? userLabAccess : 'GENERAL');
                          setBulkModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <UploadCloud className="w-3.5 h-3.5" />
                        <span>Bulk Upload (Up to 50)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setStatusMessage(null);
                          resetUploadForm();
                          setUploadModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                      >
                        <span>+ Upload Master Document</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* 3 Laboratory Switcher Tabs & Document Type Filter */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    {
                      key: 'ALL',
                      name: 'All Labs',
                      count: labCounts.ALL,
                      icon: '🌐',
                      activeClass: 'bg-slate-900 text-white border-slate-900 shadow-sm',
                    },
                    {
                      key: 'GENERAL',
                      name: 'General Lab',
                      count: labCounts.GENERAL,
                      icon: '🧪',
                      activeClass: 'bg-blue-700 text-white border-blue-700 shadow-sm',
                    },
                    {
                      key: 'PENICILLIN',
                      name: 'Penicillin Lab',
                      count: labCounts.PENICILLIN,
                      icon: '💊',
                      activeClass: 'bg-amber-600 text-white border-amber-600 shadow-sm',
                    },
                    {
                      key: 'CEPHALOSPORIN',
                      name: 'Cephalosporin Lab',
                      count: labCounts.CEPHALOSPORIN,
                      icon: '🧬',
                      activeClass: 'bg-purple-700 text-white border-purple-700 shadow-sm',
                    },
                  ]
                    .filter((tab) => !isLabRestricted || tab.key === userLabAccess)
                    .map((tab) => {
                    const isActive = labFilter === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => {
                          setLabFilter(tab.key);
                          setCurrentPage(1);
                          if (tab.key !== 'ALL') {
                            setSelectedLab(tab.key);
                          }
                        }}
                        className={cn(
                          'flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border cursor-pointer',
                          isActive
                            ? tab.activeClass
                            : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                        )}
                      >
                        <span>{tab.icon}</span>
                        <span>{tab.name}</span>
                        <span
                          className={cn(
                            'text-[10px] font-mono px-1.5 py-0.5 rounded-full font-bold',
                            isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                          )}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Document Type Filter */}
                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-slate-400" />
                  <select
                    value={docTypeFilter}
                    onChange={(e) => {
                      setDocTypeFilter(e.target.value);
                      setCurrentPage(1);
                    }}
                    aria-label="Document Category Filter"
                    className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-teal-500 cursor-pointer"
                  >
                    <option value="ALL">All Document Types</option>
                    {DOCUMENT_SLOTS.map((slot) => (
                      <option key={slot.key} value={slot.key}>
                        {slot.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Table */}
              {(isLoading || catalogLoading) && products.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-6 h-6 animate-spin mx-auto mb-2 text-teal-600" />
                  Loading commercial products catalog...
                </div>
              ) : isCatalogError && products.length === 0 ? (
                <div className="py-14 text-center text-rose-700 text-xs space-y-2">
                  <AlertCircle className="w-7 h-7 mx-auto text-rose-500" />
                  <p className="font-semibold">
                    {(catalogError as any)?.message || 'Unable to load products catalog.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => refetchCatalog()}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 font-semibold cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-16 text-center text-slate-400 text-xs">
                  <FileText className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                  No matching products found.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-slate-600 font-semibold uppercase text-[10px] tracking-wider">
                        <th className="py-2.5 px-3">Product Name</th>
                        <th className="py-2.5 px-3">Laboratory</th>
                        <th className="py-2.5 px-3">Attached Documents</th>
                        <th className="py-2.5 px-3">Upload Date & Time</th>
                        <th className="py-2.5 px-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedProducts.map((p) => {
                        const activeDocs = p.documents || [];
                        const count = p.totalDocuments ?? activeDocs.length;
                        const primaryDoc = activeDocs[0] || p.currentDocument;
                        const uploadDate = primaryDoc?.createdAt || p.createdAt;
                        const formatted = formatDateTime(uploadDate);

                        return (
                          <tr
                            key={p.id}
                            className={cn(
                              'hover:bg-slate-50/80 transition-colors',
                              selectedProductId === p.id && 'bg-teal-50/40'
                            )}
                          >
                            {/* Product Name */}
                            <td className="py-3 px-3">
                              <div className="font-semibold text-slate-900 text-xs capitalize">
                                {(p.brandName || '').toLowerCase()}
                              </div>
                            </td>

                            {/* Laboratory */}
                            <td className="py-3 px-3">
                              <span
                                className={cn(
                                  'text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                                  p.laboratory === 'GENERAL'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : p.laboratory === 'PENICILLIN'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : p.laboratory === 'CEPHALOSPORIN'
                                        ? 'bg-purple-50 text-purple-700 border-purple-200'
                                        : 'bg-teal-50 text-teal-700 border-teal-200'
                                )}
                              >
                                {p.laboratory}
                              </span>
                            </td>

                            {/* Attached Documents */}
                            <td className="py-3 px-3">
                              {activeDocs.length > 0 ? (
                                <div className="space-y-1.5">
                                  {/* Latest document */}
                                  <div className="space-y-0.5">
                                    <div className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                                      {(() => {
                                        const fname = (activeDocs[0].fileName || '').toLowerCase();
                                        const isExcelDoc =
                                          fname.endsWith('.xlsx') || fname.endsWith('.xls') || fname.endsWith('.csv');
                                        const isWordDoc = fname.endsWith('.docx') || fname.endsWith('.doc');
                                        if (isExcelDoc) {
                                          return (
                                            <span className="p-1 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                                              <FileSpreadsheet className="w-3 h-3" />
                                            </span>
                                          );
                                        }
                                        if (isWordDoc) {
                                          return (
                                            <span className="p-1 rounded bg-blue-50 text-blue-700 border border-blue-200 shrink-0">
                                              <FileText className="w-3 h-3" />
                                            </span>
                                          );
                                        }
                                        return (
                                          <span className="p-1 rounded bg-rose-50 text-rose-700 border border-rose-200 shrink-0">
                                            <FileText className="w-3 h-3" />
                                          </span>
                                        );
                                      })()}
                                      <span
                                        className="max-w-[170px] sm:max-w-[210px] truncate font-medium text-slate-900"
                                        title={activeDocs[0].fileName}
                                      >
                                        {activeDocs[0].fileName}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-slate-400 flex items-center gap-1.5 flex-wrap mt-0.5">
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 font-semibold">
                                        Doc #: {activeDocs[0].documentNumber || 'N/A'}
                                      </span>
                                      <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 font-semibold">
                                        {activeDocs[0].versionNumber || `v${activeDocs[0].version || 1}.0`}
                                      </span>
                                      <span>{(activeDocs[0].fileSize / 1024).toFixed(1)} KB • By {activeDocs[0].uploadedByName}</span>
                                    </div>
                                  </div>

                                  {/* Multi-document indicator */}
                                  {count > 1 && (
                                    <div className="pt-0.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setSelectedFolderProduct(p);
                                          setFolderModalOpen(true);
                                        }}
                                        className="inline-flex items-center gap-1 text-[10px] font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 px-2 py-0.5 rounded-md cursor-pointer transition-colors"
                                      >
                                        <Folder className="w-2.5 h-2.5 text-teal-600" />
                                        <span>+{count - 1} more file{count > 2 ? 's' : ''} in folder</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  No document uploaded
                                </span>
                              )}
                            </td>

                            {/* Upload Date & Time */}
                            <td className="py-3 px-3">
                              {uploadDate ? (
                                <div className="space-y-0.5">
                                  <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-800 whitespace-nowrap">
                                    <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span>{formatted.date}</span>
                                  </div>
                                  <div className="text-[10px] font-mono text-teal-700 whitespace-nowrap">
                                    <span>{formatted.time}</span>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-slate-300 font-mono text-[11px]">—</span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-3 text-right">
                              <div className="flex items-center justify-end">
                                {/* Open Product Document Folder */}
                                <button
                                  onClick={() => {
                                    setSelectedFolderProduct(p);
                                    setFolderModalOpen(true);
                                  }}
                                  title="Open Product Documents Folder"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold shadow-2xs transition-colors cursor-pointer"
                                >
                                  <Folder className="w-3.5 h-3.5 text-teal-600" />
                                  <span>Folder</span>
                                  {count > 0 && (
                                    <span className="ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] bg-teal-600 text-white font-mono">
                                      {count}
                                    </span>
                                  )}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Smart Truncated Pagination Controls */}
                  {totalFilteredProducts > 0 && (
                    <TablePagination
                      page={safeCurrentPage}
                      limit={ITEMS_PER_PAGE}
                      total={totalFilteredProducts}
                      totalPages={totalPages}
                      onPageChange={setCurrentPage}
                      itemLabel="products"
                      className="mt-3"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: Approval & Deletion Requests */}
        {activeTab === 'approvals' && (
          <div className="w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-semibold text-slate-900 text-sm">
                  Approval &amp; Deletion Requests
                </h2>
              </div>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer w-fit disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} />
                <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>

            {statusMessage && (
              <div
                className={cn(
                  'p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2.5',
                  statusMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                )}
              >
                <div className="flex items-center gap-2">
                  {statusMessage.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  )}
                  <span className="font-medium">{statusMessage.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  className="text-slate-500 hover:text-slate-700 cursor-pointer"
                  aria-label="Dismiss message"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {isLoadingDeletions ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Loading approval and deletion requests...
              </div>
            ) : deletionRequests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-12 px-6 text-center">
                <ShieldCheck className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">No Pending Deletion or Approval Requests</p>
                <p className="text-xs text-slate-500 mt-1">
                  Document deletion requests submitted from Product Master Files will appear here for review.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="table-fixed w-full min-w-[1150px] text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-600">
                      <th className="py-3 px-4 w-[17%]">Document</th>
                      <th className="py-3 px-4 w-[11%]">Product</th>
                      <th className="py-3 px-4 w-[10%]">Laboratory</th>
                      <th className="py-3 px-4 w-[12%]">Doc # &amp; Version</th>
                      <th className="py-3 px-4 w-[9%]">Requested By</th>
                      <th className="py-3 px-4 w-[10%]">Requested Date &amp; Time</th>
                      <th className="py-3 px-4 w-[9%]">Reason</th>
                      <th className="py-3 px-4 w-[7%]">Status</th>
                      <th className="py-3 pl-4 pr-5 w-[15%] min-w-[185px] text-center whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {deletionRequests.map((doc: any) => {
                      const reqLab = (doc.product?.laboratory || doc.laboratory || 'GENERAL').toUpperCase();
                      const reqLabLabel =
                        reqLab === 'PENICILLIN'
                          ? 'Penicillin Lab'
                          : reqLab === 'CEPHALOSPORIN'
                          ? 'Cephalosporin Lab'
                          : 'General Lab';
                      const reqDt = formatDateTime(doc.deleteRequestedAt || doc.updatedAt);
                      const isPending = doc.deleteRequested || doc.deleteStatus === 'PENDING';

                      return (
                        <tr key={doc.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-4 font-semibold text-slate-900">
                            <span
                              className="block w-full truncate"
                              title={doc.fileName || doc.title || ''}
                            >
                              {doc.fileName || doc.title}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-700 font-medium">
                            <span
                              className="block w-full truncate"
                              title={doc.productName || doc.product?.brandName || doc.productId || ''}
                            >
                              {doc.productName || doc.product?.brandName || doc.productId}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border whitespace-nowrap',
                                reqLab === 'PENICILLIN'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : reqLab === 'CEPHALOSPORIN'
                                  ? 'bg-purple-50 text-purple-700 border-purple-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              )}
                            >
                              {reqLabLabel}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex flex-col items-start gap-1.5 w-full">
                              <span
                                className="inline-block max-w-full truncate px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold"
                                title={`Doc #: ${doc.documentNumber || 'N/A'}`}
                              >
                                Doc #: {doc.documentNumber || 'N/A'}
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold whitespace-nowrap">
                                {doc.versionNumber || `v${doc.version || 1}.0`}
                              </span>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            <span
                              className="block w-full truncate"
                              title={doc.deleteRequestedByName || '—'}
                            >
                              {doc.deleteRequestedByName || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                            <div>{reqDt.date}</div>
                            {reqDt.time && <div className="text-[10px] text-slate-400">{reqDt.time}</div>}
                          </td>
                          <td className="py-3 px-4 text-slate-600">
                            <span
                              className="block w-full truncate"
                              title={doc.deleteReason || '—'}
                            >
                              {doc.deleteReason || '—'}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap',
                                doc.deleteStatus === 'APPROVED'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : doc.deleteStatus === 'REJECTED'
                                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                              )}
                            >
                              {doc.deleteStatus || (doc.deleteRequested ? 'PENDING' : 'UPDATED')}
                            </span>
                          </td>
                          <td className="py-3 pl-4 pr-5 w-[15%] min-w-[185px] text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-2">
                              <button
                                type="button"
                                onClick={() => window.open(productService.getDocumentViewUrl(doc.id), '_blank', 'noopener,noreferrer')}
                                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                                title="Preview Document"
                              >
                                <Eye className="w-3.5 h-3.5 text-slate-500" />
                                <span>Preview</span>
                              </button>
                              {canApproveDeletion && isPending && (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await productService.approveDeletion(doc.id);
                                      queryClient.invalidateQueries({ queryKey: ['doc-deletion-requests'] });
                                    }}
                                    className="rounded-lg px-2.5 py-1 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await productService.rejectDeletion(doc.id, 'Rejected during review');
                                      queryClient.invalidateQueries({ queryKey: ['doc-deletion-requests'] });
                                    }}
                                    className="rounded-lg px-2.5 py-1 text-xs font-medium bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {!canApproveDeletion && isPending && (
                                <button
                                  type="button"
                                  disabled={withdrawingDocId === doc.id}
                                  onClick={async () => {
                                    if (!window.confirm('Are you sure you want to withdraw this deletion request?')) return;
                                    try {
                                      setWithdrawingDocId(doc.id);
                                      setStatusMessage(null);
                                      const res = await productService.withdrawDeletion(doc.id);
                                      setStatusMessage({
                                        type: 'success',
                                        text: res?.message || `Deletion request for "${doc.fileName || doc.title}" withdrawn successfully.`,
                                      });
                                      await Promise.all([
                                        queryClient.invalidateQueries({ queryKey: ['doc-deletion-requests'] }),
                                        queryClient.invalidateQueries({ queryKey: ['products'] }),
                                        queryClient.invalidateQueries({ queryKey: ['product-folder-modal-docs'] }),
                                      ]);
                                    } catch (err: any) {
                                      setStatusMessage({
                                        type: 'error',
                                        text: err?.message || 'Failed to withdraw deletion request.',
                                      });
                                    } finally {
                                      setWithdrawingDocId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {withdrawingDocId === doc.id ? (
                                    <>
                                      <RefreshCw className="w-3 h-3 animate-spin" />
                                      <span>Withdrawing...</span>
                                    </>
                                  ) : (
                                    <span>Withdraw</span>
                                  )}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Upload Product & Quality Documents Modal */}
        <Modal
          isOpen={uploadModalOpen}
          onClose={() => {
            setUploadModalOpen(false);
            resetUploadForm();
          }}
          title="Upload Product & Quality Documents"
          subtitle="All Formats supported (Word, PDF, Excel, Text, Images)"
          maxWidth="lg"
        >
          <div className="space-y-4 mt-5">
            {/* Status Message */}
            {statusMessage && (
              <div
                className={cn(
                  'p-3.5 rounded-xl border text-xs flex items-start gap-2.5',
                  statusMessage.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                )}
              >
                {statusMessage.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <p className="font-medium">{statusMessage.text}</p>
                </div>
              </div>
            )}

            {/* Form */}
            <form
              noValidate
              autoComplete="new-password"
              onSubmit={(e) => {
                e.preventDefault();
                const nextErrors: Record<string, string> = {};
                let firstInvalidEl: HTMLElement | null = null;

                if (!productInput.trim()) {
                  nextErrors.productInput = 'Please fill out this field';
                  if (!firstInvalidEl) firstInvalidEl = productInputRef.current;
                }
                if (!selectedLab.trim()) {
                  nextErrors.selectedLab = 'Please fill out this field';
                }
                if (!selectedCategory.trim()) {
                  nextErrors.selectedCategory = 'Please select a document category';
                  if (!firstInvalidEl) firstInvalidEl = categorySelectRef.current;
                }
                if (selectedCategory === 'OTHER_CUSTOM' && !customCategory.trim()) {
                  nextErrors.customCategory = 'Please fill out this field';
                  if (!firstInvalidEl) firstInvalidEl = customCategoryRef.current;
                }
                if (!documentNumber.trim()) {
                  nextErrors.documentNumber = 'Please fill out this field';
                  if (!firstInvalidEl) firstInvalidEl = documentNumberRef.current;
                }
                if (!versionNumber.trim()) {
                  nextErrors.versionNumber = 'Please fill out this field';
                  if (!firstInvalidEl) firstInvalidEl = versionNumberRef.current;
                }
                if (!docTitle.trim()) {
                  nextErrors.docTitle = 'Please fill out this field';
                  if (!firstInvalidEl) firstInvalidEl = docTitleRef.current;
                }
                if (!selectedFile && selectedCalcFiles.length === 0) {
                  nextErrors.selectedFile = 'Please select an ATM/Document file or Calculation Sheet (.xlsx)';
                  if (!firstInvalidEl) firstInvalidEl = fileDropzoneRef.current;
                }

                setFormErrors(nextErrors);

                if (Object.keys(nextErrors).length > 0) {
                  if (firstInvalidEl) {
                    firstInvalidEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    firstInvalidEl.focus();
                  }
                  return;
                }

                if (isDuplicateDocVersion) {
                  documentNumberRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  documentNumberRef.current?.focus();
                  return;
                }

                uploadMutation.mutate();
              }}
              className="space-y-4"
            >
              {/* Step 1: Manual Product Entry (no autocomplete or browser history) */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  1. Product / Material Name <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={productInputRef}
                  type="text"
                  name="lims_manual_entry_1"
                  autoComplete="new-password"
                  aria-autocomplete="none"
                  readOnly
                  onFocus={(e) => e.currentTarget.removeAttribute('readOnly')}
                  value={productInput}
                  onChange={(e) => {
                    handleProductInputChange(e.target.value);
                    if (e.target.value.trim()) {
                      setFormErrors((prev) => ({ ...prev, productInput: '' }));
                    }
                  }}
                  placeholder="Enter product name..."
                  className={cn(
                    'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900 font-medium',
                    formErrors.productInput
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                      : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                  )}
                  required
                />
                {formErrors.productInput && (
                  <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.productInput}</p>
                )}
              </div>

              {/* Step 2: Target Laboratory Selection */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5 flex items-center justify-between">
                  <span>
                    2. Select Target Laboratory <span className="text-rose-500">*</span>
                  </span>
                  <span className="text-[10px] font-medium text-teal-700">
                    Product will be saved in this lab
                  </span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    {
                      key: 'GENERAL',
                      name: 'General Lab',
                      icon: '🧪',
                      activeStyle: 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-500/20 font-bold',
                    },
                    {
                      key: 'PENICILLIN',
                      name: 'Penicillin Lab',
                      icon: '💊',
                      activeStyle: 'bg-amber-50 border-amber-500 text-amber-900 ring-2 ring-amber-500/20 font-bold',
                    },
                    {
                      key: 'CEPHALOSPORIN',
                      name: 'Cephalosporin Lab',
                      icon: '🧬',
                      activeStyle: 'bg-purple-50 border-purple-500 text-purple-900 ring-2 ring-purple-500/20 font-bold',
                    },
                  ]
                    .filter((l) => !isLabRestricted || l.key === userLabAccess)
                    .map((l) => (
                    <button
                      key={l.key}
                      type="button"
                      onClick={() => handleLabChange(l.key)}
                      className={cn(
                        'p-2.5 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1',
                        selectedLab === l.key
                          ? l.activeStyle + ' shadow-2xs'
                          : 'bg-slate-50/70 border-slate-200 text-slate-700 hover:bg-slate-100 hover:border-slate-300'
                      )}
                    >
                      <span className="text-base">{l.icon}</span>
                      <span className="text-[11px] leading-tight font-medium">{l.name}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 3: Document Category / Type */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  3. Document Category / Type <span className="text-rose-500">*</span>
                </label>
                <select
                  ref={categorySelectRef}
                  value={selectedCategory}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedCategory(val);
                    setFormErrors((prev) => ({ ...prev, selectedCategory: '' }));
                    if (val !== 'OTHER_CUSTOM') {
                      setCustomCategory('');
                      setFormErrors((prev) => ({ ...prev, customCategory: '' }));
                    }
                  }}
                  className={cn(
                    'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white font-medium cursor-pointer',
                    selectedCategory ? 'text-slate-900' : 'text-slate-400',
                    formErrors.selectedCategory
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                      : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                  )}
                >
                  <option value="" disabled>
                    Select document category...
                  </option>
                  {DOCUMENT_SLOTS.map((slot) => (
                    <option key={slot.key} value={slot.key} className="text-slate-900">
                      {slot.name}
                    </option>
                  ))}
                  <option value="OTHER_CUSTOM" className="text-slate-900">
                    Other / Custom (Type Manually)
                  </option>
                </select>
                {formErrors.selectedCategory && (
                  <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.selectedCategory}</p>
                )}
                {selectedCategory === 'OTHER_CUSTOM' && (
                  <div>
                    <input
                      ref={customCategoryRef}
                      type="text"
                      name="lims_custom_cat_field"
                      autoComplete="off"
                      required
                      value={customCategory}
                      onChange={(e) => {
                        setCustomCategory(e.target.value);
                        if (e.target.value.trim()) {
                          setFormErrors((prev) => ({ ...prev, customCategory: '' }));
                        }
                      }}
                      placeholder="Enter custom document category..."
                      className={cn(
                        'mt-2 w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900 font-medium',
                        formErrors.customCategory
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {formErrors.customCategory && (
                      <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.customCategory}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Document Number & Version Number */}
              <div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Document Number <span className="text-rose-500">*</span>
                    </label>
                    <input
                      ref={documentNumberRef}
                      type="text"
                      name="lims_doc_num_field"
                      autoComplete="off"
                      required
                      value={documentNumber}
                      onChange={(e) => {
                        setDocumentNumber(e.target.value);
                        if (e.target.value.trim()) {
                          setFormErrors((prev) => ({ ...prev, documentNumber: '' }));
                        }
                      }}
                      placeholder="e.g., QC-STP-0042"
                      className={cn(
                        'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                        isDuplicateDocVersion || formErrors.documentNumber
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {formErrors.documentNumber && (
                      <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.documentNumber}</p>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Version Number <span className="text-rose-500">*</span>
                    </label>
                    <input
                      ref={versionNumberRef}
                      type="text"
                      name="lims_ver_num_field"
                      autoComplete="off"
                      required
                      value={versionNumber}
                      onChange={(e) => {
                        setVersionNumber(e.target.value);
                        if (e.target.value.trim()) {
                          setFormErrors((prev) => ({ ...prev, versionNumber: '' }));
                        }
                      }}
                      placeholder="e.g., v1.0"
                      className={cn(
                        'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                        isDuplicateDocVersion || formErrors.versionNumber
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {formErrors.versionNumber && (
                      <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.versionNumber}</p>
                    )}
                  </div>
                </div>
                {isDuplicateDocVersion && (
                  <p className="text-[11px] text-rose-600 font-semibold mt-1.5 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>This Document Number and Version already exists for this product.</span>
                  </p>
                )}
              </div>

              {/* Document Title */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  4. Document Title / Description <span className="text-rose-500">*</span>
                </label>
                <input
                  ref={docTitleRef}
                  type="text"
                  name="lims_doc_title_field"
                  autoComplete="off"
                  required
                  value={docTitle}
                  onChange={(e) => {
                    setDocTitle(e.target.value);
                    if (e.target.value.trim()) {
                      setFormErrors((prev) => ({ ...prev, docTitle: '' }));
                    }
                  }}
                  placeholder="e.g., Assay & Dissolution Testing by HPLC"
                  className={cn(
                    'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900',
                    formErrors.docTitle
                      ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                      : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                  )}
                />
                {formErrors.docTitle && (
                  <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.docTitle}</p>
                )}
              </div>

              {/* Drag & Drop Document File Input */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  5. Select Document File <span className="text-rose-500">*</span>
                </label>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="*/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {selectedFile ? (
                  <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl border border-teal-300 bg-teal-50/50">
                    <div
                      onClick={() => fileInputRef.current?.click()}
                      className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                      title="Click to replace selected file"
                    >
                      <div className="w-9 h-9 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-slate-900 truncate" title={selectedFile.name}>
                          {selectedFile.name}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {selectedFile.size >= 1024 * 1024
                            ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                            : `${(selectedFile.size / 1024).toFixed(1)} KB`}{' '}
                          • Click to change file
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFile(null);
                        setFileError(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition-colors cursor-pointer shrink-0"
                      title="Remove / Change File"
                      aria-label="Remove selected file"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div
                    ref={fileDropzoneRef}
                    tabIndex={-1}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      'border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-colors focus:outline-none',
                      formErrors.selectedFile
                        ? 'border-red-500 bg-red-50/30 hover:border-red-600'
                        : 'border-slate-300 hover:border-teal-400 bg-slate-50/50 hover:bg-teal-50/20'
                    )}
                  >
                    <div className="flex flex-col items-center justify-center space-y-1.5">
                      <div className="w-10 h-10 rounded-full bg-teal-50 text-teal-600 flex items-center justify-center">
                        <FileText className="w-5 h-5" />
                      </div>
                      <div>
                        <p className="text-xs font-medium text-slate-700">
                          Click to browse or drop any document file here
                        </p>
                        <p className="text-[10px] text-teal-600 font-medium mt-0.5">
                          All formats supported (Word, PDF, Excel, Text, Images) • Up to 100MB
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {formErrors.selectedFile && !fileError && (
                  <p className="text-[11px] text-red-600 font-medium mt-1">{formErrors.selectedFile}</p>
                )}

                {fileError && (
                  <p className="text-[11px] text-rose-600 font-medium mt-1 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" />
                    {fileError}
                  </p>
                )}
              </div>

              {/* Multi-File Master Calculation Sheets (.xlsx) */}
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-emerald-950">
                      6. Attach Master Calculation Sheets (.xlsx) — Multiple Files Allowed
                    </label>
                    <p className="text-[11px] text-emerald-700">
                      Select 5, 10, or more .xlsx sheets under this product (auto-cloned per sample)
                    </p>
                  </div>
                  <input
                    ref={calcFilesInputRef}
                    type="file"
                    multiple
                    accept=".xlsx,.xlsm"
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files || []);
                      if (files.length > 0) {
                        setSelectedCalcFiles((prev) => [...prev, ...files]);
                        setFormErrors((prev) => ({ ...prev, selectedFile: '' }));
                      }
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => calcFilesInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0"
                  >
                    + Add .xlsx Sheets
                  </button>
                </div>

                {selectedCalcFiles.length > 0 && (
                  <div className="max-h-32 overflow-y-auto space-y-1 pt-1">
                    {selectedCalcFiles.map((cf, idx) => (
                      <div
                        key={`${cf.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs"
                      >
                        <span className="font-medium text-slate-800 truncate">
                          {idx + 1}. {cf.name} ({(cf.size / 1024).toFixed(1)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedCalcFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          title="Remove sheet"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={!canUpload || uploadMutation.isPending}
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-medium text-xs shadow-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {uploadMutation.isPending ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Uploading Document...</span>
                  </>
                ) : (
                  <>
                    <UploadCloud className="w-4 h-4" />
                    <span>
                      {activeProduct?.currentDocument
                        ? `Upload Revision (v${activeProduct.currentDocument.version + 1}.0)`
                        : 'Upload Document'}
                    </span>
                  </>
                )}
              </button>
            </form>
          </div>
        </Modal>

        {/* Product Folder Dossier Modal */}
        <ProductFolderViewerModal
          isOpen={folderModalOpen}
          onClose={() => {
            setFolderModalOpen(false);
            setSelectedFolderProduct(null);
          }}
          product={
            selectedFolderProduct
              ? products.find((p) => p.id === selectedFolderProduct.id) || selectedFolderProduct
              : null
          }
          searchQuery={debouncedSearch}
          searchBy={searchBy}
          categoryFilter={docTypeFilter}
          onSelectSlotForUpload={handleSelectSlotForUpload}
          onOpenMainUploadForProduct={(prod) => {
            setFolderModalOpen(false);
            setSelectedFolderProduct(null);
            resetUploadForm();
            setProductInput(prod.brandName);
            setSelectedProductId(prod.id);
            setSelectedLab((prod.laboratory || 'GENERAL').toUpperCase());
            setStatusMessage(null);
            setUploadModalOpen(true);
          }}
          onDocumentDeleted={() => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
          }}
          onDocumentUploaded={() => {
            queryClient.invalidateQueries({ queryKey: ['products'] });
            queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
          }}
        />

        {bulkModalOpen && (
          <Modal
            isOpen={bulkModalOpen}
            onClose={() => setBulkModalOpen(false)}
            title="Bulk Master Documentation Upload"
            subtitle="Upload up to 50 STPs, Specifications, Calculation Sheets, or COA templates in one batch"
            maxWidth="lg"
          >
            <div className="space-y-4 text-xs">
              {bulkResultMsg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                  {bulkResultMsg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Target Laboratory</label>
                  <select
                    value={bulkLab}
                    disabled={isLabRestricted}
                    onChange={(e) => setBulkLab(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    {(!isLabRestricted || userLabAccess === 'GENERAL') && <option value="GENERAL">General Lab</option>}
                    {(!isLabRestricted || userLabAccess === 'PENICILLIN') && <option value="PENICILLIN">Penicillin Lab</option>}
                    {(!isLabRestricted || userLabAccess === 'CEPHALOSPORIN') && <option value="CEPHALOSPORIN">Cephalosporin Lab</option>}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Document Category</label>
                  <select
                    value={bulkDocType}
                    onChange={(e) => setBulkDocType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white font-semibold"
                  >
                    <option value="CALC_SHEET">Master Calculation Sheets (.xlsx)</option>
                    <option value="ATM">Master ATM (STP / Method)</option>
                    <option value="Specification">Finished Product Specification</option>
                    <option value="COA Format">COA Format</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Select Files (Filename becomes Product Title automatically)
                </label>
                <input
                  type="file"
                  multiple
                  onChange={(e) => setBulkFiles(Array.from(e.target.files || []))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
                {bulkFiles.length > 0 && (
                  <p className="text-[11px] text-teal-700 font-semibold mt-1">
                    {bulkFiles.length} file(s) selected for upload.
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setBulkModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 font-semibold cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  disabled={isBulkUploading || bulkFiles.length === 0}
                  onClick={async () => {
                    setIsBulkUploading(true);
                    setBulkResultMsg(null);
                    try {
                      const fd = new FormData();
                      fd.append('laboratory', bulkLab);
                      fd.append('docType', bulkDocType);
                      for (const f of bulkFiles) fd.append('files', f);
                      const res = await productService.bulkUpload(fd);
                      setBulkResultMsg(`Successfully uploaded ${res.uploadedCount || bulkFiles.length} master document(s).`);
                      setBulkFiles([]);
                      queryClient.invalidateQueries({ queryKey: ['products'] });
                      queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
                    } catch (err: any) {
                      alert(err?.message || 'Bulk upload failed.');
                    } finally {
                      setIsBulkUploading(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-bold cursor-pointer"
                >
                  {isBulkUploading ? 'Uploading...' : `Upload ${bulkFiles.length || ''} File(s)`}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </RoleRouteGuard>
  );
}

export default function DocumentationManagerPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-xs text-slate-500">
          Loading Documentation Manager...
        </div>
      }
    >
      <DocumentationManagerContent />
    </Suspense>
  );
}

