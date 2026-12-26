'use client';

import React, { useState, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TablePaginationProps {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onLimitChange?: (nextLimit: number) => void;
  limitOptions?: number[];
  isLoading?: boolean;
  itemLabel?: string;
  className?: string;
}

type PaginationItem = number | 'ellipsis-left' | 'ellipsis-right';

export function buildPaginationItems(currentPage: number, totalPages: number): PaginationItem[] {
  const safeTotal = Math.max(1, totalPages);
  const safeCurrent = Math.min(Math.max(1, currentPage), safeTotal);

  if (safeTotal <= 7) {
    return Array.from({ length: safeTotal }, (_, i) => i + 1);
  }

  const items: PaginationItem[] = [1];

  if (safeCurrent > 3) {
    items.push('ellipsis-left');
  }

  const windowStart = Math.max(2, safeCurrent - 1);
  const windowEnd = Math.min(safeTotal - 1, safeCurrent + 1);

  for (let p = windowStart; p <= windowEnd; p++) {
    items.push(p);
  }

  if (safeCurrent < safeTotal - 2) {
    items.push('ellipsis-right');
  }

  if (safeTotal > 1) {
    items.push(safeTotal);
  }

  return items;
}

export function TablePagination({
  page,
  limit,
  total,
  totalPages,
  onPageChange,
  onLimitChange,
  limitOptions = [25, 50, 100],
  isLoading = false,
  itemLabel = 'records',
  className,
}: TablePaginationProps) {
  const safeTotalPages = Math.max(1, totalPages);
  const safePage = Math.min(Math.max(1, page), safeTotalPages);
  const [jumpInput, setJumpInput] = useState<string>(String(safePage));

  useEffect(() => {
    setJumpInput(String(safePage));
  }, [safePage]);

  const items = buildPaginationItems(safePage, safeTotalPages);
  const startRecord = total > 0 ? (safePage - 1) * limit + 1 : 0;
  const endRecord = total > 0 ? Math.min(safePage * limit, total) : 0;

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(jumpInput.replace(/[^\d]/g, ''), 10);
    if (!isNaN(parsed)) {
      const clamped = Math.min(Math.max(1, parsed), safeTotalPages);
      setJumpInput(String(clamped));
      if (clamped !== safePage) {
        onPageChange(clamped);
      }
    } else {
      setJumpInput(String(safePage));
    }
  };

  return (
    <div
      className={cn(
        'px-3.5 py-2 border-t border-slate-200/80 flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 bg-white text-xs',
        className
      )}
    >
      <div className="flex items-center gap-3 flex-wrap text-slate-500 whitespace-nowrap shrink-0">
        {total > 0 ? (
          <span>
            Showing <strong className="text-slate-800">{startRecord.toLocaleString('en-US')}</strong> to{' '}
            <strong className="text-slate-800">{endRecord.toLocaleString('en-US')}</strong> of{' '}
            <strong className="text-slate-800">{total.toLocaleString('en-US')}</strong> {itemLabel}
          </span>
        ) : (
          <span>0 {itemLabel}</span>
        )}

        {onLimitChange && (
          <label className="inline-flex items-center gap-1.5 pl-2.5 border-l border-slate-200 text-slate-500 whitespace-nowrap">
            <span>Rows per page:</span>
            <select
              aria-label="Rows per page"
              disabled={isLoading}
              value={limit}
              onChange={(e) => onLimitChange(Number(e.target.value))}
              className="h-7 px-1.5 text-xs font-semibold rounded-md border border-slate-200 bg-white text-slate-800 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none cursor-pointer disabled:opacity-60"
            >
              {limitOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap whitespace-nowrap">
        {/* Previous Button */}
        <button
          type="button"
          disabled={safePage <= 1 || isLoading}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className={cn(
            'px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0',
            safePage <= 1 || isLoading
              ? 'border-slate-200 text-slate-300 cursor-not-allowed'
              : 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
          )}
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <span>Previous</span>
        </button>

        {/* Smart Truncated Page Numbers */}
        <div className="flex items-center gap-1 whitespace-nowrap">
          {items.map((item) => {
            if (item === 'ellipsis-left' || item === 'ellipsis-right') {
              return (
                <span key={item} className="text-slate-400 px-1 select-none whitespace-nowrap">
                  ...
                </span>
              );
            }
            const isCurrent = safePage === item;
            return (
              <button
                key={`page-${item}`}
                type="button"
                disabled={isLoading}
                onClick={() => onPageChange(item)}
                className={cn(
                  'min-w-[28px] px-2 h-7 rounded-lg text-xs font-semibold flex items-center justify-center transition-colors cursor-pointer whitespace-nowrap shrink-0',
                  isCurrent
                    ? 'bg-navy-900 text-white'
                    : 'border border-slate-200 text-slate-600 hover:bg-slate-50'
                )}
              >
                {item.toLocaleString('en-US')}
              </button>
            );
          })}
        </div>

        {/* Next Button */}
        <button
          type="button"
          disabled={safePage >= safeTotalPages || isLoading}
          onClick={() => onPageChange(Math.min(safeTotalPages, safePage + 1))}
          className={cn(
            'px-2.5 py-1 rounded-lg border text-xs font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0',
            safePage >= safeTotalPages || isLoading
              ? 'border-slate-200 text-slate-300 cursor-not-allowed'
              : 'border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer'
          )}
        >
          <span>Next</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        {/* Quick Go to Page Input */}
        <form
          onSubmit={handleJumpSubmit}
          className="flex items-center gap-1.5 pl-2 ml-1 border-l border-slate-200 text-slate-500 whitespace-nowrap shrink-0"
        >
          <span>Page</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Go to page"
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value.replace(/[^\d]/g, ''))}
            onBlur={() => setJumpInput(String(safePage))}
            className="w-12 h-7 px-1.5 text-center text-xs font-mono font-semibold rounded-md border border-slate-200 bg-white text-slate-800 focus:border-navy-900 focus:ring-1 focus:ring-navy-900 outline-none"
          />
          <span>of {safeTotalPages.toLocaleString('en-US')}</span>
        </form>
      </div>
    </div>
  );
}

