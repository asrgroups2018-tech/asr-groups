'use client';

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/store';
import { Customer, Loan } from '@/lib/types';
import {
  Users,
  Plus,
  Edit3,
  MapPin,
  Trash2,
  Search,
  X,
  FileSpreadsheet,
  FileText,
  Wallet,
  FileCheck2,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Loader2,
  Upload,
} from 'lucide-react';
import { AddCustomerModal } from './AddCustomerModal';
import { ImportCustomersModal } from './ImportCustomersModal';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { StatusPill } from '@/components/ui/StatusPill';
import {
  buildCustomerExportFilename,
  CustomerExcelExportRow,
  CustomerInstallmentExport,
  CustomerLoanExport,
  exportCustomersToExcel,
  exportCustomersToPDF,
} from '@/lib/exportUtils';
import {
  getInstallmentPaidAmount,
  isBounceStatus,
  isPaidStatus,
  isPartialStatus,
} from '@/lib/utils/statusMapping';
import { formatCustomerPhone } from './customerFields';
import { getDerivedLoanStatus } from '@/app/loans/_components/LoansListView';
import styles from './CustomersListView.module.css';

interface CustomerCompanySplitSummary {
  code: string;
  percent: number;
  amount: number;
}

function computeLoanPaidAndBalance(loan: Loan) {
  const total = Number(loan.totalAmount || 0) || (loan.isOpeningBalanceOnly ? Number(loan.openingBalance || 0) : 0);
  const insts = loan.installments || [];
  const paid = insts.length > 0
    ? insts.reduce((sum, inst) => sum + Math.min(Number(inst.amountDue || 0), Math.max(0, getInstallmentPaidAmount(inst))), 0)
    : (isPaidStatus(loan.status) ? total : Math.min(total, Math.max(0, Number(loan.totalCollected || 0))));
  const balance = Math.max(0, total - paid);
  return { total, paid, balance };
}

type CustomerSortKey = 'name' | 'place' | 'totalBorrowed' | 'closingBalance' | 'activeLoansCount' | 'customerStatus';
type CustomerFilterMode = 'ALL' | 'WITH_ACTIVE' | 'OVERDUE' | 'CLOSED' | 'CLOSING_DUE';

function getInitials(name: string): string {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CU';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function matchCustomerLoan(loan: Loan, customer: Customer): boolean {
  const cid = String(customer.id || '').trim().toLowerCase();
  const cCode = String(customer.codeNo || '').trim().toLowerCase();
  const lCid = String(loan.customerId || '').trim().toLowerCase();
  return Boolean(lCid) && (lCid === cid || (Boolean(cCode) && lCid === cCode));
}

export const CustomersListView: React.FC = () => {
  const router = useRouter();
  const {
    customers,
    deleteCustomer,
    loans,
    isLoading,
    showToast,
  } = useApp();

  const [fallbackLoans, setFallbackLoans] = useState<Loan[]>([]);
  const effectiveLoans = useMemo(
    () => (loans.length > 0 ? loans : fallbackLoans),
    [loans, fallbackLoans]
  );

  // If the customer list shows active/borrowed loan metrics while context loans are empty,
  // hydrate customer loans directly so tables and PDF/Excel exports never show 0 loans.
  useEffect(() => {
    if (loans.length > 0 || fallbackLoans.length > 0 || customers.length === 0) return;
    const anyCustomerHasLoans = customers.some(
      (c) => (c.activeLoansCount || 0) > 0 || (c.totalBorrowed || 0) > 0
    );
    if (!anyCustomerHasLoans) return;

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/customers?withLoans=1', { cache: 'no-store' });
        if (res.ok) {
          const json = await res.json();
          if (!cancelled && json.success && Array.isArray(json.loans) && json.loans.length > 0) {
            setFallbackLoans(json.loans);
            return;
          }
        }
        const loansRes = await fetch('/api/loans', { cache: 'no-store' });
        if (loansRes.ok) {
          const loansJson = await loansRes.json();
          if (!cancelled && loansJson.success && Array.isArray(loansJson.data) && loansJson.data.length > 0) {
            setFallbackLoans(loansJson.data);
          }
        }
      } catch {
        // Non-fatal fallback; export will retry live fetch on demand
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [customers, loans.length, fallbackLoans.length]);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [customerToDelete, setCustomerToDelete] = useState<Customer | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [exportFormatActive, setExportFormatActive] = useState<'excel' | 'pdf' | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [placeFilter, setPlaceFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<CustomerFilterMode>('ALL');
  const [sortKey, setSortKey] = useState<CustomerSortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Compute live loan sums, paid amounts, live balance due, company splits, & active/closed counts dynamically
  const enrichedCustomers = useMemo(() => {
    return customers.map((c) => {
      const custLoans = effectiveLoans.filter((l) => matchCustomerLoan(l, c));
      let totalBorrowed = 0;
      let totalPaid = 0;
      let activeCount = 0;
      let overdueCount = 0;
      let closedCount = 0;
      const splitMap = new Map<string, number>();

      custLoans.forEach((l) => {
        const fin = computeLoanPaidAndBalance(l);
        totalBorrowed += fin.total;
        totalPaid += fin.paid;
        const derived = getDerivedLoanStatus(l);
        if (derived === 'Closed') {
          closedCount += 1;
        } else {
          activeCount += 1;
          if (derived === 'Overdue') overdueCount += 1;
        }

        (l.splits || []).forEach((s) => {
          const code = (s.companyCode || s.companyName || '').trim();
          if (!code) return;
          const amt = Number(s.splitAmount) > 0
            ? Number(s.splitAmount)
            : Math.round((fin.total * Number(s.splitPercent || 0)) / 100);
          if (amt > 0) {
            splitMap.set(code, (splitMap.get(code) || 0) + amt);
          }
        });
      });

      const computedBalance = Math.max(0, totalBorrowed - totalPaid);
      const splitTotal = Array.from(splitMap.values()).reduce((s, v) => s + v, 0);
      const companySplitsSummary: CustomerCompanySplitSummary[] = Array.from(splitMap.entries())
        .map(([code, amount]) => ({
          code,
          percent: splitTotal > 0 ? Math.round((amount / splitTotal) * 10000) / 100 : 0,
          amount: Math.round(amount),
        }))
        .sort((a, b) => b.amount - a.amount);

      const resolvedTotalLoans = custLoans.length > 0 ? custLoans.length : (c.activeLoansCount || 0);
      const resolvedActiveLoans = custLoans.length > 0 ? activeCount : (c.activeLoansCount || 0);
      const resolvedClosedLoans = custLoans.length > 0 ? closedCount : 0;
      const resolvedOverdueLoans = custLoans.length > 0 ? overdueCount : 0;
      const customerStatus: 'Overdue' | 'Active' | 'Closed' | 'No Loans' =
        resolvedTotalLoans === 0
          ? 'No Loans'
          : resolvedOverdueLoans > 0
            ? 'Overdue'
            : resolvedActiveLoans > 0
              ? 'Active'
              : 'Closed';

      return {
        ...c,
        totalBorrowed: custLoans.length > 0 ? totalBorrowed : (c.totalBorrowed || 0),
        totalPaid,
        closingBalance: custLoans.length > 0 ? computedBalance : (c.closingBalance || 0),
        activeLoansCount: resolvedActiveLoans,
        closedLoansCount: resolvedClosedLoans,
        overdueLoansCount: resolvedOverdueLoans,
        totalLoansCount: resolvedTotalLoans,
        customerStatus,
        companySplitsSummary,
      };
    });
  }, [customers, effectiveLoans]);

  const totalBorrowedSum = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.totalBorrowed || 0), 0),
    [enrichedCustomers]
  );

  const totalPaidSum = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.totalPaid || 0), 0),
    [enrichedCustomers]
  );

  const totalClosingSum = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.closingBalance || 0), 0),
    [enrichedCustomers]
  );

  const totalActiveContracts = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.activeLoansCount || 0), 0),
    [enrichedCustomers]
  );

  const totalOverdueContracts = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.overdueLoansCount || 0), 0),
    [enrichedCustomers]
  );

  const totalClosedContracts = useMemo(
    () => enrichedCustomers.reduce((acc, c) => acc + (c.closedLoansCount || 0), 0),
    [enrichedCustomers]
  );

  const activeCustomersCount = useMemo(
    () => enrichedCustomers.filter((c) => (c.activeLoansCount || 0) > 0).length,
    [enrichedCustomers]
  );

  const closedCustomersCount = useMemo(
    () => enrichedCustomers.filter((c) => c.customerStatus === 'Closed').length,
    [enrichedCustomers]
  );

  const placeOptions = useMemo(() => {
    const regions = new Set<string>();
    enrichedCustomers.forEach((c) => {
      regions.add((c.place || 'CHENNAI').trim().toUpperCase());
    });
    return [
      { value: 'ALL', label: `All Regions (${regions.size})` },
      ...Array.from(regions)
        .sort((a, b) => a.localeCompare(b))
        .map((region) => ({ value: region, label: region })),
    ];
  }, [enrichedCustomers]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return enrichedCustomers
      .filter((c) => {
        if (q) {
          const matchesName = c.name.toLowerCase().includes(q);
          const matchesId = c.id.toLowerCase().includes(q);
          const matchesCode = c.codeNo ? c.codeNo.toLowerCase().includes(q) : false;
          const matchesPlace = (c.place || 'CHENNAI').toLowerCase().includes(q);
          const matchesPhone = formatCustomerPhone(c).toLowerCase().includes(q);
          const matchesNotes = c.notes ? c.notes.toLowerCase().includes(q) : false;
          const matchesPan = c.panNumber ? c.panNumber.toLowerCase().includes(q) : false;
          if (!matchesName && !matchesId && !matchesCode && !matchesPlace && !matchesPhone && !matchesNotes && !matchesPan) return false;
        }

        if (placeFilter !== 'ALL') {
          const region = (c.place || 'CHENNAI').trim().toUpperCase();
          if (region !== placeFilter) return false;
        }

        if (statusFilter === 'WITH_ACTIVE' && (c.activeLoansCount || 0) <= 0) {
          return false;
        }
        if (statusFilter === 'OVERDUE' && c.customerStatus !== 'Overdue') {
          return false;
        }
        if (statusFilter === 'CLOSED' && c.customerStatus !== 'Closed') {
          return false;
        }
        if (statusFilter === 'CLOSING_DUE' && (c.closingBalance || 0) <= 0) {
          return false;
        }

        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortKey === 'name') {
          cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
        } else if (sortKey === 'place') {
          cmp = (a.place || 'CHENNAI').localeCompare(b.place || 'CHENNAI', undefined, { sensitivity: 'base' });
        } else if (sortKey === 'totalBorrowed') {
          cmp = (a.totalBorrowed || 0) - (b.totalBorrowed || 0);
        } else if (sortKey === 'closingBalance') {
          cmp = (a.closingBalance || 0) - (b.closingBalance || 0);
        } else if (sortKey === 'activeLoansCount') {
          cmp = (a.totalLoansCount || 0) - (b.totalLoansCount || 0);
        } else if (sortKey === 'customerStatus') {
          const order: Record<string, number> = { Overdue: 0, Active: 1, Closed: 2, 'No Loans': 3 };
          cmp = (order[a.customerStatus] ?? 4) - (order[b.customerStatus] ?? 4);
        }
        return sortDir === 'asc' ? cmp : -cmp;
      });
  }, [enrichedCustomers, searchQuery, placeFilter, statusFilter, sortKey, sortDir]);

  const filteredTotalBorrowed = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalBorrowed || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalPaid = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalPaid || 0), 0),
    [filteredAndSorted]
  );

  const filteredClosingBalance = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.closingBalance || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalLoans = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalLoansCount || 0), 0),
    [filteredAndSorted]
  );

  const filteredActiveLoansCount = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.activeLoansCount || 0), 0),
    [filteredAndSorted]
  );

  const filteredClosedLoansCount = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.closedLoansCount || 0), 0),
    [filteredAndSorted]
  );

  const visibleCustomerIds = useMemo(() => filteredAndSorted.map((c) => c.id), [filteredAndSorted]);
  const visibleSelectedCount = useMemo(
    () => visibleCustomerIds.filter((id) => selectedCustomerIds.has(id)).length,
    [visibleCustomerIds, selectedCustomerIds]
  );
  const allVisibleSelected =
    visibleCustomerIds.length > 0 && visibleSelectedCount === visibleCustomerIds.length;
  const someVisibleSelected =
    visibleSelectedCount > 0 && visibleSelectedCount < visibleCustomerIds.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const activeSelectedCustomers = useMemo(
    () => enrichedCustomers.filter((c) => selectedCustomerIds.has(c.id)),
    [enrichedCustomers, selectedCustomerIds]
  );

  const toggleCustomerSelection = (customerId: string) => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleCustomerIds.forEach((id) => next.delete(id));
      } else {
        visibleCustomerIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleBulkDeleteConfirm = async () => {
    if (activeSelectedCustomers.length === 0) return;
    setIsBulkDeleting(true);
    try {
      for (const customer of activeSelectedCustomers) {
        await deleteCustomer(customer.id);
      }
      setSelectedCustomerIds(new Set());
      setIsBulkDeleteConfirmOpen(false);
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleSort = (key: CustomerSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' || key === 'place' ? 'asc' : 'desc');
    }
  };

  const handleOpenCustomer = (customer: Customer, editMode = false) => {
    router.push(editMode ? `/customers/${customer.id}?edit=1` : `/customers/${customer.id}`);
  };

  const handleDeleteConfirm = async () => {
    if (!customerToDelete) return;
    setIsDeleting(true);
    try {
      await deleteCustomer(customerToDelete.id);
      setCustomerToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const exportTargets =
    activeSelectedCustomers.length > 0 ? activeSelectedCustomers : filteredAndSorted;

  const buildExportRows = (list: typeof exportTargets, sourceLoans: Loan[]): CustomerExcelExportRow[] => {
    const todayDt = new Date();
    todayDt.setHours(0, 0, 0, 0);

    return list.map((c) => {
      const custLoans = sourceLoans
        .filter((l) => matchCustomerLoan(l, c))
        .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || '') || (a.codeNo || a.id).localeCompare(b.codeNo || b.id));
      let custTotalBorrowed = 0;
      let custTotalPaid = 0;
      let custTotalBalance = 0;

      const loanExports: CustomerLoanExport[] = custLoans.map((l) => {
        const totalAmt = Number(l.totalAmount) || 0;
        const insts = [...(l.installments || [])].sort((a, b) => (a.seqNo || 0) - (b.seqNo || 0));
        const rawLoanSplits = (l.splits || [])
          .filter((s) => Number(s.splitAmount) > 0 || Number(s.splitPercent) > 0)
          .map((s) => {
            const code = (s.companyCode || s.companyName || '').trim();
            const amt =
              Number(s.splitAmount) > 0
                ? Math.round(Number(s.splitAmount))
                : Math.round((totalAmt * Number(s.splitPercent || 0)) / 100);
            return { code, amt, rawPct: Number(s.splitPercent || 0) };
          })
          .filter((sp) => Boolean(sp.code));
        const allocSum = rawLoanSplits.reduce((acc, sp) => acc + sp.amt, 0);
        const loanSplits = rawLoanSplits.map((sp) => ({
          code: sp.code,
          percent:
            allocSum > 0
              ? Math.round((sp.amt / allocSum) * 10000) / 100
              : Math.round(sp.rawPct * 100) / 100,
          amount: sp.amt,
        }));
        const companiesLabel =
          loanSplits
            .map((sp) => `${sp.code} ${sp.percent}% (INR ${sp.amount.toLocaleString('en-IN')})`)
            .join(', ') || '—';

        let loanPaid = 0;
        let nextDueDate = '—';

        const instExports: CustomerInstallmentExport[] = insts.map((inst) => {
          const amountDue = Number(inst.amountDue) || 0;
          const paidAmount = getInstallmentPaidAmount(inst);
          const balanceDue = Math.max(0, amountDue - paidAmount);
          const paid = isPaidStatus(inst.status);
          const partial = isPartialStatus(inst.status) || (!paid && paidAmount > 0 && balanceDue > 0);
          const parsedDue = inst.dueDate ? new Date(inst.dueDate) : null;
          const isDuePast = parsedDue && !isNaN(parsedDue.getTime()) && parsedDue < todayDt;
          const overdue = !paid && (isBounceStatus(inst.status) || Boolean(isDuePast));

          if (!paid && nextDueDate === '—' && inst.dueDate) {
            nextDueDate = inst.dueDate;
          }

          loanPaid += paidAmount;
          const modeStr =
            inst.paymentThrough?.trim() ||
            (inst.chqNo ? 'CHEQUE' : inst.remarks?.trim() || (paid ? 'Cleared' : '—'));

          return {
            loanCode: l.codeNo || l.id,
            seqNo: inst.seqNo,
            dueDate: inst.dueDate || '—',
            amountDue,
            paidAmount,
            balanceDue,
            status: partial ? 'Partial' : overdue && inst.status === 'Pending' ? 'Overdue' : inst.status || 'Pending',
            recdDate: inst.recdDate || '—',
            followUpDate: !paid && inst.followUpDate ? inst.followUpDate : '—',
            paymentMode: modeStr,
            chqNo: inst.chqNo || '—',
            isPaid: paid,
            isPartial: partial,
            isOverdue: overdue,
          };
        });

        if (insts.length === 0 && isPaidStatus(l.status)) {
          loanPaid = totalAmt;
        }
        loanPaid = Math.min(totalAmt, Math.max(0, loanPaid));
        const loanBal = Math.max(0, totalAmt - loanPaid);

        custTotalBorrowed += totalAmt;
        custTotalPaid += loanPaid;
        custTotalBalance += loanBal;

        return {
          loanId: l.id,
          codeNo: l.codeNo || l.id,
          place: l.place || c.place || 'CHENNAI',
          startDate: l.startDate || '—',
          frequency: l.frequency || 'Monthly',
          status: l.status || 'Active',
          companiesLabel,
          splits: loanSplits,
          totalAmount: totalAmt,
          paidAmount: loanPaid,
          balanceDue: loanBal,
          nextDueDate: insts.length === 0 ? (l.startDate || '—') : nextDueDate,
          installments: instExports,
        };
      });

      const resolvedBorrowed = custLoans.length > 0 ? custTotalBorrowed : (c.totalBorrowed || 0);
      const resolvedBalance = custLoans.length > 0 ? custTotalBalance : resolvedBorrowed;

      const splitSumMap = new Map<string, number>();
      loanExports.forEach((le) => {
        (le.splits || []).forEach((sp) => {
          splitSumMap.set(sp.code, (splitSumMap.get(sp.code) || 0) + sp.amount);
        });
      });
      const splitGrand = Array.from(splitSumMap.values()).reduce((s, v) => s + v, 0);
      const companySplitsSummary = Array.from(splitSumMap.entries())
        .map(([code, amount]) => ({
          code,
          percent: splitGrand > 0 ? Math.round((amount / splitGrand) * 10000) / 100 : 0,
          amount: Math.round(amount),
        }))
        .sort((a, b) => b.amount - a.amount);

      return {
        id: c.id,
        codeNo: c.codeNo,
        name: c.name,
        place: c.place || 'CHENNAI',
        phone: formatCustomerPhone(c),
        address: c.address,
        aadhaarNumber: c.aadhaarNumber,
        panNumber: c.panNumber,
        bankAccountName: c.bankAccountName,
        bankName: c.bankName,
        bankBranch: c.bankBranch,
        bankAccountNumber: c.bankAccountNumber,
        ifscCode: c.ifscCode,
        micrCode: c.micrCode,
        upiId: c.upiId,
        notes: c.notes,
        totalBorrowed: resolvedBorrowed,
        totalPaid: custTotalPaid,
        totalBalanceDue: resolvedBalance,
        closingBalance: c.closingBalance || 0,
        activeLoansCount: custLoans.length > 0
          ? custLoans.filter((l) => l.status !== 'Closed').length
          : c.activeLoansCount || 0,
        totalLoansCount: custLoans.length > 0 ? custLoans.length : c.activeLoansCount || 0,
        companySplitsSummary,
        loans: loanExports,
      };
    });
  };

  const handleExport = async (format: 'excel' | 'pdf') => {
    if (exportFormatActive || exportTargets.length === 0) return;
    const isSelectionExport = activeSelectedCustomers.length > 0;
    setExportFormatActive(format);
    try {
      let exportLoanPool = effectiveLoans;
      const missingLoansForTargets =
        exportLoanPool.length === 0 ||
        exportTargets.some(
          (c) =>
            ((c.activeLoansCount || 0) > 0 || (c.totalBorrowed || 0) > 0) &&
            !exportLoanPool.some((l) => matchCustomerLoan(l, c))
        );

      if (missingLoansForTargets) {
        try {
          const custWithLoansRes = await fetch('/api/customers?withLoans=1', { cache: 'no-store' });
          if (custWithLoansRes.ok) {
            const custJson = await custWithLoansRes.json();
            if (custJson.success && Array.isArray(custJson.loans) && custJson.loans.length > 0) {
              exportLoanPool = custJson.loans;
              setFallbackLoans(custJson.loans);
            }
          }
          if (exportLoanPool.length === 0) {
            const loansRes = await fetch('/api/loans', { cache: 'no-store' });
            if (loansRes.ok) {
              const loansJson = await loansRes.json();
              if (loansJson.success && Array.isArray(loansJson.data) && loansJson.data.length > 0) {
                exportLoanPool = loansJson.data;
                setFallbackLoans(loansJson.data);
              }
            }
          }
        } catch {
          // Proceed cleanly with available loan data
        }
      }

      const rows = buildExportRows(exportTargets, exportLoanPool);
      const filenamePrefix = buildCustomerExportFilename(rows, isSelectionExport);
      const subtitleTag = isSelectionExport
        ? 'Selected Customers'
        : hasActiveFilters
          ? 'Filtered Customers'
          : 'All Customers';

      if (format === 'excel') {
        await exportCustomersToExcel(rows, filenamePrefix, subtitleTag);
      } else {
        await exportCustomersToPDF(rows, filenamePrefix, subtitleTag);
      }
      showToast(
        format === 'excel' ? 'Excel Downloaded' : 'PDF Downloaded',
        `Saved ${filenamePrefix}.${format === 'excel' ? 'xlsx' : 'pdf'} (${rows.length} ${rows.length === 1 ? 'client' : 'clients'}).`,
        'success'
      );
    } finally {
      setExportFormatActive(null);
    }
  };

  const hasActiveFilters = Boolean(searchQuery.trim() || placeFilter !== 'ALL' || statusFilter !== 'ALL');

  if (isLoading && customers.length === 0) {
    return (
      <div className="space-y-4 sm:space-y-5">
        <div className={`${styles.shimmerBlock} h-24 rounded-2xl w-full`} />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className={`${styles.shimmerBlock} h-28 rounded-2xl`} />
          <div className={`${styles.shimmerBlock} h-28 rounded-2xl`} />
          <div className={`${styles.shimmerBlock} h-28 rounded-2xl`} />
        </div>
        <div className={`${styles.shimmerBlock} h-16 rounded-2xl w-full`} />
        <div className={`${styles.shimmerBlock} h-80 rounded-2xl w-full`} />
      </div>
    );
  }

  return (
    <div className={`${styles.customersPage} space-y-4 sm:space-y-5`}>
      {/* ─── Executive Header Bar ─── */}
      <div className={`${styles.customersHeader} p-4 sm:px-6 sm:py-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3.5`}>
        <div className={styles.headerAccent} />
        <div className="relative z-10 flex items-start sm:items-center gap-3 pl-2 min-w-0">
          <div className={`${styles.headerBadge} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-slate-950 font-serif truncate">
                Customers Directory
              </h1>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-500/30">
                {customers.length} {customers.length === 1 ? 'Client' : 'Clients'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Borrower directory, active loan facilities, and exposure summary
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0 pl-2 sm:pl-0">
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className={`${styles.importExcelBtn} px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
            title="Download template or import customers from Excel (.xlsx / .xls)"
          >
            <Upload className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Import Excel</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('excel')}
            disabled={exportFormatActive !== null || exportTargets.length === 0}
            className={`${styles.exportExcelBtn} px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title={
              activeSelectedCustomers.length > 0
                ? `Export ${activeSelectedCustomers.length} selected to Excel (.xlsx)`
                : 'Export customers to Excel (.xlsx)'
            }
          >
            {exportFormatActive === 'excel' ? (
              <Loader2 className="w-4 h-4 text-emerald-500 animate-spin shrink-0" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-emerald-500 shrink-0" />
            )}
            <span>
              {exportFormatActive === 'excel'
                ? 'Exporting...'
                : activeSelectedCustomers.length > 0
                  ? `Excel (${activeSelectedCustomers.length})`
                  : 'Export Excel'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={exportFormatActive !== null || exportTargets.length === 0}
            className={`${styles.exportPdfBtn} px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title={
              activeSelectedCustomers.length > 0
                ? `Export ${activeSelectedCustomers.length} selected to PDF (.pdf)`
                : 'Export customers to PDF (.pdf)'
            }
          >
            {exportFormatActive === 'pdf' ? (
              <Loader2 className="w-4 h-4 text-[#C5A059] animate-spin shrink-0" />
            ) : (
              <FileText className="w-4 h-4 text-[#C5A059] shrink-0" />
            )}
            <span>
              {exportFormatActive === 'pdf'
                ? 'Exporting...'
                : activeSelectedCustomers.length > 0
                  ? `PDF (${activeSelectedCustomers.length})`
                  : 'Export PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className={`${styles.actionBtnPrimary} px-4 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap flex-1 sm:flex-none`}
          >
            <Plus className="w-4 h-4" />
            <span>New Customer</span>
          </button>
        </div>
      </div>

      {/* ─── 4 Executive Metric Cards ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-[#701A35] uppercase tracking-wider font-mono">
              Total Borrowed Portfolio
            </span>
            <div className="w-7 h-7 rounded-lg bg-[#701A35]/10 text-[#701A35] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <div>
            <MoneyDisplay
              amount={totalBorrowedSum}
              size="lg"
              amountClassName="text-[#701A35] font-black text-xl sm:text-2xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[11px] text-slate-600 font-medium flex items-center justify-between gap-2`}>
            <span className="font-mono text-[10px]">
              Paid: <strong className="text-emerald-600">₹{totalPaidSum.toLocaleString('en-IN')}</strong>
            </span>
            <span className="font-mono text-[10px]">
              Bal:{' '}
              <strong className={totalClosingSum > 0 ? 'text-rose-500' : 'text-emerald-600'}>
                ₹{totalClosingSum.toLocaleString('en-IN')}
              </strong>
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider font-mono">
              Active Contracts
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-emerald-700 leading-none tracking-tight tabular-nums">
              {totalActiveContracts}
            </span>
            <span className="text-xs font-bold text-emerald-800">Loans</span>
          </div>
          <div className={`${styles.kpiFooter} text-[11px] text-emerald-800 font-semibold flex items-center justify-between gap-2`}>
            <span>
              {totalActiveContracts > 0
                ? `${activeCustomersCount} active ${activeCustomersCount === 1 ? 'borrower' : 'borrowers'}`
                : '0 currently active'}
            </span>
            {totalOverdueContracts > 0 && (
              <span className="font-mono text-[10px] text-rose-500 font-bold">
                {totalOverdueContracts} overdue
              </span>
            )}
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiSlate}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-slate-700 uppercase tracking-wider font-mono">
              Closed Contracts
            </span>
            <div className="w-7 h-7 rounded-lg bg-slate-200/80 text-slate-700 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-slate-800 leading-none tracking-tight tabular-nums">
              {totalClosedContracts}
            </span>
            <span className="text-xs font-bold text-slate-600">Loans</span>
          </div>
          <div className={`${styles.kpiFooter} text-[11px] text-slate-600 font-semibold flex items-center justify-between gap-2`}>
            <span>
              {closedCustomersCount} settled {closedCustomersCount === 1 ? 'borrower' : 'borrowers'}
            </span>
            <span className="font-mono text-[10px] opacity-80">
              {effectiveLoans.length} total
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiGold}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider font-mono">
              Total Customers
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Users className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black font-mono text-amber-800 leading-none tracking-tight tabular-nums">
              {customers.length}
            </span>
            <span className="text-xs font-bold text-amber-900">Clients</span>
          </div>
          <div className={`${styles.kpiFooter} text-[11px] text-amber-800 font-semibold`}>
            <span>Registered borrower profiles</span>
          </div>
        </div>
      </div>

      {/* ─── Filter & Search Toolbar ─── */}
      {customers.length > 0 && (
        <div className={`${styles.customersSurface} p-3 sm:p-4 rounded-2xl space-y-3`}>
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
            {/* Search Input */}
            <div className={`${styles.searchInputWrap} md:col-span-4`}>
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer name, ID, code, or city..."
                className={`${styles.searchInput} w-full h-10 rounded-xl pl-9 ${
                  searchQuery ? 'pr-9' : 'pr-3.5'
                } text-xs sm:text-sm`}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Region Selector */}
            <div className="md:col-span-3">
              <CustomSelect
                value={placeFilter}
                options={placeOptions}
                onChange={setPlaceFilter}
                size="sm"
                className="w-full"
                buttonClassName="h-10 rounded-xl"
                aria-label="Filter by region"
              />
            </div>

            {/* Quick Status Pills */}
            <div className="md:col-span-5 flex md:justify-end overflow-x-auto">
              <div className={`${styles.filterGroup} w-full sm:w-auto justify-between sm:justify-start`}>
                {([
                  { id: 'ALL', label: 'All' },
                  { id: 'WITH_ACTIVE', label: 'Active' },
                  { id: 'OVERDUE', label: 'Overdue' },
                  { id: 'CLOSED', label: 'Closed' },
                  { id: 'CLOSING_DUE', label: 'Due' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id)}
                    className={`${styles.filterPill} cursor-pointer flex-1 sm:flex-initial text-center ${
                      statusFilter === tab.id ? styles.filterPillActive : ''
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-500 pt-1 border-t border-slate-200/70">
            <span>
              Showing <strong className="text-slate-800">{filteredAndSorted.length}</strong> of{' '}
              <strong className="text-slate-800">{enrichedCustomers.length}</strong> borrowers
            </span>
            <div className="flex items-center gap-3">
              <span className="lg:hidden text-[10px] text-slate-400">← Swipe table →</span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setPlaceFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="text-[#701A35] font-bold hover:underline cursor-pointer"
                >
                  Reset filters
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── Empty States & Directory Registry ─── */}
      {customers.length === 0 ? (
        <div className={`${styles.customersSurface} rounded-2xl p-10 sm:p-14 text-center space-y-3`}>
          <div className="w-12 h-12 rounded-2xl bg-[#701A35]/10 text-[#701A35] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-serif">No Customers Registered</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Customers are the borrowers who receive loans. Register your first client profile to begin.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className={`${styles.actionBtnPrimary} px-4 py-2.5 text-xs font-extrabold rounded-xl cursor-pointer inline-flex items-center gap-1.5`}
          >
            <Plus className="w-4 h-4" />
            <span>Add First Customer</span>
          </button>
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className={`${styles.customersSurface} rounded-2xl p-10 text-center space-y-3`}>
          <Search className="w-8 h-8 text-slate-400 mx-auto" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">No Matching Borrowers</h3>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing your search or region filter to view all registered clients.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setPlaceFilter('ALL');
              setStatusFilter('ALL');
            }}
            className={`${styles.actionBtnSecondary} px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer`}
          >
            Show All Customers
          </button>
        </div>
      ) : (
        <>
          {/* Bulk Selection Delete Action Bar */}
          {activeSelectedCustomers.length > 0 && (
            <div className={`${styles.bulkSelectionBar} animate-in fade-in duration-150`}>
              <div className="flex items-center gap-2 min-w-0">
                <span className={`${styles.selectedCountPill} font-mono text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0`}>
                  {activeSelectedCustomers.length} selected
                </span>
                <span className="hidden sm:inline text-xs text-slate-600 font-medium truncate">
                  {activeSelectedCustomers.length === 1
                    ? activeSelectedCustomers[0].name
                    : `${activeSelectedCustomers.length} customer profiles ready`}
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSelectedCustomerIds(new Set())}
                  className={`${styles.actionBtnSecondary} px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap`}
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkDeleteConfirmOpen(true)}
                  disabled={isBulkDeleting}
                  className={`${styles.bulkDeleteBtn} px-3 sm:px-3.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap`}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">Delete ({activeSelectedCustomers.length})</span>
                  <span className="hidden sm:inline">Delete Selected ({activeSelectedCustomers.length})</span>
                </button>
              </div>
            </div>
          )}

          {/* Unified Excel Box-Grid Table (Desktop & Side-Scrollable Mobile View) */}
          <div className={styles.boxGridContainer}>
            <table className={styles.excelTable}>
              <colgroup>
                <col style={{ width: '3.5%' }} />
                <col style={{ width: '18%' }} />
                <col style={{ width: '8.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '9.5%' }} />
                <col style={{ width: '6.5%' }} />
                <col style={{ width: '9%' }} />
                <col style={{ width: '19.5%' }} />
                <col style={{ width: '6.5%' }} />
              </colgroup>
              <thead>
                <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
                  <th
                    onClick={toggleSelectAllVisible}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${styles.excelCheckboxTh} cursor-pointer`}
                    title={allVisibleSelected ? 'Deselect all visible customers' : 'Select all visible customers'}
                  >
                    <input
                      ref={selectAllCheckboxRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={allVisibleSelected ? 'Deselect all visible customers' : 'Select all visible customers'}
                      className={styles.excelCheckbox}
                    />
                  </th>
                  <th
                    onClick={() => handleSort('name')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'name' ? styles.excelThActive : ''
                    } text-left cursor-pointer`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>Customer Name</span>
                      {sortKey === 'name' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('place')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'place' ? styles.excelThActive : ''
                    } text-left cursor-pointer`}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>Place</span>
                      {sortKey === 'place' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('totalBorrowed')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'totalBorrowed' ? styles.excelThActive : ''
                    } text-right cursor-pointer`}
                  >
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span>Bought (₹)</span>
                      {sortKey === 'totalBorrowed' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th className={`${styles.excelTh} text-right`}>
                    <span>Paid (₹)</span>
                  </th>
                  <th
                    onClick={() => handleSort('closingBalance')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'closingBalance' ? styles.excelThActive : ''
                    } text-right cursor-pointer`}
                  >
                    <span className="inline-flex items-center justify-end gap-1.5">
                      <span>Balance Due</span>
                      {sortKey === 'closingBalance' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('activeLoansCount')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'activeLoansCount' ? styles.excelThActive : ''
                    } text-center cursor-pointer`}
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <span>Loans</span>
                      {sortKey === 'activeLoansCount' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th
                    onClick={() => handleSort('customerStatus')}
                    className={`${styles.excelTh} ${styles.excelThSortable} ${
                      sortKey === 'customerStatus' ? styles.excelThActive : ''
                    } text-center cursor-pointer`}
                  >
                    <span className="inline-flex items-center justify-center gap-1">
                      <span>Status</span>
                      {sortKey === 'customerStatus' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                    </span>
                  </th>
                  <th className={`${styles.excelTh} text-left`}>
                    Company Split
                  </th>
                  <th className={`${styles.excelTh} text-center`}>
                    Actions
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredAndSorted.map((c) => {
                  const isSelected = selectedCustomerIds.has(c.id);
                  return (
                    <tr
                      key={c.id}
                      onClick={() => handleOpenCustomer(c)}
                      className={`${styles.excelRow} ${isSelected ? styles.excelRowSelected : ''} cursor-pointer group`}
                    >
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleCustomerSelection(c.id);
                        }}
                        className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} cursor-pointer`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleCustomerSelection(c.id)}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Select ${c.name}`}
                          className={styles.excelCheckbox}
                        />
                      </td>

                        <td className={styles.excelTd}>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className={`${styles.avatarBadge} shrink-0`}>
                            {getInitials(c.name)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <span className="font-bold text-[#701A35] group-hover:underline text-xs block whitespace-normal break-words leading-snug">
                              {c.name}
                            </span>
                            {c.codeNo && (
                              <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 border border-amber-500/25 font-bold leading-none">
                                  {c.codeNo}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                    <td className={styles.excelTd}>
                      <span className="text-xs text-slate-600 inline-flex items-start gap-1.5 font-mono leading-snug">
                        <MapPin className="w-3.5 h-3.5 text-[#C5A059] shrink-0 mt-0.5" />
                        <span className="whitespace-normal break-words">{c.place || 'CHENNAI'}</span>
                      </span>
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      <MoneyDisplay
                        amount={c.totalBorrowed || 0}
                        size="sm"
                        amountClassName="text-slate-900 font-bold block text-right"
                      />
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      <MoneyDisplay
                        amount={c.totalPaid || 0}
                        size="sm"
                        amountClassName="text-emerald-600 font-bold block text-right"
                      />
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      {(c.closingBalance || 0) === 0 && (c.totalLoansCount || 0) > 0 && c.activeLoansCount === 0 ? (
                        <span className="font-mono text-xs font-extrabold text-emerald-600 block text-right">
                          ₹0 ✓
                        </span>
                      ) : (
                        <MoneyDisplay
                          amount={c.closingBalance || 0}
                          size="sm"
                          amountClassName={`${(c.closingBalance || 0) > 0 ? 'text-rose-500' : 'text-emerald-600'} font-bold block text-right`}
                        />
                      )}
                    </td>

                    <td className={`${styles.excelTd} text-center`}>
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span
                          title={`${c.totalLoansCount} total (${c.activeLoansCount} active · ${c.closedLoansCount} closed)`}
                          className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-800 font-bold inline-block tabular-nums"
                        >
                          {c.totalLoansCount || 0}
                        </span>
                        {(c.totalLoansCount || 0) > 0 && c.activeLoansCount > 0 && c.closedLoansCount > 0 && (
                          <span className="font-mono text-[9.5px] font-bold whitespace-nowrap text-slate-500">
                            {c.activeLoansCount}A · {c.closedLoansCount}C
                          </span>
                        )}
                      </div>
                    </td>

                    <td className={`${styles.excelTd} text-center whitespace-nowrap`}>
                      {c.customerStatus === 'No Loans' ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                          No Loans
                        </span>
                      ) : (
                        <StatusPill status={c.customerStatus} size="xs" />
                      )}
                    </td>

                    <td className={styles.excelTd}>
                      {c.companySplitsSummary && c.companySplitsSummary.length > 0 ? (
                        <div className={styles.splitMiniList}>
                          {c.companySplitsSummary.map((sp) => (
                            <div key={sp.code} className={styles.splitMiniRow}>
                              <span className={styles.splitCodeTag}>{sp.code}</span>
                              <span className={styles.splitPctCell}>{sp.percent}%</span>
                              <span className={styles.splitAmtCell}>₹{sp.amount.toLocaleString('en-IN')}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 font-mono">—</span>
                      )}
                    </td>

                    <td className={`${styles.excelTd} text-center`} onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenCustomer(c, true)}
                          className={`${styles.rowActionBtn} ${styles.rowActionView} cursor-pointer`}
                          title="Edit Customer Details"
                          aria-label={`Edit ${c.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomerToDelete(c)}
                          className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                          title="Delete Customer"
                          aria-label={`Delete ${c.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>

              <tfoot>
                <tr className="font-mono text-xs font-bold">
                  <td colSpan={3} className={`${styles.excelFootTd} text-left text-[#701A35] uppercase tracking-wider`}>
                    TOTAL · {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'Client' : 'Clients'}
                  </td>
                  <td className={`${styles.excelFootTd} text-right text-slate-900 tabular-nums`}>
                    ₹{filteredTotalBorrowed.toLocaleString('en-IN')}
                  </td>
                  <td className={`${styles.excelFootTd} text-right text-emerald-600 tabular-nums`}>
                    ₹{filteredTotalPaid.toLocaleString('en-IN')}
                  </td>
                  <td className={`${styles.excelFootTd} text-right text-rose-500 tabular-nums`}>
                    ₹{filteredClosingBalance.toLocaleString('en-IN')}
                  </td>
                  <td className={`${styles.excelFootTd} text-center text-slate-800 tabular-nums`}>
                    {filteredTotalLoans}
                  </td>
                  <td className={`${styles.excelFootTd} text-center text-[10.5px] text-slate-600 whitespace-nowrap`}>
                    {filteredActiveLoansCount}A · {filteredClosedLoansCount}C
                  </td>
                  <td className={styles.excelFootTd} />
                  <td className={styles.excelFootTd} />
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {/* Add Customer Modal */}
      <AddCustomerModal
        key={isAddModalOpen ? 'create' : 'closed'}
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />

      {/* Excel Customer Import Modal */}
      <ImportCustomersModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* Bulk Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={isBulkDeleteConfirmOpen}
        onClose={() => !isBulkDeleting && setIsBulkDeleteConfirmOpen(false)}
        onConfirm={handleBulkDeleteConfirm}
        title={`Delete ${activeSelectedCustomers.length} Selected ${activeSelectedCustomers.length === 1 ? 'Customer' : 'Customers'}`}
        itemName={
          activeSelectedCustomers.length <= 3
            ? activeSelectedCustomers.map((c) => c.name).join(', ')
            : `${activeSelectedCustomers.slice(0, 2).map((c) => c.name).join(', ')} + ${activeSelectedCustomers.length - 2} more`
        }
        message="Are you sure you want to permanently delete all selected customer profiles from the database?"
        confirmText={`Delete ${activeSelectedCustomers.length} ${activeSelectedCustomers.length === 1 ? 'Customer' : 'Customers'}`}
        variant="danger"
        isLoading={isBulkDeleting}
      />

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        isOpen={!!customerToDelete}
        onClose={() => setCustomerToDelete(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Customer Profile"
        itemName={customerToDelete?.name}
        itemCode={customerToDelete?.id}
        message="Are you sure you want to delete this customer? This action will remove the customer profile from the directory."
        confirmText="Delete Customer"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
};
