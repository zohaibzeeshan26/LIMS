import { Router } from 'express';
import { sampleCalcSheetsController } from '../controllers/sample-calc-sheets.controller';
import { uploadPdfMiddleware } from '../controllers/products.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requireRoles } from '../middlewares/roles.middleware';
import { Role } from '@prisma/client';

const router = Router();
router.use((req, res, next) => {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  authenticateToken(req, res, next);
});

router.get(
  '/queue',
  requireAnyPermission('testing.view', 'testing.verify', 'tasks.assign', 'batches.view', 'samples.view'),
  (req, res, next) => sampleCalcSheetsController.getQueue(req, res, next)
);

router.get(
  '/sample/:sampleId/workspace',
  requireAnyPermission('testing.view', 'testing.execute', 'testing.verify', 'tasks.assign', 'batches.view'),
  (req, res, next) => sampleCalcSheetsController.getWorkspace(req, res, next)
);

router.get(
  '/sheet/:sheetId/workbook',
  requireAnyPermission('testing.view', 'testing.execute', 'testing.verify', 'tasks.assign', 'batches.view'),
  (req, res, next) => sampleCalcSheetsController.getSheetWorkbook(req, res, next)
);

router.get(
  '/sheet/:sheetId/file',
  requireAnyPermission('testing.view', 'testing.execute', 'testing.verify', 'tasks.assign', 'batches.view'),
  (req, res, next) => sampleCalcSheetsController.getSheetFile(req, res, next)
);

router.post(
  '/sheet/:sheetId/upload',
  requireAnyPermission('testing.execute', 'testing.edit'),
  uploadPdfMiddleware.single('file'),
  (req, res, next) => sampleCalcSheetsController.uploadSheetFile(req, res, next)
);

router.post(
  '/sheet/:sheetId/draft',
  requireAnyPermission('testing.execute', 'testing.edit'),
  (req, res, next) => sampleCalcSheetsController.saveDraft(req, res, next)
);

router.post(
  '/sheet/:sheetId/submit',
  requireAnyPermission('testing.execute', 'testing.edit'),
  (req, res, next) => sampleCalcSheetsController.submitSheet(req, res, next)
);

router.post(
  '/sample/:sampleId/submit-all',
  requireAnyPermission('testing.execute', 'testing.edit'),
  (req, res, next) => sampleCalcSheetsController.submitSampleAll(req, res, next)
);

router.post(
  '/sample/:sampleId/check',
  requireAnyPermission('tasks.assign', 'testing.verify', 'batches.approve'),
  (req, res, next) => sampleCalcSheetsController.checkSample(req, res, next)
);

router.post(
  '/sample/:sampleId/approve',
  requireRoles(Role.HOD, Role.SUPER_ADMIN, Role.ADMIN),
  (req, res, next) => sampleCalcSheetsController.approveSample(req, res, next)
);

router.post(
  '/sample/:sampleId/coa',
  requireAnyPermission('testing.execute', 'testing.edit', 'testing.view', 'coa.release', 'samples.view'),
  uploadPdfMiddleware.single('file'),
  (req, res, next) => sampleCalcSheetsController.uploadSampleCoa(req, res, next)
);

router.get(
  '/sample/:sampleId/coa',
  requireAnyPermission('testing.view', 'testing.execute', 'testing.verify', 'coa.view', 'samples.view'),
  (req, res, next) => sampleCalcSheetsController.getSampleCoaFile(req, res, next)
);

export default router;

