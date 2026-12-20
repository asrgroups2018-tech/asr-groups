'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import styles from './EditLoanExcelModal.module.css';
import { useApp } from '@/lib/store';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Loan, AppStatus, LoanStatus, RepaymentFrequency } from '@/lib/types';
import { isPaidStatus } from '@/lib/utils/statusMapping';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { DatePicker } from '@/components/ui/DatePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DatabaseSelect } from '@/components/ui/DatabaseSelect';
import {
  numberToIndianWords,
  formatIndianCommas,
  parseFormattedNumber,
} from '@/lib/utils/numberToWords';
import {
  FileSpreadsheet,
  X,
  Plus,
  Trash2,
  Save,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  AlertCircle,
} from 'lucide-react';

interface EditLoanExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: Loan | null;
}

interface EditableInstallmentRow {
  id?: string;
  seqNo: number;
  dueDate: string;
  amountDue: number;
  status: AppStatus | string;
  recdDate: string;
  paymentThrough: string;
  chqNo: string;
  depositDate: string;
  registerCode: string;
  borrowerCode: string;
  place: string;
  depName: string;
  bank?: string;
  remarks: string;
  companyValues: Record<string, number>;
}

interface PaymentThroughOption {
  value: string;
  label: string;
}

function formatToIso(dStr: string | null | undefined): string {
  if (!dStr) return '';
  const trimmed = dStr.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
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
        const fullYear = year < 100 ? 2000 + year : year;
        return `${fullYear}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      }
    }
  }
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return '';
}

function splitBorrowerCode(value: string): { prefix: string; code: string } {
  const raw = value.trim();
  if (!raw) return { prefix: '', code: '' };
  const separated = raw.match(/^([A-Za-z][A-Za-z0-9]*)[-\s]+(.+)$/);
  if (separated) return { prefix: separated[1], code: separated[2] };
  const letters = raw.match(/^([A-Za-z]+)(.*)$/);
  return letters ? { prefix: letters[1], code: letters[2] } : { prefix: '', code: raw };
}

function getScheduledDueDate(anchorDate: string, index: number, scheduleFrequency: RepaymentFrequency): string {
  const [year, month, day] = anchorDate.split('-').map(Number);
  const dueDate = new Date(year, month - 1, day);

  if (scheduleFrequency === 'Weekly') {
    dueDate.setDate(dueDate.getDate() + index * 7);
  } else if (scheduleFrequency === 'Bi-Weekly') {
    dueDate.setDate(dueDate.getDate() + index * 14);
  } else {
    dueDate.setMonth(dueDate.getMonth() + index);
  }

  const dueYear = dueDate.getFullYear();
  const dueMonth = String(dueDate.getMonth() + 1).padStart(2, '0');
  const dueDay = String(dueDate.getDate()).padStart(2, '0');
  return `${dueYear}-${dueMonth}-${dueDay}`;
}

export interface CompanyColumnDef {
  key: string;
  label: string;
  isOutside: boolean;
}

interface FastGridCellInputProps {
  value: string | number | null | undefined;
  numeric?: boolean;
  placeholder?: string;
  className: string;
  onCommit: (value: string | number) => void;
  onEnter?: () => void;
  onNavigate?: (direction: 'left' | 'right' | 'up' | 'down') => void;
  registerRef?: (element: HTMLInputElement | null) => void;
}

/**
 * Keeps typing independent from the full spreadsheet row. The row is saved
 * when the cell is left or when Enter is pressed, like an Excel cell.
 */
const FastGridCellInput = React.memo<FastGridCellInputProps>(({
  value,
  numeric = false,
  placeholder,
  className,
  onCommit,
  onEnter,
  onNavigate,
  registerRef,
}) => {
  const formatValue = (nextValue: string | number | null | undefined) => {
    if (numeric) {
      const parsed = parseFormattedNumber(nextValue);
      return parsed > 0 ? formatIndianCommas(parsed) : '';
    }
    return String(nextValue ?? '');
  };

  const [draft, setDraft] = useState(() => formatValue(value));
  const isFocused = useRef(false);

  useEffect(() => {
    if (!isFocused.current) {
      setDraft(formatValue(value));
    }
  }, [value, numeric]);

  const commit = () => {
    isFocused.current = false;
    const committedValue = numeric ? parseFormattedNumber(draft) : draft;
    setDraft(formatValue(committedValue));
    onCommit(committedValue);
  };

  return (
    <input
      ref={registerRef}
      type="text"
      inputMode={numeric ? 'numeric' : undefined}
      value={draft}
      placeholder={placeholder}
      onFocus={() => {
        isFocused.current = true;
      }}
      onChange={(event) => {
        const nextValue = numeric
          ? event.currentTarget.value.replace(/[^0-9.]/g, '')
          : event.currentTarget.value;
        setDraft(nextValue);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          onEnter?.();
          return;
        }

        const directionByKey = {
          ArrowLeft: 'left',
          ArrowRight: 'right',
          ArrowUp: 'up',
          ArrowDown: 'down',
        } as const;
        const direction = directionByKey[event.key as keyof typeof directionByKey];
        if (!direction) return;

        const input = event.currentTarget;
        const atEditableBoundary =
          direction === 'up' ||
          direction === 'down' ||
          (direction === 'left' && input.selectionStart === 0) ||
          (direction === 'right' && input.selectionEnd === input.value.length);

        if (atEditableBoundary) {
          event.preventDefault();
          commit();
          onNavigate?.(direction);
        }
      }}
      className={className}
    />
  );
});

function normalizeCompanyCode(value: string): string {
  return value.trim().toUpperCase();
}

export const ALLOWED_STATUS_LIST: AppStatus[] = ['Pending', 'Cleared', 'NEFT', 'RTGS', 'Cash'];
export const ALLOWED_LOAN_STATUS_LIST = ['Active', 'Closed', 'Overdue'] as const;
export type TopLoanStatus = (typeof ALLOWED_LOAN_STATUS_LIST)[number];

export function isStatusPaid(st: string | null | undefined): boolean {
  return isPaidStatus(st);
}

export function normalizeLoanStatus(st: string | null | undefined): TopLoanStatus {
  if (!st) return 'Active';
  const u = st.trim().toUpperCase();
  if (['CLOSED', 'SETTLED', 'CLEARED', 'PAID', 'CLS', 'CS', 'PASS'].includes(u)) return 'Closed';
  if (['OVERDUE', 'DELAYED'].includes(u)) return 'Overdue';
  return 'Active';
}

export function normalizeStatus(st: string | null | undefined): AppStatus {
  if (!st) return 'Pending';
  const u = st.trim().toUpperCase();
  if (['CLEARED', 'PASS', 'CLS', 'PAID', 'CS', 'CLOSED', 'SETTLED'].includes(u)) return 'Cleared';
  if (u === 'NEFT') return 'NEFT';
  if (['RTGS'].includes(u)) return 'RTGS';
  if (['CASH', 'CSH'].includes(u)) return 'Cash';
  return 'Pending';
}

const LOAN_STATUS_OPTIONS: { value: TopLoanStatus; label: string; colorClass: string }[] = [
  { value: 'Active', label: 'Active', colorClass: 'text-emerald-900 font-bold' },
  { value: 'Closed', label: 'Closed', colorClass: 'text-slate-900 font-bold' },
  { value: 'Overdue', label: 'Overdue', colorClass: 'text-rose-950 font-bold' },
];

const FREQUENCY_OPTIONS: { value: RepaymentFrequency; label: string }[] = [
  { value: 'Monthly', label: 'Monthly' },
  { value: 'Weekly', label: 'Weekly' },
  { value: 'Bi-Weekly', label: 'Bi-Weekly (14 days)' },
  { value: 'Custom', label: 'Custom' },
];

const ROW_STATUS_OPTIONS: { value: AppStatus; label: string; colorClass?: string }[] = [
  { value: 'Pending', label: 'Pending', colorClass: 'text-amber-900 font-bold' },
  { value: 'Cleared', label: 'Cleared', colorClass: 'text-emerald-900 font-bold' },
  { value: 'NEFT', label: 'NEFT', colorClass: 'text-teal-900 font-bold' },
  { value: 'RTGS', label: 'RTGS', colorClass: 'text-indigo-900 font-bold' },
  { value: 'Cash', label: 'Cash', colorClass: 'text-emerald-900 font-bold' },
];

export const EditLoanExcelModal: React.FC<EditLoanExcelModalProps> = ({
  isOpen,
  onClose,
  loan,
}) => {
  const { updateFullLoan, showToast, companies, cheques } = useApp();
  const { theme } = useTheme();

  // Top Loan Form Fields
  const [customerName, setCustomerName] = useState('');
  const [customerClosingBalance, setCustomerClosingBalance] = useState<number>(0);
  const [codePrefix, setCodePrefix] = useState('');
  const [codeValue, setCodeValue] = useState('');
  const [place, setPlace] = useState('');
  const [startDate, setStartDate] = useState('');
  const [frequency, setFrequency] = useState<RepaymentFrequency>('Monthly');
  const [status, setStatus] = useState<TopLoanStatus>('Active');
  const [disbursedAmount, setDisbursedAmount] = useState<number | ''>('');
  const [interestAmount, setInterestAmount] = useState<number | ''>('');
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [openingBalanceType, setOpeningBalanceType] = useState<'DEBIT' | 'CREDIT'>('DEBIT');

  // Spreadsheet Rows
  const [rows, setRows] = useState<EditableInstallmentRow[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [paymentThroughOptions, setPaymentThroughOptions] = useState<PaymentThroughOption[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const loadPaymentThroughOptions = async () => {
      try {
        const response = await fetch('/api/admin/dropdown-options?type=PAYMENT_THROUGH', { cache: 'no-store' });
        const json = await response.json() as { success?: boolean; data?: PaymentThroughOption[] };
        if (!cancelled && response.ok && json.success) {
          setPaymentThroughOptions(json.data || []);
        }
      } catch {
        // Keep the current values usable if the options endpoint is unavailable.
      }
    };

    void loadPaymentThroughOptions();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const handleFrequencyChange = (value: string) => {
    const nextFrequency = value as RepaymentFrequency;
    setFrequency(nextFrequency);

    if (nextFrequency === 'Custom') return;

    setRows((currentRows) => {
      const firstDueDate = currentRows[0]?.dueDate || startDate;
      if (!firstDueDate) return currentRows;

      return currentRows.map((row, index) => ({
        ...row,
        dueDate: getScheduledDueDate(firstDueDate, index, nextFrequency),
      }));
    });
  };

  // Column View Filter
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'SELECTED_ONLY' | 'ASR_ONLY' | 'OUTSIDE_ONLY'>('SELECTED_ONLY');
  const [isPropsExpanded, setIsPropsExpanded] = useState(false);
  const [isDesktopDetailsOpen, setIsDesktopDetailsOpen] = useState(true);
  const gridCellRefs = useRef(new Map<string, HTMLInputElement>());

  // Capital limit for the current loan
  const capitalAmount = useMemo(() => {
    return loan ? Number(loan.totalAmount || 0) : 0;
  }, [loan]);

  // Initialize rows when loan changes
  useEffect(() => {
    if (!loan) return;

    setCustomerName(loan.customerName || '');
    setCustomerClosingBalance(Number(loan.customerClosingBalance || 0));
    const codeParts = splitBorrowerCode(loan.codeNo || '');
    setCodePrefix(codeParts.prefix);
    setCodeValue(codeParts.code);
    setPlace(loan.place || 'CHENNAI');
    setStartDate(formatToIso(loan.startDate) || new Date().toISOString().slice(0, 10));
    setFrequency((loan.frequency as RepaymentFrequency) || 'Monthly');
    setStatus(normalizeLoanStatus(loan.status));
    setDisbursedAmount(loan.disbursedAmount != null ? loan.disbursedAmount : '');
    setInterestAmount(loan.interestAmount != null ? loan.interestAmount : '');
    const loanOpeningBalance = loan.openingBalance ?? (loan as Loan & { opening_balance?: number }).opening_balance;
    setOpeningBalance(Number(loanOpeningBalance ?? 0));
    setOpeningBalanceType(loan.openingBalanceType === 'CREDIT' ? 'CREDIT' : 'DEBIT');

    const mappedRows: EditableInstallmentRow[] = (loan.installments || []).map((inst, idx) => {
      const splits = inst.companySplits || {};
      const companyValues = Object.entries(splits).reduce<Record<string, number>>((values, [code, amount]) => {
        const splitCompany = (loan.splits || []).find(
          (candidate) => candidate.companyId === code || candidate.companyCode.toUpperCase() === normalizeCompanyCode(code),
        );
        const canonicalCode = normalizeCompanyCode(splitCompany?.companyCode || code);
        values[canonicalCode] = Number(amount) || 0;
        return values;
      }, {});
      const fallbackChq = (idx === 0)
        ? (cheques?.find((c) => (loan.customerId && c.customerId === loan.customerId) || (c.customerName && loan.customerName && c.customerName.toLowerCase() === loan.customerName.toLowerCase()))?.chequeNumber || '')
        : '';
      return {
        id: inst.id,
        seqNo: inst.seqNo || idx + 1,
        dueDate: formatToIso(inst.dueDate) || '2026-07-01',
        amountDue: inst.amountDue || 0,
        status: normalizeStatus(inst.status),
        recdDate: formatToIso(inst.recdDate) || '',
        paymentThrough: inst.paymentThrough || (inst.chqNo || (inst as any).chq_no || fallbackChq ? 'CHEQUE' : ''),
        chqNo: inst.chqNo || (inst as any).chq_no || fallbackChq || '',
        depositDate: formatToIso(inst.depositDate) || '',
        registerCode: inst.registerCode || '',
        borrowerCode: inst.borrowerCode || '',
        place: inst.place || loan.place || 'CHENNAI',
        depName: inst.depName || '',
        bank: inst.bank || '',
        remarks: inst.remarks || '',
        companyValues,
      };
    });

    setRows(mappedRows);
  }, [loan]);

  // Live totals
  const totalLoanAmount = useMemo(() => {
    return rows.reduce((sum, r) => sum + (Number(r.amountDue) || 0), 0);
  }, [rows]);

  const totalPaidAmount = useMemo(() => {
    return rows.reduce((sum, r) => (isStatusPaid(r.status) ? sum + (Number(r.amountDue) || 0) : sum), 0);
  }, [rows]);

  const paidRowsCount = useMemo(() => {
    return rows.filter((r) => isStatusPaid(r.status)).length;
  }, [rows]);

  const pendingRowsCount = useMemo(() => {
    return rows.length - paidRowsCount;
  }, [rows, paidRowsCount]);

  const totalPendingAmount = useMemo(() => {
    return Math.max(0, totalLoanAmount - totalPaidAmount);
  }, [totalLoanAmount, totalPaidAmount]);

  // Auto-adjust top loan status when all installments are fully paid or unpaid
  useEffect(() => {
    if (rows.length === 0) return;
    if (totalPendingAmount === 0 && paidRowsCount === rows.length && paidRowsCount > 0) {
      setStatus('Closed');
    } else if (status === 'Closed' && totalPendingAmount > 0) {
      setStatus('Active');
    }
  }, [totalPendingAmount, paidRowsCount, rows.length]);

  // Only companies persisted against this loan are eligible spreadsheet
  // columns. The global company directory is never rendered as blank columns.
  const linkedCompanyColumns = useMemo(() => {
    const linked = new Map<string, CompanyColumnDef>();
    const addCompany = (codeOrId: string, name?: string, isOutsideParty?: boolean) => {
      const directoryCompany = companies.find(
        (candidate) => candidate.id === codeOrId || candidate.shortCode.toUpperCase() === normalizeCompanyCode(codeOrId),
      );
      const code = normalizeCompanyCode(directoryCompany?.shortCode || codeOrId);
      if (!code || linked.has(code)) return;
      linked.set(code, {
        key: code,
        label: directoryCompany?.name || name || code,
        isOutside: directoryCompany?.isOutsideParty ?? Boolean(isOutsideParty),
      });
    };

    (loan?.splits || []).forEach((split) => {
      if ((split.splitPercent || 0) > 0 || (split.splitAmount || 0) > 0) {
        addCompany(split.companyCode || split.companyId, split.companyName, split.isOutsideParty);
      }
    });
    rows.forEach((row) => {
      Object.entries(row.companyValues).forEach(([code, amount]) => {
        if (Number(amount) > 0) addCompany(code);
      });
    });

    return Array.from(linked.values());
  }, [companies, loan, rows]);

  const activeCompanyKeys = useMemo(
    () => new Set(linkedCompanyColumns.map((column) => column.key)),
    [linkedCompanyColumns],
  );

  const companySums = useMemo(() => {
    return linkedCompanyColumns.reduce<Record<string, number>>((sums, column) => {
      sums[column.key] = rows.reduce((sum, row) => sum + (Number(row.companyValues[column.key]) || 0), 0);
      return sums;
    }, {});
  }, [linkedCompanyColumns, rows]);

  const visibleCompanyColumns = useMemo(() => {
    if (categoryFilter === 'ASR_ONLY') return linkedCompanyColumns.filter((column) => !column.isOutside);
    if (categoryFilter === 'OUTSIDE_ONLY') return linkedCompanyColumns.filter((column) => column.isOutside);
    return linkedCompanyColumns;
  }, [categoryFilter, linkedCompanyColumns]);

  const gridRows = useMemo(() => {
    return rows.map((_, rowIndex) => {
      const keys = [
        `${rowIndex}:place`,
        `${rowIndex}:depName`,
        `${rowIndex}:chqNo`,
        `${rowIndex}:amountDue`,
      ];
      visibleCompanyColumns.forEach((column) => {
        if (activeCompanyKeys.has(column.key)) {
          keys.push(`${rowIndex}:${String(column.key)}`);
        }
      });
      keys.push(`${rowIndex}:remarks`);
      return keys;
    });
  }, [rows.length, visibleCompanyColumns, activeCompanyKeys]);

  const gridCellKeys = useMemo(() => gridRows.flat(), [gridRows]);

  const registerGridCell = (key: string) => (element: HTMLInputElement | null) => {
    if (element) {
      gridCellRefs.current.set(key, element);
    } else {
      gridCellRefs.current.delete(key);
    }
  };

  const focusGridCell = (key: string | undefined) => {
    if (!key) return;
    requestAnimationFrame(() => {
      const nextCell = gridCellRefs.current.get(key);
      nextCell?.focus();
      nextCell?.select();
    });
  };

  const focusNextGridCell = (key: string) => {
    const nextKey = gridCellKeys[gridCellKeys.indexOf(key) + 1];
    focusGridCell(nextKey);
  };

  const navigateGridCell = (key: string, direction: 'left' | 'right' | 'up' | 'down') => {
    const rowIndex = gridRows.findIndex((row) => row.includes(key));
    if (rowIndex === -1) return;
    const columnIndex = gridRows[rowIndex].indexOf(key);
    const rowDelta = direction === 'up' ? -1 : direction === 'down' ? 1 : 0;
    const columnDelta = direction === 'left' ? -1 : direction === 'right' ? 1 : 0;
    const targetRow = gridRows[rowIndex + rowDelta];
    if (!targetRow) return;
    const targetKey = targetRow[columnIndex + columnDelta];
    focusGridCell(targetKey);
  };

  // Check row validation mismatches
  const rowMismatches = useMemo(() => {
    return rows.map((r) => {
      const splitSum = Object.values(r.companyValues).reduce((sum, amount) => sum + (Number(amount) || 0), 0);

      const amt = Number(r.amountDue) || 0;
      const isMismatch = splitSum > 0 && Math.abs(amt - splitSum) > 0.01;
      return {
        seqNo: r.seqNo,
        splitSum,
        amt,
        diff: amt - splitSum,
        isMismatch,
      };
    });
  }, [rows]);

  const hasAnyMismatches = rowMismatches.some((m) => m.isMismatch);

  // Capital limit & required validations
  const hasExceededCapital = useMemo(() => {
    return rows.some((r) => (Number(r.amountDue) || 0) > capitalAmount) || totalLoanAmount > capitalAmount;
  }, [rows, totalLoanAmount, capitalAmount]);

  const hasEmptyOrZeroAmount = useMemo(() => {
    return rows.some((r) => !r.amountDue || Number(r.amountDue) <= 0);
  }, [rows]);

  const isTotalEqualCapital = Math.abs(totalLoanAmount - capitalAmount) < 0.01;

  // Validation error message
  const validationError = useMemo(() => {
    if (hasExceededCapital) {
      return `Amount cannot exceed capital amount (₹${capitalAmount.toLocaleString('en-IN')})`;
    }
    if (hasEmptyOrZeroAmount) {
      return 'Loan amount is required. Installment amount cannot be empty or zero.';
    }
    if (!isTotalEqualCapital) {
      const diff = capitalAmount - totalLoanAmount;
      return `Total installments (₹${totalLoanAmount.toLocaleString('en-IN')}) must equal capital amount (₹${capitalAmount.toLocaleString('en-IN')}). Difference: ₹${Math.abs(diff).toLocaleString('en-IN')}`;
    }
    if (hasAnyMismatches) {
      return 'Some individual row company splits do not sum to their installment amount.';
    }
    return null;
  }, [hasExceededCapital, hasEmptyOrZeroAmount, isTotalEqualCapital, hasAnyMismatches, capitalAmount, totalLoanAmount]);

  const isSaveDisabled = Boolean(validationError) || isSaving;

  // Funding company split ratios for this loan
  const loanSplitRatios = useMemo(() => {
    const ratios: Record<string, number> = {};

    // 1. From loan.splits
    const validSplits = (loan?.splits || []).filter(
      (sp) => (sp.splitPercent || 0) > 0 || (sp.splitAmount || 0) > 0
    );

    if (validSplits.length > 0) {
      const totalPct = validSplits.reduce((sum, sp) => sum + (sp.splitPercent || 0), 0);
      validSplits.forEach((sp) => {
        const k = normalizeCompanyCode(sp.companyCode || sp.companyId || sp.companyName || '');
        if (k) ratios[k] = totalPct > 0 ? (sp.splitPercent || 0) / totalPct : (sp.splitAmount || 1) / (loan?.totalAmount || 1);
      });
      return ratios;
    }

    // 2. From installments mapped on load
    if (loan?.installments && loan.installments.length > 0) {
      const sums: Record<string, number> = {};
      let totalAll = 0;
      loan.installments.forEach((inst) => {
        const sp = inst.companySplits || {};
        Object.entries(sp).forEach(([code, amt]) => {
          const k = normalizeCompanyCode(code);
          if (k && Number(amt) > 0) {
            sums[k] = (sums[k] || 0) + Number(amt);
            totalAll += Number(amt);
          }
        });
      });

      if (totalAll > 0) {
        Object.entries(sums).forEach(([k, s]) => {
          ratios[k] = s / totalAll;
        });
        return ratios;
      }
    }

    // 3. Fallback to equal split among active companies
    const activeList = Array.from(activeCompanyKeys);
    if (activeList.length > 0) {
      activeList.forEach((k) => {
        ratios[k] = 1 / activeList.length;
      });
    }

    return ratios;
  }, [loan, activeCompanyKeys]);

  // Distribute splits helper based on established loan ratio
  const distributeSplits = (amt: number, row: EditableInstallmentRow) => {
    const nextCompanyValues: Record<string, number> = {};
    activeCompanyKeys.forEach((key) => {
      nextCompanyValues[key] = 0;
    });

    if (amt <= 0) {
      row.companyValues = nextCompanyValues;
      return row;
    }

    const entries = Object.entries(loanSplitRatios).filter(
      ([k, ratio]) => (ratio || 0) > 0 && activeCompanyKeys.has(k)
    );

    if (entries.length === 0) {
      row.companyValues = nextCompanyValues;
      return row;
    }

    const totalRatio = entries.reduce((sum, [_, r]) => sum + r, 0);
    let allocated = 0;

    entries.forEach(([key, ratio], idx) => {
      if (idx === entries.length - 1) {
        nextCompanyValues[key] = Math.max(0, amt - allocated);
      } else {
        const normalizedRatio = totalRatio > 0 ? ratio / totalRatio : 1 / entries.length;
        const share = Math.round(amt * normalizedRatio);
        nextCompanyValues[key] = share;
        allocated += share;
      }
    });

    row.companyValues = nextCompanyValues;
    return row;
  };

  // Update cell handler
  const handleCellChange = (index: number, field: keyof EditableInstallmentRow | string, val: string | number) => {
    setRows((prev) => {
      const next = [...prev];
      const currentRow = next[index];
      if (!currentRow) return prev;

      if (field === 'amountDue') {
        const newAmt = Number(val) || 0;
        const updatedRow: EditableInstallmentRow = { ...currentRow, amountDue: newAmt };

        if (newAmt <= 0) {
          updatedRow.companyValues = Object.fromEntries(Array.from(activeCompanyKeys).map((key) => [key, 0]));
        } else {
          distributeSplits(newAmt, updatedRow);
        }

        next[index] = updatedRow;
        return next;
      }

      if (activeCompanyKeys.has(field)) {
        next[index] = {
          ...currentRow,
          companyValues: { ...currentRow.companyValues, [field]: Number(val) || 0 },
        };
        return next;
      }

      next[index] = { ...currentRow, [field]: val };
      return next;
    });
  };

  const handlePaymentThroughChange = (index: number, value: string) => {
    setRows((prev) => prev.map((row, rowIndex) => {
      if (rowIndex !== index) return row;
      if (value.toUpperCase() !== 'CHEQUE') {
        return { ...row, paymentThrough: value, chqNo: '', registerCode: '', borrowerCode: '' };
      }
      return { ...row, paymentThrough: value };
    }));
  };

  // Auto-balance remaining difference to capital
  const handleAutoBalanceRemainder = () => {
    const diff = capitalAmount - totalLoanAmount;
    if (diff <= 0) return;

    const nextSeq = rows.length + 1;
    const lastDate = rows.length > 0 ? rows[rows.length - 1].dueDate : '2026-07-01';

    const autoRow: EditableInstallmentRow = {
      id: `INST-NEW-BAL-${Date.now()}-${nextSeq}`,
      seqNo: nextSeq,
      dueDate: lastDate,
      amountDue: diff,
      status: 'Pending',
      recdDate: '',
      paymentThrough: '',
      chqNo: '',
      depositDate: '',
      registerCode: '',
      borrowerCode: '',
      place: place || 'CHENNAI',
      depName: '',
      remarks: 'Auto-balanced remainder',
      companyValues: {},
    };

    distributeSplits(diff, autoRow);
    setRows((prev) => [...prev, autoRow]);
    showToast(
      'Remainder Balanced',
      `Added EMI #${nextSeq} with ₹${diff.toLocaleString('en-IN')} to equal capital amount of ₹${capitalAmount.toLocaleString('en-IN')}.`,
      'success'
    );
  };

  // Add new EMI row
  const handleAddRow = () => {
    const nextSeq = rows.length + 1;
    let nextDate = '2026-07-01';
    if (rows.length > 0) {
      const lastDate = rows[rows.length - 1].dueDate;
      nextDate = lastDate || '2026-07-01';
    }

    const remaining = Math.max(0, capitalAmount - totalLoanAmount);
    const defaultAmt = remaining > 0 ? remaining : rows.length > 0 ? rows[0].amountDue : 50000;

    const newRow: EditableInstallmentRow = {
      id: `INST-NEW-${Date.now()}-${nextSeq}`,
      seqNo: nextSeq,
      dueDate: nextDate,
      amountDue: defaultAmt,
      status: 'Pending',
      recdDate: '',
      paymentThrough: '',
      chqNo: '',
      depositDate: '',
      registerCode: '',
      borrowerCode: '',
      place: place || 'CHENNAI',
      depName: '',
      remarks: '',
      companyValues: {},
    };

    distributeSplits(defaultAmt, newRow);
    setRows((prev) => [...prev, newRow]);
  };

  // Delete row
  const handleDeleteRow = (index: number) => {
    if (rows.length <= 1) {
      showToast('Action Blocked', 'A loan must have at least one installment.', 'warning');
      return;
    }
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.map((r, i) => ({ ...r, seqNo: i + 1 }));
    });
  };

  // Auto-balance row splits based on initial percentages
  const handleAutoBalanceRow = (index: number) => {
    const row = rows[index];
    if (!row) return;
    const amt = Number(row.amountDue) || 0;
    if (amt <= 0) return;

    const updatedRow = { ...row, companyValues: {} };

    distributeSplits(amt, updatedRow);

    setRows((prev) => {
      const next = [...prev];
      next[index] = updatedRow;
      return next;
    });
    showToast('Row Balanced', `EMI #${row.seqNo} company splits aligned to loan ratio.`, 'info');
  };

  // Save changes back to Turso Cloud DB in one atomic transaction
  const handleSave = async () => {
    if (!loan) return;
    if (!customerName.trim()) {
      showToast('Validation Error', 'Customer / Client Name is required.', 'warning');
      return;
    }
    if (validationError) {
      showToast('Validation Error', validationError, 'warning');
      return;
    }

    setIsSaving(true);

    const payload = {
      customerName: customerName.trim(),
      customerClosingBalance,
      codeNo: [codePrefix.trim(), codeValue.trim()].filter(Boolean).join('-') || undefined,
      place: place.trim() || 'CHENNAI',
      status,
      frequency,
      startDate: startDate || new Date().toISOString().slice(0, 10),
      disbursedAmount: disbursedAmount !== '' && disbursedAmount !== null ? Number(disbursedAmount) : null,
      interestAmount: interestAmount !== '' && interestAmount !== null ? Number(interestAmount) : null,
      openingBalance,
      openingBalanceType,
      installments: rows.map((r) => {
        const companySplits = Object.entries(r.companyValues).reduce<Record<string, number>>((splits, [code, amount]) => {
          if (Number(amount) > 0) splits[code] = Number(amount);
          return splits;
        }, {});

        return {
          id: r.id && !r.id.startsWith('INST-NEW') ? r.id : undefined,
          seqNo: Number(r.seqNo),
          dueDate: r.dueDate,
          amountDue: Number(r.amountDue) || 0,
          status: normalizeStatus(r.status),
          recdDate: r.recdDate && r.recdDate.trim() ? r.recdDate.trim() : null,
          paymentThrough: r.paymentThrough || null,
          chqNo: r.chqNo && r.chqNo.trim() ? r.chqNo.trim() : null,
          depositDate: r.depositDate && r.depositDate.trim() ? r.depositDate.trim() : null,
          registerCode: r.registerCode && r.registerCode.trim() ? r.registerCode.trim() : null,
          borrowerCode: r.borrowerCode && r.borrowerCode.trim() ? r.borrowerCode.trim() : null,
          place: r.place || place || 'CHENNAI',
          depName: r.depName && r.depName.trim() ? r.depName.trim() : null,
          bank: r.bank && r.bank.trim() ? r.bank.trim() : null,
          remarks: r.remarks && r.remarks.trim() ? r.remarks.trim() : null,
          companySplits,
        };
      }),
    };

    try {
      const result = await updateFullLoan(loan.id, payload);
      setIsSaving(false);

      if (result) {
        showToast('Saved Successfully', 'Loan edits and balanced installments synced to database.', 'success');
        onClose();
      }
    } catch (err: any) {
      setIsSaving(false);
      showToast('Save Failed', err.message || 'Error updating loan.', 'error');
    }
  };

  if (!isOpen || !loan) return null;

  const remainingDiff = capitalAmount - totalLoanAmount;

  return (
    <ModalFrame onClose={onClose} dismissible={!(isSaving)} className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className={`${styles.modalShell} loan-spreadsheet-modal rounded-2xl w-full max-w-[99vw] h-[97vh] sm:h-[96vh] flex flex-col overflow-hidden motion-modal`}>
        {/* ─── Excel Modal Top Toolbar ─── */}
        <div className={`${styles.modalHeader} p-3 sm:px-5 sm:py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5 sm:gap-3 shrink-0`}>
          <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
            <div className={`${styles.headerIconBox} w-8 h-8 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 sm:mt-0`}>
              <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 flex-1">
                  <h2 className="text-sm sm:text-base font-bold text-slate-900 font-serif leading-snug break-words" title={loan.customerName}>
                    Spreadsheet: {loan.customerName}
                  </h2>
                  <span className="font-mono text-[10px] sm:text-xs font-bold px-2 py-0.5 rounded bg-[#701A35] text-white shrink-0">
                    {loan.codeNo || loan.id}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  className="md:hidden p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer shrink-0"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                <span className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 flex items-center gap-1 shrink-0 shadow-2xs">
                  <span className="text-amber-800">Capital:</span>
                  <MoneyDisplay amount={capitalAmount} size="xs" amountClassName="text-amber-950 font-bold" />
                </span>

                {totalPaidAmount > 0 && (
                  <span className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-300 flex items-center gap-1 shrink-0 shadow-2xs transition-all animate-in fade-in duration-150">
                    <span className="text-emerald-800">Paid:</span>
                    <MoneyDisplay amount={totalPaidAmount} size="xs" amountClassName="text-emerald-950 font-bold" />
                  </span>
                )}

                <span className={`font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 shadow-2xs transition-all duration-150 ${
                  totalPendingAmount === 0
                    ? 'bg-emerald-100 text-emerald-950 border-emerald-300'
                    : 'bg-rose-100 text-rose-950 border-rose-300'
                }`}>
                  <span className={totalPendingAmount === 0 ? 'text-emerald-800' : 'text-rose-800'}>Closing:</span>
                  <MoneyDisplay
                    amount={totalPendingAmount}
                    size="xs"
                    amountClassName={totalPendingAmount === 0 ? 'text-emerald-950 font-bold' : 'text-rose-950 font-bold'}
                  />
                </span>

                {openingBalance > 0 && (
                  <span className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-950 border border-blue-200 flex items-center gap-1 shrink-0 shadow-2xs">
                    <span className="text-blue-800">Opening {openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}:</span>
                    <MoneyDisplay amount={openingBalance} size="xs" amountClassName="text-blue-950 font-bold" />
                  </span>
                )}
              </div>

              <p className="text-[10px] sm:text-[11px] text-slate-500 font-mono mt-1 hidden lg:block">
                Capital Limit: ₹{capitalAmount.toLocaleString('en-IN')} ({numberToIndianWords(capitalAmount)}) • Paid: ₹{totalPaidAmount.toLocaleString('en-IN')} ({paidRowsCount} Paid) • Pending: ₹{totalPendingAmount.toLocaleString('en-IN')} ({pendingRowsCount} EMIs) • Atomic Sync
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:flex items-center gap-2 shrink-0 w-full md:w-auto">
            <button
              type="button"
              onClick={handleAddRow}
              className={`${styles.insertRowBtn} px-3 sm:px-3.5 py-2 text-xs font-bold rounded-xl shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer btn-press whitespace-nowrap`}
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#C5A059]" />
              <span>Insert Row</span>
            </button>

            <button
              type="button"
              onClick={handleSave}
              disabled={isSaveDisabled}
              title={validationError || 'Save loan changes'}
              className={`${styles.saveSyncBtn} px-3 sm:px-5 py-2 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed btn-press whitespace-nowrap`}
            >
              <Save className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-200" />
              <span>{isSaving ? 'Saving...' : 'Save & Sync'}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="hidden md:inline-flex p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition-colors cursor-pointer btn-press"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* ─── Validation Error Banner (When Capital Exceeded, Zero Amount, or Total Mismatch) ─── */}
        {validationError && (
          <div className="px-4 py-2 bg-rose-100 border-b border-rose-300 text-rose-900 text-xs font-bold font-mono flex items-center justify-between shrink-0 flex-wrap gap-2 animate-in fade-in duration-100">
            <div className="flex items-center gap-2 flex-wrap">
              <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
              <span>{validationError}</span>
              {remainingDiff > 0 && (
                <button
                  type="button"
                  onClick={handleAutoBalanceRemainder}
                  className="px-2.5 py-0.5 rounded-md bg-[#701A35] hover:bg-[#5C142B] text-white text-[11px] font-bold shadow-xs cursor-pointer transition-colors"
                >
                  + Auto-Add Remainder Row (₹{remainingDiff.toLocaleString('en-IN')})
                </button>
              )}
            </div>
            <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-rose-200 text-rose-900 border border-rose-400">
              Save Blocked
            </span>
          </div>
        )}

        {/* ─── Unified Scrollable Workspace (Details + Filter + Full-Height Table) ─── */}
        <div className={styles.workspaceScroll}>
        {/* ─── Mobile Properties Bar Collapsible Toggle ─── */}
        <div className={`sm:hidden px-3.5 py-2 ${styles.mobilePropsBar} flex items-center justify-between gap-2`}>
          <button
            type="button"
            onClick={() => setIsPropsExpanded(!isPropsExpanded)}
            className="flex items-center gap-1.5 text-xs font-bold text-[#701A35] cursor-pointer whitespace-nowrap"
          >
            <span>{isPropsExpanded ? '▲ Hide Loan Info' : '▼ Loan Details & Summary'}</span>
          </button>
          <span className="text-[10px] font-mono text-slate-400 truncate max-w-[140px]">
            {loan.codeNo ? `${loan.codeNo} · ` : ''}{place || 'CHENNAI'}
          </span>
        </div>

        {/* ─── Structured 2-Card Executive Metadata Grid ─── */}
        <div className={`${styles.metaSection} ${styles.metaControlWrap} ${styles.metaTwoCardsGrid} ${isPropsExpanded ? '' : styles.metaHiddenMobile} ${!isDesktopDetailsOpen ? styles.metaHiddenDesktop : ''} px-3.5 sm:px-5 py-2 sm:py-2.5 text-xs`}>
          {/* Card 1: Borrower & Loan Terms */}
          <div className={`${styles.metaGroupBox} min-w-0 flex flex-col justify-between`}>
            <div className={styles.metaGroupHeader}>
              <span>Borrower &amp; Schedule Terms</span>
              <span className="font-mono text-[9px] font-semibold opacity-75 normal-case">Identity · Timing · Status</span>
            </div>

            <div className="space-y-2.5">
              {/* Row 1: Borrower Name + Code No */}
              <div className={styles.metaSubGrid2}>
                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Borrower Name *</span>
                  </label>
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className={`${styles.metaInput} font-bold uppercase`}
                  />
                </div>

                <div className="min-w-0" title="Saved as Prefix-Code, for example TN-101">
                  <label className={styles.metaLabel}>
                    <span>Code No (Optional)</span>
                    <span className="text-[9px] font-normal text-slate-400 normal-case">e.g. TN-101</span>
                  </label>
                  <div className={styles.metaCodeRow}>
                    <div className={`${styles.metaCodePrefixWrap} min-w-0`}>
                      <DatabaseSelect
                        optionType="BORROWER_CODE_PREFIX"
                        value={codePrefix}
                        onChange={setCodePrefix}
                        placeholder="Prefix"
                        allowManage
                        className="h-9 bg-white text-slate-800"
                      />
                    </div>
                    <input
                      type="text"
                      value={codeValue}
                      onChange={(event) => setCodeValue(event.target.value)}
                      placeholder="101 or A12"
                      className={styles.metaInput}
                    />
                  </div>
                </div>
              </div>

              {/* Row 2: Place + Start Date + Frequency + Status (4 uniform columns) */}
              <div className={styles.metaSubGrid4}>
                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Place</span>
                  </label>
                  <input
                    type="text"
                    value={place}
                    onChange={(e) => setPlace(e.target.value)}
                    className={styles.metaInput}
                  />
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Start Date</span>
                  </label>
                  <DatePicker
                    value={startDate}
                    onChange={setStartDate}
                    theme={theme}
                    size="sm"
                    className="w-full"
                    buttonClassName="w-full h-9 py-1.5 text-xs"
                  />
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Frequency</span>
                  </label>
                  <CustomSelect
                    value={frequency}
                    options={FREQUENCY_OPTIONS}
                    onChange={handleFrequencyChange}
                    size="sm"
                    noTruncate
                    buttonClassName="bg-white border-slate-300 h-9 py-1.5"
                  />
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Status</span>
                  </label>
                  <CustomSelect
                    value={status}
                    options={LOAN_STATUS_OPTIONS}
                    onChange={(val) => setStatus(val as TopLoanStatus)}
                    size="sm"
                    buttonClassName="bg-white border-slate-300 h-9 py-1.5"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Capital & Ledger Balances */}
          <div className={`${styles.metaGroupBox} min-w-0 flex flex-col justify-between`}>
            <div className={styles.metaGroupHeader}>
              <span>Capital &amp; Ledger Balances</span>
              <span className="font-mono text-[9px] font-semibold opacity-75 normal-case">Principal · Interest · Closing</span>
            </div>

            <div className="space-y-2.5">
              {/* Row 1: Paid/Disbursed + Interest (2 clean equal halves) */}
              <div className={styles.metaSubGrid2}>
                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Paid / Disbursed (₹)</span>
                  </label>
                  <FastGridCellInput
                    value={disbursedAmount}
                    numeric
                    placeholder="e.g. 8,50,000"
                    onCommit={(value) => {
                      const raw = String(value ?? '').trim();
                      const val = raw === '' ? '' : Number(value) || 0;
                      setDisbursedAmount(val);
                      if (raw !== '' && typeof val === 'number' && val > 0 && capitalAmount > 0 && val <= capitalAmount) {
                        setInterestAmount(capitalAmount - val);
                      }
                    }}
                    className={`${styles.metaInput} font-mono font-bold`}
                  />
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Interest (₹)</span>
                    <span className="text-[9px] text-[#C5A059] font-extrabold">ASR Profit</span>
                  </label>
                  <FastGridCellInput
                    value={interestAmount}
                    numeric
                    placeholder="e.g. 1,50,000"
                    onCommit={(value) => {
                      const raw = String(value ?? '').trim();
                      const val = raw === '' ? '' : Number(value) || 0;
                      setInterestAmount(val);
                      if (raw !== '' && typeof val === 'number' && val > 0 && capitalAmount > 0 && val <= capitalAmount) {
                        setDisbursedAmount(capitalAmount - val);
                      }
                    }}
                    className={`${styles.metaInput} ${styles.metaAccentGold} font-mono font-bold`}
                  />
                </div>
              </div>

              {/* Row 2: Opening Balance + Loan Closing + Customer Closing (3 balanced columns) */}
              <div className={styles.metaSubGrid3Balanced}>
                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Opening Balance (₹)</span>
                  </label>
                  <div className="flex min-w-0 gap-1.5">
                    <FastGridCellInput
                      key={`${loan?.id ?? 'loan'}-${openingBalance}`}
                      value={openingBalance}
                      numeric
                      placeholder="e.g. 25,000"
                      onCommit={(value) => setOpeningBalance(Math.max(0, Number(value) || 0))}
                      className={`${styles.metaInput} ${styles.metaAccentGold} min-w-0 flex-1 font-mono font-bold`}
                    />
                    <CustomSelect
                      value={openingBalanceType}
                      options={[
                        { value: 'DEBIT', label: 'Dr' },
                        { value: 'CREDIT', label: 'Cr' },
                      ]}
                      onChange={(val) => setOpeningBalanceType(val as 'DEBIT' | 'CREDIT')}
                      size="sm"
                      className="w-[70px] shrink-0"
                      buttonClassName="h-9 bg-white border-slate-300 px-2"
                      menuClassName="w-[76px]"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Loan Closing (₹)</span>
                  </label>
                  <div className={`${styles.metaInput} flex items-center font-mono font-extrabold ${
                    totalPendingAmount === 0 ? styles.metaClosingPaid : styles.metaClosingDue
                  }`}>
                    ₹{totalPendingAmount.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Customer Closing (₹)</span>
                  </label>
                  <FastGridCellInput
                    value={customerClosingBalance}
                    numeric
                    placeholder="e.g. 25,000"
                    onCommit={(value) => setCustomerClosingBalance(Math.max(0, Number(value) || 0))}
                    className={`${styles.metaInput} ${styles.metaAccentIndigo} font-mono font-bold`}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ─── Filter & Balance Status Bar ─── */}
        <div className={`${styles.filterToolbar} px-3 sm:px-5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs shrink-0`}>
          <div className="flex items-center gap-2 min-w-0 w-full sm:w-auto">
            <span className="hidden md:inline text-[10px] font-bold text-slate-500 font-mono uppercase shrink-0">View Columns:</span>
            <div className={`${styles.tabGroup} max-w-full`}>
              {([
                { id: 'ALL', label: `All Companies (${linkedCompanyColumns.length})` },
                { id: 'SELECTED_ONLY', label: `Selected (${activeCompanyKeys.size})` },
                { id: 'ASR_ONLY', label: `ASR (${linkedCompanyColumns.filter((column) => !column.isOutside).length})` },
                { id: 'OUTSIDE_ONLY', label: `Outside (${linkedCompanyColumns.filter((column) => column.isOutside).length})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`${styles.tabBtn} font-mono cursor-pointer ${
                    categoryFilter === tab.id ? styles.tabBtnActive : ''
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 w-full sm:w-auto">
            {isTotalEqualCapital && !hasAnyMismatches ? (
              <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[11px] font-bold border border-emerald-300 flex items-center gap-1 shadow-2xs">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Balanced
              </span>
            ) : (
              <span className="px-2.5 py-1 rounded-md bg-rose-100 text-rose-800 font-mono text-[11px] font-bold border border-rose-300 flex items-center gap-1 shadow-2xs">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-700" /> Capital Mismatch
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDesktopDetailsOpen((prev) => !prev)}
                className={`${styles.detailsToggleBtn} hidden sm:inline-flex items-center gap-1 font-mono cursor-pointer`}
                title={isDesktopDetailsOpen ? 'Collapse loan details to view more EMIs' : 'Expand loan details'}
              >
                {isDesktopDetailsOpen ? '▲ Hide Loan Info' : '▼ Show Loan Info'}
              </button>
              <span className="lg:hidden text-[10px] font-mono text-slate-400">← Swipe grid →</span>
              <span className="text-[11px] font-mono text-slate-500 font-bold">{rows.length} {rows.length === 1 ? 'Row' : 'Rows'}</span>
            </div>
          </div>
        </div>

        {/* ─── Excel Main Data Grid Table (Zero Horizontal Scroll on Desktop; Scrollable on Narrow Viewports) ─── */}
        <div className={styles.sheetScroller}>
          <table className={`${styles.sheetTable} ${visibleCompanyColumns.length <= 3 ? styles.sheetTableFit : ''}`}>
            {/* Table Header */}
            <thead className="font-mono sticky top-0 z-20 shadow-2xs">
              <tr className={styles.sheetTheadRow}>
                <th className={`${styles.sheetTh} ${styles.sheetStickySeqTh} w-[36px] text-center`}>#</th>
                <th className={`${styles.sheetTh} w-[124px]`}>Due Date</th>
                <th className={`${styles.sheetTh} w-[80px]`}>Place</th>
                <th className={`${styles.sheetTh} w-[68px]`}>Dep Name</th>
                <th className={`${styles.sheetTh} ${styles.colAmountTh} w-[104px] text-right font-bold`}>Amount Due (₹)</th>
                <th className={`${styles.sheetTh} w-[92px] text-center`}>Status</th>
                <th className={`${styles.sheetTh} w-[124px]`}>Recd Date</th>
                <th className={`${styles.sheetTh} w-[112px]`}>Payment Through</th>
                <th className={`${styles.sheetTh} w-[124px]`}>Payment Date</th>

                {/* Dynamic Funding Company Headers */}
                {visibleCompanyColumns.map((col) => {
                  const isSelected = activeCompanyKeys.has(col.key);
                  return (
                    <th
                      key={col.key}
                      className={`${styles.sheetTh} text-right w-[94px] transition-colors ${
                        !isSelected
                          ? 'opacity-50 select-none'
                          : col.isOutside
                          ? `${styles.colOutsideTh} font-bold`
                          : `${styles.colAsrTh} font-bold`
                      }`}
                    >
                      <div className="flex items-start justify-end gap-1 leading-tight">
                        <span className="break-words">{col.label}</span>
                        {!isSelected && <span className="text-[9px] text-slate-400 font-mono font-normal">(off)</span>}
                      </div>
                    </th>
                  );
                })}

                <th className={`${styles.sheetTh} w-[88px]`}>Remarks</th>
                <th className={`${styles.sheetTh} w-[76px] text-center`}>Action</th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="font-mono text-xs">
              {rows.map((row, idx) => {
                const validation = rowMismatches[idx] || { isMismatch: false };
                const isRowPaid = isStatusPaid(row.status);
                const isOverCapital = (Number(row.amountDue) || 0) > capitalAmount;

                return (
                  <tr
                    key={row.id || row.seqNo}
                    className={`transition-colors ${
                      isOverCapital
                        ? 'bg-rose-100/90'
                        : isRowPaid
                        ? 'bg-emerald-100/90 hover:bg-emerald-200/80 font-bold'
                        : validation.isMismatch
                        ? 'bg-rose-50/60'
                        : idx % 2 === 0
                        ? 'bg-white'
                        : 'bg-[#FAF9F6]'
                    } hover:bg-amber-50/40`}
                  >
                    {/* S.No */}
                    <td className={`${styles.sheetTd} p-0 text-center font-bold sticky left-0 z-10 ${
                      isRowPaid ? 'bg-emerald-200/90 text-emerald-950 font-black' : 'bg-[#F4F1EA] text-slate-500'
                    }`}>
                      <div className="py-2">{row.seqNo}</div>
                    </td>

                    {/* Due Date with Custom DatePicker */}
                    <td className={`${styles.sheetTd} ${styles.sheetDateCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <DatePicker
                        value={row.dueDate}
                        onChange={(d) => handleCellChange(idx, 'dueDate', d)}
                        theme={theme}
                        size="sm"
                        compact={true}
                        className="w-full"
                        buttonClassName={`w-full text-xs ${isRowPaid ? 'bg-emerald-50/90 text-emerald-950 font-bold border-emerald-300' : ''}`}
                      />
                    </td>

                    {/* Place */}
                    <td className={`${styles.sheetTd} p-0 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <FastGridCellInput
                        value={row.place}
                        onCommit={(value) => handleCellChange(idx, 'place', String(value))}
                        onEnter={() => focusNextGridCell(`${idx}:place`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:place`, direction)}
                        registerRef={registerGridCell(`${idx}:place`)}
                        className={`w-full h-full px-2.5 py-2.5 bg-transparent focus:bg-white focus:outline-2 focus:outline-[#701A35] uppercase ${
                          isRowPaid ? 'text-emerald-950 font-bold' : 'text-slate-800'
                        }`}
                      />
                    </td>

                    {/* Dep Name */}
                    <td className={`${styles.sheetTd} p-0 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <FastGridCellInput
                        value={row.depName}
                        onCommit={(value) => handleCellChange(idx, 'depName', String(value))}
                        onEnter={() => focusNextGridCell(`${idx}:depName`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:depName`, direction)}
                        registerRef={registerGridCell(`${idx}:depName`)}
                        placeholder="DEP"
                        className={`w-full h-full px-2.5 py-2.5 bg-transparent focus:bg-white focus:outline-2 focus:outline-[#701A35] uppercase ${
                          isRowPaid ? 'text-emerald-950 font-black' : 'font-bold text-slate-800'
                        }`}
                      />
                    </td>

                    {/* Amount Due */}
                    <td className={`${styles.sheetTd} p-0 transition-colors ${
                      isOverCapital
                        ? 'bg-rose-200 text-rose-950 font-black'
                        : isRowPaid
                        ? 'bg-emerald-200/90 text-emerald-950 font-black'
                        : 'bg-amber-50/50'
                    }`}>
                      <FastGridCellInput
                        value={row.amountDue}
                        numeric
                        onCommit={(value) => handleCellChange(idx, 'amountDue', Number(value) || 0)}
                        onEnter={() => focusNextGridCell(`${idx}:amountDue`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:amountDue`, direction)}
                        registerRef={registerGridCell(`${idx}:amountDue`)}
                        className={`w-full h-full px-2.5 py-2 text-right bg-transparent focus:bg-white focus:outline-2 ${
                          isOverCapital
                            ? 'text-rose-900 font-black focus:outline-rose-600'
                            : isRowPaid
                            ? 'text-emerald-950 font-black focus:outline-emerald-600'
                            : 'text-slate-900 font-bold focus:outline-amber-600'
                        }`}
                      />
                    </td>

                    {/* Status Dropdown */}
                    <td className={`${styles.sheetTd} p-0.5 text-center ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <CustomSelect
                        value={normalizeStatus(row.status)}
                        options={ROW_STATUS_OPTIONS}
                        onChange={(val) => handleCellChange(idx, 'status', val)}
                        size="sm"
                        buttonClassName={`border-none bg-transparent hover:bg-white/80 focus:bg-white text-xs ${
                          isRowPaid ? 'text-emerald-950 font-black' : 'text-amber-900 font-bold'
                        }`}
                        menuClassName="w-32"
                      />
                    </td>

                    {/* Recd Date */}
                    <td className={`${styles.sheetTd} ${styles.sheetDateCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <DatePicker
                        value={row.recdDate}
                        onChange={(d) => handleCellChange(idx, 'recdDate', d)}
                        theme={theme}
                        size="sm"
                        compact={true}
                        placeholder="—"
                        className="w-full"
                        buttonClassName={`w-full text-xs ${isRowPaid ? 'bg-emerald-50/90 text-emerald-950 font-bold border-emerald-300' : ''}`}
                      />
                    </td>

                    {/* Payment Through */}
                    <td className={`${styles.sheetTd} ${styles.sheetSelectCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <CustomSelect
                        value={row.paymentThrough}
                        options={paymentThroughOptions}
                        onChange={(value) => handlePaymentThroughChange(idx, value)}
                        placeholder="Select"
                        size="sm"
                        noTruncate
                        buttonClassName="h-8 w-full rounded-md border-slate-300 bg-white px-2 text-[11px] text-slate-800"
                        menuClassName="min-w-[9rem]"
                      />
                    </td>

                    {/* Payment Date */}
                    <td className={`${styles.sheetTd} ${styles.sheetDateCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <DatePicker
                        value={row.depositDate}
                        onChange={(date) => handleCellChange(idx, 'depositDate', date)}
                        theme={theme}
                        size="sm"
                        compact={true}
                        placeholder="—"
                        className="w-full"
                        buttonClassName={`w-full text-xs ${isRowPaid ? 'bg-emerald-50/90 text-emerald-950 font-bold border-emerald-300' : ''}`}
                        showPresets={false}
                      />
                    </td>

                    {/* Dynamic Funding Company Cells */}
                    {visibleCompanyColumns.map((col) => {
                      const isSelected = activeCompanyKeys.has(col.key);
                      const val = Number(row.companyValues[col.key]) || 0;

                      if (!isSelected) {
                        return (
                          <td
                            key={col.key}
                            className={`${styles.sheetTd} p-0 select-none ${
                              isRowPaid ? 'bg-emerald-50/40 text-emerald-800/40' : 'bg-slate-100/70 text-slate-300'
                            }`}
                            title={`${col.label} is not a funding company for this loan (non-editable)`}
                          >
                            <div className="w-full h-full px-2.5 py-2 text-right font-mono select-none cursor-not-allowed">
                              —
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={col.key}
                          className={`${styles.sheetTd} p-0 ${
                            isRowPaid
                              ? 'bg-emerald-100/90 text-emerald-950 font-bold'
                              : col.isOutside
                              ? 'bg-purple-50/30'
                              : 'bg-[#701A35]/5'
                          }`}
                        >
                          <FastGridCellInput
                            value={val}
                            numeric
                            placeholder="0"
                            onCommit={(value) => handleCellChange(idx, col.key, Number(value) || 0)}
                            onEnter={() => focusNextGridCell(`${idx}:${String(col.key)}`)}
                            onNavigate={(direction) => navigateGridCell(`${idx}:${String(col.key)}`, direction)}
                            registerRef={registerGridCell(`${idx}:${String(col.key)}`)}
                            className={`w-full h-full px-2.5 py-2 text-right bg-transparent focus:bg-white focus:outline-2 ${
                              col.isOutside
                                ? 'focus:outline-purple-700'
                                : 'focus:outline-[#701A35]'
                            } ${
                              isRowPaid ? 'text-emerald-950 font-bold' : 'text-slate-900 font-semibold'
                            }`}
                          />
                        </td>
                      );
                    })}

                    {/* Remarks */}
                    <td className={`${styles.sheetTd} p-0 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <FastGridCellInput
                        value={row.remarks}
                        onCommit={(value) => handleCellChange(idx, 'remarks', String(value))}
                        onEnter={() => focusNextGridCell(`${idx}:remarks`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:remarks`, direction)}
                        registerRef={registerGridCell(`${idx}:remarks`)}
                        placeholder="Remarks"
                        className={`w-full h-full px-2.5 py-2 bg-transparent focus:bg-white focus:outline-2 focus:outline-[#701A35] text-xs ${
                          isRowPaid ? 'text-emerald-950 font-bold placeholder:text-emerald-800/50' : 'text-slate-700 font-sans'
                        }`}
                      />
                    </td>

                    {/* Actions */}
                    <td className={`${styles.sheetTd} px-1.5 py-1 text-center ${isRowPaid ? 'bg-emerald-100/90' : ''}`}>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleAutoBalanceRow(idx)}
                          className={`${styles.sheetRowBtn} ${styles.sheetRowBtnBalance} cursor-pointer`}
                          title="Auto-balance row"
                          aria-label={`Auto-balance row ${row.seqNo}`}
                        >
                          <RotateCcw className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(idx)}
                          className={`${styles.sheetRowBtn} ${styles.sheetRowBtnDelete} cursor-pointer`}
                          title="Delete row"
                          aria-label={`Delete row ${row.seqNo}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>

            {/* ─── Exact Aligned Footer Totals Row ─── */}
            <tfoot className={`${styles.sheetFooter} font-mono text-xs font-bold text-slate-900 shadow-xs`}>
              <tr>
                <td colSpan={2} className={`${styles.sheetFooterTd} ${styles.sheetFooterSticky} text-left font-extrabold tracking-wide whitespace-nowrap`}>
                  TOTAL · {rows.length} {rows.length === 1 ? 'EMI' : 'EMIs'}
                </td>
                <td className={styles.sheetFooterTd} />
                <td className={styles.sheetFooterTd} />
                <td className={`${styles.sheetFooterTd} text-right font-extrabold whitespace-nowrap tabular-nums ${
                  isTotalEqualCapital ? styles.sheetFooterAmountOk : styles.sheetFooterAmountErr
                }`}>
                  ₹{totalLoanAmount.toLocaleString('en-IN')}
                </td>
                <td className={`${styles.sheetFooterTd} ${styles.sheetFooterPaid} text-center font-bold whitespace-nowrap`}>
                  {paidRowsCount} Paid
                </td>
                <td className={styles.sheetFooterTd} />
                <td className={styles.sheetFooterTd} />
                <td className={styles.sheetFooterTd} />

                {/* Dynamic Funding Company Column Totals */}
                {visibleCompanyColumns.map((col) => {
                  const isSelected = activeCompanyKeys.has(col.key);
                  const sum = companySums[col.key] || 0;
                  return (
                    <td
                      key={col.key}
                      className={`${styles.sheetFooterTd} text-right font-bold transition-colors whitespace-nowrap tabular-nums ${
                        !isSelected
                          ? 'opacity-50'
                          : col.isOutside
                          ? styles.sheetFooterOutside
                          : styles.sheetFooterAsr
                      }`}
                    >
                      {isSelected ? `₹${sum.toLocaleString('en-IN')}` : '—'}
                    </td>
                  );
                })}

                <td className={styles.sheetFooterTd} />
                <td className={`${styles.sheetFooterTd} text-center text-[10px] font-bold tracking-wider uppercase text-emerald-500`}>
                  {isTotalEqualCapital ? 'Ready' : 'Check'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        </div>
      </div>
    </ModalFrame>
  );
};
