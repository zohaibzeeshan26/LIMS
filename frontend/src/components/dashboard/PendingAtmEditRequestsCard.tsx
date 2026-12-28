'use client';

import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { atmService, AtmEditRequestItem } from '@/services/atm.service';
import {
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatDateTime } from '@/lib/date';

interface PendingAtmEditRequestsCardProps {
  className?: string;
  onActionComplete?: () => void;
}

export function PendingAtmEditRequestsCard({
  className,
  onActionComplete,
}: PendingAtmEditRequestsCardProps) {
  const queryClient = useQueryClient();
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const {
    data: pendingRequests = [],
    isLoading,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ['pending-atm-edit-requests'],
    queryFn: () => atmService.getPendingRequests(),
    refetchInterval: 30000,
  });

  const handleApprove = async (req: AtmEditRequestItem) => {
    const confirmed = window.confirm(
      `APPROVE ATM EDIT ACCESS:\n\nGrant ${req.requestedByName || 'Documentation Manager'} one-time permission to edit/replace:\n"${req.document?.fileName || 'ATM Document'}"\nProduct: ${req.document?.productName || '—'}\n\nReason: ${req.reason}`
    );
    if (!confirmed) return;

    setProcessingId(req.id);
    setFeedback(null);
    try {
      await atmService.approveRequest(req.id);
      setFeedback({
        type: 'success',
        message: `Approved ATM edit access for "${req.document?.fileName}".`,
      });
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['navbar-audit-alerts'] });
      onActionComplete?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to approve ATM edit request.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  const handleReject = async (req: AtmEditRequestItem) => {
    const reason = window.prompt(
      `Provide rejection reason for "${req.document?.fileName || 'ATM Document'}":`,
      'Edit request declined by Super Admin.'
    );
    if (reason === null) return;

    setProcessingId(req.id);
    setFeedback(null);
    try {
      await atmService.rejectRequest(req.id, reason);
      setFeedback({
        type: 'success',
        message: `Rejected ATM edit request for "${req.document?.fileName}".`,
      });
      await refetch();
      await queryClient.invalidateQueries({ queryKey: ['navbar-audit-alerts'] });
      onActionComplete?.();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Failed to reject ATM edit request.',
      });
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <div
      className={cn(
        'bg-white rounded-2xl border border-blue-200/80 shadow-xs overflow-hidden',
        className
      )}
    >
      <div className="px-4 py-3 bg-blue-50/60 border-b border-blue-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-slate-900">
              Pending ATM Edit Requests
            </h3>
            <p className="text-[11px] text-slate-500">
              Super Admin approval required before Documentation Manager can replace an ATM
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
            {pendingRequests.length} Pending
          </span>
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer disabled:opacity-50"
            title="Refresh ATM Edit Requests"
          >
            <RotateCcw className={cn('w-3.5 h-3.5', isFetching && 'animate-spin')} />
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={cn(
            'mx-4 mt-3 px-3 py-2 rounded-lg text-xs font-medium border',
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          {feedback.message}
        </div>
      )}

      <div className="p-4">
        {isLoading ? (
          <div className="text-xs text-slate-500 py-4 text-center">Loading ATM edit requests...</div>
        ) : pendingRequests.length === 0 ? (
          <div className="text-xs text-slate-500 py-4 text-center">
            No pending ATM edit requests.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pendingRequests.map((req) => (
              <div
                key={req.id}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <FileText className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {req.document?.fileName || req.document?.title || 'ATM Document'}
                    </span>
                    {req.document?.productName && (
                      <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                        {req.document.productName}
                      </span>
                    )}
                    {req.document?.product?.labName && (
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10px] font-medium">
                        {req.document.product.labName}
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-700">
                    <span className="font-semibold">Reason:</span> {req.reason}
                  </p>

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3 h-3" />
                      Requested by: <strong className="text-slate-700">{req.requestedByName || 'Asim'}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDateTime(req.createdAt, 'dd/MM/yyyy HH:mm')}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={processingId === req.id}
                    onClick={() => handleApprove(req)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    disabled={processingId === req.id}
                    onClick={() => handleReject(req)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

