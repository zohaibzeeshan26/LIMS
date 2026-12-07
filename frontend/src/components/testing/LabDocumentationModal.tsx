'use client';

import React, { useState, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Modal } from '@/components/ui/Modal';
import { TablePagination } from '@/components/ui/TablePagination';
import { calculationExecutionService } from '@/services/calculation-execution.service';
import { productService } from '@/services/product.service';
import { formatDateTime } from '@/lib/date';
import { Search, FileText, Eye, Download, Building2, Loader2 } from 'lucide-react';

interface LabDocumentationModalProps {
  isOpen: boolean;
  onClose: () => void;
  laboratory: string;
}

export function LabDocumentationModal({ isOpen, onClose, laboratory }: LabDocumentationModalProps) {
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const LIMIT = 25;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (isOpen) {
      setPage(1);
    }
  }, [isOpen, laboratory]);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['lab-documentation-modal', laboratory, debouncedSearch, page],
    queryFn: () =>
      calculationExecutionService.getLabDocuments({
        laboratory,
        search: debouncedSearch || undefined,
        page,
        limit: LIMIT,
      }),
    enabled: isOpen,
  });

  const docs = data?.data || [];
  const meta = data?.meta || { total: 0, page: 1, limit: LIMIT, totalPages: 1 };

  const labTitle =
    laboratory === 'PENICILLIN'
      ? 'Penicillin Lab'
      : laboratory === 'CEPHALOSPORIN'
      ? 'Cephalosporin Lab'
      : laboratory === 'GENERAL'
      ? 'General Lab'
      : 'All Laboratories';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Lab Documentation — ${labTitle}`}
      subtitle="Active STPs, Specifications, Calculation Sheets & COA Templates (25 per page)"
      maxWidth="4xl"
    >
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by Product Name, Document Number, or Version..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-600"
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-bold text-teal-800 bg-teal-50 px-3 py-2 rounded-lg border border-teal-200">
            <Building2 className="w-3.5 h-3.5" />
            <span>{labTitle}</span>
            <span className="font-mono text-teal-700">({meta.total} Active)</span>
          </div>
        </div>

        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div className="overflow-x-auto max-h-[55vh]">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px] tracking-wider sticky top-0">
                <tr>
                  <th className="py-2.5 px-3">Product Name</th>
                  <th className="py-2.5 px-3">Document Title</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Doc Number</th>
                  <th className="py-2.5 px-3">Version</th>
                  <th className="py-2.5 px-3">Updated</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading || isFetching ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-teal-600" />
                      <span>Loading active lab documents...</span>
                    </td>
                  </tr>
                ) : docs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No active documents found for {labTitle}.
                    </td>
                  </tr>
                ) : (
                  docs.map((doc: any) => (
                    <tr key={doc.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-slate-900">
                        {doc.product?.brandName || doc.productName}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                          <span className="truncate max-w-[220px]" title={doc.title || doc.fileName}>
                            {doc.title || doc.fileName}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold">
                          {doc.category || 'STP'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-700">
                        {doc.documentNumber || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-teal-700">
                        {doc.versionNumber || `v${doc.version || 1}`}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">
                        {formatDateTime(doc.updatedAt, 'dd/MM/yyyy')}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={productService.getDocumentViewUrl(doc.id)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </a>
                          <a
                            href={productService.getDocumentDownloadUrl(doc.id)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[10px] font-bold inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <TablePagination
          page={meta.page}
          totalPages={meta.totalPages}
          total={meta.total}
          limit={LIMIT}
          onPageChange={setPage}
          itemLabel="documents"
        />
      </div>
    </Modal>
  );
}
