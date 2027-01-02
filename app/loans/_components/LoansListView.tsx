'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import styles from './LoansListView.module.css';
import { useApp } from '@/lib/store';
import { Loan } from '@/lib/types';
import { isPaidStatus } from '@/lib/utils/statusMapping';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
import {
  CreditCard,
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  Trash2,
  Calendar,
  Edit3,
  CalendarDays,
  Filter,
  Banknote,
  TrendingUp,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Upload,
  Loader2,
} from 'lucide-react';
import { StatusPill } from '@/components/ui/StatusPill';
import { CompanySplitBadge } from '@/components/ui/CompanySplitBadge';
import { DateRangePicker, DateRangeValue, getCurrentMonthRange } from '@/components/ui/DateRangePicker';
import { FloatingPopover } from '@/components/ui/FloatingPopover';
import { getTodayIsoDate } from '@/components/ui/DatePicker';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { InlineOpeningBalanceEditor } from '@/components/ui/InlineOpeningBalanceEditor';
import {
  buildLoanExportFilename,
  exportLoansToExcel,
  exportLoansToPDF,
} from '@/lib/utils/exportLoansLedger';
import { getAuthorizedLoansForExport, requestLoanExportAccess } from '@/lib/exportAuthorization';

const NewLoanModal = dynamic(() => import('@/app/loans/_components/new-loan/NewLoanModal').then((module) => module.NewLoanModal));
const EditLoanExcelModal = dynamic(() => import('./EditLoanExcelModal').then((module) => module.EditLoanExcelModal));
const ImportLoansModal = dynamic(() => import('./ImportLoansModal').then((module) => module.ImportLoansModal));

function parseToDate(dStr: string | null | undefined): Date | null {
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
  const numericParts = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(trimmed);
  if (numericParts) {
    return new Date(Number(numericParts[3]), Number(numericParts[2]) - 1, Number(numericParts[1]));
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed;
}

function toDateKey(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;

  const parsed = parseToDate(trimmed);
  if (!parsed) return null;
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(parsed.getDate()).padStart(2, '0')}`;
}

function isDateInRange(value: string | null | undefined, startDate: string | null, endDate: string | null): boolean {
  const dateKey = toDateKey(value);
  return Boolean(dateKey && startDate && endDate && dateKey >= startDate && dateKey <= endDate);
}

const isPaidInstallment = isPaidStatus;

type SortField = 'customerName' | 'id' | 'startDate' | 'totalCollected' | 'interestAmount' | 'totalAmount' | 'openingBalance' | 'installmentCount' | 'fundedBy' | 'nextDueDate' | 'status';
type SortDirection = 'asc' | 'desc';

function getLoanClosingDebit(loan: Loan): number {
  const opening = Number(loan.openingBalance || 0) * (loan.openingBalanceType === 'CREDIT' ? -1 : 1);
  const scheduledBalance = loan.isOpeningBalanceOnly ? 0 : Number(loan.totalAmount || 0);
  return Math.max(0, opening + scheduledBalance - Number(loan.totalCollected || 0));
}

export function getDerivedLoanStatus(loan: Loan, todayIso = getTodayIsoDate()): 'Active' | 'Closed' | 'Overdue' | 'Pending' {
  const normSaved = String(loan.status || '').trim().toUpperCase();
  const insts = loan.installments || [];

  // 1. If all installments are paid or collected >= totalAmount, or status is Closed
  const isAllPaid =
    insts.length > 0 &&
    insts.every((i) =>
      isPaidInstallment(i.status)
    );
  const scheduledAmountSettled = (loan.totalCollected || 0) >= (loan.totalAmount || 0) && (loan.totalAmount || 0) > 0;
  const isFullyCollected = scheduledAmountSettled && getLoanClosingDebit(loan) <= 0;

  if ((isAllPaid && getLoanClosingDebit(loan) <= 0) || isFullyCollected || ['CLOSED', 'SETTLED'].includes(normSaved)) {
    return 'Closed';
  }

  // 2. If explicitly marked Overdue or has past-due unpaid installments
  const hasOverdueInst = insts.some((i) => {
    const isPaid = isPaidInstallment(i.status);
    return !isPaid && i.dueDate && i.dueDate < todayIso;
  });

  if (normSaved === 'OVERDUE' || hasOverdueInst) {
    return 'Overdue';
  }

  if (normSaved === 'PENDING' && (loan.totalCollected || 0) === 0) {
    return 'Pending';
  }

  return 'Active';
}

export const LoansListView: React.FC = () => {
  const router = useRouter();
  const {
    loans,
    companies,
    setSelectedLoanId,
    deleteLoan,
    updateLoanOpeningBalance,
    hasModulePermission,
    showToast,
    isLoading,
  } = useApp();

  // Modals & Multi-select delete state
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [exportFormatActive, setExportFormatActive] = useState<'excel' | 'pdf' | null>(null);
  const [selectedEditLoan, setSelectedEditLoan] = useState<Loan | null>(null);
  const [loanToDelete, setLoanToDelete] = useState<Loan | null>(null);
  const [selectedLoanIds, setSelectedLoanIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);

  // Filters state
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClients, setSelectedClients] = useState<Set<string>>(new Set());
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);
  const [clientSearchQuery, setClientSearchQuery] = useState('');
  const clientDropdownRef = useRef<HTMLButtonElement>(null);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Active' | 'Overdue' | 'Closed'>('ALL');
  
  // Date Range Filter
  const [dateRange, setDateRange] = useState<DateRangeValue>({
    startDate: null,
    endDate: null,
    presetLabel: 'all',
  });

  // Sorting state
  const [sortField, setSortField] = useState<SortField>('id');
  const [sortDirection, setSortDirection] = useState<SortDirection>('asc');

  // Accordion state - all collapsed by default
  const [expandedLoanIds, setExpandedLoanIds] = useState<Set<string>>(new Set());

  const derivedStatusById = useMemo(() => {
    const todayIso = getTodayIsoDate();
    return new Map(loans.map((loan) => [loan.id, getDerivedLoanStatus(loan, todayIso)]));
  }, [loans]);

  const toggleExpand = (id: string) => {
    setExpandedLoanIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => {
    setExpandedLoanIds(new Set(loans.map((l) => l.id)));
  };

  const handleCollapseAll = () => {
    setExpandedLoanIds(new Set());
  };

  // Distinct client list with loan counts
  const clientStats = useMemo(() => {
    const map = new Map<string, number>();
    loans.forEach((l) => {
      map.set(l.customerName, (map.get(l.customerName) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [loans]);

  const filteredClientStats = useMemo(() => {
    if (!clientSearchQuery.trim()) return clientStats;
    const q = clientSearchQuery.toLowerCase();
    return clientStats.filter((c) => c.name.toLowerCase().includes(q));
  }, [clientStats, clientSearchQuery]);

  const toggleClientSelection = (clientName: string) => {
    setSelectedClients((prev) => {
      const next = new Set(prev);
      if (next.has(clientName)) next.delete(clientName);
      else next.add(clientName);
      return next;
    });
  };

  const selectAllClients = () => {
    setSelectedClients(new Set(clientStats.map((c) => c.name)));
  };

  const clearAllClients = () => {
    setSelectedClients(new Set());
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Filtered and Sorted Loans (Strictly Flat: 1 Row = 1 Loan)
  const filteredAndSortedLoans = useMemo(() => {
    const startDateKey = dateRange.startDate;
    const endDateKey = dateRange.endDate;

    const filtered = loans.filter((loan) => {
      // 1. Status Filter (ALL, Active, Overdue, Closed)
      if (statusFilter !== 'ALL') {
        const effectiveStatus = derivedStatusById.get(loan.id) || 'Active';
        if (statusFilter === 'Active') {
          if (effectiveStatus !== 'Active' && effectiveStatus !== 'Pending') return false;
        } else if (effectiveStatus !== statusFilter) {
          return false;
        }
      }

      // 2. Multi-Select Client Filter
      if (selectedClients.size > 0 && !selectedClients.has(loan.customerName)) {
        return false;
      }

      // 3. Search query (name, code, id, place)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchClient = loan.customerName.toLowerCase().includes(q);
        const matchCode = loan.codeNo?.toLowerCase().includes(q) || false;
        const matchId = loan.id.toLowerCase().includes(q);
        const matchPlace = loan.place?.toLowerCase().includes(q) || false;
        if (!matchClient && !matchCode && !matchId && !matchPlace) return false;
      }

      // 4. Date Range Filter. A loan belongs to the range by its loan start date;
      // installment dates must not make every recurring schedule match.
      if (startDateKey && endDateKey) {
        const loanDateKey = toDateKey(loan.startDate);
        if (!loanDateKey || loanDateKey < startDateKey || loanDateKey > endDateKey) return false;
      }

      return true;
    });

    // Sort Loans
    return filtered.sort((a, b) => {
      let comparison = 0;
      switch (sortField) {
        case 'customerName':
          comparison = a.customerName.localeCompare(b.customerName);
          break;
        case 'id':
          comparison = a.id.localeCompare(b.id, undefined, { numeric: true });
          break;
        case 'startDate': {
          const timeA = parseToDate(a.startDate)?.getTime() || 0;
          const timeB = parseToDate(b.startDate)?.getTime() || 0;
          comparison = timeA - timeB;
          break;
        }
        case 'totalCollected': {
          const valA = a.totalCollected || 0;
          const valB = b.totalCollected || 0;
          comparison = valA - valB;
          break;
        }
        case 'interestAmount': {
          const valA = a.interestAmount || 0;
          const valB = b.interestAmount || 0;
          comparison = valA - valB;
          break;
        }
        case 'totalAmount':
          comparison = a.totalAmount - b.totalAmount;
          break;
        case 'openingBalance':
          comparison = (a.openingBalance || 0) - (b.openingBalance || 0);
          break;
        case 'installmentCount': {
          const countA = a.installments?.length || a.installmentCount || 0;
          const countB = b.installments?.length || b.installmentCount || 0;
          comparison = countA - countB;
          break;
        }
        case 'fundedBy': {
          const splitA = a.splits?.map((s) => s.companyCode || s.companyName || '').join(',') || '';
          const splitB = b.splits?.map((s) => s.companyCode || s.companyName || '').join(',') || '';
          comparison = splitA.localeCompare(splitB);
          break;
        }
        case 'nextDueDate': {
          const timeA = parseToDate(a.nextDueDate)?.getTime() || 0;
          const timeB = parseToDate(b.nextDueDate)?.getTime() || 0;
          comparison = timeA - timeB;
          break;
        }
        case 'status':
          comparison = a.status.localeCompare(b.status);
          break;
        default:
          comparison = 0;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [loans, derivedStatusById, statusFilter, selectedClients, searchQuery, dateRange.startDate, dateRange.endDate, sortField, sortDirection]);

  // Multi-select row helpers (synced dynamically to live loans list)
  const activeSelectedLoans = useMemo(
    () => loans.filter((loan) => selectedLoanIds.has(loan.id)),
    [loans, selectedLoanIds],
  );

  const visibleSelectedCount = useMemo(
    () => filteredAndSortedLoans.filter((loan) => selectedLoanIds.has(loan.id)).length,
    [filteredAndSortedLoans, selectedLoanIds],
  );

  const allVisibleSelected =
    filteredAndSortedLoans.length > 0 && visibleSelectedCount === filteredAndSortedLoans.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const selectedTotalAmount = useMemo(
    () => activeSelectedLoans.reduce((sum, loan) => sum + (loan.totalAmount || 0), 0),
    [activeSelectedLoans],
  );

  const toggleLoanSelection = (loanId: string) => {
    setSelectedLoanIds((prev) => {
      const next = new Set(prev);
      if (next.has(loanId)) next.delete(loanId);
      else next.add(loanId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredAndSortedLoans.map((loan) => loan.id);
    setSelectedLoanIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleConfirmBulkDelete = async () => {
    if (activeSelectedLoans.length === 0 || isBulkDeleting) return;
    setIsBulkDeleting(true);
    try {
      const remaining = new Set(selectedLoanIds);
      for (const loan of activeSelectedLoans) {
        const deleted = await deleteLoan(loan.id);
        if (deleted) {
          remaining.delete(loan.id);
        }
      }
      setSelectedLoanIds(remaining);
      setIsBulkDeleteOpen(false);
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const exportTargets =
    activeSelectedLoans.length > 0 ? activeSelectedLoans : filteredAndSortedLoans;

  const activeDateRangeLabel = dateRange.startDate
    ? `${dateRange.startDate} to ${dateRange.endDate || dateRange.startDate}`
    : 'All Dates';

  const handleExportLoans = async (format: 'excel' | 'pdf') => {
    if (exportFormatActive || exportTargets.length === 0) return;

    if (!hasModulePermission('loans', 'export')) {
      const result = await requestLoanExportAccess();
      showToast(
        result.success ? 'Access Request Submitted' : 'Access Request Failed',
        result.success
          ? 'Loan export access was sent to the Super Admin for approval.'
          : result.error,
        result.success ? 'info' : 'error'
      );
      return;
    }

    setExportFormatActive(format);
    try {
      const authorizedLoans = await getAuthorizedLoansForExport();
      if (!authorizedLoans) {
        showToast('Export Failed', 'Unable to fetch authorized loan ledger data.', 'error');
        return;
      }

      const targetIdSet = new Set(exportTargets.map((l) => l.id));
      const exportList = authorizedLoans.filter((loan) => targetIdSet.has(loan.id));
      if (exportList.length === 0) {
        showToast('Nothing to Export', 'No matching loans found for export.', 'warning');
        return;
      }

      const isSelectionExport = activeSelectedLoans.length > 0;
      const filenamePrefix = buildLoanExportFilename(exportList, isSelectionExport);
      const subtitleTag = isSelectionExport
        ? 'Selected Loans'
        : statusFilter !== 'ALL' || selectedClients.size > 0 || searchQuery.trim()
          ? 'Filtered Loans'
          : 'All Loans';

      if (format === 'excel') {
        await exportLoansToExcel(exportList, activeDateRangeLabel, filenamePrefix);
      } else {
        exportLoansToPDF(exportList, activeDateRangeLabel, filenamePrefix, subtitleTag);
      }

      showToast(
        format === 'excel' ? 'Excel Downloaded' : 'PDF Downloaded',
        `Saved ${filenamePrefix}.${format === 'excel' ? 'xlsx' : 'pdf'} (${exportList.length} ${exportList.length === 1 ? 'loan' : 'loans'}).`,
        'success'
      );
    } finally {
      setExportFormatActive(null);
    }
  };

  // Aggregate Metrics based on filtered view
  const totalPortfolioAmount = useMemo(
    () => filteredAndSortedLoans.reduce((sum, l) => sum + (l.totalAmount || 0), 0),
    [filteredAndSortedLoans]
  );
  const totalDisbursedAmount = useMemo(
    () => filteredAndSortedLoans.reduce((sum, l) => sum + (l.disbursedAmount || 0), 0),
    [filteredAndSortedLoans]
  );
  const loanInterestSplitById = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeLoanInterestSplit>>();
    filteredAndSortedLoans.forEach((l) => {
      map.set(
        l.id,
        computeLoanInterestSplit({
          totalAmount: l.totalAmount,
          disbursedAmount: l.disbursedAmount,
          interestAmount: l.interestAmount,
          splits: l.splits,
          companies,
        })
      );
    });
    return map;
  }, [filteredAndSortedLoans, companies]);

  const { totalInterestAmount, totalAsrInterestAmount, totalOutsideInterestAmount } = useMemo(() => {
    let total = 0;
    let asr = 0;
    let outside = 0;
    filteredAndSortedLoans.forEach((l) => {
      const loanInt = Math.max(0, Math.round(Number(l.interestAmount || 0)));
      total += loanInt;
      const split = loanInterestSplitById.get(l.id);
      if (split) {
        asr += split.asrInterest;
        outside += split.outsideInterest;
      }
    });
    return {
      totalInterestAmount: total,
      totalAsrInterestAmount: asr,
      totalOutsideInterestAmount: outside,
    };
  }, [filteredAndSortedLoans, loanInterestSplitById]);
  const totalCollectedAmount = useMemo(
    () => filteredAndSortedLoans.reduce((sum, l) => sum + (l.totalCollected || 0), 0),
    [filteredAndSortedLoans]
  );
  const totalOutstandingAmount = useMemo(
    () => filteredAndSortedLoans.reduce((sum, loan) => sum + getLoanClosingDebit(loan), 0),
    [filteredAndSortedLoans]
  );

  if (isLoading && (!loans || loans.length === 0)) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-28 bg-slate-200 rounded-2xl w-full" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-slate-200 rounded-2xl" />
          <div className="h-28 bg-slate-200 rounded-2xl" />
        </div>
        <div className="h-14 bg-slate-200 rounded-2xl w-full" />
        <div className="space-y-3">
          <div className="h-24 bg-slate-200 rounded-2xl w-full" />
          <div className="h-24 bg-slate-200 rounded-2xl w-full" />
          <div className="h-24 bg-slate-200 rounded-2xl w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-5 animate-in fade-in duration-200">
      {/* Top Header Card with Single-Line Actions */}
      <div className={`${styles.loansHeader} ${styles.loansHeroCard} p-4 sm:px-5 sm:py-4 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-4`}>
        <div className={styles.loansHeaderAccent} aria-hidden="true" />
        <div className="relative z-10 min-w-0 flex-1 pl-1.5">
          <div className="flex items-center gap-3">
            <div className={`w-10 h-10 rounded-xl ${styles.loansHeroIcon} flex items-center justify-center shrink-0`}>
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-slate-950 font-serif tracking-tight leading-snug">
                Client Loans &amp; Payment Schedules
              </h1>
              <p className="text-xs text-slate-600 font-medium mt-0.5 leading-snug">
                Manage borrower facilities, continuation imports, payment schedules, and partner company splits
              </p>
            </div>
          </div>
        </div>

        {/* Header Actions: Import Excel, Export Excel, Export PDF & New Loan */}
        <div className="relative z-10 shrink-0 w-full lg:w-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className={`${styles.importExcelBtn} px-3.5 py-2 text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
            title="Download template or import New Loans from Excel (.xlsx / .xls)"
          >
            <Upload className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span>Import Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleExportLoans('excel')}
            disabled={exportFormatActive !== null || exportTargets.length === 0}
            className={`${styles.exportExcelBtn} px-3.5 py-2 text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title={
              activeSelectedLoans.length > 0
                ? `Export ${activeSelectedLoans.length} selected loans to Excel (.xlsx)`
                : 'Export filtered loans to Excel (.xlsx)'
            }
          >
            {exportFormatActive === 'excel' ? (
              <Loader2 className="w-3.5 h-3.5 text-emerald-500 animate-spin shrink-0" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            )}
            <span>
              {exportFormatActive === 'excel'
                ? 'Exporting...'
                : activeSelectedLoans.length > 0
                  ? `Excel (${activeSelectedLoans.length})`
                  : 'Export Excel'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleExportLoans('pdf')}
            disabled={exportFormatActive !== null || exportTargets.length === 0}
            className={`${styles.exportPdfBtn} px-3.5 py-2 text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title={
              activeSelectedLoans.length > 0
                ? `Export ${activeSelectedLoans.length} selected loans to PDF (.pdf)`
                : 'Export filtered loans to PDF (.pdf)'
            }
          >
            {exportFormatActive === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 text-[#C5A059] animate-spin shrink-0" />
            ) : (
              <FileText className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
            )}
            <span>
              {exportFormatActive === 'pdf'
                ? 'Exporting...'
                : activeSelectedLoans.length > 0
                  ? `PDF (${activeSelectedLoans.length})`
                  : 'Export PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsWizardOpen(true)}
            className={`${styles.actionBtnPrimary} flex-1 sm:flex-none px-4 py-2 text-xs font-extrabold rounded-xl flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span>New Loan</span>
          </button>
        </div>
      </div>

      {/* 5 High-Impact KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5 sm:gap-3 items-stretch">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon} min-w-0`}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-[#701A35] uppercase tracking-wider font-mono truncate">
              {dateRange.startDate ? 'Filtered Loans' : 'Total Loan Amount'}
            </span>
            <div className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-[#701A35]/10 text-[#701A35] flex items-center justify-center">
              <CreditCard className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={totalPortfolioAmount}
              size="lg"
              amountClassName="text-[#701A35] font-black text-base sm:text-xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] sm:text-[11px] text-slate-600 font-medium leading-tight`}>
            Across <strong className="text-slate-800">{filteredAndSortedLoans.length}</strong> loan accounts
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiIndigo} min-w-0`}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-indigo-950 uppercase tracking-wider font-mono truncate">
              Principal Given
            </span>
            <div className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-indigo-100 text-indigo-700 flex items-center justify-center">
              <Banknote className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={totalDisbursedAmount}
              size="lg"
              amountClassName="text-indigo-950 font-black text-base sm:text-xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] sm:text-[11px] text-indigo-800 font-semibold leading-tight`}>
            Net capital deployed
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiAmber} min-w-0`}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider font-mono truncate">
              Interest Earnings
            </span>
            <div className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
              <TrendingUp className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2 min-w-0 flex-wrap">
            <MoneyDisplay
              amount={totalInterestAmount}
              size="lg"
              amountClassName="text-[#701A35] font-black text-base sm:text-xl leading-none tracking-tight"
            />
            <span className="text-[10px] font-mono font-bold text-amber-800/90 tabular-nums">
              {totalPortfolioAmount > 0 ? ((totalInterestAmount / totalPortfolioAmount) * 100).toFixed(1) : 0}% margin
            </span>
          </div>
          <div className={`${styles.kpiFooter} flex items-center justify-between gap-2 flex-wrap text-[10px] font-mono font-bold leading-tight`}>
            <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
              ASR: ₹{totalAsrInterestAmount.toLocaleString('en-IN')}
            </span>
            <span className="text-purple-700 dark:text-purple-300 tabular-nums">
              Outside: ₹{totalOutsideInterestAmount.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald} min-w-0`}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider font-mono truncate">
              Total Collected
            </span>
            <div className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
              <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={totalCollectedAmount}
              size="lg"
              amountClassName="text-emerald-700 font-black text-base sm:text-xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] sm:text-[11px] text-emerald-800 font-semibold leading-tight`}>
            {totalPortfolioAmount > 0 ? ((totalCollectedAmount / totalPortfolioAmount) * 100).toFixed(1) : 0}% recovery rate
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiRose} min-w-0 col-span-2 sm:col-span-2 lg:col-span-2 xl:col-span-1`}>
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[10px] font-bold text-rose-900 uppercase tracking-wider font-mono truncate">
              Total Balance Due
            </span>
            <div className="shrink-0 w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-rose-100 text-rose-700 flex items-center justify-center">
              <Clock className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline min-w-0">
            <MoneyDisplay
              amount={totalOutstandingAmount}
              size="lg"
              amountClassName="text-[#701A35] font-black text-base sm:text-xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] sm:text-[11px] text-rose-700 font-semibold leading-tight`}>
            Pending collection
          </div>
        </div>
      </div>

      {/* Filters Bar: Compact 2-Row Mobile / Balanced 3-Column Desktop Layout */}
      <div className={`${styles.loansSurface} relative z-30 p-2.5 sm:p-4 rounded-2xl space-y-2 sm:space-y-3`}>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2 sm:gap-3 items-end">
          {/* Multi-Select Client Filter Dropdown */}
          <div className="relative min-w-0 col-span-1">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono mb-1.5 block truncate">
              Filter by Client ({clientStats.length})
            </label>
            <button
              ref={clientDropdownRef}
              type="button"
              onClick={() => setIsClientDropdownOpen((prev) => !prev)}
              className="w-full h-9 bg-white border border-slate-300 hover:border-[#701A35] rounded-xl px-2.5 sm:px-3 text-xs text-slate-900 font-semibold flex items-center justify-between transition-colors cursor-pointer text-left shadow-2xs"
            >
              <div className="flex items-center gap-1.5 min-w-0">
                <Filter className="w-3.5 h-3.5 text-[#C5A059] shrink-0" />
                <span className="font-bold truncate">
                  {selectedClients.size === 0
                    ? 'All Clients'
                    : selectedClients.size === 1
                    ? Array.from(selectedClients)[0]
                    : `${selectedClients.size} Selected`}
                </span>
              </div>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 transition-transform ${isClientDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* Dropdown Menu */}
            {isClientDropdownOpen && (
              <FloatingPopover
                anchorRef={clientDropdownRef}
                open={isClientDropdownOpen}
                onClose={() => setIsClientDropdownOpen(false)}
                preferredSide="bottom"
                minWidth={300}
                className={`${styles.clientPopover} rounded-2xl p-2.5 space-y-2`}
              >
                {/* Search inside dropdown */}
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search clients..."
                    value={clientSearchQuery}
                    onChange={(e) => setClientSearchQuery(e.target.value)}
                    className={`${styles.clientSearchInput} w-full rounded-lg pl-8 pr-2.5 py-1.5 text-xs placeholder-slate-400 focus:outline-hidden`}
                    autoFocus
                  />
                </div>

                {/* Quick actions */}
                <div className="flex items-center justify-between gap-2 text-[11px] px-1 font-bold text-slate-500">
                  <button
                    type="button"
                    onClick={selectAllClients}
                    className="hover:text-[#C5A059] cursor-pointer transition-colors whitespace-nowrap"
                  >
                    Select All ({clientStats.length})
                  </button>
                  <button
                    type="button"
                    onClick={clearAllClients}
                    className="hover:text-rose-400 cursor-pointer transition-colors whitespace-nowrap"
                  >
                    Clear All
                  </button>
                </div>

                {/* Clients list */}
                <div className={`${styles.clientListScroll} max-h-36 overflow-y-auto space-y-0.5 pr-1.5`}>
                  {filteredClientStats.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400">
                      No clients found matching &quot;{clientSearchQuery}&quot;
                    </div>
                  ) : (
                    filteredClientStats.map(({ name, count }) => {
                      const isSelected = selectedClients.has(name);
                      return (
                        <div
                          key={name}
                          onClick={() => toggleClientSelection(name)}
                          className={`${styles.clientListRow} ${
                            isSelected ? styles.clientListRowSelected : ''
                          } px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-xs cursor-pointer`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleClientSelection(name)}
                              onClick={(e) => e.stopPropagation()}
                              className={`${styles.excelCheckbox} shrink-0`}
                            />
                            <span className="truncate">{name}</span>
                          </div>
                          <span className={`${styles.clientCountTag} text-[10px] font-mono px-1.5 py-0.5 rounded font-semibold shrink-0 whitespace-nowrap`}>
                            {count} loan{count > 1 ? 's' : ''}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Popover Footer */}
                <div className={`${styles.clientPopoverFooter} pt-2 flex items-center justify-between gap-2 text-[11px] font-mono`}>
                  <span className="text-slate-400 px-1 whitespace-nowrap">
                    {selectedClients.size === 0 ? 'All clients active' : `${selectedClients.size} selected`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsClientDropdownOpen(false)}
                    className={`${styles.actionBtnPrimary} px-3 py-1 rounded-lg text-[11px] font-bold cursor-pointer shrink-0`}
                  >
                    Done
                  </button>
                </div>
              </FloatingPopover>
            )}
          </div>

          {/* General Text Search */}
          <div className="relative min-w-0 col-span-2 md:col-span-1 order-first md:order-none">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono mb-1.5 block truncate">
              Search Code / Place / Loan ID
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search loan ID, code, city..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-9 bg-white border border-slate-300 hover:border-slate-400 rounded-xl pl-8.5 pr-3 text-xs text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-[#701A35] shadow-2xs font-medium"
              />
            </div>
          </div>

          {/* Date Range Picker */}
          <div className="min-w-0 col-span-1">
            <DateRangePicker
              value={dateRange}
              onChange={(newRange) => setDateRange(newRange)}
              className="w-full"
            />
          </div>
        </div>

        {/* Status Filter Tabs & Expand/Collapse Bar */}
        <div className="pt-2.5 sm:pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-mono text-slate-500">
              Showing <strong className="text-slate-700">{filteredAndSortedLoans.length}</strong> of{' '}
              <strong className="text-slate-700">{loans.length}</strong> loans
            </span>
            <div className="flex sm:hidden items-center gap-1.5">
              <button
                type="button"
                onClick={handleExpandAll}
                className={`${styles.actionBtnSecondary} px-2 py-1 text-[10px] font-bold font-mono rounded-lg cursor-pointer whitespace-nowrap`}
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={handleCollapseAll}
                className={`${styles.actionBtnSecondary} px-2 py-1 text-[10px] font-bold font-mono rounded-lg cursor-pointer whitespace-nowrap`}
              >
                Collapse All
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            <div className="grid grid-cols-4 sm:flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200 text-xs font-semibold w-full sm:w-auto">
              {(['ALL', 'Active', 'Overdue', 'Closed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2 sm:px-3 py-1 rounded-lg text-[11px] font-bold btn-press transition-all duration-120 cursor-pointer whitespace-nowrap text-center ${
                    statusFilter === st
                      ? 'bg-[#701A35] text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-950 hover:bg-slate-200/60'
                  }`}
                >
                  {st === 'ALL' ? 'ALL' : st}
                </button>
              ))}
            </div>

            <div className="hidden sm:flex items-center gap-1.5 border-l border-slate-200 pl-2">
              <button
                type="button"
                onClick={handleExpandAll}
                className={`${styles.actionBtnSecondary} px-2.5 py-1.5 text-[11px] font-bold font-mono rounded-lg cursor-pointer whitespace-nowrap`}
                title="Expand all loan schedules"
              >
                Expand All
              </button>
              <button
                type="button"
                onClick={handleCollapseAll}
                className={`${styles.actionBtnSecondary} px-2.5 py-1.5 text-[11px] font-bold font-mono rounded-lg cursor-pointer whitespace-nowrap`}
                title="Collapse all loan schedules"
              >
                Collapse All
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Selected Client Pill Chips & Active Filters Status Bar */}
      {(selectedClients.size > 0 || dateRange.startDate || searchQuery || statusFilter !== 'ALL') && (
        <div className="flex items-center gap-2 flex-wrap text-xs px-1">
          <span className="text-slate-600 font-bold">Active Filters:</span>

          {/* Selected Clients Pills */}
          {Array.from(selectedClients).map((clientName) => (
            <span
              key={clientName}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-100 border border-amber-300 text-amber-950 font-bold text-[11px] shadow-2xs"
            >
              <span>{clientName}</span>
              <button
                type="button"
                onClick={() => toggleClientSelection(clientName)}
                className="hover:text-rose-600 ml-0.5 text-xs font-bold cursor-pointer"
                title={`Remove ${clientName}`}
              >
                ×
              </button>
            </span>
          ))}

          {/* Date Range Pill */}
          {dateRange.startDate && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-300 text-[#701A35] font-mono text-[11px] font-bold shadow-2xs">
              <span>📅 {dateRange.startDate} – {dateRange.endDate}</span>
              <button
                type="button"
                onClick={() => setDateRange({ startDate: null, endDate: null, presetLabel: undefined })}
                className="hover:text-rose-600 ml-0.5 text-xs font-bold cursor-pointer"
                title="Remove date filter"
              >
                ×
              </button>
            </span>
          )}

          {/* Search text pill */}
          {searchQuery && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 font-mono text-[11px] font-bold shadow-2xs">
              <span>Search: &quot;{searchQuery}&quot;</span>
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="hover:text-rose-600 ml-0.5 text-xs font-bold cursor-pointer"
                title="Clear search query"
              >
                ×
              </button>
            </span>
          )}

          {/* Status pill */}
          {statusFilter !== 'ALL' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 text-[11px] font-bold shadow-2xs">
              <span>Status: {statusFilter}</span>
              <button
                type="button"
                onClick={() => setStatusFilter('ALL')}
                className="hover:text-rose-600 ml-0.5 text-xs font-bold cursor-pointer"
                title="Clear status filter"
              >
                ×
              </button>
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedClients(new Set());
              setDateRange({ startDate: null, endDate: null, presetLabel: undefined });
              setSearchQuery('');
              setStatusFilter('ALL');
            }}
            className="text-[11px] text-[#701A35] hover:underline font-bold ml-auto cursor-pointer"
          >
            Clear all filters (showing {filteredAndSortedLoans.length} of {loans.length} loans)
          </button>
        </div>
      )}

      {/* ─── Empty State (Visible on all devices when no loans match) ─── */}
      {filteredAndSortedLoans.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-10 md:p-14 text-center space-y-4 max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto text-[#701A35] shadow-xs">
            <CalendarDays className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-serif">
              No Loans Found
            </h3>
            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
              {dateRange.startDate ? (
                <>
                  No loans match the selected date range (
                  <span className="font-mono font-bold text-slate-800">
                    {dateRange.startDate} to {dateRange.endDate}
                  </span>
                  ) or active filters.
                </>
              ) : (
                'No loans match the current search or filters.'
              )}
            </p>
          </div>

          {/* Quick Action Buttons */}
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setSelectedClients(new Set());
                setDateRange({
                  startDate: null,
                  endDate: null,
                  presetLabel: undefined,
                });
                setSearchQuery('');
                setStatusFilter('ALL');
              }}
              className="px-4 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer"
            >
              Reset All Filters
            </button>

            <button
              type="button"
              onClick={() => {
                const current = getCurrentMonthRange();
                setDateRange({
                  startDate: current.startIso,
                  endDate: current.endIso,
                  presetLabel: 'curr_month',
                });
              }}
              className="px-4 py-2 bg-[#701A35] hover:bg-[#5C142B] text-white text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span>Show Current Month</span>
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Bulk Selection Action Bar */}
          {activeSelectedLoans.length > 0 && (
            <div className={`${styles.bulkSelectionBar} animate-in fade-in duration-150`}>
              <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                <span className="inline-flex items-center px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-lg bg-[#701A35] text-[#EED8A1] font-mono font-bold text-[10px] sm:text-[11px] shadow-2xs shrink-0 whitespace-nowrap">
                  {activeSelectedLoans.length}{' '}
                  <span className="hidden sm:inline ml-1">
                    {activeSelectedLoans.length === 1 ? 'loan' : 'loans'}
                  </span>{' '}
                  selected
                </span>
                <span className="font-mono text-[10px] sm:text-[11px] text-slate-600 font-semibold truncate">
                  <span className="hidden sm:inline">Total: </span>
                  <strong className="text-slate-900 tabular-nums">₹{selectedTotalAmount.toLocaleString('en-IN')}</strong>
                </span>
              </div>
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedLoanIds(new Set())}
                  className={`${styles.actionBtnSecondary} px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold cursor-pointer whitespace-nowrap`}
                >
                  <span className="sm:hidden">Clear</span>
                  <span className="hidden sm:inline">Clear Selection</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkDeleteOpen(true)}
                  className={`${styles.bulkDeleteBtn} px-2.5 sm:px-3.5 py-1 sm:py-1.5 rounded-lg text-[10px] sm:text-[11px] font-bold inline-flex items-center gap-1 sm:gap-1.5 cursor-pointer whitespace-nowrap`}
                >
                  <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                  <span className="sm:hidden">Delete ({activeSelectedLoans.length})</span>
                  <span className="hidden sm:inline">Delete Selected ({activeSelectedLoans.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* ─── Unified Excel Box Grid Table (Full Desktop Format; Side-Scrolls Only Within Table Below xl) ─── */}
          <div className={styles.boxGridContainer}>
            <table className={styles.excelTable}>
              <colgroup>
                <col style={{ width: '3.5%' }} />
                <col style={{ width: '16.5%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '8%' }} />
                <col style={{ width: '4.5%' }} />
                <col style={{ width: '15.5%' }} />
                <col style={{ width: '7.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '8%' }} />
              </colgroup>
              <thead>
                <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
                  <th
                    onClick={toggleSelectAllVisible}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${styles.excelCheckboxTh} cursor-pointer`}
                    title={allVisibleSelected ? 'Deselect all visible loans' : 'Select all visible loans'}
                  >
                    <input
                      ref={selectAllCheckboxRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={allVisibleSelected ? 'Deselect all visible loans' : 'Select all visible loans'}
                      className={styles.excelCheckbox}
                    />
                  </th>
                  <th
                    onClick={() => handleSort('customerName')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-left cursor-pointer leading-tight`}
                    title="Sort by Borrower Name"
                  >
                    Borrower / Loan ID
                  </th>
                  <th
                    onClick={() => handleSort('totalCollected')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-right cursor-pointer leading-tight`}
                    title="Sort by Amount Paid"
                  >
                    Paid (₹)
                  </th>
                  <th
                    onClick={() => handleSort('interestAmount')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-right cursor-pointer leading-tight`}
                    title="Sort by Upfront Interest (ASR & Outside Split)"
                  >
                    Interest (₹)
                  </th>
                  <th
                    onClick={() => handleSort('totalAmount')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-right cursor-pointer leading-tight`}
                    title="Sort by Loan Amount"
                  >
                    Loan Amount (₹)
                  </th>
                  <th
                    onClick={() => handleSort('openingBalance')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-right cursor-pointer leading-tight`}
                    title="Sort by Opening Balance"
                  >
                    Opening Balance
                  </th>
                  <th
                    onClick={() => handleSort('installmentCount')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-center cursor-pointer leading-tight`}
                    title="Sort by Installment Count"
                  >
                    EMIs
                  </th>
                  <th
                    onClick={() => handleSort('fundedBy')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-center cursor-pointer leading-tight`}
                    title="Sort by Funding Entities"
                  >
                    Funded By
                  </th>
                  <th
                    onClick={() => handleSort('nextDueDate')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-center cursor-pointer leading-tight`}
                    title="Sort by Next Due Date"
                  >
                    Next Due
                  </th>
                  <th
                    onClick={() => handleSort('status')}
                    className={`${styles.excelTh} ${styles.excelThSortable} text-center cursor-pointer leading-tight`}
                    title="Sort by Loan Status"
                  >
                    Status
                  </th>
                  <th className={`${styles.excelTh} text-center leading-tight`}>
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredAndSortedLoans.map((loan) => {
                  const isExpanded = expandedLoanIds.has(loan.id);
                  const hasDateFilter = Boolean(dateRange.startDate && dateRange.endDate);
                  const inRangeCount = hasDateFilter
                    ? (loan.installments || []).filter((inst) => {
                        return (
                          isDateInRange(inst.dueDate, dateRange.startDate, dateRange.endDate) ||
                          isDateInRange(inst.recdDate, dateRange.startDate, dateRange.endDate)
                        );
                      }).length
                    : 0;
                  const closingDue = getLoanClosingDebit(loan);
                  const isLoanPaid = isPaidStatus(loan.status) || closingDue <= 0;
                  const isSelected = selectedLoanIds.has(loan.id);

                  return (
                    <React.Fragment key={loan.id}>
                      <tr
                        onClick={() => toggleExpand(loan.id)}
                        className={`${styles.excelRow} ${
                          isSelected
                            ? styles.excelRowSelected
                            : isLoanPaid
                            ? styles.excelRowPaid
                            : isExpanded
                            ? styles.excelRowExpanded
                            : ''
                        } cursor-pointer select-none`}
                      >
                        {/* Cell 0: Selection Checkbox */}
                        <td
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLoanSelection(loan.id);
                          }}
                          className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} cursor-pointer`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleLoanSelection(loan.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Select ${loan.customerName} (${loan.codeNo || loan.id})`}
                            className={styles.excelCheckbox}
                          />
                        </td>

                        {/* Cell 1: Borrower & Loan ID */}
                        <td className={styles.excelTd}>
                          <div className="flex items-start gap-1.5 min-w-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleExpand(loan.id);
                              }}
                              aria-label={isExpanded ? 'Collapse loan schedule' : 'Expand loan schedule'}
                              className="p-0.5 mt-0.5 rounded-md text-slate-400 hover:text-slate-800 hover:bg-slate-100 shrink-0 cursor-pointer transition-colors"
                            >
                              <ChevronRight
                                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                                  isExpanded ? 'rotate-90 text-[#C5A059]' : 'text-slate-400'
                                }`}
                              />
                            </button>
                            <div className="min-w-0 flex-1">
                              <span className="font-bold text-slate-950 text-xs block leading-snug break-words">
                                {loan.customerName}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                <span className="font-mono text-[10px] bg-[#701A35]/12 text-[#701A35] border border-[#701A35]/30 px-1.5 py-0.5 rounded font-bold leading-none">
                                  {loan.codeNo || loan.id}
                                </span>
                                <span className="text-[10px] text-slate-500 font-semibold uppercase tracking-wide">
                                  {loan.place || 'CHENNAI'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Cell 2: Paid Amount */}
                        <td className={`${styles.excelTd} text-right font-mono`}>
                          {(loan.totalCollected || 0) > 0 ? (
                            <div>
                              <MoneyDisplay
                                amount={loan.totalCollected || 0}
                                size="xs"
                                amountClassName={`font-bold text-xs block text-right ${
                                  closingDue <= 0 ? 'text-emerald-700 font-extrabold' : 'text-slate-900'
                                }`}
                              />
                              {loan.disbursedAmount != null && loan.disbursedAmount > 0 && (
                                <span className="text-[9px] text-slate-500 font-semibold block mt-0.5">
                                  Disb: ₹{loan.disbursedAmount.toLocaleString('en-IN')}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 font-mono text-xs font-bold">—</span>
                          )}
                        </td>

                        {/* Cell 3: Interest Amount + Dynamic ASR vs Outside Ownership Breakdown */}
                        <td className={`${styles.excelTd} text-right font-mono`}>
                          {loan.interestAmount != null && loan.interestAmount > 0 ? (
                            (() => {
                              const splitInfo = loanInterestSplitById.get(loan.id);
                              return (
                                <div className="flex flex-col items-end gap-0.5 min-w-0">
                                  <span className="inline-block px-1.5 py-0.5 rounded-md bg-amber-100/90 text-amber-950 border border-amber-300/80 font-mono text-[11px] font-bold">
                                    ₹{loan.interestAmount.toLocaleString('en-IN')}
                                  </span>
                                  {splitInfo && splitInfo.ownershipKind === 'MIXED' ? (
                                    <div className="flex flex-col items-end text-[9px] font-bold tabular-nums leading-tight">
                                      <span className="text-emerald-700 dark:text-emerald-300">
                                        ASR ₹{splitInfo.asrInterest.toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-purple-700 dark:text-purple-300">
                                        Out ₹{splitInfo.outsideInterest.toLocaleString('en-IN')}
                                      </span>
                                    </div>
                                  ) : splitInfo && splitInfo.ownershipKind === 'OUTSIDE' ? (
                                    <span className="text-[9.5px] font-bold text-purple-700 dark:text-purple-300 leading-tight">
                                      Outside
                                    </span>
                                  ) : splitInfo && splitInfo.ownershipKind === 'ASR' ? (
                                    <span className="text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 leading-tight">
                                      ASR Own
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })()
                          ) : (
                            <span className="text-slate-400 font-mono text-xs font-bold">—</span>
                          )}
                        </td>

                        {/* Cell 4: Loan Amount */}
                        <td className={`${styles.excelTd} text-right font-mono`}>
                          <MoneyDisplay
                            amount={loan.totalAmount}
                            size="xs"
                            amountClassName="font-extrabold text-slate-950 text-xs block text-right"
                          />
                          {closingDue <= 0 ? (
                            <span className="text-[9px] text-emerald-700 font-bold block mt-0.5">
                              Fully Settled
                            </span>
                          ) : (loan.totalCollected || 0) > 0 && closingDue !== loan.totalAmount ? (
                            <span className="text-[9px] text-slate-500 font-semibold block mt-0.5">
                              ₹{closingDue.toLocaleString('en-IN')} due
                            </span>
                          ) : null}
                        </td>

                        {/* Cell 5: Opening Balance */}
                        <td
                          onClick={(e) => e.stopPropagation()}
                          className={`${styles.excelTd} ${styles.openingBalCell} text-right font-mono`}
                        >
                          <InlineOpeningBalanceEditor
                            amount={loan.openingBalance}
                            type={loan.openingBalanceType}
                            onSave={async (amount, type) => {
                              await updateLoanOpeningBalance(loan.id, amount, type);
                            }}
                            compact
                          />
                        </td>

                        {/* Cell 6: EMIs */}
                        <td className={`${styles.excelTd} text-center font-mono text-xs`}>
                          <span className="inline-flex items-center justify-center min-w-[26px] px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold text-[11px]">
                            {loan.installmentCount || loan.installments?.length || 0}
                          </span>
                          {hasDateFilter && inRangeCount > 0 && (
                            <span className="block text-[9px] text-amber-800 font-bold mt-0.5">
                              {inRangeCount} in range
                            </span>
                          )}
                        </td>

                        {/* Cell 7: Funded By */}
                        <td className={`${styles.excelTd}`}>
                          <div className="flex items-center justify-center gap-1 flex-wrap">
                            {loan.splits && loan.splits.length > 0 ? (
                              loan.splits.map((sp) => (
                                <CompanySplitBadge key={sp.id} split={sp} size="sm" />
                              ))
                            ) : (
                              <span className="text-[10px] text-slate-500 font-mono font-bold">ASR GROUP</span>
                            )}
                          </div>
                        </td>

                        {/* Cell 8: Next Due Date */}
                        <td className={`${styles.excelTd} text-center font-mono text-[11px]`}>
                          <span className="text-slate-900 font-bold whitespace-nowrap">
                            {loan.nextDueDate || '—'}
                          </span>
                        </td>

                        {/* Cell 9: Status */}
                        <td className={`${styles.excelTd} px-1.5! text-center`}>
                          <StatusPill status={derivedStatusById.get(loan.id) || 'Active'} size="xs" />
                        </td>

                        {/* Cell 10: Actions */}
                        <td className={`${styles.excelTd} text-center`}>
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEditLoan(loan);
                              }}
                              className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer`}
                              title="Edit Loan Schedule"
                              aria-label={`Edit ${loan.customerName} schedule`}
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLoanToDelete(loan);
                              }}
                              className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                              title="Delete Loan"
                              aria-label={`Delete ${loan.customerName}`}
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                      </tr>

                      {/* Accordion Expanded Sub-Table: Installments / EMIs */}
                      {isExpanded && (
                        <tr>
                          <td colSpan={11} className="p-0">
                            <div className={`${styles.subScheduleDrawer} px-4 py-3.5 sm:px-5 sm:py-4 space-y-3`}>
                              <div className="flex items-center justify-between flex-wrap gap-2">
                                <span className="text-xs font-mono font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
                                  <Calendar className="w-3.5 h-3.5 text-[#701A35]" />
                                  Payment Schedule ({loan.installments.length} EMIs)
                                </span>
                                <div className="flex items-center gap-2">
                                  {hasDateFilter && (
                                    <span className="text-[11px] font-mono text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded-lg font-bold">
                                      Range: {dateRange.startDate} to {dateRange.endDate}
                                    </span>
                                  )}
                                  <span className="text-xs font-mono text-slate-700 bg-white px-2.5 py-1 rounded-lg border border-slate-300 font-semibold">
                                    Loan ID: <strong className="text-[#701A35]">{loan.codeNo || loan.id}</strong>
                                  </span>
                                </div>
                              </div>

                              <div className={styles.subScheduleCard}>
                                <table className={styles.subScheduleTable}>
                                  <thead>
                                    <tr className={styles.subScheduleHeadRow}>
                                      <th className={`${styles.subScheduleTh} text-center w-12`}>#</th>
                                      <th className={`${styles.subScheduleTh} text-left`}>Due Date</th>
                                      <th className={`${styles.subScheduleTh} text-right`}>Amount Due (₹)</th>
                                      <th className={`${styles.subScheduleTh} text-center`}>Status</th>
                                      <th className={`${styles.subScheduleTh} text-center`}>Payment Date</th>
                                      <th className={`${styles.subScheduleTh} text-left`}>Company Splits</th>
                                      <th className={`${styles.subScheduleTh} text-center`}>Cheque / Deposit</th>
                                      <th className={`${styles.subScheduleTh} text-center`}>Notes</th>
                                      <th className={`${styles.subScheduleTh} text-center`}>Action</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {loan.installments.map((inst) => {
                                      const isPaid = isPaidInstallment(inst.status);
                                      const isInRange =
                                        isDateInRange(inst.dueDate, dateRange.startDate, dateRange.endDate) ||
                                        isDateInRange(inst.recdDate, dateRange.startDate, dateRange.endDate);
                                      const chequeDeposit =
                                        inst.depName && inst.chqNo
                                          ? `${inst.depName} · #${inst.chqNo}`
                                          : inst.depName || (inst.chqNo ? `#${inst.chqNo}` : '');

                                      return (
                                        <tr
                                          key={inst.id}
                                          className={`${styles.subScheduleRow} ${
                                            isInRange
                                              ? `${styles.subScheduleRowRange} font-bold text-amber-950`
                                              : inst.isMismatch
                                              ? styles.subScheduleRowMismatch
                                              : isPaid
                                              ? styles.subScheduleRowPaid
                                              : ''
                                          }`}
                                        >
                                          <td className={`${styles.subScheduleTd} text-center font-bold text-slate-500`}>
                                            #{inst.seqNo}
                                          </td>
                                          <td className={`${styles.subScheduleTd} text-slate-900 font-bold whitespace-nowrap`}>
                                            <div className="flex items-center gap-1.5">
                                              <span className="tabular-nums">{inst.dueDate}</span>
                                              {isInRange && (
                                                <span className="text-[9px] bg-amber-200 text-amber-950 px-1.5 py-0.2 rounded font-bold border border-amber-400">
                                                  IN RANGE
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className={`${styles.subScheduleTd} text-right whitespace-nowrap`}>
                                            <MoneyDisplay
                                              amount={inst.amountDue}
                                              size="sm"
                                              amountClassName={`font-bold tabular-nums block text-right ${isPaid ? 'text-emerald-800' : 'text-slate-950'}`}
                                            />
                                          </td>
                                          <td className={`${styles.subScheduleTd} text-center whitespace-nowrap`}>
                                            <StatusPill status={inst.status} size="sm" />
                                          </td>
                                          <td className={`${styles.subScheduleTd} text-center text-slate-700 font-semibold whitespace-nowrap tabular-nums`}>
                                            {inst.recdDate || '—'}
                                          </td>
                                          <td className={styles.subScheduleTd}>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                              {Object.entries(inst.companySplits || {}).map(([code, amt]) => {
                                                const splitAmount = Number(amt);
                                                return (
                                                  <span
                                                    key={code}
                                                    className={styles.splitAmountChip}
                                                    data-amount-words="true"
                                                    data-amount-words-value={String(splitAmount)}
                                                  >
                                                    <span className={styles.splitCodeTag}>{code}</span>
                                                    <MoneyDisplay
                                                      amount={splitAmount}
                                                      size="custom"
                                                      amountClassName={styles.splitAmountValue}
                                                    />
                                                  </span>
                                                );
                                              })}
                                            </div>
                                          </td>
                                          <td className={`${styles.subScheduleTd} ${chequeDeposit ? 'text-left' : 'text-center'} text-slate-700 font-semibold whitespace-nowrap`}>
                                            {chequeDeposit || '—'}
                                          </td>
                                          <td className={`${styles.subScheduleTd} ${inst.remarks ? 'text-left' : 'text-center'} text-slate-500`}>
                                            {inst.remarks || '—'}
                                          </td>
                                          <td className={`${styles.subScheduleTd} text-center whitespace-nowrap`}>
                                            <button
                                              type="button"
                                              onClick={() => setSelectedEditLoan(loan)}
                                              className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer mx-auto`}
                                              title={`Edit EMI #${inst.seqNo} in Spreadsheet`}
                                              aria-label={`Edit EMI #${inst.seqNo} for ${loan.customerName}`}
                                            >
                                              <Edit3 className="w-3 h-3" />
                                            </button>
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
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Guided 5-Step Loan Creation Modal */}
      <NewLoanModal
        isOpen={isWizardOpen}
        onClose={() => setIsWizardOpen(false)}
      />

      {/* New-Loan-Aligned Excel Import & Template Modal */}
      <ImportLoansModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* Excel-Style Loan Spreadsheet Editor Modal */}
      <EditLoanExcelModal
        isOpen={!!selectedEditLoan}
        onClose={() => setSelectedEditLoan(null)}
        loan={selectedEditLoan}
      />

      {/* Custom Application Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!loanToDelete}
        onClose={() => setLoanToDelete(null)}
        onConfirm={async () => {
          if (loanToDelete) {
            const deleted = await deleteLoan(loanToDelete.id);
            if (deleted) {
              setSelectedLoanIds((prev) => {
                const next = new Set(prev);
                next.delete(loanToDelete.id);
                return next;
              });
            }
            setLoanToDelete(null);
          }
        }}
        title="Delete Loan"
        message={`Please confirm permanent deletion of loan ${loanToDelete?.codeNo || loanToDelete?.id} for ${loanToDelete?.customerName}.`}
        itemName={loanToDelete?.customerName}
        itemCode={loanToDelete?.id}
        itemAmount={loanToDelete?.totalAmount}
        confirmText="Delete Loan"
        variant="danger"
      />

      {/* Bulk Selected Loans Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isBulkDeleteOpen}
        onClose={() => {
          if (!isBulkDeleting) setIsBulkDeleteOpen(false);
        }}
        onConfirm={handleConfirmBulkDelete}
        isLoading={isBulkDeleting}
        title="Delete Selected Loans"
        message={`Please confirm permanent deletion of ${activeSelectedLoans.length} selected ${activeSelectedLoans.length === 1 ? 'loan' : 'loans'}. This action cannot be undone.`}
        itemName={`${activeSelectedLoans.length} Selected Loan${activeSelectedLoans.length === 1 ? '' : 's'}`}
        itemCode={activeSelectedLoans.slice(0, 4).map((l) => l.codeNo || l.id).join(', ') + (activeSelectedLoans.length > 4 ? ` +${activeSelectedLoans.length - 4} more` : '')}
        itemAmount={selectedTotalAmount}
        confirmText={`Delete ${activeSelectedLoans.length} Loan${activeSelectedLoans.length === 1 ? '' : 's'}`}
        variant="danger"
      />
    </div>
  );
};
