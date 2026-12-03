import { Router } from 'express';
import { productsController, uploadPdfMiddleware } from '../controllers/products.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use(authenticateToken);

router.get('/', requirePermission('documents.view'), productsController.getAllProducts);

router.get('/search', requirePermission('documents.view'), productsController.searchProducts);

router.post('/', requirePermission('documents.create_product'), productsController.createProduct);

router.post(
  '/upload',
  requirePermission('documents.upload'),
  uploadPdfMiddleware.single('file'),
  productsController.uploadDocument
);

router.get('/:id', requirePermission('documents.view'), productsController.getProductById);

router.get('/:id/documents', requirePermission('documents.view'), productsController.getProductDocuments);

router.get('/:id/current-document', requirePermission('documents.view'), productsController.getCurrentDocument);

router.post(
  '/:id/documents',
  requirePermission('documents.upload'),
  uploadPdfMiddleware.single('file'),
  productsController.uploadDocument
);

router.delete('/:id', requirePermission('documents.delete'), productsController.deleteProduct);

export default router;
