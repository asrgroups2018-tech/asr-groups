'use client';

import React, { useMemo, useState } from 'react';
import {
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Coins,
  Download,
  FileSpreadsheet,
  Filter,
  IndianRupee,
  ListChecks,
  Loader2,
  Search,
  Sparkles,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { getTodayIsoDate } from '@/components/ui/DatePicker';
import { DateRangePicker, DateRangeValue } from '@/components/ui/DateRangePicker';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { StatusPill } from '@/components/ui/StatusPill';
import { useApp } from '@/lib/store';
import { formatIndianCommas } from '@/lib/utils/numberToWords';
import {
  CollectionFilterStatus,
  CollectionViewTab,
  DateBasis,
  OwnershipFilter,
  PeriodMode,
  buildAvailableMonthOptions,
  buildPeriodRange,
  computeCollectionsSnapshot,
  exportCollectionsToExcel,
  exportCollectionsToPDF,
  formatShortDate,
  getMonthKey,
  shiftMonthKey,
} from './collectionsMetrics';
import styles from './CollectionsView.module.css';

function shiftDateIso(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y || 2027, (m || 1) - 1, (d || 1) + deltaDays);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

export function CollectionsView() {
  const { loans, companies, isLoading, showToast } = useApp();
  const todayIso = getTodayIsoDate();
  const currentMonthKey = getMonthKey(todayIso);

  const [activeView, setActiveView] = useState<CollectionViewTab>('company');
  const [periodMode, setPeriodMode] = useState<PeriodMode>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthKey);
  const [anchorDate, setAnchorDate] = useState<string>(todayIso);
  const [customRange, setCustomRange] = useState<DateRangeValue>({
    startDate: null,
    endDate: null,
  });
  const [dateBasis, setDateBasis] = useState<DateBasis>('dueDate');
  const [companyFilter, setCompanyFilter] = useState<string>('ALL');
  const [ownershipFilter, setOwnershipFilter] = useState<OwnershipFilter>('ALL');
  const [statusFilter, setStatusFilter] = useState<CollectionFilterStatus>('ALL');
  const [modeFilter, setModeFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isExporting, setIsExporting] = useState<'excel' | 'pdf' | null>(null);

  const monthOptions = useMemo(
    () => buildAvailableMonthOptions(loans, todayIso),
    [loans, todayIso]
  );

  const periodRange = useMemo(
    () =>
      buildPeriodRange(
        periodMode,
        selectedMonth,
        anchorDate,
        customRange.startDate,
        customRange.endDate
      ),
    [periodMode, selectedMonth, anchorDate, customRange]
  );

  const snapshot = useMemo(
    () =>
      computeCollectionsSnapshot({
        loans,
        companies,
        periodRange,
        dateBasis,
        companyCodeFilter: companyFilter,
        ownershipFilter,
        todayIso,
      }),
    [loans, companies, periodRange, dateBasis, companyFilter, ownershipFilter, todayIso]
  );

  const availableModes = useMemo(() => {
    const set = new Set<string>();
    snapshot.periodRows.forEach((r) => {
      if (r.paymentMode) set.add(r.paymentMode);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [snapshot.periodRows]);

  const statusCounts = useMemo(() => {
    const counts = {
      ALL: snapshot.periodRows.length,
      PAID: 0,
      PARTIAL: 0,
      PENDING: 0,
      OVERDUE: 0,
      BOUNCE: 0,
    };
    snapshot.periodRows.forEach((r) => {
      if (r.isBounce) counts.BOUNCE += 1;
      else if (r.isPaid) counts.PAID += 1;
      else if (r.isPartial) counts.PARTIAL += 1;
      else counts.PENDING += 1;
      if (r.isOverdue) counts.OVERDUE += 1;
    });
    return counts;
  }, [snapshot.periodRows]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return snapshot.periodRows.filter((r) => {
      if (statusFilter === 'PAID' && !r.isPaid) return false;
      if (statusFilter === 'PARTIAL' && !r.isPartial) return false;
      if (statusFilter === 'PENDING' && (r.isPaid || r.isPartial || r.isBounce)) return false;
      if (statusFilter === 'OVERDUE' && !r.isOverdue) return false;
      if (statusFilter === 'BOUNCE' && !r.isBounce) return false;
      if (modeFilter !== 'ALL' && r.paymentMode !== modeFilter) return false;

      if (q) {
        const hay = [
          r.customerName,
          r.loanCodeNo,
          r.place,
          r.paymentMode,
          r.chqNo,
          r.companies.map((c) => `${c.code} ${c.name}`).join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [snapshot.periodRows, statusFilter, modeFilter, searchQuery]);

  const selectedCompanyLabel = useMemo(() => {
    if (companyFilter === 'ALL') {
      if (ownershipFilter === 'ASR') return 'ASR Own Entities';
      if (ownershipFilter === 'OUTSIDE') return 'Outside Party Entities';
      return 'All Companies';
    }
    const found = companies.find(
      (c) => c.shortCode.toUpperCase() === companyFilter.toUpperCase()
    );
    return found ? `${found.shortCode} • ${found.name}` : companyFilter;
  }, [companyFilter, ownershipFilter, companies]);

  const companyDropdownOptions = useMemo(
    () => [
      { value: 'ALL', label: 'All Companies' },
      ...companies
        .slice()
        .sort((a, b) => a.shortCode.localeCompare(b.shortCode))
        .map((c) => ({
          value: c.shortCode.toUpperCase(),
          label: `${c.shortCode} — ${c.name}`,
        })),
    ],
    [companies]
  );

  const monthSelectOptions = useMemo(
    () =>
      monthOptions.map((m) => ({
        value: m.value,
        label: `${m.label}${m.dueTotal > 0 ? ` · Due ₹${formatIndianCommas(m.dueTotal)}` : ''}`,
      })),
    [monthOptions]
  );

  const companyTotals = useMemo(() => {
    return snapshot.companySummaries.reduce(
      (acc, c) => {
        acc.todayCollected += c.todayCollected;
        acc.todayDue += c.todayDue;
        acc.periodDue += c.periodDue;
        acc.periodPrincipalDue += c.periodPrincipalDue;
        acc.periodInterestDue += c.periodInterestDue;
        acc.periodCollected += c.periodCollected;
        acc.periodPending += c.periodPending;
        return acc;
      },
      {
        todayCollected: 0,
        todayDue: 0,
        periodDue: 0,
        periodPrincipalDue: 0,
        periodInterestDue: 0,
        periodCollected: 0,
        periodPending: 0,
      }
    );
  }, [snapshot.companySummaries]);

  const companyTotalRecoveryPct =
    companyTotals.periodDue > 0
      ? Math.round((companyTotals.periodCollected / companyTotals.periodDue) * 1000) / 10
      : 0;

  const visibleTotals = useMemo(() => {
    return visibleRows.reduce(
      (acc, r) => {
        const effColl =
          dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
            ? r.scopedCollectedInRange
            : r.scopedCollected;
        acc.due += r.scopedDue;
        acc.principalDue += r.scopedPrincipalDue;
        acc.interestDue += r.scopedInterestDue;
        acc.collected += effColl;
        acc.balance += r.scopedBalance;
        return acc;
      },
      { due: 0, principalDue: 0, interestDue: 0, collected: 0, balance: 0 }
    );
  }, [visibleRows, dateBasis, periodRange]);

  const totalInterest = snapshot.periodSummary.periodInterestDue;
  const asrIntPct =
    totalInterest > 0
      ? Math.round((snapshot.periodSummary.asrInterestDue / totalInterest) * 100)
      : 0;
  const outIntPct = totalInterest > 0 ? Math.max(0, 100 - asrIntPct) : 0;

  const handleExcelExport = async () => {
    if (isExporting) return;
    setIsExporting('excel');
    try {
      await exportCollectionsToExcel({
        rows: visibleRows,
        companySummaries: snapshot.companySummaries,
        periodSummary: snapshot.periodSummary,
        periodLabel: periodRange.label,
        companyLabel: selectedCompanyLabel,
        shortSlug: periodRange.shortSlug,
      });
      showToast('Excel Downloaded', `Exported ${visibleRows.length} collection rows.`, 'success');
    } catch (err) {
      showToast(
        'Export Failed',
        err instanceof Error ? err.message : 'Could not export Excel report.',
        'error'
      );
    } finally {
      setIsExporting(null);
    }
  };

  const handlePdfExport = () => {
    if (isExporting) return;
    setIsExporting('pdf');
    try {
      exportCollectionsToPDF({
        rows: visibleRows,
        companySummaries: snapshot.companySummaries,
        periodSummary: snapshot.periodSummary,
        periodLabel: periodRange.label,
        companyLabel: selectedCompanyLabel,
        shortSlug: periodRange.shortSlug,
      });
      showToast('PDF Downloaded', `Exported ${visibleRows.length} collection rows.`, 'success');
    } catch (err) {
      showToast(
        'Export Failed',
        err instanceof Error ? err.message : 'Could not export PDF report.',
        'error'
      );
    } finally {
      setIsExporting(null);
    }
  };

  const handlePeriodNav = (delta: number) => {
    if (periodMode === 'monthly') {
      setSelectedMonth((m) => shiftMonthKey(m, delta));
    } else if (periodMode === 'daily') {
      setAnchorDate((d) => shiftDateIso(d, delta));
    } else if (periodMode === 'weekly') {
      setAnchorDate((d) => shiftDateIso(d, delta * 7));
    }
  };

  const handleResetToCurrent = () => {
    setSelectedMonth(currentMonthKey);
    setAnchorDate(todayIso);
  };

  return (
    <div className={`space-y-4 ${styles.collectionsPage}`}>
      {/* ─── Header Card ─── */}
      <div className={`p-4 sm:p-5 ${styles.headerCard}`}>
        <div className="flex flex-col gap-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${styles.headerIcon}`}
            >
              <Wallet className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="text-lg font-bold tracking-tight sm:text-xl"
                  style={{ color: 'var(--text-primary)' }}
                >
                  Collections Summary
                </h1>
                <span
                  className="rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap"
                  style={{
                    background: 'rgba(197, 160, 89, 0.14)',
                    color: 'var(--gold-dark)',
                    border: '1px solid rgba(197, 160, 89, 0.34)',
                  }}
                >
                  {periodRange.label}
                </span>
                {companyFilter !== 'ALL' && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap"
                    style={{
                      background: 'rgba(112, 26, 53, 0.24)',
                      color: '#eed8a1',
                      border: '1px solid rgba(238, 216, 161, 0.3)',
                    }}
                  >
                    {companyFilter}
                    <button
                      type="button"
                      onClick={() => setCompanyFilter('ALL')}
                      aria-label="Clear company filter"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
              <p
                className="mt-0.5 text-xs sm:text-sm"
                style={{ color: 'var(--text-secondary)' }}
              >
                Today&apos;s collections, company-wise recovery, principal &amp; ASR/Outside interest breakdown
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExcelExport}
              disabled={isExporting !== null}
              className={`${styles.actionBtn} ${styles.exportExcelBtn}`}
            >
              {isExporting === 'excel' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="h-3.5 w-3.5" />
              )}
              <span>Export Excel</span>
            </button>

            <button
              type="button"
              onClick={handlePdfExport}
              disabled={isExporting !== null}
              className={`${styles.actionBtn} ${styles.exportPdfBtn}`}
            >
              {isExporting === 'pdf' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>Export PDF</span>
            </button>
          </div>
        </div>
      </div>

      {/* ─── 4 Clear Executive KPI Cards ─── */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* KPI 1: Today's Collection */}
        <button
          type="button"
          onClick={() => {
            setPeriodMode('daily');
            setAnchorDate(todayIso);
          }}
          className={`text-left ${styles.kpiCard} ${styles.kpiEmerald}`}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Today&apos;s Collection ({formatShortDate(todayIso)})
            </span>
            <span className="rounded-lg bg-emerald-500/15 p-1.5 text-emerald-500">
              <IndianRupee className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <MoneyDisplay
              amount={snapshot.todaySummary.todayCollected}
              size="xl"
              className="text-emerald-500"
            />
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              received today
            </span>
          </div>
          <div
            className="mt-2 grid grid-cols-2 gap-2 border-t pt-2 text-[11px] font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Today Due: </span>
              <span style={{ color: 'var(--text-primary)' }}>
                ₹{formatIndianCommas(snapshot.todaySummary.todayDue)}
              </span>
            </div>
            <div className="text-right">
              <span style={{ color: 'var(--text-muted)' }}>Pending: </span>
              <span className="text-amber-500">
                ₹{formatIndianCommas(snapshot.todaySummary.todayPending)}
              </span>
            </div>
          </div>
        </button>

        {/* KPI 2: Period Collected + Principal / Interest Split */}
        <div className={`${styles.kpiCard} ${styles.kpiGold}`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Total Collected ({periodRange.label})
            </span>
            <span className="rounded-lg bg-amber-500/15 p-1.5 text-amber-500">
              <Coins className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <MoneyDisplay
              amount={snapshot.periodSummary.periodCollected}
              size="xl"
              className="text-amber-400"
            />
            <span className="text-xs font-bold text-emerald-500">
              {snapshot.periodSummary.periodRecoveryPct.toFixed(1)}% recovered
            </span>
          </div>
          <div
            className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-[11px] font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <span>Due: ₹{formatIndianCommas(snapshot.periodSummary.periodDue)}</span>
            <span>
              Prin ₹{formatIndianCommas(snapshot.periodSummary.periodPrincipalDue)} · Int ₹
              {formatIndianCommas(snapshot.periodSummary.periodInterestDue)}
            </span>
          </div>
        </div>

        {/* KPI 3: Pending Balance */}
        <div className={`${styles.kpiCard} ${styles.kpiRose}`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Balance Pending ({periodRange.label})
            </span>
            <span className="rounded-lg bg-rose-500/15 p-1.5 text-rose-500">
              <CalendarClock className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <MoneyDisplay
              amount={snapshot.periodSummary.periodPending}
              size="xl"
              className="text-rose-500"
            />
            <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              remaining due
            </span>
          </div>
          <div
            className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-[11px] font-semibold"
            style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
          >
            <span>
              {snapshot.periodSummary.fullPaidCount} Paid · {snapshot.periodSummary.partialCount} Partial ·{' '}
              {snapshot.periodSummary.pendingCount} Pending
            </span>
            <span className="text-rose-400">
              {snapshot.periodSummary.overdueCount} Overdue
            </span>
          </div>
        </div>

        {/* KPI 4: Interest Earnings (ASR vs Outside) */}
        <div className={`${styles.kpiCard} ${styles.kpiViolet}`}>
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Interest Breakdown ({periodRange.label})
            </span>
            <span className="rounded-lg bg-violet-500/15 p-1.5 text-violet-400">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <MoneyDisplay
              amount={snapshot.periodSummary.periodInterestDue}
              size="xl"
              className="text-violet-300"
            />
            <span className="text-[11px] font-bold text-emerald-500">
              Coll: ₹{formatIndianCommas(snapshot.periodSummary.periodInterestCollected)}
            </span>
          </div>
          <div
            className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t pt-2 text-[11px] font-semibold"
            style={{ borderColor: 'var(--border)' }}
          >
            <span className="text-emerald-500">
              ASR Own ({asrIntPct}%): ₹{formatIndianCommas(snapshot.periodSummary.asrInterestDue)}
            </span>
            <span className="text-violet-400">
              Outside ({outIntPct}%): ₹
              {formatIndianCommas(snapshot.periodSummary.outsideInterestDue)}
            </span>
          </div>
        </div>
      </div>

      {/* ─── Filter & View Switcher Toolbar ─── */}
      <div className={`space-y-3 p-3.5 sm:p-4 ${styles.surfaceCard}`}>
        {/* Top Row: View Switch Toggle + Period Mode + Month/Date Selector */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          {/* Single Table View Switcher Toggle */}
          <div className={styles.viewSwitch} role="tablist" aria-label="Collections table view">
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'company'}
              onClick={() => setActiveView('company')}
              className={`${styles.viewSwitchBtn} ${
                activeView === 'company' ? styles.viewSwitchBtnActive : ''
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Company-Wise ({snapshot.companySummaries.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeView === 'ledger'}
              onClick={() => setActiveView('ledger')}
              className={`${styles.viewSwitchBtn} ${
                activeView === 'ledger' ? styles.viewSwitchBtnActive : ''
              }`}
            >
              <ListChecks className="h-3.5 w-3.5" />
              <span>Collections List ({visibleRows.length})</span>
            </button>
          </div>

          {/* Period Mode + Month Picker */}
          <div className="flex flex-wrap items-center gap-2">
            <div className={styles.filterPillGroup}>
              {(
                [
                  { id: 'monthly', label: 'Monthly' },
                  { id: 'daily', label: 'Today' },
                  { id: 'weekly', label: 'Weekly' },
                  { id: 'all', label: 'All Time' },
                  { id: 'custom', label: 'Custom' },
                ] as { id: PeriodMode; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPeriodMode(item.id);
                    if (item.id === 'daily') setAnchorDate(todayIso);
                  }}
                  className={`${styles.filterPill} ${
                    periodMode === item.id ? styles.filterPillActive : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {periodMode === 'monthly' && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handlePeriodNav(-1)}
                  className="rounded-lg border p-1.5 transition hover:bg-black/5"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="min-w-[200px]">
                  <CustomSelect
                    value={selectedMonth}
                    onChange={setSelectedMonth}
                    options={monthSelectOptions}
                    placeholder="Select month"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handlePeriodNav(1)}
                  className="rounded-lg border p-1.5 transition hover:bg-black/5"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  aria-label="Next month"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                {selectedMonth !== currentMonthKey && (
                  <button
                    type="button"
                    onClick={handleResetToCurrent}
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-bold transition whitespace-nowrap"
                    style={{
                      borderColor: 'rgba(197, 160, 89, 0.45)',
                      color: 'var(--gold-dark)',
                      background: 'rgba(197, 160, 89, 0.1)',
                    }}
                  >
                    This Month
                  </button>
                )}
              </div>
            )}

            {(periodMode === 'daily' || periodMode === 'weekly') && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handlePeriodNav(-1)}
                  className="rounded-lg border p-1.5 transition hover:bg-black/5"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  aria-label="Previous period"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <span
                  className="rounded-lg border px-3 py-1.5 text-xs font-bold whitespace-nowrap"
                  style={{
                    background: 'var(--surface-subtle)',
                    borderColor: 'var(--border)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {periodRange.label}
                </span>
                <button
                  type="button"
                  onClick={() => handlePeriodNav(1)}
                  className="rounded-lg border p-1.5 transition hover:bg-black/5"
                  style={{
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                  aria-label="Next period"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                {anchorDate !== todayIso && (
                  <button
                    type="button"
                    onClick={handleResetToCurrent}
                    className="rounded-lg border px-2.5 py-1.5 text-xs font-bold transition whitespace-nowrap"
                    style={{
                      borderColor: 'rgba(197, 160, 89, 0.45)',
                      color: 'var(--gold-dark)',
                      background: 'rgba(197, 160, 89, 0.1)',
                    }}
                  >
                    Today
                  </button>
                )}
              </div>
            )}

            {periodMode === 'custom' && (
              <div className="min-w-[220px]">
                <DateRangePicker
                  value={customRange}
                  onChange={setCustomRange}
                  label="Select Date Range"
                />
              </div>
            )}
          </div>
        </div>

        {/* Bottom Filter Row: Company + Ownership + Date Basis + Search (when ledger active) */}
        <div
          className="flex flex-wrap items-center justify-between gap-2.5 border-t pt-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[210px]">
              <CustomSelect
                value={companyFilter}
                onChange={setCompanyFilter}
                options={companyDropdownOptions}
                placeholder="Company Filter"
              />
            </div>

            <div className={styles.filterPillGroup}>
              {(
                [
                  { id: 'ALL', label: 'All Entities' },
                  { id: 'ASR', label: 'ASR Own' },
                  { id: 'OUTSIDE', label: 'Outside' },
                ] as { id: OwnershipFilter; label: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setOwnershipFilter(item.id);
                    if (item.id !== 'ALL') setCompanyFilter('ALL');
                  }}
                  className={`${styles.filterPill} ${
                    ownershipFilter === item.id ? styles.filterPillActive : ''
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className={styles.filterPillGroup}>
              <button
                type="button"
                onClick={() => setDateBasis('dueDate')}
                className={`${styles.filterPill} ${
                  dateBasis === 'dueDate' ? styles.filterPillActive : ''
                }`}
              >
                By Due Date
              </button>
              <button
                type="button"
                onClick={() => setDateBasis('recdDate')}
                className={`${styles.filterPill} ${
                  dateBasis === 'recdDate' ? styles.filterPillActive : ''
                }`}
              >
                By Recd. Date
              </button>
            </div>
          </div>

          {activeView === 'ledger' && (
            <div className="flex flex-wrap items-center gap-2">
              {availableModes.length > 0 && (
                <div className="min-w-[130px]">
                  <CustomSelect
                    value={modeFilter}
                    onChange={setModeFilter}
                    options={[
                      { value: 'ALL', label: 'All Modes' },
                      ...availableModes.map((m) => ({ value: m, label: m })),
                    ]}
                    placeholder="Mode"
                  />
                </div>
              )}
              <div className="relative min-w-[220px]">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search customer, loan code..."
                  className="w-full rounded-xl border py-1.5 pl-8 pr-8 text-xs outline-none transition"
                  style={{
                    background: 'var(--surface-subtle)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2"
                    style={{ color: 'var(--text-muted)' }}
                    aria-label="Clear search"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ─── Single Active Table Container (Switched by View Toggle) ─── */}
      <div className={`overflow-hidden ${styles.surfaceCard}`}>
        {activeView === 'company' ? (
          <>
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3"
              style={{ borderColor: 'var(--border)' }}
            >
              <div>
                <h2 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                  Company-Wise Collections &amp; Interest ({periodRange.label})
                </h2>
                <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Click any company row to open its filtered customer collections list
                </p>
              </div>
              {companyFilter !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setCompanyFilter('ALL')}
                  className="inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold text-amber-400 transition hover:bg-amber-500/10"
                  style={{ borderColor: 'rgba(197, 160, 89, 0.4)' }}
                >
                  <Filter className="h-3 w-3" />
                  Show All Companies
                </button>
              )}
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading company collections...</span>
              </div>
            ) : snapshot.companySummaries.length === 0 ? (
              <div className="px-4 py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                No company collections found for {periodRange.label}. Try selecting{' '}
                <button
                  type="button"
                  onClick={() => setPeriodMode('all')}
                  className="font-bold text-amber-400 underline"
                >
                  All Time
                </button>
                .
              </div>
            ) : (
              <>
                {/* Desktop Compact Company Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className={styles.gridTable}>
                    <thead>
                      <tr>
                        <th className="text-left">Company</th>
                        <th className="text-left">Type</th>
                        <th className="text-right">Today Coll.</th>
                        <th className="text-right">Total Due</th>
                        <th className="text-right">Principal</th>
                        <th className="text-right">Interest</th>
                        <th className="text-right">Collected</th>
                        <th className="text-right">Balance</th>
                        <th className="text-right">Recovery</th>
                      </tr>
                    </thead>
                    <tbody>
                      {snapshot.companySummaries.map((comp) => {
                        const isSelected =
                          companyFilter.toUpperCase() === comp.code.toUpperCase();
                        return (
                          <tr
                            key={comp.code}
                            onClick={() => {
                              setCompanyFilter(comp.code);
                              setActiveView('ledger');
                            }}
                            className={`cursor-pointer ${
                              isSelected ? styles.selectedCompanyRow : ''
                            }`}
                          >
                            <td>
                              <div className="flex items-center gap-2">
                                <span
                                  className="inline-flex min-w-[44px] justify-center rounded-md border px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap"
                                  style={{
                                    background: 'rgba(197, 160, 89, 0.14)',
                                    color: 'var(--gold-dark)',
                                    borderColor: 'rgba(197, 160, 89, 0.35)',
                                  }}
                                >
                                  {comp.code}
                                </span>
                                <div>
                                  <div
                                    className="text-xs font-bold whitespace-nowrap"
                                    style={{ color: 'var(--text-primary)' }}
                                  >
                                    {comp.name}
                                  </div>
                                  <div
                                    className="text-[10.5px] whitespace-nowrap"
                                    style={{ color: 'var(--text-muted)' }}
                                  >
                                    {comp.loanCount} {comp.loanCount === 1 ? 'loan' : 'loans'} ·{' '}
                                    {comp.installmentCount} EMIs
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td>
                              <span
                                className="inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap"
                                style={{
                                  background: comp.isOutsideParty
                                    ? 'rgba(139, 92, 246, 0.14)'
                                    : 'rgba(16, 185, 129, 0.14)',
                                  color: comp.isOutsideParty ? '#a78bfa' : '#10b981',
                                  border: comp.isOutsideParty
                                    ? '1px solid rgba(139, 92, 246, 0.32)'
                                    : '1px solid rgba(16, 185, 129, 0.32)',
                                }}
                              >
                                {comp.isOutsideParty ? 'Outside' : 'ASR Own'}
                              </span>
                            </td>
                            <td className="text-right text-xs font-bold tabular-nums text-emerald-500 whitespace-nowrap">
                              ₹{formatIndianCommas(comp.todayCollected)}
                            </td>
                            <td
                              className="text-right text-xs font-bold tabular-nums whitespace-nowrap"
                              style={{ color: 'var(--text-primary)' }}
                            >
                              ₹{formatIndianCommas(comp.periodDue)}
                            </td>
                            <td
                              className="text-right text-xs font-semibold tabular-nums whitespace-nowrap"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              ₹{formatIndianCommas(comp.periodPrincipalDue)}
                            </td>
                            <td
                              className={`text-right text-xs font-bold tabular-nums whitespace-nowrap ${
                                comp.isOutsideParty ? 'text-violet-400' : 'text-emerald-400'
                              }`}
                            >
                              ₹{formatIndianCommas(comp.periodInterestDue)}
                            </td>
                            <td className="text-right text-xs font-bold tabular-nums text-emerald-500 whitespace-nowrap">
                              ₹{formatIndianCommas(comp.periodCollected)}
                            </td>
                            <td className="text-right text-xs font-bold tabular-nums text-rose-500 whitespace-nowrap">
                              ₹{formatIndianCommas(comp.periodPending)}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <div
                                  className="h-1.5 w-14 overflow-hidden rounded-full"
                                  style={{ background: 'var(--surface-subtle)' }}
                                >
                                  <div
                                    className="h-full rounded-full bg-emerald-500"
                                    style={{ width: `${Math.min(100, comp.recoveryPercent)}%` }}
                                  />
                                </div>
                                <span
                                  className="min-w-[38px] text-right text-xs font-bold tabular-nums"
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {comp.recoveryPercent.toFixed(1)}%
                                </span>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr>
                        <td colSpan={2} className="text-xs uppercase tracking-wider whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                          Total ({snapshot.companySummaries.length} Companies)
                        </td>
                        <td className="text-right text-xs tabular-nums text-emerald-500 whitespace-nowrap">
                          ₹{formatIndianCommas(companyTotals.todayCollected)}
                        </td>
                        <td className="text-right text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                          ₹{formatIndianCommas(companyTotals.periodDue)}
                        </td>
                        <td className="text-right text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                          ₹{formatIndianCommas(companyTotals.periodPrincipalDue)}
                        </td>
                        <td className="text-right text-xs tabular-nums text-amber-400 whitespace-nowrap">
                          ₹{formatIndianCommas(companyTotals.periodInterestDue)}
                        </td>
                        <td className="text-right text-xs tabular-nums text-emerald-500 whitespace-nowrap">
                          ₹{formatIndianCommas(companyTotals.periodCollected)}
                        </td>
                        <td className="text-right text-xs tabular-nums text-rose-500 whitespace-nowrap">
                          ₹{formatIndianCommas(companyTotals.periodPending)}
                        </td>
                        <td className="text-right text-xs tabular-nums whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                          {companyTotalRecoveryPct.toFixed(1)}%
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Mobile Company Cards */}
                <div className="grid grid-cols-1 gap-2.5 p-3 md:hidden">
                  {snapshot.companySummaries.map((comp) => (
                    <button
                      key={comp.code}
                      type="button"
                      onClick={() => {
                        setCompanyFilter(comp.code);
                        setActiveView('ledger');
                      }}
                      className="rounded-xl border p-3 text-left transition"
                      style={{
                        background: 'var(--surface-subtle)',
                        borderColor: 'var(--border)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="rounded-md px-2 py-0.5 text-xs font-bold"
                            style={{
                              background: 'rgba(197, 160, 89, 0.16)',
                              color: 'var(--gold-dark)',
                            }}
                          >
                            {comp.code}
                          </span>
                          <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
                            {comp.name}
                          </span>
                        </div>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                          style={{
                            background: comp.isOutsideParty
                              ? 'rgba(139, 92, 246, 0.14)'
                              : 'rgba(16, 185, 129, 0.14)',
                            color: comp.isOutsideParty ? '#a78bfa' : '#10b981',
                          }}
                        >
                          {comp.isOutsideParty ? 'Outside' : 'ASR Own'}
                        </span>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Total Due: </span>
                          <span className="font-bold" style={{ color: 'var(--text-primary)' }}>
                            ₹{formatIndianCommas(comp.periodDue)}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Today Coll: </span>
                          <span className="font-bold text-emerald-500">
                            ₹{formatIndianCommas(comp.todayCollected)}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Principal: </span>
                          <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                            ₹{formatIndianCommas(comp.periodPrincipalDue)}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Interest: </span>
                          <span className={`font-bold ${comp.isOutsideParty ? 'text-violet-400' : 'text-emerald-400'}`}>
                            ₹{formatIndianCommas(comp.periodInterestDue)}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Collected: </span>
                          <span className="font-bold text-emerald-500">
                            ₹{formatIndianCommas(comp.periodCollected)}
                          </span>
                        </div>
                        <div>
                          <span style={{ color: 'var(--text-muted)' }}>Balance: </span>
                          <span className="font-bold text-rose-500">
                            ₹{formatIndianCommas(comp.periodPending)}
                          </span>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        ) : (
          <>
            {/* Collections List Filter Strip */}
            <div
              className="flex flex-col gap-2.5 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              style={{ borderColor: 'var(--border)' }}
            >
              <div className={styles.filterPillGroup}>
                {(
                  [
                    { id: 'ALL', label: `All (${statusCounts.ALL})` },
                    { id: 'PAID', label: `Paid (${statusCounts.PAID})` },
                    { id: 'PARTIAL', label: `Partial (${statusCounts.PARTIAL})` },
                    { id: 'PENDING', label: `Pending (${statusCounts.PENDING})` },
                    { id: 'OVERDUE', label: `Overdue (${statusCounts.OVERDUE})` },
                    ...(statusCounts.BOUNCE > 0
                      ? [
                          {
                            id: 'BOUNCE' as CollectionFilterStatus,
                            label: `Bounce (${statusCounts.BOUNCE})`,
                          },
                        ]
                      : []),
                  ] as { id: CollectionFilterStatus; label: string }[]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`${styles.filterPill} ${
                      statusFilter === pill.id ? styles.filterPillActive : ''
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
                <span>
                  Due: <strong style={{ color: 'var(--text-primary)' }}>₹{formatIndianCommas(visibleTotals.due)}</strong>
                </span>
                <span>·</span>
                <span>
                  Prin: <strong style={{ color: 'var(--text-primary)' }}>₹{formatIndianCommas(visibleTotals.principalDue)}</strong>
                </span>
                <span>·</span>
                <span>
                  Int: <strong className="text-amber-400">₹{formatIndianCommas(visibleTotals.interestDue)}</strong>
                </span>
                <span>·</span>
                <span>
                  Coll: <strong className="text-emerald-500">₹{formatIndianCommas(visibleTotals.collected)}</strong>
                </span>
                <span>·</span>
                <span>
                  Bal: <strong className="text-rose-500">₹{formatIndianCommas(visibleTotals.balance)}</strong>
                </span>
              </div>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-sm" style={{ color: 'var(--text-muted)' }}>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading collections list...</span>
              </div>
            ) : visibleRows.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <Sparkles className="mx-auto mb-2 h-6 w-6 text-amber-400" />
                <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                  No collections match the current filter
                </p>
                <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                  Try another month, clear company/status filters, or switch to All Time.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop Compact Box-Grid Table (All columns visible, zero clipping) */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className={styles.gridTable}>
                    <thead>
                      <tr>
                        <th className="text-center">#</th>
                        <th className="text-left">Customer / Loan</th>
                        <th className="text-center">EMI</th>
                        <th className="text-left">Due / Recd. Date</th>
                        <th className="text-right">EMI Due (Prin + Int)</th>
                        <th className="text-right">Collected</th>
                        <th className="text-right">Balance</th>
                        <th className="text-left">Company Split</th>
                        <th className="text-center">Mode</th>
                        <th className="text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRows.map((row, idx) => {
                        const effCollected =
                          dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
                            ? row.scopedCollectedInRange
                            : row.scopedCollected;
                        const displayStatus = row.isBounce
                          ? 'RET'
                          : row.isPaid
                            ? row.installment.status || 'Cleared'
                            : row.isPartial
                              ? 'Partial'
                              : row.isOverdue
                                ? 'Overdue'
                                : 'Pending';

                        const filteredCompanies = row.companies.filter(
                          (c) =>
                            companyFilter === 'ALL' ||
                            c.code.toUpperCase() === companyFilter.toUpperCase()
                        );

                        return (
                          <tr key={row.installmentId}>
                            <td
                              className="text-center text-xs font-semibold tabular-nums"
                              style={{ color: 'var(--text-muted)' }}
                            >
                              {idx + 1}
                            </td>
                            <td>
                              <div className="text-xs font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                                {row.customerName}
                              </div>
                              <div className="mt-0.5 text-[10.5px] whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                                <span className="font-bold text-amber-400">{row.loanCodeNo}</span> ·{' '}
                                {row.place}
                              </div>
                            </td>
                            <td className="text-center whitespace-nowrap">
                              <span
                                className="inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold"
                                style={{
                                  background:
                                    row.rowType === 'PENALTY'
                                      ? 'rgba(244, 63, 94, 0.14)'
                                      : 'var(--surface-subtle)',
                                  borderColor: 'var(--border)',
                                  color:
                                    row.rowType === 'PENALTY'
                                      ? '#f43f5e'
                                      : 'var(--text-primary)',
                                }}
                              >
                                {row.rowType === 'PENALTY' ? 'PEN' : `#${row.seqNo}`}
                              </span>
                            </td>
                            <td className="whitespace-nowrap">
                              <div
                                className="text-xs font-semibold"
                                style={{ color: row.isOverdue ? '#f43f5e' : 'var(--text-primary)' }}
                              >
                                {formatShortDate(row.dueDate)}
                              </div>
                              <div className="mt-0.5 text-[10.5px]" style={{ color: row.recdDate ? '#10b981' : 'var(--text-muted)' }}>
                                {row.recdDate
                                  ? `Recd: ${formatShortDate(row.recdDate)}`
                                  : row.followUpDate
                                    ? `F/U: ${formatShortDate(row.followUpDate)}`
                                    : 'Not received'}
                              </div>
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <div
                                className="text-xs font-bold tabular-nums"
                                style={{ color: 'var(--text-primary)' }}
                              >
                                ₹{formatIndianCommas(row.scopedDue)}
                              </div>
                              <div className="mt-0.5 text-[10.5px] font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
                                P: ₹{formatIndianCommas(row.scopedPrincipalDue)} · I:{' '}
                                <span className="text-amber-400">
                                  ₹{formatIndianCommas(row.scopedInterestDue)}
                                </span>
                              </div>
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <div className="text-xs font-bold tabular-nums text-emerald-500">
                                ₹{formatIndianCommas(effCollected)}
                              </div>
                              {effCollected > 0 && (
                                <div className="mt-0.5 text-[10.5px] tabular-nums text-emerald-400/80">
                                  Int: ₹{formatIndianCommas(row.scopedInterestCollected)}
                                </div>
                              )}
                            </td>
                            <td className="text-right text-xs font-bold tabular-nums text-rose-500 whitespace-nowrap">
                              ₹{formatIndianCommas(row.scopedBalance)}
                            </td>
                            <td>
                              <div className="flex max-w-[260px] flex-wrap gap-1">
                                {filteredCompanies.map((c) => (
                                  <span
                                    key={c.code}
                                    className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10.5px] font-semibold whitespace-nowrap"
                                    style={{
                                      background: c.isOutsideParty
                                        ? 'rgba(139, 92, 246, 0.1)'
                                        : 'rgba(16, 185, 129, 0.1)',
                                      borderColor: c.isOutsideParty
                                        ? 'rgba(139, 92, 246, 0.28)'
                                        : 'rgba(16, 185, 129, 0.28)',
                                      color: 'var(--text-primary)',
                                    }}
                                  >
                                    <span
                                      className="font-bold"
                                      style={{ color: c.isOutsideParty ? '#a78bfa' : '#10b981' }}
                                    >
                                      {c.code}
                                    </span>
                                    <span>{c.percent}%</span>
                                    <span className="tabular-nums">
                                      ₹{formatIndianCommas(c.collected > 0 ? c.collected : c.due)}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            </td>
                            <td className="text-center whitespace-nowrap">
                              <span
                                className="inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold"
                                style={{
                                  background: 'var(--surface-subtle)',
                                  borderColor: 'var(--border)',
                                  color: 'var(--text-primary)',
                                }}
                              >
                                {row.paymentMode || '—'}
                              </span>
                            </td>
                            <td className="text-center whitespace-nowrap">
                              <StatusPill status={displayStatus} size="xs" />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Collection Cards */}
                <div className="grid grid-cols-1 gap-2.5 p-3 lg:hidden">
                  {visibleRows.map((row) => {
                    const effCollected =
                      dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
                        ? row.scopedCollectedInRange
                        : row.scopedCollected;
                    const displayStatus = row.isBounce
                      ? 'RET'
                      : row.isPaid
                        ? row.installment.status || 'Cleared'
                        : row.isPartial
                          ? 'Partial'
                          : row.isOverdue
                            ? 'Overdue'
                            : 'Pending';

                    return (
                      <div
                        key={row.installmentId}
                        className="rounded-xl border p-3"
                        style={{
                          background: 'var(--surface-subtle)',
                          borderColor: 'var(--border)',
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
                              {row.customerName}
                            </div>
                            <div className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                              {row.loanCodeNo} · {row.rowType === 'PENALTY' ? 'PENALTY' : `EMI #${row.seqNo}`} ·{' '}
                              {row.place}
                            </div>
                          </div>
                          <StatusPill status={displayStatus} size="xs" />
                        </div>

                        <div
                          className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-1.5 rounded-lg border p-2.5 text-xs"
                          style={{ background: 'var(--surface)', borderColor: 'var(--border)' }}
                        >
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>EMI Due: </span>
                            <strong style={{ color: 'var(--text-primary)' }}>
                              ₹{formatIndianCommas(row.scopedDue)}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>Collected: </span>
                            <strong className="text-emerald-500">
                              ₹{formatIndianCommas(effCollected)}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>Principal: </span>
                            <span style={{ color: 'var(--text-secondary)' }}>
                              ₹{formatIndianCommas(row.scopedPrincipalDue)}
                            </span>
                          </div>
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>Interest: </span>
                            <strong className="text-amber-400">
                              ₹{formatIndianCommas(row.scopedInterestDue)}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>Balance: </span>
                            <strong className="text-rose-500">
                              ₹{formatIndianCommas(row.scopedBalance)}
                            </strong>
                          </div>
                          <div>
                            <span style={{ color: 'var(--text-muted)' }}>Due: </span>
                            <span style={{ color: 'var(--text-primary)' }}>
                              {formatShortDate(row.dueDate)}
                            </span>
                          </div>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {row.companies.map((c) => (
                            <span
                              key={c.code}
                              className="rounded border px-2 py-0.5 text-[11px] font-semibold"
                              style={{
                                borderColor: c.isOutsideParty
                                  ? 'rgba(139, 92, 246, 0.3)'
                                  : 'rgba(16, 185, 129, 0.3)',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {c.code} ({c.percent}%): ₹
                              {formatIndianCommas(c.collected > 0 ? c.collected : c.due)}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
