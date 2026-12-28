import { api } from '@/lib/api';

export interface AtmEditRequestItem {
  id: string;
  documentId: string;
  requestedBy: string;
  requestedByName?: string | null;
  reason: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'COMPLETED';
  reviewedBy?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  completedAt?: string | null;
  createdAt: string;
  document?: {
    id: string;
    fileName: string;
    title: string;
    productName: string;
    documentNumber?: string | null;
    versionNumber?: string | null;
    version: number;
    category: string;
    docType?: string | null;
    product?: {
      id: string;
      laboratory: string;
      labName: string;
    };
  };
}

export interface AtmEditStatusResponse {
  documentId: string;
  isAtm: boolean;
  canDirectEdit: boolean;
  canRequestEdit: boolean;
  hasApprovedEdit: boolean;
  activeRequest: AtmEditRequestItem | null;
}

export const atmService = {
  getEditStatus: (documentId: string) =>
    api.get<AtmEditStatusResponse>(`/atm/${documentId}/edit-status`),

  requestEdit: (documentId: string, reason: string) =>
    api.post<AtmEditRequestItem>(`/atm/${documentId}/request-edit`, { reason }),

  getPendingRequests: () =>
    api.get<AtmEditRequestItem[]>('/atm/edit-requests/pending'),

  approveRequest: (requestId: string) =>
    api.post<AtmEditRequestItem>(`/atm/edit-requests/${requestId}/approve`, {}),

  rejectRequest: (requestId: string, reason: string) =>
    api.post<AtmEditRequestItem>(`/atm/edit-requests/${requestId}/reject`, { reason }),

  replaceAtmDocument: (documentId: string, formData: FormData) =>
    api.upload<{ document: any; relocked: boolean; message: string }>(
      `/atm/${documentId}/replace`,
      formData
    ),
};

