'use client';

import React from 'react';
import { CalendarRange } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { getDefaultReportPeriod, getFiscalYearStart, ReportPeriod } from '@/lib/reportAccounting';
import styles from './ReportsView.module.css';

export function useReportPeriod({ optional = false }: { optional?: boolean } = {}): ReportPeriod {
  const searchParams = useSearchParams();
  const today = new Date().toISOString().slice(0, 10);
  const toDate = searchParams.get('reportTo') || (optional ? '' : today);
  return {
    fromDate: searchParams.get('reportFrom') || (optional ? '' : getFiscalYearStart(toDate)),
    toDate,
  };
}

export function ReportPeriodBar({ compact = false, optional = false }: { compact?: boolean; optional?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const period = useReportPeriod({ optional });

  const update = (key: 'reportFrom' | 'reportTo', value: string) => {
    const next = new URLSearchParams(searchParams.toString());
    const nextPeriod = { ...period, [key === 'reportFrom' ? 'fromDate' : 'toDate']: value };
    if (nextPeriod.fromDate && nextPeriod.toDate && nextPeriod.fromDate > nextPeriod.toDate) {
      if (key === 'reportFrom') nextPeriod.toDate = nextPeriod.fromDate;
      else nextPeriod.fromDate = nextPeriod.toDate;
    }
    if (nextPeriod.fromDate) next.set('reportFrom', nextPeriod.fromDate);
    else next.delete('reportFrom');
    if (nextPeriod.toDate) next.set('reportTo', nextPeriod.toDate);
    else next.delete('reportTo');
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const reset = () => {
    const next = new URLSearchParams(searchParams.toString());
    if (optional) {
      next.delete('reportFrom');
      next.delete('reportTo');
    } else {
      const defaultPeriod = getDefaultReportPeriod();
      next.set('reportFrom', defaultPeriod.fromDate);
      next.set('reportTo', defaultPeriod.toDate);
    }
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };

  return (
    <div className={`${styles.reportPeriodBar} rounded-2xl flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 ${compact ? 'p-3' : 'p-3 sm:px-4'}`}>
      <div className="sm:mr-auto flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.12em] text-[#C5A059] font-mono">
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/35 text-[#C5A059] shrink-0">
          <CalendarRange className="h-3.5 w-3.5" />
        </span>
        <span>Common Accounting Period</span>
      </div>
      <div className="grid grid-cols-2 sm:flex sm:items-end gap-2.5">
        <label className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-slate-500">
          From
          <input
            type="date"
            value={period.fromDate}
            onChange={(event) => update('reportFrom', event.target.value)}
            className={`${styles.reportPeriodInput} mt-1 block h-9 w-full rounded-xl px-2.5 text-xs font-semibold outline-none`}
          />
        </label>
        <label className="text-[10px] font-mono font-bold uppercase tracking-[0.08em] text-slate-500">
          To / As at
          <input
            type="date"
            value={period.toDate}
            onChange={(event) => update('reportTo', event.target.value)}
            className={`${styles.reportPeriodInput} mt-1 block h-9 w-full rounded-xl px-2.5 text-xs font-semibold outline-none`}
          />
        </label>
        <button
          type="button"
          onClick={reset}
          className={`${styles.bundleGoldBtn} col-span-2 sm:col-span-1 h-9 px-3.5 text-[11px] font-bold cursor-pointer whitespace-nowrap inline-flex items-center justify-center`}
        >
          {optional ? 'Clear date filter' : 'This financial year'}
        </button>
      </div>
    </div>
  );
}
