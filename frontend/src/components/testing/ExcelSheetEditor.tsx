'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { HyperFormula } from 'hyperformula';
import { Lock, Save, Send, Edit3, AlertCircle } from 'lucide-react';
import {
  ParsedCell,
  ParsedWorkbookPayload,
  SheetUpdateItem,
} from '@/services/sample-calc-sheets.service';
import { cn } from '@/lib/utils';

interface ExcelSheetEditorProps {
  workbook: ParsedWorkbookPayload;
  readOnly?: boolean;
  isSaving?: boolean;
  isSubmitting?: boolean;
  onSaveDraft?: (updates: SheetUpdateItem[]) => Promise<void> | void;
  onSubmitSheet?: (updates: SheetUpdateItem[]) => Promise<void> | void;
}

function colNumberToLetters(col: number): string {
  let n = col;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

export function ExcelSheetEditor({
  workbook,
  readOnly = false,
  isSaving = false,
  isSubmitting = false,
  onSaveDraft,
  onSubmitSheet,
}: ExcelSheetEditorProps) {
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  // Keyed by `${sheetName}::${address}`
  const [draftValues, setDraftValues] = useState<Record<string, string | number | null>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);

  useEffect(() => {
    setDraftValues({});
    setEditingKey(null);
    setActiveSheetIdx(0);
  }, [workbook]);

  const activeSheet = workbook.sheets[activeSheetIdx] || workbook.sheets[0];

  // Build HyperFormula instance across all worksheets in the workbook for live recalculation
  const hfInstance = useMemo(() => {
    try {
      const sheetsData: Record<string, (string | number | boolean | null)[][]> = {};
      for (const ws of workbook.sheets) {
        const matrix: (string | number | boolean | null)[][] = ws.cells.map((row) =>
          row.map((cell) => {
            const key = `${ws.name}::${cell.address}`;
            if (key in draftValues) {
              return draftValues[key];
            }
            if (cell.isFormula && cell.formula) {
              return cell.formula.startsWith('=') ? cell.formula : `=${cell.formula}`;
            }
            return cell.value ?? null;
          })
        );
        sheetsData[ws.name] = matrix;
      }
      return HyperFormula.buildFromSheets(sheetsData, { licenseKey: 'gpl-v3' });
    } catch {
      return null;
    }
  }, [workbook, draftValues]);

  const getComputedDisplayValue = (sheetName: string, cell: ParsedCell): string => {
    const key = `${sheetName}::${cell.address}`;
    if (key in draftValues) {
      const v = draftValues[key];
      return v === null || v === undefined ? '' : String(v);
    }

    if (cell.isFormula && hfInstance) {
      try {
        const sheetId = hfInstance.getSheetId(sheetName);
        if (sheetId !== undefined) {
          const val = hfInstance.getCellValue({
            sheet: sheetId,
            row: cell.row - 1,
            col: cell.col - 1,
          });
          if (val !== null && val !== undefined && typeof val !== 'object') {
            if (typeof val === 'number' && !Number.isInteger(val)) {
              return Number(val.toFixed(4)).toString();
            }
            return String(val);
          }
        }
      } catch {
        // Fallback to stored Excel cached result
      }
    }

    if (cell.value === null || cell.value === undefined) return '';
    if (typeof cell.value === 'number' && !Number.isInteger(cell.value)) {
      return Number(cell.value.toFixed(4)).toString();
    }
    return String(cell.value);
  };

  const pendingUpdates: SheetUpdateItem[] = useMemo(() => {
    return Object.entries(draftValues).map(([k, value]) => {
      const idx = k.indexOf('::');
      const sheetName = k.slice(0, idx);
      const address = k.slice(idx + 2);
      return { sheetName, address, value };
    });
  }, [draftValues]);

  const handleCellChange = (sheetName: string, cell: ParsedCell, rawInput: string) => {
    if (readOnly || cell.locked || cell.isFormula) return;
    const key = `${sheetName}::${cell.address}`;
    let parsed: string | number | null = rawInput;
    if (rawInput.trim() === '') {
      parsed = null;
    } else if (!Number.isNaN(Number(rawInput)) && rawInput.trim() !== '') {
      parsed = Number(rawInput);
    }
    setDraftValues((prev) => ({ ...prev, [key]: parsed }));
  };

  if (!activeSheet) {
    return (
      <div className="p-8 text-center text-sm text-slate-500">
        No worksheets found in this Excel calculation file.
      </div>
    );
  }

  const unlockedCount = activeSheet.cells
    .flat()
    .filter((c) => !c.hiddenByMerge && !c.locked && !c.isFormula).length;

  return (
    <div className="flex flex-col h-full bg-white rounded-xl border border-slate-200 overflow-hidden">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
            <Lock className="w-3.5 h-3.5 text-amber-600" />
            <span>Locked & Formula Cells: Read-Only</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800">
            <Edit3 className="w-3.5 h-3.5 text-emerald-600" />
            <span>{unlockedCount} Editable Input Cell(s)</span>
          </div>
          {pendingUpdates.length > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold">
              <AlertCircle className="w-3 h-3" />
              {pendingUpdates.length} unsaved edit(s)
            </span>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-2">
            {onSaveDraft && (
              <button
                type="button"
                disabled={isSaving || isSubmitting}
                onClick={() => onSaveDraft(pendingUpdates)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5 text-teal-600" />
                <span>{isSaving ? 'Saving...' : 'Save Draft'}</span>
              </button>
            )}
            {onSubmitSheet && (
              <button
                type="button"
                disabled={isSaving || isSubmitting}
                onClick={() => onSubmitSheet(pendingUpdates)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isSubmitting ? 'Submitting...' : 'Submit Sheet'}</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Worksheet Tabs (if multiple tabs in workbook) */}
      {workbook.sheets.length > 1 && (
        <div className="flex items-center gap-1 px-3 py-1.5 bg-slate-100 border-b border-slate-200 overflow-x-auto">
          {workbook.sheets.map((ws, idx) => (
            <button
              key={ws.name}
              type="button"
              onClick={() => setActiveSheetIdx(idx)}
              className={cn(
                'px-3 py-1 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer',
                idx === activeSheetIdx
                  ? 'bg-white text-teal-700 shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:bg-white/60'
              )}
            >
              {ws.name}
            </button>
          ))}
        </div>
      )}

      {/* Spreadsheet Grid */}
      <div className="flex-1 overflow-auto bg-slate-100/50 p-2">
        <table className="border-collapse bg-white shadow-2xs text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100">
            <tr>
              <th className="w-10 min-w-[40px] border border-slate-300 bg-slate-200/80 text-[10px] font-bold text-slate-600 py-1 text-center select-none">
                #
              </th>
              {Array.from({ length: activeSheet.colCount }).map((_, cIdx) => (
                <th
                  key={cIdx}
                  style={{ minWidth: `${Math.max(72, (activeSheet.colWidths[cIdx] || 12) * 7)}px` }}
                  className="border border-slate-300 bg-slate-100 text-[10px] font-bold text-slate-600 py-1 px-2 text-center select-none"
                >
                  {colNumberToLetters(cIdx + 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {activeSheet.cells.map((rowCells, rIdx) => (
              <tr key={rIdx}>
                <td className="border border-slate-300 bg-slate-100 text-[10px] font-bold text-slate-500 text-center px-1.5 py-1 select-none">
                  {rIdx + 1}
                </td>
                {rowCells.map((cell) => {
                  if (cell.hiddenByMerge) return null;
                  const isEditable = !readOnly && !cell.locked && !cell.isFormula;
                  const key = `${activeSheet.name}::${cell.address}`;
                  const isEditing = editingKey === key;
                  const displayVal = getComputedDisplayValue(activeSheet.name, cell);

                  return (
                    <td
                      key={cell.address}
                      rowSpan={cell.rowSpan || 1}
                      colSpan={cell.colSpan || 1}
                      title={
                        cell.isFormula
                          ? `Formula (Read-Only): ${cell.formula}`
                          : cell.locked
                          ? `Locked Cell (${cell.address})`
                          : `Editable Cell (${cell.address})`
                      }
                      style={{
                        backgroundColor:
                          cell.bgColor ||
                          (isEditable ? '#ecfdf5' : cell.isFormula ? '#f8fafc' : undefined),
                        color: cell.textColor || undefined,
                      }}
                      className={cn(
                        'border border-slate-300 px-1.5 py-1 align-middle transition-colors',
                        cell.bold && 'font-bold',
                        cell.italic && 'italic',
                        cell.align === 'center' && 'text-center',
                        cell.align === 'right' && 'text-right',
                        isEditable && 'ring-1 ring-inset ring-emerald-300/80 hover:bg-emerald-50 cursor-text',
                        !isEditable && !cell.bgColor && 'text-slate-700 select-none'
                      )}
                      onClick={() => {
                        if (isEditable) setEditingKey(key);
                      }}
                    >
                      {isEditable && isEditing ? (
                        <input
                          autoFocus
                          type="text"
                          defaultValue={displayVal}
                          onBlur={(e) => {
                            handleCellChange(activeSheet.name, cell, e.target.value);
                            setEditingKey(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleCellChange(activeSheet.name, cell, e.currentTarget.value);
                              setEditingKey(null);
                            } else if (e.key === 'Escape') {
                              setEditingKey(null);
                            }
                          }}
                          className="w-full min-w-[60px] bg-white px-1 py-0.5 text-xs font-semibold text-slate-900 rounded border border-emerald-500 focus:outline-none"
                        />
                      ) : (
                        <span className="block min-h-[18px] whitespace-pre-wrap break-words">
                          {displayVal}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

