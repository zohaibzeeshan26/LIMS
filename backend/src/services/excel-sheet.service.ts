import ExcelJS from 'exceljs';
import fs from 'fs';
import path from 'path';
import { AppError } from '../middlewares/error.middleware';

const xlsx = require('xlsx');

export interface ParsedCell {
  address: string;
  row: number;
  col: number;
  value: string | number | boolean | null;
  formula?: string;
  numFmt?: string;
  locked: boolean;
  isFormula: boolean;
  bold?: boolean;
  italic?: boolean;
  align?: string;
  bgColor?: string;
  textColor?: string;
  rowSpan?: number;
  colSpan?: number;
  hiddenByMerge?: boolean;
}

export interface ParsedWorksheet {
  name: string;
  protected: boolean;
  rowCount: number;
  colCount: number;
  colWidths: number[];
  cells: ParsedCell[][];
}

export interface ParsedWorkbookPayload {
  fileType?: 'excel' | 'word';
  readOnlyWorkbook?: boolean;
  fileName?: string;
  wordHtml?: string;
  sheets: ParsedWorksheet[];
}

function argbToCss(argb?: string): string | undefined {
  if (!argb || typeof argb !== 'string') return undefined;
  const clean = argb.trim();
  if (clean.length === 8) {
    // AARRGGBB -> #RRGGBB
    return `#${clean.slice(2)}`;
  }
  if (clean.length === 6) {
    return `#${clean}`;
  }
  return undefined;
}

function extractPrimitiveValue(raw: any): string | number | boolean | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'boolean') return raw;
  if (raw instanceof Date) return raw.toISOString().slice(0, 10);
  if (typeof raw === 'object') {
    if ('result' in raw) return extractPrimitiveValue(raw.result);
    if ('richText' in raw && Array.isArray(raw.richText)) {
      return raw.richText.map((t: any) => t.text || '').join('');
    }
    if ('text' in raw) return String(raw.text);
  }
  return String(raw);
}

export class ExcelSheetService {
  async parseWorkbook(filePath: string): Promise<ParsedWorkbookPayload> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Calculation sheet file not found on disk: ${filePath}`);
    }

    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.xls') {
      const legacyWb = xlsx.readFile(filePath);
      const sheets: ParsedWorksheet[] = (legacyWb.SheetNames || []).map((name: string) => {
        const sheet = legacyWb.Sheets[name];
        const rows: any[][] = xlsx.utils.sheet_to_json(sheet, { header: 1, defval: null }) || [];
        const maxRows = Math.max(rows.length, 15);
        const maxCols = Math.max(
          8,
          rows.reduce((acc: number, r: any[]) => Math.max(acc, Array.isArray(r) ? r.length : 0), 0)
        );
        const colWidths = Array.from({ length: maxCols }, () => 120);
        const cells: ParsedCell[][] = [];
        for (let r = 1; r <= maxRows; r++) {
          const srcRow = rows[r - 1] || [];
          const rowArr: ParsedCell[] = [];
          for (let c = 1; c <= maxCols; c++) {
            const addr = xlsx.utils.encode_cell({ r: r - 1, c: c - 1 });
            rowArr.push({
              address: addr,
              row: r,
              col: c,
              value: extractPrimitiveValue(srcRow[c - 1]),
              locked: true,
              isFormula: false,
            });
          }
          cells.push(rowArr);
        }
        return {
          name,
          protected: true,
          rowCount: maxRows,
          colCount: maxCols,
          colWidths,
          cells,
        };
      });
      return { fileType: 'excel', readOnlyWorkbook: true, sheets };
    }

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);

    const sheets: ParsedWorksheet[] = [];

    for (const ws of wb.worksheets) {
      const isProtected = Boolean((ws as any).sheetProtection?.sheet);
      const maxRows = Math.max(ws.rowCount || 1, 15);
      const maxCols = Math.max(ws.columnCount || 1, 8);

      const colWidths: number[] = [];
      for (let c = 1; c <= maxCols; c++) {
        const w = ws.getColumn(c).width;
        colWidths.push(w ? Math.min(Math.max(Math.round(w * 8), 64), 320) : 110);
      }

      // Parse merged cell ranges
      const mergeMap = new Map<string, { rowSpan: number; colSpan: number }>();
      const hiddenSet = new Set<string>();
      const merges: string[] = (ws.model as any)?.merges || [];
      for (const m of merges) {
        const [startAddr, endAddr] = m.split(':');
        if (!startAddr || !endAddr) continue;
        const startCell = ws.getCell(startAddr);
        const endCell = ws.getCell(endAddr);
        const r1 = Number(startCell.row);
        const c1 = Number(startCell.col);
        const r2 = Number(endCell.row);
        const c2 = Number(endCell.col);
        mergeMap.set(`${r1}:${c1}`, { rowSpan: r2 - r1 + 1, colSpan: c2 - c1 + 1 });
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            if (r !== r1 || c !== c1) hiddenSet.add(`${r}:${c}`);
          }
        }
      }

      const cells: ParsedCell[][] = [];
      for (let r = 1; r <= maxRows; r++) {
        const rowArr: ParsedCell[] = [];
        for (let c = 1; c <= maxCols; c++) {
          const cell = ws.getCell(r, c);
          const hasFormula = Boolean(cell.formula);
          const cellLockedFlag = cell.protection?.locked;
          // In protected sheets, Excel treats undefined protection.locked as locked (true)
          const isLocked = hasFormula || (isProtected ? cellLockedFlag !== false : false);
          const mergeInfo = mergeMap.get(`${r}:${c}`);

          const fillObj = cell.fill as any;
          const bgColor =
            fillObj?.type === 'pattern' && fillObj?.fgColor?.argb
              ? argbToCss(fillObj.fgColor.argb)
              : undefined;

          rowArr.push({
            address: cell.address,
            row: r,
            col: c,
            value: extractPrimitiveValue(cell.value),
            formula: cell.formula ? `=${cell.formula}` : undefined,
            numFmt: cell.numFmt,
            locked: isLocked,
            isFormula: hasFormula,
            bold: Boolean(cell.font?.bold),
            italic: Boolean(cell.font?.italic),
            align: cell.alignment?.horizontal || undefined,
            bgColor,
            textColor: argbToCss((cell.font?.color as any)?.argb),
            rowSpan: mergeInfo?.rowSpan,
            colSpan: mergeInfo?.colSpan,
            hiddenByMerge: hiddenSet.has(`${r}:${c}`),
          });
        }
        cells.push(rowArr);
      }

      sheets.push({
        name: ws.name,
        protected: isProtected,
        rowCount: maxRows,
        colCount: maxCols,
        colWidths,
        cells,
      });
    }

    return { fileType: 'excel', sheets };
  }

  async writeWorkbookUpdates(
    filePath: string,
    updates: Array<{ sheetName: string; address: string; value: string | number | null }>
  ): Promise<void> {
    if (!fs.existsSync(filePath)) {
      throw new Error(`Calculation sheet file not found on disk: ${filePath}`);
    }

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);

    for (const upd of updates || []) {
      const ws = wb.getWorksheet(upd.sheetName) || wb.worksheets[0];
      if (!ws) continue;
      const cell = ws.getCell(upd.address);
      const isProtected = Boolean((ws as any).sheetProtection?.sheet);
      const isLocked = Boolean(cell.formula) || (isProtected ? cell.protection?.locked !== false : false);

      // Strict cell-level lock enforcement: never allow modifying locked or formula cells
      if (isLocked) {
        throw new AppError(
          `Cell ${upd.address} on sheet "${ws.name}" is locked or contains a formula and cannot be modified.`,
          403
        );
      }

      if (upd.value === null || upd.value === undefined || upd.value === '') {
        cell.value = null;
      } else if (typeof upd.value === 'number') {
        cell.value = upd.value;
      } else {
        const trimmed = String(upd.value).trim();
        const asNum = Number(trimmed);
        cell.value = trimmed !== '' && !isNaN(asNum) ? asNum : trimmed;
      }
    }

    await wb.xlsx.writeFile(filePath);
  }
}

export const excelSheetService = new ExcelSheetService();
