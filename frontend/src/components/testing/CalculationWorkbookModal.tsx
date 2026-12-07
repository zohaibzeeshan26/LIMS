'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import {
  calculationExecutionService,
  CalculationExecutionRecord,
} from '@/services/calculation-execution.service';
import { productService } from '@/services/product.service';
import { formatDateTime } from '@/lib/date';
import { cn } from '@/lib/utils';
import {
  FileSpreadsheet,
  Save,
  Send,
  CheckCircle2,
  ShieldCheck,
  Lock,
  Plus,
  Trash2,
  FileText,
  ExternalLink,
  Loader2,
  AlertCircle,
} from 'lucide-react';

export interface SheetRow {
  parameter: string;
  standardValue: string;
  observedValue: string;
  calculatedResult: string;
  specLimit: string;
  status: 'PASS' | 'FAIL' | 'N/A' | '';
}

export interface SheetData {
  id: string;
  title: string;
  rows: SheetRow[];
  notes: string;
}

const DEFAULT_SHEET_TEMPLATES: Array<{ id: string; title: string; defaultRows: SheetRow[] }> = [
  {
    id: 'assay',
    title: 'Assay',
    defaultRows: [
      { parameter: 'Standard Area / Absorbance', standardValue: '', observedValue: '', calculatedResult: '', specLimit: '90.0% - 110.0%', status: '' },
      { parameter: 'Sample Area / Absorbance', standardValue: '', observedValue: '', calculatedResult: '', specLimit: '90.0% - 110.0%', status: '' },
      { parameter: 'Potency / % Assay (w/w or mg)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: '95.0% - 105.0%', status: '' },
    ],
  },
  {
    id: 'dissolution',
    title: 'Dissolution',
    defaultRows: [
      { parameter: 'Vessel 1 - 3 Average (% Released)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NLT 80% (Q)', status: '' },
      { parameter: 'Vessel 4 - 6 Average (% Released)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NLT 80% (Q)', status: '' },
    ],
  },
  {
    id: 'related_substances',
    title: 'Related Substances',
    defaultRows: [
      { parameter: 'Single Maximum Unknown Impurity (%)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NMT 0.2%', status: '' },
      { parameter: 'Total Impurities (%)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NMT 1.0%', status: '' },
    ],
  },
  {
    id: 'weight_variation',
    title: 'Weight Variation',
    defaultRows: [
      { parameter: 'Average Weight (20 Units)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: '±5.0%', status: '' },
      { parameter: 'Min / Max Deviation (%)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Within Limit', status: '' },
    ],
  },
  {
    id: 'water_content',
    title: 'Water Content (KF)',
    defaultRows: [
      { parameter: 'KF Moisture / Loss on Drying (%)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NMT 2.0%', status: '' },
    ],
  },
  {
    id: 'uniformity',
    title: 'Uniformity',
    defaultRows: [
      { parameter: 'Acceptance Value (AV)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NMT 15.0', status: '' },
    ],
  },
  {
    id: 'hardness_friability',
    title: 'Hardness & Friability',
    defaultRows: [
      { parameter: 'Hardness (kp / N)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Report Value', status: '' },
      { parameter: 'Friability (%)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'NMT 1.0%', status: '' },
    ],
  },
  {
    id: 'ph_physical',
    title: 'pH & Physical',
    defaultRows: [
      { parameter: 'pH at 25°C', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Report Value', status: '' },
      { parameter: 'Description / Clarity', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Complies', status: '' },
    ],
  },
  {
    id: 'microbial_lal',
    title: 'Microbial / LAL',
    defaultRows: [
      { parameter: 'Bacterial Endotoxins (EU/mg)', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Complies', status: '' },
    ],
  },
  {
    id: 'summary',
    title: 'Summary',
    defaultRows: [
      { parameter: 'Overall Analytical Disposition', standardValue: '', observedValue: '', calculatedResult: '', specLimit: 'Complies with Monograph', status: '' },
    ],
  },
];

function createInitialSheets(): Record<string, SheetData> {
  const out: Record<string, SheetData> = {};
  for (const tpl of DEFAULT_SHEET_TEMPLATES) {
    out[tpl.id] = {
      id: tpl.id,
      title: tpl.title,
      rows: tpl.defaultRows.map((r) => ({ ...r })),
      notes: '',
    };
  }
  return out;
}

function sheetHasData(sheet?: SheetData): boolean {
  if (!sheet) return false;
  if (sheet.notes && sheet.notes.trim().length > 0) return true;
  return sheet.rows.some(
    (r) =>
      r.standardValue.trim() !== '' ||
      r.observedValue.trim() !== '' ||
      r.calculatedResult.trim() !== '' ||
      r.status !== ''
  );
}

interface CalculationWorkbookModalProps {
  isOpen: boolean;
  onClose: () => void;
  sampleId: string | null;
  mode?: 'analyst' | 'manager' | 'hod';
  onUpdated?: () => void;
}

export function CalculationWorkbookModal({
  isOpen,
  onClose,
  sampleId,
  mode = 'analyst',
  onUpdated,
}: CalculationWorkbookModalProps) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [sampleInfo, setSampleInfo] = useState<any>(null);
  const [execution, setExecution] = useState<CalculationExecutionRecord | null>(null);
  const [linkedProduct, setLinkedProduct] = useState<any>(null);
  const [templateDoc, setTemplateDoc] = useState<any>(null);

  const [activeTabId, setActiveTabId] = useState<string>('assay');
  const [sheets, setSheets] = useState<Record<string, SheetData>>(createInitialSheets);
  const [overallRemarks, setOverallRemarks] = useState('');

  useEffect(() => {
    if (!isOpen || !sampleId) return;
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    setActiveTabId('assay');

    calculationExecutionService
      .getBySample(sampleId)
      .then((res) => {
        setSampleInfo(res.sample);
        setExecution(res.execution);
        setLinkedProduct(res.linkedProduct);
        setTemplateDoc(res.templateDoc);
        setOverallRemarks(res.execution?.remarks || '');

        const savedSheets = res.execution?.sheetsData?.sheets;
        if (savedSheets && typeof savedSheets === 'object') {
          const base = createInitialSheets();
          for (const key of Object.keys(base)) {
            if (savedSheets[key]) {
              base[key] = {
                ...base[key],
                ...savedSheets[key],
                rows: Array.isArray(savedSheets[key].rows) ? savedSheets[key].rows : base[key].rows,
              };
            }
          }
          setSheets(base);
        } else {
          setSheets(createInitialSheets());
        }
      })
      .catch((err: any) => {
        setErrorMsg(err?.message || 'Failed to load calculation workbook.');
      })
      .finally(() => setLoading(false));
  }, [isOpen, sampleId]);

  const isLocked =
    Boolean(execution?.isLocked) ||
    execution?.status === 'APPROVED' ||
    mode !== 'analyst';

  const activeSheet = sheets[activeTabId] || sheets['assay'];

  const filledCount = useMemo(
    () => Object.values(sheets).filter((s) => sheetHasData(s)).length,
    [sheets]
  );

  const updateRow = (idx: number, field: keyof SheetRow, value: string) => {
    if (isLocked) return;
    setSheets((prev) => {
      const curr = prev[activeTabId];
      const nextRows = curr.rows.map((r, i) => (i === idx ? { ...r, [field]: value } : r));
      return {
        ...prev,
        [activeTabId]: { ...curr, rows: nextRows },
      };
    });
  };

  const addRow = () => {
    if (isLocked) return;
    setSheets((prev) => {
      const curr = prev[activeTabId];
      return {
        ...prev,
        [activeTabId]: {
          ...curr,
          rows: [
            ...curr.rows,
            {
              parameter: '',
              standardValue: '',
              observedValue: '',
              calculatedResult: '',
              specLimit: '',
              status: '',
            },
          ],
        },
      };
    });
  };

  const removeRow = (idx: number) => {
    if (isLocked) return;
    setSheets((prev) => {
      const curr = prev[activeTabId];
      if (curr.rows.length <= 1) return prev;
      return {
        ...prev,
        [activeTabId]: {
          ...curr,
          rows: curr.rows.filter((_, i) => i !== idx),
        },
      };
    });
  };

  const handleSaveDraft = async () => {
    if (!sampleId || isLocked) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await calculationExecutionService.saveDraft(
        sampleId,
        { sheets },
        overallRemarks
      );
      setExecution(res);
      setSuccessMsg('Draft saved to PostgreSQL.');
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save draft.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitExecution = async () => {
    if (!sampleId || isLocked) return;
    if (filledCount === 0) {
      setErrorMsg('Please fill at least one calculation sheet before submitting.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await calculationExecutionService.submitExecution(
        sampleId,
        { sheets },
        overallRemarks
      );
      setExecution(res);
      setSuccessMsg('Execution submitted for Manager check (`SUBMITTED_FOR_CHECK`).');
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit calculation execution.');
    } finally {
      setSaving(false);
    }
  };

  const handleManagerCheck = async () => {
    if (!execution?.id) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await calculationExecutionService.checkVerify(execution.id);
      setExecution(res);
      setSuccessMsg('Checked & verified. Forwarded to HOD (`PENDING_HOD_APPROVAL`).');
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to verify execution.');
    } finally {
      setSaving(false);
    }
  };

  const handleHodApprove = async () => {
    if (!execution?.id) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await calculationExecutionService.approveExecution(execution.id);
      setExecution(res);
      setSuccessMsg('Final HOD Approval stamped. Calculation workbook is now locked.');
      onUpdated?.();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to approve execution.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Multi-Sheet Analytical Calculation Workbook"
      subtitle={
        sampleInfo
          ? `${sampleInfo.accessionNo || sampleInfo.sampleCode} • ${sampleInfo.nomenclature || sampleInfo.materialName} (${sampleInfo.laboratoryType || 'GENERAL'} Lab)`
          : 'Loading sample execution...'
      }
      maxWidth="4xl"
    >
      {loading ? (
        <div className="py-16 text-center text-slate-500">
          <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
          <p className="text-xs font-medium">Loading master calculation workbook...</p>
        </div>
      ) : (
        <div className="space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
          {successMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Auto-Linked Master Product & Template Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-bold">
                Status: {execution?.status || 'DRAFT'}
              </span>
              {execution?.isLocked && (
                <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-white font-bold inline-flex items-center gap-1">
                  <Lock className="w-3 h-3" /> Locked (Approved)
                </span>
              )}
              {linkedProduct ? (
                <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-teal-800 border border-teal-200 font-semibold">
                  Auto-Linked Product: {linkedProduct.brandName}
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-lg bg-white text-slate-500 border border-slate-200">
                  Generic 10-Sheet Analytical Template
                </span>
              )}
            </div>

            {templateDoc && (
              <a
                href={productService.getDocumentViewUrl(templateDoc.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-2.5 py-1 rounded-lg bg-white hover:bg-teal-50 text-teal-700 border border-teal-200 font-bold inline-flex items-center gap-1.5"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Open Linked Master Doc ({templateDoc.documentNumber || templateDoc.title})</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>

          {/* 10 Sheet Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-slate-200">
            {DEFAULT_SHEET_TEMPLATES.map((tpl) => {
              const isActive = activeTabId === tpl.id;
              const hasContent = sheetHasData(sheets[tpl.id]);
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setActiveTabId(tpl.id)}
                  className={cn(
                    'px-3 py-1.5 rounded-t-lg text-xs font-bold whitespace-nowrap border border-b-0 transition-all cursor-pointer inline-flex items-center gap-1.5',
                    isActive
                      ? 'bg-navy-900 text-white border-navy-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  )}
                >
                  <span>{tpl.title}</span>
                  {hasContent && (
                    <span
                      className={cn(
                        'w-2 h-2 rounded-full',
                        isActive ? 'bg-teal-400' : 'bg-emerald-500'
                      )}
                      title="Sheet contains entered data"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Active Calculation Sheet Grid */}
          <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
            <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-teal-600" />
                <span className="text-xs font-bold text-slate-900">
                  Sheet: {activeSheet.title}
                </span>
                <span className="text-[11px] text-slate-500">
                  (Leave non-applicable sheets blank)
                </span>
              </div>
              {!isLocked && (
                <button
                  type="button"
                  onClick={addRow}
                  className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Row</span>
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-50/70 border-b border-slate-200 text-[10px] font-bold uppercase text-slate-500">
                  <tr>
                    <th className="py-2 px-3">Parameter / Calculation Step</th>
                    <th className="py-2 px-3">Standard / Ref</th>
                    <th className="py-2 px-3">Observed Reading</th>
                    <th className="py-2 px-3">Calculated Result</th>
                    <th className="py-2 px-3">Spec Limit</th>
                    <th className="py-2 px-3">Status</th>
                    {!isLocked && <th className="py-2 px-2 text-center">Del</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSheet.rows.map((row, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={row.parameter}
                          onChange={(e) => updateRow(idx, 'parameter', e.target.value)}
                          placeholder="Parameter name"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={row.standardValue}
                          onChange={(e) => updateRow(idx, 'standardValue', e.target.value)}
                          placeholder="Std"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 font-mono text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={row.observedValue}
                          onChange={(e) => updateRow(idx, 'observedValue', e.target.value)}
                          placeholder="Observed"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 font-mono text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={row.calculatedResult}
                          onChange={(e) => updateRow(idx, 'calculatedResult', e.target.value)}
                          placeholder="Result"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 font-mono font-bold text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          type="text"
                          disabled={isLocked}
                          value={row.specLimit}
                          onChange={(e) => updateRow(idx, 'specLimit', e.target.value)}
                          placeholder="Limit"
                          className="w-full px-2 py-1.5 rounded border border-slate-200 font-mono text-xs disabled:bg-slate-50"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <select
                          disabled={isLocked}
                          value={row.status}
                          onChange={(e) => updateRow(idx, 'status', e.target.value)}
                          className="px-2 py-1.5 rounded border border-slate-200 text-xs font-bold bg-white disabled:bg-slate-50"
                        >
                          <option value="">—</option>
                          <option value="PASS">PASS</option>
                          <option value="FAIL">FAIL</option>
                          <option value="N/A">N/A</option>
                        </select>
                      </td>
                      {!isLocked && (
                        <td className="py-2 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeRow(idx)}
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 bg-slate-50/60 border-t border-slate-100">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Sheet Notes / Observations ({activeSheet.title})
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={activeSheet.notes}
                onChange={(e) =>
                  setSheets((prev) => ({
                    ...prev,
                    [activeTabId]: { ...prev[activeTabId], notes: e.target.value },
                  }))
                }
                placeholder="Optional sheet notes or calculation remarks..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-200 text-xs bg-white disabled:bg-slate-50"
              />
            </div>
          </div>

          {/* 3-Tier cGMP Electronic Signature Footer */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs">
            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-400">Prepared By</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {execution?.preparedByName || 'Pending Analyst Submission'}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {execution?.preparedAt ? formatDateTime(execution.preparedAt, 'dd/MM/yyyy HH:mm') : '—'}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-400">Checked By</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {execution?.checkedByName || 'Pending Manager Verification'}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {execution?.checkedAt ? formatDateTime(execution.checkedAt, 'dd/MM/yyyy HH:mm') : '—'}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-slate-200">
              <div className="text-[10px] font-bold uppercase text-slate-400">Approved By</div>
              <div className="font-bold text-slate-900 mt-0.5">
                {execution?.approvedByName || 'Pending HOD Approval'}
              </div>
              <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                {execution?.approvedAt ? formatDateTime(execution.approvedAt, 'dd/MM/yyyy HH:mm') : '—'}
              </div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] text-slate-500 font-medium">
              {filledCount} of {DEFAULT_SHEET_TEMPLATES.length} sheets populated
            </span>

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={onClose}>
                Close
              </Button>

              {mode === 'analyst' && !isLocked && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={handleSaveDraft}
                    className="border-slate-300"
                  >
                    <Save className="w-3.5 h-3.5 mr-1" />
                    <span>Save Draft</span>
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={saving}
                    onClick={handleSubmitExecution}
                    className="bg-blue-600 hover:bg-blue-700 text-white font-bold"
                  >
                    <Send className="w-3.5 h-3.5 mr-1" />
                    <span>Submit Execution</span>
                  </Button>
                </>
              )}

              {mode === 'manager' && execution?.status === 'SUBMITTED_FOR_CHECK' && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={handleManagerCheck}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                  <span>Checked / Verify</span>
                </Button>
              )}

              {mode === 'hod' && execution?.status === 'PENDING_HOD_APPROVAL' && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={saving}
                  onClick={handleHodApprove}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <ShieldCheck className="w-3.5 h-3.5 mr-1" />
                  <span>Approve</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
