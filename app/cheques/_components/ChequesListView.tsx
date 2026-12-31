'use client';

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useApp } from '@/lib/store';
import { Cheque, Customer, Loan } from '@/lib/types';
import {
  Landmark,
  Clock,
  CheckCircle2,
  Calendar,
  Trash2,
  Search,
  X,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  ChevronRight,
  ChevronDown,
  MapPin,
  Edit3,
  Users,
} from 'lucide-react';
import { StatusPill } from '@/components/ui/StatusPill';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CompanySplitBadge } from '@/components/ui/CompanySplitBadge';
import { CustomSelect, CustomSelectOption } from '@/components/ui/CustomSelect';
import {
  formatDisplayDate,
  getTodayIsoDate,
  parseDateString,
  toIsoDate,
} from '@/components/ui/DatePicker';
import { DateRangePicker, DateRangeValue } from '@/components/ui/DateRangePicker';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  exportChequesToExcel,
  exportChequesToPDF,
  getDisplayLoanCode,
} from '@/lib/utils/exportChequesRegister';
import { DepositConfirmModal } from './DepositConfirmModal';
import { EditChequeDetailsModal } from './EditChequeDetailsModal';
import styles from './ChequesListView.module.css';

type SortKey =
  | 'customerName'
  | 'paidAmount'
  | 'totalAmount'
  | 'chequesCount'
  | 'nextDepositDate'
  | 'status';

interface LoanChequeGroup {
  loanKey: string;
  loanId: string | null;
  loanCodeNo: string | null;
  customerId: string | null;
  customerName: string;
  customerCodeNo: string | null;
  customerPlace: string | null;
  customerObj?: Customer;
  cheques: Cheque[];
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  pendingCount: number;
  depositedCount: number;
  overdueCount: number;
  missingChqCount: number;
  nextDepositDate: string;
  nextDepositIso: string;
  groupStatus: 'Deposited' | 'Overdue' | 'Pending';
  loanSplits: NonNullable<Cheque['loanSplits']>;
}

export const ChequesListView: React.FC = () => {
  const { cheques, customers, loans, deleteCheque } = useApp();

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pending' | 'Deposited'>('ALL');
  const [customerFilter, setCustomerFilter] = useState<string>('ALL');
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: null,
    endDate: null,
    presetLabel: 'all',
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('nextDepositDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [exportFormatActive, setExportFormatActive] = useState<'excel' | 'pdf' | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedLoanKeys, setExpandedLoanKeys] = useState<Set<string>>(new Set());

  const [depositingCheques, setDepositingCheques] = useState<Cheque[]>([]);
  const [editingCheque, setEditingCheque] = useState<Cheque | null>(null);
  const [deletingCheque, setDeletingCheque] = useState<Cheque | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);
  const todayIso = useMemo(() => getTodayIsoDate(), []);

  // Build quick lookup map for Customer details dynamically
  const customerById = useMemo(() => {
    const map = new Map<string, Customer>();
    (customers || []).forEach((c) => {
      if (c.id) map.set(c.id.toLowerCase(), c);
      if (c.codeNo) map.set(c.codeNo.toLowerCase(), c);
    });
    return map;
  }, [customers]);

  const resolveCustomer = useCallback(
    (c: { customerId?: string | null }): Customer | undefined => {
      if (!c.customerId) return undefined;
      return customerById.get(c.customerId.toLowerCase());
    },
    [customerById]
  );

  // Build lookup map of live Loans & Installments so companySplits & loanSplits always render cleanly
  const loanById = useMemo(() => {
    const map = new Map<string, Loan>();
    (loans || []).forEach((l) => {
      if (l.id) map.set(l.id, l);
    });
    return map;
  }, [loans]);

  const enrichedCheques = useMemo(() => {
    return (cheques || []).map((c) => {
      const parentLoan = c.loanId ? loanById.get(c.loanId) : undefined;
      if (!parentLoan) return c;

      const resolvedLoanSplits =
        c.loanSplits && c.loanSplits.length > 0
          ? c.loanSplits
          : (parentLoan.splits || []).map((sp) => ({
              id: sp.id,
              companyId: sp.companyId,
              companyCode: sp.companyCode,
              companyName: sp.companyName,
              splitPercent: Number(sp.splitPercent || 0),
              splitAmount: Number(sp.splitAmount || 0),
              isOutsideParty: sp.isOutsideParty,
            }));

      const matchedInst = (parentLoan.installments || []).find(
        (inst) => inst.id === (c.installmentId || c.id) || (c.seqNo && inst.seqNo === c.seqNo)
      );
      const resolvedCompanySplits =
        c.companySplits && Object.keys(c.companySplits).length > 0
          ? c.companySplits
          : matchedInst?.companySplits || {};

      return {
        ...c,
        loanCodeNo: c.loanCodeNo || parentLoan.codeNo || null,
        loanSplits: resolvedLoanSplits,
        companySplits: resolvedCompanySplits,
      };
    });
  }, [cheques, loanById]);

  // Dynamic KPI statistics across all loan cheques
  const stats = useMemo(() => {
    const all = enrichedCheques;
    const uniqueLoans = new Set<string>();
    let totalAmt = 0;
    let pendingCount = 0;
    let pendingAmt = 0;
    let depositedCount = 0;
    let depositedAmt = 0;
    let overdueCount = 0;
    let missingChqCount = 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const pendingDates: Date[] = [];

    all.forEach((c) => {
      uniqueLoans.add(c.loanId || c.customerId || c.id);
      const amt = Number(c.amount || 0);
      totalAmt += amt;
      if (c.status === 'Pending') {
        pendingCount++;
        pendingAmt += amt;
        if (!c.chequeNumber?.trim()) {
          missingChqCount++;
        }
        const d = parseDateString(c.depositDate) || (c.depositDate ? new Date(c.depositDate) : null);
        if (d && !isNaN(d.getTime())) {
          pendingDates.push(d);
          if (toIsoDate(d) < todayIso) {
            overdueCount++;
          }
        }
      } else if (c.status === 'Deposited') {
        depositedCount++;
        depositedAmt += amt;
      }
    });

    pendingDates.sort((a, b) => a.getTime() - b.getTime());
    let nextDepositDate = 'None scheduled';
    if (pendingDates.length > 0) {
      const upcoming = pendingDates.find((d) => d.getTime() >= today.getTime());
      const chosen = upcoming || pendingDates[0];
      nextDepositDate = formatDisplayDate(toIsoDate(chosen));
    }

    return {
      totalCount: all.length,
      totalLoans: uniqueLoans.size,
      totalAmt,
      pendingCount,
      pendingAmt,
      depositedCount,
      depositedAmt,
      overdueCount,
      missingChqCount,
      nextDepositDate,
    };
  }, [enrichedCheques, todayIso]);

  // Dynamic Customer Name dropdown options derived from live loan-backed cheques
  const { customerFilterOptions, selectedCustomerLabel } = useMemo(() => {
    const map = new Map<
      string,
      { name: string; code: string; loanKeys: Set<string> }
    >();
    enrichedCheques.forEach((c) => {
      const key = (c.customerId || c.customerName).toLowerCase();
      if (!key) return;
      const cust = resolveCustomer(c);
      const displayCode =
        getDisplayLoanCode(c.loanCodeNo || cust?.codeNo || '') || '';
      const existing = map.get(key);
      if (existing) {
        existing.loanKeys.add(c.loanId || key);
        if (!existing.code && displayCode) existing.code = displayCode;
      } else {
        map.set(key, {
          name: c.customerName,
          code: displayCode,
          loanKeys: new Set([c.loanId || key]),
        });
      }
    });

    const sortedEntries = Array.from(map.entries()).sort((a, b) =>
      a[1].name.localeCompare(b[1].name)
    );

    const options: CustomSelectOption<string>[] = [
      {
        value: 'ALL',
        label: `All Customers (${sortedEntries.length})`,
        triggerLabel: `All Customers (${sortedEntries.length})`,
        icon: <Users className="w-3.5 h-3.5 text-amber-400 shrink-0" />,
      },
      ...sortedEntries.map(([key, info]) => ({
        value: key,
        label: info.code ? `${info.name} · ${info.code}` : info.name,
        triggerLabel: info.name,
        badge: (
          <span className="text-[10px] font-mono opacity-65 tabular-nums">
            {info.loanKeys.size} {info.loanKeys.size === 1 ? 'loan' : 'loans'}
          </span>
        ),
      })),
    ];

    const matched =
      customerFilter !== 'ALL' ? map.get(customerFilter)?.name || '' : '';

    return {
      customerFilterOptions: options,
      selectedCustomerLabel: matched,
    };
  }, [enrichedCheques, resolveCustomer, customerFilter]);

  // Filtered cheque rows (prior to loan grouping)
  const filteredCheques = useMemo(() => {
    let list = enrichedCheques;
    if (statusFilter !== 'ALL') {
      list = list.filter((c) => c.status === statusFilter);
    }
    if (customerFilter !== 'ALL') {
      list = list.filter(
        (c) => (c.customerId || c.customerName).toLowerCase() === customerFilter
      );
    }
    if (dateRange.startDate || dateRange.endDate) {
      list = list.filter((c) => {
        if (!c.depositDate) return false;
        const d = parseDateString(c.depositDate) || new Date(c.depositDate);
        if (isNaN(d.getTime())) return false;
        const iso = toIsoDate(d);
        if (dateRange.startDate && iso < dateRange.startDate) return false;
        if (dateRange.endDate && iso > dateRange.endDate) return false;
        return true;
      });
    }
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      list = list.filter((c) => {
        const cust = resolveCustomer(c);
        const splitMatch = (c.loanSplits || []).some(
          (sp) =>
            sp.companyCode.toLowerCase().includes(q) ||
            (sp.companyName && sp.companyName.toLowerCase().includes(q))
        );
        return (
          c.chequeNumber.toLowerCase().includes(q) ||
          c.customerName.toLowerCase().includes(q) ||
          (c.loanCodeNo && c.loanCodeNo.toLowerCase().includes(q)) ||
          (c.loanId && c.loanId.toLowerCase().includes(q)) ||
          splitMatch ||
          String(c.amount || '').includes(q) ||
          (cust?.place && cust.place.toLowerCase().includes(q)) ||
          (cust?.codeNo && cust.codeNo.toLowerCase().includes(q)) ||
          (c.depositedBy?.name && c.depositedBy.name.toLowerCase().includes(q))
        );
      });
    }
    return list;
  }, [enrichedCheques, statusFilter, customerFilter, dateRange, searchQuery, resolveCustomer]);

  // Group filtered cheques cleanly by Loan so 100 loans stay concise (expandable on click)
  const groupedAndSortedLoans = useMemo(() => {
    const map = new Map<string, Cheque[]>();
    for (const c of filteredCheques) {
      const key = c.loanId || c.customerId || c.id;
      const arr = map.get(key) || [];
      arr.push(c);
      map.set(key, arr);
    }

    const groups: LoanChequeGroup[] = Array.from(map.entries()).map(([loanKey, items]) => {
      const sortedItems = [...items].sort(
        (a, b) => (a.seqNo || 0) - (b.seqNo || 0) || (a.depositDate || '').localeCompare(b.depositDate || '')
      );
      const first = sortedItems[0];
      const cust = resolveCustomer(first);

      let totalAmount = 0;
      let paidAmount = 0;
      let remainingAmount = 0;
      let pendingCount = 0;
      let depositedCount = 0;
      let overdueCount = 0;
      let missingChqCount = 0;
      const pendingIsos: string[] = [];

      for (const ch of sortedItems) {
        const emiAmt = Number(ch.emiAmount ?? ch.amount ?? 0);
        const chqPaid = ch.status === 'Deposited' ? emiAmt : Number(ch.paidAmount || 0);
        const chqBal = ch.status === 'Deposited' ? 0 : Math.max(0, Number(ch.remainingAmount ?? ch.amount ?? 0));
        totalAmount += ch.status === 'Deposited' ? Number(ch.amount || 0) : emiAmt;
        paidAmount += chqPaid;
        remainingAmount += chqBal;

        if (ch.status === 'Deposited') {
          depositedCount++;
        } else {
          pendingCount++;
          if (!ch.chequeNumber?.trim()) missingChqCount++;
          const parsed = parseDateString(ch.depositDate);
          const iso = parsed ? toIsoDate(parsed) : ch.depositDate;
          if (iso) {
            pendingIsos.push(iso);
            if (iso < todayIso) overdueCount++;
          }
        }
      }

      pendingIsos.sort();
      const nextDepositIso = pendingIsos[0] || '';
      const nextDepositDate = nextDepositIso ? formatDisplayDate(nextDepositIso) : '';
      const groupStatus: 'Deposited' | 'Overdue' | 'Pending' =
        pendingCount === 0 ? 'Deposited' : overdueCount > 0 ? 'Overdue' : 'Pending';

      return {
        loanKey,
        loanId: first.loanId || null,
        loanCodeNo: first.loanCodeNo || null,
        customerId: first.customerId || null,
        customerName: first.customerName,
        customerCodeNo: cust?.codeNo || first.customerCodeNo || null,
        customerPlace: cust?.place || first.customerPlace || null,
        customerObj: cust,
        cheques: sortedItems,
        totalAmount,
        paidAmount,
        remainingAmount,
        pendingCount,
        depositedCount,
        overdueCount,
        missingChqCount,
        nextDepositDate,
        nextDepositIso,
        groupStatus,
        loanSplits: first.loanSplits || [],
      };
    });

    return groups.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'customerName') {
        cmp = a.customerName.localeCompare(b.customerName, undefined, { sensitivity: 'base' });
      } else if (sortKey === 'paidAmount') {
        cmp = a.paidAmount - b.paidAmount;
      } else if (sortKey === 'totalAmount') {
        cmp = a.totalAmount - b.totalAmount;
      } else if (sortKey === 'chequesCount') {
        cmp = a.cheques.length - b.cheques.length;
      } else if (sortKey === 'nextDepositDate') {
        cmp = (a.nextDepositIso || '9999-12-31').localeCompare(b.nextDepositIso || '9999-12-31');
      } else if (sortKey === 'status') {
        const order: Record<string, number> = { Overdue: 0, Pending: 1, Deposited: 2 };
        cmp = (order[a.groupStatus] ?? 3) - (order[b.groupStatus] ?? 3);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredCheques, resolveCustomer, sortKey, sortDir, todayIso]);

  // Selection helpers (cleanly pruned to live cheque IDs)
  const liveSelectedIds = useMemo(() => {
    const validIds = new Set(enrichedCheques.map((c) => c.id));
    const next = new Set<string>();
    selectedIds.forEach((id) => {
      if (validIds.has(id)) next.add(id);
    });
    return next;
  }, [enrichedCheques, selectedIds]);

  const selectedCheques = useMemo(
    () => enrichedCheques.filter((c) => liveSelectedIds.has(c.id)),
    [enrichedCheques, liveSelectedIds]
  );

  const selectedPendingCheques = useMemo(
    () => selectedCheques.filter((c) => c.status === 'Pending' && Boolean(c.chequeNumber?.trim())),
    [selectedCheques]
  );

  const selectedTotalAmt = useMemo(
    () => selectedCheques.reduce((sum, c) => sum + (Number(c.amount) || 0), 0),
    [selectedCheques]
  );

  const visibleChequeIds = useMemo(
    () => groupedAndSortedLoans.flatMap((g) => g.cheques.map((c) => c.id)),
    [groupedAndSortedLoans]
  );
  const visibleSelectedCount = useMemo(
    () => visibleChequeIds.filter((id) => liveSelectedIds.has(id)).length,
    [visibleChequeIds, liveSelectedIds]
  );
  const isAllPageSelected =
    visibleChequeIds.length > 0 && visibleSelectedCount === visibleChequeIds.length;
  const somePageSelected =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleChequeIds.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = somePageSelected;
    }
  }, [somePageSelected]);

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleLoanGroupSelection = (group: LoanChequeGroup) => {
    const ids = group.cheques.map((c) => c.id);
    const allGroupSelected = ids.length > 0 && ids.every((id) => liveSelectedIds.has(id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allGroupSelected) {
        ids.forEach((id) => next.delete(id));
      } else {
        ids.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const togglePageSelection = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (isAllPageSelected) {
        visibleChequeIds.forEach((id) => next.delete(id));
      } else {
        visibleChequeIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const toggleExpandLoan = (loanKey: string) => {
    setExpandedLoanKeys((prev) => {
      const next = new Set(prev);
      if (next.has(loanKey)) next.delete(loanKey);
      else next.add(loanKey);
      return next;
    });
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'totalAmount' || key === 'paidAmount' ? 'desc' : 'asc');
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-45 shrink-0" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-[#C5A059] shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-[#C5A059] shrink-0" />
    );
  };

  // Export selected rows if ticked, otherwise filtered rows
  const exportRows = selectedCheques.length > 0 ? selectedCheques : filteredCheques;

  const dateFilterSummary =
    dateRange.startDate || dateRange.endDate
      ? `${dateRange.startDate ? formatDisplayDate(dateRange.startDate) : 'Start'} to ${
          dateRange.endDate ? formatDisplayDate(dateRange.endDate) : 'End'
        }`
      : 'All Dates';

  const handleExportExcel = async () => {
    setExportFormatActive('excel');
    try {
      await exportChequesToExcel(
        exportRows,
        dateFilterSummary,
        selectedCheques.length > 0
      );
    } finally {
      setExportFormatActive(null);
    }
  };

  const handleExportPDF = () => {
    setExportFormatActive('pdf');
    try {
      const scopeTag = [
        selectedCustomerLabel,
        statusFilter !== 'ALL' ? `${statusFilter} Cheques` : 'All Cheques',
      ]
        .filter(Boolean)
        .join(' · ');
      exportChequesToPDF(exportRows, dateFilterSummary, scopeTag);
    } finally {
      setExportFormatActive(null);
    }
  };

  // Confirm delete handler
  const handleConfirmDelete = async () => {
    if (!deletingCheque) return;
    setIsDeleting(true);
    try {
      await deleteCheque(deletingCheque.id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deletingCheque.id);
        return next;
      });
      setDeletingCheque(null);
    } finally {
      setIsDeleting(false);
    }
  };

  // Filtered footer metrics across all matching loans/cheques
  const filteredMetrics = useMemo(() => {
    let totalAmt = 0;
    let totalPaid = 0;
    let pendingCount = 0;
    let pendingAmt = 0;
    let depositedCount = 0;
    let depositedAmt = 0;
    filteredCheques.forEach((c) => {
      const amt = Number(c.amount || 0);
      totalAmt += c.status === 'Deposited' ? amt : Number(c.emiAmount ?? amt);
      totalPaid += c.status === 'Deposited' ? amt : Number(c.paidAmount || 0);
      if (c.status === 'Pending') {
        pendingCount++;
        pendingAmt += amt;
      } else {
        depositedCount++;
        depositedAmt += amt;
      }
    });
    return { totalAmt, totalPaid, pendingCount, pendingAmt, depositedCount, depositedAmt };
  }, [filteredCheques]);

  return (
    <div className={`${styles.chequesPage} space-y-3 sm:space-y-4`}>
      {/* ─── Compact Page Top Banner ─── */}
      <div className={`${styles.chequesHeader} relative p-3.5 sm:px-5 sm:py-3.5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
        <div className={styles.headerAccent} />
        <div className="relative z-10 flex items-center gap-3 pl-1.5 min-w-0">
          <div className={`${styles.headerBadge} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
            <Landmark className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className={`${styles.headerTitle} text-base sm:text-lg font-bold tracking-tight font-serif`}>
              Cheques Register
            </h1>
            <p className={`${styles.headerSub} text-[11px] sm:text-xs font-medium mt-0.5 leading-snug`}>
              Loan-grouped EMI cheque schedules, company splits, cheque leaf editing &amp; bank deposits
            </p>
          </div>
        </div>

        {/* Export Actions (Same Executive Style as Customers / Companies / Loans) */}
        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0 pl-1.5 sm:pl-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportFormatActive !== null || exportRows.length === 0}
            className={`${styles.exportExcelBtn} px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title="Export dynamic Cheques Register to Excel (.xlsx)"
          >
            {exportFormatActive === 'excel' ? (
              <Loader2 className="w-4 h-4 text-emerald-500 animate-spin shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
            <span>
              {exportFormatActive === 'excel'
                ? 'Exporting...'
                : selectedCheques.length > 0
                  ? `Excel (${selectedCheques.length})`
                  : 'Export Excel'}
            </span>
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={exportFormatActive !== null || exportRows.length === 0}
            className={`${styles.exportPdfBtn} px-3.5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title="Export dynamic Cheques Register to PDF (.pdf)"
          >
            {exportFormatActive === 'pdf' ? (
              <Loader2 className="w-4 h-4 text-[#C5A059] animate-spin shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-[#C5A059] shrink-0" />
            )}
            <span>
              {exportFormatActive === 'pdf'
                ? 'Exporting...'
                : selectedCheques.length > 0
                  ? `PDF (${selectedCheques.length})`
                  : 'Export PDF'}
            </span>
          </button>
        </div>
      </div>

      {/* ─── 4 Executive Metric Cards (Compact & Aligned with Customers / Companies / Loans) ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-[#701A35] dark:text-[#EED8A1] uppercase tracking-wider font-mono">
              Total Cheques Logged
            </span>
            <div className="w-6 h-6 rounded-lg bg-[#701A35]/10 text-[#701A35] dark:bg-[#C5A059]/15 dark:text-[#EED8A1] flex items-center justify-center shrink-0">
              <Landmark className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black font-mono text-[#701A35] dark:text-[#EED8A1] leading-none tracking-tight tabular-nums">
              {stats.totalCount}
            </span>
            <span className="text-[11px] font-bold opacity-80">
              {stats.totalCount === 1 ? 'Cheque' : 'Cheques'}
            </span>
          </div>
          <div className={`${styles.kpiFooter} text-[10.5px] font-mono font-semibold flex items-center justify-between gap-2`}>
            <span className="tabular-nums">₹{stats.totalAmt.toLocaleString('en-IN')}</span>
            <span className="opacity-75">
              {stats.totalLoans} {stats.totalLoans === 1 ? 'Loan' : 'Loans'}
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiAmber}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider font-mono">
              Pending Deposits
            </span>
            <div className="w-6 h-6 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Clock className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black font-mono text-amber-800 dark:text-amber-300 leading-none tracking-tight tabular-nums">
              {stats.pendingCount}
            </span>
            <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
              Pending
            </span>
          </div>
          <div className={`${styles.kpiFooter} text-[10.5px] font-mono font-semibold flex items-center justify-between gap-2 text-amber-800 dark:text-amber-200`}>
            <span className="tabular-nums">₹{stats.pendingAmt.toLocaleString('en-IN')}</span>
            <span>
              {stats.missingChqCount > 0
                ? `${stats.missingChqCount} missing Chq #`
                : stats.overdueCount > 0
                  ? `${stats.overdueCount} overdue`
                  : 'Ready to deposit'}
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-900 dark:text-emerald-300 uppercase tracking-wider font-mono">
              Deposited In Bank
            </span>
            <div className="w-6 h-6 rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-lg sm:text-xl font-black font-mono text-emerald-700 dark:text-emerald-300 leading-none tracking-tight tabular-nums">
              {stats.depositedCount}
            </span>
            <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
              Cleared
            </span>
          </div>
          <div className={`${styles.kpiFooter} text-[10.5px] font-mono font-semibold flex items-center justify-between gap-2 text-emerald-800 dark:text-emerald-200`}>
            <span className="tabular-nums">₹{stats.depositedAmt.toLocaleString('en-IN')}</span>
            <span>Synced with Loans</span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiPurple}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-purple-900 dark:text-purple-300 uppercase tracking-wider font-mono">
              Next Scheduled Deposit
            </span>
            <div className="w-6 h-6 rounded-lg bg-purple-100 text-purple-700 dark:bg-purple-500/15 dark:text-purple-300 flex items-center justify-center shrink-0">
              <Calendar className="w-3.5 h-3.5" />
            </div>
          </div>
          <div>
            <span className="text-base sm:text-lg font-black font-mono text-purple-900 dark:text-purple-200 block leading-tight tabular-nums">
              {stats.nextDepositDate}
            </span>
          </div>
          <div className={`${styles.kpiFooter} text-[10.5px] font-mono font-semibold text-purple-800 dark:text-purple-200 leading-snug`}>
            {stats.pendingCount > 0
              ? `${stats.pendingCount} ${stats.pendingCount === 1 ? 'cheque' : 'cheques'} awaiting deposit`
              : 'All loan cheques settled'}
          </div>
        </div>
      </div>

      {/* ─── Compact Filter & Search Toolbar ─── */}
      <div className={`${styles.chequesSurface} p-3 sm:p-3.5 rounded-2xl space-y-2.5`}>
        <div className="flex flex-wrap xl:flex-nowrap items-center gap-2.5">
          {/* Status Filter Tabs (Full Words Always Visible) */}
          <div className="w-full sm:w-auto shrink-0">
            <div className={`${styles.filterGroup} flex sm:inline-flex items-center w-full sm:w-auto`}>
              {[
                { id: 'ALL', label: 'All', count: stats.totalCount },
                { id: 'Pending', label: 'Pending', count: stats.pendingCount },
                { id: 'Deposited', label: 'Deposited', count: stats.depositedCount },
              ].map((tab) => {
                const isActive = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.id as 'ALL' | 'Pending' | 'Deposited');
                    }}
                    className={`${styles.filterPill} flex-1 sm:flex-none justify-center px-3 py-1.5 text-[11px] font-bold btn-press cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap ${
                      isActive ? styles.filterPillActive : ''
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] tabular-nums shrink-0 ${
                        isActive ? 'bg-white/20 text-white' : styles.filterCount
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Customer Name Filter Dropdown */}
          <div className="w-full sm:w-auto sm:min-w-[195px] shrink-0">
            <CustomSelect
              value={customerFilter}
              options={customerFilterOptions}
              onChange={(val) => {
                setCustomerFilter(val);
              }}
              size="sm"
              noTruncate
              className="w-full"
              buttonClassName="h-9 rounded-xl text-xs whitespace-nowrap"
              placeholder="All Customers"
              aria-label="Filter by customer name"
            />
          </div>

          {/* Search Bar (Wide, Cleanly Aligned) */}
          <div className="w-full sm:flex-1 min-w-[200px] relative">
            <Search className={`${styles.headerSub} w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
              }}
              placeholder="Search cheque #, code, company"
              className={`${styles.searchInput} w-full h-9 pl-8 ${
                searchQuery ? 'pr-8' : 'pr-3'
              } rounded-xl text-xs font-medium`}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                }}
                aria-label="Clear search"
                className={`${styles.headerSub} absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 hover:text-rose-500 cursor-pointer`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Flush Deposit Date Range Picker */}
          <div className="w-full sm:w-auto shrink-0">
            <DateRangePicker
              value={dateRange}
              onChange={(next) => {
                setDateRange(next);
              }}
              label=""
              className="w-full"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono opacity-80 pt-2 border-t border-black/10 dark:border-white/10">
          <span>
            Showing <strong>{groupedAndSortedLoans.length}</strong>{' '}
            {groupedAndSortedLoans.length === 1 ? 'loan' : 'loans'} ({filteredCheques.length}{' '}
            {filteredCheques.length === 1 ? 'cheque' : 'cheques'})
            {selectedCustomerLabel ? ` · ${selectedCustomerLabel}` : ''} — click any loan row to view &amp; edit cheques
          </span>
          <div className="flex items-center gap-3">
            {(statusFilter !== 'ALL' ||
              customerFilter !== 'ALL' ||
              searchQuery.trim() ||
              dateRange.startDate ||
              dateRange.endDate) && (
              <button
                type="button"
                onClick={() => {
                  setStatusFilter('ALL');
                  setCustomerFilter('ALL');
                  setSearchQuery('');
                  setDateRange({ startDate: null, endDate: null, presetLabel: 'all' });
                }}
                className="text-amber-500 dark:text-amber-400 hover:underline font-semibold cursor-pointer"
              >
                Reset filters
              </button>
            )}
            <span className="xl:hidden text-[10px] opacity-70">← Swipe table →</span>
          </div>
        </div>
      </div>

      {/* Bulk Selection Bar */}
      {selectedCheques.length > 0 && (
        <div className={`${styles.bulkSelectionBar} animate-in fade-in duration-150 text-xs`}>
          <div className="flex flex-wrap items-center gap-2">
            <span className={`${styles.selectedCountPill} font-mono px-2.5 py-0.5 rounded-md font-bold tabular-nums`}>
              {selectedCheques.length} ticked
            </span>
            <span className={`${styles.headerTitle} font-mono font-bold tabular-nums`}>
              Total: ₹{selectedTotalAmt.toLocaleString('en-IN')}
            </span>
            {selectedPendingCheques.length > 0 && (
              <span className={`${styles.headerSub} text-[11px]`}>
                ({selectedPendingCheques.length} ready to deposit)
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {selectedPendingCheques.length > 0 && (
              <button
                type="button"
                onClick={() => setDepositingCheques(selectedPendingCheques)}
                className={`${styles.depositBtn} px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer`}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Deposit Selected ({selectedPendingCheques.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSelectedIds(new Set())}
              className={`${styles.exportBtn} px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer`}
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* ─── Loan-Grouped Excel Box-Grid Table (Expandable Accordion Format Matching /loans) ─── */}
      <div className={styles.boxGridContainer}>
        <table className={styles.excelTable}>
          <colgroup>
            <col style={{ width: '4%' }} />
            <col style={{ width: '21%' }} />
            <col style={{ width: '10%' }} />
            <col style={{ width: '12.5%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '9.5%' }} />
            <col style={{ width: '5%' }} />
          </colgroup>
          <thead>
            <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
              <th
                onClick={togglePageSelection}
                className={`${styles.excelTh} ${styles.excelThSortable} ${styles.excelCheckboxTh} cursor-pointer`}
                title={isAllPageSelected ? 'Deselect all visible cheques' : 'Select all visible cheques'}
              >
                <input
                  ref={selectAllCheckboxRef}
                  type="checkbox"
                  checked={isAllPageSelected}
                  onChange={togglePageSelection}
                  onClick={(e) => e.stopPropagation()}
                  aria-label="Select all cheques on page"
                  className={styles.excelCheckbox}
                />
              </th>
              <th
                onClick={() => handleSort('customerName')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'customerName' ? styles.excelThActive : ''
                } text-left cursor-pointer`}
              >
                <span className="inline-flex items-center gap-1">
                  <span>Borrower / Loan ID</span>
                  {renderSortIcon('customerName')}
                </span>
              </th>
              <th
                onClick={() => handleSort('paidAmount')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'paidAmount' ? styles.excelThActive : ''
                } text-right cursor-pointer`}
              >
                <span className="inline-flex items-center justify-end gap-1">
                  <span>Paid (₹)</span>
                  {renderSortIcon('paidAmount')}
                </span>
              </th>
              <th
                onClick={() => handleSort('totalAmount')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'totalAmount' ? styles.excelThActive : ''
                } text-right cursor-pointer`}
              >
                <span className="inline-flex items-center justify-end gap-1">
                  <span>Amount (₹)</span>
                  {renderSortIcon('totalAmount')}
                </span>
              </th>
              <th
                onClick={() => handleSort('chequesCount')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'chequesCount' ? styles.excelThActive : ''
                } text-center cursor-pointer`}
              >
                <span className="inline-flex items-center justify-center gap-1">
                  <span>Cheques</span>
                  {renderSortIcon('chequesCount')}
                </span>
              </th>
              <th className={`${styles.excelTh} text-center`}>
                Funded By (Split)
              </th>
              <th
                onClick={() => handleSort('nextDepositDate')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'nextDepositDate' ? styles.excelThActive : ''
                } text-center cursor-pointer`}
              >
                <span className="inline-flex items-center justify-center gap-1">
                  <span>Next Deposit</span>
                  {renderSortIcon('nextDepositDate')}
                </span>
              </th>
              <th
                onClick={() => handleSort('status')}
                className={`${styles.excelTh} ${styles.excelThSortable} ${
                  sortKey === 'status' ? styles.excelThActive : ''
                } text-center cursor-pointer`}
              >
                <span className="inline-flex items-center justify-center gap-1">
                  <span>Status</span>
                  {renderSortIcon('status')}
                </span>
              </th>
              <th className={`${styles.excelTh} text-center`}>
                View
              </th>
            </tr>
          </thead>

          <tbody>
            {groupedAndSortedLoans.length === 0 ? (
              <tr>
                <td colSpan={9} className={`${styles.excelTd} px-4 py-14 text-center`}>
                  <div className="max-w-md mx-auto space-y-1.5">
                    <p className={`${styles.headerTitle} text-sm font-bold`}>
                      {stats.totalCount === 0 ? 'No Loan EMI Cheques Found' : 'No Matching Loans / Cheques'}
                    </p>
                    <p className={`${styles.headerSub} text-xs`}>
                      {stats.totalCount === 0
                        ? 'Cheques appear here automatically whenever a Loan installment has Payment Mode set to Cheque.'
                        : 'Adjust your status, search, or deposit date range filter to view matching loans.'}
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              groupedAndSortedLoans.map((group) => {
                const isExpanded = expandedLoanKeys.has(group.loanKey);
                const groupIds = group.cheques.map((c) => c.id);
                const isGroupSelected = groupIds.length > 0 && groupIds.every((id) => liveSelectedIds.has(id));
                const isNextOverdue = Boolean(group.nextDepositIso) && group.nextDepositIso < todayIso;
                const isNextToday = Boolean(group.nextDepositIso) && group.nextDepositIso === todayIso;

                return (
                  <React.Fragment key={group.loanKey}>
                    {/* Parent Loan Row */}
                    <tr
                      onClick={() => toggleExpandLoan(group.loanKey)}
                      className={`${styles.excelRow} ${isGroupSelected ? styles.excelRowSelected : ''} cursor-pointer group`}
                    >
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleLoanGroupSelection(group);
                        }}
                        className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} cursor-pointer`}
                      >
                        <input
                          type="checkbox"
                          checked={isGroupSelected}
                          onChange={() => toggleLoanGroupSelection(group)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select all cheques for ${group.customerName}`}
                          className={styles.excelCheckbox}
                        />
                      </td>

                      <td className={styles.excelTd}>
                        <div className="flex items-start gap-2 min-w-0">
                          <span className="mt-0.5 text-slate-400 shrink-0">
                            {isExpanded ? (
                              <ChevronDown className="w-4 h-4 text-[#C5A059]" />
                            ) : (
                              <ChevronRight className="w-4 h-4 group-hover:text-[#C5A059]" />
                            )}
                          </span>
                          <div className="min-w-0 space-y-0.5">
                            <span className={`${styles.headerTitle} font-bold text-xs block break-words leading-snug group-hover:text-[#C5A059]`}>
                              {group.customerName}
                            </span>
                            <div className="flex items-center gap-1.5 flex-wrap text-[10px] font-mono">
                              {(() => {
                                const displayCode = getDisplayLoanCode(group.loanCodeNo, group.customerCodeNo);
                                return displayCode ? (
                                  <Link
                                    href={`/loans/${group.loanId}`}
                                    onClick={(e) => e.stopPropagation()}
                                    className={`${styles.codePill} px-1.5 py-0.5 rounded font-bold hover:underline`}
                                    title="Open loan schedule"
                                  >
                                    {displayCode}
                                  </Link>
                                ) : null;
                              })()}
                              {group.customerPlace && (
                                <span className={`${styles.headerSub} inline-flex items-center gap-0.5`}>
                                  <MapPin className="w-2.5 h-2.5" />
                                  <span>{group.customerPlace}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className={`${styles.excelTd} text-right font-mono`}>
                        <MoneyDisplay
                          amount={group.paidAmount}
                          size="sm"
                          amountClassName="text-emerald-500 font-bold block text-right text-xs"
                        />
                      </td>

                      <td className={`${styles.excelTd} text-right font-mono`}>
                        <MoneyDisplay
                          amount={group.totalAmount}
                          size="sm"
                          amountClassName={`${styles.headerTitle} font-bold block text-right text-xs`}
                        />
                        {group.remainingAmount === 0 ? (
                          <span className="text-[10px] block font-semibold text-emerald-500">
                            Settled ✓
                          </span>
                        ) : group.paidAmount > 0 ? (
                          <span className="text-[10px] block font-semibold text-rose-500">
                            ₹{group.remainingAmount.toLocaleString('en-IN')} due
                          </span>
                        ) : null}
                      </td>

                      <td className={`${styles.excelTd} text-center font-mono`}>
                        <span
                          title={`${group.cheques.length} total (${group.pendingCount} pending · ${group.depositedCount} deposited${group.missingChqCount > 0 ? ` · ${group.missingChqCount} missing Chq #` : ''})`}
                          className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 font-bold text-[11px] tabular-nums"
                        >
                          {group.cheques.length}
                        </span>
                      </td>

                      <td className={styles.excelTd}>
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {group.loanSplits.length > 0 ? (
                            group.loanSplits.map((sp, idx) => (
                              <CompanySplitBadge
                                key={sp.id || `${sp.companyCode}-${idx}`}
                                split={sp}
                                size="xs"
                              />
                            ))
                          ) : (
                            <span className={`${styles.headerSub} text-[10px] font-mono font-bold`}>—</span>
                          )}
                        </div>
                      </td>

                      <td className={`${styles.excelTd} text-center font-mono`}>
                        {group.nextDepositDate ? (
                          <div className="space-y-0.5">
                            <span className={`${styles.headerTitle} text-[11px] font-bold block whitespace-nowrap`}>
                              {group.nextDepositDate}
                            </span>
                            {isNextOverdue && (
                              <span className="text-[9.5px] font-bold text-rose-500 block">
                                Overdue
                              </span>
                            )}
                            {isNextToday && (
                              <span className="text-[9.5px] font-bold text-amber-500 block">
                                Due Today
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[11px] font-bold text-emerald-500">All Cleared</span>
                        )}
                      </td>

                      <td className={`${styles.excelTd} text-center`}>
                        <StatusPill status={group.groupStatus} size="xs" />
                      </td>

                      <td
                        className={`${styles.excelTd} text-center`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => toggleExpandLoan(group.loanKey)}
                          className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer mx-auto`}
                          title={isExpanded ? 'Collapse cheque schedule' : 'Expand cheque schedule'}
                          aria-label={isExpanded ? `Collapse cheques for ${group.customerName}` : `Expand cheques for ${group.customerName}`}
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </td>
                    </tr>

                    {/* Expanded Sub-Table: Individual EMI Cheques for This Loan */}
                    {isExpanded && (
                      <tr>
                        <td colSpan={9} className="p-0">
                          <div className={`${styles.subScheduleDrawer} px-3.5 py-3 sm:px-5 sm:py-4 space-y-2.5`}>
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <span className={`${styles.headerTitle} text-xs font-mono font-bold uppercase tracking-wider flex items-center gap-2`}>
                                <Landmark className="w-3.5 h-3.5 text-[#C5A059]" />
                                Loan Cheques Schedule ({group.cheques.length}{' '}
                                {group.cheques.length === 1 ? 'Cheque' : 'Cheques'})
                              </span>
                              <div className="flex items-center gap-2 flex-wrap">
                                {group.missingChqCount > 0 && (
                                  <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 border border-amber-500/30 font-bold">
                                    {group.missingChqCount} Missing Cheque # — Click to Enter
                                  </span>
                                )}
                                {group.loanId && (
                                  <Link
                                    href={`/loans/${group.loanId}`}
                                    className={`${styles.codePill} text-[10.5px] font-mono font-bold px-2.5 py-0.5 rounded-lg hover:underline`}
                                  >
                                    {(() => {
                                      const dc = getDisplayLoanCode(group.loanCodeNo, group.customerCodeNo);
                                      return dc ? `Open Loan · ${dc}` : 'Open Full Loan';
                                    })()}
                                  </Link>
                                )}
                              </div>
                            </div>

                            <div className={styles.subScheduleCard}>
                              <table className={`${styles.subScheduleTable} tabular-nums`}>
                                <thead>
                                  <tr className={styles.subScheduleHeadRow}>
                                    <th className={`${styles.subScheduleTh} w-9 text-center`}>Tick</th>
                                    <th className={`${styles.subScheduleTh} w-14 text-center`}>EMI</th>
                                    <th className={`${styles.subScheduleTh} text-left`}>Cheque No.</th>
                                    <th className={`${styles.subScheduleTh} text-right`}>Amount (₹)</th>
                                    <th className={`${styles.subScheduleTh} text-left`}>Deposit Date</th>
                                    <th className={`${styles.subScheduleTh} text-center`}>Status</th>
                                    <th className={`${styles.subScheduleTh} text-left`}>Company Splits</th>
                                    <th className={`${styles.subScheduleTh} text-left`}>Bank / Loan</th>
                                    <th className={`${styles.subScheduleTh} text-center`}>Actions</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {group.cheques.map((item) => {
                                    const isSelected = liveSelectedIds.has(item.id);
                                    const parsedDep = parseDateString(item.depositDate);
                                    const depIso = parsedDep ? toIsoDate(parsedDep) : item.depositDate;
                                    const isOverdue = item.status === 'Pending' && Boolean(depIso) && depIso < todayIso;
                                    const isDueToday = item.status === 'Pending' && Boolean(depIso) && depIso === todayIso;
                                    const hasChequeNo = Boolean(item.chequeNumber?.trim());
                                    const canDetach = item.status === 'Pending' && Number(item.paidAmount || 0) <= 0;

                                    // Derive per-EMI company split display (explicit EMI split or fallback from loan %)
                                    const emiSplitChips =
                                      Object.keys(item.companySplits || {}).length > 0
                                        ? Object.entries(item.companySplits || {}).map(([code, amt]) => ({
                                            code,
                                            amount: Number(amt || 0),
                                          }))
                                        : (item.loanSplits || []).map((sp) => ({
                                            code: sp.companyCode,
                                            amount: Math.round(
                                              (Number(item.emiAmount ?? item.amount ?? 0) * Number(sp.splitPercent || 0)) / 100
                                            ),
                                          }));

                                    return (
                                      <tr
                                        key={item.id}
                                        className={`${styles.subScheduleRow} ${
                                          item.status === 'Deposited' ? styles.subScheduleRowPaid : ''
                                        }`}
                                      >
                                        <td className={`${styles.subScheduleTd} text-center`}>
                                          <input
                                            type="checkbox"
                                            checked={isSelected}
                                            onChange={() => toggleRowSelection(item.id)}
                                            aria-label={`Select EMI #${item.seqNo} cheque`}
                                            className={styles.excelCheckbox}
                                          />
                                        </td>

                                        <td className={`${styles.subScheduleTd} text-center font-mono font-bold opacity-75`}>
                                          #{item.seqNo || '—'}
                                        </td>

                                        <td className={`${styles.subScheduleTd} whitespace-nowrap`}>
                                          {hasChequeNo ? (
                                            <button
                                              type="button"
                                              onClick={() => setEditingCheque(item)}
                                              className={`${styles.chqBadge} inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-mono font-bold cursor-pointer hover:brightness-110`}
                                              title="Click to edit Cheque Number or Deposit Date"
                                            >
                                              <Landmark className="w-3 h-3 shrink-0" />
                                              <span>#{item.chequeNumber}</span>
                                              {item.status === 'Pending' && <Edit3 className="w-2.5 h-2.5 opacity-65 ml-0.5" />}
                                            </button>
                                          ) : (
                                            <button
                                              type="button"
                                              onClick={() => setEditingCheque(item)}
                                              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-500 border border-amber-500/35 hover:bg-amber-500/25 cursor-pointer transition-colors"
                                              title="Click to enter missing Cheque Number"
                                            >
                                              <span>Missing Chq #</span>
                                              <Edit3 className="w-2.5 h-2.5" />
                                            </button>
                                          )}
                                        </td>

                                        <td className={`${styles.subScheduleTd} text-right font-mono whitespace-nowrap`}>
                                          <MoneyDisplay
                                            amount={item.amount}
                                            size="sm"
                                            amountClassName={`${styles.headerTitle} font-bold text-xs block text-right`}
                                          />
                                          {item.emiAmount != null && Number(item.paidAmount || 0) > 0 && item.status === 'Pending' && (
                                            <span className={`${styles.headerSub} text-[10px] block`}>
                                              of ₹{Number(item.emiAmount).toLocaleString('en-IN')}
                                            </span>
                                          )}
                                        </td>

                                        <td className={`${styles.subScheduleTd} font-mono whitespace-nowrap`}>
                                          <span className={`${styles.headerTitle} font-bold block`}>
                                            {item.depositDate ? formatDisplayDate(item.depositDate) : '—'}
                                          </span>
                                          {isOverdue && <span className="text-[10px] font-bold text-rose-500 block">Overdue</span>}
                                          {isDueToday && <span className="text-[10px] font-bold text-amber-500 block">Due Today</span>}
                                          {item.status === 'Pending' && item.followUpDate && (
                                            <span className="text-[10px] font-semibold text-amber-500 block">
                                              Follow-up: {formatDisplayDate(item.followUpDate)}
                                            </span>
                                          )}
                                        </td>

                                        <td className={`${styles.subScheduleTd} text-center whitespace-nowrap`}>
                                          <StatusPill
                                            status={
                                              item.status === 'Pending' && Number(item.paidAmount || 0) > 0
                                                ? 'Partial'
                                                : item.status
                                            }
                                            size="xs"
                                          />
                                        </td>

                                        <td className={styles.subScheduleTd}>
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            {emiSplitChips.length > 0 ? (
                                              emiSplitChips.map((chip) => (
                                                <span key={chip.code} className={styles.splitAmountChip}>
                                                  <span className={styles.splitCodeTag}>{chip.code}</span>
                                                  <span className={styles.splitAmountValue}>
                                                    ₹{chip.amount.toLocaleString('en-IN')}
                                                  </span>
                                                </span>
                                              ))
                                            ) : (
                                              <span className={`${styles.headerSub} text-[10px]`}>—</span>
                                            )}
                                          </div>
                                        </td>

                                        <td className={`${styles.subScheduleTd} font-mono whitespace-nowrap`}>
                                          {item.status === 'Deposited' ? (
                                            <div className="leading-tight">
                                              <span className={`${styles.headerTitle} text-[11px] font-bold block`}>
                                                {item.depositedAt ? formatDisplayDate(item.depositedAt) : 'Cleared'}
                                              </span>
                                              <span className="text-[10px] font-semibold text-emerald-500 block">
                                                {item.depositedBy?.name ? `Cleared · ${item.depositedBy.name}` : 'Cleared in Loan'}
                                              </span>
                                            </div>
                                          ) : (
                                            <span className={`${styles.headerSub} text-[10px]`}>
                                              {item.dueDate ? `Due: ${formatDisplayDate(item.dueDate)}` : 'Pending deposit'}
                                            </span>
                                          )}
                                        </td>

                                        <td className={`${styles.subScheduleTd} text-center whitespace-nowrap`}>
                                          <div className="inline-flex items-center justify-center gap-1">
                                            {item.status === 'Pending' && (
                                              <button
                                                type="button"
                                                onClick={() => setEditingCheque(item)}
                                                className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer btn-press`}
                                                title="Edit Cheque No. / Deposit Date"
                                                aria-label={`Edit cheque details for EMI #${item.seqNo}`}
                                              >
                                                <Edit3 className="w-3 h-3" />
                                              </button>
                                            )}
                                            {item.status === 'Pending' ? (
                                              <button
                                                type="button"
                                                disabled={!hasChequeNo}
                                                onClick={() => setDepositingCheques([item])}
                                                className={`${styles.depositBtn} px-2 py-1 rounded-md text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer btn-press disabled:opacity-40 disabled:cursor-not-allowed`}
                                                title={
                                                  hasChequeNo
                                                    ? 'Verify exact cheque amount & mark deposited in Loan'
                                                    : 'Click Edit or Missing Chq # first to enter the cheque number'
                                                }
                                              >
                                                <CheckCircle2 className="w-3 h-3" />
                                                <span>Deposit</span>
                                              </button>
                                            ) : (
                                              <span className={`${styles.depositedBadge} inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded-md`}>
                                                <CheckCircle2 className="w-3 h-3" />
                                                <span>Deposited</span>
                                              </span>
                                            )}
                                            {canDetach && (
                                              <button
                                                type="button"
                                                onClick={() => setDeletingCheque(item)}
                                                className={`${styles.deleteBtn} p-1 rounded-md cursor-pointer btn-press`}
                                                title="Detach cheque details from this pending EMI"
                                                aria-label={`Detach cheque from EMI #${item.seqNo}`}
                                              >
                                                <Trash2 className="w-3 h-3" />
                                              </button>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>

          <tfoot>
            <tr className={`${styles.excelFooterRow} text-xs font-mono font-bold`}>
              <td colSpan={2} className={`${styles.excelTd} text-left uppercase tracking-wider text-[11px]`}>
                TOTAL · {groupedAndSortedLoans.length} {groupedAndSortedLoans.length === 1 ? 'LOAN' : 'LOANS'}
              </td>
              <td className={`${styles.excelTd} text-right text-emerald-600 dark:text-emerald-300 tabular-nums`}>
                ₹{filteredMetrics.totalPaid.toLocaleString('en-IN')}
              </td>
              <td className={`${styles.excelTd} text-right tabular-nums`}>
                ₹{filteredMetrics.totalAmt.toLocaleString('en-IN')}
              </td>
              <td className={`${styles.excelTd} text-center tabular-nums`}>
                {filteredCheques.length}
              </td>
              <td colSpan={2} className={`${styles.excelTd} text-center text-amber-600 dark:text-amber-300 tabular-nums`}>
                Pending ({filteredMetrics.pendingCount}): ₹{filteredMetrics.pendingAmt.toLocaleString('en-IN')}
              </td>
              <td colSpan={2} className={`${styles.excelTd} text-right text-emerald-600 dark:text-emerald-300 tabular-nums`}>
                Deposited ({filteredMetrics.depositedCount}): ₹{filteredMetrics.depositedAmt.toLocaleString('en-IN')}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* ─── Edit Cheque Number & Deposit Date Modal ─── */}
      {editingCheque && (
        <EditChequeDetailsModal
          key={`edit-${editingCheque.id}`}
          isOpen={true}
          cheque={editingCheque}
          onClose={() => setEditingCheque(null)}
        />
      )}

      {/* ─── Deposit Confirmation Modal (Single or Multi-Ticked Batch) ─── */}
      {depositingCheques.length > 0 && (
        <DepositConfirmModal
          key={`deposit-${depositingCheques.map((c) => c.id).join('|')}`}
          isOpen={true}
          cheques={depositingCheques}
          onClose={() => setDepositingCheques([])}
          onSuccess={() => setSelectedIds(new Set())}
        />
      )}

      {/* ─── Detach Cheque Confirmation Modal ─── */}
      <ConfirmModal
        isOpen={!!deletingCheque}
        onClose={() => setDeletingCheque(null)}
        onConfirm={handleConfirmDelete}
        title="Remove Cheque from Pending EMI"
        itemName={
          deletingCheque
            ? `${deletingCheque.customerName} (${deletingCheque.chequeNumber ? `Cheque #${deletingCheque.chequeNumber}` : 'Pending Cheque'}${
                getDisplayLoanCode(deletingCheque.loanCodeNo, deletingCheque.customerCodeNo)
                  ? ` · ${getDisplayLoanCode(deletingCheque.loanCodeNo, deletingCheque.customerCodeNo)}`
                  : ''
              })`
            : undefined
        }
        itemAmount={deletingCheque?.amount}
        message="This clears the cheque number and deposit date from this pending loan EMI (keeping the EMI schedule intact)."
        confirmText="Remove Cheque"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
};
