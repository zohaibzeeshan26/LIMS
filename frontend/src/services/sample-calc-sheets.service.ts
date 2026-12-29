import { api, getStoredToken } from '@/lib/api';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

export interface ParsedCell {
  address: string;
  row: number;
  col: number;
  value: string | number | boolean | null;
  formula?: string;
  numFmt?: string;
  locked: boolean;
  isFormula: boolean;
  bold?: boolean;
  italic?: boolean;
  align?: string;
  bgColor?: string;
  textColor?: string;
  rowSpan?: number;
  colSpan?: number;
  hiddenByMerge?: boolean;
}

export interface ParsedWorksheet {
  name: string;
  protected: boolean;
  rowCount: number;
  colCount: number;
  colWidths: number[];
  cells: ParsedCell[][];
}

export interface ParsedWorkbookPayload {
  fileType?: 'excel' | 'word';
  readOnlyWorkbook?: boolean;
  fileName?: string;
  wordHtml?: string;
  wordDoc?: any;
  cellValues?: Record<string, string>;
  sheets: ParsedWorksheet[];
}

export interface SampleCalcSheetSummary {
  id: string;
  sampleId: string;
  masterDocumentId: string;
  productId: string | null;
  testTitle: string;
  sheetOrder: number;
  fileName?: string;
  originalFileName?: string;
  sampleFilePath: string;
  status: 'PENDING' | 'IN_PROGRESS' | 'SUBMITTED' | 'CHECKED' | 'APPROVED' | string;
  isLocked?: boolean;
  preparedById?: string | null;
  preparedByName?: string | null;
  preparedAt?: string | null;
  checkedById?: string | null;
  checkedByName?: string | null;
  checkedAt?: string | null;
  approvedById?: string | null;
  approvedByName?: string | null;
  approvedAt?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface SampleWorkspaceResponse {
  sample: {
    id: string;
    sampleCode: string;
    materialName: string;
    nomenclature?: string;
    lotNumber?: string;
    laboratoryType: string;
    status: string;
    productId?: string | null;
    assignedTo?: { id: string; fullName: string; employeeId?: string } | null;
  };
  linkedProduct: {
    id: string;
    brandName: string;
    genericName?: string;
    atmCode?: string;
    laboratory: string;
  } | null;
  masterAtm: {
    id: string;
    title: string;
    fileName: string;
    documentNumber?: string | null;
    versionNumber?: string | null;
    mimeType?: string | null;
  } | null;
  masterAtms?: Array<{
    id: string;
    title: string;
    fileName: string;
    documentNumber?: string | null;
    versionNumber?: string | null;
    mimeType?: string | null;
  }>;
  sheets: SampleCalcSheetSummary[];
}

export interface SheetUpdateItem {
  sheetName: string;
  address: string;
  value: string | number | null;
}

export const sampleCalcSheetsService = {
  getWorkspace: (sampleId: string) =>
    api.get<SampleWorkspaceResponse>(`/sample-calc-sheets/sample/${sampleId}/workspace`),

  getSheetWorkbook: (sheetId: string) =>
    api.get<{ sheet: SampleCalcSheetSummary; workbook: ParsedWorkbookPayload }>(
      `/sample-calc-sheets/sheet/${sheetId}/workbook`
    ),

  getSheetFileUrl: (sheetId: string) => {
    const token = getStoredToken();
    return `${API_BASE}/sample-calc-sheets/sheet/${sheetId}/file${token ? `?token=${encodeURIComponent(token)}` : ''}`;
  },

  uploadSheetFile: (sheetId: string, formData: FormData) =>
    api.upload<SampleCalcSheetSummary>(`/sample-calc-sheets/sheet/${sheetId}/upload`, formData),

  saveDraft: (sheetId: string, updates: SheetUpdateItem[]) =>
    api.post<SampleCalcSheetSummary>(
      `/sample-calc-sheets/sheet/${sheetId}/draft`,
      { updates }
    ),

  submitSheet: (sheetId: string, updates?: SheetUpdateItem[]) =>
    api.post<SampleCalcSheetSummary>(
      `/sample-calc-sheets/sheet/${sheetId}/submit`,
      { updates }
    ),

  submitAll: (sampleId: string) =>
    api.post<{ updatedCount: number; preparedByName: string }>(
      `/sample-calc-sheets/sample/${sampleId}/submit-all`,
      {}
    ),

  getQueue: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.search) qs.set('search', params.search);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const q = qs.toString();
    return api.get<{ data: any[]; meta: { total: number; page: number; limit: number; totalPages: number } }>(
      `/sample-calc-sheets/queue${q ? `?${q}` : ''}`
    );
  },

  checkSample: (sampleId: string) =>
    api.post<{ updatedCount: number; checkedByName: string }>(
      `/sample-calc-sheets/sample/${sampleId}/check`,
      {}
    ),

  approveSample: (sampleId: string) =>
    api.post<{ updatedCount: number; approvedByName: string }>(
      `/sample-calc-sheets/sample/${sampleId}/approve`,
      {}
    ),

  uploadSampleCoa: (sampleId: string, formData: FormData) =>
    api.upload<{
      id: string;
      sampleCode?: string;
      coaFileName: string;
      coaMimeType?: string;
      coaUploadedAt?: string;
      coaUploadedByName?: string;
    }>(`/sample-calc-sheets/sample/${sampleId}/coa`, formData),

  getSampleCoaFileUrl: (sampleId: string, download: boolean = false) => {
    const token = getStoredToken();
    const qs = new URLSearchParams();
    if (download) qs.set('download', 'true');
    if (token) qs.set('token', token);
    return `${API_BASE}/sample-calc-sheets/sample/${sampleId}/coa?${qs.toString()}`;
  },
};
