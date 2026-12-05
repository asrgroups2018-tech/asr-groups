'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Landmark, RefreshCw, TrendingDown, TrendingUp } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { useApp } from '@/lib/store';
import { PartnerPortalData, PartnerPortalTransaction } from '@/lib/types';
import { formatINR } from '@/lib/utils/formatCurrency';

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
      <main className="partner-portal mx-auto w-full max-w-7xl space-y-4 p-4 pb-8 sm:p-6">
        {loading && !data ? (
          <div className="rounded-2xl border border-slate-700 bg-slate-900 p-8 text-sm text-slate-300">Loading your company account...</div>
        ) : error && !data ? (
          <section className="rounded-2xl border border-rose-900/60 bg-slate-900 p-6 text-center">
            <p className="text-sm font-semibold text-rose-300">{error}</p>
            <button type="button" onClick={() => void loadPortal()} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-600 px-4 py-2 text-xs font-bold text-white"><RefreshCw className="h-3.5 w-3.5" /> Retry</button>
          </section>
        ) : data ? (
          <>
            <section className="flex flex-col gap-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#701A35] text-[#EED8A1]"><Landmark className="h-5 w-5" /></div>
                <div><p className="text-[9px] font-bold uppercase tracking-[0.16em] text-amber-300">Partner company account</p><h1 className="mt-0.5 text-lg font-bold text-white sm:text-xl">{data.company.name}</h1><p className="mt-0.5 text-[11px] text-slate-400">Company code · {data.company.shortCode}</p></div>
              </div>
              <button type="button" onClick={() => void loadPortal()} disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-600 px-3 py-2 text-[11px] font-bold text-slate-200 hover:bg-slate-800 disabled:opacity-60"><RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh account</button>
            </section>

            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <Metric title="Loan allocated" amount={data.totalFunded} detail="Across assigned loans" tone="blue" />
              <Metric title="Received return" amount={data.totalReceivedReturn} detail={`${data.recoveryPercent.toFixed(1)}% received`} tone="green" />
              <Metric title="Cash in hand" amount={data.cashInHand} detail="Available after loan deployment and collections" tone="amber" />
            </section>

            <section className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
              <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
                <div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">Projected profit / (loss)</p><p className="mt-1 text-xs text-slate-400">Recorded interest allocated to your company</p></div>{data.projectedProfitLoss >= 0 ? <TrendingUp className="h-5 w-5 text-emerald-400" /> : <TrendingDown className="h-5 w-5 text-rose-400" />}</div>
                <div className={`mt-3 text-2xl font-bold tabular-nums ${data.projectedProfitLoss >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>{formatINR(data.projectedProfitLoss)}</div>
                <p className="mt-1.5 text-xs font-semibold text-slate-200">{data.projectedProfitLossPercent.toFixed(2)}% of deployed capital</p>
                <p className="mt-3 border-t border-slate-700 pt-3 text-[10px] leading-relaxed text-slate-400">Based on recorded interest and your company&apos;s split percentage.</p>
              </div>
              <div className="rounded-2xl border border-slate-700 bg-slate-900 p-4 sm:p-5">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">Company balance</p>
                <div className="mt-3 flex items-center justify-between gap-3"><span className="text-xs text-slate-300">Opening balance</span><MoneyDisplay amount={Math.abs(data.openingBalance)} size="sm" amountClassName="font-bold text-white" /></div>
                <p className="mt-1 text-right text-[10px] font-semibold text-slate-500">{data.openingBalance < 0 ? 'Credit' : 'Debit'}</p>
                <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-700 pt-3"><span className="text-xs text-slate-300">Cash capital deployed</span><MoneyDisplay amount={data.capitalDeployed} size="sm" amountClassName="font-bold text-white" /></div>
                <p className="mt-1.5 text-[10px] text-slate-500">Only this company&apos;s capital and return-share figures are shown.</p>
              </div>
            </section>

            <section className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
              <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
                <div className="flex items-center justify-between gap-3 border-b border-slate-700 p-4">
                  <div><h2 className="text-sm font-bold text-white">Monthly summary</h2><p className="mt-1 text-[10px] text-slate-400">Capital, scheduled, and received by month</p></div>
                  {data.monthly.length > DASHBOARD_PREVIEW_ROWS && <button type="button" onClick={() => setShowAllMonthly((visible) => !visible)} className="shrink-0 rounded-lg border border-slate-600 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 hover:bg-slate-800">{showAllMonthly ? 'Show less' : 'View all'}</button>}
                </div>
                <div className="max-h-72 overflow-auto"><table className="w-full min-w-[560px] text-left text-xs"><thead className="sticky top-0 bg-slate-800/95 text-[9px] uppercase tracking-wider text-slate-400"><tr><th className="px-4 py-2.5">Month</th><th className="px-4 py-2.5 text-right">Capital</th><th className="px-4 py-2.5 text-right">Scheduled</th><th className="px-4 py-2.5 text-right">Received</th></tr></thead><tbody className="divide-y divide-slate-800">{visibleMonthly.length ? visibleMonthly.map((month) => <tr key={month.month} className="text-slate-200"><td className="px-4 py-2.5 font-semibold">{formatMonth(month.month)}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatINR(month.capitalAllocated)}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatINR(month.scheduledReturn)}</td><td className="px-4 py-2.5 text-right font-semibold text-emerald-300 tabular-nums">{formatINR(month.receivedReturn)}</td></tr>) : <tr><td colSpan={4} className="px-4 py-8 text-center text-slate-400">No company activity is recorded yet.</td></tr>}</tbody></table></div>
              </section>

              <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-900">
                <div className="flex flex-col gap-3 border-b border-slate-700 p-4 sm:flex-row sm:items-end sm:justify-between">
                  <div><h2 className="text-sm font-bold text-white">Company statement</h2><p className="mt-1 text-[10px] text-slate-400">Capital and installment share entries</p></div>
                  <div className="flex flex-wrap items-end gap-2"><label className="text-[9px] font-semibold text-slate-400">From<input aria-label="Statement start date" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} className="mt-1 block rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-[10px] text-white" /></label><label className="text-[9px] font-semibold text-slate-400">To<input aria-label="Statement end date" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} className="mt-1 block rounded-lg border border-slate-600 bg-slate-800 px-2 py-1.5 text-[10px] text-white" /></label><button type="button" onClick={downloadStatement} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 hover:bg-slate-800"><Download className="h-3 w-3" /> Export</button></div>
                </div>
                <div className="max-h-80 overflow-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead className="sticky top-0 bg-slate-800/95 text-[9px] uppercase tracking-wider text-slate-400"><tr><th className="px-4 py-2.5">Date</th><th className="px-4 py-2.5">Entry</th><th className="px-4 py-2.5">Due / received</th><th className="px-4 py-2.5 text-right">Scheduled</th><th className="px-4 py-2.5 text-right">Received</th><th className="px-4 py-2.5">Status</th></tr></thead><tbody className="divide-y divide-slate-800">{visibleTransactions.length ? visibleTransactions.map((entry, index) => <StatementRow key={`${entry.category}-${entry.date}-${entry.dueDate || ''}-${index}`} entry={entry} />) : <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No entries match this date range.</td></tr>}</tbody></table></div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 px-4 py-2.5 text-[10px] text-slate-500"><span>{transactions.length} company account entries</span>{transactions.length > DASHBOARD_PREVIEW_ROWS && <button type="button" onClick={() => setShowAllTransactions((visible) => !visible)} className="font-bold text-amber-300 hover:underline">{showAllTransactions ? 'Show less' : `View all ${transactions.length}`}</button>}</div>
              </section>
            </section>
          </>
        ) : null}
      </main>
    </AppShell>
  );
}

function Metric({ title, amount, detail, tone }: { title: string; amount: number; detail: string; tone: 'rose' | 'blue' | 'green' | 'amber' }) {
  const colors = {
    rose: 'border-rose-900/70 bg-rose-950/25 text-rose-200',
    blue: 'border-sky-900/70 bg-sky-950/25 text-sky-200',
    green: 'border-emerald-900/70 bg-emerald-950/25 text-emerald-200',
    amber: 'border-amber-800/70 bg-amber-950/20 text-amber-200',
  };
  return <div className={`rounded-2xl border p-4 sm:p-5 ${colors[tone]}`}><p className="text-[10px] font-bold uppercase tracking-[0.12em] opacity-80">{title}</p><MoneyDisplay amount={amount} size="md" amountClassName="mt-2 block text-xl font-bold tabular-nums" /><p className="mt-2 text-[10px] opacity-70">{detail}</p></div>;
}

function StatementRow({ entry }: { entry: PartnerPortalTransaction }) {
  const statusTone = entry.status === 'Paid' || entry.status === 'Allocated' ? 'text-emerald-300' : 'text-amber-300';
  const relatedDates = entry.category === 'Capital allocated'
    ? '—'
    : [entry.dueDate ? `Due ${formatDate(entry.dueDate)}` : '', entry.receivedDate ? `Received ${formatDate(entry.receivedDate)}` : ''].filter(Boolean).join(' · ') || '—';
  return <tr className="text-slate-200"><td className="whitespace-nowrap px-4 py-2.5">{formatDate(entry.date)}</td><td className="px-4 py-2.5 font-semibold">{entry.category}</td><td className="px-4 py-2.5 text-slate-400">{relatedDates}</td><td className="px-4 py-2.5 text-right tabular-nums">{formatINR(entry.expectedAmount)}</td><td className="px-4 py-2.5 text-right font-semibold text-emerald-300 tabular-nums">{formatINR(entry.receivedAmount)}</td><td className={`px-4 py-2.5 font-semibold ${statusTone}`}>{entry.status}</td></tr>;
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
