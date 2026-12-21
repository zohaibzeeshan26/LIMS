import { api } from '@/lib/api';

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
  sheets: ParsedWorksheet[];
}

export interface SampleCalcSheetSummary {
  id: string;
  sampleId: string;
  masterDocumentId: string;
  productId: string | null;
  testTitle: string;
  sheetOrder: number;
  fileName: string;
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
};
