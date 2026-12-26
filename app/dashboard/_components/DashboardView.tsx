'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import styles from './DashboardView.module.css';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/store';
import {
  CreditCard,
  Clock,
  Banknote,
  TrendingUp,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Calendar,
  Building2,
  Users,
  ChevronRight,
  PieChart as PieIcon,
  Info,
  Inbox,
  Landmark,
} from 'lucide-react';
import { StatusPill } from '@/components/ui/StatusPill';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { formatINR } from '@/lib/utils/formatCurrency';
import { toIsoDate } from '@/components/ui/DatePicker';
import { getInstallmentPaidAmount, getStatusCategory, isBounceStatus, isPaidStatus } from '@/lib/utils/statusMapping';

// Helper to parse dates formatted as '1-Jul-2026', '2026-07-01', '13-Sep-2026', etc.
function parseDateString(dStr: string | null | undefined): Date | null {
  if (!dStr) return null;
  const trimmed = dStr.trim();
  const parts = trimmed.split(/[-/]/);
  if (parts.length === 3) {
    const day = parseInt(parts[0], 10);
    const monthStr = parts[1];
    const year = parseInt(parts[2], 10);
    if (!isNaN(day) && !isNaN(year) && isNaN(Number(monthStr))) {
      const monthIdx = [
        'jan', 'feb', 'mar', 'apr', 'may', 'jun',
        'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
      ].indexOf(monthStr.toLowerCase().slice(0, 3));
      if (monthIdx !== -1) {
        return new Date(year, monthIdx, day);
      }
    }
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeChequeDate(dateString: string): string | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateString)) return dateString;
  const date = parseDateString(dateString);
  return date ? toIsoDate(date) : null;
}

function formatCompactINR(value: number): string {
  const v = Number(value || 0);
  if (v <= 0) return '₹0';
  if (v >= 10000000) return `₹${(v / 10000000).toFixed(1).replace(/\.0$/, '')}Cr`;
  if (v >= 100000) return `₹${(v / 100000).toFixed(1).replace(/\.0$/, '')}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  return `₹${Math.round(v)}`;
}

export const DashboardView: React.FC = () => {
  const router = useRouter();
  const {
    dashboardData,
    loans,
    companies,
    cheques,
    setActiveMainTab,
    setSelectedLoanId,
    isLoading,
  } = useApp();

  const [timeFilter, setTimeFilter] = useState<'all' | 'today' | 'week' | 'month' | 'quarter'>('all');
  const [hoveredTrendMonth, setHoveredTrendMonth] = useState<string | null>(null);
  const todayChequeDate = toIsoDate(new Date());
  const pendingChequesToday = useMemo(
    () => (cheques || []).filter(
      (cheque) =>
        cheque.status === 'Pending' &&
        normalizeChequeDate(cheque.depositDate) === todayChequeDate
    ),
    [cheques, todayChequeDate]
  );

  // =========================================================================
  // METRIC CLASS 1: PORTFOLIO-LEVEL (ALL-TIME, NEVER MOVES WITH TIME FILTER)
  // =========================================================================
  const portfolioMetrics = useMemo(() => {
    if (loans && loans.length > 0) {
      const totalDeployed = loans.reduce((sum, loan) => {
        return sum + (loan.isOpeningBalanceOnly ? 0 : Number(loan.totalAmount || 0));
      }, 0);
      let totalRecovered = 0;
      let totalOutstanding = 0;
      let totalInstallments = 0;
      let settledCount = 0;
      let bouncedCount = 0;
      let pendingCount = 0;
      let unclassifiedCount = 0;

      let passCount = 0;
      let passAmount = 0;
      let neftCount = 0;
      let neftAmount = 0;
      let cashCount = 0;
      let cashAmount = 0;
      let bouncedAmount = 0;
      let pendingAmount = 0;

      loans.forEach((l) => {
        (l.installments || []).forEach((ins) => {
          totalInstallments++;
          const st = String(ins.status || '').toUpperCase();
          const amt = Number(ins.amountDue || 0);
          const collected = getInstallmentPaidAmount(ins);

          // Confirmed Settled: PASS, NEFT, CASH, PAID
          if (isPaidStatus(st)) {
            totalRecovered += amt;
            settledCount++;
            if (st === 'NEFT') {
              neftCount++;
              neftAmount += amt;
            } else if (st === 'CASH' || st === 'CSH') {
              cashCount++;
              cashAmount += amt;
            } else {
              passCount++;
              passAmount += amt;
            }
          } else if (collected > 0) {
            totalRecovered += collected;
            pendingCount++;
            pendingAmount += Math.max(0, amt - collected);
          } else if (isBounceStatus(st)) {
            bouncedCount++;
            bouncedAmount += amt;
          } else if (getStatusCategory(st) === 'other') {
            unclassifiedCount++;
          } else {
            pendingCount++;
            pendingAmount += amt;
          }
        });
      });

      totalOutstanding = loans.reduce((sum, loan) => {
        if (Number.isFinite(Number(loan.totalOutstanding))) return sum + Number(loan.totalOutstanding);
        const scheduled = loan.isOpeningBalanceOnly ? 0 : Number(loan.totalAmount || 0);
        const opening = Number(loan.openingBalance || 0) * (loan.openingBalanceType === 'CREDIT' ? -1 : 1);
        const recovered = (loan.installments || []).reduce(
          (paid, installment) => paid + getInstallmentPaidAmount(installment),
          0
        );
        return sum + Math.max(0, opening + scheduled - recovered);
      }, 0);

      const collectionRate = totalDeployed > 0 ? (totalRecovered / totalDeployed) * 100 : 0;
      const activeLoansCount = loans.filter((l) => l.status !== 'Closed').length;

      return {
        totalDeployed,
        totalRecovered,
        totalOutstanding,
        collectionRate: Number(collectionRate.toFixed(1)),
        totalLoansCount: loans.length,
        activeLoansCount,
        totalInstallments,
        settledCount,
        bouncedCount,
        pendingCount,
        unclassifiedCount,
        settledPercent: totalInstallments > 0 ? Number(((settledCount / totalInstallments) * 100).toFixed(1)) : 0,
        bouncedPercent: totalInstallments > 0 ? Number(((bouncedCount / totalInstallments) * 100).toFixed(1)) : 0,
        unclassifiedPercent: totalInstallments > 0 ? Number(((unclassifiedCount / totalInstallments) * 100).toFixed(1)) : 0,
        pendingPercent: totalInstallments > 0 ? Number(((pendingCount / totalInstallments) * 100).toFixed(1)) : 0,
        passCount,
        passAmount,
        neftCount,
        neftAmount,
        cashCount,
        cashAmount,
        bouncedAmount,
        pendingAmount,
      };
    }

    return {
      totalDeployed: 0,
      totalRecovered: 0,
      totalOutstanding: 0,
      collectionRate: 0,
      totalLoansCount: 0,
      activeLoansCount: 0,
      totalInstallments: 0,
      settledCount: 0,
      bouncedCount: 0,
      pendingCount: 0,
      unclassifiedCount: 0,
      settledPercent: 0,
      bouncedPercent: 0,
      unclassifiedPercent: 0,
      pendingPercent: 0,
      passCount: 0,
      passAmount: 0,
      neftCount: 0,
      neftAmount: 0,
      cashCount: 0,
      cashAmount: 0,
      bouncedAmount: 0,
      pendingAmount: 0,
    };
  }, [loans]);

  // =========================================================================
  // METRIC CLASS 2: PERIOD-SCOPED (RESPONDS DYNAMICALLY TO REAL TIME CLOCK)
  // =========================================================================
  const periodData = useMemo(() => {
    const now = new Date();
    let startLimit: Date | null = null;
    let endLimit: Date | null = null;

    if (timeFilter === 'today') {
      startLimit = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      endLimit = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    } else if (timeFilter === 'week') {
      const day = now.getDay();
      const diffToMonday = now.getDate() - day + (day === 0 ? -6 : 1);
      startLimit = new Date(now.getFullYear(), now.getMonth(), diffToMonday, 0, 0, 0, 0);
      endLimit = new Date(now.getFullYear(), now.getMonth(), diffToMonday + 6, 23, 59, 59, 999);
    } else if (timeFilter === 'month') {
      startLimit = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      endLimit = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    } else if (timeFilter === 'quarter') {
      const currentQuarter = Math.floor(now.getMonth() / 3);
      startLimit = new Date(now.getFullYear(), currentQuarter * 3, 1, 0, 0, 0, 0);
      endLimit = new Date(now.getFullYear(), (currentQuarter + 1) * 3, 0, 23, 59, 59, 999);
    } else if (timeFilter === 'all') {
      startLimit = null;
      endLimit = null;
    }

    const startMs = startLimit ? startLimit.getTime() : 0;
    const endMs = endLimit ? endLimit.getTime() : Infinity;

    let periodCollections = 0;
    let periodUnpaidPastDue = 0;
    let periodUnpaidCount = 0;
    let periodBounced = 0;
    let periodBouncedCount = 0;
    const periodSchedule: Array<{
      loanId: string;
      customerName: string;
      place: string;
      installmentId: string;
      dueDate: string;
      dueMs: number;
      amountDue: number;
      status: string;
    }> = [];

    if (loans && loans.length > 0) {
      loans.forEach((l) => {
        (l.installments || []).forEach((ins) => {
          const dueD = parseDateString(ins.dueDate);
          const recdD = parseDateString(ins.recdDate);
          const dueMs = dueD ? dueD.getTime() : null;
          const recdMs = recdD ? recdD.getTime() : null;
          const st = String(ins.status || '').toUpperCase();
          const amt = Number(ins.amountDue || 0);

          const isDueInPeriod = dueMs !== null && dueMs >= startMs && dueMs <= endMs;
          const isRecdInPeriod = timeFilter === 'all'
            ? isPaidStatus(st)
            : recdMs !== null && recdMs >= startMs && recdMs <= endMs;

          // Confirmed Settled in this period
          if (isPaidStatus(st)) {
            if (isRecdInPeriod) {
              periodCollections += amt;
            }
          } else if (isBounceStatus(st)) {
            if (isDueInPeriod) {
              periodBounced += amt;
              periodBouncedCount++;
            }
          } else if (getStatusCategory(st) !== 'other') {
            const todayStart = new Date();
            todayStart.setHours(0, 0, 0, 0);
            const dueBeforeToday = dueD !== null && dueD.getTime() < todayStart.getTime();
            if (isDueInPeriod && dueBeforeToday) {
              periodUnpaidPastDue += amt;
              periodUnpaidCount++;
            }
          }

          if (isDueInPeriod && !isPaidStatus(st)) {
            periodSchedule.push({
              loanId: l.id,
              customerName: l.customerName,
              place: l.place || 'CHENNAI',
              installmentId: ins.id,
              dueDate: ins.dueDate,
              dueMs: dueMs ?? Number.MAX_SAFE_INTEGER,
              amountDue: amt,
              status: ins.status,
            });
          }
        });
      });
    }

    periodSchedule.sort((a, b) => a.dueMs - b.dueMs);

    return {
      periodCollections,
      periodUnpaidPastDue,
      periodUnpaidCount,
      periodBounced,
      periodBouncedCount,
      periodSchedule: periodSchedule.slice(0, 8),
      totalScheduledCount: periodSchedule.length,
    };
  }, [loans, timeFilter]);

  // Cheque Deposits Pending metric
  const chequePendingStats = useMemo(() => {
    const pendingCheques = (cheques || []).filter((c) => c.status === 'Pending');
    const count = pendingCheques.length;

    if (count === 0) {
      return {
        count: 0,
        nextDateFormatted: 'None scheduled',
      };
    }

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const validDates = pendingCheques
      .map((c) => parseDateString(c.depositDate) || (c.depositDate ? new Date(c.depositDate) : null))
      .filter((d): d is Date => d !== null && !isNaN(d.getTime()))
      .sort((a, b) => a.getTime() - b.getTime());

    let nearestDate: Date | null = null;
    if (validDates.length > 0) {
      const upcoming = validDates.find((d) => d.getTime() >= today.getTime());
      nearestDate = upcoming || validDates[0];
    }

    let nextDateFormatted = 'None scheduled';
    if (nearestDate) {
      nextDateFormatted = nearestDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    }

    return {
      count,
      nextDateFormatted,
    };
  }, [cheques]);

  // Company funding distribution
  const companyFunding = useMemo(() => {
    if (dashboardData?.companyFunding && dashboardData.companyFunding.length > 0) {
      return dashboardData.companyFunding;
    }
    if (companies && companies.length > 0) {
      return companies.map((c) => ({
        name: c.name,
        shortCode: c.shortCode,
        isOutsideParty: c.isOutsideParty,
        totalFunded: c.totalFunded || 0,
        totalCollected: c.totalCollected || 0,
        outstanding: c.outstandingAmount || 0,
      })).filter((c) => c.totalFunded > 0);
    }
    return [];
  }, [dashboardData, companies]);

  const totalFundedSum = useMemo(() => {
    return companyFunding.reduce((s, c) => s + c.totalFunded, 0);
  }, [companyFunding]);

  // Real loading progress animation for dashboard progress bars
  const [barProgress, setBarProgress] = useState(0);
  const hasAnimatedBarsRef = useRef(false);
  const hasProgressData = !isLoading || portfolioMetrics.totalInstallments > 0 || totalFundedSum > 0;

  useEffect(() => {
    if (!hasProgressData) return;

    let cancelled = false;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (hasAnimatedBarsRef.current || prefersReducedMotion) {
      const rafId = requestAnimationFrame(() => {
        if (!cancelled) {
          setBarProgress(1);
          hasAnimatedBarsRef.current = true;
        }
      });
      return () => {
        cancelled = true;
        cancelAnimationFrame(rafId);
      };
    }

    let rafId = 0;
    const duration = 1150;
    const start = performance.now();

    const step = (now: number) => {
      if (cancelled) return;
      const t = Math.min(1, (now - start) / duration);
      setBarProgress(t);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        hasAnimatedBarsRef.current = true;
      }
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [hasProgressData]);

  // Real 6-month recovery trajectory computed dynamically from loan installments
  const recoveryTrajectory = useMemo(() => {
    const now = new Date();
    const points: Array<{ label: string; fullMonth: string; pct: number }> = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const label = d.toLocaleString('en-US', { month: 'short' });
      const fullMonth = d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();

      let dueInMonth = 0;
      let collectedInMonth = 0;

      if (loans && loans.length > 0) {
        loans.forEach((l) => {
          (l.installments || []).forEach((ins) => {
            const amt = Number(ins.amountDue || 0);
            const st = String(ins.status || '').toUpperCase();
            const dueD = parseDateString(ins.dueDate);
            const recdD = parseDateString(ins.recdDate);
            const dueMs = dueD ? dueD.getTime() : null;
            const recdMs = recdD ? recdD.getTime() : null;

            if (dueMs !== null && dueMs >= mStart && dueMs <= mEnd) {
              dueInMonth += amt;
              if (isPaidStatus(st) && recdMs === null) {
                collectedInMonth += amt;
              }
            }

            if (isPaidStatus(st) && recdMs !== null && recdMs >= mStart && recdMs <= mEnd) {
              collectedInMonth += amt;
            }
          });
        });
      }

      const denominator = Math.max(dueInMonth, collectedInMonth);
      const pct = denominator > 0 ? Math.min(100, Number(((collectedInMonth / denominator) * 100).toFixed(1))) : 0;

      points.push({
        label,
        fullMonth,
        pct,
      });
    }

    return points;
  }, [loans]);

  const trajectoryPeak = useMemo(() => {
    const maxPoint = recoveryTrajectory.reduce((max, p) => Math.max(max, p.pct), 0);
    return Number(Math.max(portfolioMetrics.collectionRate, maxPoint).toFixed(1));
  }, [recoveryTrajectory, portfolioMetrics.collectionRate]);

  // Dynamic 6-Month Trend based on live calendar months
  const monthlyTrend = useMemo(() => {
    if (dashboardData?.monthlyTrend && dashboardData.monthlyTrend.length > 0) {
      return dashboardData.monthlyTrend;
    }
    const result = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const monthStr = d.toLocaleString('en-US', { month: 'short', year: 'numeric' });
      const mStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
      const mEnd = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59).getTime();

      let disbursed = 0;
      let collected = 0;

      if (loans && loans.length > 0) {
        loans.forEach((l) => {
          const lStart = parseDateString(l.startDate);
          if (lStart && lStart.getTime() >= mStart && lStart.getTime() <= mEnd) {
            disbursed += l.isOpeningBalanceOnly ? 0 : Number(l.totalAmount) || 0;
          }
          (l.installments || []).forEach((ins) => {
            const rDate = parseDateString(ins.recdDate);
            const st = String(ins.status || '').toUpperCase();
            if (rDate && rDate.getTime() >= mStart && rDate.getTime() <= mEnd && isPaidStatus(st)) {
              collected += Number(ins.amountDue) || 0;
            }
          });
        });
      }

      result.push({
        month: monthStr,
        disbursed,
        collected,
      });
    }
    return result;
  }, [dashboardData, loans, portfolioMetrics]);

  // Dynamic Time filter descriptive label
  const now = new Date();
  const monthName = now.toLocaleString('en-US', { month: 'short' });
  const fullMonthYear = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const filterLabel = {
    all: 'All Time',
    today: `Today (${now.getDate()} ${monthName} ${now.getFullYear()})`,
    week: 'This Week',
    month: `This Month (${fullMonthYear})`,
    quarter: `Q${Math.floor(now.getMonth() / 3) + 1} ${now.getFullYear()}`,
  }[timeFilter];

  // Shimmer skeleton when loading initial state
  if (isLoading && !dashboardData && (!loans || loans.length === 0)) {
    return (
      <div className="p-4 sm:p-8 max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-10 bg-slate-200 rounded-xl w-1/3" />
        <div className="h-48 bg-slate-200 rounded-2xl w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-slate-200 rounded-2xl" />
        </div>
      </div>
    );
  }

  return (
    <div className="dashboard-page p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6 animate-in fade-in duration-200">
      {pendingChequesToday.length > 0 && (
        <button
          type="button"
          onClick={() => {
            setActiveMainTab('cheques');
            router.push('/cheques');
          }}
          className="flex w-full items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-left shadow-sm hover:bg-amber-100"
        >
          <span className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
              <Landmark className="h-4 w-4" />
            </span>
            <span>
              <span className="block text-xs font-bold text-amber-900">
                {pendingChequesToday.length} cheque{pendingChequesToday.length === 1 ? '' : 's'} pending to be deposited today
              </span>
              <span className="mt-0.5 block text-[11px] text-amber-800">
                Deposit date: {new Date(`${todayChequeDate}T00:00:00`).toLocaleDateString('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                })}
              </span>
            </span>
          </span>
          <span className="shrink-0 text-xs font-bold text-amber-900">View Cheques</span>
        </button>
      )}

      {/* ─── Top Brand Header & Filter Bar ─── */}
      <div className={`${styles.dashboardHeader} p-3.5 sm:px-5 sm:py-4 rounded-2xl flex flex-col xl:flex-row xl:items-center justify-between gap-3.5`}>
        <div className={styles.dashboardHeaderAccent} aria-hidden="true" />
        <div className="relative z-10 min-w-0 flex-1 pl-1.5">
          <div className="flex items-start sm:items-center gap-3">
            <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${styles.dashboardHeroIcon} flex items-center justify-center shrink-0 mt-0.5 sm:mt-0`}>
              <TrendingUp className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-lg sm:text-2xl font-bold font-serif text-slate-950 tracking-tight leading-snug">
                Executive Financial Command
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-600 font-medium mt-1">
                <span>ASR GROUP Syndication &amp; Collections Management</span>
                <div className="inline-flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center font-mono text-[10px] sm:text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/80 whitespace-nowrap">
                    {portfolioMetrics.totalLoansCount} Active Client Loans
                  </span>
                  <span className="inline-flex items-center font-mono text-[10px] sm:text-[11px] font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md border border-slate-200/80 whitespace-nowrap">
                    {portfolioMetrics.totalInstallments} Scheduled EMIs
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Time Period Filter (Applies ONLY to Period-scoped cards & lists below) */}
        <div className="relative z-10 w-full min-w-0 shrink-0 xl:w-fit">
          <div className={`${styles.timeframeGrid} w-full rounded-xl border border-slate-200/80 bg-slate-100/80 p-1`}>
            {(
              [
                { id: 'all', label: 'All Time', tier: 'primary' },
                { id: 'today', label: 'Today', tier: 'primary' },
                { id: 'week', label: 'This Week', tier: 'primary' },
                { id: 'month', label: 'This Month', tier: 'secondary' },
                { id: 'quarter', label: 'This Quarter', tier: 'secondary' },
              ] as const
            ).map((f) => {
              const isActive = timeFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setTimeFilter(f.id)}
                  className={`${
                    f.tier === 'primary' ? styles.timeframePrimary : styles.timeframeSecondary
                  } min-h-9 min-w-0 whitespace-nowrap rounded-lg px-2 py-2 text-[11px] font-bold btn-press transition-colors cursor-pointer sm:min-h-0 sm:px-3 sm:py-2 sm:text-xs ${
                    isActive
                      ? 'bg-[#701A35] text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ─── Hero Metric Banner: ALL-TIME PORTFOLIO (NEVER MOVES WITH TIME FILTER) ─── */}
      <div className={`${styles.heroBanner} p-3.5 sm:p-5`}>
        <div className="absolute right-0 top-0 -mt-10 -mr-10 w-64 h-64 rounded-full bg-[#C5A059]/10 blur-3xl pointer-events-none" />

        <div className="relative z-10 space-y-3">
          <div className={`${styles.heroKicker} flex items-center gap-2 text-[11px] sm:text-xs font-mono font-bold uppercase tracking-wider sm:tracking-widest`}>
            <TrendingUp className={`w-3.5 h-3.5 shrink-0 ${styles.heroKickerIcon}`} />
            <span>All-Time Portfolio Overview</span>
          </div>

          {/* 3 Equal-Height Aligned Portfolio Tiles */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-stretch">
            {/* 1. Total Outstanding Due Balance */}
            <div className={styles.heroSubCard}>
              <div className="flex items-center justify-between gap-2">
                <span className={`${styles.heroLabel} text-[10px] font-bold uppercase tracking-wider font-mono`}>
                  Current Outstanding Due
                </span>
                <span className={`${styles.heroIconGold} w-6 h-6 rounded-lg flex items-center justify-center shrink-0`}>
                  <Clock className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="flex items-baseline">
                <MoneyDisplay
                  amount={portfolioMetrics.totalOutstanding}
                  size="2xl"
                  amountClassName={`${styles.heroAmountGold} tracking-tight font-black text-xl sm:text-2xl leading-none`}
                />
              </div>
              <span className={`${styles.heroCaption} text-[11px] font-medium leading-tight`}>
                Capital remaining to be collected
              </span>
            </div>

            {/* 2. Total Lifetime Capital Deployed */}
            <div className={styles.heroSubCard}>
              <div className="flex items-center justify-between gap-2">
                <span className={`${styles.heroLabel} text-[10px] font-bold uppercase tracking-wider font-mono`}>
                  Total Capital Deployed
                </span>
                <span className={`${styles.heroIconNeutral} w-6 h-6 rounded-lg flex items-center justify-center shrink-0`}>
                  <CreditCard className="w-3.5 h-3.5" />
                </span>
              </div>
              <div className="flex items-baseline">
                <MoneyDisplay
                  amount={portfolioMetrics.totalDeployed}
                  size="xl"
                  amountClassName={`${styles.heroAmountStrong} tracking-tight font-black text-xl sm:text-2xl leading-none`}
                />
              </div>
              <span className={`${styles.heroCaption} text-[11px] font-medium leading-tight`}>
                Principal across {portfolioMetrics.totalLoansCount} borrower accounts
              </span>
            </div>

            {/* 3. Total Recovered / Settled */}
            <div className={styles.heroSubCard}>
              <div className="flex items-center justify-between gap-2">
                <span className={`${styles.heroLabel} text-[10px] font-bold uppercase tracking-wider font-mono`}>
                  Total Capital Recovered
                </span>
                <span className={`${styles.heroRateBadge} inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md font-mono font-bold leading-none shrink-0`}>
                  <CheckCircle2 className="w-3 h-3" />
                  {portfolioMetrics.collectionRate}%
                </span>
              </div>
              <div className="flex items-baseline">
                <MoneyDisplay
                  amount={portfolioMetrics.totalRecovered}
                  size="xl"
                  amountClassName={`${styles.heroAmountEmerald} tracking-tight font-black text-xl sm:text-2xl leading-none`}
                />
              </div>
              <span className={`${styles.heroCaption} text-[11px] font-medium leading-tight`}>
                Confirmed settled installment receipts
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ─── Operational Activity Header & Controls ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-2 pt-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-xs font-bold text-slate-900 font-serif">
            Operational Activity
          </span>
          <span className="px-2 py-0.5 rounded-md bg-[#701A35]/10 text-[#701A35] font-mono text-[10px] font-bold">
            PERIOD: {filterLabel}
          </span>
        </div>
        <span className="text-[10px] text-slate-500 font-medium">
          Showing activity metrics for selected timeframe
        </span>
      </div>

      {/* ─── 4 High-Impact Period-Scoped KPI Badges ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
        {/* Card 1: Active Syndicated Loans (Count) */}
        <div className={`${styles.kpiCard} ${styles.kpiMaroon} min-w-0`}>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[10px] leading-tight font-bold text-[#701A35] font-mono uppercase tracking-wider">
              Active Client Facilities
            </span>
            <div className="shrink-0 w-7 h-7 rounded-lg bg-[#701A35]/10 text-[#701A35] flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-xl sm:text-[22px] leading-none font-black font-mono text-[#701A35] tabular-nums">
              {portfolioMetrics.activeLoansCount}
            </span>
            <span className="whitespace-nowrap text-[11px] text-slate-600 font-semibold">Active Loans</span>
          </div>
          <div className={`${styles.kpiFooter} flex items-center justify-between gap-1 text-[11px] leading-tight text-slate-600 font-medium`}>
            <span>
              Across <strong className="text-slate-800">{portfolioMetrics.totalLoansCount}</strong> total borrowers
            </span>
          </div>
        </div>

        {/* Card 2: Period Collections */}
        <div className={`${styles.kpiCard} ${styles.kpiEmerald} min-w-0`}>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[10px] leading-tight font-bold text-emerald-900 font-mono uppercase tracking-wider">
              Period Collections
            </span>
            <div className="shrink-0 w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <Banknote className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={periodData.periodCollections}
              size="lg"
              amountClassName="text-emerald-700 font-black text-xl sm:text-[22px] leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} flex items-center justify-between gap-1 text-[11px] leading-tight text-emerald-800 font-semibold`}>
            <span className="truncate">Direct settlements in {filterLabel}</span>
          </div>
        </div>

        {/* Card 3: Unpaid Past Due */}
        <div className={`${styles.kpiCard} ${styles.kpiAmber} min-w-0`}>
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[10px] leading-tight font-bold text-amber-900 font-mono uppercase tracking-wider">
              Unpaid Past Due
            </span>
            <div className="shrink-0 w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={periodData.periodUnpaidPastDue}
              size="lg"
              amountClassName="text-amber-800 font-black text-xl sm:text-[22px] leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} flex items-center justify-between gap-1 text-[11px] leading-tight text-amber-800 font-semibold`}>
            <span className="whitespace-nowrap">{periodData.periodUnpaidCount} Pending EMIs</span>
          </div>
        </div>

        {/* Card 4: Cheque Deposits Pending */}
        <div
          onClick={() => {
            setActiveMainTab('cheques');
            router.push('/cheques');
          }}
          className={`${styles.kpiCard} ${styles.kpiGold} min-w-0 cursor-pointer group`}
          role="button"
          tabIndex={0}
          aria-label="View Pending Cheque Deposits"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-[10px] leading-tight font-bold text-amber-900 font-mono uppercase tracking-wider">
              Cheque Deposits Pending
            </span>
            <div className="shrink-0 w-7 h-7 rounded-lg bg-amber-100 text-amber-800 group-hover:bg-amber-200 transition-colors flex items-center justify-center">
              <Landmark className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5 min-w-0">
            <span className="text-xl sm:text-[22px] leading-none font-black font-mono text-amber-800 tabular-nums">
              {chequePendingStats.count}
            </span>
            <span className="whitespace-nowrap text-[11px] text-amber-900 font-semibold">Pending Cheques</span>
          </div>
          <div className={`${styles.kpiFooter} flex items-center justify-between gap-1 text-[11px] leading-tight text-amber-800 font-semibold`}>
            <span className="min-w-0 truncate">Next: {chequePendingStats.nextDateFormatted}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
          </div>
        </div>
      </div>

      {/* ─── Graphical Band: Portfolio Health Donut + Sparkline + Company Distribution ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Card 1: Portfolio Installment Health Breakdown */}
        <div className={`${styles.dashboardPanelCard} bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between space-y-3`}>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="min-w-0 text-sm leading-tight font-bold text-slate-900 font-serif flex items-center gap-2">
                <PieIcon className="w-4 h-4 text-[#701A35]" /> Installment Health (All-Time)
              </h3>
              <span className="shrink-0 inline-flex items-center gap-1.5 whitespace-nowrap text-[10px] leading-none font-mono font-bold text-slate-600 bg-slate-100 px-2 py-1.5 rounded-full border border-slate-200">
                <span className="text-xs">{portfolioMetrics.totalInstallments}</span>
                <span>Total EMIs</span>
              </span>
            </div>

            {/* Health Distribution Progress Bar */}
            <div className="space-y-2">
              {(() => {
                const hasInstallments = portfolioMetrics.totalInstallments > 0;
                const pendingPct = hasInstallments
                  ? Math.max(
                      0,
                      100 -
                        portfolioMetrics.settledPercent -
                        portfolioMetrics.bouncedPercent -
                        portfolioMetrics.unclassifiedPercent
                    )
                  : 0;
                const healthEase = 1 - Math.pow(1 - Math.min(1, barProgress / 0.8), 3);
                const healthBarWidth = hasInstallments ? 100 * healthEase : 0;
                const isHealthAnimating = barProgress < 1;

                return (
                  <div
                    className={styles.healthTrack}
                    role="progressbar"
                    aria-label="Installment health distribution"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(healthBarWidth)}
                  >
                    <div
                      style={{ width: `${healthBarWidth.toFixed(2)}%` }}
                      className={`${styles.healthFillWrapper} ${
                        isHealthAnimating ? styles.fillLive : styles.fillSmooth
                      }`}
                    >
                      <div
                        style={{ width: `${portfolioMetrics.settledPercent}%` }}
                        className={styles.healthSegSettled}
                        title={`Settled: ${portfolioMetrics.settledCount} (${portfolioMetrics.settledPercent}%)`}
                      />
                      <div
                        style={{ width: `${portfolioMetrics.bouncedPercent}%` }}
                        className={styles.healthSegReturned}
                        title={`Returned: ${portfolioMetrics.bouncedCount} (${portfolioMetrics.bouncedPercent}%)`}
                      />
                      <div
                        style={{ width: `${portfolioMetrics.unclassifiedPercent}%` }}
                        className={styles.healthSegUnclass}
                        title={`Unclassified: ${portfolioMetrics.unclassifiedCount} (${portfolioMetrics.unclassifiedPercent}%)`}
                      />
                      <div
                        style={{ width: `${pendingPct}%` }}
                        className={styles.healthSegPending}
                        title={`Pending: ${portfolioMetrics.pendingCount}`}
                      />
                    </div>
                  </div>
                );
              })()}

              <div className="grid grid-cols-4 gap-1.5 pt-1 text-center font-mono">
                <div className="p-1.5 sm:p-2 bg-emerald-50 rounded-xl border border-emerald-200/80 min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-bold text-emerald-800 block truncate">SETTLED</span>
                  <span className="font-bold text-emerald-700 text-xs block mt-0.5 tabular-nums">{portfolioMetrics.settledCount}</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-rose-50 rounded-xl border border-rose-200/80 min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-bold text-rose-800 block truncate">RETURNED</span>
                  <span className="font-bold text-rose-700 text-xs block mt-0.5 tabular-nums">{portfolioMetrics.bouncedCount}</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-amber-50 rounded-xl border border-amber-200/80 min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-bold text-amber-800 block truncate">PENDING</span>
                  <span className="font-bold text-amber-700 text-xs block mt-0.5 tabular-nums">{portfolioMetrics.pendingCount}</span>
                </div>
                <div className="p-1.5 sm:p-2 bg-slate-100 rounded-xl border border-slate-200/80 min-w-0">
                  <span className="text-[8px] sm:text-[9px] font-bold text-slate-700 block truncate">UNCLASS</span>
                  <span className="font-bold text-slate-700 text-xs block mt-0.5 tabular-nums">{portfolioMetrics.unclassifiedCount}</span>
                </div>
              </div>
            </div>

            {/* Settled Payment Channels */}
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  Settled Payment Modes
                </span>
                <span className="text-[10px] text-emerald-700 font-bold">
                  {portfolioMetrics.settledCount} Cleared EMIs
                </span>
              </div>

              <div className="space-y-1.5 text-xs font-mono">
                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                    <span className="text-slate-700 font-semibold text-[11px]">Cheque (PASS)</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-slate-500 text-[11px]">{portfolioMetrics.passCount} EMIs</span>
                    <MoneyDisplay amount={portfolioMetrics.passAmount} size="xs" amountClassName="text-slate-900 font-bold" />
                  </div>
                </div>

                <div className="flex items-center justify-between p-2 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                    <span className="text-slate-700 font-semibold text-[11px]">Bank Transfer (NEFT)</span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="text-slate-500 text-[11px]">{portfolioMetrics.neftCount} EMIs</span>
                    <MoneyDisplay amount={portfolioMetrics.neftAmount} size="xs" amountClassName="text-slate-900 font-bold" />
                  </div>
                </div>

                {portfolioMetrics.cashCount > 0 && (
                  <div className="flex items-center justify-between p-2 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-amber-600 shrink-0" />
                      <span className="text-slate-700 font-semibold text-[11px]">Cash Collections</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="text-slate-500 text-[11px]">{portfolioMetrics.cashCount} EMIs</span>
                      <MoneyDisplay amount={portfolioMetrics.cashAmount} size="xs" amountClassName="text-slate-900 font-bold" />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Recovery Trajectory Sparkline */}
          <div className="pt-3 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-600 font-medium">Recovery Trajectory</span>
              <span className="font-mono font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-200">
                {trajectoryPeak}% Peak
              </span>
            </div>
            <div className="flex items-end gap-1.5 pt-1">
              {(() => {
                const stagger =
                  recoveryTrajectory.length > 1
                    ? Math.min(0.08, 0.35 / (recoveryTrajectory.length - 1))
                    : 0;
                const fillWindow = Math.max(
                  0.4,
                  1 - stagger * Math.max(0, recoveryTrajectory.length - 1)
                );
                const isAnimating = barProgress < 1;

                return recoveryTrajectory.map((point, i) => {
                  const clampedVal = Math.min(100, Math.max(0, point.pct));
                  const startAt = i * stagger;
                  const localT = Math.min(1, Math.max(0, (barProgress - startAt) / fillWindow));
                  const eased = 1 - Math.pow(1 - localT, 3);
                  const displayHeight = clampedVal * eased;

                  return (
                    <div key={point.fullMonth} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                      <div
                        className={styles.trajectoryTrack}
                        role="progressbar"
                        aria-label={`${point.fullMonth} recovery trajectory`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(displayHeight)}
                        title={`${point.fullMonth}: ${clampedVal}%`}
                      >
                        {clampedVal > 0 && (
                          <div
                            style={{
                              height: `${displayHeight.toFixed(2)}%`,
                              minHeight: eased > 0 ? '3px' : undefined,
                            }}
                            className={`${styles.trajectoryFill} ${
                              isAnimating ? styles.fillLive : styles.fillSmooth
                            }`}
                          />
                        )}
                      </div>
                      <span className="text-[9px] font-mono text-slate-400 leading-none">
                        {point.label}
                      </span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        </div>

        {/* Card 2 & 3: Horizontal Company-Wise Funding Distribution */}
        <div className={`${styles.dashboardPanelCard} lg:col-span-2 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4`}>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 font-serif flex items-center gap-2">
                <Building2 className="w-4 h-4 text-[#701A35] shrink-0" /> Company-Wise Capital Deployment
              </h3>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                Capital funded by ASR GROUP Own Entities vs. Outside Parties
              </p>
            </div>
            <div className="sm:text-right shrink-0">
              <MoneyDisplay
                amount={totalFundedSum}
                size="sm"
                amountClassName="text-[#701A35] font-bold block font-mono"
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {(() => {
              const visibleCompanies = companyFunding.slice(0, 6);
              const stagger =
                visibleCompanies.length > 1
                  ? Math.min(0.08, 0.35 / (visibleCompanies.length - 1))
                  : 0;
              const fillWindow = Math.max(0.4, 1 - stagger * Math.max(0, visibleCompanies.length - 1));

              return visibleCompanies.map((c, idx) => {
                const pct = totalFundedSum > 0 ? (c.totalFunded / totalFundedSum) * 100 : 0;
                const startAt = idx * stagger;
                const localT = Math.min(1, Math.max(0, (barProgress - startAt) / fillWindow));
                const eased = 1 - Math.pow(1 - localT, 3);
                const displayPct = pct * eased;
                const isAnimating = barProgress < 1;

                return (
                  <div
                    key={c.shortCode}
                    onClick={() => {
                      setActiveMainTab('companies');
                      router.push('/companies');
                    }}
                    className={`${styles.deploymentRow} space-y-1 cursor-pointer hover:bg-slate-50/80 p-1.5 -mx-1.5 rounded-xl transition-all duration-100 btn-press`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-slate-900 shrink-0">{c.shortCode}</span>
                        <span className="text-[10px] text-slate-400 truncate">({c.isOutsideParty ? 'Outside Party' : 'ASR Own'})</span>
                      </div>
                      <div className="text-right flex items-baseline gap-1.5 sm:gap-2 shrink-0">
                        <MoneyDisplay
                          amount={c.totalFunded}
                          size="sm"
                          amountClassName="text-slate-900"
                        />
                        <span className="text-slate-400 tabular-nums text-[11px] sm:text-xs">({displayPct.toFixed(1)}%)</span>
                      </div>
                    </div>
                    <div
                      className={styles.deploymentTrack}
                      role="progressbar"
                      aria-label={`${c.shortCode} capital deployment`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Number(displayPct.toFixed(1))}
                    >
                      <div
                        style={{
                          width: `${displayPct.toFixed(2)}%`,
                          minWidth: pct > 0 && eased > 0 ? '3px' : undefined,
                        }}
                        className={`${styles.deploymentFill} ${
                          isAnimating ? styles.fillLive : styles.fillSmooth
                        } ${c.isOutsideParty ? styles.deploymentFillOutside : styles.deploymentFillOwn}`}
                      />
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>
      </div>

      {/* ─── Lower Band: 6-Month Trend + Current Period Due Schedule List ─── */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* 6-Month Dynamic Calendar Trend */}
        {(() => {
          const rawMax = Math.max(0, ...monthlyTrend.map((t) => Math.max(t.disbursed, t.collected)));
          const maxVal = rawMax > 0 ? rawMax : 1;
          const stagger =
            monthlyTrend.length > 1
              ? Math.min(0.07, 0.35 / (monthlyTrend.length - 1))
              : 0;
          const fillWindow = Math.max(0.4, 1 - stagger * Math.max(0, monthlyTrend.length - 1));
          const isAnimating = barProgress < 1;

          return (
            <div className={`${styles.dashboardPanelCard} lg:col-span-2 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-4 sm:gap-5`}>
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <h3 className="text-sm leading-tight font-bold text-slate-900 font-serif flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#701A35] shrink-0" />
                    <span>6-Month Disbursements vs Recoveries</span>
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Monthly capital disbursed compared against confirmed installment collections
                  </p>
                </div>

                <div className="flex items-center gap-2 text-[11px] font-mono shrink-0">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200/80 text-slate-700 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-[#701A35]" />
                    Disbursed
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Collected
                  </span>
                </div>
              </div>

              {/* Plot Area with Y-Axis + Gridlines + Tall Bars */}
              <div className="flex items-stretch gap-2 sm:gap-3">
                {/* Y-Axis Scale */}
                <div className="flex flex-col justify-between items-end text-[9px] sm:text-[10px] font-mono text-slate-400 pb-6 select-none shrink-0 min-w-[36px] sm:min-w-[46px]">
                  <span>{rawMax > 0 ? formatCompactINR(rawMax) : '—'}</span>
                  <span>{rawMax > 0 ? formatCompactINR(rawMax * 0.5) : '—'}</span>
                  <span>₹0</span>
                </div>

                {/* Bars & Baseline */}
                <div className="flex-1 min-w-0 flex flex-col">
                  <div className="relative h-44 sm:h-60 w-full">
                    {/* Horizontal Reference Gridlines (100%, 50%, 0%) */}
                    <div className="absolute inset-0 pointer-events-none flex flex-col justify-between">
                      <div className={styles.trendGridLine} />
                      <div className={styles.trendGridLine} />
                      <div className={styles.trendAxisBase} />
                    </div>

                    {/* Month Columns */}
                    <div className="relative z-10 grid grid-cols-6 gap-1 sm:gap-3 h-full items-end px-0.5 sm:px-1">
                      {monthlyTrend.map((m, idx) => {
                        const startAt = idx * stagger;
                        const localT = Math.min(1, Math.max(0, (barProgress - startAt) / fillWindow));
                        const eased = 1 - Math.pow(1 - localT, 3);

                        const disTargetPct = m.disbursed > 0 ? Math.min(100, Math.max(3, (m.disbursed / maxVal) * 100)) : 0;
                        const colTargetPct = m.collected > 0 ? Math.min(100, Math.max(3, (m.collected / maxVal) * 100)) : 0;
                        const disPct = disTargetPct * eased;
                        const colPct = colTargetPct * eased;
                        const isHovered = hoveredTrendMonth === m.month;
                        const tooltipAlign =
                          idx === 0
                            ? 'left-0'
                            : idx === monthlyTrend.length - 1
                            ? 'right-0'
                            : 'left-1/2 -translate-x-1/2';

                        return (
                          <div
                            key={m.month}
                            onMouseEnter={() => setHoveredTrendMonth(m.month)}
                            onMouseLeave={() => setHoveredTrendMonth((prev) => (prev === m.month ? null : prev))}
                            onClick={() => setHoveredTrendMonth((prev) => (prev === m.month ? null : m.month))}
                            className={`${styles.trendColumn} relative h-full flex items-end justify-center gap-0.5 sm:gap-2 px-0.5 sm:px-1 cursor-pointer sm:cursor-default`}
                          >
                            {isHovered && (
                              <div
                                className={`${styles.trendTooltip} ${tooltipAlign} absolute top-2 z-20 px-2.5 py-1.5 rounded-lg text-[10px] font-mono whitespace-nowrap pointer-events-none`}
                              >
                                <div className="font-bold text-slate-900 mb-0.5">{m.month}</div>
                                <div className="flex items-center justify-between gap-3 text-slate-600">
                                  <span>Disbursed</span>
                                  <span className="font-bold text-slate-900">{formatINR(m.disbursed)}</span>
                                </div>
                                <div className="flex items-center justify-between gap-3 text-emerald-700">
                                  <span>Collected</span>
                                  <span className="font-bold">{formatINR(m.collected)}</span>
                                </div>
                              </div>
                            )}

                            <div
                              style={{
                                height: `${disPct.toFixed(2)}%`,
                                minHeight: m.disbursed > 0 && eased > 0 ? '4px' : undefined,
                              }}
                              className={`${styles.trendBarDisbursed} ${
                                isAnimating ? styles.fillLive : styles.fillSmooth
                              } w-3 sm:w-7 lg:w-8`}
                              data-amount-words="true"
                              data-amount-words-value={String(m.disbursed)}
                              aria-label={`${m.month} Disbursed`}
                            />
                            <div
                              style={{
                                height: `${colPct.toFixed(2)}%`,
                                minHeight: m.collected > 0 && eased > 0 ? '4px' : undefined,
                              }}
                              className={`${styles.trendBarCollected} ${
                                isAnimating ? styles.fillLive : styles.fillSmooth
                              } w-3 sm:w-7 lg:w-8`}
                              data-amount-words="true"
                              data-amount-words-value={String(m.collected)}
                              aria-label={`${m.month} Collected`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* X-Axis Month Labels directly under the baseline */}
                  <div className="grid grid-cols-6 gap-1 sm:gap-3 pt-2 px-0.5 sm:px-1">
                    {monthlyTrend.map((m) => (
                      <span
                        key={m.month}
                        className={`text-[10px] font-mono text-center block truncate transition-colors ${
                          hoveredTrendMonth === m.month
                            ? 'text-slate-900 font-bold'
                            : 'text-slate-500 font-medium'
                        }`}
                      >
                        {m.month.slice(0, 3)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Dynamic Period Due Schedule Quick List */}
        <div className={`${styles.dashboardPanelCard} bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-sm flex flex-col justify-between gap-3`}>
          <div className="flex flex-col min-h-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm leading-tight font-bold text-slate-900 font-serif flex items-center gap-2 min-w-0">
                    <Calendar className="w-4 h-4 text-[#701A35] shrink-0" />
                    <span className="truncate">Due in {filterLabel}</span>
                  </h3>
                  {periodData.totalScheduledCount > 0 && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold bg-[#701A35]/10 text-[#701A35] tabular-nums shrink-0">
                      {periodData.totalScheduledCount}
                    </span>
                  )}
                </div>
                <p className="text-[11px] leading-snug text-slate-500 mt-1">
                  Active collection entries requiring settlement
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveMainTab('schedule');
                  router.push('/schedule');
                }}
                className={`${styles.dueScheduleBtn} shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer`}
              >
                <span>View Schedule</span>
                <ChevronRight className="w-3 h-3" />
              </button>
            </div>

            {periodData.periodSchedule.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-8 px-4 text-center space-y-2 border border-dashed border-slate-200 rounded-xl mt-3 bg-slate-50/50">
                <Inbox className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-700">No installments due in this timeframe</p>
                <p className="text-[11px] text-slate-500 max-w-xs mx-auto">
                  Select <strong>All Time</strong> or browse the full schedule.
                </p>
                <button
                  type="button"
                  onClick={() => setTimeFilter('all')}
                  className="mt-2 px-3 py-1 bg-white border border-slate-300 hover:bg-slate-50 text-[#701A35] text-[11px] font-bold rounded-lg cursor-pointer"
                >
                  Show All Time
                </button>
              </div>
            ) : (
              <div className={`${styles.dueListScroll} mt-3 max-h-[212px] overflow-y-auto pr-1.5 space-y-2`}>
                {periodData.periodSchedule.map((item) => {
                  const parsedDue = parseDateString(item.dueDate);
                  const todayStart = new Date();
                  todayStart.setHours(0, 0, 0, 0);
                  const isOverdue = parsedDue !== null && parsedDue.getTime() < todayStart.getTime();
                  const formattedDueDate = parsedDue
                    ? parsedDue.toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                    : item.dueDate;

                  return (
                    <div
                      key={item.installmentId}
                      onClick={() => {
                        setSelectedLoanId(item.loanId);
                        setActiveMainTab('loans');
                        router.push(`/loans/${item.loanId}`);
                      }}
                      className={`${styles.dueItemRow} ${isOverdue ? styles.dueItemOverdue : ''} cursor-pointer group btn-press`}
                    >
                      <div className="min-w-0">
                        <span
                          className="text-xs font-bold leading-snug text-slate-900 block truncate"
                          title={item.customerName}
                        >
                          {item.customerName}
                        </span>
                        <div className="flex items-center gap-1.5 mt-1 text-[10px] font-mono text-slate-500">
                          <span className="uppercase tracking-wide text-slate-400 truncate">{item.place}</span>
                          <span className="text-slate-300">·</span>
                          <span className={`whitespace-nowrap ${isOverdue ? 'text-amber-600 font-semibold' : ''}`}>
                            {formattedDueDate}
                          </span>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex flex-col items-end gap-1">
                        <MoneyDisplay
                          amount={item.amountDue}
                          size="sm"
                          amountClassName="text-slate-900 font-bold block whitespace-nowrap leading-none"
                        />
                        <div className="flex items-center gap-1.5">
                          <StatusPill status={item.status} size="xs" showIcon={false} />
                          <ChevronRight className="w-3.5 h-3.5 text-slate-400 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {periodData.totalScheduledCount > 0 && (
            <div className="pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-slate-500">
                Showing <strong className="text-slate-700">{periodData.periodSchedule.length}</strong> of{' '}
                <strong className="text-slate-700">{periodData.totalScheduledCount}</strong> due
              </span>
              <span className="text-[10px] text-slate-400">
                Earliest due first
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
