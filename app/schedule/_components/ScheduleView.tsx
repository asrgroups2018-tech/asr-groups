'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import {
  Building2,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  FileText,
  Filter,
  IndianRupee,
  Layers,
  Pencil,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '@/lib/store';
import { Installment, Loan } from '@/lib/types';
import { StatusPill } from '@/components/ui/StatusPill';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import {
  DateRangePicker,
  DateRangeValue,
  getCurrentMonthRange,
} from '@/components/ui/DateRangePicker';
import { getDerivedLoanStatus } from '@/app/loans/_components/LoansListView';
import {
  getAuthorizedLoansForExport,
  requestLoanExportAccess,
} from '@/lib/exportAuthorization';
import {
  getCompanyShareForPaidAmount,
  getInstallmentPaidAmount,
  isBounceStatus,
  isPaidStatus,
  isPartialStatus,
} from '@/lib/utils/statusMapping';
import {
  buildInstallmentCompanyBreakdown,
  exportScheduleToExcel,
  exportScheduleToPDF,
  getInstallmentCompanyShare,
  ScheduleExportRow,
} from '@/lib/utils/exportScheduleReport';
import styles from './ScheduleView.module.css';

const EditLoanExcelModal = dynamic(() =>
  import('@/app/loans/_components/EditLoanExcelModal').then(
    (module) => module.EditLoanExcelModal
  )
);

export type ScheduleFilterStatus =
  | 'ALL'
  | 'PENDING'
  | 'PARTIAL'
  | 'OVERDUE'
  | 'CLEARED'
  | 'CHEQUE'
  | 'NEFT'
  | 'RTGS'
  | 'CASH';

function parseToDate(str: string | null | undefined): Date | null {
  if (!str) return null;
  const trimmed = str.trim();
  if (!trimmed || trimmed === '?' || trimmed === '-' || trimmed === '—') {
    return null;
  }

  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const dt = new Date(Number(y), Number(m) - 1, Number(d));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})/.exec(trimmed);
  if (dmyMatch) {
    const [, dStr, mStr, yStr] = dmyMatch;
    let y = Number(yStr);
    if (y < 100) y += 2000;
    const dt = new Date(y, Number(mStr) - 1, Number(dStr));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeCompanyCode(code: string | null | undefined): string {
  return (code || '').trim().replace(/^ASR\s*-\s*/i, '').toUpperCase();
}

function isDateWithinRange(
  dt: Date | null,
  startDate: Date | null,
  endDate: Date | null
): boolean {
  if (!startDate && !endDate) return true;
  if (!dt) return false;
  if (startDate && dt < startDate) return false;
  if (endDate && dt > endDate) return false;
  return true;
}

function getInstallmentPaymentMode(inst: Installment): string {
  const parts = [inst.paymentThrough, inst.depName].filter(
    (v): v is string => Boolean(v && v.trim())
  );
  if (parts.length > 0) return parts.join(' · ');
  if (inst.chqNo && inst.chqNo.trim()) return 'CHEQUE';
  return '—';
}

function doesInstallmentMatchDateRange(
  inst: Installment,
  loan: Loan,
  startDate: Date | null,
  endDate: Date | null
): boolean {
  if (!startDate && !endDate) return true;
  const dueDt = parseToDate(inst.dueDate);
  const recdDt = parseToDate(inst.recdDate);
  const depDt = parseToDate(inst.depositDate);
  const followDt = !isPaidStatus(inst.status) ? parseToDate(inst.followUpDate) : null;
  const startDt = parseToDate(loan.startDate);
  return (
    isDateWithinRange(dueDt, startDate, endDate) ||
    isDateWithinRange(recdDt, startDate, endDate) ||
    isDateWithinRange(depDt, startDate, endDate) ||
    isDateWithinRange(followDt, startDate, endDate) ||
    (!dueDt && !recdDt && isDateWithinRange(startDt, startDate, endDate))
  );
}

function doesInstallmentMatchStatusFilter(
  inst: Installment,
  filterStatus: ScheduleFilterStatus,
  todayDate: Date
): boolean {
  if (filterStatus === 'ALL') return true;
  const paid = isPaidStatus(inst.status);
  const bounced = isBounceStatus(inst.status);
  const dueDt = parseToDate(inst.dueDate);
  const overdue =
    !paid &&
    (bounced ||
      Boolean(dueDt && dueDt < todayDate) ||
      (inst.status || '').toLowerCase().includes('overdue'));

  const searchableMode = [
    inst.status,
    inst.paymentThrough,
    inst.depName,
    inst.remarks,
    inst.bank,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  switch (filterStatus) {
    case 'PENDING':
      return !paid;
    case 'PARTIAL':
      return isPartialStatus(inst.status) || (!paid && getInstallmentPaidAmount(inst) > 0);
    case 'OVERDUE':
      return overdue;
    case 'CLEARED':
      return paid;
    case 'CHEQUE':
      return (
        searchableMode.includes('cheque') ||
        searchableMode.includes('chq') ||
        Boolean(inst.chqNo && inst.chqNo.trim().length > 0)
      );
    case 'NEFT':
      return searchableMode.includes('neft');
    case 'RTGS':
      return searchableMode.includes('rtgs');
    case 'CASH':
      return searchableMode.includes('cash');
    default:
      return true;
  }
}

function doesLoanIncludeCompany(loan: Loan, companyCodeFilter: string): boolean {
  if (companyCodeFilter === 'ALL') return true;
  const target = normalizeCompanyCode(companyCodeFilter);
  const inSplits = (loan.splits || []).some(
    (s) =>
      normalizeCompanyCode(s.companyCode) === target &&
      (Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
  );
  if (inSplits) return true;
  return (loan.installments || []).some((inst) =>
    Object.entries(inst.companySplits || {}).some(
      ([k, val]) => normalizeCompanyCode(k) === target && Number(val) > 0
    )
  );
}

function getLoanCompanySharePct(loan: Loan, companyCodeFilter: string): number {
  if (companyCodeFilter === 'ALL') return 100;
  const target = normalizeCompanyCode(companyCodeFilter);
  const split = (loan.splits || []).find(
    (s) => normalizeCompanyCode(s.companyCode) === target
  );
  if (split && split.splitPercent > 0) {
    return Number(split.splitPercent.toFixed(1));
  }
  const totalAmount = Number(loan.totalAmount || 0);
  if (split && split.splitAmount > 0 && totalAmount > 0) {
    return Number(((split.splitAmount / totalAmount) * 100).toFixed(1));
  }
  return 0;
}

function formatDueDateDisplay(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed === '?') return '—';
  const dt = parseToDate(trimmed);
  if (!dt) return trimmed;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface ScheduleCompanySplitShare {
  code: string;
  percent: number;
  amount: number;
}

interface ScopedLoanRow {
  loan: Loan;
  derivedStatus: string;
  scopedInstallments: Installment[];
  paidCount: number;
  overdueCount: number;
  bounceCount: number;
  scheduledAmount: number;
  settledAmount: number;
  pendingAmount: number;
  companySharePct: number;
  nextDueDate: string;
  isNextDueOverdue: boolean;
  companiesLabel: string;
  companySplitsSummary: ScheduleCompanySplitShare[];
}

export function ScheduleView() {
  const {
    loans,
    companies,
    showToast,
    isLoading,
    hasModulePermission,
  } = useApp();

  const todayIso = useMemo(() => getTodayIso(), []);
  const todayDate = useMemo(() => parseToDate(todayIso) || new Date(), [todayIso]);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState<ScheduleFilterStatus>('ALL');
  const [companyCodeFilter, setCompanyCodeFilter] = useState<string>('ALL');

  const [isCompanyDropdownOpen, setIsCompanyDropdownOpen] = useState(false);
  const [companySearchText, setCompanySearchText] = useState('');
  const companyDropdownRef = useRef<HTMLDivElement>(null);

  const [isStatusDropdownOpen, setIsStatusDropdownOpen] = useState(false);
  const statusDropdownRef = useRef<HTMLDivElement>(null);

  const [dateRange, setDateRange] = useState<DateRangeValue>(() => ({
    startDate: getTodayIso(),
    endDate: getTodayIso(),
    presetLabel: 'Today',
  }));

  const [expandedLoanIds, setExpandedLoanIds] = useState<Set<string>>(new Set());
  const [selectedLoanIds, setSelectedLoanIds] = useState<Set<string>>(new Set());
  const [exportingType, setExportingType] = useState<'excel' | 'pdf' | null>(null);
  const [editingLoanId, setEditingLoanId] = useState<string | null>(null);

  const selectedEditLoan = useMemo(
    () => (editingLoanId ? loans.find((l) => l.id === editingLoanId) || null : null),
    [loans, editingLoanId]
  );

  useEffect(() => {
    if (!isCompanyDropdownOpen && !isStatusDropdownOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        isCompanyDropdownOpen &&
        companyDropdownRef.current &&
        !companyDropdownRef.current.contains(target)
      ) {
        setIsCompanyDropdownOpen(false);
      }
      if (
        isStatusDropdownOpen &&
        statusDropdownRef.current &&
        !statusDropdownRef.current.contains(target)
      ) {
        setIsStatusDropdownOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCompanyDropdownOpen(false);
        setIsStatusDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isCompanyDropdownOpen, isStatusDropdownOpen]);

  const canExport = hasModulePermission('loans', 'export');

  const parsedRange = useMemo(
    () => ({
      start: parseToDate(dateRange.startDate),
      end: parseToDate(dateRange.endDate),
    }),
    [dateRange.startDate, dateRange.endDate]
  );

  const monthRange = useMemo<DateRangeValue>(() => {
    const mr = getCurrentMonthRange();
    return {
      startDate: mr.startIso,
      endDate: mr.endIso,
      presetLabel: 'This Month',
    };
  }, []);

  const monthParsed = useMemo(
    () => ({
      start: parseToDate(monthRange.startDate),
      end: parseToDate(monthRange.endDate),
    }),
    [monthRange.startDate, monthRange.endDate]
  );

  const activeDateScopeKind = useMemo<'today' | 'month' | 'all' | 'custom'>(() => {
    if (!dateRange.startDate && !dateRange.endDate) return 'all';
    if (dateRange.startDate === todayIso && dateRange.endDate === todayIso) {
      return 'today';
    }
    if (
      dateRange.startDate === monthRange.startDate &&
      dateRange.endDate === monthRange.endDate
    ) {
      return 'month';
    }
    return 'custom';
  }, [dateRange.startDate, dateRange.endDate, todayIso, monthRange]);

  const dateScopeLabel = useMemo(() => {
    if (dateRange.presetLabel && activeDateScopeKind !== 'custom') {
      return dateRange.presetLabel;
    }
    if (dateRange.startDate && dateRange.endDate) {
      if (dateRange.startDate === dateRange.endDate) return dateRange.startDate;
      return `${dateRange.startDate} to ${dateRange.endDate}`;
    }
    if (dateRange.startDate) return `From ${dateRange.startDate}`;
    if (dateRange.endDate) return `Until ${dateRange.endDate}`;
    return 'All Dates';
  }, [dateRange, activeDateScopeKind]);

  const searchMatchedLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return loans;
    return loans.filter(
      (l) =>
        l.customerName.toLowerCase().includes(q) ||
        (l.codeNo || '').toLowerCase().includes(q) ||
        (l.place || '').toLowerCase().includes(q) ||
        (l.splits || []).some((s) => s.companyCode.toLowerCase().includes(q)) ||
        (l.installments || []).some(
          (i) =>
            (i.chqNo || '').toLowerCase().includes(q) ||
            (i.remarks || '').toLowerCase().includes(q) ||
            (i.paymentThrough || '').toLowerCase().includes(q) ||
            (i.depName || '').toLowerCase().includes(q)
        )
    );
  }, [loans, searchQuery]);

  const dateScopeCounts = useMemo(() => {
    const companyScoped = searchMatchedLoans.filter((l) =>
      doesLoanIncludeCompany(l, companyCodeFilter)
    );

    const countMatchingForBounds = (start: Date | null, end: Date | null) => {
      let emiCount = 0;
      let facilityCount = 0;
      companyScoped.forEach((loan) => {
        const insts = loan.installments || [];
        if (insts.length === 0) {
          if (isDateWithinRange(parseToDate(loan.startDate), start, end)) {
            facilityCount += 1;
          }
          return;
        }
        const matched = insts.filter((inst) =>
          doesInstallmentMatchDateRange(inst, loan, start, end)
        );
        if (matched.length > 0) {
          facilityCount += 1;
          emiCount += matched.length;
        }
      });
      return { emiCount, facilityCount };
    };

    return {
      today: countMatchingForBounds(todayDate, todayDate),
      month: countMatchingForBounds(monthParsed.start, monthParsed.end),
      all: countMatchingForBounds(null, null),
    };
  }, [searchMatchedLoans, companyCodeFilter, todayDate, monthParsed]);

  const companyFilterOptions = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; facilityCount: number; scheduledAmount: number }
    >();

    companies.forEach((comp) => {
      const norm = normalizeCompanyCode(comp.shortCode);
      if (!norm) return;
      map.set(norm, {
        code: norm,
        name: comp.name || norm,
        facilityCount: 0,
        scheduledAmount: 0,
      });
    });

    searchMatchedLoans.forEach((loan) => {
      const insts = loan.installments || [];
      const matchingInsts =
        insts.length === 0
          ? []
          : insts.filter((inst) =>
              doesInstallmentMatchDateRange(
                inst,
                loan,
                parsedRange.start,
                parsedRange.end
              )
            );
      const loanInDateScope =
        insts.length === 0
          ? isDateWithinRange(
              parseToDate(loan.startDate),
              parsedRange.start,
              parsedRange.end
            )
          : matchingInsts.length > 0;

      if (!loanInDateScope) return;

      const codesOnLoan = new Set<string>();
      (loan.splits || []).forEach((s) => {
        if (Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0) {
          const norm = normalizeCompanyCode(s.companyCode);
          if (norm) codesOnLoan.add(norm);
        }
      });
      matchingInsts.forEach((inst) => {
        Object.entries(inst.companySplits || {}).forEach(([k, val]) => {
          if (Number(val) > 0) {
            const norm = normalizeCompanyCode(k);
            if (norm) codesOnLoan.add(norm);
          }
        });
      });

      codesOnLoan.forEach((code) => {
        const existing = map.get(code) || {
          code,
          name: code,
          facilityCount: 0,
          scheduledAmount: 0,
        };
        existing.facilityCount += 1;
        if (matchingInsts.length > 0) {
          matchingInsts.forEach((inst) => {
            existing.scheduledAmount += getInstallmentCompanyShare(
              loan,
              inst,
              code
            ).amount;
          });
        } else {
          const pct = getLoanCompanySharePct(loan, code);
          existing.scheduledAmount += (Number(loan.totalAmount || 0) * pct) / 100;
        }
        map.set(code, existing);
      });
    });

    return Array.from(map.values()).sort((a, b) => {
      if (b.facilityCount !== a.facilityCount) return b.facilityCount - a.facilityCount;
      return a.code.localeCompare(b.code);
    });
  }, [companies, searchMatchedLoans, parsedRange]);

  const filteredCompanyDropdownOptions = useMemo(() => {
    const q = companySearchText.trim().toLowerCase();
    if (!q) return companyFilterOptions;
    return companyFilterOptions.filter(
      (c) =>
        c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q)
    );
  }, [companyFilterOptions, companySearchText]);

  const allCompaniesFacilityCount = useMemo(
    () =>
      searchMatchedLoans.filter((l) =>
        (l.installments || []).length === 0
          ? isDateWithinRange(
              parseToDate(l.startDate),
              parsedRange.start,
              parsedRange.end
            )
          : (l.installments || []).some((inst) =>
              doesInstallmentMatchDateRange(
                inst,
                l,
                parsedRange.start,
                parsedRange.end
              )
            )
      ).length,
    [searchMatchedLoans, parsedRange]
  );

  const activeCompanyObj = useMemo(() => {
    if (companyCodeFilter === 'ALL') return null;
    const target = normalizeCompanyCode(companyCodeFilter);
    return (
      companyFilterOptions.find((c) => c.code === target) || {
        code: target,
        name: target,
        facilityCount: 0,
        scheduledAmount: 0,
      }
    );
  }, [companyCodeFilter, companyFilterOptions]);

  const scopedRows = useMemo<ScopedLoanRow[]>(() => {
    const result: ScopedLoanRow[] = [];

    searchMatchedLoans.forEach((loan) => {
      if (!doesLoanIncludeCompany(loan, companyCodeFilter)) return;

      const allInsts = [...(loan.installments || [])].sort(
        (a, b) => (a.seqNo || 0) - (b.seqNo || 0)
      );

      if (allInsts.length === 0) {
        if (
          !isDateWithinRange(
            parseToDate(loan.startDate),
            parsedRange.start,
            parsedRange.end
          )
        ) {
          return;
        }
        if (filterStatus !== 'ALL' && filterStatus !== 'PENDING') {
          return;
        }
        const pct = getLoanCompanySharePct(loan, companyCodeFilter);
        const totalAmt =
          companyCodeFilter === 'ALL'
            ? Number(loan.totalAmount || 0)
            : (Number(loan.totalAmount || 0) * pct) / 100;
        const collectedAmt =
          companyCodeFilter === 'ALL'
            ? Number(loan.totalCollected || 0)
            : (Number(loan.totalCollected || 0) * pct) / 100;
        const pendingAmt = Math.max(0, totalAmt - collectedAmt);
        const derivedStatus = getDerivedLoanStatus(loan);

        const companySplitsSummary: ScheduleCompanySplitShare[] = (loan.splits || [])
          .filter((s) => Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
          .filter((s) => companyCodeFilter === 'ALL' || normalizeCompanyCode(s.companyCode) === normalizeCompanyCode(companyCodeFilter))
          .map((s) => ({
            code: normalizeCompanyCode(s.companyCode),
            percent: Math.round((Number(s.splitPercent) || 0) * 100) / 100,
            amount: Math.round(Number(s.splitAmount) || (totalAmt * (Number(s.splitPercent) || 0)) / 100),
          }));

        result.push({
          loan,
          derivedStatus,
          scopedInstallments: [],
          paidCount: 0,
          overdueCount: 0,
          bounceCount: 0,
          scheduledAmount: totalAmt,
          settledAmount: collectedAmt,
          pendingAmount: pendingAmt,
          companySharePct: pct,
          nextDueDate: formatDueDateDisplay(loan.startDate),
          isNextDueOverdue: false,
          companiesLabel:
            (loan.splits || [])
              .filter((s) => Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
              .map((s) => normalizeCompanyCode(s.companyCode))
              .join(', ') || 'ASR',
          companySplitsSummary,
        });
        return;
      }

      const dateMatchedInsts = allInsts.filter((inst) =>
        doesInstallmentMatchDateRange(
          inst,
          loan,
          parsedRange.start,
          parsedRange.end
        )
      );
      if (dateMatchedInsts.length === 0) return;

      const statusMatchedInsts = dateMatchedInsts.filter((inst) =>
        doesInstallmentMatchStatusFilter(inst, filterStatus, todayDate)
      );
      if (statusMatchedInsts.length === 0) return;

      let paidCount = 0;
      let overdueCount = 0;
      let bounceCount = 0;
      let scheduledAmount = 0;
      let settledAmount = 0;
      let nextUnpaidDateStr = '';
      let isNextDueOverdue = false;

      statusMatchedInsts.forEach((inst) => {
        const share = getInstallmentCompanyShare(loan, inst, companyCodeFilter);
        scheduledAmount += share.amount;
        const paid = isPaidStatus(inst.status);
        const bounced = isBounceStatus(inst.status);
        const instPaidAmt = getInstallmentPaidAmount(inst);
        const sharePaidAmt = getCompanyShareForPaidAmount(
          share.amount,
          Number(inst.amountDue || 0),
          instPaidAmt
        );
        settledAmount += sharePaidAmt;
        if (bounced) bounceCount += 1;

        if (paid) {
          paidCount += 1;
        } else {
          const dueDt = parseToDate(inst.dueDate);
          const isOver = Boolean(
            (dueDt && dueDt < todayDate) ||
              bounced ||
              (inst.status || '').toLowerCase().includes('overdue')
          );
          if (isOver) overdueCount += 1;

          if (!nextUnpaidDateStr) {
            nextUnpaidDateStr = formatDueDateDisplay(inst.dueDate);
            isNextDueOverdue = isOver;
          }
        }
      });

      const fallbackDate =
        nextUnpaidDateStr ||
        formatDueDateDisplay(
          statusMatchedInsts[statusMatchedInsts.length - 1]?.dueDate || loan.startDate
        );

      const companiesLabel =
        (loan.splits || [])
          .filter((s) => Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
          .map((s) => normalizeCompanyCode(s.companyCode))
          .join(', ') || 'ASR';

      const pct = getLoanCompanySharePct(loan, companyCodeFilter);

      const activeCodes = Array.from(
        new Set([
          ...(loan.splits || [])
            .filter((s) => Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
            .map((s) => normalizeCompanyCode(s.companyCode)),
          ...statusMatchedInsts.flatMap((inst) =>
            Object.entries(inst.companySplits || {})
              .filter(([, v]) => Number(v) > 0)
              .map(([k]) => normalizeCompanyCode(k)),
          ),
        ]),
      ).filter((c) => companyCodeFilter === 'ALL' || c === normalizeCompanyCode(companyCodeFilter));

      const companySplitsSummary: ScheduleCompanySplitShare[] = activeCodes.map((code) => {
        const compAmt = statusMatchedInsts.reduce(
          (acc, inst) => acc + getInstallmentCompanyShare(loan, inst, code).amount,
          0,
        );
        const compPct = scheduledAmount > 0 && compAmt > 0
          ? Math.round((compAmt / scheduledAmount) * 10000) / 100
          : getLoanCompanySharePct(loan, code);
        return { code, percent: compPct, amount: Math.round(compAmt) };
      }).filter((item) => item.amount > 0 || item.percent > 0);

      result.push({
        loan,
        derivedStatus: getDerivedLoanStatus(loan),
        scopedInstallments: statusMatchedInsts,
        paidCount,
        overdueCount,
        bounceCount,
        scheduledAmount,
        settledAmount,
        pendingAmount: Math.max(0, scheduledAmount - settledAmount),
        companySharePct: pct,
        nextDueDate: fallbackDate,
        isNextDueOverdue,
        companiesLabel,
        companySplitsSummary,
      });
    });

    return result.sort((a, b) => {
      const da = parseToDate(a.nextDueDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const db = parseToDate(b.nextDueDate)?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (da !== db) return da - db;
      return a.loan.customerName.localeCompare(b.loan.customerName);
    });
  }, [
    searchMatchedLoans,
    companyCodeFilter,
    parsedRange,
    filterStatus,
    todayDate,
  ]);

  const stats = useMemo(() => {
    let totalScheduled = 0;
    let totalSettled = 0;
    let totalPending = 0;
    let totalEmis = 0;
    let clearedEmis = 0;
    let overdueEmis = 0;
    let pendingEmis = 0;

    scopedRows.forEach((row) => {
      totalScheduled += row.scheduledAmount;
      totalSettled += row.settledAmount;
      totalPending += row.pendingAmount;

      if (row.scopedInstallments.length > 0) {
        totalEmis += row.scopedInstallments.length;
        clearedEmis += row.paidCount;
        overdueEmis += row.overdueCount;
        pendingEmis += row.scopedInstallments.length - row.paidCount;
      }
    });

    const collectionRate =
      totalEmis > 0
        ? Math.round((clearedEmis / totalEmis) * 100)
        : totalScheduled > 0
        ? Math.round((totalSettled / totalScheduled) * 100)
        : 0;

    return {
      facilityCount: scopedRows.length,
      totalScheduled,
      totalSettled,
      totalPending,
      totalEmis,
      clearedEmis,
      overdueEmis,
      pendingEmis,
      collectionRate,
    };
  }, [scopedRows]);

  const visibleSelectedCount = useMemo(
    () => scopedRows.filter((r) => selectedLoanIds.has(r.loan.id)).length,
    [scopedRows, selectedLoanIds]
  );

  const allVisibleSelected =
    scopedRows.length > 0 && visibleSelectedCount === scopedRows.length;

  const toggleSelectAllVisible = () => {
    setSelectedLoanIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        scopedRows.forEach((r) => next.delete(r.loan.id));
      } else {
        scopedRows.forEach((r) => next.add(r.loan.id));
      }
      return next;
    });
  };

  const toggleLoanSelected = (
    loanId: string,
    e?: React.MouseEvent | React.ChangeEvent
  ) => {
    if (e) e.stopPropagation();
    setSelectedLoanIds((prev) => {
      const next = new Set(prev);
      if (next.has(loanId)) next.delete(loanId);
      else next.add(loanId);
      return next;
    });
  };

  const toggleExpandLoan = (loanId: string) => {
    setExpandedLoanIds((prev) => {
      const next = new Set(prev);
      if (next.has(loanId)) next.delete(loanId);
      else next.add(loanId);
      return next;
    });
  };

  const buildExportPayload = (rowsSource: ScopedLoanRow[]): ScheduleExportRow[] => {
    const out: ScheduleExportRow[] = [];

    rowsSource.forEach((row) => {
      const { loan, scopedInstallments, companiesLabel } = row;
      if (scopedInstallments.length === 0) {
        const pct = getLoanCompanySharePct(loan, companyCodeFilter);
        const totalAmt = Number(loan.totalAmount || 0);
        const paidAmt = isPaidStatus(row.derivedStatus)
          ? totalAmt
          : Math.min(totalAmt, Math.max(0, Number(row.settledAmount || 0)));
        const balAmt = Math.max(0, totalAmt - paidAmt);
        const compDue = row.scheduledAmount;
        const compPaid = getCompanyShareForPaidAmount(compDue, totalAmt, paidAmt);
        const compBal = Math.max(0, compDue - compPaid);

        const obBreakdown: Record<string, { due: number; paid: number; balance: number; percent: number }> = {};
        (loan.splits || []).forEach((s) => {
          const code = normalizeCompanyCode(s.companyCode || s.companyName);
          if (code && Number(s.splitAmount) > 0) {
            const cPaid = getCompanyShareForPaidAmount(Number(s.splitAmount), totalAmt, paidAmt);
            obBreakdown[code] = {
              due: Number(s.splitAmount),
              paid: cPaid,
              balance: Math.max(0, Number(s.splitAmount) - cPaid),
              percent: Number(s.splitPercent) || 0,
            };
          }
        });

        out.push({
          loanId: loan.id,
          borrowerName: loan.customerName,
          codeNo: loan.codeNo || '—',
          place: loan.place || '—',
          seqNo: 'OB',
          dueDate: formatDueDateDisplay(loan.startDate),
          amountDue: totalAmt,
          paidAmount: paidAmt,
          balanceDue: balAmt,
          companyShare: compDue,
          companyPaid: compPaid,
          companyBalance: compBal,
          companySharePct: pct,
          companyBreakdown: obBreakdown,
          status: row.derivedStatus,
          recdDate: '—',
          followUpDate: '—',
          paymentMode: 'Opening Balance',
          chqNo: '—',
          companiesLabel,
          isPaid: isPaidStatus(row.derivedStatus),
          isPartial: !isPaidStatus(row.derivedStatus) && paidAmt > 0 && balAmt > 0,
          isOverdue: false,
        });
        return;
      }

      scopedInstallments.forEach((inst) => {
        const share = getInstallmentCompanyShare(loan, inst, companyCodeFilter);
        const paid = isPaidStatus(inst.status);
        const bounced = isBounceStatus(inst.status);
        const dueDt = parseToDate(inst.dueDate);
        const isOver =
          !paid &&
          (Boolean(dueDt && dueDt < todayDate) ||
            bounced ||
            (inst.status || '').toLowerCase().includes('overdue'));

        const amountDue = Number(inst.amountDue || 0);
        const paidAmount = getInstallmentPaidAmount(inst);
        const balanceDue = Math.max(0, amountDue - paidAmount);
        const isPartial = !paid && paidAmount > 0 && balanceDue > 0;
        const companyPaid = getCompanyShareForPaidAmount(share.amount, amountDue, paidAmount);
        const companyBalance = Math.max(0, share.amount - companyPaid);
        const companyBreakdown = buildInstallmentCompanyBreakdown(loan, inst, amountDue, paidAmount);

        out.push({
          loanId: loan.id,
          borrowerName: loan.customerName,
          codeNo: loan.codeNo || '—',
          place: loan.place || '—',
          seqNo: inst.seqNo,
          dueDate: formatDueDateDisplay(inst.dueDate),
          amountDue,
          paidAmount,
          balanceDue,
          companyShare: share.amount,
          companyPaid,
          companyBalance,
          companySharePct: share.percent,
          companyBreakdown,
          status:
            isPartial
              ? 'Partial'
              : isOver && inst.status === 'Pending'
              ? 'Overdue'
              : inst.status || 'Pending',
          recdDate: formatDueDateDisplay(inst.recdDate),
          followUpDate: !paid && inst.followUpDate ? formatDueDateDisplay(inst.followUpDate) : '—',
          paymentMode: getInstallmentPaymentMode(inst),
          chqNo: inst.chqNo || '—',
          companiesLabel,
          isPaid: paid,
          isPartial,
          isOverdue: isOver,
        });
      });
    });

    return out;
  };

  const handleExport = async (format: 'excel' | 'pdf') => {
    const activeRows =
      visibleSelectedCount > 0
        ? scopedRows.filter((r) => selectedLoanIds.has(r.loan.id))
        : scopedRows;

    if (activeRows.length === 0) {
      showToast(
        'Nothing to Export',
        'No schedule rows in the current filter scope to export.',
        'warning'
      );
      return;
    }

    const candidateLoans = activeRows.map((r) => r.loan);
    const companyScopeName = activeCompanyObj
      ? `${activeCompanyObj.code}${
          activeCompanyObj.name && activeCompanyObj.name !== activeCompanyObj.code
            ? ` - ${activeCompanyObj.name}`
            : ''
        }`
      : 'All Companies';

    if (!canExport) {
      const reqRes = await requestLoanExportAccess();
      showToast(
        reqRes.success ? 'Export Approval Requested' : 'Export Restricted',
        reqRes.success
          ? 'Your request to export schedule reports has been sent for approval.'
          : reqRes.error || 'You do not have permission to export schedule reports.',
        reqRes.success ? 'info' : 'error'
      );
      return;
    }

    const authorizedLoans = await getAuthorizedLoansForExport();
    if (!authorizedLoans) {
      showToast(
        'Export Failed',
        'Unable to verify authorized schedule export data.',
        'error'
      );
      return;
    }

    const candidateSet = new Set(candidateLoans.map((l) => l.id));
    const scopedAuthorizedLoans = authorizedLoans.filter((l) =>
      candidateSet.has(l.id)
    );
    if (scopedAuthorizedLoans.length === 0) {
      showToast(
        'No Authorized Data',
        'Selected facilities are not authorized for export.',
        'warning'
      );
      return;
    }

    const authorizedSet = new Set(scopedAuthorizedLoans.map((l) => l.id));
    const authorizedRows = activeRows.filter((r) => authorizedSet.has(r.loan.id));
    const exportRows = buildExportPayload(authorizedRows);

    const statusLabelMap: Record<ScheduleFilterStatus, string> = {
      ALL: 'All Schedules',
      PENDING: 'Pending',
      PARTIAL: 'Partial Only',
      OVERDUE: 'Overdue',
      CLEARED: 'Cleared',
      CHEQUE: 'Cheque Mode',
      NEFT: 'NEFT Mode',
      RTGS: 'RTGS Mode',
      CASH: 'Cash Mode',
    };

    const slug =
      activeDateScopeKind === 'today'
        ? 'today'
        : activeDateScopeKind === 'month'
        ? 'this-month'
        : activeDateScopeKind === 'custom'
        ? `${dateRange.startDate || 'start'}_to_${dateRange.endDate || 'end'}`
        : 'all-dates';

    setExportingType(format);
    try {
      const payload = {
        loans: scopedAuthorizedLoans,
        scopedRows: exportRows,
        companyCodeFilter,
        companyLabel: companyScopeName,
        dateScopeLabel,
        statusLabel: statusLabelMap[filterStatus],
        isSelectionExport: visibleSelectedCount > 0,
      };

      const fileName =
        format === 'excel'
          ? await exportScheduleToExcel(payload, slug)
          : exportScheduleToPDF(payload, slug);

      showToast(
        `${format.toUpperCase()} Report Ready`,
        `Downloaded ${fileName}`,
        'success'
      );
    } catch (err) {
      console.error('Schedule export failed:', err);
      showToast(
        'Export Error',
        `Failed to generate ${format.toUpperCase()} report.`,
        'error'
      );
    } finally {
      setExportingType(null);
    }
  };

  const resetToToday = () => {
    setSearchQuery('');
    setFilterStatus('ALL');
    setCompanyCodeFilter('ALL');
    setCompanySearchText('');
    setDateRange({
      startDate: todayIso,
      endDate: todayIso,
      presetLabel: 'Today',
    });
    setSelectedLoanIds(new Set());
  };

  const showAllDates = () => {
    setDateRange({
      startDate: null,
      endDate: null,
      presetLabel: 'All Dates',
    });
  };

  const hasNonDefaultFilters =
    searchQuery.trim().length > 0 ||
    filterStatus !== 'ALL' ||
    companyCodeFilter !== 'ALL' ||
    activeDateScopeKind !== 'today';

  const statusDropdownOptions: {
    id: ScheduleFilterStatus;
    label: string;
    group: string;
  }[] = [
    { id: 'ALL', label: 'All Schedules', group: 'Status' },
    { id: 'PENDING', label: 'Pending Only', group: 'Status' },
    { id: 'PARTIAL', label: 'Partial Only', group: 'Status' },
    { id: 'OVERDUE', label: 'Overdue Only', group: 'Status' },
    { id: 'CLEARED', label: 'Cleared Only', group: 'Status' },
    { id: 'CHEQUE', label: 'Cheque Mode', group: 'Mode' },
    { id: 'NEFT', label: 'NEFT Mode', group: 'Mode' },
    { id: 'RTGS', label: 'RTGS Mode', group: 'Mode' },
    { id: 'CASH', label: 'Cash Mode', group: 'Mode' },
  ];

  const activeStatusLabel =
    statusDropdownOptions.find((o) => o.id === filterStatus)?.label ||
    'All Schedules';

  if (isLoading && loans.length === 0) {
    return (
      <div className={styles.schedulePage}>
        <div className={`h-24 ${styles.shimmerBlock}`} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[1, 2, 3, 4].map((idx) => (
            <div key={idx} className={`h-24 ${styles.shimmerBlock}`} />
          ))}
        </div>
        <div className={`h-96 ${styles.shimmerBlock}`} />
      </div>
    );
  }

  return (
    <div className={styles.schedulePage}>
      {/* Compact Executive Header Card */}
      <div className={styles.scheduleHeroCard}>
        <div className={styles.headerAccent} />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3.5 pl-2">
          <div className="flex items-start sm:items-center gap-3">
            <div className={styles.headerBadge}>
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className={`text-lg sm:text-xl font-black tracking-tight ${styles.heroTitle}`}>
                  Collections &amp; Installment Schedules
                </h1>
                {activeCompanyObj && (
                  <span className={styles.goldBadge}>
                    <Building2 className="w-3 h-3" />
                    {activeCompanyObj.code}
                  </span>
                )}
                <span className={styles.periodBadge}>
                  <Clock className="w-3 h-3" />
                  {dateScopeLabel}
                </span>
              </div>
              <p className={`text-xs mt-0.5 ${styles.mutedText}`}>
                Showing <span className={`font-bold ${styles.strongText}`}>{stats.totalEmis}</span>{' '}
                scheduled EMIs across{' '}
                <span className={`font-bold ${styles.strongText}`}>{stats.facilityCount}</span>{' '}
                {stats.facilityCount === 1 ? 'facility' : 'facilities'}
                {activeCompanyObj
                  ? ` · Allocated to ${activeCompanyObj.name} (${activeCompanyObj.code})`
                  : ' across all syndicate companies'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExport('excel')}
              disabled={exportingType !== null}
              className={styles.exportExcelBtn}
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
              <span>
                {exportingType === 'excel'
                  ? 'Exporting...'
                  : visibleSelectedCount > 0
                  ? `Excel (${visibleSelectedCount})`
                  : 'Export Excel'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={exportingType !== null}
              className={styles.exportPdfBtn}
            >
              <FileText className="w-4 h-4 text-amber-500" />
              <span>
                {exportingType === 'pdf'
                  ? 'Generating...'
                  : visibleSelectedCount > 0
                  ? `PDF (${visibleSelectedCount})`
                  : 'Export PDF'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Compact Glowing Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-widest ${styles.roseText}`}>
              {activeCompanyObj ? `${activeCompanyObj.code} To Collect` : 'Total to Collect'}
            </span>
            <Wallet className={`w-4 h-4 ${styles.roseText}`} />
          </div>
          <div>
            <MoneyDisplay amount={stats.totalScheduled} size="lg" />
          </div>
          <div className={`${styles.kpiFooter} text-[11px] font-medium ${styles.mutedText}`}>
            Across <span className={`font-bold ${styles.strongText}`}>{stats.facilityCount}</span>{' '}
            facilities · {dateScopeLabel}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiAmber}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-widest ${styles.amberText}`}>
              Scheduled EMIs
            </span>
            <Calendar className={`w-4 h-4 ${styles.amberText}`} />
          </div>
          <div className={`text-xl sm:text-2xl font-black tracking-tight ${styles.amberText}`}>
            {stats.totalEmis}
          </div>
          <div className={`${styles.kpiFooter} text-[11px] font-medium ${styles.mutedText}`}>
            {activeCompanyObj
              ? `${activeCompanyObj.code} EMI installments`
              : 'Installments in active filter'}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-widest ${styles.emeraldText}`}>
              Settled Collections
            </span>
            <CheckCircle2 className={`w-4 h-4 ${styles.emeraldText}`} />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <span className={`text-xl sm:text-2xl font-black tracking-tight ${styles.emeraldText}`}>
              {stats.clearedEmis}
            </span>
            <span className={`text-xs font-bold ${styles.mutedText}`}>
              / {stats.totalEmis} ({stats.collectionRate}%)
            </span>
          </div>
          <div
            className={`${styles.kpiFooter} flex items-center justify-between gap-2 text-[11px] font-medium ${styles.emeraldText}`}
          >
            <span>Cleared Value:</span>
            <MoneyDisplay
              amount={stats.totalSettled}
              size="xs"
              amountClassName="font-bold"
            />
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiRose}`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-bold uppercase tracking-widest ${styles.roseText}`}>
              Due / Pending Balance
            </span>
            <CalendarClock className={`w-4 h-4 ${styles.roseText}`} />
          </div>
          <div className="flex items-baseline gap-2 flex-wrap">
            <MoneyDisplay amount={stats.totalPending} size="lg" />
          </div>
          <div className={`${styles.kpiFooter} text-[11px] font-medium ${styles.roseText}`}>
            <span className="font-bold">{stats.pendingEmis}</span> pending EMIs
            {stats.overdueEmis > 0 ? ` · ${stats.overdueEmis} overdue` : ''}
          </div>
        </div>
      </div>

      {/* Unified Compact Controls Card */}
      <div className={`${styles.scheduleSurface} p-3.5 sm:p-4 space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          {/* 1. Search Input */}
          <div className="lg:col-span-3 space-y-1">
            <label className={`block text-[10px] font-extrabold uppercase tracking-wider font-mono ${styles.mutedText}`}>
              Search Borrower / Code
            </label>
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${styles.mutedText}`} />
              <input
                type="text"
                placeholder="Name, code, city, cheque..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className={styles.searchInput}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className={`absolute right-2.5 top-1/2 -translate-y-1/2 ${styles.mutedText}`}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* 2. Company-Wise Filter Dropdown */}
          <div className="lg:col-span-3 space-y-1 relative" ref={companyDropdownRef}>
            <label className={`block text-[10px] font-extrabold uppercase tracking-wider font-mono ${styles.mutedText}`}>
              Company-Wise Filter
            </label>
            <button
              type="button"
              onClick={() => {
                setIsCompanyDropdownOpen((o) => !o);
                setIsStatusDropdownOpen(false);
              }}
              aria-expanded={isCompanyDropdownOpen}
              className={`${styles.dropdownTriggerBtn} ${
                companyCodeFilter !== 'ALL' ? styles.dropdownTriggerBtnActive : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0 text-left">
                <Building2 className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="break-words leading-snug">
                  {activeCompanyObj
                    ? `${activeCompanyObj.code} · ${activeCompanyObj.name}`
                    : `All Companies (${allCompaniesFacilityCount})`}
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                {activeCompanyObj && (
                  <span className={styles.goldBadge}>{activeCompanyObj.facilityCount}</span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-150 ${styles.mutedText} ${
                    isCompanyDropdownOpen ? 'rotate-180' : ''
                  }`}
                />
              </div>
            </button>

            {isCompanyDropdownOpen && (
              <div className={styles.dropdownMenuPanel}>
                <div className="p-2 border-b border-slate-200/70">
                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${styles.mutedText}`} />
                    <input
                      type="text"
                      placeholder="Filter company code or name..."
                      value={companySearchText}
                      onChange={(e) => setCompanySearchText(e.target.value)}
                      className={styles.dropdownSearchInput}
                    />
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setCompanyCodeFilter('ALL');
                      setIsCompanyDropdownOpen(false);
                    }}
                    className={`${styles.dropdownOptionItem} ${
                      companyCodeFilter === 'ALL' ? styles.dropdownOptionItemSelected : ''
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <span>All Syndicate Companies</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className={styles.dropdownCountChip}>
                        {allCompaniesFacilityCount}
                      </span>
                      {companyCodeFilter === 'ALL' && (
                        <Check className="w-3.5 h-3.5 text-amber-500" />
                      )}
                    </span>
                  </button>

                  {filteredCompanyDropdownOptions.length === 0 ? (
                    <div className={`px-3 py-4 text-center text-xs ${styles.mutedText}`}>
                      No matching company found
                    </div>
                  ) : (
                    filteredCompanyDropdownOptions.map((comp) => {
                      const isSel =
                        normalizeCompanyCode(companyCodeFilter) === comp.code;
                      return (
                        <button
                          key={comp.code}
                          type="button"
                          onClick={() => {
                            setCompanyCodeFilter(comp.code);
                            setIsCompanyDropdownOpen(false);
                          }}
                          className={`${styles.dropdownOptionItem} ${
                            isSel ? styles.dropdownOptionItemSelected : ''
                          }`}
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className={styles.companyInlineTag}>{comp.code}</span>
                            <span className="font-semibold break-words leading-snug">
                              {comp.name}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className={`text-[11px] font-mono ${styles.mutedText}`}>
                              {comp.facilityCount}
                            </span>
                            {isSel && <Check className="w-3.5 h-3.5 text-amber-500" />}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 3. Status & Payment Mode Dropdown */}
          <div className="lg:col-span-3 space-y-1 relative" ref={statusDropdownRef}>
            <label className={`block text-[10px] font-extrabold uppercase tracking-wider font-mono ${styles.mutedText}`}>
              Status &amp; Payment Mode
            </label>
            <button
              type="button"
              onClick={() => {
                setIsStatusDropdownOpen((o) => !o);
                setIsCompanyDropdownOpen(false);
              }}
              aria-expanded={isStatusDropdownOpen}
              className={`${styles.dropdownTriggerBtn} ${
                filterStatus !== 'ALL' ? styles.dropdownTriggerBtnActive : ''
              }`}
            >
              <span className="flex items-center gap-2 min-w-0 text-left">
                <Filter className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="break-words">{activeStatusLabel}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-150 ${styles.mutedText} ${
                  isStatusDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isStatusDropdownOpen && (
              <div className={styles.dropdownMenuPanel}>
                <div className="max-h-64 overflow-y-auto">
                  {statusDropdownOptions.map((opt) => {
                    const isSel = filterStatus === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setFilterStatus(opt.id);
                          setIsStatusDropdownOpen(false);
                        }}
                        className={`${styles.dropdownOptionItem} ${
                          isSel ? styles.dropdownOptionItemSelected : ''
                        }`}
                      >
                        <span className="font-semibold">{opt.label}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className={styles.dropdownCountChip}>{opt.group}</span>
                          {isSel && <Check className="w-3.5 h-3.5 text-amber-500" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 4. Month / Custom Range DatePicker */}
          <div className="lg:col-span-3">
            <DateRangePicker
              label="Month / Custom Range"
              value={dateRange}
              onChange={setDateRange}
              className="w-full"
            />
          </div>
        </div>

        {/* Row 2: Collection Period Pill Strip — Even Single-Row 3-Col Grid on Mobile + Inline on Desktop */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-slate-300/40">
          <div className="flex items-center justify-between gap-2 shrink-0">
            <div className={`flex items-center gap-2 text-[10px] font-extrabold uppercase tracking-wider font-mono ${styles.mutedText}`}>
              <CalendarCheck className="w-3.5 h-3.5 text-amber-500" />
              <span>Collection Period</span>
            </div>

            {hasNonDefaultFilters && (
              <button
                type="button"
                onClick={resetToToday}
                className={`sm:hidden ${styles.resetBtn}`}
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className={styles.periodGroup}>
              <button
                type="button"
                onClick={() =>
                  setDateRange({
                    startDate: todayIso,
                    endDate: todayIso,
                    presetLabel: 'Today',
                  })
                }
                className={`${styles.periodPill} ${
                  activeDateScopeKind === 'today' ? styles.periodPillActive : ''
                }`}
              >
                <CalendarCheck className="hidden sm:inline-block w-3.5 h-3.5 shrink-0" />
                <span>Today ({dateScopeCounts.today.emiCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setDateRange(monthRange)}
                className={`${styles.periodPill} ${
                  activeDateScopeKind === 'month' ? styles.periodPillActive : ''
                }`}
              >
                <Calendar className="hidden sm:inline-block w-3.5 h-3.5 shrink-0" />
                <span>This Month ({dateScopeCounts.month.emiCount})</span>
              </button>

              <button
                type="button"
                onClick={showAllDates}
                className={`${styles.periodPill} ${
                  activeDateScopeKind === 'all' ? styles.periodPillActive : ''
                }`}
              >
                <Layers className="hidden sm:inline-block w-3.5 h-3.5 shrink-0" />
                <span>All Dates ({dateScopeCounts.all.facilityCount})</span>
              </button>
            </div>

            {hasNonDefaultFilters && (
              <button
                type="button"
                onClick={resetToToday}
                className={`hidden sm:inline-flex ${styles.resetBtn}`}
              >
                <RotateCcw className="w-3 h-3" />
                Reset to Today
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Selective Export Floating Strip */}
      {visibleSelectedCount > 0 && (
        <div className={styles.selectionBanner}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`${styles.selectedCountPill} font-mono text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0`}>
              {visibleSelectedCount} selected
            </span>
            <span className={`text-xs font-medium break-words ${styles.mutedText}`}>
              {visibleSelectedCount === 1
                ? '1 facility ready for schedule export (use top Excel / PDF buttons)'
                : `${visibleSelectedCount} facilities ready for schedule export (use top Excel / PDF buttons)`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedLoanIds(new Set())}
              className={styles.actionBtnSecondary}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Empty State (Shared for Mobile & Desktop) */}
      {scopedRows.length === 0 ? (
        <div className={styles.boxGridContainer}>
          <div className="px-6 py-14 text-center space-y-3">
            <Calendar className={`w-10 h-10 mx-auto ${styles.mutedText}`} />
            <h3 className={`text-base font-extrabold ${styles.heroTitle}`}>
              {activeDateScopeKind === 'today'
                ? 'No Collections Scheduled for Today'
                : 'No Schedules Found in This Scope'}
            </h3>
            <p className={`text-xs sm:text-sm max-w-md mx-auto ${styles.mutedText}`}>
              {activeDateScopeKind === 'today'
                ? `No installments are scheduled due or recorded for today (${todayIso})${
                    activeCompanyObj ? ` under ${activeCompanyObj.code}` : ''
                  }. Switch to This Month or All Dates to view upcoming installments.`
                : 'No borrower facilities or installments match your current company, date range, status, and search filters.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {activeDateScopeKind === 'today' && dateScopeCounts.month.emiCount > 0 && (
                <button
                  type="button"
                  onClick={() => setDateRange(monthRange)}
                  className={styles.actionBtnPrimary}
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>View This Month ({dateScopeCounts.month.emiCount} EMIs)</span>
                </button>
              )}
              <button
                type="button"
                onClick={showAllDates}
                className={styles.actionBtnSecondary}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>View All Dates ({dateScopeCounts.all.facilityCount})</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* EXCEL BOX-GRID TABLE (Full Table Format on Mobile Horizontal Swipe & Desktop Full Width) */}
          <div className={styles.boxGridContainer}>
            <table className={styles.excelTable}>
              <colgroup>
                <col style={{ width: '3.5%' }} />
                <col style={{ width: '4.5%' }} />
                <col style={{ width: '15%' }} />
                <col style={{ width: '20.5%' }} />
                <col style={{ width: '8.5%' }} />
                <col style={{ width: '5.5%' }} />
                <col style={{ width: '8.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '7%' }} />
              </colgroup>
              <thead>
                <tr className={styles.excelHeaderRow}>
                  <th className={`${styles.excelTh} ${styles.excelCheckboxTh}`}>
                    <input
                      type="checkbox"
                      aria-label="Select all visible loans"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className={styles.excelCheckbox}
                    />
                  </th>
                  <th className={`${styles.excelTh} text-center`}>#</th>
                  <th className={`${styles.excelTh} text-left`}>Borrower</th>
                  <th className={`${styles.excelTh} text-left`}>Company Split</th>
                  <th className={`${styles.excelTh} text-left`}>Status</th>
                  <th className={`${styles.excelTh} text-center`}>EMIs</th>
                  <th className={`${styles.excelTh} text-left`}>Target Due</th>
                  <th className={`${styles.excelTh} text-right`}>
                    {activeCompanyObj ? `${activeCompanyObj.code} Share` : 'Scheduled'}
                  </th>
                  <th className={`${styles.excelTh} text-right`}>Settled</th>
                  <th className={`${styles.excelTh} text-right`}>Balance Due</th>
                  <th className={`${styles.excelTh} text-center`}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {scopedRows.map((row, index) => {
                  const { loan, scopedInstallments } = row;
                  const isExpanded = expandedLoanIds.has(loan.id);
                  const isSelected = selectedLoanIds.has(loan.id);
                  const totalScoped = scopedInstallments.length;
                  const pctSettled =
                    totalScoped > 0
                      ? Math.round((row.paidCount / totalScoped) * 100)
                      : row.scheduledAmount > 0
                      ? Math.round((row.settledAmount / row.scheduledAmount) * 100)
                      : 0;
                  const allSettled = totalScoped > 0 && row.paidCount === totalScoped;

                  return (
                    <React.Fragment key={loan.id}>
                      <tr
                        onClick={() => toggleExpandLoan(loan.id)}
                        className={`${styles.excelRow} ${
                          isSelected ? styles.excelRowSelected : ''
                        } ${allSettled ? styles.excelRowPaid : ''}`}
                      >
                        <td
                          className={`${styles.excelTd} ${styles.excelCheckboxTd}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <input
                            type="checkbox"
                            aria-label={`Select ${loan.customerName}`}
                            checked={isSelected}
                            onChange={(e) => toggleLoanSelected(loan.id, e)}
                            className={styles.excelCheckbox}
                          />
                        </td>

                        <td className={`${styles.excelTd} text-center`}>
                          <div className={`inline-flex items-center gap-0.5 font-mono text-[11px] font-bold ${styles.mutedText}`}>
                            {isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-amber-500" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5" />
                            )}
                            <span>{String(index + 1).padStart(2, '0')}</span>
                          </div>
                        </td>

                        <td className={`${styles.excelTd} ${styles.excelRowFirstTd}`}>
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className={`font-extrabold text-[13px] leading-snug break-words ${styles.heroTitle}`}>
                                {loan.customerName}
                              </span>
                              {loan.codeNo && (
                                <span className={styles.codePill}>{loan.codeNo}</span>
                              )}
                            </div>
                            {loan.place && (
                              <div className={`text-[10px] font-mono ${styles.mutedText}`}>
                                {loan.place}
                              </div>
                            )}
                          </div>
                        </td>

                        <td className={styles.excelTd}>
                          {row.companySplitsSummary.length > 0 ? (
                            <div className={styles.splitMiniList}>
                              {row.companySplitsSummary.map((cs) => (
                                <div key={cs.code} className={styles.splitMiniRow}>
                                  <span className={styles.splitCodeTag}>{cs.code}</span>
                                  <span className={styles.splitPctCell}>{cs.percent}%</span>
                                  <span className={styles.splitAmtCell}>₹{cs.amount.toLocaleString('en-IN')}</span>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <span className={`text-[11px] font-mono ${styles.mutedText}`}>
                              {row.companiesLabel || '—'}
                            </span>
                          )}
                        </td>

                        <td className={styles.excelTd}>
                          <div className="flex flex-col items-start gap-1">
                            <StatusPill status={row.derivedStatus} size="xs" />
                            {row.bounceCount > 0 && (
                              <span className={`text-[10px] font-bold ${styles.roseText}`}>
                                {row.bounceCount} Bounce
                              </span>
                            )}
                          </div>
                        </td>

                        <td className={`${styles.excelTd} text-center`}>
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className={`font-mono text-[11px] font-extrabold ${styles.strongText}`}>
                              {totalScoped > 0
                                ? `${row.paidCount}/${totalScoped}`
                                : 'OB'}
                            </span>
                            <div className={styles.emiProgressTrack}>
                              <div
                                className={styles.emiProgressFill}
                                style={{ width: `${pctSettled}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        <td className={styles.excelTd}>
                          <span
                            className={`font-mono text-[11px] font-extrabold whitespace-nowrap ${
                              row.isNextDueOverdue
                                ? styles.roseText
                                : allSettled
                                ? styles.emeraldText
                                : styles.amberText
                            }`}
                          >
                            {row.nextDueDate}
                          </span>
                        </td>

                        <td className={`${styles.excelTd} text-right`}>
                          <div className="flex flex-col items-end">
                            <MoneyDisplay
                              amount={row.scheduledAmount}
                              size="xs"
                              amountClassName={`font-bold ${styles.strongText}`}
                            />
                            {activeCompanyObj &&
                              row.scheduledAmount !== Number(loan.totalAmount || 0) && (
                                <span className={`text-[10px] font-mono ${styles.mutedText}`}>
                                  {row.companySharePct}% share
                                </span>
                              )}
                          </div>
                        </td>

                        <td className={`${styles.excelTd} text-right ${row.settledAmount > 0 ? styles.gridGreenCell : styles.mutedText}`}>
                          <MoneyDisplay
                            amount={row.settledAmount}
                            size="xs"
                            amountClassName="font-bold"
                          />
                        </td>

                        <td className={`${styles.excelTd} text-right ${row.pendingAmount > 0 ? styles.gridRedCell : styles.gridGreenCell}`}>
                          {row.pendingAmount === 0 ? (
                            <span className="font-mono text-xs font-extrabold">₹0 ✓</span>
                          ) : (
                            <MoneyDisplay
                              amount={row.pendingAmount}
                              size="xs"
                              amountClassName="font-bold"
                            />
                          )}
                        </td>

                        <td
                          className={`${styles.excelTd} text-center`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            title="Open Loan Spreadsheet Details"
                            onClick={() => setEditingLoanId(loan.id)}
                            className={styles.rowActionBtn}
                          >
                            <FileSpreadsheet className="w-3 h-3" />
                            <span>Details</span>
                          </button>
                        </td>
                      </tr>

                      {/* Desktop Expanded Inline EMI Sub-Table (Action col 206px prevents overflow) */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={11} className={styles.subGridOuter}>
                            <div className={styles.subGridContainer}>
                              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                                <div className={`flex items-center gap-2 text-xs font-extrabold ${styles.heroTitle}`}>
                                  <IndianRupee className="w-3.5 h-3.5 text-amber-500" />
                                  <span>
                                    {loan.customerName} · Installment Schedule (
                                    {scopedInstallments.length} shown)
                                  </span>
                                </div>
                                <span className={`text-[11px] font-mono font-bold ${styles.mutedText}`}>
                                  Total Facility:{' '}
                                  <MoneyDisplay
                                    amount={loan.totalAmount || 0}
                                    size="xs"
                                    amountClassName={`font-bold ${styles.strongText}`}
                                  />
                                </span>
                              </div>

                              {scopedInstallments.length === 0 ? (
                                <p className={`text-xs py-2 ${styles.mutedText}`}>
                                  This facility uses Opening Balance tracking without
                                  discrete EMI dates.
                                </p>
                              ) : (
                                <div className={styles.subExcelTableWrap}>
                                  <table className={styles.subExcelTable}>
                                    <colgroup>
                                      <col style={{ width: '48px' }} />
                                      <col style={{ width: '92px' }} />
                                      <col style={{ width: '198px' }} />
                                      <col style={{ width: '98px' }} />
                                      <col style={{ width: '112px' }} />
                                      <col />
                                      <col style={{ width: '134px' }} />
                                      <col style={{ width: '88px' }} />
                                    </colgroup>
                                    <thead>
                                      <tr>
                                        <th className="text-center">EMI #</th>
                                        <th className="text-left">Due Date</th>
                                        <th className="text-right">
                                          {activeCompanyObj
                                            ? `${activeCompanyObj.code} Share`
                                            : 'Scheduled'}
                                        </th>
                                        <th className="text-right text-emerald-700 dark:text-emerald-300">
                                          Paid (Recv)
                                        </th>
                                        <th className="text-right text-rose-700 dark:text-rose-300">
                                          Balance Due
                                        </th>
                                        <th className="text-left">
                                          Mode / Cheque / Payments
                                        </th>
                                        <th className="text-left">
                                          Status &amp; Recd
                                        </th>
                                        <th className="text-center">Action</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {scopedInstallments.map((inst) => {
                                        const paid = isPaidStatus(inst.status);
                                        const share = getInstallmentCompanyShare(
                                          loan,
                                          inst,
                                          companyCodeFilter
                                        );
                                        const dueFormatted = formatDueDateDisplay(
                                          inst.dueDate
                                        );
                                        const recdFormatted = formatDueDateDisplay(
                                          inst.recdDate
                                        );
                                        const instPaid = getInstallmentPaidAmount(inst);
                                        const sharePaid = getCompanyShareForPaidAmount(
                                          share.amount,
                                          Number(inst.amountDue || 0),
                                          instPaid
                                        );
                                        const shareBalance = Math.max(0, share.amount - sharePaid);
                                        const isPartialRow = !paid && sharePaid > 0 && shareBalance > 0;
                                        const isOver =
                                          !paid &&
                                          Boolean(
                                            (parseToDate(inst.dueDate) &&
                                              parseToDate(inst.dueDate)! <
                                                todayDate) ||
                                              isBounceStatus(inst.status)
                                          );

                                        return (
                                          <tr
                                            key={inst.id}
                                            className={
                                              paid
                                                ? styles.subRowPaid
                                                : isPartialRow
                                                ? styles.subRowPartial
                                                : isOver
                                                ? styles.subRowOverdue
                                                : ''
                                            }
                                          >
                                            <td className={`text-center font-mono font-bold ${styles.mutedText}`}>
                                              #{String(inst.seqNo).padStart(2, '0')}
                                            </td>
                                            <td
                                              className={`font-mono font-bold whitespace-nowrap ${
                                                isOver ? styles.roseText : paid ? styles.emeraldText : styles.strongText
                                              }`}
                                            >
                                              {dueFormatted}
                                            </td>
                                            <td className="text-right">
                                              <div className="flex flex-col items-end">
                                                <MoneyDisplay
                                                  amount={share.amount}
                                                  size="xs"
                                                  amountClassName={`font-bold ${styles.strongText}`}
                                                />
                                                {activeCompanyObj &&
                                                  share.amount !==
                                                    Number(inst.amountDue) && (
                                                    <span className={`text-[10px] font-mono ${styles.mutedText}`}>
                                                      of ₹
                                                      {Number(
                                                        inst.amountDue
                                                      ).toLocaleString('en-IN')}{' '}
                                                      ({share.percent}%)
                                                    </span>
                                                  )}
                                                {!activeCompanyObj && (() => {
                                                  const breakdown = buildInstallmentCompanyBreakdown(
                                                    loan,
                                                    inst,
                                                    Number(inst.amountDue || 0),
                                                    instPaid,
                                                  );
                                                  const entries = Object.entries(breakdown);
                                                  if (!entries.length) return null;
                                                  return (
                                                    <div className={`${styles.splitMiniList} mt-1.5 text-left`}>
                                                      {entries.map(([code, b]) => (
                                                        <div key={code} className={styles.splitMiniRow}>
                                                          <span className={styles.splitCodeTag}>{code}</span>
                                                          <span className={styles.splitPctCell}>{Math.round(b.percent * 100) / 100}%</span>
                                                          <span className={styles.splitAmtCell}>₹{Math.round(b.due).toLocaleString('en-IN')}</span>
                                                        </div>
                                                      ))}
                                                    </div>
                                                  );
                                                })()}
                                              </div>
                                            </td>
                                            <td className={`text-right font-mono font-extrabold ${sharePaid > 0 ? styles.gridGreenCell : styles.mutedText}`}>
                                              ₹{sharePaid.toLocaleString('en-IN')}
                                            </td>
                                            <td className={`text-right font-mono font-extrabold ${shareBalance > 0 ? styles.gridRedCell : styles.gridGreenCell}`}>
                                              {shareBalance === 0
                                                ? '₹0 ✓'
                                                : `₹${shareBalance.toLocaleString('en-IN')}`}
                                            </td>
                                            <td>
                                              <div className="space-y-1 text-xs">
                                                <div className={`font-semibold ${styles.strongText}`}>
                                                  {getInstallmentPaymentMode(inst)}
                                                  {inst.chqNo
                                                    ? ` · Chq: ${inst.chqNo}`
                                                    : ''}
                                                </div>
                                                {inst.remarks && (
                                                  <div className={`text-[11px] ${styles.mutedText}`}>
                                                    {inst.remarks}
                                                  </div>
                                                )}
                                                {inst.payments && inst.payments.length > 0 && (
                                                  <div className={styles.paymentTrancheGrid}>
                                                    {inst.payments.map((p, pIdx) => (
                                                      <div key={p.id || pIdx} className={styles.paymentTrancheRow}>
                                                        <div className={`${styles.paymentTrancheCell} text-center font-bold ${styles.mutedText}`}>
                                                          #{pIdx + 1}
                                                        </div>
                                                        <div className={`${styles.paymentTrancheCell} whitespace-nowrap ${styles.strongText}`}>
                                                          {formatDueDateDisplay(p.recdDate)}
                                                        </div>
                                                        <div className={`${styles.paymentTrancheCell} ${styles.mutedText}`}>
                                                          {p.paymentThrough || '—'}
                                                          {p.chqNo ? ` (${p.chqNo})` : ''}
                                                        </div>
                                                        <div className={`${styles.paymentTrancheCell} ${styles.gridGreenCell} text-right font-extrabold whitespace-nowrap`}>
                                                          ₹{Number(p.amount || 0).toLocaleString('en-IN')}
                                                        </div>
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                              </div>
                                            </td>
                                            <td>
                                              <div className="flex flex-col items-start gap-1">
                                                <StatusPill
                                                  status={
                                                    isOver &&
                                                    inst.status === 'Pending'
                                                      ? 'Overdue'
                                                      : inst.status
                                                  }
                                                  size="xs"
                                                />
                                                {recdFormatted !== '—' && (
                                                  <span className={`text-[10px] font-mono ${styles.emeraldText}`}>
                                                    Recd: {recdFormatted}
                                                  </span>
                                                )}
                                                {!paid && inst.followUpDate && (
                                                  <span className={`text-[10px] font-mono font-bold ${styles.amberText}`}>
                                                    Follow-Up: {formatDueDateDisplay(inst.followUpDate)}
                                                  </span>
                                                )}
                                              </div>
                                            </td>
                                            <td className="text-center">
                                              <div className="inline-flex items-center justify-center">
                                                <button
                                                  type="button"
                                                  title="Edit Installment & Spreadsheet Details"
                                                  onClick={() =>
                                                    setEditingLoanId(loan.id)
                                                  }
                                                  className={styles.subActionBtnEdit}
                                                >
                                                  <Pencil className="w-3 h-3" />
                                                  <span>Edit</span>
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      })}
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td className={styles.excelFootTd} colSpan={5}>
                    TOTAL ({stats.facilityCount}{' '}
                    {stats.facilityCount === 1 ? 'FACILITY' : 'FACILITIES'})
                    {activeCompanyObj ? ` · ${activeCompanyObj.code}` : ''}
                  </td>
                  <td className={`${styles.excelFootTd} text-center font-mono`}>
                    {stats.clearedEmis} / {stats.totalEmis}
                  </td>
                  <td className={styles.excelFootTd}>{dateScopeLabel}</td>
                  <td className={`${styles.excelFootTd} text-right`}>
                    <MoneyDisplay
                      amount={stats.totalScheduled}
                      size="xs"
                      amountClassName="font-bold"
                    />
                  </td>
                  <td className={`${styles.excelFootTd} text-right ${stats.totalSettled > 0 ? styles.gridGreenCell : styles.emeraldText}`}>
                    <MoneyDisplay
                      amount={stats.totalSettled}
                      size="xs"
                      amountClassName="font-bold"
                    />
                  </td>
                  <td className={`${styles.excelFootTd} text-right ${stats.totalPending > 0 ? styles.gridRedCell : styles.gridGreenCell}`}>
                    <MoneyDisplay
                      amount={stats.totalPending}
                      size="xs"
                      amountClassName="font-bold"
                    />
                  </td>
                  <td className={styles.excelFootTd} />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {/* Spreadsheet Modal (Opened by Row 'Details' or Sub-Row 'Edit') */}
      <EditLoanExcelModal
        isOpen={!!selectedEditLoan}
        onClose={() => setEditingLoanId(null)}
        loan={selectedEditLoan}
      />
    </div>
  );
}
