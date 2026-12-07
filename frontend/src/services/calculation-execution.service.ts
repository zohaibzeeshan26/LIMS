import { api } from '@/lib/api';

export interface CalculationExecutionRecord {
  id: string;
  sampleId: string;
  productId?: string | null;
  templateDocId?: string | null;
  laboratoryType: 'GENERAL' | 'PENICILLIN' | 'CEPHALOSPORIN';
  sheetsData: any;
  status: 'DRAFT' | 'SUBMITTED_FOR_CHECK' | 'PENDING_HOD_APPROVAL' | 'APPROVED';
  preparedById?: string | null;
  preparedByName?: string | null;
  preparedAt?: string | null;
  checkedById?: string | null;
  checkedByName?: string | null;
  checkedAt?: string | null;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  isLocked: boolean;
  remarks?: string | null;
  createdAt: string;
  updatedAt: string;
  sample?: any;
  product?: any;
}

export const calculationExecutionService = {
  getAll: (params?: {
    laboratory?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.laboratory) qs.append('laboratory', params.laboratory);
    if (params?.status) qs.append('status', params.status);
    if (params?.search) qs.append('search', params.search);
    if (params?.page) qs.append('page', String(params.page));
    if (params?.limit) qs.append('limit', String(params.limit));
    const q = qs.toString();
    return api.get<{
      data: CalculationExecutionRecord[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/calculation-executions${q ? `?${q}` : ''}`);
  },

  getBySample: (sampleId: string) =>
    api.get<{
      execution: CalculationExecutionRecord | null;
      sample: any;
      linkedProduct: any;
      linkedDocuments: any[];
      templateDoc: any;
    }>(`/calculation-executions/by-sample/${encodeURIComponent(sampleId)}`),

  saveDraft: (sampleId: string, sheetsData: any, remarks?: string) =>
    api.post<CalculationExecutionRecord>(
      `/calculation-executions/by-sample/${encodeURIComponent(sampleId)}/draft`,
      { sheetsData, remarks }
    ),

  submitExecution: (sampleId: string, sheetsData: any, remarks?: string) =>
    api.post<CalculationExecutionRecord>(
      `/calculation-executions/by-sample/${encodeURIComponent(sampleId)}/submit`,
      { sheetsData, remarks }
    ),

  checkVerify: (executionId: string) =>
    api.post<CalculationExecutionRecord>(
      `/calculation-executions/${encodeURIComponent(executionId)}/check`,
      {}
    ),

  approveExecution: (executionId: string) =>
    api.post<CalculationExecutionRecord>(
      `/calculation-executions/${encodeURIComponent(executionId)}/approve`,
      {}
    ),

  getLabDocuments: (params?: {
    laboratory?: string;
    search?: string;
    category?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.laboratory) qs.append('laboratory', params.laboratory);
    if (params?.search) qs.append('search', params.search);
    if (params?.category) qs.append('category', params.category);
    if (params?.page) qs.append('page', String(params.page));
    if (params?.limit) qs.append('limit', String(params.limit));
    const q = qs.toString();
    return api.get<{
      data: any[];
      meta: { total: number; page: number; limit: number; totalPages: number };
    }>(`/products/lab-documents${q ? `?${q}` : ''}`);
  },
};

