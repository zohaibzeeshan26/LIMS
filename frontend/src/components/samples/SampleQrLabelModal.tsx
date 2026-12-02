'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Printer, Download, QrCode, ShieldCheck } from 'lucide-react';
import { formatDateTime } from '@/lib/date';

interface SampleQrLabelModalProps {
  isOpen: boolean;
  onClose: () => void;
  qrDataUrl?: string;
  sampleCode: string;
  accessionNo?: string | null;
  nomenclature: string;
  lotNumber?: string;
  mfgDate?: string | null;
  expDate?: string | null;
  laboratoryName: string;
  sectionName: string;
  samplingDate: string;
  sampleQty?: number | string;
  unit?: string;
  priority?: string | null;
}

export function SampleQrLabelModal({
  isOpen,
  onClose,
  qrDataUrl,
  sampleCode,
  accessionNo,
  nomenclature,
  lotNumber,
  mfgDate,
  expDate,
  laboratoryName,
  sectionName,
  samplingDate,
  sampleQty,
  unit,
  priority,
}: SampleQrLabelModalProps) {
  const [generatedQrUrl, setGeneratedQrUrl] = useState<string>(qrDataUrl || '');

  useEffect(() => {
    let active = true;
    if (!isOpen || !sampleCode) return;

    const expFormatted = expDate ? formatDateTime(expDate, 'dd/MM/yyyy') : 'N/A';
    const qrPayload = JSON.stringify({
      lab: 'Citi Pharma QC Lab',
      sampleId: sampleCode,
      accessionNo: accessionNo || 'N/A',
      product: nomenclature || 'Pharmaceutical Sample',
      batchNo: lotNumber || 'N/A',
      expDate: expFormatted,
      priority: priority || 'ROUTINE',
    });

    QRCode.toDataURL(qrPayload, {
      width: 240,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setGeneratedQrUrl(url);
      })
      .catch(() => {
        if (active && qrDataUrl) setGeneratedQrUrl(qrDataUrl);
      });

    return () => {
      active = false;
    };
  }, [isOpen, sampleCode, accessionNo, nomenclature, lotNumber, expDate, priority, qrDataUrl]);

  const effectiveQrUrl = generatedQrUrl || qrDataUrl || '';

  const handlePrint = () => {
    const originalTitle = document.title;
    const safeSampleId = (sampleCode || 'SAMPLE').replace(/\//g, '-');
    const safeAccession = accessionNo ? `_${accessionNo.replace(/\//g, '-')}` : '';
    document.title = `${safeSampleId}${safeAccession}`;

    const restoreTitle = () => {
      document.title = originalTitle;
      window.removeEventListener('afterprint', restoreTitle);
    };
    window.addEventListener('afterprint', restoreTitle);

    try {
      window.print();
    } finally {
      setTimeout(restoreTitle, 1000);
    }
  };

  const handleDownload = () => {
    if (!effectiveQrUrl) return;
    const a = document.createElement('a');
    a.href = effectiveQrUrl;
    a.download = `QR_${sampleCode || 'SAMPLE'}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const isUrgent = (priority || '').toUpperCase() === 'URGENT' || (priority || '').toUpperCase() === 'STAT';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Pharmaceutical Sample QR Label Preview"
      maxWidth="md"
      zIndexClass="z-[130]"
    >
      <style jsx global>{`
        @media print {
          @page {
            margin: 6mm;
          }
          html,
          body {
            height: auto !important;
            min-height: 0 !important;
            overflow: visible !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
          }
          body * {
            visibility: hidden !important;
          }
          #printable-sample-label,
          #printable-sample-label * {
            visibility: visible !important;
          }
          #printable-sample-label {
            position: fixed !important;
            top: 0 !important;
            left: 0 !important;
            transform: none !important;
            width: 380px !important;
            max-width: 100% !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            border: 2px solid #000 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            margin: 0 !important;
            padding: 14px !important;
          }
        }
      `}</style>
      <div className="space-y-4 print:space-y-0">
        {/* Printable Physical Thermal Label Card */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex justify-center print:p-0 print:bg-transparent print:border-0 print:block">
          <div
            id="printable-sample-label"
            className="w-full max-w-sm bg-white p-4 rounded-xl border-2 border-slate-900 shadow-md text-slate-900 font-sans print:shadow-none print:border-black print:m-0"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b-2 border-slate-900 pb-2 mb-2.5">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-slate-900" />
                <span className="font-extrabold text-xs uppercase tracking-wider">
                  Citi Pharma QC Lab
                </span>
              </div>
              <span
                className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                  isUrgent
                    ? 'bg-amber-100 text-amber-900 border-amber-400'
                    : 'bg-slate-900 text-white border-slate-900'
                }`}
              >
                {isUrgent ? 'URGENT' : 'ROUTINE'}
              </span>
            </div>

            {/* Label Body with QR Code */}
            <div className="flex items-start gap-3">
              {/* QR Code Canvas / Image */}
              <div className="shrink-0 flex flex-col items-center text-center">
                {effectiveQrUrl ? (
                  <img
                    src={effectiveQrUrl}
                    alt={`QR Code for ${sampleCode}`}
                    className="w-24 h-24 rounded border border-slate-300 bg-white p-1"
                  />
                ) : (
                  <div className="w-24 h-24 rounded border border-slate-300 bg-slate-100 flex items-center justify-center">
                    <QrCode className="h-8 w-8 text-slate-400" />
                  </div>
                )}
                <span className="text-[8px] font-mono font-bold text-slate-600 mt-1">
                  {sampleCode}
                </span>
              </div>

              {/* Sample Details */}
              <div className="flex-1 min-w-0 space-y-1 text-xs">
                <div className="grid grid-cols-2 gap-1.5">
                  <div>
                    <span className="text-[8px] font-bold text-slate-400 uppercase block">Sample ID</span>
                    <span className="font-mono font-extrabold text-xs text-slate-900 tracking-tight block truncate">
                      {sampleCode || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-[8px] font-bold text-slate-400 uppercase block">Accession No.</span>
                    <span className="font-mono font-bold text-[11px] text-slate-800 block truncate">
                      {accessionNo || '—'}
                    </span>
                  </div>
                </div>

                <div>
                  <span className="text-[8px] font-bold text-slate-400 uppercase block">Product / Material Name</span>
                  <span className="font-bold text-xs text-slate-900 block truncate" title={nomenclature}>
                    {nomenclature || 'Pharmaceutical Sample'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[8px]">Batch No.</span>
                    <span className="font-mono font-bold text-slate-800 truncate block">
                      {lotNumber || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[8px]">Quantity</span>
                    <span className="font-mono font-bold text-slate-800 truncate block">
                      {sampleQty ? `${sampleQty} ${unit || ''}` : 'Standard'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[8px]">Received Date</span>
                    <span className="font-mono font-semibold text-slate-800 truncate block">
                      {samplingDate || '—'}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-400 uppercase block text-[8px]">EXP Date</span>
                    <span className="font-mono font-bold text-rose-700 truncate block">
                      {expDate ? formatDateTime(expDate, 'dd/MM/yyyy') : '—'}
                    </span>
                  </div>
                </div>

                <div className="pt-1 border-t border-slate-200 text-[9px] text-slate-600 flex justify-between items-center">
                  <span className="font-semibold truncate">{laboratoryName}</span>
                  <span className="font-mono text-[8px] text-slate-500">{sectionName}</span>
                </div>
              </div>
            </div>

            {/* Footer status string */}
            <div className="mt-2.5 pt-1.5 border-t border-dashed border-slate-300 flex items-center justify-between text-[9px] font-mono text-slate-500">
              <span>MFG: {mfgDate ? formatDateTime(mfgDate, 'dd/MM/yyyy') : '—'}</span>
              <span className="font-semibold text-slate-700">PENDING QC TESTING</span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-end gap-2 pt-1 border-t border-slate-100">
          <Button
            type="button"
            variant="secondary"
            onClick={handleDownload}
            className="text-xs px-3 py-2 flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download PNG</span>
          </Button>

          <Button
            type="button"
            variant="primary"
            onClick={handlePrint}
            className="text-xs px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>Print Label</span>
          </Button>
        </div>
      </div>
    </Modal>
  );
}
