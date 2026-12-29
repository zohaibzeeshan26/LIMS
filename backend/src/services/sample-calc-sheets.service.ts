import fs from 'fs';
import path from 'path';
import { prisma } from '../config/prisma';
import { AppError } from '../middlewares/error.middleware';
import { getSampleExecutionDir, sanitizeSegment } from '../config/storage';
import { excelSheetService } from './excel-sheet.service';
import { renderDocumentToHtml } from './document-viewer.service';
import { wordSheetService } from './word-sheet.service';

const WORD_EXTS = new Set(['.docx', '.doc']);
const EXCEL_EXTS = new Set(['.xlsx', '.xlsm', '.xls']);

function getCalcSheetExtension(filePath?: string | null, originalFileName?: string | null): string {
  return path.extname(filePath || originalFileName || '').toLowerCase();
}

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

    const ext = getCalcSheetExtension(sheet.sampleFilePath, sheet.originalFileName);
    if (ext === '.docx') {
      if (!sheet.sampleFilePath || !fs.existsSync(sheet.sampleFilePath)) {
        throw new AppError(`Calculation sheet file not found on disk: ${sheet.originalFileName}`, 404);
      }
      const savedRows = await prisma.sampleWordCellValue.findMany({
        where: { sheetId: sheet.id },
        select: { cellId: true, value: true },
      });
      const cellValues: Record<string, string> = {};
      for (const r of savedRows) {
        cellValues[r.cellId] = r.value;
      }
      const wordDoc = await wordSheetService.parseDocx(sheet.sampleFilePath, cellValues);
      return {
        sheet,
        workbook: {
          fileType: 'word' as const,
          fileName: sheet.originalFileName,
          wordDoc,
          cellValues,
          sheets: [],
        },
      };
    }

    if (WORD_EXTS.has(ext)) {
      if (!sheet.sampleFilePath || !fs.existsSync(sheet.sampleFilePath)) {
        throw new AppError(`Calculation sheet file not found on disk: ${sheet.originalFileName}`, 404);
      }
      const wordHtml = await renderDocumentToHtml({
        filePath: sheet.sampleFilePath,
        fileName: sheet.originalFileName || path.basename(sheet.sampleFilePath),
        mimeType: 'application/msword',
        downloadUrl: `/api/v1/sample-calc-sheets/sheet/${sheet.id}/file?download=true`,
        title: sheet.testTitle,
        productName: sheet.sample?.nomenclature || sheet.sample?.materialName || 'Calculation Sheet',
      });
      return {
        sheet,
        workbook: {
          fileType: 'word' as const,
          fileName: sheet.originalFileName,
          wordHtml,
          sheets: [],
        },
      };
    }

    const workbook = await excelSheetService.parseWorkbook(sheet.sampleFilePath);
    return { sheet, workbook };
  }

  async getSheetFileDetails(sheetId: string, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({
      where: { id: sheetId },
    });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);
    if (!sheet.sampleFilePath || !fs.existsSync(sheet.sampleFilePath)) {
      throw new AppError('Calculation sheet file not found on disk', 404);
    }
    const ext = getCalcSheetExtension(sheet.sampleFilePath, sheet.originalFileName);
    const mimeType =
      ext === '.docx'
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : ext === '.doc'
        ? 'application/msword'
        : ext === '.xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : ext === '.xlsm'
        ? 'application/vnd.ms-excel.sheet.macroEnabled.12'
        : ext === '.xls'
        ? 'application/vnd.ms-excel'
        : 'application/octet-stream';
    const stat = fs.statSync(sheet.sampleFilePath);
    let buffer: Buffer | undefined;
    if (ext === '.docx') {
      const savedRows = await prisma.sampleWordCellValue.findMany({
        where: { sheetId: sheet.id },
        select: { cellId: true, value: true },
      });
      if (savedRows.length > 0) {
        const cellValues: Record<string, string> = {};
        for (const r of savedRows) {
          cellValues[r.cellId] = r.value;
        }
        buffer = await wordSheetService.mergeValuesIntoDocxBuffer(sheet.sampleFilePath, cellValues);
      }
    }
    return {
      sheet,
      filePath: sheet.sampleFilePath,
      fileName: sheet.originalFileName || path.basename(sheet.sampleFilePath),
      fileSize: buffer ? buffer.length : stat.size,
      mimeType,
      buffer,
    };
  }

  async replaceSheetFile(sheetId: string, file: Express.Multer.File, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({
      where: { id: sheetId },
      include: { sample: true },
    });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    if (['SUBMITTED', 'CHECKED', 'APPROVED'].includes(sheet.status)) {
      throw new AppError('This calculation sheet is locked and cannot be modified.', 403);
    }

    const ext = path.extname(file.originalname).toLowerCase();
    if (!WORD_EXTS.has(ext) && !EXCEL_EXTS.has(ext)) {
      throw new AppError(
        `Invalid calculation sheet format for ${file.originalname}. Only Excel (.xlsx, .xlsm, .xls) or Word (.docx, .doc) files are allowed.`,
        400
      );
    }

    const targetDir = sheet.sampleFilePath
      ? path.dirname(sheet.sampleFilePath)
      : getSampleExecutionDir(
          sheet.sample?.samplingDate || sheet.createdAt,
          sheet.laboratoryType,
          sheet.sample?.sampleCode || sheet.sampleId
        );
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    const safeName = `${String(sheet.sheetOrder || 1).padStart(2, '0')}_${sanitizeSegment(
      file.originalname,
      `sheet_${sheet.sheetOrder || 1}${ext}`
    )}`;
    const destPath = path.join(targetDir, safeName);
    try {
      fs.renameSync(file.path, destPath);
    } catch {
      fs.copyFileSync(file.path, destPath);
      try {
        fs.unlinkSync(file.path);
      } catch {}
    }

    return prisma.sampleCalculationSheet.update({
      where: { id: sheetId },
      data: {
        originalFileName: file.originalname,
        sampleFilePath: destPath,
        status: 'IN_PROGRESS',
        preparedById: user.id,
        preparedByName: cleanDisplayName(user.fullName, user.username),
      },
    });
  }

  private async persistWordCellUpdates(sheet: any, updates: any, userId: string) {
    const entries: Array<{ cellId: string; value: string }> = [];
    if (Array.isArray(updates)) {
      for (const item of updates) {
        if (item && typeof item.cellId === 'string') {
          entries.push({ cellId: item.cellId, value: String(item.value ?? '') });
        }
      }
    } else if (updates && typeof updates === 'object') {
      for (const [cellId, value] of Object.entries(updates)) {
        entries.push({ cellId, value: String(value ?? '') });
      }
    }
    if (entries.length === 0) return;

    await prisma.$transaction(
      entries.map((entry) =>
        prisma.sampleWordCellValue.upsert({
          where: {
            sheetId_cellId: {
              sheetId: sheet.id,
              cellId: entry.cellId,
            },
          },
          create: {
            sheetId: sheet.id,
            sampleId: sheet.sampleId,
            documentId: sheet.templateId || null,
            cellId: entry.cellId,
            value: entry.value,
            updatedById: userId,
          },
          update: {
            value: entry.value,
            updatedById: userId,
          },
        })
      )
    );
  }

  async saveSheetDraft(sheetId: string, updates: any, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({ where: { id: sheetId } });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    if (['SUBMITTED', 'CHECKED', 'APPROVED'].includes(sheet.status)) {
      throw new AppError('This calculation sheet is locked and cannot be edited.', 403);
    }

    const ext = getCalcSheetExtension(sheet.sampleFilePath, sheet.originalFileName);
    if (ext === '.docx') {
      await this.persistWordCellUpdates(sheet, updates, user.id);
    } else if (!WORD_EXTS.has(ext) && ext !== '.xls' && Array.isArray(updates) && updates.length > 0) {
      await excelSheetService.writeWorkbookUpdates(sheet.sampleFilePath, updates);
    }

    return prisma.sampleCalculationSheet.update({
      where: { id: sheetId },
      data: {
        status: 'IN_PROGRESS',
        preparedById: user.id,
        preparedByName: cleanDisplayName(user.fullName, user.username),
      },
    });
  }

  async submitSheet(sheetId: string, updates: any | undefined, user: any) {
    const sheet = await prisma.sampleCalculationSheet.findUnique({
      where: { id: sheetId },
      include: { sample: true },
    });
    if (!sheet) throw new AppError('Calculation sheet not found', 404);
    this.assertLabScope(user, sheet.laboratoryType);

    if (['SUBMITTED', 'CHECKED', 'APPROVED'].includes(sheet.status)) {
      throw new AppError('This calculation sheet has already been submitted or approved.', 403);
    }

    const ext = getCalcSheetExtension(sheet.sampleFilePath, sheet.originalFileName);
    if (ext === '.docx') {
      await this.persistWordCellUpdates(sheet, updates, user.id);
    } else if (!WORD_EXTS.has(ext) && ext !== '.xls' && Array.isArray(updates) && updates.length > 0) {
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

  async uploadSampleCoa(sampleId: string, file: Express.Multer.File, user: any) {
    if (!file) throw new AppError('COA file is required.', 400);
    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new AppError('Sample not found', 404);
    this.assertLabScope(user, sample.laboratoryType);

    const coaDir = path.join(
      getSampleExecutionDir(sample.createdAt, sample.laboratoryType, sample.sampleCode || sample.id),
      'COA'
    );
    if (!fs.existsSync(coaDir)) {
      fs.mkdirSync(coaDir, { recursive: true });
    }
    const ext = path.extname(file.originalname).toLowerCase() || '.pdf';
    const safeName = `${Date.now()}_${sanitizeSegment(path.basename(file.originalname, ext), 'COA')}${ext}`;
    const destPath = path.join(coaDir, safeName);
    try {
      fs.renameSync(file.path, destPath);
    } catch {
      fs.copyFileSync(file.path, destPath);
      try {
        fs.unlinkSync(file.path);
      } catch {}
    }

    const uploaderName = cleanDisplayName(user?.fullName, user?.username || 'QC Analyst');
    return prisma.sample.update({
      where: { id: sample.id },
      data: {
        coaFileName: file.originalname,
        coaFilePath: destPath,
        coaMimeType: file.mimetype || 'application/pdf',
        coaUploadedAt: new Date(),
        coaUploadedByName: uploaderName,
      },
      select: {
        id: true,
        sampleCode: true,
        coaFileName: true,
        coaMimeType: true,
        coaUploadedAt: true,
        coaUploadedByName: true,
      },
    });
  }

  async getSampleCoaFile(sampleId: string, user: any) {
    const sample = await prisma.sample.findUnique({ where: { id: sampleId } });
    if (!sample) throw new AppError('Sample not found', 404);
    this.assertLabScope(user, sample.laboratoryType);

    if (!sample.coaFilePath || !fs.existsSync(sample.coaFilePath)) {
      throw new AppError('No COA file has been uploaded for this sample yet.', 404);
    }
    const stat = fs.statSync(sample.coaFilePath);
    return {
      filePath: sample.coaFilePath,
      fileName: sample.coaFileName || path.basename(sample.coaFilePath),
      mimeType: sample.coaMimeType || 'application/pdf',
      fileSize: stat.size,
    };
  }
}

export const sampleCalcSheetsService = new SampleCalcSheetsService();

