'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/context/AuthContext';
import { getUserLabAccess } from '@/types/lims';
import {
  calculationExecutionService,
  CalculationExecutionRecord,
} from '@/services/calculation-execution.service';
import { CalculationWorkbookModal } from '@/components/testing/CalculationWorkbookModal';
import { TestExecutionWorkspaceModal } from '@/components/testing/TestExecutionWorkspaceModal';
import { sampleCalcSheetsService } from '@/services/sample-calc-sheets.service';
import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { TablePagination } from '@/components/ui/TablePagination';
import { formatDateTime } from '@/lib/date';
import { cn } from '@/lib/utils';
import {
  FileCheck2,
  Search,
  Eye,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Clock,
  FlaskConical,
  Loader2,
  Building2,
  AlertCircle,
  X,
} from 'lucide-react';

function SampleExecutedContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userLabAccess = getUserLabAccess(user);
  const userRole = (user?.role || '').toUpperCase();

  const isHodOrAdmin =
    userRole === 'HOD' || userRole === 'SUPER_ADMIN' || userRole === 'ADMIN';
  const isManager =
    isHodOrAdmin ||
    userRole === 'DEPUTY_MANAGER' ||
    userRole === 'ASSISTANT_MANAGER' ||
    userRole === 'MANAGER' ||
    userRole === 'SHIFT_INCHARGE';

  const [labFilter, setLabFilter] = useState<string>(
    userLabAccess !== 'ALL' ? userLabAccess : 'ALL'
  );
  const [statusFilter, setStatusFilter] = useState<string>(
    userRole === 'HOD' ? 'PENDING_HOD_APPROVAL' : 'ALL'
  );
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [processingRowId, setProcessingRowId] = useState<string | null>(null);
  const LIMIT = 25;

  useEffect(() => {
    if (userLabAccess !== 'ALL') {
      setLabFilter(userLabAccess);
    }
  }, [userLabAccess]);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['sample-executed-list', labFilter, statusFilter, debouncedSearch, page],
    queryFn: () =>
      calculationExecutionService.getAll({
        laboratory: labFilter !== 'ALL' ? labFilter : undefined,
        status: statusFilter,
        search: debouncedSearch || undefined,
        page,
        limit: LIMIT,
      }),
    refetchInterval: 30000,
  });

  const executions = data?.data || [];
  const meta = data?.meta || { total: 0, page: 1, limit: LIMIT, totalPages: 1 };

  const [workspaceSampleId, setWorkspaceSampleId] = useState<string | null>(null);
  const { data: excelQueueData, refetch: refetchExcelQueue } = useQuery({
    queryKey: ['sample-calc-sheets-queue', debouncedSearch],
    queryFn: () =>
      sampleCalcSheetsService.getQueue({
        search: debouncedSearch || undefined,
        limit: 25,
      }),
    refetchInterval: 30000,
  });
  const excelQueueSamples = excelQueueData?.data || [];

  const handleQuickCheck = async (exec: CalculationExecutionRecord) => {
    setProcessingRowId(exec.id);
    setActionMsg(null);
    try {
      await calculationExecutionService.checkVerify(exec.id);
      setActionMsg({
        type: 'success',
        text: `Verified ${exec.sample?.accessionNo || exec.sample?.sampleCode} and forwarded to HOD.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sample-executed-list'] }),
        queryClient.invalidateQueries({ queryKey: ['sample-calc-sheets-queue'] }),
      ]);
      setTimeout(() => setActionMsg(null), 5000);
    } catch (err: any) {
      setActionMsg({
        type: 'error',
        text: err?.message || 'Failed to verify execution.',
      });
    } finally {
      setProcessingRowId(null);
    }
  };

  const handleQuickApprove = async (exec: CalculationExecutionRecord) => {
    setProcessingRowId(exec.id);
    setActionMsg(null);
    try {
      await calculationExecutionService.approveExecution(exec.id);
      setActionMsg({
        type: 'success',
        text: `Approved & locked ${exec.sample?.accessionNo || exec.sample?.sampleCode}.`,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['sample-executed-list'] }),
        queryClient.invalidateQueries({ queryKey: ['sample-calc-sheets-queue'] }),
      ]);
      setTimeout(() => setActionMsg(null), 5000);
    } catch (err: any) {
      setActionMsg({
        type: 'error',
        text: err?.message || 'Failed to approve execution.',
      });
    } finally {
      setProcessingRowId(null);
    }
  };

  const getWorkbookMode = (exec?: CalculationExecutionRecord | null): 'manager' | 'hod' => {
    if (!exec) return 'manager';
    if (isHodOrAdmin && exec.status === 'PENDING_HOD_APPROVAL') return 'hod';
    return 'manager';
  };

  const activeSelectedExec = executions.find((e) => e.sampleId === selectedSampleId) || null;

  return (
    <RoleRouteGuard
      allowedRoles={[
        'SUPER_ADMIN',
        'ADMIN',
        'HOD',
        'MANAGER',
        'DEPUTY_MANAGER',
        'ASSISTANT_MANAGER',
        'SHIFT_INCHARGE',
      ]}
      requiredPermissions={['testing.view', 'testing.execute', 'testing.verify', 'batches.view', 'batches.approve']}
      moduleName="Sample Executed & Calculation Verification"
    >
      <div className="space-y-5">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-navy-950 tracking-tight flex items-center gap-2">
              <FileCheck2 className="h-6 w-6 text-indigo-600" />
              <span>Sample Executed — Calculation Review &amp; Approval</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {userLabAccess !== 'ALL'
                ? `Scoped strictly to ${userLabAccess} Lab • Manager Check & HOD Approval Trail`
                : 'Enterprise Queue across General, Penicillin, and Cephalosporin Labs'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5" />
              <span>{userLabAccess === 'ALL' ? 'All 3 Laboratories' : `${userLabAccess} Lab`}</span>
            </span>
          </div>
        </div>

        {actionMsg && (
          <div
            className={cn(
              'p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2',
              actionMsg.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            )}
          >
            <div className="flex items-center gap-2">
              {actionMsg.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{actionMsg.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setActionMsg(null)}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Filter Bar */}
        <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'ALL', label: 'All Executed' },
              { key: 'SUBMITTED_FOR_CHECK', label: 'Submitted for Check' },
              { key: 'PENDING_HOD_APPROVAL', label: 'Pending HOD Approval' },
              { key: 'APPROVED', label: 'Approved & Locked' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusFilter(tab.key);
                  setPage(1);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer',
                  statusFilter === tab.key
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {userLabAccess === 'ALL' && (
              <select
                value={labFilter}
                onChange={(e) => {
                  setLabFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700"
              >
                <option value="ALL">All Labs</option>
                <option value="GENERAL">General Lab</option>
                <option value="PENICILLIN">Penicillin Lab</option>
                <option value="CEPHALOSPORIN">Cephalosporin Lab</option>
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search sample, batch, analyst..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs w-56 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Executions Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500 tracking-wider">
                <tr>
                  <th className="py-3 px-4">Sample / Accession</th>
                  <th className="py-3 px-4">Product / Material</th>
                  <th className="py-3 px-4">Laboratory</th>
                  <th className="py-3 px-4">Prepared By (Analyst)</th>
                  <th className="py-3 px-4">Checked By (Manager)</th>
                  <th className="py-3 px-4">Approved By (HOD)</th>
                  <th className="py-3 px-4">Workflow Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {isLoading || isFetching ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-indigo-600" />
                      <span>Loading executed calculations...</span>
                    </td>
                  </tr>
                ) : executions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-500">
                      No executed calculation records found for this filter.
                    </td>
                  </tr>
                ) : (
                  executions.map((exec) => (
                    <tr key={exec.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-mono font-bold text-navy-950">
                          {exec.sample?.accessionNo || exec.sample?.sampleCode}
                        </div>
                        <div className="text-[10px] font-mono text-slate-500">
                          Lot: {exec.sample?.lotNumber || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {exec.sample?.nomenclature || exec.sample?.materialName}
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-bold">
                          {exec.laboratoryType}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{exec.preparedByName || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {exec.preparedAt ? formatDateTime(exec.preparedAt, 'dd/MM HH:mm') : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{exec.checkedByName || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {exec.checkedAt ? formatDateTime(exec.checkedAt, 'dd/MM HH:mm') : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">{exec.approvedByName || '—'}</div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {exec.approvedAt ? formatDateTime(exec.approvedAt, 'dd/MM HH:mm') : ''}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {exec.status === 'SUBMITTED_FOR_CHECK' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                            <Clock className="w-3 h-3" /> Submitted for Check
                          </span>
                        )}
                        {exec.status === 'PENDING_HOD_APPROVAL' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                            <FlaskConical className="w-3 h-3" /> Pending HOD Approval
                          </span>
                        )}
                        {exec.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                            <Lock className="w-3 h-3" /> Approved &amp; Locked
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedSampleId(exec.sampleId)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </button>

                          {isManager && exec.status === 'SUBMITTED_FOR_CHECK' && (
                            <button
                              type="button"
                              disabled={processingRowId === exec.id}
                              onClick={() => handleQuickCheck(exec)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {processingRowId === exec.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3 h-3" />
                              )}
                              <span>Checked / Verify</span>
                            </button>
                          )}

                          {isHodOrAdmin && exec.status === 'PENDING_HOD_APPROVAL' && (
                            <button
                              type="button"
                              disabled={processingRowId === exec.id}
                              onClick={() => handleQuickApprove(exec)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {processingRowId === exec.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" />
                              )}
                              <span>Approve</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <TablePagination
            page={meta.page}
            totalPages={meta.totalPages}
            total={meta.total}
            limit={LIMIT}
            onPageChange={setPage}
            itemLabel="executions"
          />
        </div>

        {/* Excel Calculation Sheets Queue (Prepared -> Checked -> Approved) */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden mt-6">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Excel Calculation Sheets Verification Queue ({excelQueueSamples.length})
              </h2>
              <p className="text-xs text-slate-500">
                Analyst-submitted `.xlsx` calculation workbooks awaiting Manager Check and HOD Final Approval
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold">
                <tr>
                  <th className="py-2.5 px-4">Sample</th>
                  <th className="py-2.5 px-4">Laboratory</th>
                  <th className="py-2.5 px-4">Sheets Progress</th>
                  <th className="py-2.5 px-4">Prepared By</th>
                  <th className="py-2.5 px-4">Checked By</th>
                  <th className="py-2.5 px-4">Approved By</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {excelQueueSamples.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No Excel calculation sheet samples in queue yet.
                    </td>
                  </tr>
                ) : (
                  excelQueueSamples.map((s: any) => {
                    const sheets = (s.sampleCalcSheets || []) as any[];
                    const allSubmitted = sheets.length > 0 && sheets.every((x) => ['SUBMITTED', 'CHECKED', 'APPROVED'].includes(x.status));
                    const anySubmitted = sheets.some((x) => x.status === 'SUBMITTED');
                    const anyCheckedOrSubmitted = sheets.some((x) => ['SUBMITTED', 'CHECKED'].includes(x.status));
                    const firstPrepared = sheets.find((x) => x.preparedByName)?.preparedByName || '—';
                    const firstChecked = sheets.find((x) => x.checkedByName)?.checkedByName || '—';
                    const firstApproved = sheets.find((x) => x.approvedByName)?.approvedByName || '—';
                    return (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-mono font-bold text-slate-900">{s.sampleCode}</div>
                          <div className="text-[11px] text-slate-500">{s.materialName}</div>
                        </td>
                        <td className="py-3 px-4 font-semibold text-slate-700">{s.laboratoryType}</td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-[10px] font-bold">
                            {sheets.length} Sheet(s)
                          </span>
                        </td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{firstPrepared}</td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{firstChecked}</td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{firstApproved}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setWorkspaceSampleId(s.id)}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              <span>Review Excel &amp; ATM</span>
                            </button>
                            {isManager && allSubmitted && anySubmitted && (
                              <button
                                type="button"
                                disabled={processingRowId === `excel-${s.id}`}
                                onClick={async () => {
                                  setProcessingRowId(`excel-${s.id}`);
                                  setActionMsg(null);
                                  try {
                                    await sampleCalcSheetsService.checkSample(s.id);
                                    setActionMsg({
                                      type: 'success',
                                      text: `Checked ${s.sampleCode} and forwarded to HOD.`,
                                    });
                                    await Promise.all([
                                      refetchExcelQueue(),
                                      queryClient.invalidateQueries({ queryKey: ['sample-executed-list'] }),
                                    ]);
                                  } catch (err: any) {
                                    setActionMsg({
                                      type: 'error',
                                      text: err?.message || 'Failed to mark Excel workbook checked.',
                                    });
                                  } finally {
                                    setProcessingRowId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {processingRowId === `excel-${s.id}` ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <CheckCircle2 className="w-3 h-3" />
                                )}
                                <span>Checked</span>
                              </button>
                            )}
                            {isHodOrAdmin && anyCheckedOrSubmitted && (
                              <button
                                type="button"
                                disabled={processingRowId === `excel-${s.id}`}
                                onClick={async () => {
                                  setProcessingRowId(`excel-${s.id}`);
                                  setActionMsg(null);
                                  try {
                                    await sampleCalcSheetsService.approveSample(s.id);
                                    setActionMsg({
                                      type: 'success',
                                      text: `Approved & locked ${s.sampleCode}.`,
                                    });
                                    await Promise.all([
                                      refetchExcelQueue(),
                                      queryClient.invalidateQueries({ queryKey: ['sample-executed-list'] }),
                                    ]);
                                  } catch (err: any) {
                                    setActionMsg({
                                      type: 'error',
                                      text: err?.message || 'Failed to approve Excel workbook.',
                                    });
                                  } finally {
                                    setProcessingRowId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {processingRowId === `excel-${s.id}` ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <ShieldCheck className="w-3 h-3" />
                                )}
                                <span>Approved</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <CalculationWorkbookModal
        isOpen={!!selectedSampleId}
        onClose={() => setSelectedSampleId(null)}
        sampleId={selectedSampleId}
        mode={getWorkbookMode(activeSelectedExec)}
        onUpdated={() => refetch()}
      />

      <TestExecutionWorkspaceModal
        isOpen={!!workspaceSampleId}
        onClose={() => setWorkspaceSampleId(null)}
        sampleId={workspaceSampleId}
        mode="review"
        userRole={user?.role}
        onUpdated={() => {
          refetch();
          refetchExcelQueue();
        }}
      />
    </RoleRouteGuard>
  );
}

export default function SampleExecutedPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-center text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-indigo-600" />
          <span>Loading Sample Executed Queue...</span>
        </div>
      }
    >
      <SampleExecutedContent />
    </Suspense>
  );
}
