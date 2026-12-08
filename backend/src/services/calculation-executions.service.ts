import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';

function getUserAssignedLab(user?: any): 'GENERAL' | 'PENICILLIN' | 'CEPHALOSPORIN' | 'ALL' {
  if (!user) return 'ALL';
  const role = String(user.role || '').toUpperCase();
  if (
    role === 'ADMIN' ||
    role === 'SUPER_ADMIN' ||
    role === 'HOD' ||
    role === 'MANAGER' ||
    role === 'QC_MANAGER' ||
    role === 'DOCUMENTATION_MANAGER'
  ) {
    return 'ALL';
  }
  const raw = String(user.assignedLab || '').toUpperCase();
  if (role === 'DEPUTY_MANAGER') {
    if (raw.includes('PEN')) return 'PENICILLIN';
    if (raw.includes('CEPH') || raw.includes('SAF')) return 'CEPHALOSPORIN';
    if (raw.includes('GEN')) return 'GENERAL';
    return 'ALL';
  }
  if (raw.includes('PEN')) return 'PENICILLIN';
  if (raw.includes('CEPH') || raw.includes('SAF')) return 'CEPHALOSPORIN';
  return 'GENERAL';
}

function cleanDisplayName(fullName?: string, fallback = 'Staff'): string {
  return String(fullName || fallback)
    .replace(/\s*\([^)]*\)/g, '')
    .trim() || fallback;
}

export class CalculationExecutionsService {
  private async resolveSampleAndProduct(sampleIdOrCode: string) {
    const sample = await prisma.sample.findFirst({
      where: {
        OR: [
          { id: sampleIdOrCode },
          { sampleCode: sampleIdOrCode },
          { sampleId: sampleIdOrCode },
          { accessionNo: sampleIdOrCode },
        ],
      },
      include: {
        assignedTo: { select: { id: true, fullName: true, username: true, employeeId: true } },
        accessionedBy: { select: { id: true, fullName: true, username: true } },
        linkedProduct: {
          include: {
            documents: {
              where: { isCurrent: true },
              orderBy: { updatedAt: 'desc' },
            },
          },
        },
        calculationExecution: true,
      },
    });

    if (!sample) {
      throw new AppError(`Sample "${sampleIdOrCode}" not found`, 404);
    }

    let linkedProduct = sample.linkedProduct;
    if (!linkedProduct) {
      const searchName = (sample.nomenclature || sample.materialName || '').trim();
      const lab = String(sample.laboratoryType || 'GENERAL').toUpperCase();
      if (searchName) {
        linkedProduct = await prisma.product.findFirst({
          where: {
            laboratory: lab,
            OR: [
              { brandName: { equals: searchName, mode: 'insensitive' } },
              { brandName: { contains: searchName, mode: 'insensitive' } },
              { genericName: { contains: searchName, mode: 'insensitive' } },
            ],
          },
          include: {
            documents: {
              where: { isCurrent: true },
              orderBy: { updatedAt: 'desc' },
            },
          },
        });
        if (linkedProduct) {
          await prisma.sample.update({
            where: { id: sample.id },
            data: { productId: linkedProduct.id },
          });
        }
      }
    }

    const docs = (linkedProduct?.documents || []).filter(
      (d) => !d.deleteStatus || !['DELETED', 'APPROVED'].includes(d.deleteStatus)
    );
    const templateDoc =
      docs.find((d) => String(d.category || '').toLowerCase().includes('calculation')) ||
      docs.find((d) => String(d.category || '').toLowerCase().includes('stp')) ||
      docs[0] ||
      null;

    return { sample, linkedProduct, linkedDocuments: docs, templateDoc };
  }

  private assertLabScope(user: any, labType?: string | null) {
    const userLab = getUserAssignedLab(user);
    if (userLab === 'ALL') return;
    const sampleLab = String(labType || 'GENERAL').toUpperCase();
    if (sampleLab !== userLab) {
      throw new AppError(
        `Access denied: Your account is restricted to ${userLab} Lab only.`,
        403
      );
    }
  }

  async findAll(query: any, user: any) {
    const userLab = getUserAssignedLab(user);
    const requestedLab = query.laboratory ? String(query.laboratory).toUpperCase() : undefined;
    if (userLab !== 'ALL' && requestedLab && requestedLab !== 'ALL' && requestedLab !== userLab) {
      throw new AppError(`Access denied: Your account is restricted to ${userLab} Lab only.`, 403);
    }

    const where: any = {};
    const effectiveLab = userLab !== 'ALL' ? userLab : requestedLab && requestedLab !== 'ALL' ? requestedLab : undefined;
    if (effectiveLab) {
      where.laboratoryType = effectiveLab;
    }

    if (query.status && String(query.status).toUpperCase() !== 'ALL') {
      where.status = String(query.status).toUpperCase();
    } else {
      // By default in Sample Executed queue, show submitted/checked/approved records
      where.status = { in: ['SUBMITTED_FOR_CHECK', 'PENDING_HOD_APPROVAL', 'APPROVED'] };
    }

    if (query.search && String(query.search).trim()) {
      const q = String(query.search).trim();
      where.OR = [
        { preparedByName: { contains: q, mode: 'insensitive' } },
        { checkedByName: { contains: q, mode: 'insensitive' } },
        { sample: { sampleCode: { contains: q, mode: 'insensitive' } } },
        { sample: { accessionNo: { contains: q, mode: 'insensitive' } } },
        { sample: { nomenclature: { contains: q, mode: 'insensitive' } } },
        { sample: { lotNumber: { contains: q, mode: 'insensitive' } } },
      ];
    }

    const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || '25'), 10) || 25));
    const skip = (page - 1) * limit;

    const [total, data] = await Promise.all([
      prisma.calculationExecution.count({ where }),
      prisma.calculationExecution.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          sample: {
            select: {
              id: true,
              sampleCode: true,
              accessionNo: true,
              nomenclature: true,
              materialName: true,
              lotNumber: true,
              stageType: true,
              priority: true,
              laboratoryType: true,
              samplingDate: true,
              status: true,
              assignedTo: { select: { id: true, fullName: true, username: true, employeeId: true } },
            },
          },
          product: {
            select: { id: true, brandName: true, genericName: true, atmCode: true, laboratory: true },
          },
        },
      }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async getBySample(sampleId: string, user: any) {
    const { sample, linkedProduct, linkedDocuments, templateDoc } = await this.resolveSampleAndProduct(sampleId);
    this.assertLabScope(user, sample.laboratoryType);

    return {
      execution: sample.calculationExecution,
      sample,
      linkedProduct,
      linkedDocuments,
      templateDoc,
    };
  }

  async saveDraft(sampleId: string, sheetsData: any, remarks: string | undefined, user: any) {
    const { sample, linkedProduct, templateDoc } = await this.resolveSampleAndProduct(sampleId);
    this.assertLabScope(user, sample.laboratoryType);

    if (sample.calculationExecution?.isLocked) {
      throw new AppError('This calculation execution has been approved by HOD and is locked.', 403);
    }

    const execution = await prisma.calculationExecution.upsert({
      where: { sampleId: sample.id },
      update: {
        sheetsData,
        remarks: remarks ?? sample.calculationExecution?.remarks ?? null,
        productId: linkedProduct?.id || sample.calculationExecution?.productId || null,
        templateDocId: templateDoc?.id || sample.calculationExecution?.templateDocId || null,
      },
      create: {
        sampleId: sample.id,
        productId: linkedProduct?.id || null,
        templateDocId: templateDoc?.id || null,
        laboratoryType: (sample.laboratoryType || 'GENERAL') as any,
        sheetsData,
        status: 'DRAFT',
        remarks: remarks || null,
      },
    });

    return execution;
  }

  async submitExecution(sampleId: string, sheetsData: any, remarks: string | undefined, user: any) {
    const { sample, linkedProduct, templateDoc } = await this.resolveSampleAndProduct(sampleId);
    this.assertLabScope(user, sample.laboratoryType);

    if (sample.calculationExecution?.isLocked) {
      throw new AppError('This calculation execution has been approved by HOD and is locked.', 403);
    }

    const preparedByName = cleanDisplayName(user.fullName, user.username || 'QC Analyst');
    const now = new Date();

    const execution = await prisma.$transaction(async (tx) => {
      const saved = await tx.calculationExecution.upsert({
        where: { sampleId: sample.id },
        update: {
          sheetsData,
          status: 'SUBMITTED_FOR_CHECK',
          preparedById: user.id,
          preparedByName,
          preparedAt: now,
          remarks: remarks ?? sample.calculationExecution?.remarks ?? null,
          productId: linkedProduct?.id || sample.calculationExecution?.productId || null,
          templateDocId: templateDoc?.id || sample.calculationExecution?.templateDocId || null,
        },
        create: {
          sampleId: sample.id,
          productId: linkedProduct?.id || null,
          templateDocId: templateDoc?.id || null,
          laboratoryType: (sample.laboratoryType || 'GENERAL') as any,
          sheetsData,
          status: 'SUBMITTED_FOR_CHECK',
          preparedById: user.id,
          preparedByName,
          preparedAt: now,
          remarks: remarks || null,
        },
      });

      await tx.sample.update({
        where: { id: sample.id },
        data: { status: 'REVIEW_PENDING' },
      });

      await tx.auditTrail.create({
        data: {
          entityName: 'CalculationExecution',
          entityId: saved.id,
          action: 'CALCULATION_SUBMITTED',
          performedById: user.id,
          performedByName: preparedByName,
          role: String(user.role || 'QC_ANALYST'),
          reasonForChange: `Calculation workbook submitted for manager check on sample ${sample.sampleCode || sample.accessionNo}`,
        },
      });

      return saved;
    });

    return execution;
  }

  async checkVerify(executionId: string, user: any) {
    const existing = await prisma.calculationExecution.findUnique({
      where: { id: executionId },
      include: { sample: true },
    });
    if (!existing) throw new AppError('Calculation execution not found', 404);
    this.assertLabScope(user, existing.laboratoryType);

    if (existing.isLocked || existing.status === 'APPROVED') {
      throw new AppError('This execution is already approved and locked.', 400);
    }

    const checkedByName = cleanDisplayName(user.fullName, user.username || 'Manager');
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.calculationExecution.update({
        where: { id: executionId },
        data: {
          status: 'PENDING_HOD_APPROVAL',
          checkedById: user.id,
          checkedByName,
          checkedAt: now,
        },
      });

      await tx.auditTrail.create({
        data: {
          entityName: 'CalculationExecution',
          entityId: res.id,
          action: 'CALCULATION_CHECKED',
          performedById: user.id,
          performedByName: checkedByName,
          role: String(user.role || 'DEPUTY_MANAGER'),
          reasonForChange: `Manager checked & forwarded calculation sheets for HOD approval (${existing.sample.sampleCode || existing.sample.accessionNo})`,
        },
      });

      return res;
    });

    return updated;
  }

  async approveExecution(executionId: string, user: any) {
    const role = String(user?.role || '').toUpperCase();
    if (role !== 'HOD' && role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      throw new AppError('Only HOD or Super Admin can issue final approval.', 403);
    }

    const existing = await prisma.calculationExecution.findUnique({
      where: { id: executionId },
      include: { sample: true },
    });
    if (!existing) throw new AppError('Calculation execution not found', 404);

    const baseName = cleanDisplayName(user.fullName, 'Jamil');
    const approvedByName = role === 'HOD' ? `${baseName} (HOD)` : baseName;
    const now = new Date();

    const updated = await prisma.$transaction(async (tx) => {
      const res = await tx.calculationExecution.update({
        where: { id: executionId },
        data: {
          status: 'APPROVED',
          approvedById: user.id,
          approvedByName,
          approvedAt: now,
          isLocked: true,
        },
      });

      await tx.sample.update({
        where: { id: existing.sampleId },
        data: { status: 'APPROVED' },
      });

      await tx.auditTrail.create({
        data: {
          entityName: 'CalculationExecution',
          entityId: res.id,
          action: 'CALCULATION_APPROVED',
          performedById: user.id,
          performedByName: approvedByName,
          role,
          reasonForChange: `Final HOD approval issued for calculation execution (${existing.sample.sampleCode || existing.sample.accessionNo})`,
        },
      });

      return res;
    });

    return updated;
  }
}

export const calculationExecutionsService = new CalculationExecutionsService();

