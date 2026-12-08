import { Request, Response, NextFunction } from 'express';
import { calculationExecutionsService } from '../services/calculation-executions.service';

export class CalculationExecutionsController {
  async findAll(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await calculationExecutionsService.findAll(req.query, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getBySample(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await calculationExecutionsService.getBySample(String(req.params.sampleId), req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async saveDraft(req: Request, res: Response, next: NextFunction) {
    try {
      const { sheetsData, remarks } = req.body;
      const result = await calculationExecutionsService.saveDraft(
        String(req.params.sampleId),
        sheetsData || {},
        remarks,
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async submitExecution(req: Request, res: Response, next: NextFunction) {
    try {
      const { sheetsData, remarks } = req.body;
      const result = await calculationExecutionsService.submitExecution(
        String(req.params.sampleId),
        sheetsData || {},
        remarks,
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async checkVerify(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await calculationExecutionsService.checkVerify(String(req.params.id), req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async approveExecution(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await calculationExecutionsService.approveExecution(String(req.params.id), req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const calculationExecutionsController = new CalculationExecutionsController();

