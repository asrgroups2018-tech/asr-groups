import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getTodayIsoDate } from '@/components/ui/DatePicker';
import { Company, Installment, Loan } from '@/lib/types';
import {
  getInstallmentCompanyShare,
  normalizeExportCompanyCode,
} from '@/lib/utils/exportScheduleReport';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
import {
  getCompanyShareForPaidAmount,
  getInstallmentPaidAmount,
  isBounceStatus,
  isPaidStatus,
} from '@/lib/utils/statusMapping';

export type PeriodMode = 'monthly' | 'daily' | 'weekly' | 'all' | 'custom';
export type DateBasis = 'dueDate' | 'recdDate';
export type CollectionFilterStatus = 'ALL' | 'PAID' | 'PARTIAL' | 'PENDING' | 'OVERDUE' | 'BOUNCE';
export type OwnershipFilter = 'ALL' | 'ASR' | 'OUTSIDE';
export type CollectionViewTab = 'company' | 'ledger';

export interface CollectionPeriodRange {
  start: string | null;
  end: string | null;
  label: string;
  shortSlug: string;
}

export interface CompanyBreakdownItem {
  code: string;
  name: string;
  isOutsideParty: boolean;
  percent: number;
  due: number;
  principalDue: number;
  interestDue: number;
  collected: number;
  principalCollected: number;
  interestCollected: number;
  balance: number;
}

export interface CollectionRow {
  installment: Installment;
  loan: Loan;
  installmentId: string;
  loanId: string;
  customerId: string;
  customerName: string;
  loanCodeNo: string;
  place: string;
  seqNo: number;
  rowType: 'EMI' | 'PENALTY';
  dueDate: string;
  recdDate: string;
  followUpDate: string;
  paymentMode: string;
  chqNo: string;
  remarks: string;
  totalDue: number;
  totalCollected: number;
  totalBalance: number;
  /** Values scoped to the active company/ownership filter (or total if ALL). */
  scopedDue: number;
  scopedPrincipalDue: number;
  scopedInterestDue: number;
  scopedCollected: number;
  scopedPrincipalCollected: number;
  scopedInterestCollected: number;
  scopedBalance: number;
  scopedPercent: number;
  isPaid: boolean;
  isPartial: boolean;
  isOverdue: boolean;
  isBounce: boolean;
  isDueToday: boolean;
  collectedToday: number;
  scopedCollectedToday: number;
  collectedInRange: number;
  scopedCollectedInRange: number;
  receiptCount: number;
  companies: CompanyBreakdownItem[];
}

export interface CompanyCollectionSummary {
  code: string;
  name: string;
  companyId: string;
  isOutsideParty: boolean;
  loanCount: number;
  installmentCount: number;
  todayDue: number;
  todayCollected: number;
  todayPending: number;
  periodDue: number;
  periodPrincipalDue: number;
  periodInterestDue: number;
  periodCollected: number;
  periodPrincipalCollected: number;
  periodInterestCollected: number;
  periodPending: number;
  overdueAmount: number;
  recoveryPercent: number;
}

export interface CollectionsSummaryTotals {
  todayDate: string;
  todayDue: number;
  todayCollected: number;
  todayPending: number;
  todayCollectionCount: number;
  periodDue: number;
  periodPrincipalDue: number;
  periodInterestDue: number;
  periodCollected: number;
  periodPrincipalCollected: number;
  periodInterestCollected: number;
  periodPending: number;
  periodRecoveryPct: number;
  fullPaidCount: number;
  partialCount: number;
  pendingCount: number;
  overdueCount: number;
  overdueAmount: number;
  bounceCount: number;
  bounceAmount: number;
  asrDue: number;
  outsideDue: number;
  asrCollected: number;
  outsideCollected: number;
  asrPending: number;
  outsidePending: number;
  asrInterestDue: number;
  outsideInterestDue: number;
  asrInterestCollected: number;
  outsideInterestCollected: number;
  rowCount: number;
}

export interface MonthOption {
  value: string; // YYYY-MM
  label: string;
  dueTotal: number;
  collectedTotal: number;
}

export function dateKey(raw?: string | null): string {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

export function formatShortDate(raw?: string | null): string {
  const key = dateKey(raw);
  if (!key) return '—';
  const [y, m, d] = key.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function getMonthKey(raw?: string | null): string {
  const k = dateKey(raw);
  return k ? k.slice(0, 7) : '';
}

export function formatMonthLabel(monthKey: string): string {
  if (!/^\d{4}-\d{2}$/.test(monthKey)) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, 1);
  return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function shiftMonthKey(monthKey: string, delta: number): string {
  const [y, m] = monthKey.split('-').map(Number);
  const dt = new Date(y || new Date().getFullYear(), (m || 1) - 1 + delta, 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}`;
}

export function buildMonthPeriodRange(monthKey: string): CollectionPeriodRange {
  const [y, m] = monthKey.split('-').map(Number);
  const startDt = new Date(y, (m || 1) - 1, 1);
  const endDt = new Date(y, m || 1, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  const start = `${startDt.getFullYear()}-${pad(startDt.getMonth() + 1)}-${pad(startDt.getDate())}`;
  const end = `${endDt.getFullYear()}-${pad(endDt.getMonth() + 1)}-${pad(endDt.getDate())}`;
  const label = formatMonthLabel(monthKey);
  return { start, end, label, shortSlug: monthKey };
}

export function buildPeriodRange(
  mode: PeriodMode,
  selectedMonth: string,
  anchorDate: string,
  customStart: string | null,
  customEnd: string | null
): CollectionPeriodRange {
  if (mode === 'all') {
    return { start: null, end: null, label: 'All Time', shortSlug: 'All-Time' };
  }
  if (mode === 'monthly') {
    return buildMonthPeriodRange(selectedMonth || getMonthKey(getTodayIsoDate()));
  }
  if (mode === 'daily') {
    const day = dateKey(anchorDate) || getTodayIsoDate();
    return {
      start: day,
      end: day,
      label: day === getTodayIsoDate() ? `Today (${formatShortDate(day)})` : formatShortDate(day),
      shortSlug: day,
    };
  }
  if (mode === 'weekly') {
    const baseKey = dateKey(anchorDate) || getTodayIsoDate();
    const [y, m, d] = baseKey.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    const dayOfWeek = dt.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const mon = new Date(dt);
    mon.setDate(dt.getDate() + diffToMon);
    const sun = new Date(mon);
    sun.setDate(mon.getDate() + 6);
    const pad = (n: number) => String(n).padStart(2, '0');
    const start = `${mon.getFullYear()}-${pad(mon.getMonth() + 1)}-${pad(mon.getDate())}`;
    const end = `${sun.getFullYear()}-${pad(sun.getMonth() + 1)}-${pad(sun.getDate())}`;
    return {
      start,
      end,
      label: `${formatShortDate(start)} - ${formatShortDate(end)}`,
      shortSlug: `Week-${start}`,
    };
  }
  const s = dateKey(customStart);
  const e = dateKey(customEnd);
  if (s && e) {
    const [start, end] = s <= e ? [s, e] : [e, s];
    return {
      start,
      end,
      label: `${formatShortDate(start)} - ${formatShortDate(end)}`,
      shortSlug: `${start}-to-${end}`,
    };
  }
  if (s) return { start: s, end: s, label: formatShortDate(s), shortSlug: s };
  if (e) return { start: e, end: e, label: formatShortDate(e), shortSlug: e };
  return { start: null, end: null, label: 'Custom Range', shortSlug: 'Custom' };
}

function inDateRange(d: string, start: string | null, end: string | null): boolean {
  if (!start && !end) return true;
  if (!d) return false;
  if (start && d < start) return false;
  if (end && d > end) return false;
  return true;
}

export function getInstallmentCollectedInRange(
  inst: Installment,
  start: string | null,
  end: string | null
): number {
  const totalPaid = getInstallmentPaidAmount(inst);
  if (totalPaid <= 0) return 0;
  if (!start && !end) return totalPaid;

  const payments = Array.isArray(inst.payments) ? inst.payments : [];
  if (payments.length > 0) {
    let matched = 0;
    let trancheSum = 0;
    for (const p of payments) {
      const amt = Math.max(0, Number(p.amount) || 0);
      trancheSum += amt;
      const pKey = dateKey(p.recdDate) || dateKey(inst.recdDate) || dateKey(inst.dueDate);
      if (inDateRange(pKey, start, end)) {
        matched += amt;
      }
    }
    const unallocated = Math.max(0, totalPaid - trancheSum);
    if (unallocated > 0) {
      const fallbackKey = dateKey(inst.recdDate) || dateKey(inst.dueDate);
      if (inDateRange(fallbackKey, start, end)) {
        matched += unallocated;
      }
    }
    return Math.min(totalPaid, matched);
  }

  const rKey = dateKey(inst.recdDate) || (isPaidStatus(inst.status) ? dateKey(inst.dueDate) : '');
  return inDateRange(rKey, start, end) ? totalPaid : 0;
}

function buildCompanyMetaLookup(companies: Company[]): Map<string, Company> {
  const map = new Map<string, Company>();
  companies.forEach((c) => {
    const code = normalizeExportCompanyCode(c.shortCode || c.name);
    if (code) map.set(code, c);
  });
  return map;
}

function extractInstallmentBreakdown(
  loan: Loan,
  inst: Installment,
  totalDue: number,
  totalCollected: number,
  companyMap: Map<string, Company>,
  allCompanies: Company[]
): CompanyBreakdownItem[] {
  const loanSplitSummary = computeLoanInterestSplit({
    totalAmount: loan.totalAmount,
    disbursedAmount: loan.disbursedAmount,
    interestAmount: loan.interestAmount,
    splits: loan.splits,
    companies: allCompanies,
  });

  const loanInterestRatio =
    loanSplitSummary.totalFunded > 0
      ? Math.min(1, Math.max(0, loanSplitSummary.totalInterest / loanSplitSummary.totalFunded))
      : 0;

  const codeSet = new Set<string>();
  (loan.splits || []).forEach((s) => {
    const c = normalizeExportCompanyCode(s.companyCode || s.companyName);
    if (c && (Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)) {
      codeSet.add(c);
    }
  });
  Object.entries(inst.companySplits || {}).forEach(([k, v]) => {
    const c = normalizeExportCompanyCode(k);
    if (c && Number(v) > 0) codeSet.add(c);
  });

  const items: CompanyBreakdownItem[] = [];
  codeSet.forEach((code) => {
    const share = getInstallmentCompanyShare(loan, inst, code);
    if (share.amount <= 0) return;
    const paid = getCompanyShareForPaidAmount(share.amount, totalDue, totalCollected);
    const comp = companyMap.get(code);
    const splitMeta = (loan.splits || []).find(
      (s) => normalizeExportCompanyCode(s.companyCode || s.companyName) === code
    );
    const compInterestMeta = loanSplitSummary.companyBreakdown.find(
      (b) => normalizeExportCompanyCode(b.companyCode || b.companyName) === code
    );

    const compInterestRatio =
      compInterestMeta && compInterestMeta.fundedAmount > 0
        ? Math.min(1, Math.max(0, compInterestMeta.interestAmount / compInterestMeta.fundedAmount))
        : loanInterestRatio;

    const interestDue = Math.round(share.amount * compInterestRatio);
    const principalDue = Math.max(0, share.amount - interestDue);
    const interestCollected = getCompanyShareForPaidAmount(interestDue, share.amount, paid);
    const principalCollected = Math.max(0, paid - interestCollected);

    const isOutside =
      comp?.isOutsideParty ?? splitMeta?.isOutsideParty ?? false;

    items.push({
      code,
      name: comp?.name || splitMeta?.companyName || code,
      isOutsideParty: Boolean(isOutside),
      percent: share.percent,
      due: share.amount,
      principalDue,
      interestDue,
      collected: paid,
      principalCollected,
      interestCollected,
      balance: Math.max(0, share.amount - paid),
    });
  });

  if (items.length === 0 && totalDue > 0) {
    const defaultComp = companyMap.get('PASS') || Array.from(companyMap.values())[0];
    const code = defaultComp
      ? normalizeExportCompanyCode(defaultComp.shortCode)
      : 'ASR';
    const interestDue = Math.round(totalDue * loanInterestRatio);
    const principalDue = Math.max(0, totalDue - interestDue);
    const interestCollected = getCompanyShareForPaidAmount(interestDue, totalDue, totalCollected);
    const principalCollected = Math.max(0, totalCollected - interestCollected);

    items.push({
      code,
      name: defaultComp?.name || 'ASR Group',
      isOutsideParty: Boolean(defaultComp?.isOutsideParty ?? false),
      percent: 100,
      due: totalDue,
      principalDue,
      interestDue,
      collected: totalCollected,
      principalCollected,
      interestCollected,
      balance: Math.max(0, totalDue - totalCollected),
    });
  }

  return items;
}

export function buildAvailableMonthOptions(loans: Loan[], todayIso: string): MonthOption[] {
  const monthStats = new Map<string, { dueTotal: number; collectedTotal: number }>();
  const currentMonth = getMonthKey(todayIso);
  if (currentMonth) {
    monthStats.set(currentMonth, { dueTotal: 0, collectedTotal: 0 });
  }

  loans.forEach((loan) => {
    (loan.installments || []).forEach((inst) => {
      const mDue = getMonthKey(inst.dueDate);
      const due = Math.max(0, Number(inst.amountDue) || 0);
      const paid = getInstallmentPaidAmount(inst);
      if (mDue) {
        const entry = monthStats.get(mDue) || { dueTotal: 0, collectedTotal: 0 };
        entry.dueTotal += due;
        entry.collectedTotal += paid;
        monthStats.set(mDue, entry);
      }
      const payments = Array.isArray(inst.payments) ? inst.payments : [];
      if (payments.length > 0) {
        payments.forEach((p) => {
          const mPay = getMonthKey(p.recdDate);
          if (mPay && !monthStats.has(mPay)) {
            monthStats.set(mPay, { dueTotal: 0, collectedTotal: 0 });
          }
        });
      } else if (inst.recdDate) {
        const mRecd = getMonthKey(inst.recdDate);
        if (mRecd && !monthStats.has(mRecd)) {
          monthStats.set(mRecd, { dueTotal: 0, collectedTotal: 0 });
        }
      }
    });
  });

  return Array.from(monthStats.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([value, stats]) => ({
      value,
      label: formatMonthLabel(value),
      dueTotal: stats.dueTotal,
      collectedTotal: stats.collectedTotal,
    }));
}

export function computeCollectionsSnapshot(params: {
  loans: Loan[];
  companies: Company[];
  periodRange: CollectionPeriodRange;
  dateBasis: DateBasis;
  companyCodeFilter: string;
  ownershipFilter: OwnershipFilter;
  todayIso?: string;
}): {
  todaySummary: {
    todayDate: string;
    todayDue: number;
    todayCollected: number;
    todayPending: number;
    todayCollectionCount: number;
  };
  periodSummary: CollectionsSummaryTotals;
  companySummaries: CompanyCollectionSummary[];
  periodRows: CollectionRow[];
} {
  const {
    loans,
    companies,
    periodRange,
    dateBasis,
    companyCodeFilter,
    ownershipFilter,
    todayIso = getTodayIsoDate(),
  } = params;

  const normalizedFilterCode =
    companyCodeFilter && companyCodeFilter !== 'ALL'
      ? normalizeExportCompanyCode(companyCodeFilter)
      : 'ALL';
  const companyMap = buildCompanyMetaLookup(companies);

  const companyAccMap = new Map<
    string,
    {
      code: string;
      name: string;
      companyId: string;
      isOutsideParty: boolean;
      loanIds: Set<string>;
      installmentCount: number;
      todayDue: number;
      todayCollected: number;
      todayPending: number;
      periodDue: number;
      periodPrincipalDue: number;
      periodInterestDue: number;
      periodCollected: number;
      periodPrincipalCollected: number;
      periodInterestCollected: number;
      periodPending: number;
      overdueAmount: number;
    }
  >();

  companies.forEach((c) => {
    const code = normalizeExportCompanyCode(c.shortCode || c.name);
    if (!code) return;
    companyAccMap.set(code, {
      code,
      name: c.name,
      companyId: c.id,
      isOutsideParty: Boolean(c.isOutsideParty),
      loanIds: new Set<string>(),
      installmentCount: 0,
      todayDue: 0,
      todayCollected: 0,
      todayPending: 0,
      periodDue: 0,
      periodPrincipalDue: 0,
      periodInterestDue: 0,
      periodCollected: 0,
      periodPrincipalCollected: 0,
      periodInterestCollected: 0,
      periodPending: 0,
      overdueAmount: 0,
    });
  });

  const getOrCreateCompanyAcc = (item: CompanyBreakdownItem) => {
    const existing = companyAccMap.get(item.code);
    if (existing) return existing;
    const created = {
      code: item.code,
      name: item.name,
      companyId: `comp-${item.code.toLowerCase()}`,
      isOutsideParty: item.isOutsideParty,
      loanIds: new Set<string>(),
      installmentCount: 0,
      todayDue: 0,
      todayCollected: 0,
      todayPending: 0,
      periodDue: 0,
      periodPrincipalDue: 0,
      periodInterestDue: 0,
      periodCollected: 0,
      periodPrincipalCollected: 0,
      periodInterestCollected: 0,
      periodPending: 0,
      overdueAmount: 0,
    };
    companyAccMap.set(item.code, created);
    return created;
  };

  let globalTodayDue = 0;
  let globalTodayCollected = 0;
  let globalTodayPending = 0;
  let globalTodayCollectionCount = 0;

  const periodRows: CollectionRow[] = [];

  loans.forEach((loan) => {
    (loan.installments || []).forEach((inst) => {
      const totalDue = Math.max(0, Number(inst.amountDue) || 0);
      const totalCollected = getInstallmentPaidAmount(inst);
      const totalBalance = Math.max(0, totalDue - totalCollected);
      const dKey = dateKey(inst.dueDate);
      const payments = Array.isArray(inst.payments) ? inst.payments : [];
      const latestRecdKey =
        dateKey(inst.recdDate) ||
        (payments.length > 0 ? dateKey(payments[payments.length - 1]?.recdDate) : '');

      const bounce = isBounceStatus(inst.status);
      const fullPaid = isPaidStatus(inst.status) || (totalDue > 0 && totalCollected >= totalDue);
      const partial = !fullPaid && totalCollected > 0;
      const overdue = totalBalance > 0 && !bounce && Boolean(dKey) && dKey < todayIso;
      const isDueToday = dKey === todayIso;

      const collectedToday = getInstallmentCollectedInRange(inst, todayIso, todayIso);
      const collectedInRange = getInstallmentCollectedInRange(
        inst,
        periodRange.start,
        periodRange.end
      );

      const companiesList = extractInstallmentBreakdown(
        loan,
        inst,
        totalDue,
        totalCollected,
        companyMap,
        companies
      );

      // Live Today metrics
      if (normalizedFilterCode === 'ALL' && ownershipFilter === 'ALL') {
        if (isDueToday) {
          globalTodayDue += totalDue;
          globalTodayPending += totalBalance;
        }
        if (collectedToday > 0) {
          globalTodayCollected += collectedToday;
          globalTodayCollectionCount += 1;
        }
      } else {
        const scopedTodayItems = companiesList.filter((c) => {
          if (normalizedFilterCode !== 'ALL') return c.code === normalizedFilterCode;
          return ownershipFilter === 'ASR' ? !c.isOutsideParty : c.isOutsideParty;
        });
        if (scopedTodayItems.length > 0) {
          const todayDueSum = scopedTodayItems.reduce((s, c) => s + c.due, 0);
          const todayBalSum = scopedTodayItems.reduce((s, c) => s + c.balance, 0);
          const todayCollSum = scopedTodayItems.reduce(
            (s, c) => s + getCompanyShareForPaidAmount(c.due, totalDue, collectedToday),
            0
          );
          if (isDueToday) {
            globalTodayDue += todayDueSum;
            globalTodayPending += todayBalSum;
          }
          if (todayCollSum > 0) {
            globalTodayCollected += todayCollSum;
            globalTodayCollectionCount += 1;
          }
        }
      }

      // Accumulate live Today metrics per company
      companiesList.forEach((item) => {
        const acc = getOrCreateCompanyAcc(item);
        const itemTodayColl = getCompanyShareForPaidAmount(item.due, totalDue, collectedToday);
        if (isDueToday) {
          acc.todayDue += item.due;
          acc.todayPending += item.balance;
        }
        if (itemTodayColl > 0) {
          acc.todayCollected += itemTodayColl;
        }
      });

      const inSelectedPeriod =
        periodRange.start === null && periodRange.end === null
          ? true
          : dateBasis === 'dueDate'
            ? inDateRange(dKey, periodRange.start, periodRange.end)
            : collectedInRange > 0 ||
              (totalCollected > 0 &&
                inDateRange(latestRecdKey || dKey, periodRange.start, periodRange.end));

      if (!inSelectedPeriod) return;

      // Accumulate per-company period totals
      companiesList.forEach((item) => {
        const acc = getOrCreateCompanyAcc(item);
        acc.loanIds.add(loan.id);
        acc.installmentCount += 1;
        const periodCollForItem =
          dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
            ? getCompanyShareForPaidAmount(item.due, totalDue, collectedInRange)
            : item.collected;
        const periodIntCollForItem = getCompanyShareForPaidAmount(
          item.interestDue,
          item.due,
          periodCollForItem
        );
        const periodPrinCollForItem = Math.max(0, periodCollForItem - periodIntCollForItem);

        acc.periodDue += item.due;
        acc.periodPrincipalDue += item.principalDue;
        acc.periodInterestDue += item.interestDue;
        acc.periodCollected += periodCollForItem;
        acc.periodPrincipalCollected += periodPrinCollForItem;
        acc.periodInterestCollected += periodIntCollForItem;
        acc.periodPending += Math.max(0, item.due - item.collected);
        if (overdue) {
          acc.overdueAmount += item.balance;
        }
      });

      let matchingItems = companiesList;
      if (normalizedFilterCode !== 'ALL') {
        matchingItems = matchingItems.filter((c) => c.code === normalizedFilterCode);
      } else if (ownershipFilter !== 'ALL') {
        matchingItems = matchingItems.filter((c) =>
          ownershipFilter === 'ASR' ? !c.isOutsideParty : c.isOutsideParty
        );
      }

      if (matchingItems.length === 0) return;

      const isUnfiltered = normalizedFilterCode === 'ALL' && ownershipFilter === 'ALL';
      const scopedDue = isUnfiltered
        ? totalDue
        : matchingItems.reduce((sum, m) => sum + m.due, 0);
      const scopedPrincipalDue = matchingItems.reduce((sum, m) => sum + m.principalDue, 0);
      const scopedInterestDue = matchingItems.reduce((sum, m) => sum + m.interestDue, 0);
      const scopedCollected = isUnfiltered
        ? totalCollected
        : matchingItems.reduce((sum, m) => sum + m.collected, 0);
      const scopedInterestCollected = matchingItems.reduce(
        (sum, m) => sum + m.interestCollected,
        0
      );
      const scopedPrincipalCollected = Math.max(0, scopedCollected - scopedInterestCollected);
      const scopedBalance = Math.max(0, scopedDue - scopedCollected);

      const scopedCollectedToday = isUnfiltered
        ? collectedToday
        : matchingItems.reduce(
            (sum, m) => sum + getCompanyShareForPaidAmount(m.due, totalDue, collectedToday),
            0
          );
      const scopedCollectedInRange = isUnfiltered
        ? collectedInRange
        : matchingItems.reduce(
            (sum, m) => sum + getCompanyShareForPaidAmount(m.due, totalDue, collectedInRange),
            0
          );
      const scopedPercent =
        totalDue > 0 ? Math.round((scopedDue / totalDue) * 1000) / 10 : 100;

      periodRows.push({
        installment: inst,
        loan,
        installmentId: inst.id,
        loanId: loan.id,
        customerId: loan.customerId,
        customerName: loan.customerName || 'Unknown',
        loanCodeNo: loan.codeNo || loan.id,
        place: inst.place || loan.place || '—',
        seqNo: Number(inst.seqNo) || 0,
        rowType: inst.rowType === 'PENALTY' ? 'PENALTY' : 'EMI',
        dueDate: dKey,
        recdDate: latestRecdKey,
        followUpDate: dateKey(inst.followUpDate),
        paymentMode:
          inst.paymentThrough || (payments[payments.length - 1]?.paymentThrough ?? '') || '',
        chqNo: inst.chqNo || (payments[payments.length - 1]?.chqNo ?? '') || '',
        remarks: inst.remarks || '',
        totalDue,
        totalCollected,
        totalBalance,
        scopedDue,
        scopedPrincipalDue,
        scopedInterestDue,
        scopedCollected,
        scopedPrincipalCollected,
        scopedInterestCollected,
        scopedBalance,
        scopedPercent,
        isPaid: fullPaid,
        isPartial: partial,
        isOverdue: overdue,
        isBounce: bounce,
        isDueToday,
        collectedToday,
        scopedCollectedToday,
        collectedInRange,
        scopedCollectedInRange,
        receiptCount: payments.length || (totalCollected > 0 ? 1 : 0),
        companies: companiesList,
      });
    });
  });

  periodRows.sort((a, b) => {
    const dCmp = (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99');
    if (dCmp !== 0) return dCmp;
    const nCmp = a.customerName.localeCompare(b.customerName);
    if (nCmp !== 0) return nCmp;
    return a.seqNo - b.seqNo;
  });

  let periodDue = 0;
  let periodPrincipalDue = 0;
  let periodInterestDue = 0;
  let periodCollected = 0;
  let periodPrincipalCollected = 0;
  let periodInterestCollected = 0;
  let periodPending = 0;
  let fullPaidCount = 0;
  let partialCount = 0;
  let pendingCount = 0;
  let overdueCount = 0;
  let overdueAmount = 0;
  let bounceCount = 0;
  let bounceAmount = 0;
  let asrDue = 0;
  let outsideDue = 0;
  let asrCollected = 0;
  let outsideCollected = 0;
  let asrPending = 0;
  let outsidePending = 0;
  let asrInterestDue = 0;
  let outsideInterestDue = 0;
  let asrInterestCollected = 0;
  let outsideInterestCollected = 0;

  periodRows.forEach((r) => {
    const effCollected =
      dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
        ? r.scopedCollectedInRange
        : r.scopedCollected;
    const effIntCollected = getCompanyShareForPaidAmount(
      r.scopedInterestDue,
      r.scopedDue,
      effCollected
    );
    const effPrinCollected = Math.max(0, effCollected - effIntCollected);

    periodDue += r.scopedDue;
    periodPrincipalDue += r.scopedPrincipalDue;
    periodInterestDue += r.scopedInterestDue;
    periodCollected += effCollected;
    periodPrincipalCollected += effPrinCollected;
    periodInterestCollected += effIntCollected;
    periodPending += r.scopedBalance;

    if (r.isBounce) {
      bounceCount += 1;
      bounceAmount += r.scopedBalance || r.scopedDue;
    } else if (r.isPaid) {
      fullPaidCount += 1;
    } else if (r.isPartial) {
      partialCount += 1;
    } else {
      pendingCount += 1;
    }
    if (r.isOverdue) {
      overdueCount += 1;
      overdueAmount += r.scopedBalance;
    }

    r.companies.forEach((c) => {
      if (normalizedFilterCode !== 'ALL' && c.code !== normalizedFilterCode) return;
      if (
        ownershipFilter !== 'ALL' &&
        (ownershipFilter === 'ASR' ? c.isOutsideParty : !c.isOutsideParty)
      ) {
        return;
      }
      const compCollected =
        dateBasis === 'recdDate' && (periodRange.start || periodRange.end)
          ? getCompanyShareForPaidAmount(c.due, r.totalDue, r.collectedInRange)
          : c.collected;
      const compIntCollected = getCompanyShareForPaidAmount(c.interestDue, c.due, compCollected);
      if (c.isOutsideParty) {
        outsideDue += c.due;
        outsideCollected += compCollected;
        outsidePending += c.balance;
        outsideInterestDue += c.interestDue;
        outsideInterestCollected += compIntCollected;
      } else {
        asrDue += c.due;
        asrCollected += compCollected;
        asrPending += c.balance;
        asrInterestDue += c.interestDue;
        asrInterestCollected += compIntCollected;
      }
    });
  });

  const companySummaries: CompanyCollectionSummary[] = Array.from(companyAccMap.values())
    .filter((acc) => {
      if (ownershipFilter === 'ASR' && acc.isOutsideParty) return false;
      if (ownershipFilter === 'OUTSIDE' && !acc.isOutsideParty) return false;
      if (normalizedFilterCode !== 'ALL' && acc.code !== normalizedFilterCode) return false;
      return (
        acc.periodDue > 0 ||
        acc.periodCollected > 0 ||
        acc.todayDue > 0 ||
        acc.todayCollected > 0
      );
    })
    .map((acc) => ({
      code: acc.code,
      name: acc.name,
      companyId: acc.companyId,
      isOutsideParty: acc.isOutsideParty,
      loanCount: acc.loanIds.size,
      installmentCount: acc.installmentCount,
      todayDue: acc.todayDue,
      todayCollected: acc.todayCollected,
      todayPending: acc.todayPending,
      periodDue: acc.periodDue,
      periodPrincipalDue: acc.periodPrincipalDue,
      periodInterestDue: acc.periodInterestDue,
      periodCollected: acc.periodCollected,
      periodPrincipalCollected: acc.periodPrincipalCollected,
      periodInterestCollected: acc.periodInterestCollected,
      periodPending: acc.periodPending,
      overdueAmount: acc.overdueAmount,
      recoveryPercent:
        acc.periodDue > 0 ? Math.round((acc.periodCollected / acc.periodDue) * 1000) / 10 : 0,
    }))
    .sort((a, b) => {
      if (b.periodCollected !== a.periodCollected) return b.periodCollected - a.periodCollected;
      if (b.periodDue !== a.periodDue) return b.periodDue - a.periodDue;
      return a.code.localeCompare(b.code);
    });

  const periodRecoveryPct =
    periodDue > 0 ? Math.round((periodCollected / periodDue) * 1000) / 10 : 0;

  return {
    todaySummary: {
      todayDate: todayIso,
      todayDue: globalTodayDue,
      todayCollected: globalTodayCollected,
      todayPending: globalTodayPending,
      todayCollectionCount: globalTodayCollectionCount,
    },
    periodSummary: {
      todayDate: todayIso,
      todayDue: globalTodayDue,
      todayCollected: globalTodayCollected,
      todayPending: globalTodayPending,
      todayCollectionCount: globalTodayCollectionCount,
      periodDue,
      periodPrincipalDue,
      periodInterestDue,
      periodCollected,
      periodPrincipalCollected,
      periodInterestCollected,
      periodPending,
      periodRecoveryPct,
      fullPaidCount,
      partialCount,
      pendingCount,
      overdueCount,
      overdueAmount,
      bounceCount,
      bounceAmount,
      asrDue,
      outsideDue,
      asrCollected,
      outsideCollected,
      asrPending,
      outsidePending,
      asrInterestDue,
      outsideInterestDue,
      asrInterestCollected,
      outsideInterestCollected,
      rowCount: periodRows.length,
    },
    companySummaries,
    periodRows,
  };
}

function fmtInr(n: number): string {
  return `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;
}

export async function exportCollectionsToExcel(params: {
  rows: CollectionRow[];
  companySummaries: CompanyCollectionSummary[];
  periodSummary: CollectionsSummaryTotals;
  periodLabel: string;
  companyLabel: string;
  shortSlug: string;
}): Promise<void> {
  const { rows, companySummaries, periodSummary, periodLabel, companyLabel, shortSlug } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'ASR GROUP ERP';
  wb.created = new Date();

  const sheet = wb.addWorksheet('Collections Report');
  sheet.views = [{ state: 'frozen', ySplit: 5 }];

  sheet.mergeCells('A1:L1');
  const titleCell = sheet.getCell('A1');
  titleCell.value = `ASR GROUP — COLLECTIONS REPORT (${periodLabel.toUpperCase()})`;
  titleCell.font = { bold: true, size: 13, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  sheet.getRow(1).height = 28;

  sheet.mergeCells('A2:L2');
  const metaCell = sheet.getCell('A2');
  metaCell.value = `Scope: ${companyLabel}  |  Today Coll: ${fmtInr(periodSummary.todayCollected)}  |  Period Due: ${fmtInr(periodSummary.periodDue)} (Prin: ${fmtInr(periodSummary.periodPrincipalDue)} | Int: ${fmtInr(periodSummary.periodInterestDue)})  |  Collected: ${fmtInr(periodSummary.periodCollected)} (${periodSummary.periodRecoveryPct.toFixed(1)}%)  |  Balance: ${fmtInr(periodSummary.periodPending)}`;
  metaCell.font = { size: 10, italic: true, color: { argb: 'FF475569' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
  sheet.getRow(2).height = 20;

  sheet.addRow([]);

  sheet.mergeCells('A4:J4');
  const compTitle = sheet.getCell('A4');
  compTitle.value = 'COMPANY-WISE COLLECTIONS & INTEREST BREAKDOWN';
  compTitle.font = { bold: true, size: 10, color: { argb: 'FF701A35' } };

  const compHeaderRow = sheet.addRow([
    'Code',
    'Company Name',
    'Ownership',
    'Today Coll. (₹)',
    'Period Due (₹)',
    'Principal (₹)',
    'Interest (₹)',
    'Collected (₹)',
    'Balance (₹)',
    'Recovery %',
  ]);
  compHeaderRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  companySummaries.forEach((c) => {
    const r = sheet.addRow([
      c.code,
      c.name,
      c.isOutsideParty ? 'Outside Party' : 'ASR Own',
      Math.round(c.todayCollected),
      Math.round(c.periodDue),
      Math.round(c.periodPrincipalDue),
      Math.round(c.periodInterestDue),
      Math.round(c.periodCollected),
      Math.round(c.periodPending),
      `${c.recoveryPercent.toFixed(1)}%`,
    ]);
    [4, 5, 6, 7, 8, 9].forEach((idx) => {
      r.getCell(idx).numFmt = '₹#,##,##0';
      r.getCell(idx).alignment = { horizontal: 'right' };
    });
    r.getCell(10).alignment = { horizontal: 'right' };
  });

  sheet.addRow([]);

  const ledgerHeaderRow = sheet.addRow([
    '#',
    'Customer',
    'Loan Code',
    'EMI',
    'Due Date',
    'Recd. Date',
    'Due (₹)',
    'Principal (₹)',
    'Interest (₹)',
    'Collected (₹)',
    'Balance (₹)',
    'Company Split & Status',
  ]);
  ledgerHeaderRow.eachCell((cell) => {
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  rows.forEach((r, idx) => {
    const splitStr = r.companies
      .map((c) => `${c.code} ${c.percent}% (${fmtInr(c.collected > 0 ? c.collected : c.due)})`)
      .join(' | ');
    const statusText = r.isBounce
      ? 'Bounce'
      : r.isPaid
        ? 'Paid'
        : r.isPartial
          ? 'Partial'
          : r.isOverdue
            ? 'Overdue'
            : 'Pending';
    const row = sheet.addRow([
      idx + 1,
      r.customerName,
      r.loanCodeNo,
      r.rowType === 'PENALTY' ? 'PEN' : `#${r.seqNo}`,
      r.dueDate ? formatShortDate(r.dueDate) : '—',
      r.recdDate ? formatShortDate(r.recdDate) : '—',
      Math.round(r.scopedDue),
      Math.round(r.scopedPrincipalDue),
      Math.round(r.scopedInterestDue),
      Math.round(r.scopedCollected),
      Math.round(r.scopedBalance),
      `${statusText} · ${r.paymentMode || '—'} · ${splitStr}`,
    ]);
    [7, 8, 9, 10, 11].forEach((colIdx) => {
      row.getCell(colIdx).numFmt = '₹#,##,##0';
      row.getCell(colIdx).alignment = { horizontal: 'right' };
    });
  });

  sheet.columns = [
    { width: 8 },
    { width: 24 },
    { width: 14 },
    { width: 10 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 14 },
    { width: 38 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `ASR-Collections-${shortSlug || 'Report'}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportCollectionsToPDF(params: {
  rows: CollectionRow[];
  companySummaries: CompanyCollectionSummary[];
  periodSummary: CollectionsSummaryTotals;
  periodLabel: string;
  companyLabel: string;
  shortSlug: string;
}): void {
  const { rows, companySummaries, periodSummary, periodLabel, companyLabel, shortSlug } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });

  doc.setFillColor(112, 26, 53);
  doc.rect(0, 0, doc.internal.pageSize.getWidth(), 56, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(`ASR GROUP — Collections & Interest Report (${periodLabel})`, 28, 25);
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text(
    `Scope: ${companyLabel}  |  Today Coll: ${fmtInr(periodSummary.todayCollected)}  |  Due: ${fmtInr(periodSummary.periodDue)} (Prin: ${fmtInr(periodSummary.periodPrincipalDue)}, Int: ${fmtInr(periodSummary.periodInterestDue)})  |  Collected: ${fmtInr(periodSummary.periodCollected)}  |  Balance: ${fmtInr(periodSummary.periodPending)}`,
    28,
    42
  );

  let nextY = 72;
  if (companySummaries.length > 0) {
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.text('Company-Wise Collection & Interest Breakdown', 28, nextY);

    autoTable(doc, {
      startY: nextY + 6,
      margin: { left: 28, right: 28 },
      theme: 'grid',
      headStyles: { fillColor: [30, 41, 59], fontSize: 8 },
      styles: { fontSize: 8, cellPadding: 4 },
      head: [[
        'Code',
        'Company',
        'Type',
        'Today Coll.',
        'Period Due',
        'Principal',
        'Interest',
        'Collected',
        'Balance',
        'Recovery %',
      ]],
      body: companySummaries.map((c) => [
        c.code,
        c.name,
        c.isOutsideParty ? 'Outside' : 'ASR Own',
        fmtInr(c.todayCollected),
        fmtInr(c.periodDue),
        fmtInr(c.periodPrincipalDue),
        fmtInr(c.periodInterestDue),
        fmtInr(c.periodCollected),
        fmtInr(c.periodPending),
        `${c.recoveryPercent.toFixed(1)}%`,
      ]),
    });
    nextY =
      ((doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || nextY) +
      18;
  }

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'bold');
  doc.text('Collections Detail', 28, nextY);

  autoTable(doc, {
    startY: nextY + 6,
    margin: { left: 28, right: 28 },
    theme: 'grid',
    headStyles: { fillColor: [112, 26, 53], fontSize: 7.5 },
    styles: { fontSize: 7.5, cellPadding: 3.5 },
    head: [[
      '#',
      'Customer',
      'Loan',
      'EMI',
      'Due Date',
      'Recd Date',
      'Due',
      'Prin / Int',
      'Collected',
      'Balance',
      'Status',
    ]],
    body: rows.map((r, i) => [
      String(i + 1),
      r.customerName,
      r.loanCodeNo,
      r.rowType === 'PENALTY' ? 'PEN' : `#${r.seqNo}`,
      r.dueDate ? formatShortDate(r.dueDate) : '-',
      r.recdDate ? formatShortDate(r.recdDate) : '-',
      fmtInr(r.scopedDue),
      `${fmtInr(r.scopedPrincipalDue)} / ${fmtInr(r.scopedInterestDue)}`,
      fmtInr(r.scopedCollected),
      fmtInr(r.scopedBalance),
      r.isBounce ? 'Bounce' : r.isPaid ? 'Paid' : r.isPartial ? 'Partial' : r.isOverdue ? 'Overdue' : 'Pending',
    ]),
  });

  doc.save(`ASR-Collections-${shortSlug || 'Report'}.pdf`);
}
