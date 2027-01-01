'use client';

import React, { useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Clock } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { samplingService } from '@/services/sampling.service';
import { getRoutineEscalationInfo, getUserLabAccess } from '@/types/lims';

function matchesUserLab(sample: any, userLabAccess: string): boolean {
  if (userLabAccess === 'ALL') return true;
  const raw = String(sample?.laboratoryType || sample?.laboratory?.code || '').toUpperCase();
  const name = String(sample?.laboratory?.name || sample?.samplingLocation || '').toUpperCase();
  if (userLabAccess === 'PENICILLIN') return raw.includes('PEN') || name.includes('PEN');
  if (userLabAccess === 'CEPHALOSPORIN') {
    return raw.includes('CEPH') || raw === 'SAF' || raw === 'SEF' || name.includes('CEPH');
  }
  if (userLabAccess === 'GENERAL') {
    return !raw.includes('PEN') && !raw.includes('CEPH') && raw !== 'SAF' && raw !== 'SEF';
  }
  return true;
}

export function GlobalSampleReminderBanner() {
  const { user } = useAuth();
  const pathname = usePathname();
  const userLabAccess = getUserLabAccess(user);
  const role = String(user?.role || '').trim().toUpperCase();

  const { data: urgentSamplesRes } = useQuery({
    queryKey: ['active-expedited-urgent-samples'],
    queryFn: () => samplingService.getAll({ priority: 'STAT,URGENT', limit: 100 }),
    enabled: Boolean(user),
    refetchInterval: 30000,
  });

  const escalatedSamples = useMemo(() => {
    if (!urgentSamplesRes) return [];
    const list: any[] = Array.isArray(urgentSamplesRes)
      ? urgentSamplesRes
      : (urgentSamplesRes as any)?.data || [];
    return list.filter(
      (s) =>
        getRoutineEscalationInfo(s).isEscalatedRoutine &&
        matchesUserLab(s, userLabAccess)
    );
  }, [urgentSamplesRes, userLabAccess]);

  // Keep /portal and / clean; /samples renders its own dedicated reminder banner below section tabs
  if (!user || pathname === '/' || pathname === '/portal' || pathname === '/samples' || escalatedSamples.length === 0) {
    return null;
  }

  const isQcAnalyst = role === 'QC_ANALYST' || role === 'ANALYST' || role === 'TESTING_ANALYST';

  return (
    <div className="mb-3 bg-amber-50/95 border border-amber-300 rounded-xl px-3.5 py-2.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
      <div className="flex items-start sm:items-center gap-2 min-w-0">
        <div className="p-1.5 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 shrink-0">
          <Clock className="h-4 w-4" />
        </div>
        <div className="text-xs text-amber-950 min-w-0">
          <span className="font-bold">
            5-Day Sample Reminder ({escalatedSamples.length}):
          </span>{' '}
          <span>
            2+ days have passed since registration (only 2–3 days left). Please work on:
          </span>
        </div>
      </div>
      <div className="flex items-center gap-1.5 flex-wrap shrink-0">
        {escalatedSamples.slice(0, 6).map((s) => {
          const esc = getRoutineEscalationInfo(s);
          const code = s.sampleCode || s.accessionNo || 'Sample';
          const href = isQcAnalyst
            ? `/testing?sampleCode=${encodeURIComponent(s.sampleCode || s.id)}`
            : `/samples?sampleId=${encodeURIComponent(s.id)}`;

          return (
            <Link
              key={s.id}
              href={href}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white hover:bg-amber-100 border border-amber-300 text-[11px] font-bold text-amber-900 transition-colors"
              title={`${s.nomenclature || s.materialName || 'Sample'} — ${esc.label}`}
            >
              <span className="font-mono">{code}</span>
              <span className="text-[10px] font-semibold text-amber-700">
                ({esc.daysRemaining === 0 ? 'Due Today' : `${esc.daysRemaining}d left`})
              </span>
            </Link>
          );
        })}
        {escalatedSamples.length > 6 && (
          <span className="text-[11px] font-semibold text-amber-800 px-1">
            +{escalatedSamples.length - 6} more
          </span>
        )}
      </div>
    </div>
  );
}

