'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Landmark, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { useApp } from '@/lib/store';
import { PartnerPortalData, PartnerPortalTransaction } from '@/lib/types';
import { formatINR } from '@/lib/utils/formatCurrency';
import styles from '@/components/layout/PortalView.module.css';

const DASHBOARD_PREVIEW_ROWS = 6;

export default function PartnerPortalPage() {
  const { authReady, isAuthenticated } = useApp();
  const [data, setData] = useState<PartnerPortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [showAllMonthly, setShowAllMonthly] = useState(false);
  const [showAllTransactions, setShowAllTransactions] = useState(false);

  const loadPortal = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/partner/portal', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.error || 'Unable to load the company account.');
      setData(result.data as PartnerPortalData);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load the company account.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !isAuthenticated) return;
    const loadTimer = window.setTimeout(() => void loadPortal(), 0);
    return () => window.clearTimeout(loadTimer);
  }, [authReady, isAuthenticated, loadPortal]);

  const transactions = useMemo(() => (data?.transactions || []).filter((transaction) => (
    (!fromDate || transaction.date >= fromDate) && (!toDate || transaction.date <= toDate)
  )), [data, fromDate, toDate]);
  const visibleMonthly = showAllMonthly
    ? data?.monthly || []
    : (data?.monthly || []).slice(0, DASHBOARD_PREVIEW_ROWS);
  const visibleTransactions = showAllTransactions
    ? transactions
    : transactions.slice(0, DASHBOARD_PREVIEW_ROWS);

  const downloadStatement = () => {
    if (!data) return;
    const columns = ['Date', 'Entry', 'Due date', 'Received date', 'Scheduled share', 'Received share', 'Status'];
    const escapeCsv = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
    const rows = transactions.map((entry) => [entry.date, entry.category, entry.dueDate || '', entry.receivedDate || '', entry.expectedAmount, entry.receivedAmount, entry.status]);
    const csv = [columns, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${data.company.shortCode.toLowerCase()}-company-statement.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AppShell>
      <main className={`${styles.portalPage} partner-portal mx-auto w-full max-w-7xl space-y-4 p-4 pb-8 sm:space-y-5 sm:p-6 lg:p-8`}>
        {loading && !data ? (
          <div className={`${styles.portalSurface} animate-pulse p-8 text-sm text-slate-500`}>Loading your company account...</div>
        ) : error && !data ? (
          <section className={`${styles.portalSurface} p-6 text-center`}>
            <p className="text-sm font-semibold text-rose-700">{error}</p>
            <button type="button" onClick={() => void loadPortal()} className={`${styles.portalButton} mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold`}><RefreshCw className="h-3.5 w-3.5" /> Retry</button>
          </section>
        ) : data ? (
          <>
            <section className={`${styles.portalHeader} flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-5`}>
              <div className="relative z-10 flex min-w-0 items-center gap-3">
                <div className={`${styles.portalBadge} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}><Landmark className="h-5 w-5" /></div>
                <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#A07A39]">Partner company account</p><h1 className="mt-0.5 truncate text-lg font-bold text-slate-950 sm:text-xl">{data.company.name}</h1><p className="mt-0.5 text-[11px] text-slate-500">Company code · {data.company.shortCode}</p></div>
              </div>
              <button type="button" onClick={() => void loadPortal()} disabled={loading} className={`${styles.portalButton} relative z-10 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-3 py-2 text-[11px] font-bold disabled:opacity-60`}><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh account</button>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Metric title="Loan allocated" amount={data.totalFunded} detail="Across assigned loans" tone="blue" />
              <Metric title="Received return" amount={data.totalReceivedReturn} detail={`${data.recoveryPercent.toFixed(1)}% received`} tone="green" />
              <Metric title="Cash in hand" amount={data.cashInHand} detail="Available after loan deployment and collections" tone="amber" />
            </section>

            <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
              <div className={`${styles.portalSurface} ${styles.surfaceGreen} p-4 sm:p-5`}>
                <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A07A39]">Projected profit / (loss)</p><p className="mt-1 text-xs text-slate-500">Recorded interest allocated to your company</p></div>{data.projectedProfitLoss >= 0 ? <TrendingUp className="h-5 w-5 text-emerald-600" /> : <TrendingDown className="h-5 w-5 text-rose-600" />}</div>
                <div className={`mt-3 text-2xl font-bold tabular-nums ${data.projectedProfitLoss >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatINR(data.projectedProfitLoss)}</div>
                <p className="mt-1.5 text-xs font-semibold text-slate-700">{data.projectedProfitLossPercent.toFixed(2)}% of deployed capital</p>
                <p className={`${styles.portalDivider} mt-3 border-t pt-3 text-[10px] leading-relaxed text-slate-500`}>Based on recorded interest and your company&apos;s split percentage.</p>
              </div>
              <div className={`${styles.portalSurface} ${styles.surfaceGold} p-4 sm:p-5`}>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A07A39]">Company balance</p>
                <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-slate-600">Opening balance</span><MoneyDisplay amount={Math.abs(data.openingBalance)} size="sm" amountClassName="font-bold text-slate-900" /></div>
                <p className="mt-1 text-right text-[10px] font-semibold text-slate-500">{data.openingBalance < 0 ? 'Credit' : 'Debit'}</p>
                <div className={`${styles.portalDivider} mt-3 flex items-center justify-between gap-3 border-t pt-3`}><span className="text-xs text-slate-600">Cash capital deployed</span><MoneyDisplay amount={data.capitalDeployed} size="sm" amountClassName="font-bold text-slate-900" /></div>
                <p className="mt-1.5 text-[10px] text-slate-500">Only this company&apos;s capital and return-share figures are shown.</p>
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
              <section className={`${styles.portalSurface} ${styles.surfaceMaroon} overflow-hidden`}>
                <div className={`${styles.portalDivider} flex items-center justify-between gap-3 border-b p-4`}>
                  <div><h2 className="text-sm font-bold text-slate-900">Monthly summary</h2><p className="mt-1 text-[10px] text-slate-500">Capital, scheduled, and received by month</p></div>
                  {data.monthly.length > DASHBOARD_PREVIEW_ROWS && <button type="button" onClick={() => setShowAllMonthly((visible) => !visible)} className={`${styles.portalButton} shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-bold`}>{showAllMonthly ? 'Show less' : 'View all'}</button>}
                </div>
                <div className={`${styles.portalTableWrap} max-h-72`}><table className={`${styles.portalMonthlyTable} text-left text-[10px] sm:text-xs`}><thead className="sticky top-0 text-[9px] uppercase tracking-wider"><tr><th className="px-2 py-2.5 sm:px-3">Month</th><th className="px-2 py-2.5 text-right sm:px-3">Capital</th><th className="px-2 py-2.5 text-right sm:px-3">Scheduled</th><th className="px-2 py-2.5 text-right sm:px-3">Received</th></tr></thead><tbody className="divide-y">{visibleMonthly.length ? visibleMonthly.map((month) => <tr key={month.month}><td className="px-2 py-2.5 font-semibold sm:px-3">{formatMonth(month.month)}</td><td className="px-2 py-2.5 text-right tabular-nums sm:px-3">{formatINR(month.capitalAllocated)}</td><td className="px-2 py-2.5 text-right tabular-nums sm:px-3">{formatINR(month.scheduledReturn)}</td><td className="px-2 py-2.5 text-right font-semibold text-emerald-700 tabular-nums sm:px-3">{formatINR(month.receivedReturn)}</td></tr>) : <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-500">No company activity is recorded yet.</td></tr>}</tbody></table></div>
              </section>

              <section className={`${styles.portalSurface} ${styles.surfaceGold} overflow-hidden`}>
                <div className={`${styles.portalDivider} flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-end sm:justify-between`}>
                  <div><h2 className="text-sm font-bold text-slate-900">Company statement</h2><p className="mt-1 text-[10px] text-slate-500">Capital and installment share entries</p></div>
                  <div className="flex flex-wrap items-end gap-2"><label className="text-[9px] font-semibold text-slate-500">From<input aria-label="Statement start date" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className={`${styles.portalInput} mt-1 block min-h-9 rounded-lg px-2 py-1.5 text-[10px]`} /></label><label className="text-[9px] font-semibold text-slate-500">To<input aria-label="Statement end date" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className={`${styles.portalInput} mt-1 block min-h-9 rounded-lg px-2 py-1.5 text-[10px]`} /></label><button type="button" onClick={downloadStatement} className={`${styles.portalButton} inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[10px] font-bold`}><Download className="h-3 w-3" /> Export</button></div>
                </div>
                <div className={`${styles.portalTableWrap} max-h-80`}><table className={`${styles.portalStatementTable} text-left text-[10px] sm:text-[11px]`}><thead className="sticky top-0 text-[9px] uppercase tracking-wider"><tr><th className="px-2 py-2.5 sm:px-3">Date</th><th className="px-2 py-2.5 sm:px-3">Entry</th><th className="px-2 py-2.5 sm:px-3">Due / received</th><th className="px-2 py-2.5 text-right sm:px-3">Scheduled</th><th className="px-2 py-2.5 text-right sm:px-3">Received</th><th className="px-2 py-2.5 sm:px-3">Status</th></tr></thead><tbody className="divide-y">{visibleTransactions.length ? visibleTransactions.map((entry, index) => <StatementRow key={`${entry.category}-${entry.date}-${entry.dueDate || ''}-${index}`} entry={entry} />) : <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-500">No entries match this date range.</td></tr>}</tbody></table></div>
                <div className={`${styles.portalDivider} flex flex-wrap items-center justify-between gap-2 border-t px-4 py-2.5 text-[10px] text-slate-500`}><span>{transactions.length} company account entries</span>{transactions.length > DASHBOARD_PREVIEW_ROWS && <button type="button" onClick={() => setShowAllTransactions((visible) => !visible)} className="font-bold text-[#701A35] hover:underline">{showAllTransactions ? 'Show less' : `View all ${transactions.length}`}</button>}</div>
              </section>
            </section>
          </>
        ) : null}
      </main>
    </AppShell>
  );
}

function Metric({ title, amount, detail, tone }: { title: string; amount: number; detail: string; tone: 'rose' | 'blue' | 'green' | 'amber' }) {
  const tones = { rose: styles.toneMaroon, blue: styles.toneBlue, green: styles.toneGreen, amber: styles.toneAmber };
  return <div className={`${styles.portalMetric} ${tones[tone]} rounded-2xl p-4 sm:p-5`}><p className={`${styles.metricLabel} text-[10px] font-bold uppercase tracking-[0.12em]`}>{title}</p><MoneyDisplay amount={amount} size="md" amountClassName="mt-2 block text-xl font-bold tabular-nums text-slate-950" /><p className="mt-2 text-[10px] text-slate-500">{detail}</p></div>;
}

function StatementRow({ entry }: { entry: PartnerPortalTransaction }) {
  const statusTone = entry.status === 'Paid' || entry.status === 'Allocated' ? 'text-emerald-700' : 'text-amber-700';
  const relatedDates = entry.category === 'Capital allocated'
    ? '—'
    : [entry.dueDate ? `Due ${formatDate(entry.dueDate)}` : '', entry.receivedDate ? `Received ${formatDate(entry.receivedDate)}` : ''].filter(Boolean).join(' · ') || '—';
  return <tr><td className="whitespace-nowrap px-4 py-2.5">{formatDate(entry.date)}</td><td className="px-4 py-2.5 font-semibold text-slate-900">{entry.category}</td><td className="px-4 py-2.5 text-slate-500">{relatedDates}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatINR(entry.expectedAmount)}</td><td className="px-4 py-2.5 text-right font-semibold text-emerald-700 tabular-nums">{formatINR(entry.receivedAmount)}</td><td className={`px-4 py-2.5 font-semibold ${statusTone}`}>{entry.status}</td></tr>;
}

function formatDate(value: string) {
  if (!value) return '—';
  const date = new Date(`${value.slice(0, 10)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatMonth(value: string) {
  const date = new Date(`${value}-01T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}
