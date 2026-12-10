import { Request, Response, NextFunction } from 'express';
import { sampleCalcSheetsService } from '../services/sample-calc-sheets.service';

export class SampleCalcSheetsController {
  async getWorkspace(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.getSampleWorkspace(
        String(req.params.sampleId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getSheetWorkbook(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.getSheetWorkbook(
        String(req.params.sheetId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async saveDraft(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.saveSheetDraft(
        String(req.params.sheetId),
        req.body.updates || [],
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async submitSheet(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.submitSheet(
        String(req.params.sheetId),
        req.body.updates,
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async submitSampleAll(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.submitAllSampleSheets(
        String(req.params.sampleId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getQueue(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.getExecutionQueue(req.query, req.user);
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async checkSample(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.checkSampleSheets(
        String(req.params.sampleId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async approveSample(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await sampleCalcSheetsService.approveSampleSheets(
        String(req.params.sampleId),
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
}

export const sampleCalcSheetsController = new SampleCalcSheetsController();

