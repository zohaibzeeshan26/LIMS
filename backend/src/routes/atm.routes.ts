import { Router } from 'express';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireRoles } from '../middlewares/roles.middleware';
import { uploadPdfMiddleware } from '../controllers/products.controller';
import { atmEditRequestsService } from '../services/atm-edit-requests.service';
import { AppError } from '../middlewares/error.middleware';
import { Role } from '@prisma/client';

const router = Router();
router.use(authenticateToken);

router.get(
  '/edit-requests/pending',
  requireRoles(Role.SUPER_ADMIN, Role.ADMIN),
  async (_req, res, next) => {
    try {
      const list = await atmEditRequestsService.getPendingRequests();
      res.json(list);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/edit-requests/:requestId/approve',
  requireRoles(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const result = await atmEditRequestsService.approveRequest(
        String(req.params.requestId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/edit-requests/:requestId/reject',
  requireRoles(Role.SUPER_ADMIN, Role.ADMIN),
  async (req, res, next) => {
    try {
      const result = await atmEditRequestsService.rejectRequest(
        String(req.params.requestId),
        req.body?.reason || '',
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.get('/:documentId/edit-status', async (req, res, next) => {
  try {
    const status = await atmEditRequestsService.getEditStatus(
      String(req.params.documentId),
      req.user
    );
    res.json(status);
  } catch (err) {
    next(err);
  }
});

router.post('/:documentId/request-edit', async (req, res, next) => {
  try {
    const created = await atmEditRequestsService.requestEdit(
      String(req.params.documentId),
      req.body?.reason || '',
      req.user
    );
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

router.post(
  '/:documentId/replace',
  uploadPdfMiddleware.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError('Replacement ATM file is required.', 400);
      }
      const result = await atmEditRequestsService.replaceAtmDocument(
        String(req.params.documentId),
        req.file,
        {
          documentNumber: req.body?.documentNumber,
          versionNumber: req.body?.versionNumber,
          versionNotes: req.body?.versionNotes,
        },
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;

