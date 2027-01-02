'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  FileText,
  FileSpreadsheet,
  CheckCircle2,
  ShieldCheck,
  Lock,
  PanelLeft,
  RefreshCw,
  AlertTriangle,
  Download,
  UploadCloud,
  Save,
  Send,
  Edit3,
} from 'lucide-react';
import {
  ParsedWorkbookPayload,
  SampleCalcSheetSummary,
  SampleWorkspaceResponse,
  SheetUpdateItem,
  sampleCalcSheetsService,
} from '@/services/sample-calc-sheets.service';
import { productService } from '@/services/product.service';
import { ExcelSheetEditor } from './ExcelSheetEditor';
import { WordSheetEditor } from './WordSheetEditor';
import { cn } from '@/lib/utils';

interface TestExecutionWorkspaceModalProps {
  isOpen: boolean;
  sampleId: string | null;
  mode?: 'analyst' | 'review';
  userRole?: string;
  onClose: () => void;
  onUpdated?: () => void;
}

function formatStatusBadge(status: string) {
  switch (status) {
    case 'APPROVED':
      return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    case 'CHECKED':
      return 'bg-indigo-100 text-indigo-800 border-indigo-200';
    case 'SUBMITTED':
      return 'bg-blue-100 text-blue-800 border-blue-200';
    default:
      return 'bg-amber-100 text-amber-800 border-amber-200';
  }
}

export function TestExecutionWorkspaceModal({
  isOpen,
  sampleId,
  mode = 'analyst',
  userRole = '',
  onClose,
  onUpdated,
}: TestExecutionWorkspaceModalProps) {
  const [workspace, setWorkspace] = useState<SampleWorkspaceResponse | null>(null);
  const [selectedSheetId, setSelectedSheetId] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<ParsedWorkbookPayload | null>(null);
  const [selectedSheet, setSelectedSheet] = useState<SampleCalcSheetSummary | null>(null);
  const [showAtmSplit, setShowAtmSplit] = useState(false);

  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [loadingSheet, setLoadingSheet] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingSheetFile, setIsUploadingSheetFile] = useState(false);
  const [isReviewAction, setIsReviewAction] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [wordCellValues, setWordCellValues] = useState<Record<string, string>>({});
  const [savedWordCellValues, setSavedWordCellValues] = useState<Record<string, string>>({});
  const [isWordEditing, setIsWordEditing] = useState(false);
  const sheetUploadInputRef = useRef<HTMLInputElement | null>(null);

  const upperRole = String(userRole || '').toUpperCase();
  const canCheck =
    mode === 'review' &&
    ['ADMIN', 'SUPER_ADMIN', 'MANAGER', 'QC_MANAGER', 'DEPUTY_MANAGER', 'ASSISTANT_MANAGER'].includes(
      upperRole
    );
  const canApprove = mode === 'review' && ['ADMIN', 'SUPER_ADMIN', 'HOD'].includes(upperRole);

  const loadWorkspace = async (sid: string, preserveSheetId?: string | null) => {
    setLoadingWorkspace(true);
    setBanner(null);
    try {
      const ws = await sampleCalcSheetsService.getWorkspace(sid);
      setWorkspace(ws);
      const nextSheet =
        ws.sheets.find((s) => s.id === preserveSheetId) || ws.sheets[0] || null;
      setSelectedSheetId(nextSheet ? nextSheet.id : null);
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to load Test Execution Workspace.',
      });
    } finally {
      setLoadingWorkspace(false);
    }
  };

  useEffect(() => {
    if (isOpen && sampleId) {
      setWorkspace(null);
      setWorkbook(null);
      setSelectedSheet(null);
      setShowAtmSplit(false);
      setIsWordEditing(false);
      loadWorkspace(sampleId);
    }
  }, [isOpen, sampleId]);

  useEffect(() => {
    if (!isOpen || !selectedSheetId) {
      setWorkbook(null);
      setSelectedSheet(null);
      setIsWordEditing(false);
      return;
    }
    let cancelled = false;
    setIsWordEditing(false);
    setLoadingSheet(true);
    sampleCalcSheetsService
      .getSheetWorkbook(selectedSheetId)
      .then((res) => {
        if (!cancelled) {
          setSelectedSheet(res.sheet);
          setWorkbook(res.workbook);
          const vals = res.workbook?.cellValues || {};
          setWordCellValues(vals);
          setSavedWordCellValues(vals);
        }
      })
      .catch((err: any) => {
        if (!cancelled) {
          setBanner({
            type: 'error',
            text: err?.message || 'Failed to parse calculation sheet.',
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingSheet(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedSheetId]);

  if (!isOpen || !sampleId) return null;

  const handleSaveDraft = async (updates: SheetUpdateItem[]) => {
    if (!selectedSheetId) return;
    setIsSaving(true);
    setBanner(null);
    try {
      const updatedSheet = await sampleCalcSheetsService.saveDraft(selectedSheetId, updates);
      const wbRes = await sampleCalcSheetsService.getSheetWorkbook(selectedSheetId);
      setSelectedSheet(wbRes.sheet);
      setWorkbook(wbRes.workbook);
      const vals = wbRes.workbook?.cellValues || {};
      setWordCellValues(vals);
      setSavedWordCellValues(vals);
      if (workspace) {
        setWorkspace({
          ...workspace,
          sheets: workspace.sheets.map((s) => (s.id === updatedSheet.id ? updatedSheet : s)),
        });
      }
      setBanner({ type: 'success', text: `Draft saved for "${updatedSheet.testTitle}".` });
      onUpdated?.();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to save draft.' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitSheet = async (updates: SheetUpdateItem[]) => {
    if (!selectedSheetId) return;
    setIsSubmitting(true);
    setBanner(null);
    try {
      const updatedSheet = await sampleCalcSheetsService.submitSheet(selectedSheetId, updates);
      const wbRes = await sampleCalcSheetsService.getSheetWorkbook(selectedSheetId);
      setSelectedSheet(wbRes.sheet);
      setWorkbook(wbRes.workbook);
      const vals = wbRes.workbook?.cellValues || {};
      setWordCellValues(vals);
      setSavedWordCellValues(vals);
      setIsWordEditing(false);
      if (workspace) {
        setWorkspace({
          ...workspace,
          sheets: workspace.sheets.map((s) => (s.id === updatedSheet.id ? updatedSheet : s)),
        });
      }
      setBanner({
        type: 'success',
        text: `Sheet "${updatedSheet.testTitle}" submitted for Manager verification.`,
      });
      onUpdated?.();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to submit calculation sheet.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitTest = async () => {
    if (!workspace) return;
    setIsSubmitting(true);
    setBanner(null);
    try {
      const res = await sampleCalcSheetsService.submitAll(workspace.sample.id);
      await loadWorkspace(workspace.sample.id, selectedSheetId);
      if (selectedSheetId) {
        const wbRes = await sampleCalcSheetsService.getSheetWorkbook(selectedSheetId);
        setSelectedSheet(wbRes.sheet);
        setWorkbook(wbRes.workbook);
      }
      setBanner({
        type: 'success',
        text: `Test submitted & locked (${res.updatedCount} sheet(s)). Prepared By: ${res.preparedByName}. Sent to Manager review queue.`,
      });
      onUpdated?.();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to submit test.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckSample = async () => {
    if (!workspace) return;
    setIsReviewAction(true);
    setBanner(null);
    try {
      await sampleCalcSheetsService.checkSample(workspace.sample.id);
      await loadWorkspace(workspace.sample.id, selectedSheetId);
      setBanner({
        type: 'success',
        text: 'All submitted sheets marked as CHECKED (Manager Verified). Ready for HOD approval.',
      });
      onUpdated?.();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to mark sample checked.' });
    } finally {
      setIsReviewAction(false);
    }
  };

  const handleApproveSample = async () => {
    if (!workspace) return;
    setIsReviewAction(true);
    setBanner(null);
    try {
      await sampleCalcSheetsService.approveSample(workspace.sample.id);
      await loadWorkspace(workspace.sample.id, selectedSheetId);
      setBanner({
        type: 'success',
        text: 'Sample calculation sheets permanently APPROVED and locked by HOD.',
      });
      onUpdated?.();
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to approve sample sheets.' });
    } finally {
      setIsReviewAction(false);
    }
  };

  const handleUploadCompletedSheetFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedSheetId) return;
    setIsUploadingSheetFile(true);
    setBanner(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const updatedSheet = await sampleCalcSheetsService.uploadSheetFile(selectedSheetId, fd);
      const wbRes = await sampleCalcSheetsService.getSheetWorkbook(selectedSheetId);
      setSelectedSheet(wbRes.sheet);
      setWorkbook(wbRes.workbook);
      setWordCellValues(wbRes.workbook?.cellValues || {});
      if (workspace) {
        setWorkspace({
          ...workspace,
          sheets: workspace.sheets.map((s) => (s.id === updatedSheet.id ? updatedSheet : s)),
        });
      }
      setBanner({
        type: 'success',
        text: `Uploaded updated calculation file "${file.name}" successfully.`,
      });
      onUpdated?.();
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Failed to upload calculation sheet file.',
      });
    } finally {
      setIsUploadingSheetFile(false);
    }
  };

  const sheetReadOnly =
    mode === 'review' ||
    Boolean(selectedSheet?.isLocked) ||
    ['SUBMITTED', 'CHECKED', 'APPROVED'].includes(selectedSheet?.status || '');

  const allSubmittedOrHigher =
    Boolean(workspace?.sheets.length) &&
    workspace!.sheets.every((s) => ['SUBMITTED', 'CHECKED', 'APPROVED'].includes(s.status));
  const hasUnapprovedCheckedOrSubmitted =
    Boolean(workspace?.sheets.length) &&
    workspace!.sheets.some((s) => ['SUBMITTED', 'CHECKED'].includes(s.status));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3">
      <div className="w-full max-w-[96vw] h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              <h2 className="text-sm font-bold tracking-wide">
                Test Execution Workspace —{' '}
                {workspace ? `${workspace.sample.sampleCode} (${workspace.sample.materialName})` : 'Loading...'}
              </h2>
              {workspace && (
                <span className="px-2 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-bold text-teal-300">
                  {workspace.sample.laboratoryType} LAB
                </span>
              )}
            </div>
            {workspace?.linkedProduct && (
              <p className="text-[11px] text-slate-300 mt-0.5">
                Linked Product: <strong>{workspace.linkedProduct.brandName}</strong>
                {workspace.linkedProduct.atmCode ? ` (${workspace.linkedProduct.atmCode})` : ''}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            {workspace?.masterAtm && (
              <button
                type="button"
                onClick={() => setShowAtmSplit((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  showAtmSplit
                    ? 'bg-teal-600 text-white border-teal-500'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                )}
              >
                <PanelLeft className="w-3.5 h-3.5" />
                <span>{showAtmSplit ? 'Hide Master ATM' : 'View Master ATM Side-by-Side'}</span>
              </button>
            )}

            {mode === 'analyst' &&
              workspace?.sheets.some((s) => ['PENDING', 'IN_PROGRESS'].includes(s.status)) && (
                <button
                  type="button"
                  disabled={isSubmitting || isSaving}
                  onClick={handleSubmitTest}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Submitting...' : 'Submit Test'}</span>
                </button>
              )}

            {canCheck && allSubmittedOrHigher && (
              <button
                type="button"
                disabled={isReviewAction}
                onClick={handleCheckSample}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{isReviewAction ? 'Processing...' : 'Checked (Manager Verify)'}</span>
              </button>
            )}

            {canApprove && hasUnapprovedCheckedOrSubmitted && (
              <button
                type="button"
                disabled={isReviewAction}
                onClick={handleApproveSample}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{isReviewAction ? 'Processing...' : 'Approved (HOD Final Lock)'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
              aria-label="Close workspace"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Status Banner */}
        {banner && (
          <div
            className={cn(
              'px-5 py-2 text-xs font-semibold flex items-center justify-between border-b',
              banner.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-rose-50 text-rose-800 border-rose-200'
            )}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-[11px] underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Body */}
        {loadingWorkspace ? (
          <div className="flex-1 flex items-center justify-center text-slate-500 gap-2 text-sm">
            <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
            <span>Loading Test Execution Workspace...</span>
          </div>
        ) : (
          <div className="flex-1 flex overflow-hidden">
            {/* Left Sheet Navigation Sidebar */}
            <div className="w-64 shrink-0 border-r border-slate-200 bg-slate-50 flex flex-col overflow-hidden">
              <div className="px-3 py-2.5 border-b border-slate-200 bg-white">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                  Calculation Sheets ({workspace?.sheets.length || 0})
                </p>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
                {!workspace?.sheets.length ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                    <div className="flex items-center gap-1.5 font-bold mb-1">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>No Calculation Sheets Linked</span>
                    </div>
                    <p className="text-[11px]">
                      Ask Documentation Manager (Asim) to upload Excel (`.xlsx`, `.xlsm`, `.xls`) or Word (`.docx`, `.doc`) Calculation Sheets for this product in{' '}
                      {workspace?.sample.laboratoryType || 'the target'} Lab.
                    </p>
                  </div>
                ) : (
                  workspace.sheets.map((sheet, idx) => (
                    <button
                      key={sheet.id}
                      type="button"
                      onClick={() => setSelectedSheetId(sheet.id)}
                      className={cn(
                        'w-full text-left p-2.5 rounded-xl border transition-all cursor-pointer',
                        selectedSheetId === sheet.id
                          ? 'bg-white border-teal-500 shadow-xs ring-1 ring-teal-500/30'
                          : 'bg-white/70 border-slate-200 hover:bg-white'
                      )}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="text-xs font-bold text-slate-900 line-clamp-2">
                          {idx + 1}. {sheet.testTitle}
                        </span>
                        {sheet.isLocked && <Lock className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />}
                      </div>
                      <div className="mt-1.5 flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'px-1.5 py-0.5 rounded border text-[10px] font-bold',
                            formatStatusBadge(sheet.status)
                          )}
                        >
                          {sheet.status}
                        </span>
                        <span className="text-[10px] text-slate-500 truncate max-w-[110px]">
                          {sheet.originalFileName || sheet.fileName}
                        </span>
                      </div>
                      {(sheet.preparedByName || sheet.checkedByName || sheet.approvedByName) && (
                        <div className="mt-2 pt-1.5 border-t border-slate-100 text-[10px] text-slate-600 space-y-0.5">
                          {sheet.preparedByName && (
                            <p>
                              Prepared: <strong>{sheet.preparedByName}</strong>
                            </p>
                          )}
                          {sheet.checkedByName && (
                            <p>
                              Checked: <strong>{sheet.checkedByName}</strong>
                            </p>
                          )}
                          {sheet.approvedByName && (
                            <p>
                              Approved: <strong>{sheet.approvedByName}</strong>
                            </p>
                          )}
                        </div>
                      )}
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Optional Side-by-Side Master ATM Viewer */}
            {showAtmSplit && workspace?.masterAtm && (
              <div className="w-[42%] shrink-0 border-r border-slate-200 bg-slate-100 flex flex-col">
                <div className="px-3 py-2 bg-slate-800 text-white text-xs font-bold flex items-center justify-between">
                  <span className="flex items-center gap-1.5 truncate">
                    <FileText className="w-3.5 h-3.5 text-teal-400" />
                    Master ATM: {workspace.masterAtm.title}
                  </span>
                  <span className="text-[10px] text-slate-300">Read-Only</span>
                </div>
                <iframe
                  src={productService.getDocumentViewUrl(workspace.masterAtm.id)}
                  className="w-full flex-1 border-0 bg-white"
                  title={workspace.masterAtm.title}
                />
              </div>
            )}

            {/* Main Excel / Word Sheet Pane */}
            <div className="flex-1 p-3 bg-slate-50 overflow-hidden flex flex-col">
              <input
                ref={sheetUploadInputRef}
                type="file"
                accept=".xlsx,.xlsm,.xls,.docx,.doc"
                onChange={handleUploadCompletedSheetFile}
                className="hidden"
              />
              {loadingSheet ? (
                <div className="flex-1 flex items-center justify-center text-slate-500 gap-2 text-sm">
                  <RefreshCw className="w-4 h-4 animate-spin text-teal-600" />
                  <span>Loading calculation sheet...</span>
                </div>
              ) : workbook?.fileType === 'word' ? (
                <div className="flex flex-col h-full bg-white rounded-xl border border-slate-200 overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-200 text-[11px] font-bold text-blue-700">
                        <FileText className="w-3.5 h-3.5" />
                        Word Calculation Sheet
                      </span>
                      <span className="text-xs font-semibold text-slate-700 truncate max-w-[260px]">
                        {workbook.fileName || selectedSheet?.originalFileName || selectedSheet?.fileName}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      {selectedSheetId && (
                        <a
                          href={sampleCalcSheetsService.getSheetFileUrl(selectedSheetId)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold transition-colors"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-600" />
                          <span>Download Word File</span>
                        </a>
                      )}
                      {!sheetReadOnly && (
                        <>
                          {workbook.wordDoc ? (
                            isWordEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isSaving || isSubmitting || isUploadingSheetFile}
                                  onClick={() => {
                                    const payload = Object.entries(wordCellValues).map(
                                      ([cellId, value]) => ({ cellId, value })
                                    ) as any;
                                    handleSaveDraft(payload);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Save className="w-3.5 h-3.5 text-blue-600" />
                                  <span>{isSaving ? 'Saving...' : 'Save Draft'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving || isSubmitting || isUploadingSheetFile}
                                  onClick={() => {
                                    const payload = Object.entries(wordCellValues).map(
                                      ([cellId, value]) => ({ cellId, value })
                                    ) as any;
                                    handleSubmitSheet(payload);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>{isSubmitting ? 'Submitting...' : 'Submit'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isSaving || isSubmitting || isUploadingSheetFile}
                                  onClick={() => {
                                    setWordCellValues(savedWordCellValues);
                                    setIsWordEditing(false);
                                  }}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 hover:border-rose-300 text-slate-700 hover:text-rose-700 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>Cancel</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={isUploadingSheetFile || isSaving || isSubmitting}
                                onClick={() => setIsWordEditing(true)}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit File</span>
                              </button>
                            )
                          ) : (
                            <>
                              {(upperRole === 'SUPER_ADMIN' || upperRole === 'DOCUMENTATION_MANAGER') && (
                                <button
                                  type="button"
                                  disabled={isUploadingSheetFile || isSaving || isSubmitting}
                                  onClick={() => sheetUploadInputRef.current?.click()}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <UploadCloud className="w-3.5 h-3.5" />
                                  <span>{isUploadingSheetFile ? 'Uploading...' : 'Upload Filled Word / Excel'}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isSaving || isSubmitting || isUploadingSheetFile}
                                onClick={() => handleSaveDraft([])}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Save className="w-3.5 h-3.5 text-teal-600" />
                                <span>{isSaving ? 'Saving...' : 'Save Draft'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSaving || isSubmitting || isUploadingSheetFile}
                                onClick={() => handleSubmitSheet([])}
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>{isSubmitting ? 'Submitting...' : 'Submit for Approval'}</span>
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {workbook.wordDoc ? (
                    <div className="flex-1 overflow-auto bg-slate-100 p-4">
                      <WordSheetEditor
                        wordDoc={workbook.wordDoc}
                        values={wordCellValues}
                        onChangeCell={(cellId, val) =>
                          setWordCellValues((prev) => ({ ...prev, [cellId]: val }))
                        }
                        isLocked={sheetReadOnly || !isWordEditing}
                        isFinalLocked={sheetReadOnly}
                      />
                    </div>
                  ) : (
                    <iframe
                      srcDoc={workbook.wordHtml || '<p style="padding:24px;font-family:sans-serif;">No preview available.</p>'}
                      className="w-full flex-1 border-0 bg-white"
                      title={workbook.fileName || 'Word Calculation Sheet'}
                    />
                  )}
                </div>
              ) : workbook ? (
                <ExcelSheetEditor
                  workbook={workbook}
                  readOnly={sheetReadOnly || Boolean(workbook.readOnlyWorkbook)}
                  isSaving={isSaving}
                  isSubmitting={isSubmitting}
                  onSaveDraft={handleSaveDraft}
                  onSubmitSheet={handleSubmitSheet}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
                  Select a calculation sheet from the left panel to begin.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
