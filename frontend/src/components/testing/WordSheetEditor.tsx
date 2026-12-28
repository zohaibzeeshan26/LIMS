'use client';

import React, { useEffect, useRef } from 'react';
import { Lock, Edit3 } from 'lucide-react';

export interface ParsedWordDocumentData {
  headerHtml: string;
  bodyHtml: string;
  footerHtml: string;
  pageStyle: {
    widthPx: number;
    paddingTopPx: number;
    paddingRightPx: number;
    paddingBottomPx: number;
    paddingLeftPx: number;
  };
  editableCells: Array<{
    cellId: string;
    tableIndex: number;
    rowIndex: number;
    colIndex: number;
    align?: string;
    fontSizePx?: number;
  }>;
}

interface WordSheetEditorProps {
  wordDoc: ParsedWordDocumentData;
  values: Record<string, string>;
  onChangeCell: (cellId: string, value: string) => void;
  isLocked: boolean;
  isFinalLocked?: boolean;
}

export function WordSheetEditor({
  wordDoc,
  values,
  onChangeCell,
  isLocked,
  isFinalLocked = false,
}: WordSheetEditorProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const valuesRef = useRef<Record<string, string>>(values);
  const onChangeRef = useRef(onChangeCell);

  valuesRef.current = values;
  onChangeRef.current = onChangeCell;

  // Hydrate auto-detected empty bordered table cells with interactive inputs (or locked text)
  useEffect(() => {
    const container = bodyRef.current;
    if (!container) return;

    const editableTds = Array.from(
      container.querySelectorAll<HTMLTableCellElement>('td[data-word-editable="true"]')
    );

    for (const td of editableTds) {
      const cellId = td.getAttribute('data-cell-id');
      if (!cellId) continue;

      const align = td.getAttribute('data-align') || 'left';
      const fontPx = td.getAttribute('data-font-px') || '13';
      const currentVal = valuesRef.current[cellId] || '';

      td.innerHTML = '';

      if (isLocked) {
        const span = document.createElement('div');
        span.style.whiteSpace = 'pre-wrap';
        span.style.wordBreak = 'break-word';
        span.style.textAlign = align === 'both' ? 'justify' : align;
        span.style.fontSize = `${fontPx}px`;
        span.style.padding = '2px 4px';
        span.style.minHeight = '20px';
        span.textContent = currentVal;
        td.appendChild(span);
      } else {
        const input = document.createElement('textarea');
        input.rows = 1;
        input.value = currentVal;
        input.setAttribute('data-word-input-cell', cellId);
        input.setAttribute('aria-label', `Editable cell ${cellId}`);
        input.style.width = '100%';
        input.style.minHeight = '24px';
        input.style.resize = 'none';
        input.style.overflow = 'hidden';
        input.style.border = '1px dashed rgba(59, 130, 246, 0.35)';
        input.style.borderRadius = '3px';
        input.style.backgroundColor = 'rgba(239, 246, 255, 0.35)';
        input.style.padding = '3px 5px';
        input.style.fontFamily = 'inherit';
        input.style.fontSize = `${fontPx}px`;
        input.style.lineHeight = '1.35';
        input.style.textAlign = align === 'both' ? 'justify' : align;
        input.style.color = '#0f172a';
        input.style.display = 'block';
        input.style.boxSizing = 'border-box';
        input.style.transition = 'background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease';

        const autoResize = () => {
          input.style.height = 'auto';
          input.style.height = `${Math.max(24, input.scrollHeight)}px`;
        };

        input.addEventListener('mouseenter', () => {
          if (document.activeElement !== input) {
            input.style.backgroundColor = 'rgba(219, 234, 254, 0.55)';
            input.style.borderColor = 'rgba(37, 99, 235, 0.6)';
          }
        });
        input.addEventListener('mouseleave', () => {
          if (document.activeElement !== input) {
            input.style.backgroundColor = 'rgba(239, 246, 255, 0.35)';
            input.style.borderColor = 'rgba(59, 130, 246, 0.35)';
          }
        });
        input.addEventListener('focus', () => {
          input.style.outline = 'none';
          input.style.backgroundColor = 'rgba(239, 246, 255, 0.85)';
          input.style.border = '1px solid #2563eb';
          input.style.boxShadow = '0 0 0 2px rgba(37, 99, 235, 0.18)';
        });
        input.addEventListener('blur', () => {
          input.style.backgroundColor = 'rgba(239, 246, 255, 0.35)';
          input.style.border = '1px dashed rgba(59, 130, 246, 0.35)';
          input.style.boxShadow = 'none';
        });
        input.addEventListener('input', () => {
          autoResize();
          onChangeRef.current(cellId, input.value);
        });

        td.appendChild(input);
        requestAnimationFrame(autoResize);
      }
    }
  }, [wordDoc.bodyHtml, isLocked]);

  // Keep DOM inputs synced if values reset externally
  useEffect(() => {
    const container = bodyRef.current;
    if (!container) return;
    if (isLocked) {
      const editableTds = container.querySelectorAll<HTMLTableCellElement>('td[data-word-editable="true"]');
      editableTds.forEach((td) => {
        const cellId = td.getAttribute('data-cell-id');
        if (cellId && td.firstElementChild) {
          td.firstElementChild.textContent = values[cellId] || '';
        }
      });
    } else {
      const inputs = container.querySelectorAll<HTMLTextAreaElement>('textarea[data-word-input-cell]');
      inputs.forEach((inp) => {
        const cellId = inp.getAttribute('data-word-input-cell');
        if (cellId && inp.value !== (values[cellId] || '')) {
          inp.value = values[cellId] || '';
        }
      });
    }
  }, [values, isLocked]);

  const editableCount = wordDoc.editableCells?.length || 0;

  return (
    <div className="flex flex-col items-center gap-3">
      {/* Status Banner */}
      <div className="w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200 text-[11px] text-slate-600">
        <div className="flex items-center gap-1.5">
          {isLocked ? (
            <>
              <Lock className="w-3.5 h-3.5 text-slate-500" />
              <span className="font-semibold text-slate-700">
                {isFinalLocked
                  ? 'Document Locked (Read-Only) — Submitted / Approved Record'
                  : 'Read-Only Preview — Click "Edit File" to enter results in blank table cells'}
              </span>
            </>
          ) : (
            <>
              <Edit3 className="w-3.5 h-3.5 text-blue-600" />
              <span>
                <strong className="text-blue-700">Edit Mode Active</strong> •{' '}
                <strong className="text-slate-800">{editableCount}</strong> auto-detected blank table{' '}
                {editableCount === 1 ? 'cell' : 'cells'} editable • All headers, logos, and text are locked
              </span>
            </>
          )}
        </div>
      </div>

      {/* Paper Document Container */}
      <div className="w-full overflow-x-auto pb-4">
        <div
          className="mx-auto bg-white border border-slate-300 shadow-md rounded-sm text-slate-900"
          style={{
            width: `${wordDoc.pageStyle.widthPx}px`,
            minWidth: `${wordDoc.pageStyle.widthPx}px`,
            paddingTop: `${wordDoc.pageStyle.paddingTopPx}px`,
            paddingRight: `${wordDoc.pageStyle.paddingRightPx}px`,
            paddingBottom: `${wordDoc.pageStyle.paddingBottomPx}px`,
            paddingLeft: `${wordDoc.pageStyle.paddingLeftPx}px`,
            fontFamily: 'Calibri, "Segoe UI", Arial, sans-serif',
            fontSize: '14px',
          }}
        >
          {/* Locked Header */}
          {wordDoc.headerHtml && (
            <div
              className="mb-3 pb-2 border-b border-slate-200/80 select-none"
              dangerouslySetInnerHTML={{ __html: wordDoc.headerHtml }}
            />
          )}

          {/* Body with Auto-Detected Editable Table Cells */}
          <div
            ref={bodyRef}
            className="docx-rendered-body"
            dangerouslySetInnerHTML={{ __html: wordDoc.bodyHtml }}
          />

          {/* Locked Footer */}
          {wordDoc.footerHtml && (
            <div
              className="mt-4 pt-2 border-t border-slate-200/80 text-xs text-slate-600 select-none"
              dangerouslySetInnerHTML={{ __html: wordDoc.footerHtml }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

