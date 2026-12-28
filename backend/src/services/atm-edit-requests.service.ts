import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';
import { productsService } from './products.service';

export function isAtmDocument(doc: { docType?: string | null; category?: string | null }): boolean {
  const dt = (doc.docType || '').trim().toUpperCase();
  const cat = (doc.category || '').trim().toUpperCase();
  return dt === 'ATM' || cat === 'ATM' || cat.includes('MASTER ATM') || cat.includes('ATM (');
}

function normalizeRole(role?: string | null): string {
  return String(role || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
}

export class AtmEditRequestsService {
  async getEditStatus(documentId: string, user: any) {
    const doc = await prisma.productDocument.findUnique({
      where: { id: documentId },
      select: { id: true, docType: true, category: true, fileName: true, productName: true },
    });
    if (!doc) throw new AppError('Document not found', 404);

    const role = normalizeRole(user?.role);
    const isAtm = isAtmDocument(doc);
    const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN';
    const isDocManager = role === 'DOCUMENTATION_MANAGER';

    const activeRequest = isDocManager
      ? await prisma.atmEditRequest.findFirst({
          where: {
            documentId,
            requestedBy: user.id,
            status: { in: ['PENDING', 'APPROVED', 'REJECTED'] },
          },
          orderBy: { createdAt: 'desc' },
        })
      : null;

    return {
      documentId,
      isAtm,
      canDirectEdit: isSuperAdmin,
      canRequestEdit: isDocManager && isAtm,
      hasApprovedEdit: isSuperAdmin || (isDocManager && activeRequest?.status === 'APPROVED'),
      activeRequest,
    };
  }

  async requestEdit(documentId: string, reason: string, user: any) {
    const role = normalizeRole(user?.role);
    if (role !== 'DOCUMENTATION_MANAGER' && role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      throw new AppError('Only Documentation Manager can request ATM edit access.', 403);
    }

    const cleanReason = String(reason || '').trim();
    if (!cleanReason) {
      throw new AppError('A reason for editing the ATM file is required.', 400);
    }

    const doc = await prisma.productDocument.findUnique({
      where: { id: documentId },
      select: { id: true, fileName: true, title: true, productName: true, docType: true, category: true },
    });
    if (!doc) throw new AppError('ATM document not found', 404);
    if (!isAtmDocument(doc)) {
      throw new AppError('Edit approval requests apply only to ATM documents.', 400);
    }

    const existing = await prisma.atmEditRequest.findFirst({
      where: {
        documentId,
        requestedBy: user.id,
        status: { in: ['PENDING', 'APPROVED'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      if (existing.status === 'PENDING') {
        throw new AppError('An edit request for this ATM is already pending Super Admin approval.', 400);
      }
      return existing;
    }

    const created = await prisma.atmEditRequest.create({
      data: {
        documentId,
        requestedBy: user.id,
        requestedByName: user.fullName || user.username || 'Documentation Manager',
        reason: cleanReason,
        status: 'PENDING',
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'ATM_EDIT_REQUESTED',
        entityType: 'ProductDocument',
        entityId: documentId,
        newValues: {
          requestId: created.id,
          fileName: doc.fileName,
          productName: doc.productName,
          reason: cleanReason,
          requestedBy: user.fullName || user.username,
        },
      },
    });

    return created;
  }

  async getPendingRequests() {
    return prisma.atmEditRequest.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'desc' },
      include: {
        document: {
          select: {
            id: true,
            fileName: true,
            title: true,
            productName: true,
            documentNumber: true,
            versionNumber: true,
            version: true,
            category: true,
            docType: true,
            product: {
              select: {
                id: true,
                laboratory: true,
                labName: true,
              },
            },
          },
        },
      },
    });
  }

  async approveRequest(requestId: string, user: any) {
    const role = normalizeRole(user?.role);
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      throw new AppError('Only Super Admin can approve ATM edit requests.', 403);
    }

    const reqRow = await prisma.atmEditRequest.findUnique({
      where: { id: requestId },
      include: { document: true },
    });
    if (!reqRow) throw new AppError('ATM edit request not found', 404);
    if (reqRow.status !== 'PENDING') {
      throw new AppError(`Request is already ${reqRow.status}.`, 400);
    }

    const updated = await prisma.atmEditRequest.update({
      where: { id: requestId },
      data: {
        status: 'APPROVED',
        reviewedBy: user.id,
        reviewedByName: user.fullName || user.username || 'Super Admin',
        reviewedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'ATM_EDIT_APPROVED',
        entityType: 'ProductDocument',
        entityId: reqRow.documentId,
        newValues: {
          requestId,
          fileName: reqRow.document?.fileName,
          productName: reqRow.document?.productName,
          requestedBy: reqRow.requestedByName,
          approvedBy: user.fullName || user.username,
        },
      },
    });

    return updated;
  }

  async rejectRequest(requestId: string, rejectionReason: string, user: any) {
    const role = normalizeRole(user?.role);
    if (role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      throw new AppError('Only Super Admin can reject ATM edit requests.', 403);
    }

    const reqRow = await prisma.atmEditRequest.findUnique({
      where: { id: requestId },
      include: { document: true },
    });
    if (!reqRow) throw new AppError('ATM edit request not found', 404);
    if (reqRow.status !== 'PENDING') {
      throw new AppError(`Request is already ${reqRow.status}.`, 400);
    }

    const cleanRejection = String(rejectionReason || 'Rejected by Super Admin').trim();
    const updated = await prisma.atmEditRequest.update({
      where: { id: requestId },
      data: {
        status: 'REJECTED',
        reviewedBy: user.id,
        reviewedByName: user.fullName || user.username || 'Super Admin',
        reviewedAt: new Date(),
        rejectionReason: cleanRejection,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'ATM_EDIT_REJECTED',
        entityType: 'ProductDocument',
        entityId: reqRow.documentId,
        newValues: {
          requestId,
          fileName: reqRow.document?.fileName,
          productName: reqRow.document?.productName,
          requestedBy: reqRow.requestedByName,
          rejectedBy: user.fullName || user.username,
          rejectionReason: cleanRejection,
        },
      },
    });

    return updated;
  }

  async replaceAtmDocument(
    documentId: string,
    file: Express.Multer.File,
    metadata: { documentNumber?: string; versionNumber?: string; versionNotes?: string },
    user: any
  ) {
    const doc = await prisma.productDocument.findUnique({
      where: { id: documentId },
      include: { product: true },
    });
    if (!doc) throw new AppError('ATM document not found', 404);
    if (!isAtmDocument(doc)) {
      throw new AppError('Target document is not an ATM file.', 400);
    }

    const role = normalizeRole(user?.role);
    const isSuperAdmin = role === 'SUPER_ADMIN' || role === 'ADMIN';
    const isDocManager = role === 'DOCUMENTATION_MANAGER';

    if (!isSuperAdmin && !isDocManager) {
      throw new AppError('Access denied: ATM files are strictly read-only for your role.', 403);
    }

    let approvedReq: any = null;
    if (isDocManager) {
      approvedReq = await prisma.atmEditRequest.findFirst({
        where: {
          documentId,
          requestedBy: user.id,
          status: 'APPROVED',
        },
        orderBy: { reviewedAt: 'desc' },
      });
      if (!approvedReq) {
        throw new AppError(
          'ATM files are strictly read-only. You must request and receive Super Admin approval before replacing this ATM.',
          403
        );
      }
    }

    const uploaded = await productsService.uploadDocument({
      productId: doc.productId,
      laboratory: doc.product?.laboratory,
      docType: 'ATM',
      category: doc.category,
      documentNumber: metadata.documentNumber?.trim() || doc.documentNumber || undefined,
      versionNumber: metadata.versionNumber?.trim() || undefined,
      versionNotes: metadata.versionNotes?.trim() || `Replaced ATM (${doc.fileName})`,
      title: doc.title,
      file,
      user,
      bypassAtmApprovalCheck: true,
    });

    if (approvedReq) {
      await prisma.atmEditRequest.update({
        where: { id: approvedReq.id },
        data: {
          status: 'COMPLETED',
          completedAt: new Date(),
        },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: 'ATM_EDIT_COMPLETED',
        entityType: 'ProductDocument',
        entityId: uploaded.id,
        newValues: {
          previousDocumentId: documentId,
          newDocumentId: uploaded.id,
          requestId: approvedReq?.id || null,
          fileName: uploaded.fileName,
          productName: doc.productName,
          updatedBy: user.fullName || user.username,
        },
      },
    });

    return {
      document: uploaded,
      relocked: Boolean(approvedReq),
      message: approvedReq
        ? 'ATM file updated successfully. Edit access is now completed and re-locked.'
        : 'ATM file updated by Super Admin.',
    };
  }
}

export const atmEditRequestsService = new AtmEditRequestsService();

