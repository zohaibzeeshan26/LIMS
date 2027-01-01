import { Router } from 'express';
import { productsController, uploadPdfMiddleware } from '../controllers/products.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission, requireAnyPermission, requireRoles } from '../middlewares/roles.middleware';
import { Role } from '@prisma/client';

const router = Router();

router.use(authenticateToken);

router.get('/', requireAnyPermission('documents.view', 'samples.create', 'samples.edit', 'samples.view'), productsController.getAllProducts);

router.get('/lab-documents', requirePermission('documents.view'), (req, res, next) =>
  productsController.getLabDocuments(req, res, next)
);

router.get('/search', requirePermission('documents.view'), productsController.searchProducts);

router.post(
  '/bulk-upload',
  requireRoles(Role.SUPER_ADMIN, Role.DOCUMENTATION_MANAGER),
  requirePermission('documents.upload'),
  uploadPdfMiddleware.array('files', 50),
  (req, res, next) => productsController.bulkUploadDocuments(req, res, next)
);

router.post('/', requireRoles(Role.SUPER_ADMIN, Role.DOCUMENTATION_MANAGER), requirePermission('documents.create_product'), productsController.createProduct);

router.post(
  '/upload',
  requireRoles(Role.SUPER_ADMIN, Role.DOCUMENTATION_MANAGER),
  requirePermission('documents.upload'),
  uploadPdfMiddleware.single('file'),
  productsController.uploadDocument
);

router.get('/:id', requirePermission('documents.view'), productsController.getProductById);

router.get('/:id/documents', requirePermission('documents.view'), productsController.getProductDocuments);

router.get('/:id/current-document', requirePermission('documents.view'), productsController.getCurrentDocument);

router.post(
  '/:id/documents',
  requireRoles(Role.SUPER_ADMIN, Role.DOCUMENTATION_MANAGER),
  requirePermission('documents.upload'),
  uploadPdfMiddleware.single('file'),
  productsController.uploadDocument
);

router.post(
  '/:id/calc-sheets/bulk',
  requireRoles(Role.SUPER_ADMIN, Role.DOCUMENTATION_MANAGER),
  requirePermission('documents.upload'),
  uploadPdfMiddleware.array('files', 50),
  (req, res, next) => productsController.bulkUploadCalcSheets(req, res, next)
);

router.delete('/:id', requirePermission('documents.delete'), productsController.deleteProduct);

export default router;
