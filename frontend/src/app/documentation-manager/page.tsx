'use client';

import React, { useState, useMemo, useRef, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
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
  FlaskConical,
  Microscope,
  ShieldAlert,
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
  const [selectedMasterProductId, setSelectedMasterProductId] = useState<string>('');
  const [docProductMode, setDocProductMode] = useState<'API' | 'FORMULATION' | 'CUSTOM'>('API');
  const [masterDropdownOpen, setMasterDropdownOpen] = useState<boolean>(false);
  const [masterSearchText, setMasterSearchText] = useState<string>('');
  const [debouncedMasterSearch, setDebouncedMasterSearch] = useState<string>('');
  const masterDropdownRef = useRef<HTMLDivElement>(null);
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
  const [bulkResultMsg, setBulkResultMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [withdrawingDocId, setWithdrawingDocId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const resetUploadForm = () => {
    setProductInput('');
    setSelectedProductId('');
    setSelectedMasterProductId('');
    setDocProductMode('API');
    setMasterDropdownOpen(false);
    setMasterSearchText('');
    setDebouncedMasterSearch('');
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
  const [productCategoryFilter, setProductCategoryFilter] = useState<'ALL' | 'API' | 'FORMULATION' | 'CUSTOM'>('ALL');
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

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedMasterSearch(masterSearchText.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [masterSearchText]);

  // Master Product Catalog (filtered by API | FORMULATION + debounced server search)
  const { data: masterCatalogRes, isLoading: isMasterCatalogLoading } = useQuery({
    queryKey: ['master-catalog-products', docProductMode, debouncedMasterSearch],
    queryFn: () => {
      const qs = new URLSearchParams({ category: docProductMode });
      if (debouncedMasterSearch) qs.set('search', debouncedMasterSearch);
      return api.get<{
        data: Array<{
          id: string;
          name: string;
          category: string;
          eNumber?: string | null;
          specification?: string | null;
        }>;
      }>(`/products?${qs.toString()}`);
    },
    enabled: uploadModalOpen && docProductMode !== 'CUSTOM',
    staleTime: 30000,
  });

  const filteredMasterCatalog = useMemo(() => {
    const items = masterCatalogRes?.data || [];
    const q = masterSearchText.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        (item.eNumber && item.eNumber.toLowerCase().includes(q)) ||
        (item.eNumber && `${item.eNumber} - ${item.name}`.toLowerCase().includes(q))
    );
  }, [masterCatalogRes, masterSearchText]);

  useEffect(() => {
    if (!masterDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (masterDropdownRef.current && !masterDropdownRef.current.contains(e.target as Node)) {
        setMasterDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [masterDropdownOpen]);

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
      productCategoryFilter,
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
          productCategory: productCategoryFilter,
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
        formData.append('productCategory', docProductMode);
        if (docProductMode !== 'CUSTOM' && selectedMasterProductId) {
          formData.append('masterCatalogProductId', selectedMasterProductId);
        }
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
        formData.append('productCategory', docProductMode);
        if (docProductMode !== 'CUSTOM' && selectedMasterProductId) {
          formData.append('masterCatalogProductId', selectedMasterProductId);
        }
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
      allowedRoles={['SUPER_ADMIN', 'ADMIN', 'HOD', 'MANAGER', 'QC_MANAGER' as any, 'DOCUMENTATION_MANAGER', 'DATA_ENTRY_OPERATOR']}
      moduleName="Product Documentation Repository"
    >
      <div className="space-y-2.5 w-full max-w-full min-w-0 pb-6">
        {/* 1. Compact Header with Tab Switcher */}
        <div className="bg-white px-3 py-2 sm:px-3.5 sm:py-2.5 rounded-xl border border-slate-200/90 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs shadow-blue-500/20">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-slate-900 truncate leading-tight">
                Documentation Manager
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => router.replace('/documentation-manager?tab=master-files', { scroll: false })}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'master-files'
                  ? 'bg-gradient-to-r from-[#0B3D91] to-[#0066FF] border-[#0052CC] text-white shadow-xs'
                  : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700 hover:border-blue-300'
              )}
            >
              <Folder className="w-3.5 h-3.5 shrink-0" />
              <span>Product Master Files</span>
            </button>
            <button
              type="button"
              onClick={() => router.replace('/documentation-manager?tab=approvals', { scroll: false })}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer whitespace-nowrap',
                activeTab === 'approvals'
                  ? 'bg-gradient-to-r from-[#0B3D91] to-[#0066FF] border-[#0052CC] text-white shadow-xs'
                  : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700 hover:border-blue-300'
              )}
            >
              <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
              <span>Approval &amp; Deletion Requests</span>
              {stats.pendingDeletions > 0 && (
                <span
                  className={cn(
                    'text-[10px] px-1.5 py-0.2 rounded-full font-mono',
                    activeTab === 'approvals'
                      ? 'bg-white/20 text-white'
                      : 'bg-amber-100 text-amber-800'
                  )}
                >
                  {stats.pendingDeletions}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 2. Compact 4-Column Summary Metrics Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 truncate">Total Products</p>
              <p className="text-base sm:text-lg font-extrabold text-slate-900 leading-tight">{stats.totalProducts}</p>
            </div>
            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
          </div>

          <div className="bg-white px-3 py-2 rounded-xl border border-slate-200/90 shadow-2xs flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-teal-700 truncate">Attached Files</p>
              <p className="text-base sm:text-lg font-extrabold text-teal-900 leading-tight">{stats.totalAttachedFiles}</p>
            </div>
            <div className="w-7 h-7 rounded-lg bg-teal-50 border border-teal-200/70 flex items-center justify-center text-teal-600 shrink-0">
              <FileCheck2 className="w-3.5 h-3.5" />
            </div>
          </div>

          <button
            type="button"
            onClick={() => router.replace('/documentation-manager?tab=approvals', { scroll: false })}
            className="bg-white px-3 py-2 rounded-xl border border-slate-200/90 hover:border-amber-300 shadow-2xs flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-amber-700 truncate">Pending Approvals</p>
              <p className="text-base sm:text-lg font-extrabold text-amber-900 leading-tight">{stats.pendingDeletions}</p>
            </div>
            <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200/70 flex items-center justify-center text-amber-600 shrink-0">
              <AlertCircle className="w-3.5 h-3.5" />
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
              'bg-white px-3 py-2 rounded-xl border shadow-2xs flex items-center justify-between gap-2 text-left transition-all cursor-pointer',
              recentlyUpdatedOnly
                ? 'border-blue-500 ring-1 ring-blue-500/20 bg-blue-50/40'
                : 'border-slate-200/90 hover:border-blue-300'
            )}
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-blue-700 truncate">
                {recentlyUpdatedOnly ? 'Updated (7d • Active)' : 'Recently Updated (7d)'}
              </p>
              <p className="text-base sm:text-lg font-extrabold text-blue-900 leading-tight">{stats.recentlyUpdated}</p>
            </div>
            <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </button>
        </div>

        {/* TAB 1: Product Master Files */}
        {activeTab === 'master-files' && (
          <div className="w-full">
            <div className="w-full bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3 sm:p-3.5 space-y-2.5">
              {/* Product Category Filter Tabs (All | API | Formulation | Custom) */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 border border-slate-200/80">
                  {([
                    { key: 'ALL', label: 'All' },
                    { key: 'API', label: 'API' },
                    { key: 'FORMULATION', label: 'Formulation' },
                    { key: 'CUSTOM', label: 'Custom' },
                  ] as const).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setProductCategoryFilter(tab.key);
                        setCurrentPage(1);
                      }}
                      className={cn(
                        'px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer',
                        productCategoryFilter === tab.key
                          ? 'bg-white text-navy-950 shadow-2xs border border-slate-200/80'
                          : 'text-slate-600 hover:text-slate-900'
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Compact Search & Upload Actions Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                  <select
                    aria-label="Search by"
                    value={searchBy}
                    onChange={(e) => {
                      setSearchBy(e.target.value as 'ALL' | 'NAME' | 'DOC_NUMBER' | 'VERSION');
                      setCurrentPage(1);
                    }}
                    className="h-8 text-[11px] rounded-lg border border-slate-200 bg-slate-50 px-2.5 font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
                  >
                    <option value="ALL">Search: All</option>
                    <option value="NAME">Product Name</option>
                    <option value="DOC_NUMBER">Doc #</option>
                    <option value="VERSION">Version</option>
                  </select>
                  <div className="relative flex-1 min-w-[180px] max-w-xs">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                      placeholder="Search Name, Doc #, or Version..."
                      className="w-full h-8 text-[11px] rounded-lg border border-slate-200 pl-8 pr-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <select
                      value={docTypeFilter}
                      onChange={(e) => {
                        setDocTypeFilter(e.target.value);
                        setCurrentPage(1);
                      }}
                      aria-label="Document Category Filter"
                      className="h-8 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg px-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500/20 cursor-pointer"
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

                {canUploadDocs && (
                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkFiles([]);
                        setBulkResultMsg(null);
                        setBulkLab(isLabRestricted ? userLabAccess : 'GENERAL');
                        setBulkModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>Bulk Upload</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusMessage(null);
                        resetUploadForm();
                        setUploadModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-semibold shadow-2xs transition-colors cursor-pointer"
                    >
                      <span>+ Upload Document</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Laboratory Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  {
                    key: 'ALL',
                    name: 'All Labs',
                    count: labCounts.ALL,
                    icon: Layers,
                  },
                  {
                    key: 'GENERAL',
                    name: 'General Lab',
                    count: labCounts.GENERAL,
                    icon: FlaskConical,
                  },
                  {
                    key: 'PENICILLIN',
                    name: 'Penicillin Lab',
                    count: labCounts.PENICILLIN,
                    icon: Microscope,
                  },
                  {
                    key: 'CEPHALOSPORIN',
                    name: 'Cephalosporin Lab',
                    count: labCounts.CEPHALOSPORIN,
                    icon: ShieldAlert,
                  },
                ]
                  .filter((tab) => !isLabRestricted || tab.key === userLabAccess)
                  .map((tab) => {
                  const isActive = labFilter === tab.key;
                  const TabIcon = tab.icon;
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
                        'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition-all border cursor-pointer',
                        isActive
                          ? 'bg-gradient-to-r from-[#0B3D91] to-[#0066FF] border-[#0052CC] text-white shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900 hover:border-blue-300'
                      )}
                    >
                      <TabIcon className={cn('w-3.5 h-3.5 shrink-0', isActive ? 'text-white' : 'text-slate-500')} />
                      <span>{tab.name}</span>
                      <span
                        className={cn(
                          'text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold',
                          isActive ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                        )}
                      >
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Table */}
              {(isLoading || catalogLoading) && products.length === 0 ? (
                <div className="py-12 text-center text-slate-400 text-xs">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                  Loading commercial products catalog...
                </div>
              ) : isCatalogError && products.length === 0 ? (
                <div className="py-10 text-center text-rose-700 text-xs space-y-2">
                  <AlertCircle className="w-6 h-6 mx-auto text-rose-500" />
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
                <div className="py-12 text-center text-slate-400 text-xs">
                  <FileText className="w-7 h-7 mx-auto mb-2 text-slate-300" />
                  No matching products found.
                </div>
              ) : (
                <div className="w-full overflow-x-auto rounded-lg border border-slate-200/80">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-100/85 text-slate-700 font-bold select-none">
                        <th className="py-2 px-2.5">Product Name</th>
                        <th className="py-2 px-2.5">Laboratory</th>
                        <th className="py-2 px-2.5">Latest Document</th>
                        <th className="py-2 px-2.5">Upload Date</th>
                        <th className="py-2 px-2.5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {paginatedProducts.map((p) => {
                        const activeDocs = p.documents || [];
                        const count = p.totalDocuments ?? activeDocs.length;
                        const primaryDoc = activeDocs[0] || p.currentDocument;
                        const uploadDate = primaryDoc?.createdAt || p.createdAt;
                        const formatted = formatDateTime(uploadDate);
                        const labRaw = (p.laboratory || 'GENERAL').toUpperCase();
                        const labDisplay =
                          labRaw === 'PENICILLIN'
                            ? 'Penicillin Lab'
                            : labRaw === 'CEPHALOSPORIN'
                            ? 'Cephalosporin Lab'
                            : 'General Lab';

                        return (
                          <tr
                            key={p.id}
                            onClick={() => {
                              setSelectedFolderProduct(p);
                              setFolderModalOpen(true);
                            }}
                            className={cn(
                              'odd:bg-white even:bg-slate-100/55 hover:bg-blue-50/60 transition-colors cursor-pointer group',
                              selectedProductId === p.id && 'bg-blue-50/70'
                            )}
                          >
                            {/* Product Name */}
                            <td className="py-2 px-2.5">
                              <div className="font-semibold text-slate-900 capitalize">
                                {(p.brandName || '').toLowerCase()}
                              </div>
                            </td>

                            {/* Laboratory */}
                            <td className="py-2 px-2.5 whitespace-nowrap">
                              <span
                                className={cn(
                                  'text-[10px] font-semibold px-2 py-0.5 rounded-full border',
                                  labRaw === 'GENERAL'
                                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                                    : labRaw === 'PENICILLIN'
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : 'bg-purple-50 text-purple-700 border-purple-200'
                                )}
                              >
                                {labDisplay}
                              </span>
                            </td>

                            {/* Latest Document */}
                            <td className="py-2 px-2.5">
                              {activeDocs.length > 0 ? (
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className="max-w-[180px] sm:max-w-[240px] truncate font-medium text-slate-900"
                                    title={activeDocs[0].fileName}
                                  >
                                    {activeDocs[0].fileName}
                                  </span>
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold whitespace-nowrap">
                                    {activeDocs[0].documentNumber || 'N/A'}
                                  </span>
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold whitespace-nowrap">
                                    {activeDocs[0].versionNumber || `v${activeDocs[0].version || 1}.0`}
                                  </span>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic">
                                  No document uploaded
                                </span>
                              )}
                            </td>

                            {/* Upload Date & Time */}
                            <td className="py-2 px-2.5 whitespace-nowrap">
                              {uploadDate ? (
                                <span className="font-mono text-[11px] text-slate-600">
                                  {formatted.date}{formatted.time ? ` ${formatted.time}` : ''}
                                </span>
                              ) : (
                                <span className="text-slate-300 font-mono">—</span>
                              )}
                            </td>

                            {/* Actions */}
                            <td className="py-2 px-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFolderProduct(p);
                                  setFolderModalOpen(true);
                                }}
                                title="Open Product Documents Folder"
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-blue-600 hover:border-blue-600 hover:text-white text-slate-700 text-[11px] font-semibold shadow-2xs transition-colors cursor-pointer group/btn"
                              >
                                <Folder className="w-3.5 h-3.5 text-blue-600 group-hover/btn:text-white transition-colors" />
                                <span>Folder</span>
                                {count > 0 && (
                                  <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 text-blue-800 group-hover/btn:bg-white/20 group-hover/btn:text-white font-mono">
                                    {count}
                                  </span>
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>

                  {/* Pagination Controls */}
                  {totalFilteredProducts > 0 && (
                    <div className="p-2 border-t border-slate-100 bg-white">
                      <TablePagination
                        page={safeCurrentPage}
                        limit={ITEMS_PER_PAGE}
                        total={totalFilteredProducts}
                        totalPages={totalPages}
                        onPageChange={setCurrentPage}
                        itemLabel="products"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: Approval & Deletion Requests */}
        {activeTab === 'approvals' && (
          <div className="w-full bg-white rounded-xl border border-slate-200/90 shadow-2xs p-3 sm:p-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2">
              <h2 className="font-bold text-slate-900 text-xs sm:text-sm">
                Approval &amp; Deletion Requests
              </h2>
              <button
                type="button"
                disabled={isRefreshing}
                onClick={handleRefresh}
                className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer w-fit disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <RefreshCw className={cn('w-3.5 h-3.5', isRefreshing && 'animate-spin')} />
                <span>{isRefreshing ? 'Refreshing...' : 'Refresh'}</span>
              </button>
            </div>

            {statusMessage && (
              <div
                className={cn(
                  'p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2',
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
              <div className="py-10 text-center text-xs text-slate-500">
                Loading approval and deletion requests...
              </div>
            ) : deletionRequests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 py-10 px-4 text-center">
                <ShieldCheck className="w-7 h-7 text-slate-400 mx-auto mb-2" />
                <p className="text-xs sm:text-sm font-semibold text-slate-700">No Pending Deletion or Approval Requests</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Document deletion requests submitted from Product Master Files will appear here for review.
                </p>
              </div>
            ) : (
              <div className="w-full overflow-x-auto rounded-lg border border-slate-200/80">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100/85 border-b border-slate-200 font-bold text-slate-700 whitespace-nowrap select-none">
                      <th className="py-2 px-2.5">Document</th>
                      <th className="py-2 px-2.5">Product</th>
                      <th className="py-2 px-2.5">Laboratory</th>
                      <th className="py-2 px-2.5">Doc # &amp; Version</th>
                      <th className="py-2 px-2.5">Requested By</th>
                      <th className="py-2 px-2.5">Status</th>
                      <th className="py-2 px-2.5 text-right">Actions</th>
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
                      const statusLabel = (doc.deleteStatus || (doc.deleteRequested ? 'PENDING' : 'UPDATED'))
                        .toLowerCase()
                        .replace(/\b\w/g, (c: string) => c.toUpperCase());

                      return (
                        <tr
                          key={doc.id}
                          className="odd:bg-white even:bg-slate-100/55 hover:bg-blue-50/60 transition-colors"
                        >
                          <td className="py-2 px-2.5 font-semibold text-slate-900 max-w-[200px]">
                            <span className="block truncate" title={doc.fileName || doc.title || ''}>
                              {doc.fileName || doc.title}
                            </span>
                            {doc.deleteReason && (
                              <span className="block text-[10px] font-normal text-slate-500 truncate" title={doc.deleteReason}>
                                Reason: {doc.deleteReason}
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 text-slate-700 font-medium max-w-[160px]">
                            <span
                              className="block truncate"
                              title={doc.productName || doc.product?.brandName || doc.productId || ''}
                            >
                              {doc.productName || doc.product?.brandName || doc.productId}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 whitespace-nowrap">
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
                          <td className="py-2 px-2.5 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <span
                                className="inline-block max-w-[120px] truncate px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold"
                                title={`Doc #: ${doc.documentNumber || 'N/A'}`}
                              >
                                {doc.documentNumber || 'N/A'}
                              </span>
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200 text-[10px] font-semibold">
                                {doc.versionNumber || `v${doc.version || 1}.0`}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-2.5 text-slate-600 whitespace-nowrap">
                            <div className="font-medium text-slate-800">{doc.deleteRequestedByName || '—'}</div>
                            <div className="text-[10px] text-slate-400">
                              {reqDt.date}{reqDt.time ? ` ${reqDt.time}` : ''}
                            </div>
                          </td>
                          <td className="py-2 px-2.5 whitespace-nowrap">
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
                              {statusLabel}
                            </span>
                          </td>
                          <td className="py-2 px-2.5 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => window.open(productService.getDocumentViewUrl(doc.id), '_blank', 'noopener,noreferrer')}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold border border-slate-200 bg-white hover:bg-blue-600 hover:border-blue-600 hover:text-white text-slate-700 cursor-pointer transition-colors"
                                title="Preview Document"
                              >
                                <Eye className="w-3 h-3" />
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
                                    className="rounded-lg px-2 py-1 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await productService.rejectDeletion(doc.id, 'Rejected during review');
                                      queryClient.invalidateQueries({ queryKey: ['doc-deletion-requests'] });
                                    }}
                                    className="rounded-lg px-2 py-1 text-[10px] font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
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
                                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-semibold border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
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
              {/* Step 1: Category-Filtered Master Product Selector (API | Formulation | Custom) */}
              <div ref={masterDropdownRef} className="relative">
                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                  <label className="block text-xs font-semibold text-slate-700">
                    1. Select Product <span className="text-rose-500">*</span>
                  </label>
                  <div className="inline-flex rounded-lg bg-slate-100 p-0.5 border border-slate-200">
                    {(['API', 'FORMULATION', 'CUSTOM'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setDocProductMode(mode);
                          setMasterDropdownOpen(mode !== 'CUSTOM');
                          setSelectedMasterProductId('');
                          setSelectedProductId('');
                          setProductInput('');
                          setMasterSearchText('');
                          setDebouncedMasterSearch('');
                        }}
                        className={cn(
                          'px-2.5 py-0.5 rounded-md text-[10px] font-bold transition-all cursor-pointer',
                          docProductMode === mode
                            ? 'bg-white text-navy-950 shadow-2xs border border-slate-200/80'
                            : 'text-slate-600 hover:text-slate-900'
                        )}
                      >
                        {mode === 'API' ? 'API' : mode === 'FORMULATION' ? 'Formulation' : 'Custom'}
                      </button>
                    ))}
                  </div>
                </div>

                {docProductMode === 'CUSTOM' ? (
                  <input
                    ref={productInputRef}
                    type="text"
                    name="lims_manual_entry_1"
                    autoComplete="new-password"
                    aria-autocomplete="none"
                    value={productInput}
                    onChange={(e) => {
                      handleProductInputChange(e.target.value);
                      if (e.target.value.trim()) {
                        setFormErrors((prev) => ({ ...prev, productInput: '' }));
                      }
                    }}
                    placeholder="Enter custom product name..."
                    className={cn(
                      'w-full text-xs rounded-lg border py-2 px-3 focus:outline-none focus:ring-2 bg-white text-slate-900 font-medium',
                      formErrors.productInput
                        ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                        : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                    )}
                  />
                ) : (
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={productInputRef}
                      type="text"
                      autoComplete="off"
                      value={masterDropdownOpen ? masterSearchText : productInput || masterSearchText}
                      onFocus={() => setMasterDropdownOpen(true)}
                      onChange={(e) => {
                        setMasterSearchText(e.target.value);
                        setMasterDropdownOpen(true);
                        if (!e.target.value.trim()) {
                          setSelectedMasterProductId('');
                          setSelectedProductId('');
                          setProductInput('');
                        }
                      }}
                      placeholder="Search Master Product by Name or E. Number..."
                      className={cn(
                        'w-full text-xs rounded-lg border py-2 pl-8 pr-3 focus:outline-none focus:ring-2 bg-white text-slate-900 font-medium',
                        formErrors.productInput
                          ? 'border-red-500 focus:ring-red-500 focus:border-red-500'
                          : 'border-slate-300 focus:ring-teal-500 focus:border-teal-500'
                      )}
                    />
                    {masterDropdownOpen && (
                      <div className="absolute z-50 mt-1 w-full max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl divide-y divide-slate-100">
                        {isMasterCatalogLoading ? (
                          <div className="px-3 py-3 text-xs text-slate-500">
                            Loading Master Products...
                          </div>
                        ) : filteredMasterCatalog.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-slate-500">
                            No matching master products found.
                          </div>
                        ) : (
                          filteredMasterCatalog.map((item) => {
                            const isForm = item.category === 'FORMULATION';
                            const label =
                              isForm && item.eNumber
                                ? `${item.eNumber} - ${item.name}${item.specification ? ` (${item.specification})` : ''}`
                                : item.name;
                            const isSel = selectedMasterProductId === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setSelectedMasterProductId(item.id);
                                  handleProductInputChange(item.name);
                                  setMasterSearchText(label);
                                  setMasterDropdownOpen(false);
                                  setFormErrors((prev) => ({ ...prev, productInput: '' }));
                                }}
                                className={cn(
                                  'w-full text-left px-3 py-2 text-xs hover:bg-teal-50 transition-colors cursor-pointer flex items-center justify-between gap-2',
                                  isSel && 'bg-teal-50 font-bold text-teal-900'
                                )}
                              >
                                <span className="truncate">{label}</span>
                                {isSel && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600 shrink-0" />}
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}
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

              {/* Multi-File Master Calculation Sheets (Excel / Word) */}
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <label className="block text-xs font-bold text-emerald-950">
                      6. Attach Master Calculation Sheets (Excel / Word) — Multiple Files Allowed
                    </label>
                    <p className="text-[11px] text-emerald-700">
                      Select Excel (.xlsx, .xlsm, .xls) or Word (.docx, .doc) sheets under this product (auto-cloned per sample)
                    </p>
                  </div>
                  <input
                    ref={calcFilesInputRef}
                    type="file"
                    multiple
                    accept=".xlsx,.xlsm,.xls,.docx,.doc"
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
                    + Add Excel / Word Sheets
                  </button>
                </div>

                {selectedCalcFiles.length > 0 && (
                  <div className="max-h-32 overflow-y-auto space-y-1 pt-1">
                    {selectedCalcFiles.map((cf, idx) => {
                      const isWord = /\.(docx?|DOCX?)$/.test(cf.name);
                      return (
                        <div
                          key={`${cf.name}-${idx}`}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn(
                                'text-[10px] font-bold px-1.5 py-0.5 rounded border shrink-0',
                                isWord
                                  ? 'bg-blue-50 text-blue-700 border-blue-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              )}
                            >
                              {isWord ? 'Word' : 'Excel'}
                            </span>
                            <span className="font-medium text-slate-800 truncate">
                              {idx + 1}. {cf.name} ({(cf.size / 1024).toFixed(1)} KB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedCalcFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            title="Remove sheet"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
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
                <div
                  className={cn(
                    'p-3 rounded-xl border font-semibold',
                    bulkResultMsg.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  )}
                >
                  {bulkResultMsg.text}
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
                    <option value="CALC_SHEET">Master Calculation Sheets (Excel / Word)</option>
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
                  accept={
                    bulkDocType === 'CALC_SHEET'
                      ? '.xlsx,.xlsm,.xls,.docx,.doc'
                      : '*/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,image/*'
                  }
                  onChange={(e) => setBulkFiles(Array.from(e.target.files || []))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                />
                {bulkDocType === 'CALC_SHEET' && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    Both Excel (.xlsx, .xlsm, .xls) and Word (.docx, .doc) calculation sheets are supported.
                  </p>
                )}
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
                      setBulkResultMsg({
                        type: 'success',
                        text: `Successfully uploaded ${res.uploadedCount || bulkFiles.length} master document(s).`,
                      });
                      setBulkFiles([]);
                      queryClient.invalidateQueries({ queryKey: ['products'] });
                      queryClient.invalidateQueries({ queryKey: ['products-paginated'] });
                    } catch (err: any) {
                      setBulkResultMsg({
                        type: 'error',
                        text: err?.message || 'Bulk upload failed.',
                      });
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

