import { api, getStoredToken } from '@/lib/api';
import { Product, ProductDocument } from '@/types/lims';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export interface PaginatedProductsResponse {
  data: Product[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts: {
    totalProducts: number;
    totalAttachedFiles: number;
    pendingDeletions: number;
    recentlyUpdated: number;
    labs: {
      ALL: number;
      GENERAL: number;
      PENICILLIN: number;
      CEPHALOSPORIN: number;
    };
  };
}

export interface PaginatedDocumentsResponse {
  data: ProductDocument[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ProductSearchResult {
  id: string;
  brandName: string;
  genericName: string;
  atmCode: string;
  laboratory: string;
}

export const productService = {
  getAll: () => api.get<Product[]>('/products'),

  getPaginated: (params: {
    page: number;
    limit?: number;
    search?: string;
    searchBy?: string;
    laboratory?: string;
    category?: string;
    productCategory?: string;
    fileType?: string;
    recentlyUpdated?: boolean;
    noCache?: boolean;
  }) => {
    const query = new URLSearchParams();
    query.set('page', String(params.page));
    query.set('limit', String(params.limit ?? 25));
    if (params.search?.trim()) query.set('search', params.search.trim());
    if (params.searchBy && params.searchBy !== 'ALL') query.set('searchBy', params.searchBy);
    if (params.laboratory && params.laboratory !== 'ALL') query.set('laboratory', params.laboratory);
    if (params.category && params.category !== 'ALL') query.set('category', params.category);
    if (params.productCategory && params.productCategory !== 'ALL') query.set('productCategory', params.productCategory);
    if (params.fileType && params.fileType !== 'ALL') query.set('fileType', params.fileType);
    if (params.recentlyUpdated) query.set('recentlyUpdated', 'true');
    if (params.noCache) query.set('_t', String(Date.now()));
    return api.get<PaginatedProductsResponse>(
      `/products?${query.toString()}`,
      params.noCache ? { cache: 'no-store' } : undefined
    );
  },

  search: (q: string, laboratory?: string, limit: number = 25) => {
    const query = new URLSearchParams();
    if (q.trim()) query.set('q', q.trim());
    if (laboratory && laboratory !== 'ALL') query.set('laboratory', laboratory);
    query.set('limit', String(limit));
    return api.get<ProductSearchResult[]>(`/products/search?${query.toString()}`);
  },

  getById: (id: string) => api.get<Product>(`/products/${id}`),

  getDocuments: (productId: string) =>
    api.get<ProductDocument[]>(`/products/${productId}/documents`),

  getDocumentsPaginated: (productId: string, page: number = 1, limit: number = 25) =>
    api.get<PaginatedDocumentsResponse>(
      `/products/${productId}/documents?page=${page}&limit=${limit}`
    ),

  getCurrentDocument: (productId: string) =>
    api.get<ProductDocument | null>(`/products/${productId}/current-document`),

  uploadDocument: (productId: string, formData: FormData) =>
    api.upload<ProductDocument>(`/products/${productId}/documents`, formData),

  bulkUpload: (formData: FormData) =>
    api.upload<{ success: boolean; uploadedCount: number; data: ProductDocument[] }>('/products/bulk-upload', formData),

  bulkUploadCalcSheets: (productId: string, formData: FormData) =>
    api.upload<{ success: boolean; message: string; data: ProductDocument[] }>(
      `/products/${productId}/calc-sheets/bulk`,
      formData
    ),

  getPendingDeletions: () =>
    api.get<ProductDocument[]>('/product-documents/pending/deletions'),

  getDeletionUpdates: (noCache: boolean = false) =>
    api.get<ProductDocument[]>(
      noCache
        ? `/product-documents/updates/deletions?_t=${Date.now()}`
        : '/product-documents/updates/deletions',
      noCache ? { cache: 'no-store' } : undefined
    ),

  approveDeletion: (documentId: string) =>
    api.post<{ success: boolean; message: string }>(`/product-documents/${documentId}/approve-deletion`),

  rejectDeletion: (documentId: string, reason?: string) =>
    api.post<{ success: boolean; message: string; document: ProductDocument }>(
      `/product-documents/${documentId}/reject-deletion`,
      { reason }
    ),

  withdrawDeletion: (documentId: string) =>
    api.patch<{ success: boolean; message: string; document: ProductDocument }>(
      `/product-documents/${documentId}/withdraw-delete`
    ),

  deleteDocument: (documentId: string, reason?: string) =>
    api.delete<{ success: boolean; message: string; pendingApproval?: boolean }>(
      `/product-documents/${documentId}`,
      reason
        ? {
            body: JSON.stringify({ reason }),
            headers: { 'Content-Type': 'application/json' },
          }
        : undefined
    ),

  deleteProduct: (productId: string) =>
    api.delete<{ success: boolean; message: string }>(`/products/${productId}`),

  getDocumentDownloadUrl: (documentId: string, download: boolean = true) => {
    const token = getStoredToken();
    const query = new URLSearchParams();
    if (download) query.append('download', 'true');
    if (token) query.append('token', token);
    return `${API_BASE}/product-documents/${documentId}/file?${query.toString()}`;
  },

  getDocumentViewUrl: (documentId: string) => {
    const token = getStoredToken();
    const query = new URLSearchParams();
    query.append('inline', 'true');
    if (token) query.append('token', token);
    return `${API_BASE}/product-documents/${documentId}/file?${query.toString()}`;
  },
};

