import { Router } from 'express';
import { testsService } from '../services/tests.service';
import { batchesService } from '../services/batches.service';
import { oosService } from '../services/oos.service';
import { samplingService } from '../services/sampling.service';
import { prisma } from '../config/prisma';
import { authenticateToken } from '../middlewares/auth.middleware';
import { requireAnyPermission, requirePermission } from '../middlewares/roles.middleware';
import { isAssignedOnlyRole } from '../config/rbac';

const router = Router();

router.use(authenticateToken);

// Analytical Worksheets (scoped to assigned records for Analysts / Sr. Analysts)
router.get('/worksheets', requirePermission('testing.view'), async (req, res, next) => {
  try {
    const user = req.user!;
    const where: any = {};
    if (isAssignedOnlyRole(user.role)) {
      where.OR = [
        { analystId: user.id },
        { sample: { assignedToId: user.id } },
      ];
    }
    const tests = await prisma.sampleTest.findMany({
      where,
      include: {
        sample: {
          select: {
            id: true,
            sampleCode: true,
            materialName: true,
            priority: true,
            assignedToId: true,
            batch: { select: { batchNumber: true } },
          },
        },
        testSpecification: true,
        instrument: true,
        analyst: { select: { id: true, fullName: true, employeeId: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json(tests);
  } catch (err) {
    next(err);
  }
});

router.patch('/worksheets/:id/record-result', requirePermission('testing.execute'), async (req, res, next) => {
  try {
    const result = await testsService.recordResult(String(req.params.id), req.body, req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/worksheets/:id/verify', requirePermission('testing.verify'), async (req, res, next) => {
  try {
    const result = await testsService.verifyTest(String(req.params.id), req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Batches
router.get('/batches', requirePermission('batches.view'), async (req, res, next) => {
  try {
    const result = await batchesService.findAll();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/batches', requirePermission('batches.create'), async (req, res, next) => {
  try {
    const result = await batchesService.create(req.body, req.user);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/batches/:id/release', requirePermission('batches.approve'), async (req, res, next) => {
  try {
    const { decision, notes } = req.body;
    const result = await batchesService.releaseBatch(String(req.params.id), decision, notes, req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/batches/:id/coa', requirePermission('batches.approve'), async (req, res, next) => {
  try {
    const result = await batchesService.issueCoa({ batchId: String(req.params.id) }, req.user);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

// OOS
router.get('/oos', requirePermission('oos.view'), async (req, res, next) => {
  try {
    const result = await oosService.findAll();
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.patch('/oos/:id', requireAnyPermission('oos.edit', 'oos.approve'), async (req, res, next) => {
  try {
    const result = await oosService.update(String(req.params.id), req.body, req.user);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// Analytics Dashboard Summary
router.get(
  '/analytics/dashboard',
  requireAnyPermission('dashboard.view', 'samples.view', 'lab_operations.view'),
  async (req, res, next) => {
    try {
      const metrics = await samplingService.getSampleMetrics(undefined, req.user);
      res.json(metrics);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
