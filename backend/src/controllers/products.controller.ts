import { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { productsService } from '../services/products.service';
import { prisma } from '../config/prisma';
import { renderDocumentToHtml } from '../services/document-viewer.service';
import { AppError } from '../middlewares/error.middleware';

// Ensure base uploads directory exists
const BASE_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
if (!fs.existsSync(BASE_UPLOAD_DIR)) {
  fs.mkdirSync(BASE_UPLOAD_DIR, { recursive: true });
}

// Structured Disk Storage: uploads/{lab}/{productId}/...
const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const rawLab = String(req.body?.laboratory || 'general')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_');
    const rawProdId = String(req.body?.productId || req.params?.id || 'general')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]/g, '_')
      .slice(0, 80);
    const targetDir = path.join(BASE_UPLOAD_DIR, rawLab || 'general', rawProdId || 'misc');
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }
    cb(null, targetDir);
  },
  filename: (req, file, cb) => {
    const productId = req.body?.productId || req.params?.id || 'doc';
    const cleanProdId = String(productId).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50);
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    const safeBase = path
      .basename(file.originalname, path.extname(file.originalname))
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 80);
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `${cleanProdId}-${uniqueSuffix}-${safeBase}${ext}`);
  },
});

export const uploadPdfMiddleware = multer({
  storage,
  limits: {
    fileSize: 100 * 1024 * 1024, // 100MB max file size
  },
  fileFilter: (_req, _file, cb) => {
    // Allow any document file format (PDF, Word, Excel, PowerPoint, Text, Images, etc.)
    cb(null, true);
  },
});

// Alias for backwards compatibility
export const uploadWordMiddleware = uploadPdfMiddleware;

function getUserAssignedLab(user: any): string {
  const role = String(user?.role || '').toUpperCase();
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
  const raw = String(user?.assignedLab || '').toUpperCase();
  if (role === 'DEPUTY_MANAGER') {
    if (raw.includes('PEN')) return 'PENICILLIN';
    if (raw.includes('CEPH')) return 'CEPHALOSPORIN';
    if (raw.includes('GEN')) return 'GENERAL';
    return 'ALL';
  }
  const singleLabRoles = [
    'ASSISTANT_MANAGER',
    'SHIFT_INCHARGE',
    'LAB_TECHNICIAN',
    'SAMPLE_INTAKE',
    'SAMPLE_REGISTRATION',
    'SAMPLE_REGISTRATION_ANALYST',
    'QC_ANALYST',
    'ANALYST',
    'TESTING_ANALYST',
  ];
  if (raw.includes('PEN')) return 'PENICILLIN';
  if (raw.includes('CEPH')) return 'CEPHALOSPORIN';
  if (raw.includes('GEN') || singleLabRoles.includes(role)) return 'GENERAL';
  return 'ALL';
}

function assertLabAccess(user: any, targetLab?: string | null): void {
  const assignedLab = getUserAssignedLab(user);
  if (assignedLab === 'ALL') return;
  const normalizedTarget = String(targetLab || 'GENERAL').toUpperCase();
  if (normalizedTarget !== assignedLab) {
    throw new AppError(
      `Access denied: Your account is restricted to ${assignedLab} Lab only.`,
      403
    );
  }
}

export class ProductsController {
  async getAllProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawCategory = req.query.category ? String(req.query.category).trim().toUpperCase() : '';
      const isCatalogAll = rawCategory === 'ALL' || req.query.catalog === 'true';
      if (rawCategory === 'API' || rawCategory === 'FORMULATION' || isCatalogAll) {
        const search = req.query.search ? String(req.query.search).trim() : '';
        const items = await prisma.masterCatalogProduct.findMany({
          where: {
            ...(isCatalogAll ? { category: { in: ['API', 'FORMULATION'] } } : { category: rawCategory }),
            isActive: true,
            ...(search
              ? {
                  OR: [
                    { name: { contains: search, mode: 'insensitive' } },
                    { eNumber: { contains: search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          orderBy: { name: 'asc' },
        });
        res.json({ data: items, total: items.length });
        return;
      }

      const search = req.query.search as string | undefined;
      const searchBy = req.query.searchBy as string | undefined;
      const requestedLab = req.query.laboratory as string | undefined;
      const assignedLab = getUserAssignedLab(req.user);
      if (
        assignedLab !== 'ALL' &&
        requestedLab &&
        requestedLab.toUpperCase() !== 'ALL' &&
        requestedLab.toUpperCase() !== assignedLab
      ) {
        throw new AppError(
          `Access denied: Your account is restricted to ${assignedLab} Lab only.`,
          403
        );
      }
      const laboratory = assignedLab !== 'ALL' ? assignedLab : requestedLab;
      const category = req.query.category as string | undefined;
      const productCategory = req.query.productCategory as string | undefined;
      const fileType = req.query.fileType as string | undefined;
      const recentlyUpdated = req.query.recentlyUpdated === 'true';
      const pageParam = req.query.page ? parseInt(String(req.query.page), 10) : undefined;
      const limitParam = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;

      if (pageParam && !isNaN(pageParam)) {
        const result = await productsService.getPaginatedProducts({
          page: pageParam,
          limit: limitParam && !isNaN(limitParam) ? limitParam : 25,
          search,
          searchBy,
          laboratory,
          category,
          productCategory,
          fileType,
          recentlyUpdated,
        });
        res.json(result);
        return;
      }

      const products = await productsService.getAllProducts({ search, laboratory });
      res.json(products);
    } catch (err) {
      next(err);
    }
  }

  async getLabDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requestedLab = req.query.laboratory ? String(req.query.laboratory) : undefined;
      const assignedLab = getUserAssignedLab(req.user);
      if (
        assignedLab !== 'ALL' &&
        requestedLab &&
        requestedLab.toUpperCase() !== 'ALL' &&
        requestedLab.toUpperCase() !== assignedLab
      ) {
        throw new AppError(
          `Access denied: Your account is restricted to ${assignedLab} Lab only.`,
          403
        );
      }
      const laboratory = assignedLab !== 'ALL' ? assignedLab : requestedLab;
      const search = req.query.search ? String(req.query.search) : undefined;
      const category = req.query.category ? String(req.query.category) : undefined;
      const page = req.query.page ? parseInt(String(req.query.page), 10) : 1;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 25;
      const result = await productsService.getPaginatedLabDocuments({
        laboratory,
        search,
        category,
        page: isNaN(page) ? 1 : page,
        limit: isNaN(limit) ? 25 : limit,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async bulkUploadDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (!files.length) {
        throw new AppError('At least one document file is required for bulk upload', 400);
      }
      const assignedLab = getUserAssignedLab(req.user);
      const rawMeta = req.body.metadata ? JSON.parse(String(req.body.metadata)) : [];
      const defaultLab = String(req.body.laboratory || 'GENERAL').toUpperCase();
      if (assignedLab !== 'ALL') {
        assertLabAccess(req.user, defaultLab);
      }
      const results: any[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const meta = Array.isArray(rawMeta) ? rawMeta[i] || {} : {};
        const targetLab = assignedLab !== 'ALL' ? assignedLab : String(meta.laboratory || defaultLab).toUpperCase();
        const productTitle = String(meta.productName || meta.productId || path.basename(file.originalname, path.extname(file.originalname))).trim();
        const doc = await productsService.uploadDocument({
          productId: productTitle,
          title: String(meta.title || file.originalname),
          versionNotes: meta.versionNotes || 'Bulk master upload',
          laboratory: targetLab,
          docType: meta.docType || meta.category || req.body.docType || 'Calculation Sheet',
          documentNumber: meta.documentNumber || undefined,
          versionNumber: meta.versionNumber || 'v1.0',
          file,
          user: req.user,
        });
        results.push(doc);
      }
      res.status(201).json({
        success: true,
        uploadedCount: results.length,
        data: results,
      });
    } catch (err) {
      next(err);
    }
  }

  async searchProducts(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const q = String(req.query.q || '').trim();
      const requestedLab = req.query.laboratory ? String(req.query.laboratory) : undefined;
      const assignedLab = getUserAssignedLab(req.user);
      if (
        assignedLab !== 'ALL' &&
        requestedLab &&
        requestedLab.toUpperCase() !== 'ALL' &&
        requestedLab.toUpperCase() !== assignedLab
      ) {
        throw new AppError(
          `Access denied: Your account is restricted to ${assignedLab} Lab only.`,
          403
        );
      }
      const laboratory = assignedLab !== 'ALL' ? assignedLab : requestedLab;
      const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : 25;
      const results = await productsService.searchProducts(q, laboratory, isNaN(limit) ? 25 : limit);
      res.json(results);
    } catch (err) {
      next(err);
    }
  }

  async getProductById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const product = await productsService.getProductById(id);
      assertLabAccess(req.user, product.laboratory);
      res.json(product);
    } catch (err) {
      next(err);
    }
  }

  async createProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const assignedLab = getUserAssignedLab(req.user);
      if (assignedLab !== 'ALL') {
        if (req.body?.laboratory) {
          assertLabAccess(req.user, String(req.body.laboratory));
        }
        req.body = { ...req.body, laboratory: assignedLab };
      }
      const product = await productsService.createProduct(req.body, req.user);
      res.status(201).json({
        success: true,
        message: `Product ${product.brandName} registered successfully`,
        data: product,
      });
    } catch (err) {
      next(err);
    }
  }

  async uploadDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const rawProductId = req.body.productId || req.params.id;
      const productId = rawProductId ? String(rawProductId) : '';
      const { title, versionNotes, laboratory, labName, category, docType, documentNumber, versionNumber, sheetOrder, testTitle, masterCatalogProductId, productCategory } = req.body;
      const file = req.file;

      if (!productId) {
        throw new AppError('Product ID / Name is required', 400);
      }
      if (!file) {
        throw new AppError('Document file is required', 400);
      }

      const assignedLab = getUserAssignedLab(req.user);
      if (assignedLab !== 'ALL' && laboratory) {
        assertLabAccess(req.user, String(laboratory));
      }
      const effectiveLab = assignedLab !== 'ALL' ? assignedLab : laboratory;

      const document = await productsService.uploadDocument({
        productId,
        masterCatalogProductId: masterCatalogProductId ? String(masterCatalogProductId) : undefined,
        productCategory: productCategory ? String(productCategory) : undefined,
        title,
        versionNotes,
        laboratory: effectiveLab,
        labName,
        docType: docType || category,
        documentNumber,
        versionNumber,
        sheetOrder: sheetOrder !== undefined && sheetOrder !== '' ? Number(sheetOrder) : undefined,
        testTitle,
        file,
        user: req.user,
      });

      res.status(201).json({
        success: true,
        message: `Product document version ${document.version} uploaded successfully`,
        data: document,
      });
    } catch (err) {
      next(err);
    }
  }

  async bulkUploadCalcSheets(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const productId = String(req.params.id || '').trim();
      const files = (req.files as Express.Multer.File[]) || [];
      if (!productId) {
        throw new AppError('Product ID is required', 400);
      }
      if (!files.length) {
        throw new AppError('At least one Excel (.xlsx, .xlsm, .xls) or Word (.docx, .doc) calculation sheet file is required', 400);
      }

      const product = await productsService.getProductById(productId);
      assertLabAccess(req.user, product.laboratory);

      const allowedCalcExts = new Set(['.xlsx', '.xlsm', '.xls', '.docx', '.doc']);
      const rawMeta = req.body.metadata ? JSON.parse(String(req.body.metadata)) : [];
      const results = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const meta = Array.isArray(rawMeta) ? rawMeta[i] || {} : {};
        const ext = path.extname(file.originalname).toLowerCase();
        if (!allowedCalcExts.has(ext)) {
          throw new AppError(
            `Invalid calculation sheet format for ${file.originalname}. Only Excel (.xlsx, .xlsm, .xls) or Word (.docx, .doc) files are allowed.`,
            400
          );
        }
        const cleanTitle =
          String(meta.testTitle || meta.title || path.basename(file.originalname, ext)).trim();
        const doc = await productsService.uploadDocument({
          productId: product.id,
          title: cleanTitle,
          testTitle: cleanTitle,
          sheetOrder: meta.sheetOrder !== undefined ? Number(meta.sheetOrder) : undefined,
          versionNotes: meta.versionNotes || req.body.versionNotes || 'Master Calculation Sheet uploaded',
          laboratory: product.laboratory,
          labName: product.labName,
          docType: 'CALC_SHEET',
          documentNumber: meta.documentNumber || req.body.documentNumber || undefined,
          versionNumber: meta.versionNumber || req.body.versionNumber || 'v1.0',
          file,
          user: req.user,
        });
        results.push(doc);
      }

      res.status(201).json({
        success: true,
        message: `Uploaded ${results.length} calculation sheet(s) for ${product.brandName}`,
        data: results,
      });
    } catch (err) {
      next(err);
    }
  }

  async getProductDocuments(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const product = await productsService.getProductById(id);
      assertLabAccess(req.user, product.laboratory);
      const pageParam = req.query.page ? parseInt(String(req.query.page), 10) : undefined;
      const limitParam = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;

      if (pageParam && !isNaN(pageParam)) {
        const paginated = await productsService.getPaginatedDocumentHistory(
          id,
          pageParam,
          limitParam && !isNaN(limitParam) ? limitParam : 50
        );
        res.json(paginated);
        return;
      }

      const history = await productsService.getDocumentHistory(id);
      res.json(history);
    } catch (err) {
      next(err);
    }
  }

  async getCurrentDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const product = await productsService.getProductById(id);
      assertLabAccess(req.user, product.laboratory);
      const doc = await productsService.getCurrentDocumentByProductId(id);
      if (!doc) {
        res.status(404).json({ message: 'No document found for this product' });
        return;
      }
      res.json(doc);
    } catch (err) {
      next(err);
    }
  }

  async getDocumentById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const doc = await productsService.getDocumentById(id);
      assertLabAccess(req.user, doc.product?.laboratory);
      res.json(doc);
    } catch (err) {
      next(err);
    }
  }

  async streamDocumentFile(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const docDetails = await productsService.getDocumentById(id);
      assertLabAccess(req.user, docDetails.product?.laboratory);
      const fileInfo = await productsService.getDocumentFileDetails(id);

      const isInline = req.query.inline === 'true' || req.query.view === 'true';
      const isDownload = req.query.download === 'true' || !isInline;
      const ext = path.extname(fileInfo.fileName).toLowerCase();

      // 1. Direct download request: stream original raw file
      if (isDownload) {
        res.setHeader('Content-Type', fileInfo.mimeType || 'application/octet-stream');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${encodeURIComponent(fileInfo.fileName)}"`
        );
        res.setHeader('Content-Length', fileInfo.fileSize);

        const stream = fs.createReadStream(fileInfo.filePath);
        stream.on('error', next);
        stream.pipe(res);
        return;
      }

      // 2. In-app View request
      // If PDF, stream inline natively
      if (ext === '.pdf' || fileInfo.mimeType === 'application/pdf') {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader(
          'Content-Disposition',
          `inline; filename="${encodeURIComponent(fileInfo.fileName)}"`
        );
        res.setHeader('Content-Length', fileInfo.fileSize);

        const stream = fs.createReadStream(fileInfo.filePath);
        stream.on('error', next);
        stream.pipe(res);
        return;
      }

      // If Word (.docx), Excel (.xlsx), or Text: render complete interactive document viewer
      const token = req.query.token ? String(req.query.token) : '';
      const downloadUrl = `/api/v1/product-documents/${id}/file?download=true${token ? '&token=' + token : ''}`;

      const renderedHtml = await renderDocumentToHtml({
        filePath: fileInfo.filePath,
        fileName: fileInfo.fileName,
        mimeType: fileInfo.mimeType,
        downloadUrl,
        title: (fileInfo.doc as any)?.title,
        version: (fileInfo.doc as any)?.version,
        productName: (fileInfo.doc as any)?.productName,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(renderedHtml);
    } catch (err) {
      next(err);
    }
  }

  async getPendingDeletionRequests(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const requests = await productsService.getPendingDeletionRequests();
      res.json(requests);
    } catch (err) {
      next(err);
    }
  }

  async getDeletionUpdates(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const updates = await productsService.getDeletionUpdates();
      res.json(updates);
    } catch (err) {
      next(err);
    }
  }

  async approveDeletion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const result = await productsService.approveDeletion(id, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async rejectDeletion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const reason = req.body?.reason ? String(req.body.reason) : undefined;
      const result = await productsService.rejectDeletion(id, req.user, reason);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async withdrawDeletion(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const result = await productsService.withdrawDeletion(id, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async deleteDocument(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const docDetails = await productsService.getDocumentById(id);
      assertLabAccess(req.user, docDetails.product?.laboratory);
      const reason = req.body?.reason ? String(req.body.reason) : undefined;
      const result = await productsService.deleteDocument(id, req.user, reason);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async deleteProduct(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = String(req.params.id);
      const product = await productsService.getProductById(id);
      assertLabAccess(req.user, product.laboratory);
      const result = await productsService.deleteProduct(id, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const productsController = new ProductsController();

