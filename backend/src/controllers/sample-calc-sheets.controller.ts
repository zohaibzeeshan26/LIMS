import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import { sampleCalcSheetsService } from '../services/sample-calc-sheets.service';
import { AppError } from '../middlewares/error.middleware';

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

  async getSheetFile(req: Request, res: Response, next: NextFunction) {
    try {
      const fileInfo = await sampleCalcSheetsService.getSheetFileDetails(
        String(req.params.sheetId),
        req.user
      );
      res.setHeader('Content-Type', fileInfo.mimeType);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(fileInfo.fileName)}"`
      );
      res.setHeader('Content-Length', fileInfo.fileSize);
      if (fileInfo.buffer) {
        res.send(fileInfo.buffer);
        return;
      }
      const stream = fs.createReadStream(fileInfo.filePath);
      stream.on('error', next);
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }

  async uploadSheetFile(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw new AppError('Calculation sheet file is required', 400);
      }
      const result = await sampleCalcSheetsService.replaceSheetFile(
        String(req.params.sheetId),
        req.file,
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

  async uploadSampleCoa(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        throw new AppError('COA file is required.', 400);
      }
      const result = await sampleCalcSheetsService.uploadSampleCoa(
        String(req.params.sampleId),
        req.file,
        req.user
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  }

  async getSampleCoaFile(req: Request, res: Response, next: NextFunction) {
    try {
      const info = await sampleCalcSheetsService.getSampleCoaFile(
        String(req.params.sampleId),
        req.user
      );
      const isDownload = req.query.download === 'true';
      res.setHeader('Content-Type', info.mimeType);
      res.setHeader(
        'Content-Disposition',
        `${isDownload ? 'attachment' : 'inline'}; filename="${encodeURIComponent(info.fileName)}"`
      );
      res.setHeader('Content-Length', info.fileSize);
      const stream = fs.createReadStream(info.filePath);
      stream.on('error', next);
      stream.pipe(res);
    } catch (err) {
      next(err);
    }
  }
}

export const sampleCalcSheetsController = new SampleCalcSheetsController();

