'use client';

import React, { useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Banknote,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import { formatINR } from '@/lib/utils/formatCurrency';
import { DateRangePicker } from '@/components/ui/DateRangePicker';
import { getTodayIsoDate } from '@/components/ui/DatePicker';
import type { Company, Installment, Loan } from '@/lib/types';
import { isBounceStatus, isPaidStatus } from '@/lib/utils/statusMapping';
import styles from './CollectionsView.module.css';

const tabLoading = () => <div className={`${styles.tabLoading} rounded-2xl p-6 text-sm text-slate-500`}>Loading view…</div>;
const CollectionSheet = dynamic(() => import('./CollectionSheet').then((module) => module.CollectionSheet), { loading: tabLoading });
const IncomeRegister = dynamic(() => import('./IncomeRegister').then((module) => module.IncomeRegister), { loading: tabLoading });
const ExpenseRegister = dynamic(() => import('./ExpenseRegister').then((module) => module.ExpenseRegister), { loading: tabLoading });
const LedgerSummary = dynamic(() => import('./LedgerSummary').then((module) => module.LedgerSummary), { loading: tabLoading });

/* ─── Shared helpers (exported for sub-components) ─── */
export const isPaid = isPaidStatus;
export const isBounce = isBounceStatus;
export const dateKey = (v: string) => String(v || '').slice(0, 10);

export type Period = 'all' | 'daily' | 'weekly' | 'monthly' | 'custom';
export interface DateRange { from: string; to: string; }
export interface CollectionStats {
  dueToday: number; dueThisWeek: number; dueThisMonth: number;
  collectedToday: number; collectedThisWeek: number; collectedThisMonth: number;
  pendingToday: number; pendingThisMonth: number;
  disbursedThisMonth: number; disbursedTotal: number;
  bounceTotal: number; bounceThisMonth: number;
  pendingTodayPercent: number;
}

const amount = (value: unknown) => Math.max(0, Number(value) || 0);

function matchesCompany(value: string, company: Company): boolean {
  const normalized = String(value || '').trim().toUpperCase();
  return normalized === String(company.id || '').trim().toUpperCase()
    || normalized === String(company.shortCode || '').trim().toUpperCase();
}

/** Returns the installment amount belonging to one funding company. */
export function companyInstallmentShare(loan: Loan, installment: Installment, company?: Company | null): number {
  const installmentAmount = amount(installment.amountDue);
  if (!company) return installmentAmount;

  const installmentSplit = Object.entries(installment.companySplits || {})
    .find(([key]) => matchesCompany(key, company));
  if (installmentSplit) return Math.min(installmentAmount, amount(installmentSplit[1]));

  const loanSplit = (loan.splits || []).find((split) => matchesCompany(split.companyId, company) || matchesCompany(split.companyCode, company));
  if (!loanSplit) return 0;
  const repayable = amount(loan.totalAmount);
  const ratio = repayable > 0 ? amount(loanSplit.splitAmount) / repayable : amount(loanSplit.splitPercent) / 100;
  return Math.min(installmentAmount, Math.max(0, installmentAmount * ratio));
}

export function companyLoanShare(loan: Loan, company?: Company | null): number {
  const principal = loan.isOpeningBalanceOnly
    ? 0
    : amount(loan.disbursedAmount) || Math.max(0, amount(loan.totalAmount) - amount(loan.interestAmount));
  if (!company) return principal;
  const loanSplit = (loan.splits || []).find((split) => matchesCompany(split.companyId, company) || matchesCompany(split.companyCode, company));
  if (!loanSplit) return 0;
  const repayable = amount(loan.totalAmount);
  const ratio = repayable > 0 ? amount(loanSplit.splitAmount) / repayable : amount(loanSplit.splitPercent) / 100;
  return Math.max(0, principal * ratio);
}

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}
function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00`);
  const day = d.getDay();
  d.setDate(d.getDate() + (day === 0 ? -6 : 1 - day));
  return d.toISOString().slice(0, 10);
}
function monthStart(date: string): string { return `${date.slice(0, 7)}-01`; }
function monthEnd(dateStr: string): string {
  const d = new Date(`${monthStart(dateStr)}T00:00:00`);
  d.setMonth(d.getMonth() + 1); d.setDate(0);
  return d.toISOString().slice(0, 10);
}

export function buildStats(loans: Loan[], company?: Company | null): CollectionStats {
  const today = getTodayIsoDate();
  const wStart = weekStart(today); const wEnd = addDays(wStart, 6);
  const mStart = monthStart(today); const mEnd = monthEnd(today);
  let dueToday = 0, dueThisWeek = 0, dueThisMonth = 0;
  let collectedToday = 0, collectedThisWeek = 0, collectedThisMonth = 0;
  let pendingToday = 0, pendingThisMonth = 0;
  let bounceTotal = 0, bounceThisMonth = 0, disbursedThisMonth = 0, disbursedTotal = 0;
  for (const loan of loans) {
    const loanStart = dateKey(loan.startDate || '');
    const disbursed = companyLoanShare(loan, company);
    disbursedTotal += disbursed;
    if (loanStart >= mStart && loanStart <= mEnd) disbursedThisMonth += disbursed;
    for (const inst of loan.installments || []) {
      const due = companyInstallmentShare(loan, inst, company);
      if (due <= 0) continue;
      const dDate = dateKey(inst.dueDate || ''); const rDate = dateKey(inst.recdDate || '');
      if (dDate === today) dueToday += due;
      if (dDate >= wStart && dDate <= wEnd) dueThisWeek += due;
      const dueThisMonthFlag = dDate >= mStart && dDate <= mEnd;
      if (dueThisMonthFlag) dueThisMonth += due;
      if (!isPaid(inst.status)) {
        if (dDate === today) pendingToday += due;
        if (dueThisMonthFlag) pendingThisMonth += due;
      }
      if (isPaid(inst.status)) {
        if (rDate && rDate === today) collectedToday += due;
        if (rDate && rDate >= wStart && rDate <= wEnd) collectedThisWeek += due;
        if (rDate && rDate >= mStart && rDate <= mEnd) collectedThisMonth += due;
      }
      if (isBounce(inst.status)) {
        bounceTotal += due;
        if (dDate >= mStart && dDate <= mEnd) bounceThisMonth += due;
      }
    }
  }
  return {
    dueToday, dueThisWeek, dueThisMonth, collectedToday, collectedThisWeek, collectedThisMonth,
    pendingToday, pendingThisMonth, disbursedThisMonth, disbursedTotal, bounceTotal, bounceThisMonth,
    pendingTodayPercent: dueToday > 0 ? (pendingToday / dueToday) * 100 : 0,
  };
}

export function getDateRange(period: Period, anchor: string, custom?: { from: string; to: string }): DateRange {
  if (period === 'all') return { from: '', to: '' };  // no date restriction
  if (period === 'daily') return { from: anchor, to: anchor };
  if (period === 'weekly') return { from: weekStart(anchor), to: addDays(weekStart(anchor), 6) };
  if (period === 'monthly') return { from: monthStart(anchor), to: monthEnd(anchor) };
  return { from: custom?.from || anchor, to: custom?.to || anchor };
}

function fmtPeriodLabel(period: Period, dateRange: DateRange): string {
  if (period === 'all') return 'All Time';
  if (period === 'daily') {
    const d = new Date(`${dateRange.from}T00:00:00`);
    return isNaN(d.getTime()) ? dateRange.from : d.toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  }
  if (period === 'monthly') {
    const d = new Date(`${dateRange.from}T00:00:00`);
    return isNaN(d.getTime()) ? dateRange.from : d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  }
  const fmt = (v: string) => { const d = new Date(`${v}T00:00:00`); return isNaN(d.getTime()) ? v : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); };
  return `${fmt(dateRange.from)} – ${fmt(dateRange.to)}`;
}

type ViewTab = 'sheet' | 'income' | 'expense' | 'ledger';
const TABS: { id: ViewTab; label: string; shortLabel: string; icon: React.ReactNode; color: string }[] = [
  { id: 'sheet',   label: 'Collection Sheet', shortLabel: 'Sheet',   icon: <LayoutGrid className="h-3.5 w-3.5" />,   color: 'bg-[#701A35]' },
  { id: 'income',  label: 'Income (Cr)',       shortLabel: 'Income',  icon: <TrendingUp className="h-3.5 w-3.5" />,   color: 'bg-emerald-700' },
  { id: 'expense', label: 'Expense (Dr)',      shortLabel: 'Expense', icon: <TrendingDown className="h-3.5 w-3.5" />, color: 'bg-blue-700' },
  { id: 'ledger',  label: 'Ledger Summary',   shortLabel: 'Ledger',  icon: <BarChart3 className="h-3.5 w-3.5" />,    color: 'bg-violet-700' },
];

export const CollectionsView: React.FC = () => {
  const { loans } = useApp();
  const today = useMemo(() => getTodayIsoDate(), []);

  // Default: 'all' — show every installment, no mandatory date filter
  const [period, setPeriod] = useState<Period>('all');
  const [anchor, setAnchor] = useState(today);
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [activeTab, setActiveTab] = useState<ViewTab>('sheet');

  const dateRange = useMemo(
    () => getDateRange(period, anchor, { from: customFrom, to: customTo }),
    [period, anchor, customFrom, customTo]
  );
  const periodLabel = useMemo(() => fmtPeriodLabel(period, dateRange), [period, dateRange]);
  const stats = useMemo(() => buildStats(loans), [loans]);
  const isCurrentMonth = anchor.slice(0, 7) === today.slice(0, 7) && period === 'monthly';
  const isToday = anchor === today && period === 'daily';
  const showNavArrows = period !== 'all' && period !== 'custom';

  const navigate = (dir: -1 | 1) => {
    if (period === 'daily') setAnchor(addDays(anchor, dir));
    else if (period === 'weekly') setAnchor(addDays(anchor, dir * 7));
    else if (period === 'monthly') {
      const d = new Date(`${anchor}T00:00:00`);
      d.setMonth(d.getMonth() + dir);
      setAnchor(d.toISOString().slice(0, 10));
    }
  };

  return (
    <div className={`${styles.collectionsPage} space-y-4 sm:space-y-5 pb-10`}>
      {/* ── Compact Page Header ── */}
      <div className={`${styles.collectionsHeader} relative rounded-2xl`}>
        <div className={styles.headerAccent} />
        {/* Title row */}
        <div className="relative z-10 flex flex-col gap-4 border-b border-slate-200/70 p-4 sm:px-6 sm:py-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-start gap-3 pl-1 sm:items-center">
            <div className={`${styles.headerBadge} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl`}>
              <Banknote className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-serif text-lg font-bold tracking-tight text-slate-950 sm:text-xl">Collections Ledger</h1>
              <p className="mt-0.5 text-xs font-medium text-slate-600 sm:text-sm">Collection activity, income, expenses, and company balances</p>
              <span className={`${styles.periodBadge} mt-2 inline-flex max-w-full rounded-md px-2 py-1 text-[10px] font-bold sm:text-[11px]`}>{periodLabel}</span>
            </div>
          </div>

          <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:w-auto lg:justify-end">
            {/* Period type toggle */}
            <div className={`${styles.periodGroup} grid w-full grid-cols-5 p-1 text-[10px] font-bold sm:w-auto sm:text-[11px]`}>
              {(['all', 'daily', 'weekly', 'monthly', 'custom'] as Period[]).map((p) => (
                <button key={p} type="button" onClick={() => setPeriod(p)}
                  className={`${styles.periodButton} min-w-0 rounded-lg px-1.5 py-2 capitalize transition sm:px-3 ${period === p ? styles.periodButtonActive : ''}`}>
                  {p === 'all' ? 'All' : p}
                </button>
              ))}
            </div>
            {/* Navigation arrows — hidden for 'all' and 'custom' */}
            {showNavArrows && (
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label="Previous period" onClick={() => navigate(-1)} className={`${styles.navButton} inline-flex h-10 w-10 items-center justify-center rounded-xl`}>
                  <ChevronLeft className="h-4 w-4 text-slate-600" />
                </button>
                <button type="button" aria-label="Next period" onClick={() => navigate(1)} className={`${styles.navButton} inline-flex h-10 w-10 items-center justify-center rounded-xl`}>
                  <ChevronRight className="h-4 w-4 text-slate-600" />
                </button>
                {!isToday && !isCurrentMonth && (
                  <button type="button" onClick={() => setAnchor(today)}
                    className={`${styles.todayButton} h-10 rounded-xl px-3 text-[11px] font-bold transition`}>
                    Today
                  </button>
                )}
              </div>
            )}
            {period === 'custom' && (
              <DateRangePicker
                label="Custom Date Range"
                value={{ startDate: customFrom || null, endDate: customTo || null, presetLabel: 'custom' }}
                onChange={(range) => {
                  setCustomFrom(range.startDate || today);
                  setCustomTo(range.endDate || range.startDate || today);
                }}
              />
            )}
          </div>
        </div>

        {/* KPI strip - compact single row */}
        <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3 sm:gap-3 sm:p-4 xl:grid-cols-6">
          {[
            { label: 'Due Today',      value: formatINR(stats.dueToday),           sub: 'installments',  tone: 'amber' },
            { label: 'Collected Today',value: formatINR(stats.collectedToday),     sub: 'received',      tone: 'green' },
            { label: 'Pending Today',  value: formatINR(stats.pendingToday),       sub: 'outstanding',   tone: 'red'   },
            { label: 'This Week',      value: formatINR(stats.collectedThisWeek),   sub: 'collected',     tone: 'blue'  },
            { label: 'This Month',     value: formatINR(stats.collectedThisMonth),  sub: 'collected',     tone: 'green' },
            { label: 'Bounce/RET',     value: formatINR(stats.bounceThisMonth),    sub: 'this month',    tone: 'red'   },
          ].map(({ label, value, sub, tone }) => {
            const vColors: Record<string, string> = { amber: 'text-amber-700', green: 'text-emerald-700', red: 'text-red-600', blue: 'text-blue-700' };
            return (
              <div key={label} className={`${styles.metricCard} ${styles[`metric${tone[0].toUpperCase()}${tone.slice(1)}`]}`}>
                <span className="block text-[9px] font-bold uppercase tracking-[0.1em] text-slate-500">{label}</span>
                <strong className={`mt-1 block break-words text-xs font-bold tabular-nums sm:text-sm ${vColors[tone]}`}>{value}</strong>
                <span className="text-[9px] text-slate-500">{sub}</span>
              </div>
            );
          })}
        </div>

        {/* Tab nav */}
        <div className={`${styles.viewTabs} grid grid-cols-4`}>
          {TABS.map((tab) => (
            <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
              className={`${styles.viewTab} flex min-w-0 items-center justify-center gap-1.5 px-1.5 py-3 text-[10px] font-bold transition sm:gap-2 sm:px-3 sm:text-xs ${
                activeTab === tab.id
                  ? styles.viewTabActive
                  : ''
              }`}>
              <span className={activeTab === tab.id ? 'text-current' : 'text-slate-400'}>{tab.icon}</span>
              <span className="hidden sm:inline">{tab.label}</span>
              <span className="sm:hidden">{tab.shortLabel}</span>
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab Content ── */}
      {activeTab === 'sheet'   && <CollectionSheet dateRange={dateRange} period={period} periodLabel={periodLabel} />}
      {activeTab === 'income'  && <IncomeRegister dateRange={dateRange} period={period} periodLabel={periodLabel} />}
      {activeTab === 'expense' && <ExpenseRegister dateRange={dateRange} period={period} periodLabel={periodLabel} />}
      {activeTab === 'ledger'  && <LedgerSummary dateRange={dateRange} stats={stats} period={period} periodLabel={periodLabel} />}
    </div>
  );
};
