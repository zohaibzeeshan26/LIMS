import { Router } from 'express';
import { productsController } from '../controllers/products.controller';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';

const router = Router();

router.use((req, res, next) => {
  if (!req.headers.authorization && req.query.token) {
    req.headers.authorization = `Bearer ${req.query.token}`;
  }
  authenticateToken(req, res, next);
});

// Pending document deletion requests (Super Admin & HOD only)
router.get(
  '/pending/deletions',
  requirePermission('documents.approve_deletion'),
  productsController.getPendingDeletionRequests
);

// Deletion updates & statuses
router.get(
  '/updates/deletions',
  requireAnyPermission('documents.approve_deletion', 'documents.delete'),
  productsController.getDeletionUpdates
);

router.get('/:id', requirePermission('documents.view'), productsController.getDocumentById);

router.get('/:id/file', requirePermission('documents.view'), productsController.streamDocumentFile);

// Approve / Reject document deletion (Super Admin & HOD only)
router.post(
  '/:id/approve-deletion',
  requirePermission('documents.approve_deletion'),
  productsController.approveDeletion
);

router.post(
  '/:id/reject-deletion',
  requirePermission('documents.approve_deletion'),
  productsController.rejectDeletion
);

// Withdraw pending deletion request (Requester / Documentation role)
router.patch(
  '/:id/withdraw-delete',
  requireAnyPermission('documents.delete', 'documents.approve_deletion'),
  productsController.withdrawDeletion
);

router.delete('/:id', requirePermission('documents.delete'), productsController.deleteDocument);

export default router;
