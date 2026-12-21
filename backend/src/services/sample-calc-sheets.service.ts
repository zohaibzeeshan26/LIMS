import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';
import { getSampleExecutionDir, sanitizeSegment } from '../config/storage';
import { excelSheetService } from './excel-sheet.service';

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
  return String(fullName || fallback).replace(/\s*\([^)]*\)/g, '').trim() || fallback;
}

export class SampleCalcSheetsService {
  private assertLabScope(user: any, labType?: string | null) {
    const userLab = getUserAssignedLab(user);
    if (userLab === 'ALL') return;
    const sampleLab = String(labType || 'GENERAL').toUpperCase();
    if (sampleLab !== userLab) {
      throw new AppError(`Access denied: Restricted to ${userLab} Lab only.`, 403);
    }
  }

  private async resolveProductForSample(sample: any) {
    if (sample.linkedProduct) return sample.linkedProduct;
    const lab = String(sample.laboratoryType || 'GENERAL').toUpperCase();

    if (sample.masterCatalogProductId) {
      const byMaster = await prisma.product.findFirst({
        where: { masterCatalogProductId: sample.masterCatalogProductId, laboratory: lab },
      });
      if (byMaster) {
        await prisma.sample.update({
          where: { id: sample.id },
          data: { productId: byMaster.id },
        });
        return byMaster;
      }
    }

    const searchName = (sample.nomenclature || sample.materialName || '').trim();
    if (!searchName) return null;

    const matched = await prisma.product.findFirst({
      where: {
        laboratory: lab,
        OR: [
          { brandName: { equals: searchName, mode: 'insensitive' } },
          { brandName: { contains: searchName, mode: 'insensitive' } },
          { genericName: { contains: searchName, mode: 'insensitive' } },
        ],
      },
    });

    if (matched && !sample.productId) {
      await prisma.sample.update({
        where: { id: sample.id },
        data: { productId: matched.id },
      });
    }
    return matched;
  }

  /**
   * Auto-copy all active CALC_SHEET templates into the Sample's Year/Month/Lab folder
   */
  async provisionSheetsForSample(sampleId: string) {
    const existingCount = await prisma.sampleCalculationSheet.count({ where: { sampleId } });
    if (existingCount > 0) {
      return prisma.sampleCalculationSheet.findMany({
        where: { sampleId },
        orderBy: [{ sheetOrder: 'asc' }, { createdAt: 'asc' }],
      });
    }

    const sample = await prisma.sample.findUnique({
      where: { id: sampleId },
      include: { linkedProduct: true },
    });
    if (!sample) return [];

    const product = await this.resolveProductForSample(sample);
    if (!product) return [];

    const templates = await prisma.productDocument.findMany({
      where: {
        productId: product.id,
        isCurrent: true,
        isActive: true,
        OR: [
          { docType: 'CALC_SHEET' },
          { category: { contains: 'Calculation', mode: 'insensitive' } },
        ],
        AND: [
          {
            OR: [{ deleteStatus: null }, { deleteStatus: { notIn: ['DELETED', 'APPROVED'] } }],
          },
        ],
      },
      orderBy: [{ sheetOrder: 'asc' }, { createdAt: 'asc' }],
    });

    if (templates.length === 0) return [];

    const sampleDir = getSampleExecutionDir(
      sample.samplingDate || sample.createdAt,
      sample.laboratoryType,
      sample.sampleCode || sample.accessionNo || sample.id
    );

    const createdRows: any[] = [];
    for (let i = 0; i < templates.length; i++) {
      const tpl = templates[i];
      if (!tpl.filePath || !fs.existsSync(tpl.filePath)) continue;

      const safeFile = `${String(i + 1).padStart(2, '0')}_${sanitizeSegment(tpl.fileName, `sheet_${i + 1}.xlsx`)}`;
      const destPath = path.join(sampleDir, safeFile);
      if (!fs.existsSync(destPath)) {
        fs.copyFileSync(tpl.filePath, destPath);
      }

      const row = await prisma.sampleCalculationSheet.create({
        data: {
          sampleId: sample.id,
          templateId: tpl.id,
          laboratoryType: (sample.laboratoryType || 'GENERAL') as any,
          sheetOrder: tpl.sheetOrder || i + 1,
          testTitle: tpl.testTitle || tpl.title || path.basename(tpl.fileName, path.extname(tpl.fileName)),
          originalFileName: tpl.fileName,
          sampleFilePath: destPath,
          status: 'PENDING',
        },
      });
      createdRows.push(row);
    }

    return createdRows;
  }

  async getSampleWorkspace(sampleIdOrCode: string, user: any) {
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
        linkedProduct: true,
        assignedTo: { select: { id: true, fullName: true, username: true, employeeId: true } },
      },
    });
    if (!sample) throw new AppError('Sample not found', 404);
    this.assertLabScope(user, sample.laboratoryType);

    const product = await this.resolveProductForSample(sample);

    // Zero-duplication Master ATM lookup via productId + lab (supports 1 or multiple ATM documents)
    let masterAtms: any[] = [];
    if (product) {
      masterAtms = await prisma.productDocument.findMany({
        where: {
          productId: product.id,
          isCurrent: true,
          isActive: true,
          OR: [{ docType: 'ATM' }, { category: { contains: 'ATM', mode: 'insensitive' } }, { category: { contains: 'STP', mode: 'insensitive' } }],
          AND: [{ OR: [{ deleteStatus: null }, { deleteStatus: { notIn: ['DELETED', 'APPROVED'] } }] }],
        },
        orderBy: [{ createdAt: 'asc' }, { updatedAt: 'desc' }],
      });
    }
    const masterAtm = masterAtms[0] || null;

    const sheets = await this.provisionSheetsForSample(sample.id);

    return {
      sample,
      linkedProduct: product,
      masterAtm,
      masterAtms,
      sheets,
    };
  }

  async getSheetWorkbook(sheetId: string, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({
      where: { id: sheetId },
      include: { sample: true },
    });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    const workbook = await excelSheetService.parseWorkbook(sheet.sampleFilePath);
    return { sheet, workbook };
  }

  async saveSheetDraft(sheetId: string, updates: any[], user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({ where: { id: sheetId } });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    if (['SUBMITTED', 'CHECKED', 'APPROVED'].includes(sheet.status)) {
      throw new AppError('This calculation sheet is locked and cannot be edited.', 403);
    }

    await excelSheetService.writeWorkbookUpdates(sheet.sampleFilePath, updates);

    return prisma.sampleCalculationSheet.update({
      where: { id: sheetId },
      data: {
        status: 'IN_PROGRESS',
        preparedById: user.id,
        preparedByName: cleanDisplayName(user.fullName, user.username),
      },
    });
  }

  async submitSheet(sheetId: string, updates: any[] | undefined, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({
      where: { id: sheetId },
      include: { sample: true },
    });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    if (['SUBMITTED', 'CHECKED', 'APPROVED'].includes(sheet.status)) {
      throw new AppError('This calculation sheet has already been submitted or approved.', 403);
    }

    if (Array.isArray(updates) && updates.length > 0) {
      await excelSheetService.writeWorkbookUpdates(sheet.sampleFilePath, updates);
    }

    const preparedByName = cleanDisplayName(user.fullName, user.username || 'QC Analyst');
    const updated = await prisma.sampleCalculationSheet.update({
      where: { id: sheetId },
      data: {
        status: 'SUBMITTED',
        preparedById: user.id,
        preparedByName,
        preparedAt: new Date(),
      },
    });

    // If all sheets for this sample are submitted, move sample to REVIEW_PENDING
    const remainingPending = await prisma.sampleCalculationSheet.count({
      where: {
        sampleId: sheet.sampleId,
        status: { in: ['PENDING', 'IN_PROGRESS'] },
      },
    });
    if (remainingPending === 0) {
      await prisma.sample.update({
        where: { id: sheet.sampleId },
        data: { status: 'REVIEW_PENDING' },
      });
    }

    return updated;
  }

  async submitAllSampleSheets(sampleId: string, user: any) {
    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new AppError('Sample not found', 404);
    this.assertLabScope(user, sample.laboratoryType);

    const preparedByName = cleanDisplayName(user.fullName, user.username || 'QC Analyst');
    const [sheetsRes] = await prisma.$transaction([
      prisma.sampleCalculationSheet.updateMany({
        where: {
          sampleId,
          status: { in: ['PENDING', 'IN_PROGRESS'] },
        },
        data: {
          status: 'SUBMITTED',
          preparedById: user.id,
          preparedByName,
          preparedAt: new Date(),
        },
      }),
      prisma.sample.update({
        where: { id: sampleId },
        data: { status: 'REVIEW_PENDING' },
      }),
    ]);

    return { updatedCount: sheetsRes.count, preparedByName };
  }

  async getExecutionQueue(query: any, user: any) {
    const userLab = getUserAssignedLab(user);
    const requestedLab = query.laboratory ? String(query.laboratory).toUpperCase() : undefined;
    if (userLab !== 'ALL' && requestedLab && requestedLab !== 'ALL' && requestedLab !== userLab) {
      throw new AppError(`Access denied: Restricted to ${userLab} Lab only.`, 403);
    }

    const effectiveLab = userLab !== 'ALL' ? userLab : requestedLab && requestedLab !== 'ALL' ? requestedLab : undefined;
    const whereSample: any = {
      sampleCalcSheets: { some: {} },
    };
    if (effectiveLab) whereSample.laboratoryType = effectiveLab;

    if (query.status && String(query.status).toUpperCase() !== 'ALL') {
      whereSample.sampleCalcSheets = {
        some: { status: String(query.status).toUpperCase() },
      };
    } else {
      whereSample.sampleCalcSheets = {
        some: { status: { in: ['SUBMITTED', 'CHECKED', 'APPROVED'] } },
      };
    }

    if (query.search && String(query.search).trim()) {
      const q = String(query.search).trim();
      whereSample.OR = [
        { sampleCode: { contains: q, mode: 'insensitive' } },
        { accessionNo: { contains: q, mode: 'insensitive' } },
        { nomenclature: { contains: q, mode: 'insensitive' } },
        { lotNumber: { contains: q, mode: 'insensitive' } },
      ];
    }

    const page = Math.max(1, parseInt(String(query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(query.limit || '25'), 10) || 25));
    const skip = (page - 1) * limit;

    const [total, samples] = await Promise.all([
      prisma.sample.count({ where: whereSample }),
      prisma.sample.findMany({
        where: whereSample,
        skip,
        take: limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          linkedProduct: { select: { id: true, brandName: true, atmCode: true } },
          assignedTo: { select: { id: true, fullName: true, username: true } },
          sampleCalcSheets: {
            orderBy: [{ sheetOrder: 'asc' }, { createdAt: 'asc' }],
          },
        },
      }),
    ]);

    return {
      data: samples,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) || 1 },
    };
  }

  async checkSampleSheets(sampleId: string, user: any) {
    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new AppError('Sample not found', 404);
    this.assertLabScope(user, sample.laboratoryType);

    const checkedByName = cleanDisplayName(user.fullName, user.username || 'Manager');
    const res = await prisma.sampleCalculationSheet.updateMany({
      where: {
        sampleId,
        status: { in: ['SUBMITTED'] },
      },
      data: {
        status: 'CHECKED',
        checkedById: user.id,
        checkedByName,
        checkedAt: new Date(),
      },
    });

    return { updatedCount: res.count, checkedByName };
  }

  async approveSampleSheets(sampleId: string, user: any) {
    const role = String(user?.role || '').toUpperCase();
    if (role !== 'HOD' && role !== 'SUPER_ADMIN' && role !== 'ADMIN') {
      throw new AppError('Only HOD or Super Admin can approve calculation sheets.', 403);
    }

    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new AppError('Sample not found', 404);

    const baseName = cleanDisplayName(user.fullName, 'Jamil');
    const approvedByName = role === 'HOD' ? `${baseName} (HOD)` : baseName;

    const [sheetsRes] = await prisma.$transaction([
      prisma.sampleCalculationSheet.updateMany({
        where: {
          sampleId,
          status: { in: ['CHECKED', 'SUBMITTED'] },
        },
        data: {
          status: 'APPROVED',
          approvedById: user.id,
          approvedByName,
          approvedAt: new Date(),
        },
      }),
      prisma.sample.update({
        where: { id: sampleId },
        data: { status: 'APPROVED' },
      }),
    ]);

    return { updatedCount: sheetsRes.count, approvedByName };
  }
}

export const sampleCalcSheetsService = new SampleCalcSheetsService();

