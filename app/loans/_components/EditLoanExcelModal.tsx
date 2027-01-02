'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import styles from './EditLoanExcelModal.module.css';
import { useApp } from '@/lib/store';
import { useTheme } from '@/components/providers/ThemeProvider';
import { Loan, AppStatus, LoanStatus, RepaymentFrequency, InstallmentPayment, InstallmentRowType } from '@/lib/types';
import {
  deriveInstallmentStatus,
  getCompanyShareForPaidAmount,
  getInstallmentPaidAmount,
  isPaidStatus,
  isPartialStatus,
} from '@/lib/utils/statusMapping';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
import { ClientProfilePanel } from '@/components/customers/ClientProfilePanel';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { AmountInput } from '@/components/ui/AmountInput';
import { DatePicker, formatDisplayDate } from '@/components/ui/DatePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DatabaseSelect } from '@/components/ui/DatabaseSelect';
import { StatusPill } from '@/components/ui/StatusPill';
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
  Info,
  RotateCcw,
  AlertCircle,
  Users,
  ChevronDown,
  ChevronUp,
  Receipt,
  Pencil,
  Check,
  Layers,
  Wallet,
} from 'lucide-react';

interface EditLoanExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  loan: Loan | null;
}

interface EditableInstallmentRow {
  id?: string;
  seqNo: number;
  rowType: InstallmentRowType;
  splitCompanies: boolean;
  dueDate: string;
  amountDue: number;
  paidAmount: number;
  addPayAmount: number;
  payments: InstallmentPayment[];
  status: AppStatus | string;
  recdDate: string;
  followUpDate: string;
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

function formatAmountWordsTooltip(amount: number, label?: string): string | undefined {
  const num = Number(amount) || 0;
  if (num <= 0) return undefined;
  const words = numberToIndianWords(num);
  return `${label ? `${label}: ` : ''}₹${num.toLocaleString('en-IN')} (${words})`;
}

interface FastGridCellInputProps {
  value: string | number | null | undefined;
  numeric?: boolean;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
  className: string;
  onCommit: (value: string | number) => void;
  onLiveDraft?: (value: string | number) => void;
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
  disabled = false,
  placeholder,
  title,
  className,
  onCommit,
  onLiveDraft,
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

  const liveNumeric = numeric ? parseFormattedNumber(draft || value) : 0;
  const resolvedTitle = title ?? (numeric && liveNumeric > 0 ? formatAmountWordsTooltip(liveNumeric) : undefined);

  return (
    <input
      ref={registerRef}
      type="text"
      disabled={disabled}
      inputMode={numeric ? 'numeric' : undefined}
      value={draft}
      placeholder={placeholder}
      title={resolvedTitle}
      onClick={(event) => event.stopPropagation()}
      onFocus={() => {
        isFocused.current = true;
      }}
      onChange={(event) => {
        const nextValue = numeric
          ? event.currentTarget.value.replace(/[^0-9.]/g, '')
          : event.currentTarget.value;
        setDraft(nextValue);
        onLiveDraft?.(numeric ? parseFormattedNumber(nextValue) : nextValue);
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

FastGridCellInput.displayName = 'FastGridCellInput';

function normalizeCompanyCode(value: string): string {
  return value.trim().toUpperCase();
}

export const ALLOWED_STATUS_LIST: AppStatus[] = ['Pending', 'Partial', 'Cleared', 'NEFT', 'RTGS', 'Cash'];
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
  if (u === 'PARTIAL') return 'Partial';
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
  { value: 'Partial', label: 'Partial', colorClass: 'text-sky-800 font-bold' },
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
  const { updateFullLoan, updateLoanInstallment, showToast, companies, customers, cheques } = useApp();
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
  const latestDisbursedRef = useRef<number | ''>('');
  const latestInterestRef = useRef<number | ''>('');
  const [openingBalance, setOpeningBalance] = useState<number>(0);

  const handleDisbursedUpdate = (value: string | number) => {
    const activeCap = scheduledEmiAmount > 0 ? scheduledEmiAmount : capitalAmount;
    const num = Math.max(0, Math.round(Number(value) || 0));
    const nextDisb: number | '' = num > 0 ? num : '';
    latestDisbursedRef.current = nextDisb;
    setDisbursedAmount(nextDisb);
    if (activeCap > 0 && num <= activeCap) {
      const nextInt = activeCap - num;
      const nextIntVal: number | '' = nextInt > 0 ? nextInt : '';
      latestInterestRef.current = nextIntVal;
      setInterestAmount(nextIntVal);
    }
  };

  const handleInterestUpdate = (value: string | number) => {
    const activeCap = scheduledEmiAmount > 0 ? scheduledEmiAmount : capitalAmount;
    const num = Math.max(0, Math.round(Number(value) || 0));
    const nextInt: number | '' = num > 0 ? num : '';
    latestInterestRef.current = nextInt;
    setInterestAmount(nextInt);
    if (activeCap > 0 && num <= activeCap) {
      const nextPrincipal = activeCap - num;
      latestDisbursedRef.current = nextPrincipal;
      setDisbursedAmount(nextPrincipal);
    }
  };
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

  // Column View Filter & Tick Box Selection & Client Profile Drawer
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'SELECTED_ONLY' | 'ASR_ONLY' | 'OUTSIDE_ONLY'>('SELECTED_ONLY');
  const [isPropsExpanded, setIsPropsExpanded] = useState(false);
  const [isDesktopDetailsOpen, setIsDesktopDetailsOpen] = useState(true);
  const [isClientProfileOpen, setIsClientProfileOpen] = useState(false);
  const [selectedRowSeqs, setSelectedRowSeqs] = useState<Set<number>>(new Set());
  const [expandedPaymentSeqs, setExpandedPaymentSeqs] = useState<Set<number>>(new Set());
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(new Set());
  const [quickPayDrafts, setQuickPayDrafts] = useState<
    Record<number, { amount: number; recdDate: string; paymentThrough: string; chqNo: string; remarks: string; followUpDate?: string }>
  >({});
  const [editingPaymentDraft, setEditingPaymentDraft] = useState<{
    rowIndex: number;
    paymentId: string;
    recdDate: string;
    amount: number;
    paymentThrough: string;
    chqNo: string;
    remarks: string;
  } | null>(null);
  const [pendingDeletePayments, setPendingDeletePayments] = useState<{
    rowIndex: number;
    rowSeqNo: number;
    payments: InstallmentPayment[];
    amountDue: number;
    currentPaid: number;
  } | null>(null);
  const [pendingBulkAction, setPendingBulkAction] = useState<'Pending' | 'Delete' | null>(null);
  const [bulkPayDraft, setBulkPayDraft] = useState<{
    mode: 'MERGE' | 'DISTRIBUTE';
    amount: number;
    recdDate: string;
    paymentThrough: string;
    chqNo: string;
    followUpDate: string;
    remarks: string;
  } | null>(null);
  const [pendingDeleteRowIdx, setPendingDeleteRowIdx] = useState<number | null>(null);
  const [isDeletingPayment, setIsDeletingPayment] = useState(false);
  const [addingPaymentSeq, setAddingPaymentSeq] = useState<number | null>(null);
  const prevLoanIdRef = useRef<string | null>(null);
  const gridCellRefs = useRef(new Map<string, HTMLInputElement>());
  // Tracks uncommitted cell drafts so clicking "Save & Sync" directly after typing always includes latest keystrokes.
  const liveEditsRef = useRef<Map<string, { rowIdx: number; field: string; val: string | number }>>(new Map());

  const linkedCustomer = useMemo(() => {
    if (!loan) return null;
    if (loan.customerId) {
      const byId = customers.find((c) => c.id === loan.customerId);
      if (byId) return byId;
    }
    const cleanName = (loan.customerName || '').trim().toLowerCase();
    return customers.find((c) => c.name.trim().toLowerCase() === cleanName) || null;
  }, [customers, loan]);

  // Capital limit excludes already-saved Penalty rows so late penalties never trigger false Capital Mismatch
  const capitalAmount = useMemo(() => {
    if (!loan) return 0;
    const savedPenaltySum = (loan.installments || [])
      .filter((inst) => inst.rowType === 'PENALTY')
      .reduce((sum, inst) => sum + (Number(inst.amountDue) || 0), 0);
    return Math.max(0, Number(loan.totalAmount || 0) - savedPenaltySum);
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
    const initDisbursed = loan.disbursedAmount != null ? loan.disbursedAmount : '';
    const initInterest = loan.interestAmount != null ? loan.interestAmount : '';
    setDisbursedAmount(initDisbursed);
    setInterestAmount(initInterest);
    latestDisbursedRef.current = initDisbursed;
    latestInterestRef.current = initInterest;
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
      const fallbackChq =
        cheques?.find((c) => c.loanId === loan.id && (c.installmentId === inst.id || c.seqNo === inst.seqNo))?.chequeNumber || '';
      const dueAmt = Number(inst.amountDue || 0);
      const computedPaid = getInstallmentPaidAmount({
        status: inst.status,
        amountDue: dueAmt,
        paidAmount: inst.paidAmount,
      });
      const existingPayments: InstallmentPayment[] = (inst.payments || []).map((p) => ({ ...p }));
      if (existingPayments.length === 0 && computedPaid > 0) {
        existingPayments.push({
          id: `PAY-LEGACY-${inst.id || idx}`,
          installmentId: inst.id || '',
          loanId: loan.id,
          amount: computedPaid,
          recdDate: formatToIso(inst.recdDate) || formatToIso(inst.dueDate) || new Date().toISOString().slice(0, 10),
          paymentThrough: inst.paymentThrough || null,
          chqNo: inst.chqNo || null,
          depositDate: formatToIso(inst.depositDate) || null,
          remarks: inst.remarks || null,
          createdAt: inst.createdAt || new Date().toISOString(),
        });
      }
      const derivedSt =
        computedPaid > 0 && computedPaid < dueAmt
          ? 'Partial'
          : normalizeStatus(inst.status);

      return {
        id: inst.id,
        seqNo: inst.seqNo || idx + 1,
        rowType: inst.rowType === 'PENALTY' ? 'PENALTY' : 'EMI',
        splitCompanies:
          inst.rowType === 'PENALTY'
            ? Object.values(companyValues).some((v) => Number(v) > 0)
            : true,
        dueDate: formatToIso(inst.dueDate) || '2026-07-01',
        amountDue: dueAmt,
        paidAmount: computedPaid,
        addPayAmount: 0,
        payments: existingPayments,
        status: derivedSt,
        recdDate: formatToIso(inst.recdDate) || '',
        followUpDate: !isStatusPaid(derivedSt) && !(dueAmt > 0 && computedPaid >= dueAmt) ? (formatToIso(inst.followUpDate) || '') : '',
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

    const isDifferentLoan = prevLoanIdRef.current !== loan.id;
    prevLoanIdRef.current = loan.id;

    setRows(mappedRows);
    setSelectedPaymentIds(new Set());
    setEditingPaymentDraft(null);
    setPendingDeletePayments(null);
    setPendingBulkAction(null);
    setBulkPayDraft(null);
    setPendingDeleteRowIdx(null);
    if (isDifferentLoan) {
      setSelectedRowSeqs(new Set());
      setExpandedPaymentSeqs(new Set());
      setQuickPayDrafts({});
    }
    liveEditsRef.current.clear();
  }, [loan]);

  // Live totals: keep Scheduled EMI Principal separate from Late Penalty Charges so Capital stays exact
  const scheduledEmiAmount = useMemo(() => {
    return rows.reduce((sum, r) => sum + (r.rowType === 'PENALTY' ? 0 : (Number(r.amountDue) || 0)), 0);
  }, [rows]);

  const totalPenaltyAmount = useMemo(() => {
    return rows.reduce((sum, r) => sum + (r.rowType === 'PENALTY' ? (Number(r.amountDue) || 0) : 0), 0);
  }, [rows]);

  const penaltyRowsCount = useMemo(() => {
    return rows.filter((r) => r.rowType === 'PENALTY').length;
  }, [rows]);

  const emiRowsCount = useMemo(() => {
    return rows.length - penaltyRowsCount;
  }, [rows.length, penaltyRowsCount]);

  const totalLoanAmount = scheduledEmiAmount + totalPenaltyAmount;

  const totalPaidAmount = useMemo(() => {
    return rows.reduce(
      (sum, r) =>
        sum +
        getInstallmentPaidAmount({
          status: r.status,
          amountDue: r.amountDue,
          paidAmount: r.paidAmount,
        }),
      0
    );
  }, [rows]);

  const paidRowsCount = useMemo(() => {
    return rows.filter((r) => isStatusPaid(r.status)).length;
  }, [rows]);

  const partialRowsCount = useMemo(() => {
    return rows.filter((r) => isPartialStatus(r.status)).length;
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

  const liveInterestBreakdown = useMemo(() => {
    const totalAllocated = linkedCompanyColumns.reduce((sum, col) => sum + (companySums[col.key] || 0), 0);
    const activeCapital = totalAllocated > 0 ? totalAllocated : scheduledEmiAmount > 0 ? scheduledEmiAmount : capitalAmount;
    const liveInterestNum = interestAmount !== '' && interestAmount !== null ? Math.max(0, Number(interestAmount) || 0) : 0;
    const liveDisbursedNum =
      disbursedAmount !== '' && disbursedAmount !== null
        ? Math.max(0, Number(disbursedAmount) || 0)
        : Math.max(0, activeCapital - liveInterestNum);

    return computeLoanInterestSplit({
      totalAmount: activeCapital,
      disbursedAmount: liveDisbursedNum,
      interestAmount: liveInterestNum,
      splits: linkedCompanyColumns.map((col) => {
        const amt = companySums[col.key] || 0;
        const dirComp = companies.find((c) => c.shortCode.toUpperCase() === col.key);
        return {
          companyId: dirComp?.id || col.key,
          companyCode: col.key,
          companyName: dirComp?.name || col.label,
          isOutsideParty: dirComp?.isOutsideParty ?? col.isOutside,
          splitPercent: totalAllocated > 0 ? Number(((amt / totalAllocated) * 100).toFixed(2)) : 0,
          splitAmount: amt,
        };
      }),
      companies,
    });
  }, [linkedCompanyColumns, companySums, interestAmount, disbursedAmount, scheduledEmiAmount, capitalAmount, companies]);

  const visibleCompanyColumns = useMemo(() => {
    if (categoryFilter === 'ASR_ONLY') return linkedCompanyColumns.filter((column) => !column.isOutside);
    if (categoryFilter === 'OUTSIDE_ONLY') return linkedCompanyColumns.filter((column) => column.isOutside);
    return linkedCompanyColumns;
  }, [categoryFilter, linkedCompanyColumns]);

  const gridRows = useMemo(() => {
    return rows.map((_, rowIndex) => {
      const keys = [
        `${rowIndex}:place`,
        `${rowIndex}:amountDue`,
        `${rowIndex}:paidAmount`,
        `${rowIndex}:addPayAmount`,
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

  // Check row validation mismatches (including paid > amount due mismatch)
  const rowMismatches = useMemo(() => {
    return rows.map((r) => {
      const splitSum = Object.values(r.companyValues).reduce((sum, amount) => sum + (Number(amount) || 0), 0);
      const amt = Number(r.amountDue) || 0;
      const paidVal = Math.max(0, Number(r.paidAmount) || 0);
      const isOverPaidMismatch = amt > 0 && paidVal > amt + 0.01;
      const isMismatch = splitSum > 0 && Math.abs(amt - splitSum) > 0.01;
      return {
        seqNo: r.seqNo,
        splitSum,
        amt,
        paidVal,
        diff: amt - splitSum,
        overPaidDiff: Math.max(0, paidVal - amt),
        isMismatch,
        isOverPaidMismatch,
      };
    });
  }, [rows]);

  const hasAnyMismatches = rowMismatches.some((m) => m.isMismatch || m.isOverPaidMismatch);

  // Capital limit & required validations (penalties sit cleanly above capital without causing false mismatch)
  const overCapitalAmount = useMemo(() => {
    return scheduledEmiAmount > capitalAmount ? scheduledEmiAmount - capitalAmount : 0;
  }, [scheduledEmiAmount, capitalAmount]);

  const hasEmptyOrZeroAmount = useMemo(() => {
    return rows.some((r) => !r.amountDue || Number(r.amountDue) <= 0);
  }, [rows]);

  const penaltyMissingRemarksRow = useMemo(() => {
    return rows.find((r) => r.rowType === 'PENALTY' && !r.remarks?.trim());
  }, [rows]);

  const isUnderCapital = scheduledEmiAmount < capitalAmount - 0.01;
  const isTotalEqualCapital = Math.abs(scheduledEmiAmount - capitalAmount) < 0.01;

  // Blocking validation error (zero amounts, missing penalty reason, over-paid mismatch, under-capital gap, or split mismatches)
  const validationError = useMemo(() => {
    if (hasEmptyOrZeroAmount) {
      return 'Amount is required. EMI / Penalty amount cannot be empty or zero.';
    }
    if (penaltyMissingRemarksRow) {
      return `Remarks are required for Penalty Row #${penaltyMissingRemarksRow.seqNo} (explain why penalty was charged).`;
    }
    const overPaidRow = rowMismatches.find((m) => m.isOverPaidMismatch);
    if (overPaidRow) {
      return `Amount Mismatch on #${overPaidRow.seqNo}: Paid (₹${overPaidRow.paidVal.toLocaleString('en-IN')}) exceeds Amount Due (₹${overPaidRow.amt.toLocaleString('en-IN')}).`;
    }
    if (isUnderCapital) {
      const diff = capitalAmount - scheduledEmiAmount;
      return `Scheduled EMIs (₹${scheduledEmiAmount.toLocaleString('en-IN')}) are ₹${Math.abs(diff).toLocaleString('en-IN')} below capital limit (₹${capitalAmount.toLocaleString('en-IN')}).`;
    }
    if (rowMismatches.some((m) => m.isMismatch)) {
      return 'Some individual row company splits do not sum to their row amount.';
    }
    return null;
  }, [hasEmptyOrZeroAmount, penaltyMissingRemarksRow, isUnderCapital, rowMismatches, capitalAmount, scheduledEmiAmount]);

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

  // Calculate exact company split values map for any EMI or Penalty amount
  const computeSplitsMap = (amt: number): Record<string, number> => {
    const nextCompanyValues: Record<string, number> = {};
    activeCompanyKeys.forEach((key) => {
      nextCompanyValues[key] = 0;
    });

    if (amt <= 0) return nextCompanyValues;

    const entries = Object.entries(loanSplitRatios).filter(
      ([k, ratio]) => (ratio || 0) > 0 && activeCompanyKeys.has(k)
    );

    if (entries.length === 0) return nextCompanyValues;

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

    return nextCompanyValues;
  };

  // Distribute splits helper based on established loan ratio
  const distributeSplits = (amt: number, row: EditableInstallmentRow) => {
    row.companyValues = computeSplitsMap(amt);
    return row;
  };

  // Shared pure mutation logic used both on blur/Enter and when flushing live drafts on Save & Sync
  const applyRowCellMutation = (
    currentRow: EditableInstallmentRow,
    field: keyof EditableInstallmentRow | string,
    val: string | number
  ): EditableInstallmentRow => {
    const makeNewPayment = (amount: number, idxSuffix: number, recdDateOverride?: string): InstallmentPayment => ({
      id: `PAY-NEW-${Date.now()}-${idxSuffix}-${Math.random().toString(36).slice(2, 6)}`,
      installmentId: currentRow.id || '',
      loanId: loan?.id || '',
      amount,
      recdDate: recdDateOverride !== undefined ? recdDateOverride : currentRow.recdDate,
      paymentThrough: currentRow.paymentThrough || null,
      chqNo: currentRow.chqNo || null,
      depositDate: currentRow.depositDate || null,
      remarks: currentRow.remarks || null,
      createdAt: new Date().toISOString(),
    });

    if (field === 'amountDue') {
      const newAmt = Math.max(0, Number(val) || 0);
      const clampedPaid = Math.min(newAmt, Math.max(0, Number(currentRow.paidAmount) || 0));
      const derivedStatus =
        clampedPaid > 0
          ? deriveInstallmentStatus(newAmt, clampedPaid, currentRow.status)
          : isStatusPaid(currentRow.status)
          ? currentRow.status
          : 'Pending';
      const finalPaid = isStatusPaid(derivedStatus) ? newAmt : clampedPaid;

      const updatedRow: EditableInstallmentRow = {
        ...currentRow,
        amountDue: newAmt,
        paidAmount: finalPaid,
        status: derivedStatus,
      };

      if (newAmt <= 0 || (updatedRow.rowType === 'PENALTY' && !updatedRow.splitCompanies)) {
        updatedRow.companyValues = Object.fromEntries(Array.from(activeCompanyKeys).map((key) => [key, 0]));
      } else {
        distributeSplits(newAmt, updatedRow);
      }
      return updatedRow;
    }

    if (field === 'rowMode') {
      const mode = String(val);
      if (mode === 'PENALTY_NO_SPLIT') {
        return {
          ...currentRow,
          rowType: 'PENALTY',
          splitCompanies: false,
          companyValues: Object.fromEntries(Array.from(activeCompanyKeys).map((key) => [key, 0])),
        };
      }
      if (mode === 'PENALTY_SPLIT') {
        const splitPenaltyRow: EditableInstallmentRow = {
          ...currentRow,
          rowType: 'PENALTY',
          splitCompanies: true,
        };
        if (splitPenaltyRow.amountDue > 0) {
          distributeSplits(splitPenaltyRow.amountDue, splitPenaltyRow);
        }
        return splitPenaltyRow;
      }
      const revertedRow: EditableInstallmentRow = {
        ...currentRow,
        rowType: 'EMI',
        splitCompanies: true,
      };
      if (revertedRow.amountDue > 0) {
        distributeSplits(revertedRow.amountDue, revertedRow);
      }
      return revertedRow;
    }

    if (field === 'rowType') {
      const nextType: InstallmentRowType = String(val) === 'PENALTY' ? 'PENALTY' : 'EMI';
      if (nextType === 'PENALTY') {
        return {
          ...currentRow,
          rowType: 'PENALTY',
          splitCompanies: false,
          companyValues: Object.fromEntries(Array.from(activeCompanyKeys).map((key) => [key, 0])),
        };
      }
      const revertedRow: EditableInstallmentRow = {
        ...currentRow,
        rowType: 'EMI',
        splitCompanies: true,
      };
      if (revertedRow.amountDue > 0) {
        distributeSplits(revertedRow.amountDue, revertedRow);
      }
      return revertedRow;
    }

    if (field === 'splitCompanies') {
      const shouldSplit = val === 'YES' || val === 1 || String(val).toLowerCase() === 'true';
      if (!shouldSplit) {
        return {
          ...currentRow,
          splitCompanies: false,
          companyValues: Object.fromEntries(Array.from(activeCompanyKeys).map((key) => [key, 0])),
        };
      }
      const splitRow: EditableInstallmentRow = {
        ...currentRow,
        splitCompanies: true,
      };
      if (splitRow.amountDue > 0) {
        distributeSplits(splitRow.amountDue, splitRow);
      }
      return splitRow;
    }

    if (field === 'addPayAmount') {
      const addAmt = Math.max(0, Number(val) || 0);
      if (addAmt <= 0) {
        return { ...currentRow, addPayAmount: 0 };
      }
      const dueAmt = Math.max(0, Number(currentRow.amountDue) || 0);
      const prevPaid = Math.max(0, Number(currentRow.paidAmount) || 0);
      if (dueAmt > 0 && prevPaid + addAmt > dueAmt + 0.01) {
        // Trigger explicit Amount Mismatch instead of silently capping
        return {
          ...currentRow,
          paidAmount: prevPaid + addAmt,
          addPayAmount: 0,
        };
      }
      const nextPaid = prevPaid + addAmt;
      const recdDateToUse = currentRow.recdDate || '';
      const nextPayments = [...(currentRow.payments || [])];
      if (nextPayments.length === 0 && prevPaid > 0) {
        nextPayments.push(makeNewPayment(prevPaid, 0, currentRow.recdDate || ''));
      }
      nextPayments.push({
        ...makeNewPayment(addAmt, nextPayments.length + 1, recdDateToUse),
        paymentThrough: prevPaid > 0 ? null : currentRow.paymentThrough || null,
      });

      return {
        ...currentRow,
        paidAmount: nextPaid,
        addPayAmount: 0,
        status: deriveInstallmentStatus(dueAmt, nextPaid, currentRow.status),
        recdDate: recdDateToUse,
        payments: nextPayments,
      };
    }

    if (field === 'paidAmount') {
      const dueAmt = Math.max(0, Number(currentRow.amountDue) || 0);
      const rawPaid = Math.max(0, Number(val) || 0);
      if (dueAmt > 0 && rawPaid > dueAmt) {
        // Keep rawPaid visible without silent clamping so Amount Mismatch warning & Save Block engage clearly.
        return {
          ...currentRow,
          paidAmount: rawPaid,
          addPayAmount: 0,
        };
      }
      const clampedPaid = rawPaid;
      const autoStatus = deriveInstallmentStatus(dueAmt, clampedPaid, currentRow.status);
      const nextRecdDate = clampedPaid > 0 ? currentRow.recdDate : '';
      const prevPaid = (currentRow.payments || []).reduce((s, p) => s + (Number(p.amount) || 0), 0);
      let nextPayments = [...(currentRow.payments || [])];

      if (clampedPaid === 0) {
        nextPayments = [];
      } else if (clampedPaid > prevPaid) {
        const currentPrior = Math.max(0, Number(currentRow.paidAmount) || 0);
        if (nextPayments.length === 0 && currentPrior > 0 && clampedPaid > currentPrior) {
          nextPayments.push(makeNewPayment(currentPrior, 0, currentRow.recdDate || ''));
          nextPayments.push({
            ...makeNewPayment(clampedPaid - currentPrior, 1, nextRecdDate),
            paymentThrough: null,
          });
        } else {
          nextPayments.push({
            ...makeNewPayment(clampedPaid - prevPaid, nextPayments.length + 1, nextRecdDate),
            paymentThrough: prevPaid > 0 ? null : currentRow.paymentThrough || null,
          });
        }
      } else if (clampedPaid < prevPaid) {
        // Trim from newest entries so remaining tranches equal clampedPaid
        let remainingToKeep = clampedPaid;
        const kept: InstallmentPayment[] = [];
        for (const p of nextPayments) {
          if (remainingToKeep <= 0) break;
          const take = Math.min(p.amount, remainingToKeep);
          kept.push({ ...p, amount: take });
          remainingToKeep -= take;
        }
        nextPayments = kept;
      }

      return {
        ...currentRow,
        paidAmount: clampedPaid,
        addPayAmount: 0,
        status: autoStatus,
        recdDate: nextRecdDate,
        followUpDate: dueAmt > 0 && clampedPaid >= dueAmt ? '' : currentRow.followUpDate,
        payments: nextPayments,
      };
    }

    if (field === 'status') {
      const nextSt = String(val);
      const dueAmt = Math.max(0, Number(currentRow.amountDue) || 0);
      let nextPaid = currentRow.paidAmount;
      let nextRecd = currentRow.recdDate;
      let nextFollowUp = currentRow.followUpDate;
      let nextPayments = [...(currentRow.payments || [])];

      if (isStatusPaid(nextSt)) {
        const currentSum = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const remaining = Math.max(0, dueAmt - currentSum);
        if (remaining > 0) {
          nextPayments.push(makeNewPayment(remaining, nextPayments.length + 1, nextRecd));
        }
        nextPaid = dueAmt;
        nextFollowUp = '';
      } else if (nextSt.trim().toUpperCase() === 'PENDING') {
        nextPaid = 0;
        nextRecd = '';
        nextPayments = [];
      }

      return {
        ...currentRow,
        status: nextSt,
        paidAmount: nextPaid,
        addPayAmount: 0,
        recdDate: nextRecd,
        followUpDate: nextFollowUp,
        payments: nextPayments,
      };
    }

    if (activeCompanyKeys.has(field)) {
      const nextCompanyAmt = Number(val) || 0;
      const nextCompanyValues = { ...currentRow.companyValues, [field]: nextCompanyAmt };
      const hasAnySplit = Object.values(nextCompanyValues).some((v) => Number(v) > 0);
      return {
        ...currentRow,
        splitCompanies: currentRow.rowType === 'PENALTY' ? hasAnySplit : currentRow.splitCompanies,
        companyValues: nextCompanyValues,
      };
    }

    const updated = { ...currentRow, [field]: val };
    // Keep a single newly-logged (unsplit) payment synced when outer row fields are edited;
    // multi-payment partial tranches retain their own independent Date / Mode / Cheque values.
    if (
      updated.payments.length === 1 &&
      (field === 'recdDate' || field === 'paymentThrough' || field === 'chqNo' || field === 'depositDate' || field === 'remarks')
    ) {
      const onlyPayment = updated.payments[0];
      if (onlyPayment.id.startsWith('PAY-NEW-') || (field === 'recdDate' && !onlyPayment.recdDate)) {
        const effectiveMode = field === 'paymentThrough' ? String(val || '') : (onlyPayment.paymentThrough || '');
        const isChequeMode = effectiveMode.trim().toUpperCase() === 'CHEQUE';
        updated.payments = [
          {
            ...onlyPayment,
            recdDate: field === 'recdDate' ? String(val || '') : onlyPayment.recdDate,
            paymentThrough: field === 'paymentThrough' ? (val ? String(val) : null) : onlyPayment.paymentThrough,
            chqNo:
              field === 'chqNo'
                ? isChequeMode
                  ? (val ? String(val) : null)
                  : null
                : field === 'paymentThrough' && !isChequeMode
                ? null
                : onlyPayment.chqNo,
            depositDate: field === 'depositDate' ? (val ? String(val) : null) : onlyPayment.depositDate,
            remarks: field === 'remarks' ? (val ? String(val) : null) : onlyPayment.remarks,
          },
        ];
      }
    }
    return updated;
  };

  // Update cell handler (redirects + Add Pay into Breakdown so Date & Mode are explicitly selected)
  const handleCellChange = (index: number, field: keyof EditableInstallmentRow | string, val: string | number) => {
    liveEditsRef.current.delete(`${index}:${String(field)}`);
    if (field === 'addPayAmount') {
      const addAmt = Math.max(0, Number(val) || 0);
      if (addAmt <= 0) return;
      const targetRow = rows[index];
      if (!targetRow) return;
      const dueAmt = Math.max(0, Number(targetRow.amountDue) || 0);
      const prevPaid = Math.max(0, Number(targetRow.paidAmount) || 0);
      const remainingDue = Math.max(0, dueAmt - prevPaid);
      if (dueAmt > 0 && addAmt > remainingDue + 0.01) {
        showToast(
          'Amount Mismatch',
          `Entered ₹${addAmt.toLocaleString('en-IN')} exceeds remaining balance ₹${remainingDue.toLocaleString('en-IN')} on EMI #${targetRow.seqNo}.`,
          'error'
        );
        return;
      }
      setQuickPayDrafts((prev) => {
        const cur = prev[targetRow.seqNo] || { amount: 0, recdDate: '', paymentThrough: '', chqNo: '', remarks: '' };
        return {
          ...prev,
          [targetRow.seqNo]: {
            ...cur,
            amount: addAmt,
          },
        };
      });
      setExpandedPaymentSeqs((prev) => {
        const next = new Set(prev);
        next.add(targetRow.seqNo);
        return next;
      });
      setRows((prev) => prev.map((r, i) => (i === index ? { ...r, addPayAmount: 0 } : r)));
      showToast(
        'Select Date & Mode',
        `Pre-filled ₹${addAmt.toLocaleString('en-IN')} for EMI #${targetRow.seqNo}. Choose Recd Date & Payment Mode below, then click Add Payment.`,
        'info'
      );
      return;
    }

    setRows((prev) => {
      const next = [...prev];
      const currentRow = next[index];
      if (!currentRow) return prev;
      next[index] = applyRowCellMutation(currentRow, field, val);
      return next;
    });
  };

  const handlePaymentThroughChange = (index: number, value: string) => {
    setRows((prev) =>
      prev.map((row, rowIndex) => {
        if (rowIndex !== index) return row;
        const clearedFields = value.toUpperCase() !== 'CHEQUE'
          ? { paymentThrough: value, chqNo: '', registerCode: '', borrowerCode: '' }
          : { paymentThrough: value };
        const updatedRow: EditableInstallmentRow = { ...row, ...clearedFields };
        if (updatedRow.payments.length === 1 && updatedRow.payments[0].id.startsWith('PAY-NEW-')) {
          updatedRow.payments = [
            {
              ...updatedRow.payments[0],
              paymentThrough: value || null,
              chqNo: value.toUpperCase() !== 'CHEQUE' ? null : updatedRow.payments[0].chqNo,
            },
          ];
        }
        return updatedRow;
      })
    );
  };

  const togglePaymentSelection = (paymentId: string) => {
    setSelectedPaymentIds((prev) => {
      const next = new Set(prev);
      if (next.has(paymentId)) next.delete(paymentId);
      else next.add(paymentId);
      return next;
    });
  };

  const toggleSelectAllRowPayments = (rowPayments: InstallmentPayment[]) => {
    const ids = rowPayments.map((p) => p.id);
    const allChecked = ids.length > 0 && ids.every((id) => selectedPaymentIds.has(id));
    setSelectedPaymentIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => {
        if (allChecked) next.delete(id);
        else next.add(id);
      });
      return next;
    });
  };

  const handleUpdatePaymentDate = (rowIndex: number, paymentId: string, newDate: string) => {
    setRows((prev) =>
      prev.map((row, idx) => {
        if (idx !== rowIndex) return row;
        const nextPayments = (row.payments || []).map((p) =>
          p.id === paymentId ? { ...p, recdDate: newDate } : p
        );
        const lastRecd = nextPayments.length > 0 ? nextPayments[nextPayments.length - 1].recdDate : row.recdDate;
        return { ...row, payments: nextPayments, recdDate: lastRecd };
      })
    );
  };

  const handleAddQuickPayment = async (rowIndex: number) => {
    const row = rows[rowIndex];
    if (!row) return;
    const draft = quickPayDrafts[row.seqNo] || { amount: 0, recdDate: '', paymentThrough: '', chqNo: '', remarks: '' };
    const amt = Math.max(0, Number(draft.amount) || 0);
    if (amt <= 0) {
      showToast('Amount Required', 'Enter a payment amount greater than ₹0.', 'warning');
      return;
    }

    const dueAmt = Math.max(0, Number(row.amountDue) || 0);
    const prevPaid = Math.max(0, Number(row.paidAmount) || 0);
    const remainingDue = Math.max(0, dueAmt - prevPaid);
    if (dueAmt > 0 && amt > remainingDue + 0.01) {
      showToast(
        'Amount Mismatch',
        `Entered ₹${amt.toLocaleString('en-IN')} exceeds remaining EMI balance ₹${remainingDue.toLocaleString('en-IN')} (Excess: ₹${(amt - remainingDue).toLocaleString('en-IN')}).`,
        'error'
      );
      return;
    }
    if (!draft.recdDate || !draft.recdDate.trim()) {
      showToast('Received Date Required', `Select the Received Date for this ₹${amt.toLocaleString('en-IN')} payment.`, 'warning');
      return;
    }
    if (!draft.paymentThrough || !draft.paymentThrough.trim()) {
      showToast('Payment Mode Required', `Select Payment Mode (UPI, Cash, Cheque, NEFT, etc.) for EMI #${row.seqNo}.`, 'warning');
      return;
    }
    if (draft.paymentThrough.trim().toUpperCase() === 'CHEQUE' && (!draft.chqNo || !draft.chqNo.trim())) {
      showToast('Cheque Number Required', `Enter Cheque Number for this Cheque payment on EMI #${row.seqNo}.`, 'warning');
      return;
    }
    const willRemainPartial = dueAmt > 0 && prevPaid + amt < dueAmt - 0.01;
    const resolvedFollowUp = (draft.followUpDate || row.followUpDate || '').trim();
    if (willRemainPartial && !resolvedFollowUp) {
      showToast(
        'Follow-Up Date Required',
        `Select a Follow-Up Date for remaining balance ₹${(dueAmt - (prevPaid + amt)).toLocaleString('en-IN')} on EMI #${row.seqNo}.`,
        'warning'
      );
      return;
    }

    const nextPaid = prevPaid + amt;
    const nextStatus = deriveInstallmentStatus(dueAmt, nextPaid, row.status);
    const resolvedMode = draft.paymentThrough.trim();
    const resolvedChq = resolvedMode.toUpperCase() === 'CHEQUE' ? draft.chqNo.trim() : row.chqNo;
    const nextFollowUp = willRemainPartial ? resolvedFollowUp : '';
    const nextPayments: InstallmentPayment[] = [...(row.payments || [])];
    if (nextPayments.length === 0 && prevPaid > 0) {
      nextPayments.push({
        id: `PAY-NEW-${Date.now()}-0`,
        installmentId: row.id || '',
        loanId: loan?.id || '',
        amount: prevPaid,
        recdDate: row.recdDate || draft.recdDate,
        paymentThrough: row.paymentThrough || null,
        chqNo: row.chqNo || null,
        depositDate: row.depositDate || null,
        remarks: row.remarks || null,
        createdAt: new Date().toISOString(),
      });
    }
    nextPayments.push({
      id: `PAY-NEW-${Date.now()}-${nextPayments.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
      installmentId: row.id || '',
      loanId: loan?.id || '',
      amount: amt,
      recdDate: draft.recdDate.trim(),
      paymentThrough: resolvedMode,
      chqNo: resolvedMode.toUpperCase() === 'CHEQUE' ? draft.chqNo.trim() : (draft.chqNo?.trim() || null),
      depositDate: row.depositDate || null,
      remarks: draft.remarks?.trim() || null,
      createdAt: new Date().toISOString(),
    });

    const isSavedInstallment = Boolean(row.id && !row.id.startsWith('INST-NEW'));
    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== rowIndex) return r;
        return {
          ...r,
          paidAmount: nextPaid,
          status: nextStatus,
          recdDate: draft.recdDate.trim(),
          followUpDate: nextFollowUp,
          paymentThrough: resolvedMode,
          chqNo: resolvedChq,
          payments: nextPayments,
        };
      })
    );
    setQuickPayDrafts((prev) => ({
      ...prev,
      [row.seqNo]: { amount: 0, recdDate: '', paymentThrough: '', chqNo: '', remarks: '', followUpDate: '' },
    }));

    if (isSavedInstallment && row.id) {
      setAddingPaymentSeq(row.seqNo);
      try {
        const updatedInst = await updateLoanInstallment(row.id, {
          status: normalizeStatus(nextStatus),
          paidAmount: nextPaid,
          recdDate: draft.recdDate.trim(),
          followUpDate: nextFollowUp || null,
          paymentThrough: resolvedMode,
          chqNo: resolvedChq || null,
          payments: nextPayments.map((p) => ({
            id: p.id,
            amount: Number(p.amount) || 0,
            recdDate: p.recdDate,
            paymentThrough: p.paymentThrough || null,
            chqNo: p.chqNo || null,
            depositDate: p.depositDate || null,
            remarks: p.remarks || null,
          })),
        });
        if (!updatedInst) {
          setRows((prev) => prev.map((r, idx) => (idx === rowIndex ? row : r)));
          setQuickPayDrafts((prev) => ({ ...prev, [row.seqNo]: draft }));
          return;
        }
        showToast(
          'Payment & Follow-Up Saved',
          `Saved ₹${amt.toLocaleString('en-IN')} (${resolvedMode}${nextFollowUp ? `, Follow-Up ${nextFollowUp}` : ''}) on EMI #${row.seqNo}.`,
          'success'
        );
      } finally {
        setAddingPaymentSeq(null);
      }
      return;
    }

    showToast(
      'Payment Added',
      `Added ₹${amt.toLocaleString('en-IN')} (${resolvedMode}, ${draft.recdDate}) to EMI #${row.seqNo}. Click Save & Sync to save to database.`,
      'success'
    );
  };

  const startEditPaymentEntry = (rowIndex: number, p: InstallmentPayment) => {
    setEditingPaymentDraft({
      rowIndex,
      paymentId: p.id,
      recdDate: p.recdDate || '',
      amount: Number(p.amount) || 0,
      paymentThrough: p.paymentThrough || '',
      chqNo: p.chqNo || '',
      remarks: p.remarks || '',
    });
  };

  const saveEditPaymentEntry = () => {
    if (!editingPaymentDraft) return;
    const { rowIndex, paymentId, recdDate, amount, paymentThrough, chqNo, remarks } = editingPaymentDraft;
    const row = rows[rowIndex];
    if (!row) return;

    const amt = Math.max(0, Number(amount) || 0);
    if (amt <= 0) {
      showToast('Amount Required', 'Payment amount must be greater than ₹0.', 'warning');
      return;
    }
    if (!recdDate || !recdDate.trim()) {
      showToast('Received Date Required', 'Please select a Received Date for this payment.', 'warning');
      return;
    }
    if (!paymentThrough || !paymentThrough.trim()) {
      showToast('Payment Mode Required', 'Please select Payment Mode for this payment.', 'warning');
      return;
    }
    if (paymentThrough.trim().toUpperCase() === 'CHEQUE' && (!chqNo || !chqNo.trim())) {
      showToast('Cheque Number Required', 'Please enter Cheque Number for a Cheque payment.', 'warning');
      return;
    }

    const otherSum = (row.payments || [])
      .filter((p) => p.id !== paymentId)
      .reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const dueAmt = Math.max(0, Number(row.amountDue) || 0);
    if (dueAmt > 0 && otherSum + amt > dueAmt + 0.01) {
      const maxAllowed = Math.max(0, dueAmt - otherSum);
      showToast(
        'Amount Mismatch',
        `Updated total ₹${(otherSum + amt).toLocaleString('en-IN')} exceeds EMI Due ₹${dueAmt.toLocaleString('en-IN')} (Max allowed here: ₹${maxAllowed.toLocaleString('en-IN')}).`,
        'error'
      );
      return;
    }

    setRows((prev) =>
      prev.map((r, idx) => {
        if (idx !== rowIndex) return r;
        const nextPayments = (r.payments || []).map((p) =>
          p.id !== paymentId
            ? p
            : {
                ...p,
                recdDate: recdDate.trim(),
                amount: amt,
                paymentThrough: paymentThrough.trim(),
                chqNo: paymentThrough.trim().toUpperCase() === 'CHEQUE' ? chqNo.trim() : (chqNo.trim() || null),
                remarks: remarks.trim() || null,
              }
        );
        const nextPaid = nextPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const lastP = nextPayments[nextPayments.length - 1];
        return {
          ...r,
          payments: nextPayments,
          paidAmount: nextPaid,
          status: deriveInstallmentStatus(dueAmt, nextPaid, r.status),
          recdDate: lastP?.recdDate || r.recdDate,
          paymentThrough: lastP?.paymentThrough || r.paymentThrough,
          chqNo: lastP?.chqNo || r.chqNo,
        };
      })
    );
    setEditingPaymentDraft(null);
    showToast('Payment Updated', `Updated payment entry on EMI #${row.seqNo}. Click Save & Sync to persist.`, 'success');
  };

  const requestDeletePaymentEntries = (rowIndex: number, targetPayments: InstallmentPayment[]) => {
    const row = rows[rowIndex];
    if (!row || targetPayments.length === 0) return;
    const currentPaid = getInstallmentPaidAmount({
      status: row.status,
      amountDue: row.amountDue,
      paidAmount: row.paidAmount,
    });
    setPendingDeletePayments({
      rowIndex,
      rowSeqNo: row.seqNo,
      payments: targetPayments,
      amountDue: Number(row.amountDue) || 0,
      currentPaid,
    });
  };

  const confirmDeletePaymentEntries = async () => {
    if (!pendingDeletePayments || isDeletingPayment) return;
    const { rowIndex, rowSeqNo, payments: toDelete } = pendingDeletePayments;
    const targetRow = rows[rowIndex];
    if (!targetRow) {
      setPendingDeletePayments(null);
      return;
    }

    const deleteIdSet = new Set(toDelete.map((p) => p.id));
    const removedAmt = toDelete.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const remainingPayments = (targetRow.payments || []).filter((p) => !deleteIdSet.has(p.id));
    const newPaid = remainingPayments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    const nextStatus = deriveInstallmentStatus(targetRow.amountDue, newPaid, targetRow.status);
    const lastPayment = remainingPayments.length > 0 ? remainingPayments[remainingPayments.length - 1] : null;
    const lastRecd = lastPayment?.recdDate || '';
    const lastMode = lastPayment?.paymentThrough || '';
    const lastChq = lastPayment?.chqNo || '';
    const nextFollowUp =
      targetRow.amountDue > 0 && newPaid >= targetRow.amountDue ? '' : targetRow.followUpDate;

    setIsDeletingPayment(true);
    try {
      setRows((prev) =>
        prev.map((row, idx) => {
          if (idx !== rowIndex) return row;
          return {
            ...row,
            payments: remainingPayments,
            paidAmount: newPaid,
            status: nextStatus,
            recdDate: lastRecd,
            followUpDate: nextFollowUp,
            paymentThrough: lastMode,
            chqNo: lastChq,
          };
        })
      );
      setSelectedPaymentIds((prev) => {
        const next = new Set(prev);
        deleteIdSet.forEach((id) => next.delete(id));
        return next;
      });

      const isSavedInstallment = Boolean(targetRow.id && !targetRow.id.startsWith('INST-NEW'));
      if (isSavedInstallment && targetRow.id) {
        const updatedInst = await updateLoanInstallment(targetRow.id, {
          status: normalizeStatus(nextStatus),
          paidAmount: newPaid,
          recdDate: lastRecd || null,
          followUpDate: nextFollowUp || null,
          paymentThrough: lastMode || null,
          chqNo: lastChq || null,
          payments: remainingPayments.map((p) => ({
            id: p.id,
            amount: Number(p.amount) || 0,
            recdDate: p.recdDate,
            paymentThrough: p.paymentThrough || null,
            chqNo: p.chqNo || null,
            depositDate: p.depositDate || null,
            remarks: p.remarks || null,
          })),
        });
        if (!updatedInst) {
          // Restore previous state if server refused or queued approval
          setRows((prev) => prev.map((row, idx) => (idx === rowIndex ? targetRow : row)));
          setPendingDeletePayments(null);
          return;
        }
        setPendingDeletePayments(null);
        showToast(
          'Payment Deleted & Saved',
          `Deleted ${toDelete.length} ${toDelete.length === 1 ? 'entry' : 'entries'} (₹${removedAmt.toLocaleString('en-IN')}) from EMI #${rowSeqNo} in database.`,
          'success'
        );
      } else {
        setPendingDeletePayments(null);
        showToast(
          'Payments Removed',
          `Removed ${toDelete.length} ${toDelete.length === 1 ? 'entry' : 'entries'} (₹${removedAmt.toLocaleString('en-IN')}) from EMI #${rowSeqNo}. Click Save & Sync to persist.`,
          'info'
        );
      }
    } finally {
      setIsDeletingPayment(false);
    }
  };

  const toggleExpandPayments = (seqNo: number) => {
    setExpandedPaymentSeqs((prev) => {
      const next = new Set(prev);
      if (next.has(seqNo)) next.delete(seqNo);
      else next.add(seqNo);
      return next;
    });
  };

  // Auto-balance remaining difference to capital (ignores Penalty rows)
  const handleAutoBalanceRemainder = () => {
    const diff = capitalAmount - scheduledEmiAmount;
    if (diff <= 0) return;

    const nextSeq = rows.length + 1;
    const lastDate = rows.length > 0 ? rows[rows.length - 1].dueDate : '2026-07-01';

    const autoRow: EditableInstallmentRow = {
      id: `INST-NEW-BAL-${Date.now()}-${nextSeq}`,
      seqNo: nextSeq,
      rowType: 'EMI',
      splitCompanies: true,
      dueDate: lastDate,
      amountDue: diff,
      paidAmount: 0,
      addPayAmount: 0,
      payments: [],
      status: 'Pending',
      recdDate: '',
      followUpDate: '',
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

  // Insert new row directly inside the spreadsheet (no popup; select Regular EMI or Penalty inline)
  const handleInsertRow = () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const nextSeq = rows.length + 1;
    const lastDate = rows.length > 0 ? rows[rows.length - 1].dueDate : todayIso;
    const emiRemainder = Math.max(0, capitalAmount - scheduledEmiAmount);
    const defaultAmt = emiRemainder > 0 ? emiRemainder : 0;

    const newRow: EditableInstallmentRow = {
      id: `INST-NEW-${Date.now()}-${nextSeq}`,
      seqNo: nextSeq,
      rowType: 'EMI',
      splitCompanies: true,
      dueDate: lastDate || todayIso,
      amountDue: defaultAmt,
      paidAmount: 0,
      addPayAmount: 0,
      payments: [],
      status: 'Pending',
      recdDate: '',
      followUpDate: '',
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
    showToast(
      'Row Inserted',
      `Inserted Row #${nextSeq}. Choose Type (Regular EMI or Penalty), enter Due (₹), and mention Remarks.`,
      'info'
    );
    requestAnimationFrame(() => {
      const targetCell = gridCellRefs.current.get(`${rows.length}:amountDue`);
      targetCell?.focus();
      targetCell?.select();
    });
  };

  // Delete row (always asks confirmation popup before deleting)
  const requestDeleteSingleRow = (index: number) => {
    if (rows.length <= 1) {
      showToast('Action Blocked', 'A loan must have at least one installment.', 'warning');
      return;
    }
    setPendingDeleteRowIdx(index);
  };

  const confirmDeleteSingleRow = () => {
    if (pendingDeleteRowIdx === null) return;
    if (rows.length <= 1) {
      setPendingDeleteRowIdx(null);
      return;
    }
    const deletedRow = rows[pendingDeleteRowIdx];
    setRows((prev) => {
      const next = prev.filter((_, i) => i !== pendingDeleteRowIdx);
      return next.map((r, i) => ({ ...r, seqNo: i + 1 }));
    });
    setSelectedRowSeqs(new Set());
    setPendingDeleteRowIdx(null);
    if (deletedRow) {
      showToast(
        deletedRow.rowType === 'PENALTY' ? 'Penalty Row Removed' : 'Row Removed',
        `Removed ${deletedRow.rowType === 'PENALTY' ? 'Penalty' : 'EMI'} #${deletedRow.seqNo} (₹${Number(deletedRow.amountDue || 0).toLocaleString('en-IN')}). Click Save & Sync to persist.`,
        'info'
      );
    }
  };

  // Tick Box Selection & Bulk Actions
  const allRowsSelected = rows.length > 0 && selectedRowSeqs.size === rows.length;

  const toggleSelectAllRows = () => {
    if (allRowsSelected) {
      setSelectedRowSeqs(new Set());
    } else {
      setSelectedRowSeqs(new Set(rows.map((r) => r.seqNo)));
    }
  };

  const toggleSelectRow = (seqNo: number) => {
    setSelectedRowSeqs((prev) => {
      const next = new Set(prev);
      if (next.has(seqNo)) next.delete(seqNo);
      else next.add(seqNo);
      return next;
    });
  };

  const requestBulkAction = (action: 'Pending' | 'Delete') => {
    if (selectedRowSeqs.size === 0) return;
    if (action === 'Delete' && rows.length - selectedRowSeqs.size < 1) {
      showToast('Action Blocked', 'A loan must keep at least one installment row.', 'warning');
      return;
    }
    setPendingBulkAction(action);
  };

  const confirmBulkAction = () => {
    if (!pendingBulkAction || selectedRowSeqs.size === 0) {
      setPendingBulkAction(null);
      return;
    }
    if (pendingBulkAction === 'Delete') {
      const deletedCount = selectedRowSeqs.size;
      setRows((prev) =>
        prev
          .filter((r) => !selectedRowSeqs.has(r.seqNo))
          .map((r, i) => ({ ...r, seqNo: i + 1 }))
      );
      setSelectedRowSeqs(new Set());
      setPendingBulkAction(null);
      showToast('Rows Removed', `Removed ${deletedCount} selected ${deletedCount === 1 ? 'row' : 'rows'}. Click Save & Sync to persist.`, 'info');
      return;
    }

    const count = selectedRowSeqs.size;
    setRows((prev) =>
      prev.map((row) => {
        if (!selectedRowSeqs.has(row.seqNo)) return row;
        return {
          ...row,
          status: 'Pending',
          paidAmount: 0,
          addPayAmount: 0,
          recdDate: '',
          followUpDate: '',
          payments: [],
        };
      })
    );
    setPendingBulkAction(null);
    showToast(
      'Bulk Update Applied',
      `${count} ${count === 1 ? 'row' : 'rows'} updated to Pending. Click Save & Sync to persist.`,
      'info'
    );
  };

  const getRowEffectivePaid = (row: EditableInstallmentRow): number => {
    const paymentsList = row.payments || [];
    if (paymentsList.length > 0) {
      return paymentsList.reduce((s, p) => s + (Number(p.amount) || 0), 0);
    }
    return Math.max(0, Number(row.paidAmount) || 0);
  };

  const openBulkPaymentModal = (mode: 'MERGE' | 'DISTRIBUTE') => {
    const selectedRows = rows
      .filter((r) => selectedRowSeqs.has(r.seqNo))
      .sort((a, b) => a.seqNo - b.seqNo);
    if (selectedRows.length === 0) return;

    const remainingBalance = selectedRows.reduce(
      (sum, row) => sum + Math.max(0, (Number(row.amountDue) || 0) - getRowEffectivePaid(row)),
      0
    );
    const defaultModeVal =
      selectedRows.find((r) => r.paymentThrough?.trim())?.paymentThrough?.trim() ||
      paymentThroughOptions[0]?.value ||
      '';

    setBulkPayDraft({
      mode,
      amount: remainingBalance,
      recdDate: new Date().toISOString().slice(0, 10),
      paymentThrough: defaultModeVal,
      chqNo: '',
      followUpDate: '',
      remarks: '',
    });
  };

  const confirmBulkPayment = () => {
    if (!bulkPayDraft || selectedRowSeqs.size === 0) {
      setBulkPayDraft(null);
      return;
    }

    const selectedRows = rows
      .filter((r) => selectedRowSeqs.has(r.seqNo))
      .sort((a, b) => a.seqNo - b.seqNo);
    if (selectedRows.length === 0) {
      setBulkPayDraft(null);
      return;
    }

    const totalRemainingBalance = selectedRows.reduce(
      (sum, r) => sum + Math.max(0, (Number(r.amountDue) || 0) - getRowEffectivePaid(r)),
      0
    );
    const payAmt = Math.max(0, Math.round(Number(bulkPayDraft.amount) || 0));
    const recdDate = bulkPayDraft.recdDate.trim();
    const paymentMode = bulkPayDraft.paymentThrough.trim();
    const chqNo = bulkPayDraft.chqNo.trim();
    const customRemarks = bulkPayDraft.remarks.trim();
    const bulkFollowUpDate = bulkPayDraft.followUpDate.trim();
    const hasRemainingAfterPay = totalRemainingBalance > 0 && payAmt < totalRemainingBalance;

    if (payAmt <= 0 && !(bulkPayDraft.mode === 'MERGE' && totalRemainingBalance === 0)) {
      showToast('Validation Error', 'Enter a positive payment amount.', 'warning');
      return;
    }
    if (payAmt > totalRemainingBalance) {
      showToast(
        'Amount Exceeds Remaining Due',
        `Payment (₹${payAmt.toLocaleString('en-IN')}) cannot exceed selected remaining balance (₹${totalRemainingBalance.toLocaleString('en-IN')}).`,
        'warning'
      );
      return;
    }
    if (payAmt > 0 && !recdDate) {
      showToast('Received Date Required', 'Please select a Received Date for this payment.', 'warning');
      return;
    }
    if (payAmt > 0 && !paymentMode) {
      showToast('Payment Mode Required', 'Please select a Payment Mode.', 'warning');
      return;
    }
    if (payAmt > 0 && paymentMode.toUpperCase() === 'CHEQUE' && !chqNo) {
      showToast('Cheque Number Required', 'Enter the Cheque Number for Cheque payments.', 'warning');
      return;
    }
    if (payAmt > 0 && hasRemainingAfterPay && !bulkFollowUpDate) {
      showToast(
        'Follow-Up Date Required',
        `Please select a Follow-Up Date for the remaining balance (₹${(totalRemainingBalance - payAmt).toLocaleString('en-IN')}).`,
        'warning'
      );
      return;
    }

    if (bulkPayDraft.mode === 'MERGE') {
      const hasRegular = selectedRows.some((r) => r.rowType !== 'PENALTY');
      const hasPenalty = selectedRows.some((r) => r.rowType === 'PENALTY');
      if (hasRegular && hasPenalty) {
        showToast(
          'Mixed Row Types',
          'Cannot merge Regular EMI and Penalty rows together. Tick only Regular EMIs, or choose Apply Across Selected EMIs.',
          'warning'
        );
        return;
      }

      const firstRow = selectedRows[0];
      const mergedSeqSet = new Set(selectedRows.map((r) => r.seqNo));
      const combinedDue = selectedRows.reduce((s, r) => s + (Number(r.amountDue) || 0), 0);

      // Sum company splits dynamically across all merged rows
      const mergedCompanyValues: Record<string, number> = {};
      activeCompanyKeys.forEach((code) => {
        mergedCompanyValues[code] = selectedRows.reduce(
          (sum, r) => sum + (Number(r.companyValues?.[code]) || 0),
          0
        );
      });

      // Preserve all existing recorded payments across the merged rows
      const preservedPayments: InstallmentPayment[] = [];
      selectedRows.forEach((r, idx) => {
        const list = r.payments || [];
        if (list.length > 0) {
          list.forEach((p) => {
            if ((Number(p.amount) || 0) > 0) {
              preservedPayments.push({
                ...p,
                installmentId: firstRow.id || p.installmentId || '',
              });
            }
          });
        } else if ((Number(r.paidAmount) || 0) > 0) {
          preservedPayments.push({
            id: `PAY-MERGED-${Date.now()}-${idx}`,
            installmentId: firstRow.id || '',
            loanId: loan?.id || '',
            amount: Number(r.paidAmount) || 0,
            recdDate: r.recdDate || recdDate,
            paymentThrough: r.paymentThrough || paymentMode || null,
            chqNo: r.chqNo || null,
            depositDate: r.depositDate || null,
            remarks: r.remarks || `Previous payment from EMI #${r.seqNo}`,
            createdAt: new Date().toISOString(),
          });
        }
      });

      if (payAmt > 0) {
        preservedPayments.push({
          id: `PAY-BULK-MERGE-${Date.now()}`,
          installmentId: firstRow.id || '',
          loanId: loan?.id || '',
          amount: payAmt,
          recdDate,
          paymentThrough: paymentMode,
          chqNo: chqNo || null,
          depositDate: firstRow.depositDate || null,
          remarks: customRemarks || null,
          createdAt: new Date().toISOString(),
        });
      }

      const existingPaidSum = selectedRows.reduce((s, r) => s + getRowEffectivePaid(r), 0);
      const totalMergedPaid = existingPaidSum + payAmt;
      const mergedStatus: AppStatus =
        combinedDue > 0 && totalMergedPaid >= combinedDue
          ? 'Cleared'
          : totalMergedPaid > 0
          ? 'Partial'
          : 'Pending';

      const rangeLabel =
        selectedRows.length > 1
          ? `EMIs ${selectedRows[0].seqNo}-${selectedRows[selectedRows.length - 1].seqNo}`
          : `EMI #${selectedRows[0].seqNo}`;

      const autoRemark =
        customRemarks ||
        firstRow.remarks?.trim() ||
        (mergedStatus === 'Cleared'
          ? `Full Settlement (${rangeLabel})`
          : `Combined Settlement (${rangeLabel})`);

      const mergedRow: EditableInstallmentRow = {
        ...firstRow,
        amountDue: combinedDue,
        paidAmount: totalMergedPaid,
        addPayAmount: 0,
        payments: preservedPayments,
        status: mergedStatus,
        recdDate: payAmt > 0 ? recdDate : firstRow.recdDate || '',
        followUpDate:
          mergedStatus === 'Cleared'
            ? ''
            : bulkFollowUpDate ||
              selectedRows.find((r) => !isPaidStatus(r.status) && r.followUpDate?.trim())?.followUpDate ||
              firstRow.followUpDate ||
              '',
        paymentThrough: payAmt > 0 ? paymentMode : firstRow.paymentThrough || '',
        chqNo: payAmt > 0 && chqNo ? chqNo : firstRow.chqNo || '',
        remarks: autoRemark,
        companyValues: mergedCompanyValues,
      };

      const nextRows = rows
        .reduce<EditableInstallmentRow[]>((acc, row) => {
          if (row.seqNo === firstRow.seqNo) {
            acc.push(mergedRow);
          } else if (!mergedSeqSet.has(row.seqNo)) {
            acc.push(row);
          }
          return acc;
        }, [])
        .map((r, idx) => ({ ...r, seqNo: idx + 1 }));

      setRows(nextRows);
      setSelectedRowSeqs(new Set());
      liveEditsRef.current.clear();
      setBulkPayDraft(null);
      if (
        nextRows.every(
          (r) => isPaidStatus(r.status) || ((Number(r.amountDue) || 0) > 0 && getRowEffectivePaid(r) >= (Number(r.amountDue) || 0))
        )
      ) {
        setStatus('Closed');
      }
      showToast(
        'Merged & Settled as 1 Row',
        `Combined ${selectedRows.length} ticked rows into 1 row (₹${combinedDue.toLocaleString('en-IN')}). Click Save & Sync to persist.`,
        'success'
      );
      return;
    }

    // DISTRIBUTE mode: allocate single payment amount sequentially across ticked rows
    let remainingToAllocate = payAmt;
    let allocatedCount = 0;

    // Pre-calculate resulting balances so follow-up date can target any partial row (or next unpaid row)
    const allocPlan = new Map<
      number,
      { allocation: number; currentPaid: number; nextPaid: number; nextStatus: AppStatus; nextBal: number }
    >();
    let planRem = payAmt;
    for (const row of selectedRows) {
      const rowDue = Number(row.amountDue) || 0;
      const currentPaid = getRowEffectivePaid(row);
      const rowRemaining = Math.max(0, rowDue - currentPaid);
      const allocation = Math.min(planRem, rowRemaining);
      planRem = Math.max(0, planRem - allocation);
      const nextPaid = currentPaid + allocation;
      const nextBal = Math.max(0, rowRemaining - allocation);
      const nextStatus: AppStatus =
        rowDue > 0 && nextPaid >= rowDue ? 'Cleared' : nextPaid > 0 ? 'Partial' : 'Pending';
      allocPlan.set(row.seqNo, { allocation, currentPaid, nextPaid, nextStatus, nextBal });
    }

    const followUpTargetSeqs = new Set<number>();
    if (hasRemainingAfterPay && bulkFollowUpDate) {
      const partialSeqs = selectedRows
        .filter((r) => allocPlan.get(r.seqNo)?.nextStatus === 'Partial')
        .map((r) => r.seqNo);
      if (partialSeqs.length > 0) {
        partialSeqs.forEach((s) => followUpTargetSeqs.add(s));
      } else {
        const firstUnpaid = selectedRows.find((r) => (allocPlan.get(r.seqNo)?.nextBal ?? 0) > 0);
        if (firstUnpaid) followUpTargetSeqs.add(firstUnpaid.seqNo);
      }
    }

    const nextRows = rows.map((row) => {
      if (!selectedRowSeqs.has(row.seqNo)) return row;
      const plan = allocPlan.get(row.seqNo);
      if (!plan) return row;

      // If no payment allocated to this unpaid row, still apply follow-up date if it is the target pending row
      if (remainingToAllocate <= 0 || plan.allocation <= 0) {
        if (followUpTargetSeqs.has(row.seqNo) && bulkFollowUpDate) {
          return { ...row, followUpDate: bulkFollowUpDate };
        }
        return row;
      }

      const allocation = Math.min(remainingToAllocate, plan.allocation);
      if (allocation <= 0) return row;

      allocatedCount++;
      remainingToAllocate -= allocation;

      const existingList = [...(row.payments || [])];
      if (existingList.length === 0 && plan.currentPaid > 0) {
        existingList.push({
          id: `PAY-PREV-${Date.now()}-${row.seqNo}`,
          installmentId: row.id || '',
          loanId: loan?.id || '',
          amount: plan.currentPaid,
          recdDate: row.recdDate || recdDate,
          paymentThrough: row.paymentThrough || paymentMode || null,
          chqNo: row.chqNo || null,
          depositDate: row.depositDate || null,
          remarks: row.remarks || null,
          createdAt: new Date().toISOString(),
        });
      }

      existingList.push({
        id: `PAY-BULK-SPLIT-${Date.now()}-${row.seqNo}`,
        installmentId: row.id || '',
        loanId: loan?.id || '',
        amount: allocation,
        recdDate,
        paymentThrough: paymentMode,
        chqNo: chqNo || null,
        depositDate: row.depositDate || null,
        remarks: customRemarks || row.remarks || null,
        createdAt: new Date().toISOString(),
      });

      const { nextPaid, nextStatus } = plan;
      const nextFollowUp =
        nextStatus === 'Cleared'
          ? ''
          : followUpTargetSeqs.has(row.seqNo) && bulkFollowUpDate
            ? bulkFollowUpDate
            : row.followUpDate;

      return {
        ...row,
        paidAmount: nextPaid,
        addPayAmount: 0,
        payments: existingList,
        status: nextStatus,
        recdDate,
        followUpDate: nextFollowUp,
        paymentThrough: paymentMode,
        chqNo: chqNo || row.chqNo,
        remarks: customRemarks || row.remarks,
      };
    });

    setRows(nextRows);
    setSelectedRowSeqs(new Set());
    liveEditsRef.current.clear();
    setBulkPayDraft(null);
    if (
      nextRows.every(
        (r) => isPaidStatus(r.status) || ((Number(r.amountDue) || 0) > 0 && getRowEffectivePaid(r) >= (Number(r.amountDue) || 0))
      )
    ) {
      setStatus('Closed');
    }
    showToast(
      'Payment Applied Across Selected EMIs',
      `Allocated ₹${payAmt.toLocaleString('en-IN')} across ${allocatedCount} ${allocatedCount === 1 ? 'row' : 'rows'}. Click Save & Sync to persist.`,
      'success'
    );
  };

  // Auto-balance row splits based on initial percentages
  const handleAutoBalanceRow = (index: number) => {
    const row = rows[index];
    if (!row) return;
    if (row.rowType === 'PENALTY' && !row.splitCompanies) {
      showToast('No Split Enabled', `Penalty Row #${row.seqNo} is set to No Company Split. Choose Split: Yes if you want company splits.`, 'info');
      return;
    }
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

    // Flush any uncommitted live cell drafts so clicking Save & Sync directly after typing always saves the typed numbers.
    const rowsToSave = rows.map((r) => ({
      ...r,
      companyValues: { ...r.companyValues },
      payments: [...(r.payments || [])],
    }));

    if (liveEditsRef.current.size > 0) {
      let pendingAddPaySeq: number | null = null;
      let pendingAddPayAmt = 0;
      liveEditsRef.current.forEach(({ rowIdx, field, val }) => {
        if (field === 'addPayAmount' && (Number(val) || 0) > 0 && rowsToSave[rowIdx]) {
          pendingAddPaySeq = rowsToSave[rowIdx].seqNo;
          pendingAddPayAmt = Math.max(0, Number(val) || 0);
        } else if (rowsToSave[rowIdx]) {
          rowsToSave[rowIdx] = applyRowCellMutation(rowsToSave[rowIdx], field, val);
        }
      });
      liveEditsRef.current.clear();

      if (pendingAddPaySeq !== null && pendingAddPayAmt > 0) {
        const targetSeq = pendingAddPaySeq;
        setQuickPayDrafts((prev) => {
          const cur = prev[targetSeq] || { amount: 0, recdDate: '', paymentThrough: '', chqNo: '', remarks: '' };
          return { ...prev, [targetSeq]: { ...cur, amount: pendingAddPayAmt } };
        });
        setExpandedPaymentSeqs((prev) => new Set(prev).add(targetSeq));
        showToast(
          'Select Date & Mode',
          `Pre-filled ₹${pendingAddPayAmt.toLocaleString('en-IN')} in EMI #${targetSeq}. Choose Recd Date & Payment Mode, then click Add Payment.`,
          'warning'
        );
        return;
      }
    }

    // Flush any pending quick payment typed in the Add Part-Payment bar before clicking Save & Sync
    for (let i = 0; i < rowsToSave.length; i++) {
      const r = rowsToSave[i];
      const q = quickPayDrafts[r.seqNo];
      if (q && (Number(q.amount) || 0) > 0) {
        const qAmt = Number(q.amount) || 0;
        const dueAmt = Math.max(0, Number(r.amountDue) || 0);
        const prevPaid = Math.max(0, Number(r.paidAmount) || 0);
        const rem = Math.max(0, dueAmt - prevPaid);
        if (dueAmt > 0 && qAmt > rem + 0.01) {
          showToast(
            'Amount Mismatch',
            `Queued payment ₹${qAmt.toLocaleString('en-IN')} on EMI #${r.seqNo} exceeds remaining balance ₹${rem.toLocaleString('en-IN')}.`,
            'error'
          );
          return;
        }
        if (!q.recdDate || !q.recdDate.trim()) {
          showToast('Received Date Required', `Please enter Received Date for the queued payment on EMI #${r.seqNo}.`, 'warning');
          return;
        }
        if (!q.paymentThrough || !q.paymentThrough.trim()) {
          showToast('Payment Mode Required', `Please select Payment Mode for the queued payment on EMI #${r.seqNo}.`, 'warning');
          return;
        }
        if (q.paymentThrough.trim().toUpperCase() === 'CHEQUE' && (!q.chqNo || !q.chqNo.trim())) {
          showToast('Cheque Number Required', `Please enter Cheque Number for the queued Cheque payment on EMI #${r.seqNo}.`, 'warning');
          return;
        }
        const qWillBePartial = dueAmt > 0 && prevPaid + qAmt < dueAmt - 0.01;
        const qFollowUp = (q.followUpDate || r.followUpDate || '').trim();
        if (qWillBePartial && !qFollowUp) {
          setExpandedPaymentSeqs((prev) => new Set(prev).add(r.seqNo));
          showToast('Follow-Up Date Required', `Please enter Follow-Up Date for Partial EMI #${r.seqNo} before saving.`, 'warning');
          return;
        }
        const nextPaid = prevPaid + qAmt;
        const nextPayments = [...(r.payments || [])];
        if (nextPayments.length === 0 && prevPaid > 0) {
          nextPayments.push({
            id: `PAY-NEW-${Date.now()}-0`,
            installmentId: r.id || '',
            loanId: loan.id,
            amount: prevPaid,
            recdDate: r.recdDate || q.recdDate,
            paymentThrough: r.paymentThrough || null,
            chqNo: r.chqNo || null,
            depositDate: r.depositDate || null,
            remarks: r.remarks || null,
            createdAt: new Date().toISOString(),
          });
        }
        nextPayments.push({
          id: `PAY-NEW-${Date.now()}-${nextPayments.length + 1}-${Math.random().toString(36).slice(2, 6)}`,
          installmentId: r.id || '',
          loanId: loan.id,
          amount: qAmt,
          recdDate: q.recdDate.trim(),
          paymentThrough: q.paymentThrough.trim(),
          chqNo: q.paymentThrough.trim().toUpperCase() === 'CHEQUE' ? q.chqNo.trim() : (q.chqNo?.trim() || null),
          depositDate: r.depositDate || null,
          remarks: q.remarks?.trim() || null,
          createdAt: new Date().toISOString(),
        });
        rowsToSave[i] = {
          ...r,
          paidAmount: nextPaid,
          status: deriveInstallmentStatus(dueAmt, nextPaid, r.status),
          recdDate: q.recdDate.trim(),
          followUpDate: qWillBePartial ? qFollowUp : '',
          paymentThrough: q.paymentThrough.trim(),
          chqNo: q.paymentThrough.trim().toUpperCase() === 'CHEQUE' ? q.chqNo.trim() : r.chqNo,
          payments: nextPayments,
        };
      }
    }
    setRows(rowsToSave);

    // Re-validate using flushed rows
    const flushedEmiTotal = rowsToSave.reduce((s, r) => s + (r.rowType === 'PENALTY' ? 0 : (Number(r.amountDue) || 0)), 0);
    const flushedTotal = rowsToSave.reduce((s, r) => s + (Number(r.amountDue) || 0), 0);
    if (rowsToSave.some((r) => !r.amountDue || Number(r.amountDue) <= 0)) {
      showToast('Validation Error', 'Amount is required. EMI / Penalty amount cannot be empty or zero.', 'warning');
      return;
    }
    const missingPenaltyRemark = rowsToSave.find((r) => r.rowType === 'PENALTY' && !r.remarks?.trim());
    if (missingPenaltyRemark) {
      showToast(
        'Remarks Required',
        `Please enter Remarks on Penalty Row #${missingPenaltyRemark.seqNo} explaining why the penalty was added.`,
        'warning'
      );
      return;
    }
    for (const r of rowsToSave) {
      const dueAmt = Number(r.amountDue) || 0;
      const paidVal = Number(r.paidAmount) || 0;
      if (dueAmt > 0 && paidVal > dueAmt + 0.01) {
        showToast(
          'Amount Mismatch',
          `#${r.seqNo}: Paid (₹${paidVal.toLocaleString('en-IN')}) exceeds Amount Due (₹${dueAmt.toLocaleString('en-IN')}).`,
          'error'
        );
        return;
      }
    }
    if (flushedEmiTotal < capitalAmount - 0.01) {
      const diff = capitalAmount - flushedEmiTotal;
      showToast(
        'Validation Error',
        `Scheduled EMIs (₹${flushedEmiTotal.toLocaleString('en-IN')}) are ₹${Math.abs(diff).toLocaleString('en-IN')} below capital limit (₹${capitalAmount.toLocaleString('en-IN')}).`,
        'warning'
      );
      return;
    }
    for (const r of rowsToSave) {
      const splitSum = Object.values(r.companyValues).reduce((sum, amt) => sum + (Number(amt) || 0), 0);
      if (splitSum > 0 && Math.abs((Number(r.amountDue) || 0) - splitSum) > 0.01) {
        showToast('Validation Error', `EMI #${r.seqNo} company splits do not match its Amount Due.`, 'warning');
        return;
      }
      if (isPartialStatus(r.status) && (Number(r.paidAmount) || 0) <= 0) {
        showToast('Partial Amount Required', `Enter Paid (₹) or Add Part-Payment for Partial EMI #${r.seqNo}.`, 'warning');
        return;
      }
      const rowIsPartialWithBalance =
        (isPartialStatus(r.status) || ((Number(r.paidAmount) || 0) > 0 && (Number(r.paidAmount) || 0) < (Number(r.amountDue) || 0))) &&
        (Number(r.paidAmount) || 0) < (Number(r.amountDue) || 0);
      if (rowIsPartialWithBalance && (!r.followUpDate || !r.followUpDate.trim())) {
        setExpandedPaymentSeqs((prev) => new Set(prev).add(r.seqNo));
        showToast('Follow-Up Date Required', `Please enter Next Follow-Up Date for Partial EMI #${r.seqNo} before saving.`, 'warning');
        return;
      }
      const rowHasPayment = (Number(r.paidAmount) || 0) > 0 || isStatusPaid(r.status) || isPartialStatus(r.status);
      if (rowHasPayment && (!r.recdDate || !r.recdDate.trim())) {
        showToast('Received Date Required', `Please enter Recd Date for EMI #${r.seqNo} before saving.`, 'warning');
        return;
      }
      if (rowHasPayment && (!r.paymentThrough || !r.paymentThrough.trim())) {
        showToast('Payment Mode Required', `Please select Payment Mode for EMI #${r.seqNo} before saving.`, 'warning');
        return;
      }
      if (rowHasPayment && r.paymentThrough?.trim().toUpperCase() === 'CHEQUE' && (!r.chqNo || !r.chqNo.trim())) {
        showToast('Cheque Number Required', `Please enter Cheque Number for EMI #${r.seqNo} before saving.`, 'warning');
        return;
      }
      if ((r.payments || []).some((p) => (Number(p.amount) || 0) > 0 && (!p.recdDate || !p.recdDate.trim()))) {
        showToast('Payment Date Required', `Every payment entry in EMI #${r.seqNo} must have a Received Date.`, 'warning');
        return;
      }
      if ((r.payments || []).some((p) => (Number(p.amount) || 0) > 0 && (!p.paymentThrough || !p.paymentThrough.trim()))) {
        showToast('Payment Mode Required', `Every payment entry in EMI #${r.seqNo} must have a Payment Mode.`, 'warning');
        return;
      }
      if ((r.payments || []).some((p) => p.paymentThrough?.trim().toUpperCase() === 'CHEQUE' && (!p.chqNo || !p.chqNo.trim()))) {
        showToast('Cheque Number Required', `Every Cheque payment in EMI #${r.seqNo} must include its Cheque Number.`, 'warning');
        return;
      }
    }

    const finalInterestRaw = latestInterestRef.current !== undefined ? latestInterestRef.current : interestAmount;
    const finalDisbursedRaw = latestDisbursedRef.current !== undefined ? latestDisbursedRef.current : disbursedAmount;
    const finalInterestNum =
      finalInterestRaw !== '' && finalInterestRaw !== null ? Math.max(0, Math.round(Number(finalInterestRaw) || 0)) : 0;
    const finalDisbursedNum =
      finalDisbursedRaw !== '' && finalDisbursedRaw !== null
        ? Math.max(0, Math.round(Number(finalDisbursedRaw) || 0))
        : Math.max(0, flushedEmiTotal - finalInterestNum);

    if (flushedEmiTotal > 0 && finalInterestNum > flushedEmiTotal) {
      showToast(
        'Interest Exceeds Capital',
        `Upfront Interest (₹${finalInterestNum.toLocaleString('en-IN')}) cannot exceed Scheduled Capital (₹${flushedEmiTotal.toLocaleString('en-IN')}).`,
        'warning'
      );
      return;
    }
    if (flushedEmiTotal > 0 && finalDisbursedNum > flushedEmiTotal) {
      showToast(
        'Principal Exceeds Capital',
        `Principal Given (₹${finalDisbursedNum.toLocaleString('en-IN')}) cannot exceed Scheduled Capital (₹${flushedEmiTotal.toLocaleString('en-IN')}).`,
        'warning'
      );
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
      disbursedAmount:
        finalDisbursedRaw !== '' && finalDisbursedRaw !== null
          ? finalDisbursedNum
          : finalInterestNum > 0 && flushedEmiTotal > 0
          ? Math.max(0, flushedEmiTotal - finalInterestNum)
          : null,
      interestAmount: finalInterestNum > 0 ? finalInterestNum : null,
      openingBalance,
      openingBalanceType,
      installments: rowsToSave.map((r) => {
        const companySplits = Object.entries(r.companyValues).reduce<Record<string, number>>((splits, [code, amount]) => {
          if (Number(amount) > 0) splits[code] = Number(amount);
          return splits;
        }, {});

        return {
          id: r.id && !r.id.startsWith('INST-NEW') ? r.id : undefined,
          seqNo: Number(r.seqNo),
          rowType: (r.rowType === 'PENALTY' ? 'PENALTY' : 'EMI') as InstallmentRowType,
          dueDate: r.dueDate,
          amountDue: Number(r.amountDue) || 0,
          paidAmount: Number(r.paidAmount) || 0,
          payments: (r.payments || []).map((p) => ({
            id: p.id,
            amount: Number(p.amount) || 0,
            recdDate: p.recdDate,
            paymentThrough: p.paymentThrough || null,
            chqNo: p.chqNo || null,
            depositDate: p.depositDate || null,
            remarks: p.remarks || null,
          })),
          status: normalizeStatus(r.status),
          recdDate: r.recdDate && r.recdDate.trim() ? r.recdDate.trim() : null,
          followUpDate:
            !isStatusPaid(normalizeStatus(r.status)) &&
            !(Number(r.amountDue || 0) > 0 && Number(r.paidAmount || 0) >= Number(r.amountDue || 0)) &&
            r.followUpDate &&
            r.followUpDate.trim()
              ? r.followUpDate.trim()
              : null,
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
        if (flushedEmiTotal > capitalAmount) {
          const excess = flushedEmiTotal - capitalAmount;
          showToast(
            'Extra Capital Saved',
            `Loan updated to ₹${flushedTotal.toLocaleString('en-IN')} (+₹${excess.toLocaleString('en-IN')} extra above prior ₹${capitalAmount.toLocaleString('en-IN')} capital).`,
            'info'
          );
        } else {
          showToast('Saved Successfully', 'Loan edits, penalties, remarks, payments, and company shares synced to database.', 'success');
        }
        onClose();
      }
    } catch (err: any) {
      setIsSaving(false);
      showToast('Save Failed', err.message || 'Error updating loan.', 'error');
    }
  };

  if (!isOpen || !loan) return null;

  const remainingDiff = capitalAmount - scheduledEmiAmount;
  const hasNewInsertedRows = rows.some((r) => !r.id || r.id.startsWith('INST-NEW'));

  return (
    <ModalFrame onClose={onClose} dismissible={!(isSaving)} className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4 bg-black/80 backdrop-blur-xs animate-in fade-in duration-150">
      <div className={`${styles.modalShell} loan-spreadsheet-modal rounded-2xl w-full max-w-[99vw] h-[97vh] sm:h-[96vh] flex flex-col overflow-hidden motion-modal`}>
        {/* ─── Excel Modal Top Toolbar ─── */}
        <div className={`${styles.modalHeader} px-3 py-2 sm:px-4 sm:py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2 shrink-0`}>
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
                <span
                  title={formatAmountWordsTooltip(scheduledEmiAmount, 'Loan Capital (EMIs)')}
                  className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-100 text-amber-950 border border-amber-300 flex items-center gap-1 shrink-0 shadow-2xs"
                >
                  <span className="text-amber-800">Capital:</span>
                  <MoneyDisplay amount={scheduledEmiAmount} size="xs" amountClassName="text-amber-950 font-bold" />
                </span>

                {totalPenaltyAmount > 0 && (
                  <span
                    title={formatAmountWordsTooltip(totalPenaltyAmount, 'Late Penalty Charges')}
                    className={`${styles.headerPenaltyBadge} font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0`}
                  >
                    <span className="text-amber-700 dark:text-amber-300">+ Penalty ({penaltyRowsCount}):</span>
                    <MoneyDisplay amount={totalPenaltyAmount} size="xs" amountClassName="text-amber-950 dark:text-amber-100 font-bold" />
                  </span>
                )}

                {totalPenaltyAmount > 0 && (
                  <span
                    title={formatAmountWordsTooltip(totalLoanAmount, 'Total Collectible (Capital + Penalty)')}
                    className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-900 border border-slate-300 flex items-center gap-1 shrink-0 shadow-2xs"
                  >
                    <span className="text-slate-600">Total:</span>
                    <MoneyDisplay amount={totalLoanAmount} size="xs" amountClassName="text-slate-900 font-bold" />
                  </span>
                )}

                {totalPaidAmount > 0 && (
                  <span
                    title={formatAmountWordsTooltip(totalPaidAmount, 'Total Paid')}
                    className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-950 border border-emerald-300 flex items-center gap-1 shrink-0 shadow-2xs transition-all animate-in fade-in duration-150"
                  >
                    <span className="text-emerald-800">Paid:</span>
                    <MoneyDisplay amount={totalPaidAmount} size="xs" amountClassName="text-emerald-950 font-bold" />
                  </span>
                )}

                <span
                  title={formatAmountWordsTooltip(totalPendingAmount, 'Closing Balance')}
                  className={`font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 shrink-0 shadow-2xs transition-all duration-150 ${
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
                  <span
                    title={formatAmountWordsTooltip(openingBalance, 'Opening Balance')}
                    className="font-mono text-[10px] sm:text-[11px] font-bold px-2 py-0.5 rounded-md bg-blue-50 text-blue-950 border border-blue-200 flex items-center gap-1 shrink-0 shadow-2xs"
                  >
                    <span className="text-blue-800">Opening {openingBalanceType === 'CREDIT' ? 'Cr' : 'Dr'}:</span>
                    <MoneyDisplay amount={openingBalance} size="xs" amountClassName="text-blue-950 font-bold" />
                  </span>
                )}
              </div>

              <p className="text-[10px] sm:text-[11px] text-slate-500 font-mono mt-1 hidden lg:block">
                Capital Limit: ₹{capitalAmount.toLocaleString('en-IN')} ({numberToIndianWords(capitalAmount)}){totalPenaltyAmount > 0 ? ` • Penalty: ₹${totalPenaltyAmount.toLocaleString('en-IN')}` : ''} • Paid: ₹{totalPaidAmount.toLocaleString('en-IN')} ({paidRowsCount} Full{partialRowsCount > 0 ? `, ${partialRowsCount} Partial` : ''}) • Pending: ₹{totalPendingAmount.toLocaleString('en-IN')} ({pendingRowsCount} Rows) • Atomic Sync
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 md:flex items-center gap-2 shrink-0 w-full md:w-auto">
            <button
              type="button"
              onClick={handleInsertRow}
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

        {/* ─── Over-Capital Notification Banner (When Extra Principal/EMI Above Initial Capital Limit Is Added) ─── */}
        {!validationError && overCapitalAmount > 0 && (
          <div className={`${styles.overCapitalBanner} text-xs font-bold font-mono flex items-center justify-between flex-wrap gap-2 shrink-0 animate-in fade-in duration-100`}>
            <div className="flex items-center gap-2 flex-wrap">
              <Info className="w-4 h-4 text-amber-500 shrink-0" />
              <span>
                Over-Capital Notice: Scheduled EMIs total ₹{scheduledEmiAmount.toLocaleString('en-IN')} (+₹{overCapitalAmount.toLocaleString('en-IN')} extra above ₹{capitalAmount.toLocaleString('en-IN')} loan capital).
              </span>
            </div>
            <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40">
              Extra Capital Allowed
            </span>
          </div>
        )}

        {/* ─── Validation Error Banner (Zero Amount, Under-Capital Gap, or Split Mismatch) ─── */}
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

        {/* ─── Tick Box Bulk Actions Bar ─── */}
        {selectedRowSeqs.size > 0 && (
          <div className={styles.selectionBulkBar}>
            <span className="text-xs font-extrabold font-mono">
              {selectedRowSeqs.size} {selectedRowSeqs.size === 1 ? 'EMI row' : 'EMI rows'} ticked
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openBulkPaymentModal('MERGE')}
                className={`${styles.bulkBtnMerge} px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5`}
                title="Combine all ticked EMIs into 1 single settled EMI row"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Merge to 1 EMI</span>
              </button>
              <button
                type="button"
                onClick={() => openBulkPaymentModal('DISTRIBUTE')}
                className={`${styles.bulkBtnDistribute} px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5`}
                title="Enter one lump-sum amount and apply automatically across each ticked EMI"
              >
                <Wallet className="w-3.5 h-3.5" />
                <span>Pay Across EMIs</span>
              </button>
              <button
                type="button"
                onClick={() => requestBulkAction('Pending')}
                className={`${styles.bulkBtnPending} px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Mark Pending</span>
              </button>
              <button
                type="button"
                onClick={() => requestBulkAction('Delete')}
                className={`${styles.bulkBtnDelete} px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer inline-flex items-center gap-1.5`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Selected</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedRowSeqs(new Set())}
                className={`${styles.bulkBtnClear} px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer`}
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* ─── Unified Scrollable Workspace (Details + Client Profile/KYC + Filter + Table) ─── */}
        <div className={styles.workspaceScroll}>
        {/* ─── Quick Section Dropdown Bar (Professional Accessible Controls on Mobile & Desktop) ─── */}
        <div className={`${styles.filterToolbar} px-3 sm:px-4 py-1.5 flex flex-col gap-2 text-xs shrink-0`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setIsDesktopDetailsOpen((prev) => {
                  const next = !prev;
                  setIsPropsExpanded(next);
                  return next;
                })}
                className={`${styles.detailsToggleBtn} ${
                  (isDesktopDetailsOpen || isPropsExpanded) ? styles.detailsToggleBtnActive : ''
                } font-mono cursor-pointer`}
                title="Expand or collapse borrower terms, capital & ledger summary"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>Loan &amp; Capital Info</span>
                {(isDesktopDetailsOpen || isPropsExpanded) ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {linkedCustomer && (
                <button
                  type="button"
                  onClick={() => setIsClientProfileOpen((prev) => !prev)}
                  className={`${styles.detailsToggleBtn} ${
                    isClientProfileOpen ? styles.detailsToggleBtnKycActive : ''
                  } font-mono cursor-pointer`}
                  title="Expand or collapse Client Identity, Bank Account, UPI, Aadhaar, PAN & Notes"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Client Identity, Bank &amp; KYC</span>
                  {isClientProfileOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              )}

              {isTotalEqualCapital && !hasAnyMismatches ? (
                <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[11px] font-bold border border-emerald-300 flex items-center gap-1 shadow-2xs">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" /> Balanced
                </span>
              ) : (
                <span className="px-2.5 py-1 rounded-md bg-rose-100 text-rose-800 font-mono text-[11px] font-bold border border-rose-300 flex items-center gap-1 shadow-2xs">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-700" /> Capital Mismatch
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between lg:justify-end gap-2 min-w-0">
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
              <span className="text-[11px] font-mono text-slate-500 font-bold shrink-0">
                {emiRowsCount} {emiRowsCount === 1 ? 'EMI' : 'EMIs'}{penaltyRowsCount > 0 ? ` + ${penaltyRowsCount} Penalty` : ''}
              </span>
            </div>
          </div>
        </div>

        {/* ─── Structured 2-Card Executive Metadata Grid (Controlled by Loan & Capital Info Dropdown) ─── */}
        {(isDesktopDetailsOpen || isPropsExpanded) && (
        <div className={`${styles.metaSection} ${styles.metaControlWrap} ${styles.metaTwoCardsGrid} px-3 sm:px-4 py-2 text-xs animate-in fade-in duration-150`}>
          {/* Card 1: Borrower & Loan Terms */}
          <div className={`${styles.metaGroupBox} min-w-0`}>
            <div className={styles.metaGroupHeader}>
              <span>Borrower &amp; Schedule Terms</span>
              <span className="font-sans text-[10px] font-semibold opacity-75 normal-case">Identity · Timing · Status</span>
            </div>

            <div className="space-y-1.5">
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
                        className="h-[1.95rem] bg-white text-slate-800"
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
                    compact
                    className="w-full"
                    buttonClassName="w-full h-[1.95rem] py-1 text-xs"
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
                    buttonClassName="bg-white border-slate-300 h-[1.95rem] py-1"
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
                    buttonClassName="bg-white border-slate-300 h-[1.95rem] py-1"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Capital & Ledger Balances */}
          <div className={`${styles.metaGroupBox} min-w-0`}>
            <div className={styles.metaGroupHeader}>
              <span>Capital &amp; Ledger Balances</span>
              <span className="font-sans text-[10px] font-semibold opacity-75 normal-case">Principal · Interest · Split</span>
            </div>

            <div className="space-y-1.5">
              {/* Row 1: Paid/Disbursed + Interest (2 clean equal halves) */}
              <div className={styles.metaSubGrid2}>
                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Principal Given (₹)</span>
                  </label>
                  <FastGridCellInput
                    value={disbursedAmount}
                    numeric
                    placeholder="e.g. 8,50,000"
                    onLiveDraft={handleDisbursedUpdate}
                    onCommit={handleDisbursedUpdate}
                    className={`${styles.metaInput} font-mono font-bold`}
                  />
                </div>

                <div className="min-w-0">
                  <label className={styles.metaLabel}>
                    <span>Interest (₹)</span>
                    {liveInterestBreakdown.ownershipKind === 'OUTSIDE' ? (
                      <span className="text-[9px] text-purple-600 dark:text-purple-400 font-extrabold">Outside Party</span>
                    ) : liveInterestBreakdown.ownershipKind === 'MIXED' ? (
                      <span className="text-[9px] text-[#C5A059] font-extrabold tabular-nums">
                        ASR ₹{liveInterestBreakdown.asrInterest.toLocaleString('en-IN')} · Out ₹{liveInterestBreakdown.outsideInterest.toLocaleString('en-IN')}
                      </span>
                    ) : liveInterestBreakdown.ownershipKind === 'ASR' ? (
                      <span className="text-[9px] text-emerald-600 dark:text-emerald-400 font-extrabold">ASR Profit</span>
                    ) : (
                      <span className="text-[9px] opacity-70 font-bold">Upfront</span>
                    )}
                  </label>
                  <FastGridCellInput
                    value={interestAmount}
                    numeric
                    placeholder="e.g. 1,50,000"
                    onLiveDraft={handleInterestUpdate}
                    onCommit={handleInterestUpdate}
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
                      buttonClassName="h-[1.95rem] bg-white border-slate-300 px-2"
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

          {/* Responsive Company Split & Interest Cards Strip (Single-Line Summary Banner + Balanced Grid) */}
          {linkedCompanyColumns.length > 0 && (() => {
            const totInt = liveInterestBreakdown.totalInterest;
            const asrPct = totInt > 0 ? (liveInterestBreakdown.asrInterest / totInt) * 100 : 0;
            const outPct = totInt > 0 ? (liveInterestBreakdown.outsideInterest / totInt) * 100 : 0;
            const intRatePct =
              liveInterestBreakdown.totalFunded > 0
                ? (totInt / liveInterestBreakdown.totalFunded) * 100
                : 0;
            const compCount = liveInterestBreakdown.companyBreakdown.length;
            const desktopGridCols =
              compCount === 1
                ? 'sm:grid-cols-1'
                : compCount === 2
                ? 'sm:grid-cols-2'
                : compCount === 3
                ? 'sm:grid-cols-2 lg:grid-cols-3'
                : 'sm:grid-cols-2 lg:grid-cols-4';

            return (
              <div className="col-span-full space-y-2 font-sans">
                {/* Compact Full-Width Upfront Interest Split Banner (Zero Vertical Void) */}
                <div className={`${styles.metaGroupBox} flex flex-wrap items-center justify-between gap-2 py-1.5 px-2.5`}>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wide text-[#701A35] dark:text-[#eed8a1]">
                      Upfront Interest Split
                    </span>
                    <span className="text-[11px] font-extrabold text-[#C5A059] tabular-nums">
                      ₹{totInt.toLocaleString('en-IN')} ({intRatePct.toFixed(1)}%)
                    </span>
                    <span className="hidden sm:inline text-[10px] opacity-65 tabular-nums">
                      · Capital ₹{liveInterestBreakdown.totalFunded.toLocaleString('en-IN')} · Principal ₹{liveInterestBreakdown.totalPrincipal.toLocaleString('en-IN')}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                    <div className="rounded-md border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 inline-flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                        ASR ({asrPct.toFixed(0)}%)
                      </span>
                      <span className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-300">
                        ₹{liveInterestBreakdown.asrInterest.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="rounded-md border border-purple-500/25 bg-purple-500/10 px-2 py-0.5 inline-flex items-center gap-1.5">
                      <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300">
                        Outside ({outPct.toFixed(0)}%)
                      </span>
                      <span className="text-[11px] font-extrabold text-purple-700 dark:text-purple-300">
                        ₹{liveInterestBreakdown.outsideInterest.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Compact Balanced Company Cards Grid (2x4 for 8 Companies, Responsive Mobile/Desktop) */}
                <div className={`grid grid-cols-1 ${desktopGridCols} gap-1.5`}>
                  {liveInterestBreakdown.companyBreakdown.map((row) => (
                    <div
                      key={row.companyId}
                      className={`${styles.metaGroupBox} flex flex-col justify-between gap-1.5 py-1.5 px-2.5 transition-colors hover:border-[#C5A059]/45`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <span className="font-bold text-[11px] leading-snug block break-words">
                            {row.companyName}
                          </span>
                          <div className="flex items-center gap-1 flex-wrap">
                            <span className="text-[9px] font-bold px-1.5 py-[1px] rounded bg-black/5 dark:bg-white/10">
                              {row.companyCode}
                            </span>
                            <span
                              className={`rounded-full px-1.5 py-[1px] text-[9px] font-bold ${
                                row.isOutsideParty
                                  ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              {row.isOutsideParty ? 'Outside' : 'ASR'}
                            </span>
                          </div>
                        </div>
                        <span className="text-[11px] font-extrabold text-[#C5A059] tabular-nums shrink-0 pt-0.5">
                          {row.splitPercent.toFixed(1)}%
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-black/10 dark:border-white/10 tabular-nums">
                        <div className="min-w-0">
                          <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Capital</span>
                          <span className="text-[10.5px] font-bold block whitespace-nowrap">
                            ₹{row.fundedAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Principal</span>
                          <span className="text-[10.5px] font-semibold opacity-90 block whitespace-nowrap">
                            ₹{row.principalAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                        <div className="min-w-0 text-right">
                          <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Interest</span>
                          <span
                            className={`text-[10.5px] font-extrabold block whitespace-nowrap ${
                              row.isOutsideParty
                                ? 'text-purple-700 dark:text-purple-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            ₹{row.interestAmount.toLocaleString('en-IN')}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}
        </div>
        )}

        {/* ─── Collapsible Client Profile, Banking & KYC Panel (Identity & Contact · Bank Account & UPI · KYC & Notes) ─── */}
        {isClientProfileOpen && linkedCustomer && (
          <div className="px-3.5 sm:px-5 py-3 border-b border-slate-300/40 animate-in fade-in duration-150">
            <ClientProfilePanel
              customer={linkedCustomer}
              onUpdated={(updated) => {
                setCustomerName(updated.name);
                if (updated.place) setPlace(updated.place);
                setCustomerClosingBalance(Number(updated.closingBalance || 0));
              }}
            />
          </div>
        )}

        {/* ─── Excel Main Data Grid Table (Responsive Table Format on Both Mobile & Desktop) ─── */}
        <div className={`${styles.sheetScroller} block`}>
          <table className={`${styles.sheetTable} ${visibleCompanyColumns.length <= 3 ? styles.sheetTableFit : ''}`}>
            {/* Table Header */}
            <thead className="font-mono shadow-2xs">
              <tr className={styles.sheetTheadRow}>
                <th className={`${styles.sheetTh} ${styles.sheetStickySeqTh} ${penaltyRowsCount > 0 ? 'w-[104px]' : 'w-[56px]'} text-center`}>
                  <div className="inline-flex items-center justify-center gap-1">
                    <input
                      type="checkbox"
                      aria-label="Select all EMI rows"
                      checked={allRowsSelected}
                      onChange={toggleSelectAllRows}
                      className={styles.rowCheckbox}
                    />
                    <span>#</span>
                  </div>
                </th>
                {hasNewInsertedRows && (
                  <th className={`${styles.sheetTh} w-[168px] text-center`}>Row Type</th>
                )}
                <th className={`${styles.sheetTh} w-[112px]`}>Due Date</th>
                <th className={`${styles.sheetTh} w-[78px]`}>Place</th>
                <th className={`${styles.sheetTh} ${styles.colAmountTh} w-[74px] text-right font-bold`}>Due (₹)</th>
                <th className={`${styles.sheetTh} ${styles.colPaidTh} w-[74px] text-right font-bold`}>Paid (₹)</th>
                <th className={`${styles.sheetTh} ${styles.colBalanceTh} w-[84px] text-right font-bold`}>Balance (₹)</th>
                <th className={`${styles.sheetTh} ${styles.colAddPayTh} w-[68px] text-right font-bold`} title="Enter a new part-payment amount, then select Date & Mode">+ Add Pay</th>
                <th className={`${styles.sheetTh} w-[96px] text-center`}>Status</th>
                <th className={`${styles.sheetTh} w-[112px]`}>Recd Date</th>
                <th className={`${styles.sheetTh} w-[108px]`}>Mode</th>
                <th className={`${styles.sheetTh} w-[112px]`}>Pay Date</th>

                {/* Dynamic Funding Company Headers */}
                {(() => {
                  const totalCompanyAllocated = Object.values(companySums).reduce((s, v) => s + (Number(v) || 0), 0);
                  return visibleCompanyColumns.map((col) => {
                    const isSelected = activeCompanyKeys.has(col.key);
                    const colTotal = companySums[col.key] || 0;
                    const colPct = totalCompanyAllocated > 0 && colTotal > 0
                      ? Math.round((colTotal / totalCompanyAllocated) * 10000) / 100
                      : 0;
                    return (
                      <th
                        key={col.key}
                        className={`${styles.sheetTh} text-right w-[104px] transition-colors ${
                          !isSelected
                            ? 'opacity-50 select-none'
                            : col.isOutside
                            ? `${styles.colOutsideTh} font-bold`
                            : `${styles.colAsrTh} font-bold`
                        }`}
                      >
                        <div className="flex flex-col items-end gap-0.5 leading-tight">
                          <div className="flex items-start justify-end gap-1">
                            <span className="break-words">{col.label}</span>
                            {!isSelected && <span className="text-[9px] text-slate-400 font-mono font-normal">(off)</span>}
                          </div>
                          {isSelected && colPct > 0 && (
                            <span className="text-[9.5px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                              {colPct}%
                            </span>
                          )}
                        </div>
                      </th>
                    );
                  });
                })()}

                <th className={`${styles.sheetTh} w-[112px]`}>Follow-Up Date</th>
                <th className={`${styles.sheetTh} w-[156px]`}>Remarks</th>
                <th className={`${styles.sheetTh} w-[56px] text-center`}>Action</th>
              </tr>
            </thead>

            {/* Table Body */}
            <tbody className="font-mono text-xs">
              {rows.map((row, idx) => {
                const validation = rowMismatches[idx] || { isMismatch: false, isOverPaidMismatch: false, overPaidDiff: 0 };
                const isPenaltyRow = row.rowType === 'PENALTY';
                const isRowPaid = isStatusPaid(row.status);
                const isRowPartial = isPartialStatus(row.status);
                const isRowSelected = selectedRowSeqs.has(row.seqNo);
                const isPaymentsExpanded = expandedPaymentSeqs.has(row.seqNo);
                const rawRowPaid = Math.max(0, Number(row.paidAmount) || 0);
                const isOverPaidMismatch = Boolean(validation.isOverPaidMismatch);
                const effectivePaid = isOverPaidMismatch
                  ? rawRowPaid
                  : getInstallmentPaidAmount({
                      status: row.status,
                      amountDue: row.amountDue,
                      paidAmount: row.paidAmount,
                    });
                const rowBalanceDue = Math.max(0, (Number(row.amountDue) || 0) - effectivePaid);
                const rowPayments = row.payments || [];
                const qDraft = quickPayDrafts[row.seqNo] || { amount: 0, recdDate: '', paymentThrough: '', chqNo: '', remarks: '' };
                const canExpandPayments = isRowPartial || rowPayments.length > 0 || (Number(qDraft.amount) || 0) > 0;
                const rowHasPayment = effectivePaid > 0 || isRowPartial || isRowPaid;
                const isRecdDateMissing = rowHasPayment && !row.recdDate?.trim();
                const isModeMissing = rowHasPayment && !row.paymentThrough?.trim();
                const isChequeMissing = row.paymentThrough?.trim().toUpperCase() === 'CHEQUE' && !row.chqNo?.trim();
                const isPenaltyRemarkMissing = isPenaltyRow && !row.remarks?.trim();
                const totalTableColSpan = (hasNewInsertedRows ? 15 : 14) + visibleCompanyColumns.length;
                const isNewInsertedRow = !row.id || row.id.startsWith('INST-NEW');

                return (
                  <React.Fragment key={row.id || row.seqNo}>
                  <tr
                    onClick={() => {
                      if (canExpandPayments) toggleExpandPayments(row.seqNo);
                    }}
                    title={canExpandPayments ? `Click row to ${isPaymentsExpanded ? 'hide' : 'view / edit'} part-payments for #${row.seqNo}` : undefined}
                    className={`transition-colors ${canExpandPayments ? 'cursor-pointer' : ''} ${
                      isRowSelected
                        ? styles.sheetRowSelected
                        : isOverPaidMismatch
                        ? 'bg-rose-50/80 dark:bg-rose-950/30'
                        : isRowPaid
                        ? 'bg-emerald-100/90 hover:bg-emerald-200/80 font-bold'
                        : isPenaltyRow
                        ? styles.sheetRowPenalty
                        : isRowPartial
                        ? styles.sheetRowPartial
                        : validation.isMismatch
                        ? 'bg-rose-50/60'
                        : idx % 2 === 0
                        ? 'bg-white'
                        : 'bg-[#FAF9F6]'
                    } hover:bg-amber-50/40`}
                  >
                    {/* Tick Box + S.No + Inline Penalty Indicator + Expand Chevron */}
                    <td className={`${styles.sheetTd} p-0 text-center font-bold sticky left-0 z-10 ${
                      isRowPaid ? 'bg-emerald-200/90 text-emerald-950 font-black' : 'bg-[#F4F1EA] text-slate-500'
                    }`}>
                      <div className="py-1.5 px-1.5 flex items-center justify-center gap-1 whitespace-nowrap">
                        <input
                          type="checkbox"
                          aria-label={`Select row ${row.seqNo}`}
                          checked={isRowSelected}
                          onClick={(e) => e.stopPropagation()}
                          onChange={() => toggleSelectRow(row.seqNo)}
                          className={styles.rowCheckbox}
                        />
                        <span className="text-[11px] tabular-nums">{row.seqNo}</span>
                        {isPenaltyRow && (
                          <span
                            className={styles.penaltyRowPill}
                            title={row.splitCompanies ? 'Late Penalty (Split across companies)' : 'Late Penalty (No company split)'}
                          >
                            Penalty
                          </span>
                        )}
                        {canExpandPayments && (
                          <span className={styles.rowExpandChevron} title={`${rowPayments.length} Payments`}>
                            {isPaymentsExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Dynamic Row Type & Split Mode Column (Shown ONLY while inserting unsaved rows; disappears after Save & Sync) */}
                    {hasNewInsertedRows && (
                      <td
                        onClick={(e) => e.stopPropagation()}
                        className={`${styles.sheetTd} ${styles.sheetSelectCell} ${isNewInsertedRow && isPenaltyRow ? styles.penaltySelectActive : ''} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                      >
                        {isNewInsertedRow ? (
                          <CustomSelect
                            value={
                              !isPenaltyRow
                                ? 'EMI'
                                : row.splitCompanies
                                ? 'PENALTY_SPLIT'
                                : 'PENALTY_NO_SPLIT'
                            }
                            options={[
                              { value: 'EMI', label: 'Regular EMI' },
                              { value: 'PENALTY_NO_SPLIT', label: 'Penalty · No Split' },
                              { value: 'PENALTY_SPLIT', label: 'Penalty · Split' },
                            ]}
                            onChange={(val) => handleCellChange(idx, 'rowMode', val)}
                            size="sm"
                            noTruncate
                            buttonClassName="min-h-[1.78rem] w-full rounded-md border-slate-300 bg-white px-2 text-[11px] whitespace-nowrap leading-tight font-bold text-slate-800"
                            menuClassName="min-w-[196px] w-max whitespace-nowrap"
                          />
                        ) : (
                          <div className="flex items-center justify-center">
                            {isPenaltyRow ? (
                              <span className={styles.penaltyRowPill}>Penalty</span>
                            ) : (
                              <span className={styles.savedRowTypeChip}>EMI</span>
                            )}
                          </div>
                        )}
                      </td>
                    )}

                    {/* Due Date with Custom DatePicker */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className={`${styles.sheetTd} ${styles.sheetDateCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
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
                        className={`${styles.gridCellInput} px-2 py-1.5 text-[11px] uppercase ${
                          isRowPaid ? 'text-emerald-950 font-bold' : ''
                        }`}
                      />
                    </td>

                    {/* Amount Due */}
                    <td
                      title={formatAmountWordsTooltip(row.amountDue, isPenaltyRow ? 'Penalty Due' : 'Amount Due')}
                      className={`${styles.sheetTd} p-0 transition-colors ${
                        isRowPaid
                          ? 'bg-emerald-200/90 text-emerald-950 font-black'
                          : isPenaltyRow
                          ? styles.penaltyDueCell
                          : 'bg-amber-50/40'
                      }`}
                    >
                      <FastGridCellInput
                        value={row.amountDue}
                        numeric
                        title={formatAmountWordsTooltip(row.amountDue, 'Amount Due')}
                        onLiveDraft={(val) => liveEditsRef.current.set(`${idx}:amountDue`, { rowIdx: idx, field: 'amountDue', val })}
                        onCommit={(value) => handleCellChange(idx, 'amountDue', Number(value) || 0)}
                        onEnter={() => focusNextGridCell(`${idx}:amountDue`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:amountDue`, direction)}
                        registerRef={registerGridCell(`${idx}:amountDue`)}
                        className={`${styles.gridCellInput} px-2 py-2 text-right font-bold ${
                          isRowPaid ? 'text-emerald-950 font-black' : ''
                        }`}
                      />
                    </td>

                    {/* Total Paid Amount (₹) */}
                    <td
                      title={formatAmountWordsTooltip(effectivePaid, 'Total Paid')}
                      className={`${styles.sheetTd} p-0 transition-colors ${
                        isRowPaid ? 'bg-emerald-200/80 text-emerald-950 font-black' : styles.paidCellTd
                      }`}
                    >
                      <FastGridCellInput
                        value={effectivePaid}
                        numeric
                        placeholder="0"
                        title={formatAmountWordsTooltip(effectivePaid, 'Total Paid')}
                        onLiveDraft={(val) => liveEditsRef.current.set(`${idx}:paidAmount`, { rowIdx: idx, field: 'paidAmount', val })}
                        onCommit={(value) => handleCellChange(idx, 'paidAmount', Number(value) || 0)}
                        onEnter={() => focusNextGridCell(`${idx}:paidAmount`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:paidAmount`, direction)}
                        registerRef={registerGridCell(`${idx}:paidAmount`)}
                        className={`${styles.gridCellInput} px-2 py-2 text-right font-bold ${
                          isRowPaid ? 'text-emerald-950 font-black' : ''
                        }`}
                      />
                    </td>

                    {/* Dedicated Balance Due (₹) Column */}
                    <td
                      title={
                        isOverPaidMismatch
                          ? `Amount Mismatch: Paid exceeds Due by ₹${(effectivePaid - Number(row.amountDue)).toLocaleString('en-IN')}`
                          : rowBalanceDue > 0
                          ? formatAmountWordsTooltip(rowBalanceDue, 'Balance Due')
                          : 'Settled (Zero Balance)'
                      }
                      className={`${styles.sheetTd} px-2 py-2 text-right font-extrabold tabular-nums whitespace-nowrap ${
                        isOverPaidMismatch
                          ? 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          : rowBalanceDue === 0
                          ? styles.balanceClearedCell
                          : styles.balanceDueCell
                      }`}
                    >
                      {isOverPaidMismatch
                        ? `Mismatch`
                        : rowBalanceDue === 0
                        ? '₹0 ✓'
                        : `₹${rowBalanceDue.toLocaleString('en-IN')}`}
                    </td>

                    {/* + Add Pay (₹) — Adds incremental part-payment onto Paid (₹) */}
                    <td
                      className={`${styles.sheetTd} p-0 transition-colors ${
                        isRowPaid ? 'bg-emerald-100/60 text-emerald-700' : styles.addPayCellTd
                      }`}
                    >
                      {isRowPaid ? (
                        <div className="px-1.5 py-2 text-center text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 select-none">
                          Settled
                        </div>
                      ) : (
                        <FastGridCellInput
                          value={row.addPayAmount}
                          numeric
                          placeholder={qDraft.amount > 0 ? `₹${qDraft.amount.toLocaleString('en-IN')}` : isRowPartial ? '+ Add' : ''}
                          title={qDraft.amount > 0 ? `Select Date & Mode in Breakdown to confirm ₹${qDraft.amount.toLocaleString('en-IN')}` : isRowPartial ? `Add next part-payment (Max ₹${rowBalanceDue.toLocaleString('en-IN')})` : 'Enter amount to open Date & Mode selector'}
                          onLiveDraft={(val) => liveEditsRef.current.set(`${idx}:addPayAmount`, { rowIdx: idx, field: 'addPayAmount', val })}
                          onCommit={(value) => handleCellChange(idx, 'addPayAmount', Number(value) || 0)}
                          onEnter={() => focusNextGridCell(`${idx}:addPayAmount`)}
                          onNavigate={(direction) => navigateGridCell(`${idx}:addPayAmount`, direction)}
                          registerRef={registerGridCell(`${idx}:addPayAmount`)}
                          className={`${styles.gridCellInput} px-2 py-2 text-right font-bold`}
                        />
                      )}
                    </td>

                    {/* Status Dropdown (Zero Truncation, Clean Aligned Trigger) */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className={`${styles.sheetTd} ${styles.sheetSelectCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
                      <CustomSelect
                        value={normalizeStatus(row.status)}
                        options={ROW_STATUS_OPTIONS}
                        onChange={(val) => handleCellChange(idx, 'status', val)}
                        size="sm"
                        noTruncate
                        buttonClassName={`min-h-[1.78rem] w-full rounded-md border-slate-300 bg-white px-2 text-xs whitespace-nowrap leading-tight ${
                          isRowPaid
                            ? 'text-emerald-950 font-black'
                            : isRowPartial
                            ? 'text-sky-700 font-bold'
                            : 'text-amber-900 font-bold'
                        }`}
                        menuClassName="w-36"
                      />
                    </td>

                    {/* Recd Date (Mandatory when Paid / Partial) */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      title={isRecdDateMissing ? 'Received Date is required when a payment is entered' : undefined}
                      className={`${styles.sheetTd} ${styles.sheetDateCell} ${isRecdDateMissing ? styles.dateRequiredWarn : ''} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
                      <DatePicker
                        value={row.recdDate}
                        onChange={(d) => handleCellChange(idx, 'recdDate', d)}
                        theme={theme}
                        size="sm"
                        compact={true}
                        placeholder={isRecdDateMissing ? 'Date *' : '—'}
                        className="w-full"
                        buttonClassName={`w-full text-xs ${isRowPaid ? 'bg-emerald-50/90 text-emerald-950 font-bold border-emerald-300' : ''}`}
                      />
                    </td>

                    {/* Payment Through (+ Inline Cheque No * if CHEQUE selected) */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      title={isModeMissing ? 'Payment Mode is required' : isChequeMissing ? 'Cheque Number is required' : undefined}
                      className={`${styles.sheetTd} ${styles.sheetSelectCell} ${isModeMissing ? styles.fieldRequiredWarn : ''} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
                      <div className="space-y-1">
                        <CustomSelect
                          value={row.paymentThrough}
                          options={paymentThroughOptions}
                          onChange={(value) => handlePaymentThroughChange(idx, value)}
                          placeholder={isModeMissing ? 'Mode *' : 'Select'}
                          size="sm"
                          noTruncate
                          buttonClassName="min-h-8 w-full rounded-md border-slate-300 bg-white px-2 text-[11px] text-slate-800 leading-tight"
                          menuClassName="min-w-[10rem]"
                        />
                        {row.paymentThrough?.trim().toUpperCase() === 'CHEQUE' && (
                          <div className={`${styles.chequeInputWrap} ${isChequeMissing ? styles.chequeInputWrapWarn : ''}`}>
                            <span className={styles.chequeInputTag}>Chq</span>
                            <FastGridCellInput
                              value={row.chqNo}
                              placeholder="No *"
                              onCommit={(v) => handleCellChange(idx, 'chqNo', String(v))}
                              className={styles.chequeInputField}
                            />
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Payment Date */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className={`${styles.sheetTd} ${styles.sheetDateCell} p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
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

                      const recvShare = getCompanyShareForPaidAmount(val, row.amountDue, effectivePaid);
                      const balShare = Math.max(0, val - recvShare);
                      const rowPct = row.amountDue > 0 && val > 0
                        ? Math.round((val / Number(row.amountDue)) * 10000) / 100
                        : 0;

                      return (
                        <td
                          key={col.key}
                          className={`${styles.sheetTd} p-0 align-top ${
                            isRowPaid
                              ? 'bg-emerald-100/90 text-emerald-950 font-bold'
                              : col.isOutside
                              ? 'bg-purple-50/30'
                              : 'bg-[#701A35]/5'
                          }`}
                        >
                          <div className="flex flex-col">
                            <FastGridCellInput
                              value={val}
                              numeric
                              placeholder={isPenaltyRow && !row.splitCompanies ? 'No Split' : '0'}
                              title={
                                isPenaltyRow && !row.splitCompanies && val === 0
                                  ? `${col.label}: No share allocated on this Penalty`
                                  : formatAmountWordsTooltip(val, `${col.label} Scheduled (${rowPct}%)`)
                              }
                              onLiveDraft={(draftVal) => liveEditsRef.current.set(`${idx}:${col.key}`, { rowIdx: idx, field: col.key, val: Number(draftVal) || 0 })}
                              onCommit={(value) => handleCellChange(idx, col.key, Number(value) || 0)}
                              onEnter={() => focusNextGridCell(`${idx}:${String(col.key)}`)}
                              onNavigate={(direction) => navigateGridCell(`${idx}:${String(col.key)}`, direction)}
                              registerRef={registerGridCell(`${idx}:${String(col.key)}`)}
                              className={`${styles.gridCellInput} px-2 py-1.5 text-right font-semibold ${
                                isPenaltyRow && !row.splitCompanies && val === 0 ? styles.companyNoSplitInput : ''
                              } ${
                                isRowPaid ? 'text-emerald-950 font-bold' : ''
                              }`}
                            />
                            {val > 0 && (rowPct > 0 || effectivePaid > 0) && (
                              <div className={styles.companyExcelSubGrid}>
                                {rowPct > 0 && (
                                  <>
                                    <span className={styles.companyExcelLabel}>Share</span>
                                    <span className={styles.companyExcelValue}>{rowPct}%</span>
                                  </>
                                )}
                                {effectivePaid > 0 && (
                                  <>
                                    <span
                                      title={formatAmountWordsTooltip(recvShare, `${col.label} Received`)}
                                      className={`${styles.companyExcelLabel} ${styles.companyShareRecv}`}
                                    >
                                      Recv
                                    </span>
                                    <span
                                      title={formatAmountWordsTooltip(recvShare, `${col.label} Received`)}
                                      className={`${styles.companyExcelValue} ${styles.companyShareRecv}`}
                                    >
                                      ₹{recvShare.toLocaleString('en-IN')}
                                    </span>
                                    {balShare > 0 && (
                                      <>
                                        <span
                                          title={formatAmountWordsTooltip(balShare, `${col.label} Balance`)}
                                          className={`${styles.companyExcelLabel} ${styles.companyShareBal}`}
                                        >
                                          Bal
                                        </span>
                                        <span
                                          title={formatAmountWordsTooltip(balShare, `${col.label} Balance`)}
                                          className={`${styles.companyExcelValue} ${styles.companyShareBal}`}
                                        >
                                          ₹{balShare.toLocaleString('en-IN')}
                                        </span>
                                      </>
                                    )}
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      );
                    })}

                    {/* Follow-Up Date (Editable for Pending & Partial EMIs even before payment) */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      title={
                        isRowPartial && rowBalanceDue > 0 && !row.followUpDate?.trim()
                          ? 'Follow-Up Date is required for Partial EMI'
                          : 'Optional Follow-Up Date for pending / partial collection'
                      }
                      className={`${styles.sheetTd} ${styles.sheetDateCell} ${
                        isRowPartial && rowBalanceDue > 0 && !row.followUpDate?.trim() ? styles.dateRequiredWarn : ''
                      } p-1 ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
                      {isRowPaid ? (
                        <div className="px-1.5 py-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 select-none">
                          Settled
                        </div>
                      ) : (
                        <DatePicker
                          value={row.followUpDate}
                          onChange={(d) => handleCellChange(idx, 'followUpDate', d)}
                          theme={theme}
                          size="sm"
                          compact={true}
                          placeholder={isRowPartial && rowBalanceDue > 0 ? 'Follow-up *' : '—'}
                          className="w-full"
                          buttonClassName="w-full text-xs"
                        />
                      )}
                    </td>

                    {/* Remarks (Mandatory on Penalty rows; editable across all rows & saved in DB) */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      title={isPenaltyRemarkMissing ? 'Remarks are required on Penalty rows to document the reason' : (row.remarks || 'Enter remarks / reason')}
                      className={`${styles.sheetTd} p-0 ${isPenaltyRemarkMissing ? styles.fieldRequiredWarn : ''} ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
                      <FastGridCellInput
                        value={row.remarks}
                        placeholder={isPenaltyRow ? 'Reason *' : 'Remarks...'}
                        onLiveDraft={(val) => liveEditsRef.current.set(`${idx}:remarks`, { rowIdx: idx, field: 'remarks', val })}
                        onCommit={(value) => handleCellChange(idx, 'remarks', String(value))}
                        onEnter={() => focusNextGridCell(`${idx}:remarks`)}
                        onNavigate={(direction) => navigateGridCell(`${idx}:remarks`, direction)}
                        registerRef={registerGridCell(`${idx}:remarks`)}
                        className={`${styles.gridCellInput} px-2 py-1.5 text-[11px] ${
                          isRowPaid ? 'text-emerald-950 font-bold' : ''
                        }`}
                      />
                    </td>

                    {/* Actions */}
                    <td
                      onClick={(e) => e.stopPropagation()}
                      className={`${styles.sheetTd} px-1.5 py-1 text-center ${isRowPaid ? 'bg-emerald-100/90' : ''}`}
                    >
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
                          onClick={() => requestDeleteSingleRow(idx)}
                          className={`${styles.sheetRowBtn} ${styles.sheetRowBtnDelete} cursor-pointer`}
                          title="Delete row (asks confirmation)"
                          aria-label={`Delete row ${row.seqNo}`}
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {canExpandPayments && isPaymentsExpanded && (() => {
                    const rowCheckedPayments = rowPayments.filter((p) => selectedPaymentIds.has(p.id));
                    const allRowPaymentsChecked = rowPayments.length > 0 && rowCheckedPayments.length === rowPayments.length;
                    const activeComps = visibleCompanyColumns.filter(
                      (c) => activeCompanyKeys.has(c.key) && (Number(row.companyValues[c.key]) || 0) > 0
                    );
                    return (
                    <tr className={styles.receiptDrawerRow}>
                      {/* Compact tree gutter under # column so breakdown flows cleanly with zero wasted left void */}
                      <td colSpan={1} className={styles.receiptDrawerIndentCell} />
                      <td colSpan={totalTableColSpan - 1} className="py-1.5 pr-2 pl-2">
                        <div className={styles.receiptDrawerCard}>
                          <div className={styles.receiptDrawerHeader}>
                            <div className="flex flex-wrap items-center gap-2">
                              <Receipt className="w-4 h-4 text-[#701A35] dark:text-[#EED8A1]" />
                              <span className="text-xs font-extrabold uppercase tracking-wider text-[#701A35] dark:text-[#EED8A1]">
                                {isPenaltyRow ? 'Penalty' : 'EMI'} #{row.seqNo} Part-Payment Breakdown ({rowPayments.length} {rowPayments.length === 1 ? 'Payment' : 'Payments'})
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                              {rowCheckedPayments.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => requestDeletePaymentEntries(idx, rowCheckedPayments)}
                                  className={`${styles.bulkBtnDelete} inline-flex items-center gap-1.5 px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>Delete Selected ({rowCheckedPayments.length})</span>
                                </button>
                              )}
                              <span
                                title={formatAmountWordsTooltip(Number(row.amountDue || 0), 'EMI Due')}
                                className="px-2 py-0.5 rounded bg-slate-500/15 text-slate-700 dark:text-slate-200"
                              >
                                EMI Due: ₹{Number(row.amountDue || 0).toLocaleString('en-IN')}
                              </span>
                              <span
                                title={formatAmountWordsTooltip(effectivePaid, 'Total Paid')}
                                className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              >
                                Paid: ₹{effectivePaid.toLocaleString('en-IN')}
                              </span>
                              <span
                                title={rowBalanceDue > 0 ? formatAmountWordsTooltip(rowBalanceDue, 'Balance Due') : 'Settled'}
                                className={`px-2 py-0.5 rounded ${
                                rowBalanceDue === 0
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              }`}>
                                Balance Due: ₹{rowBalanceDue.toLocaleString('en-IN')}
                              </span>
                              {(isRowPartial || Boolean(row.followUpDate)) && rowBalanceDue > 0 && (
                                <span
                                  title={row.followUpDate ? `Scheduled Follow-Up Date: ${row.followUpDate}` : 'Follow-Up Date not set yet'}
                                  className={`${styles.receiptDrawerFollowUpBadge} ${!row.followUpDate?.trim() ? styles.receiptDrawerFollowUpBadgeMissing : ''}`}
                                >
                                  Follow-Up: {row.followUpDate?.trim() || 'Required'}
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => toggleExpandPayments(row.seqNo)}
                                className="p-1 rounded-md hover:bg-slate-500/20 text-slate-500 dark:text-slate-300 cursor-pointer"
                                title="Collapse breakdown"
                                aria-label="Collapse part-payment breakdown"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {rowPayments.length > 0 && (
                          <div className={styles.receiptSubTableWrap}>
                            <table className={styles.receiptSubTable}>
                              <thead>
                                <tr>
                                  <th className="w-9 text-center">
                                    <input
                                      type="checkbox"
                                      aria-label={`Select all payments in EMI ${row.seqNo}`}
                                      checked={allRowPaymentsChecked}
                                      onChange={() => toggleSelectAllRowPayments(rowPayments)}
                                      className={styles.rowCheckbox}
                                    />
                                  </th>
                                  <th className="w-9 text-center">#</th>
                                  <th className="w-[122px]">Recd Date</th>
                                  <th className="text-right">Amount Paid (₹)</th>
                                  <th className="text-right">Running Paid (₹)</th>
                                  <th className="text-right">Balance After (₹)</th>
                                  <th className="w-[100px] text-center">Mode</th>
                                  <th>Ref / Chq</th>
                                  {activeComps.map((c) => (
                                    <th key={c.key} className="text-right">
                                      {c.label}
                                    </th>
                                  ))}
                                  <th>Remarks</th>
                                  <th className="w-[74px] text-center">Action</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(() => {
                                  let runningPaid = 0;
                                  return rowPayments.map((p, pIdx) => {
                                    const isEditingRow =
                                      editingPaymentDraft?.rowIndex === idx && editingPaymentDraft?.paymentId === p.id;
                                    const pAmt = isEditingRow ? Number(editingPaymentDraft.amount) || 0 : Number(p.amount) || 0;
                                    runningPaid += pAmt;
                                    const balAfter = Math.max(0, (Number(row.amountDue) || 0) - runningPaid);
                                    const isPaySelected = selectedPaymentIds.has(p.id);
                                    const missingPDate = !p.recdDate?.trim();

                                    if (isEditingRow && editingPaymentDraft) {
                                      const isEditCheque = editingPaymentDraft.paymentThrough.trim().toUpperCase() === 'CHEQUE';
                                      return (
                                        <tr key={p.id || pIdx} className={styles.sheetRowSelected}>
                                          <td className="text-center">
                                            <input
                                              type="checkbox"
                                              checked={isPaySelected}
                                              onChange={() => togglePaymentSelection(p.id)}
                                              className={styles.rowCheckbox}
                                            />
                                          </td>
                                          <td className="text-center font-bold">#{pIdx + 1}</td>
                                          <td className={styles.sheetDateCell}>
                                            <DatePicker
                                              value={editingPaymentDraft.recdDate}
                                              onChange={(d) => setEditingPaymentDraft((prev) => prev ? { ...prev, recdDate: d } : null)}
                                              theme={theme}
                                              size="sm"
                                              compact
                                              placeholder="Date *"
                                              className="w-full"
                                            />
                                          </td>
                                          <td>
                                            <FastGridCellInput
                                              value={editingPaymentDraft.amount}
                                              numeric
                                              onCommit={(v) => setEditingPaymentDraft((prev) => prev ? { ...prev, amount: Number(v) || 0 } : null)}
                                              className="w-24 h-8 px-2 rounded-md border border-amber-500/50 bg-white dark:bg-slate-900 text-right font-mono font-bold text-xs"
                                            />
                                          </td>
                                          <td className="text-right font-bold tabular-nums whitespace-nowrap">
                                            ₹{runningPaid.toLocaleString('en-IN')}
                                          </td>
                                          <td className="text-right font-extrabold tabular-nums whitespace-nowrap text-amber-600 dark:text-amber-300">
                                            ₹{balAfter.toLocaleString('en-IN')}
                                          </td>
                                          <td className={styles.sheetSelectCell}>
                                            <CustomSelect
                                              value={editingPaymentDraft.paymentThrough}
                                              options={paymentThroughOptions}
                                              onChange={(v) => setEditingPaymentDraft((prev) => prev ? { ...prev, paymentThrough: v } : null)}
                                              placeholder="Mode *"
                                              size="sm"
                                              noTruncate
                                              buttonClassName="h-8 w-full rounded-md border-slate-300 bg-white px-2 text-[11px] text-slate-800 whitespace-nowrap"
                                              menuClassName="min-w-[9rem]"
                                            />
                                          </td>
                                          <td>
                                            <input
                                              type="text"
                                              value={editingPaymentDraft.chqNo}
                                              onChange={(e) => setEditingPaymentDraft((prev) => prev ? { ...prev, chqNo: e.target.value } : null)}
                                              placeholder={isEditCheque ? 'Chq No *' : 'Ref'}
                                              className={`w-24 h-8 px-2 rounded-md border text-xs bg-white dark:bg-slate-900 ${
                                                isEditCheque && !editingPaymentDraft.chqNo.trim()
                                                  ? styles.fieldRequiredWarnInput
                                                  : 'border-slate-400/40'
                                              }`}
                                            />
                                          </td>
                                          {activeComps.map((c) => {
                                            const cDue = Number(row.companyValues[c.key]) || 0;
                                            const cPay = getCompanyShareForPaidAmount(cDue, row.amountDue, pAmt);
                                            return (
                                              <td key={c.key} className="text-right font-semibold tabular-nums whitespace-nowrap">
                                                ₹{cPay.toLocaleString('en-IN')}
                                              </td>
                                            );
                                          })}
                                          <td>
                                            <input
                                              type="text"
                                              value={editingPaymentDraft.remarks}
                                              onChange={(e) => setEditingPaymentDraft((prev) => prev ? { ...prev, remarks: e.target.value } : null)}
                                              placeholder="Notes"
                                              className="w-24 h-8 px-2 rounded-md border border-slate-400/40 text-xs bg-white dark:bg-slate-900"
                                            />
                                          </td>
                                          <td className="text-center">
                                            <div className="inline-flex items-center gap-1">
                                              <button
                                                type="button"
                                                onClick={saveEditPaymentEntry}
                                                className={`${styles.sheetRowBtn} bg-emerald-600 text-white border-emerald-500 cursor-pointer`}
                                                title="Save changes"
                                              >
                                                <Check className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setEditingPaymentDraft(null)}
                                                className={`${styles.sheetRowBtn} cursor-pointer`}
                                                title="Cancel edit"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            </div>
                                          </td>
                                        </tr>
                                      );
                                    }

                                    return (
                                      <tr key={p.id || pIdx} className={isPaySelected ? styles.sheetRowSelected : ''}>
                                        <td className="text-center">
                                          <input
                                            type="checkbox"
                                            aria-label={`Select payment #${pIdx + 1}`}
                                            checked={isPaySelected}
                                            onChange={() => togglePaymentSelection(p.id)}
                                            className={styles.rowCheckbox}
                                          />
                                        </td>
                                        <td className="text-center font-bold text-slate-500 dark:text-slate-400">
                                          #{pIdx + 1}
                                        </td>
                                        <td className={`${styles.sheetDateCell} ${missingPDate ? styles.dateRequiredWarn : ''}`}>
                                          <DatePicker
                                            value={p.recdDate}
                                            onChange={(d) => handleUpdatePaymentDate(idx, p.id, d)}
                                            theme={theme}
                                            size="sm"
                                            compact
                                            placeholder="Date *"
                                            className="w-full"
                                          />
                                        </td>
                                        <td
                                          title={formatAmountWordsTooltip(pAmt, `Payment #${pIdx + 1}`)}
                                          className="text-right font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap"
                                        >
                                          ₹{pAmt.toLocaleString('en-IN')}
                                        </td>
                                        <td
                                          title={formatAmountWordsTooltip(runningPaid, 'Running Paid')}
                                          className="text-right font-bold tabular-nums whitespace-nowrap"
                                        >
                                          ₹{runningPaid.toLocaleString('en-IN')}
                                        </td>
                                        <td
                                          title={balAfter > 0 ? formatAmountWordsTooltip(balAfter, 'Balance After Payment') : 'Settled'}
                                          className={`text-right font-extrabold tabular-nums whitespace-nowrap ${
                                            balAfter === 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'
                                          }`}
                                        >
                                          ₹{balAfter.toLocaleString('en-IN')}
                                        </td>
                                        <td className="text-center">
                                          {p.paymentThrough ? (
                                            <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-slate-500/15 text-slate-800 dark:text-slate-200 border border-slate-500/20 font-bold text-[10px] uppercase whitespace-nowrap">
                                              {p.paymentThrough}
                                            </span>
                                          ) : '—'}
                                        </td>
                                        <td className="whitespace-nowrap">{p.chqNo || '—'}</td>
                                        {activeComps.map((c) => {
                                          const cDue = Number(row.companyValues[c.key]) || 0;
                                          const cPay = getCompanyShareForPaidAmount(cDue, row.amountDue, pAmt);
                                          return (
                                            <td
                                              key={c.key}
                                              title={formatAmountWordsTooltip(cPay, `${c.label} Share`)}
                                              className="text-right font-semibold text-slate-700 dark:text-slate-200 tabular-nums whitespace-nowrap"
                                            >
                                              ₹{cPay.toLocaleString('en-IN')}
                                            </td>
                                          );
                                        })}
                                        <td className="max-w-[160px] break-words">{p.remarks || '—'}</td>
                                        <td className="text-center">
                                          <div className="inline-flex items-center justify-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => startEditPaymentEntry(idx, p)}
                                              className={`${styles.sheetRowBtn} ${styles.sheetRowBtnEdit} cursor-pointer`}
                                              title="Edit this payment entry"
                                              aria-label={`Edit payment ${pIdx + 1}`}
                                            >
                                              <Pencil className="w-3 h-3" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => requestDeletePaymentEntries(idx, [p])}
                                              className={`${styles.sheetRowBtn} ${styles.sheetRowBtnDelete} cursor-pointer`}
                                              title="Delete this payment entry (asks confirmation)"
                                              aria-label={`Remove payment ${pIdx + 1}`}
                                            >
                                              <Trash2 className="w-3 h-3" />
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  });
                                })()}
                              </tbody>
                              <tfoot>
                                <tr className={styles.receiptSubTableFoot}>
                                  <td colSpan={3} className="uppercase text-[10px] tracking-wider">
                                    Total ({rowPayments.length} {rowPayments.length === 1 ? 'Payment' : 'Payments'})
                                  </td>
                                  <td
                                    title={formatAmountWordsTooltip(effectivePaid, 'Total Paid')}
                                    className="text-right text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap"
                                  >
                                    ₹{effectivePaid.toLocaleString('en-IN')}
                                  </td>
                                  <td className="text-right opacity-45">—</td>
                                  <td
                                    title={rowBalanceDue > 0 ? formatAmountWordsTooltip(rowBalanceDue, 'Balance Due') : 'Settled'}
                                    className={`text-right tabular-nums whitespace-nowrap ${
                                    rowBalanceDue === 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                                  }`}>
                                    ₹{rowBalanceDue.toLocaleString('en-IN')}
                                  </td>
                                  <td colSpan={2} />
                                  {activeComps.map((c) => {
                                    const cDue = Number(row.companyValues[c.key]) || 0;
                                    const cTotalPaid = getCompanyShareForPaidAmount(cDue, row.amountDue, effectivePaid);
                                    return (
                                      <td
                                        key={c.key}
                                        title={formatAmountWordsTooltip(cTotalPaid, `${c.label} Total Paid`)}
                                        className="text-right text-emerald-700 dark:text-emerald-300 tabular-nums whitespace-nowrap"
                                      >
                                        ₹{cTotalPaid.toLocaleString('en-IN')}
                                      </td>
                                    );
                                  })}
                                  <td colSpan={2} />
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                          )}

                          {rowBalanceDue > 0 && (
                            <div className={styles.quickAddPayBar}>
                              <div className="w-[132px] shrink-0">
                                <span className="block text-[9.5px] font-extrabold uppercase text-[#701A35] dark:text-[#EED8A1] mb-1">
                                  Add Payment (₹)
                                </span>
                                <FastGridCellInput
                                  value={qDraft.amount}
                                  numeric
                                  placeholder="Enter amount"
                                  title={`Remaining balance: ₹${rowBalanceDue.toLocaleString('en-IN')} (${numberToIndianWords(rowBalanceDue)})`}
                                  onCommit={(v) => setQuickPayDrafts((prev) => ({
                                    ...prev,
                                    [row.seqNo]: { ...qDraft, amount: Number(v) || 0 },
                                  }))}
                                  className="w-full h-8 px-2.5 rounded-md border border-[#701A35]/35 dark:border-[#EED8A1]/30 bg-white dark:bg-slate-900 text-right font-mono font-bold text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#C5A059]"
                                />
                              </div>
                              <div className={`${styles.sheetDateCell} w-[130px] shrink-0`}>
                                <span className="block text-[9.5px] font-extrabold uppercase opacity-75 mb-1">
                                  Recd Date *
                                </span>
                                <DatePicker
                                  value={qDraft.recdDate}
                                  onChange={(d) => setQuickPayDrafts((prev) => ({
                                    ...prev,
                                    [row.seqNo]: { ...qDraft, recdDate: d },
                                  }))}
                                  theme={theme}
                                  size="sm"
                                  compact
                                  placeholder="Select date"
                                  className="w-full"
                                  buttonClassName="h-8 w-full text-xs"
                                />
                              </div>
                              <div className={`${styles.sheetSelectCell} w-[124px] shrink-0`}>
                                <span className="block text-[9.5px] font-extrabold uppercase opacity-75 mb-1">
                                  Payment Mode *
                                </span>
                                <CustomSelect
                                  value={qDraft.paymentThrough}
                                  options={paymentThroughOptions}
                                  onChange={(v) => setQuickPayDrafts((prev) => ({
                                    ...prev,
                                    [row.seqNo]: { ...qDraft, paymentThrough: v, chqNo: v.toUpperCase() === 'CHEQUE' ? qDraft.chqNo : '' },
                                  }))}
                                  placeholder="Select"
                                  size="sm"
                                  noTruncate
                                  buttonClassName="h-8 w-full rounded-md border-slate-300 bg-white px-2 text-[11px] text-slate-800 whitespace-nowrap"
                                  menuClassName="min-w-[9rem]"
                                />
                              </div>
                              {qDraft.paymentThrough?.trim().toUpperCase() === 'CHEQUE' && (
                                <div className="w-[120px] shrink-0">
                                  <span className="block text-[9.5px] font-extrabold uppercase text-amber-600 dark:text-amber-300 mb-1">
                                    Cheque No *
                                  </span>
                                  <input
                                    type="text"
                                    value={qDraft.chqNo}
                                    onChange={(e) => setQuickPayDrafts((prev) => ({
                                      ...prev,
                                      [row.seqNo]: { ...qDraft, chqNo: e.target.value },
                                    }))}
                                    placeholder="Enter Chq #"
                                    className="w-full h-8 px-2.5 rounded-md border border-amber-500/60 bg-white dark:bg-slate-900 font-mono text-xs"
                                  />
                                </div>
                              )}
                              {((isRowPartial && rowBalanceDue > 0 && !(qDraft.amount >= rowBalanceDue)) || (qDraft.amount > 0 && qDraft.amount < rowBalanceDue)) && (
                                <div className={`${styles.sheetDateCell} w-[132px] shrink-0 ${!(isRowPartial ? row.followUpDate : qDraft.followUpDate)?.trim() ? styles.dateRequiredWarn : ''}`}>
                                  <span className="block text-[9.5px] font-extrabold uppercase text-[#701A35] dark:text-[#EED8A1] mb-1">
                                    Follow-Up Date *
                                  </span>
                                  <DatePicker
                                    value={isRowPartial ? row.followUpDate : (qDraft.followUpDate || '')}
                                    onChange={(d) => {
                                      setQuickPayDrafts((prev) => ({
                                        ...prev,
                                        [row.seqNo]: { ...qDraft, followUpDate: d },
                                      }));
                                      if (isRowPartial || effectivePaid > 0) {
                                        handleCellChange(idx, 'followUpDate', d);
                                      }
                                    }}
                                    theme={theme}
                                    size="sm"
                                    compact
                                    placeholder="Follow-up *"
                                    className="w-full"
                                    buttonClassName="h-8 w-full text-xs"
                                  />
                                </div>
                              )}
                              <div className="w-[190px] sm:w-[210px] shrink-0">
                                <span className="block text-[9.5px] font-extrabold uppercase opacity-75 mb-1">
                                  Remarks (Optional)
                                </span>
                                <input
                                  type="text"
                                  value={qDraft.remarks}
                                  onChange={(e) => setQuickPayDrafts((prev) => ({
                                    ...prev,
                                    [row.seqNo]: { ...qDraft, remarks: e.target.value },
                                  }))}
                                  placeholder="Ref / notes"
                                  className="w-full h-8 px-2.5 rounded-md border border-slate-500/35 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:border-[#C5A059]"
                                />
                              </div>
                              <div className="ml-auto flex items-center gap-2.5 shrink-0">
                                <span
                                  title={formatAmountWordsTooltip(rowBalanceDue, 'Remaining Due')}
                                  className="hidden xl:inline-flex items-center px-2.5 py-1 rounded-lg bg-[#C5A059]/10 border border-[#C5A059]/30 text-[10.5px] font-mono font-bold text-[#701A35] dark:text-[#EED8A1]"
                                >
                                  Remaining: ₹{rowBalanceDue.toLocaleString('en-IN')}
                                </span>
                                <button
                                  type="button"
                                  disabled={addingPaymentSeq === row.seqNo}
                                  onClick={() => handleAddQuickPayment(idx)}
                                  className={`${styles.addPaymentBtn} h-8 px-4 rounded-xl font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-60 disabled:cursor-not-allowed`}
                                >
                                  <Plus className="w-3.5 h-3.5 text-amber-200" />
                                  <span>{addingPaymentSeq === row.seqNo ? 'Saving...' : 'Add Payment'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })()}
                  </React.Fragment>
                );
              })}
            </tbody>

            {/* ─── Exact Aligned Footer Totals Row ─── */}
            <tfoot className={`${styles.sheetFooter} font-mono text-xs font-bold text-slate-900 shadow-xs`}>
              <tr>
                <td colSpan={hasNewInsertedRows ? 4 : 3} className={`${styles.sheetFooterTd} ${styles.sheetFooterSticky} text-left font-extrabold tracking-wide whitespace-nowrap`}>
                  TOTAL · {emiRowsCount} {emiRowsCount === 1 ? 'EMI' : 'EMIs'}{penaltyRowsCount > 0 ? ` + ${penaltyRowsCount} Penalty` : ''}
                </td>
                <td
                  title={formatAmountWordsTooltip(totalLoanAmount, 'Total Scheduled')}
                  className={`${styles.sheetFooterTd} text-right font-extrabold whitespace-nowrap tabular-nums ${
                  !validationError ? styles.sheetFooterAmountOk : styles.sheetFooterAmountErr
                }`}>
                  ₹{totalLoanAmount.toLocaleString('en-IN')}
                </td>
                <td
                  title={formatAmountWordsTooltip(totalPaidAmount, 'Total Collected')}
                  className={`${styles.sheetFooterTd} ${styles.sheetFooterPaid} text-right font-extrabold whitespace-nowrap tabular-nums`}
                >
                  ₹{totalPaidAmount.toLocaleString('en-IN')}
                </td>
                <td
                  title={totalPendingAmount > 0 ? formatAmountWordsTooltip(totalPendingAmount, 'Total Balance Due') : 'Fully Settled'}
                  className={`${styles.sheetFooterTd} text-right font-extrabold whitespace-nowrap tabular-nums ${
                  totalPendingAmount === 0 ? 'text-emerald-600 dark:text-emerald-300' : 'text-rose-600 dark:text-rose-300'
                }`}>
                  ₹{totalPendingAmount.toLocaleString('en-IN')}
                </td>
                <td className={`${styles.sheetFooterTd} text-center text-[10px] font-bold text-slate-400 whitespace-nowrap`}>
                  —
                </td>
                <td className={`${styles.sheetFooterTd} ${styles.sheetFooterPaid} text-center font-bold leading-tight`}>
                  <div>{paidRowsCount} Full</div>
                  {partialRowsCount > 0 && (
                    <div className="text-[10px] opacity-90">{partialRowsCount} Partial</div>
                  )}
                </td>
                <td className={styles.sheetFooterTd} />
                <td className={styles.sheetFooterTd} />
                <td className={styles.sheetFooterTd} />

                {/* Dynamic Funding Company Column Totals (Matched Excel Sub-Grid Format) */}
                {visibleCompanyColumns.map((col) => {
                  const isSelected = activeCompanyKeys.has(col.key);
                  const sum = companySums[col.key] || 0;
                  const collectedSum = rows.reduce((acc, r) => {
                    const cDue = Number(r.companyValues[col.key]) || 0;
                    const effPaid = getInstallmentPaidAmount({ status: r.status, amountDue: r.amountDue, paidAmount: r.paidAmount });
                    return acc + getCompanyShareForPaidAmount(cDue, r.amountDue, effPaid);
                  }, 0);
                  const balanceSum = Math.max(0, sum - collectedSum);
                  return (
                    <td
                      key={col.key}
                      className={`${styles.sheetFooterTd} ${styles.sheetFooterCompanyTd} font-bold transition-colors whitespace-nowrap tabular-nums ${
                        !isSelected
                          ? 'opacity-50'
                          : col.isOutside
                          ? styles.sheetFooterOutside
                          : styles.sheetFooterAsr
                      }`}
                    >
                      {isSelected ? (
                        <div className="flex flex-col">
                          <div
                            title={formatAmountWordsTooltip(sum, `${col.label} Scheduled Total`)}
                            className="px-2 py-1.5 text-right font-extrabold"
                          >
                            ₹{sum.toLocaleString('en-IN')}
                          </div>
                          {(() => {
                            const totalCompanyAllocated = Object.values(companySums).reduce((s, v) => s + (Number(v) || 0), 0);
                            const sumPct = totalCompanyAllocated > 0 && sum > 0 ? Math.round((sum / totalCompanyAllocated) * 10000) / 100 : 0;
                            if (sumPct <= 0 && totalPaidAmount <= 0) return null;
                            return (
                              <div className={styles.companyExcelSubGrid}>
                                {sumPct > 0 && (
                                  <>
                                    <span className={styles.companyExcelLabel}>Share</span>
                                    <span className={styles.companyExcelValue}>{sumPct}%</span>
                                  </>
                                )}
                                {totalPaidAmount > 0 && (
                                  <>
                                    <span
                                      title={formatAmountWordsTooltip(collectedSum, `${col.label} Received Total`)}
                                      className={`${styles.companyExcelLabel} ${styles.companyShareRecv}`}
                                    >
                                      Recv
                                    </span>
                                    <span
                                      title={formatAmountWordsTooltip(collectedSum, `${col.label} Received Total`)}
                                      className={`${styles.companyExcelValue} ${styles.companyShareRecv}`}
                                    >
                                      ₹{collectedSum.toLocaleString('en-IN')}
                                    </span>
                                    <span
                                      title={balanceSum > 0 ? formatAmountWordsTooltip(balanceSum, `${col.label} Balance Due`) : 'Settled'}
                                      className={`${styles.companyExcelLabel} ${styles.companyShareBal}`}
                                    >
                                      Bal
                                    </span>
                                    <span
                                      title={balanceSum > 0 ? formatAmountWordsTooltip(balanceSum, `${col.label} Balance Due`) : 'Settled'}
                                      className={`${styles.companyExcelValue} ${styles.companyShareBal}`}
                                    >
                                      {balanceSum === 0 ? '₹0 ✓' : `₹${balanceSum.toLocaleString('en-IN')}`}
                                    </span>
                                  </>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      ) : (
                        <div className="px-2 py-2 text-right">—</div>
                      )}
                    </td>
                  );
                })}

                <td className={styles.sheetFooterTd} />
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

      {/* ─── Single Row Deletion Confirmation Dialog (Detailed Excel Table Format) ─── */}
      {pendingDeleteRowIdx !== null && rows[pendingDeleteRowIdx] && (() => {
        const targetRow = rows[pendingDeleteRowIdx];
        const isPenalty = targetRow.rowType === 'PENALTY';
        const rowPaid = getInstallmentPaidAmount({
          status: targetRow.status,
          amountDue: targetRow.amountDue,
          paidAmount: targetRow.paidAmount,
        });
        const rowBal = Math.max(0, (Number(targetRow.amountDue) || 0) - rowPaid);
        const activeSplitCols = visibleCompanyColumns.filter(
          (col) => activeCompanyKeys.has(col.key) && (Number(targetRow.companyValues[col.key]) || 0) > 0
        );
        const remainingEmiAfter = scheduledEmiAmount - (isPenalty ? 0 : (Number(targetRow.amountDue) || 0));
        const remainingPenaltyAfter = totalPenaltyAmount - (isPenalty ? (Number(targetRow.amountDue) || 0) : 0);

        return (
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-row-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingDeleteRowIdx(null);
            }}
          >
            <div className={`${styles.confirmDialog} ${styles.confirmDialogWide}`}>
              <div className={styles.confirmDialogHeader}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={styles.confirmIconBadge}>
                    <Trash2 className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 id="delete-row-title" className="text-sm font-extrabold tracking-tight font-serif">
                        Confirm Delete Row #{targetRow.seqNo}
                      </h3>
                      <span className={isPenalty ? styles.penaltyTypeBadge : 'px-2 py-0.5 rounded bg-slate-500/15 text-[9.5px] font-mono font-bold uppercase border border-slate-400/30'}>
                        {isPenalty ? 'Penalty' : 'Regular EMI'}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-80 font-mono truncate">
                      Review complete row details before removing from {loan.codeNo || loan.id}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDeleteRowIdx(null)}
                  className={styles.confirmCloseBtn}
                  title="Close popup"
                  aria-label="Close delete row confirmation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 sm:p-5 space-y-3.5 text-xs">
                {/* Table 1: Schedule, Status, Mode & Remarks Details */}
                <div className="rounded-xl border border-[#701A35]/20 dark:border-[#EED8A1]/20 overflow-x-auto bg-slate-500/5">
                  <table className="w-full text-left font-mono text-[11px] border-collapse">
                    <thead className="bg-[#701A35]/10 dark:bg-[#251320]/75 border-b border-[#701A35]/15 dark:border-[#EED8A1]/20">
                      <tr>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15"># / Type</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Due Date</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Place</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Status</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Mode / Recd</th>
                        <th className="px-3 py-2 font-extrabold">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="px-3 py-2.5 font-bold border-r border-slate-400/15 whitespace-nowrap">
                          #{targetRow.seqNo} · {isPenalty ? 'Penalty' : 'EMI'}
                        </td>
                        <td className="px-3 py-2.5 font-semibold border-r border-slate-400/15 whitespace-nowrap">
                          {targetRow.dueDate || '—'}
                        </td>
                        <td className="px-3 py-2.5 border-r border-slate-400/15 whitespace-nowrap">
                          {targetRow.place || '—'}
                        </td>
                        <td className="px-3 py-2.5 border-r border-slate-400/15 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-[#701A35]/12 dark:bg-[#EED8A1]/12 font-bold text-[10px] uppercase">
                            {targetRow.status || 'Pending'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 border-r border-slate-400/15 whitespace-nowrap">
                          {[targetRow.paymentThrough, targetRow.recdDate].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="px-3 py-2.5 max-w-[180px] break-words">
                          {targetRow.remarks || '—'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Table 2: Amount & Company Share Breakdown */}
                <div className="rounded-xl border border-[#C5A059]/35 overflow-x-auto bg-slate-500/5">
                  <table className="w-full text-right font-mono text-[11px] border-collapse">
                    <thead className="bg-[#C5A059]/12 dark:bg-[#C5A059]/15 border-b border-[#C5A059]/30">
                      <tr>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Due (₹)</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Paid (₹)</th>
                        <th className="px-3 py-2 font-extrabold border-r border-slate-400/15">Balance (₹)</th>
                        {activeSplitCols.map((col) => (
                          <th key={col.key} className="px-3 py-2 font-extrabold border-r last:border-r-0 border-slate-400/15">
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td
                          title={formatAmountWordsTooltip(Number(targetRow.amountDue) || 0, 'Row Due Amount')}
                          className="px-3 py-2.5 font-extrabold text-[#B45309] dark:text-[#EED8A1] border-r border-slate-400/15 tabular-nums whitespace-nowrap"
                        >
                          ₹{Number(targetRow.amountDue || 0).toLocaleString('en-IN')}
                        </td>
                        <td
                          title={formatAmountWordsTooltip(rowPaid, 'Paid Amount')}
                          className="px-3 py-2.5 font-extrabold text-emerald-600 dark:text-emerald-300 border-r border-slate-400/15 tabular-nums whitespace-nowrap"
                        >
                          ₹{rowPaid.toLocaleString('en-IN')}
                        </td>
                        <td
                          title={rowBal > 0 ? formatAmountWordsTooltip(rowBal, 'Pending Balance') : 'Settled'}
                          className="px-3 py-2.5 font-extrabold text-rose-600 dark:text-rose-300 border-r border-slate-400/15 tabular-nums whitespace-nowrap"
                        >
                          ₹{rowBal.toLocaleString('en-IN')}
                        </td>
                        {activeSplitCols.map((col) => (
                          <td key={col.key} className="px-3 py-2.5 font-bold border-r last:border-r-0 border-slate-400/15 tabular-nums whitespace-nowrap">
                            ₹{Number(targetRow.companyValues[col.key] || 0).toLocaleString('en-IN')}
                          </td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Impact Summary After Deletion */}
                <div className="grid grid-cols-2 gap-2.5 font-mono text-[11px]">
                  <div className="rounded-lg border border-slate-400/25 bg-slate-500/8 px-3 py-2">
                    <span className="block text-[9.5px] uppercase opacity-75">After Deletion Rows</span>
                    <strong>{rows.length - 1} Remaining ({isPenalty ? `${emiRowsCount} EMI` : `${Math.max(0, emiRowsCount - 1)} EMI`}{remainingPenaltyAfter > 0 ? ` + Penalty` : ''})</strong>
                  </div>
                  <div className="rounded-lg border border-slate-400/25 bg-slate-500/8 px-3 py-2 text-right">
                    <span className="block text-[9.5px] uppercase opacity-75">New Total Collectible</span>
                    <strong>₹{(remainingEmiAfter + remainingPenaltyAfter).toLocaleString('en-IN')}</strong>
                  </div>
                </div>

                {rowPaid > 0 && (
                  <p className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                    Warning: Deleting this row removes ₹{rowPaid.toLocaleString('en-IN')} in recorded payments ({targetRow.payments?.length || 1} entry/entries).
                  </p>
                )}

                <p className="text-[11px] opacity-80 leading-relaxed">
                  Click <strong>Confirm Delete</strong> to remove this row from the sheet, then click <strong>Save &amp; Sync</strong> to save to the database.
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPendingDeleteRowIdx(null)}
                    className={`${styles.bulkBtnClear} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmDeleteSingleRow}
                    className={`${styles.confirmDeleteBtn} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer inline-flex items-center gap-1.5`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Confirm Delete</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Payment Deletion Confirmation Dialog (Executive ASR Theme) ─── */}
      {pendingDeletePayments && (() => {
        const removingAmt = pendingDeletePayments.payments.reduce((s, p) => s + (Number(p.amount) || 0), 0);
        const newPaid = Math.max(0, pendingDeletePayments.currentPaid - removingAmt);
        const newBal = Math.max(0, pendingDeletePayments.amountDue - newPaid);
        const count = pendingDeletePayments.payments.length;
        return (
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-payment-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingDeletePayments(null);
            }}
          >
            <div className={styles.confirmDialog}>
              <div className={styles.confirmDialogHeader}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={styles.confirmIconBadge}>
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 id="delete-payment-title" className="text-sm font-extrabold tracking-tight font-serif">
                      Delete {count === 1 ? 'Payment Entry' : `${count} Payment Entries`}?
                    </h3>
                    <p className="text-[11px] opacity-80 font-mono">
                      EMI #{pendingDeletePayments.rowSeqNo} · Scheduled ₹{pendingDeletePayments.amountDue.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingDeletePayments(null)}
                  className={styles.confirmCloseBtn}
                  title="Close popup"
                  aria-label="Close delete confirmation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="rounded-xl border border-[#701A35]/20 dark:border-[#EED8A1]/20 overflow-hidden bg-slate-500/5">
                  <table className="w-full text-left font-mono text-[11px]">
                    <thead className="bg-[#701A35]/10 dark:bg-[#251320]/65 border-b border-[#701A35]/15 dark:border-[#EED8A1]/20">
                      <tr>
                        <th className="px-3 py-2 font-extrabold">Date</th>
                        <th className="px-3 py-2 font-extrabold">Mode</th>
                        <th className="px-3 py-2 text-right font-extrabold">Amount</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendingDeletePayments.payments.map((p, idx) => (
                        <tr key={p.id || idx} className="border-b last:border-b-0 border-slate-400/15">
                          <td className="px-3 py-2 font-semibold">{p.recdDate || '—'}</td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded bg-[#701A35]/15 dark:bg-[#EED8A1]/12 text-[#701A35] dark:text-[#EED8A1] border border-[#701A35]/20 dark:border-[#EED8A1]/25 font-bold text-[10px] uppercase">
                              {p.paymentThrough || '—'}
                            </span>
                          </td>
                          <td
                            title={formatAmountWordsTooltip(Number(p.amount) || 0, 'Deleting Amount')}
                            className="px-3 py-2 text-right font-extrabold text-rose-500 dark:text-rose-400 tabular-nums"
                          >
                            -₹{Number(p.amount || 0).toLocaleString('en-IN')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="grid grid-cols-2 gap-3 font-mono">
                  <div
                    title={formatAmountWordsTooltip(newPaid, 'Updated Total Paid')}
                    className={`${styles.confirmSummaryCard} border border-emerald-500/40 bg-emerald-500/10`}
                  >
                    <span className="block text-[10px] uppercase font-bold opacity-80">Updated Paid</span>
                    <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-300 tabular-nums">
                      ₹{newPaid.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div
                    title={newBal > 0 ? formatAmountWordsTooltip(newBal, 'Updated Balance Due') : 'Settled'}
                    className={`${styles.confirmSummaryCard} border border-[#C5A059]/45 bg-[#C5A059]/10 text-right`}
                  >
                    <span className="block text-[10px] uppercase font-bold opacity-80">Updated Balance</span>
                    <span className="text-sm font-extrabold text-[#B45309] dark:text-[#EED8A1] tabular-nums">
                      ₹{newBal.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] opacity-80 leading-relaxed">
                  Balances and company shares will recalculate immediately and persist to the database right away.
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={isDeletingPayment}
                    onClick={() => setPendingDeletePayments(null)}
                    className={`${styles.bulkBtnClear} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer disabled:opacity-50`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isDeletingPayment}
                    onClick={confirmDeletePaymentEntries}
                    className={`${styles.confirmDeleteBtn} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDeletingPayment ? 'Deleting...' : 'Confirm Delete'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Bulk Payment Dialog (Option 1: Merge Ticked into 1 EMI | Option 2: Apply Across Ticked EMIs) ─── */}
      {bulkPayDraft && (() => {
        const selectedList = rows
          .filter((r) => selectedRowSeqs.has(r.seqNo))
          .sort((a, b) => a.seqNo - b.seqNo);
        const totalDue = selectedList.reduce((s, r) => s + (Number(r.amountDue) || 0), 0);
        const totalPaid = selectedList.reduce((s, r) => s + getRowEffectivePaid(r), 0);
        const remainingDue = Math.max(0, totalDue - totalPaid);
        const hasMixedTypes =
          selectedList.some((r) => r.rowType === 'PENALTY') &&
          selectedList.some((r) => r.rowType !== 'PENALTY');
        const isChequePayment = bulkPayDraft.paymentThrough.trim().toUpperCase() === 'CHEQUE';
        const payAmt = Math.max(0, Math.round(Number(bulkPayDraft.amount) || 0));
        const isOverRemaining = payAmt > remainingDue;
        const hasPartialRemaining = !isOverRemaining && remainingDue > 0 && payAmt < remainingDue;
        const draftFollowUpDate = bulkPayDraft.followUpDate.trim();
        const isFollowUpMissing = hasPartialRemaining && payAmt > 0 && !draftFollowUpDate;
        const canSubmit =
          selectedList.length > 0 &&
          !isOverRemaining &&
          !(bulkPayDraft.mode === 'MERGE' && hasMixedTypes) &&
          (payAmt > 0 || (bulkPayDraft.mode === 'MERGE' && remainingDue === 0)) &&
          (payAmt === 0 ||
            (Boolean(bulkPayDraft.recdDate.trim()) &&
              Boolean(bulkPayDraft.paymentThrough.trim()) &&
              (!isChequePayment || Boolean(bulkPayDraft.chqNo.trim())) &&
              (!hasPartialRemaining || Boolean(draftFollowUpDate))));

        // Live allocation preview for DISTRIBUTE mode
        let previewRem = payAmt;
        const distributePreview = selectedList.map((r) => {
          const rDue = Number(r.amountDue) || 0;
          const rPaid = getRowEffectivePaid(r);
          const rBal = Math.max(0, rDue - rPaid);
          const alloc = Math.min(previewRem, rBal);
          previewRem = Math.max(0, previewRem - alloc);
          const nextBal = Math.max(0, rBal - alloc);
          const nextSt = rDue > 0 && rPaid + alloc >= rDue ? 'Cleared' : rPaid + alloc > 0 ? 'Partial' : 'Pending';
          return {
            seqNo: r.seqNo,
            dueDate: r.dueDate,
            due: rDue,
            prevPaid: rPaid,
            newPay: alloc,
            finalBal: nextBal,
            nextSt,
          };
        });

        const mergedTotalPaid = totalPaid + payAmt;
        const mergedFinalBal = Math.max(0, totalDue - mergedTotalPaid);
        const mergedStatus = totalDue > 0 && mergedTotalPaid >= totalDue ? 'Cleared' : mergedTotalPaid > 0 ? 'Partial' : 'Pending';
        const firstSelected = selectedList[0];
        const lastSelected = selectedList[selectedList.length - 1];
        const updatedRowsCount = distributePreview.filter((p) => p.newPay > 0).length;
        const showFollowUpCol = hasPartialRemaining && Boolean(draftFollowUpDate);

        // Compute which rows receive the bulk follow-up date in DISTRIBUTE preview
        const previewFollowUpSeqs = new Set<number>();
        if (showFollowUpCol && bulkPayDraft.mode === 'DISTRIBUTE') {
          const partialSeqs = distributePreview.filter((p) => p.nextSt === 'Partial').map((p) => p.seqNo);
          if (partialSeqs.length > 0) {
            partialSeqs.forEach((s) => previewFollowUpSeqs.add(s));
          } else {
            const firstUnpaid = distributePreview.find((p) => p.finalBal > 0);
            if (firstUnpaid) previewFollowUpSeqs.add(firstUnpaid.seqNo);
          }
        }

        const effectiveSummaryStatus =
          bulkPayDraft.mode === 'MERGE'
            ? mergedStatus
            : remainingDue - payAmt <= 0 && totalDue > 0
              ? 'Cleared'
              : totalPaid + payAmt > 0
                ? 'Partial'
                : 'Pending';

        return (
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-pay-dialog-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setBulkPayDraft(null);
            }}
          >
            <div className={`${styles.confirmDialog} ${styles.confirmDialogWide} flex flex-col max-h-[90dvh]`}>
              <div className={`${styles.confirmDialogHeader} shrink-0`}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={styles.confirmIconBadge}>
                    {bulkPayDraft.mode === 'MERGE' ? (
                      <Layers className="w-5 h-5" />
                    ) : (
                      <Wallet className="w-5 h-5" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 id="bulk-pay-dialog-title" className="text-sm sm:text-base font-extrabold tracking-tight font-serif">
                      {bulkPayDraft.mode === 'MERGE'
                        ? `Merge ${selectedList.length} Ticked Rows into 1 EMI`
                        : `Pay Across ${selectedList.length} Selected EMIs`}
                    </h3>
                    <p className="text-[11px] opacity-80 font-sans tabular-nums truncate">
                      Selected Balance: <span className="font-bold">₹{remainingDue.toLocaleString('en-IN')}</span> · Scheduled Due: ₹{totalDue.toLocaleString('en-IN')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setBulkPayDraft(null)}
                  className={styles.confirmCloseBtn}
                  title="Close popup"
                  aria-label="Close bulk payment dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-3.5 text-xs font-sans">
                {/* 2-Option Mode Switcher */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setBulkPayDraft((d) => (d ? { ...d, mode: 'MERGE' } : d))}
                    className={`${styles.insertTypeCard} ${bulkPayDraft.mode === 'MERGE' ? styles.insertTypeCardActive : ''} cursor-pointer`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-[#C5A059]" />
                        1. Merge into 1 Single EMI
                      </span>
                    </div>
                    <p className="text-[11px] opacity-75 mt-1 leading-snug">
                      Combines ticked rows into 1 settled EMI row so one-time full/lump-sum settlement stays clearly visible.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setBulkPayDraft((d) => (d ? { ...d, mode: 'DISTRIBUTE' } : d))}
                    className={`${styles.insertTypeCard} ${bulkPayDraft.mode === 'DISTRIBUTE' ? styles.insertTypeCardActive : ''} cursor-pointer`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-xs flex items-center gap-1.5">
                        <Wallet className="w-3.5 h-3.5 text-[#C5A059]" />
                        2. Apply Across Each EMI
                      </span>
                    </div>
                    <p className="text-[11px] opacity-75 mt-1 leading-snug">
                      Keeps all EMI rows separate and fills each ticked row&apos;s due amount in sequence.
                    </p>
                  </button>
                </div>

                {bulkPayDraft.mode === 'MERGE' && hasMixedTypes && (
                  <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-500">
                    Ticked rows include both Regular EMI and Penalty rows. Untick one type to merge, or switch to &ldquo;Apply Across Each EMI&rdquo;.
                  </div>
                )}

                {/* Input Fields Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-[11px] uppercase tracking-wide font-bold opacity-85">
                        Payment Amount Received (₹) *
                      </label>
                      {remainingDue > 0 && (
                        <button
                          type="button"
                          onClick={() => setBulkPayDraft((d) => (d ? { ...d, amount: remainingDue } : d))}
                          className="text-[11px] font-semibold tabular-nums px-2.5 py-0.5 rounded-md bg-[#C5A059]/18 border border-[#C5A059]/40 text-[#C5A059] hover:bg-[#C5A059]/28 cursor-pointer transition-colors"
                        >
                          Full Remaining: ₹{remainingDue.toLocaleString('en-IN')}
                        </button>
                      )}
                    </div>
                    <AmountInput
                      value={bulkPayDraft.amount}
                      onChange={(val) => setBulkPayDraft((d) => (d ? { ...d, amount: val } : d))}
                      theme={theme}
                      size="md"
                      showWords={true}
                      max={remainingDue > 0 ? remainingDue : undefined}
                      placeholder="Enter single lump-sum amount"
                    />
                    {isOverRemaining && (
                      <p className="text-[11px] text-rose-500 font-semibold mt-1">
                        Amount exceeds ticked remaining due (₹{remainingDue.toLocaleString('en-IN')}).
                      </p>
                    )}
                  </div>

                  <div>
                    <label className="text-[11px] uppercase tracking-wide font-bold opacity-85 block mb-1">
                      Received Date *
                    </label>
                    <DatePicker
                      value={bulkPayDraft.recdDate}
                      onChange={(val) => setBulkPayDraft((d) => (d ? { ...d, recdDate: val } : d))}
                      theme={theme}
                      size="md"
                      placeholder="Select received date"
                      className="w-full"
                      buttonClassName="w-full h-10"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] uppercase tracking-wide font-bold opacity-85 block mb-1">
                      Payment Mode *
                    </label>
                    <CustomSelect
                      value={bulkPayDraft.paymentThrough}
                      options={paymentThroughOptions}
                      onChange={(val) =>
                        setBulkPayDraft((d) =>
                          d
                            ? {
                                ...d,
                                paymentThrough: val,
                                chqNo: val.trim().toUpperCase() === 'CHEQUE' ? d.chqNo : '',
                              }
                            : d
                        )
                      }
                      placeholder="Select mode..."
                      size="sm"
                      className="w-full"
                      buttonClassName={`${styles.bulkFieldInput} h-10 w-full rounded-lg px-3 text-xs font-semibold`}
                    />
                  </div>

                  {isChequePayment && (
                    <div>
                      <label className="text-[11px] uppercase tracking-wide font-bold opacity-85 block mb-1">
                        Cheque No. *
                      </label>
                      <input
                        type="text"
                        value={bulkPayDraft.chqNo}
                        onChange={(e) => setBulkPayDraft((d) => (d ? { ...d, chqNo: e.target.value } : d))}
                        placeholder="Enter cheque number"
                        className={`${styles.bulkFieldInput} w-full h-10 rounded-lg px-3 text-xs tabular-nums`}
                      />
                    </div>
                  )}

                  {hasPartialRemaining && (
                    <div className={isChequePayment ? '' : 'sm:col-span-2'}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <label className="text-[11px] uppercase tracking-wide font-bold opacity-85">
                          Follow-Up Date *
                        </label>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-500 border border-amber-500/30 tabular-nums">
                          Balance Remaining: ₹{Math.max(0, remainingDue - payAmt).toLocaleString('en-IN')}
                        </span>
                      </div>
                      <DatePicker
                        value={bulkPayDraft.followUpDate}
                        onChange={(val) => setBulkPayDraft((d) => (d ? { ...d, followUpDate: val } : d))}
                        theme={theme}
                        size="md"
                        placeholder="Select follow-up date (required for partial)"
                        className="w-full"
                        buttonClassName="w-full h-10"
                      />
                      {isFollowUpMissing && (
                        <p className="text-[11px] text-amber-500 font-semibold mt-1">
                          Follow-Up Date is required for partial payments when balance remains.
                        </p>
                      )}
                    </div>
                  )}

                  <div className={isChequePayment && !hasPartialRemaining ? '' : 'sm:col-span-2'}>
                    <label className="text-[11px] uppercase tracking-wide font-bold opacity-85 block mb-1">
                      Remarks <span className="opacity-60 font-normal normal-case">(Optional)</span>
                    </label>
                    <input
                      type="text"
                      value={bulkPayDraft.remarks}
                      onChange={(e) => setBulkPayDraft((d) => (d ? { ...d, remarks: e.target.value } : d))}
                      placeholder={
                        bulkPayDraft.mode === 'MERGE'
                          ? `e.g. Full settlement (EMIs ${firstSelected?.seqNo ?? ''}-${lastSelected?.seqNo ?? ''})`
                          : 'Optional note for payment receipts'
                      }
                      className={`${styles.bulkFieldInput} w-full h-10 rounded-lg px-3 text-xs`}
                    />
                  </div>
                </div>

                {/* Unified Live Result Preview Table (Both Merge & Apply Across Modes) */}
                <div className={`${styles.bulkPreviewCard} rounded-xl p-3 space-y-2.5`}>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold">
                    <div className="flex items-center gap-2">
                      <span className="uppercase tracking-wider opacity-80">Live Result Preview</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#C5A059]/15 text-[#C5A059] border border-[#C5A059]/30">
                        {bulkPayDraft.mode === 'MERGE'
                          ? `1 Combined Row (${selectedList.length} → 1)`
                          : `${updatedRowsCount} of ${selectedList.length} Rows Updated`}
                      </span>
                    </div>
                    <StatusPill status={effectiveSummaryStatus} size="xs" />
                  </div>

                  <div className={`${styles.bulkPreviewTableWrap} overflow-x-auto max-h-48 overflow-y-auto rounded-lg`}>
                    <table className={`${styles.bulkPreviewTable} w-full min-w-[540px] text-xs text-left border-collapse font-sans tabular-nums`}>
                      <thead>
                        <tr>
                          <th className="px-2.5 py-2 font-bold uppercase text-[10px] tracking-wider">#</th>
                          <th className="px-2.5 py-2 font-bold uppercase text-[10px] tracking-wider">Due Date</th>
                          <th className="px-2.5 py-2 text-right font-bold uppercase text-[10px] tracking-wider">Due (₹)</th>
                          <th className="px-2.5 py-2 text-right font-bold uppercase text-[10px] tracking-wider">Prev Paid</th>
                          <th className="px-2.5 py-2 text-right font-bold uppercase text-[10px] tracking-wider">+ Paying</th>
                          <th className="px-2.5 py-2 text-right font-bold uppercase text-[10px] tracking-wider">Bal (₹)</th>
                          <th className="px-2.5 py-2 text-center font-bold uppercase text-[10px] tracking-wider">Status</th>
                          {showFollowUpCol && (
                            <th className="px-2.5 py-2 font-bold uppercase text-[10px] tracking-wider">Follow-Up</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {bulkPayDraft.mode === 'MERGE' ? (
                          <tr className={payAmt > 0 ? styles.bulkPreviewRowActive : ''}>
                            <td className="px-2.5 py-2 font-bold whitespace-nowrap">
                              <span className="inline-flex items-center gap-1.5">
                                <span>{firstSelected?.seqNo ?? 1}</span>
                                {selectedList.length > 1 && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#C5A059]/15 text-[#C5A059]">
                                    EMIs {firstSelected?.seqNo}–{lastSelected?.seqNo}
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="px-2.5 py-2 whitespace-nowrap font-medium">
                              {firstSelected?.dueDate ? formatDisplayDate(firstSelected.dueDate) : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right font-semibold">
                              ₹{totalDue.toLocaleString('en-IN')}
                            </td>
                            <td className="px-2.5 py-2 text-right opacity-80">
                              {totalPaid > 0 ? `₹${totalPaid.toLocaleString('en-IN')}` : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right font-bold text-emerald-500">
                              {payAmt > 0 ? `+₹${payAmt.toLocaleString('en-IN')}` : '—'}
                            </td>
                            <td className="px-2.5 py-2 text-right font-bold">
                              ₹{mergedFinalBal.toLocaleString('en-IN')}
                            </td>
                            <td className="px-2.5 py-2 text-center">
                              <StatusPill status={mergedStatus} size="xs" />
                            </td>
                            {showFollowUpCol && (
                              <td className="px-2.5 py-2 whitespace-nowrap text-amber-500 font-semibold">
                                {mergedStatus === 'Cleared' ? 'SETTLED' : formatDisplayDate(draftFollowUpDate)}
                              </td>
                            )}
                          </tr>
                        ) : (
                          distributePreview.map((p) => (
                            <tr key={p.seqNo} className={p.newPay > 0 ? styles.bulkPreviewRowActive : ''}>
                              <td className="px-2.5 py-1.5 font-bold">{p.seqNo}</td>
                              <td className="px-2.5 py-1.5 whitespace-nowrap">
                                {p.dueDate ? formatDisplayDate(p.dueDate) : '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-medium">
                                ₹{p.due.toLocaleString('en-IN')}
                              </td>
                              <td className="px-2.5 py-1.5 text-right opacity-80">
                                {p.prevPaid > 0 ? `₹${p.prevPaid.toLocaleString('en-IN')}` : '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-bold text-emerald-500">
                                {p.newPay > 0 ? `+₹${p.newPay.toLocaleString('en-IN')}` : '—'}
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-bold">
                                ₹{p.finalBal.toLocaleString('en-IN')}
                              </td>
                              <td className="px-2.5 py-1.5 text-center">
                                <StatusPill status={p.nextSt} size="xs" />
                              </td>
                              {showFollowUpCol && (
                                <td className="px-2.5 py-1.5 whitespace-nowrap font-semibold">
                                  {p.nextSt === 'Cleared' ? (
                                    <span className="text-emerald-500 text-[10px] uppercase">Settled</span>
                                  ) : previewFollowUpSeqs.has(p.seqNo) ? (
                                    <span className="text-amber-500">{formatDisplayDate(draftFollowUpDate)}</span>
                                  ) : (
                                    <span className="opacity-50">—</span>
                                  )}
                                </td>
                              )}
                            </tr>
                          ))
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <td colSpan={2} className="px-2.5 py-2 font-bold text-[11px] uppercase tracking-wider">
                            Total ({bulkPayDraft.mode === 'MERGE' ? `${selectedList.length} → 1 EMI` : `${selectedList.length} EMIs`})
                          </td>
                          <td className="px-2.5 py-2 text-right font-bold">
                            ₹{totalDue.toLocaleString('en-IN')}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold opacity-85">
                            {totalPaid > 0 ? `₹${totalPaid.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="px-2.5 py-2 text-right font-bold text-emerald-500">
                            {payAmt > 0 ? `+₹${payAmt.toLocaleString('en-IN')}` : '—'}
                          </td>
                          <td className="px-2.5 py-2 text-right font-bold">
                            ₹{Math.max(0, remainingDue - payAmt).toLocaleString('en-IN')}
                          </td>
                          <td className="px-2.5 py-2 text-center">
                            <StatusPill status={effectiveSummaryStatus} size="xs" />
                          </td>
                          {showFollowUpCol && (
                            <td className="px-2.5 py-2 whitespace-nowrap text-amber-500 font-semibold">
                              {formatDisplayDate(draftFollowUpDate)}
                            </td>
                          )}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              </div>

              {/* Pinned Bottom Footer Actions (Always Visible Without Scrolling) */}
              <div className={`${styles.bulkDialogFooter} shrink-0 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-2.5 font-sans`}>
                <div className="text-[11px] tabular-nums opacity-80">
                  Paying{' '}
                  <span className="font-bold text-emerald-500">₹{payAmt.toLocaleString('en-IN')}</span>{' '}
                  · Final Balance:{' '}
                  <span className="font-bold">₹{Math.max(0, remainingDue - payAmt).toLocaleString('en-IN')}</span>
                </div>
                <div className="flex items-center gap-2.5 ml-auto">
                  <button
                    type="button"
                    onClick={() => setBulkPayDraft(null)}
                    className={`${styles.bulkBtnClear} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmBulkPayment}
                    disabled={!canSubmit}
                    className={`${
                      bulkPayDraft.mode === 'MERGE' ? styles.bulkBtnMerge : styles.bulkBtnDistribute
                    } px-4 py-2 rounded-xl font-bold text-xs cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-45 disabled:cursor-not-allowed`}
                  >
                    {bulkPayDraft.mode === 'MERGE' ? (
                      <>
                        <Layers className="w-3.5 h-3.5" />
                        <span>Merge &amp; Apply</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Apply Payment</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ─── Bulk EMI Action Confirmation Dialog (Mark Pending / Delete Selected) ─── */}
      {pendingBulkAction && (() => {
        const selectedRowsList = rows.filter((r) => selectedRowSeqs.has(r.seqNo));
        const selectedTotalDue = selectedRowsList.reduce((s, r) => s + (Number(r.amountDue) || 0), 0);
        const selectedTotalPaid = selectedRowsList.reduce((s, r) => s + getInstallmentPaidAmount(r), 0);
        const isDelete = pendingBulkAction === 'Delete';
        const count = selectedRowsList.length;
        const previewSeqs = selectedRowsList.slice(0, 8).map((r) => `#${r.seqNo}`).join(', ');
        const extraSeqCount = Math.max(0, count - 8);

        return (
          <div
            className={styles.confirmBackdrop}
            role="dialog"
            aria-modal="true"
            aria-labelledby="bulk-action-confirm-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setPendingBulkAction(null);
            }}
          >
            <div className={styles.confirmDialog}>
              <div className={styles.confirmDialogHeader}>
                <div className="flex items-center gap-3 min-w-0">
                  <div className={styles.confirmIconBadge}>
                    {isDelete ? (
                      <Trash2 className="w-5 h-5" />
                    ) : (
                      <RotateCcw className="w-5 h-5 text-amber-500 dark:text-amber-300" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h3 id="bulk-action-confirm-title" className="text-sm font-extrabold tracking-tight font-serif">
                      {isDelete
                        ? `Delete ${count} Selected ${count === 1 ? 'EMI Row' : 'EMI Rows'}?`
                        : `Reset ${count} ${count === 1 ? 'EMI Row' : 'EMI Rows'} to Pending?`}
                    </h3>
                    <p className="text-[11px] opacity-80 font-mono truncate">
                      EMIs: {previewSeqs}{extraSeqCount > 0 ? ` +${extraSeqCount} more` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingBulkAction(null)}
                  className={styles.confirmCloseBtn}
                  title="Close popup"
                  aria-label="Close bulk confirmation"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-3 font-mono">
                  <div
                    title={formatAmountWordsTooltip(selectedTotalDue, 'Selected EMIs Scheduled')}
                    className={`${styles.confirmSummaryCard} border border-[#C5A059]/45 bg-[#C5A059]/10`}
                  >
                    <span className="block text-[10px] uppercase font-bold opacity-80">Selected Scheduled</span>
                    <span className="text-sm font-extrabold text-[#B45309] dark:text-[#EED8A1] tabular-nums">
                      ₹{selectedTotalDue.toLocaleString('en-IN')}
                    </span>
                  </div>
                  <div
                    title={formatAmountWordsTooltip(selectedTotalPaid, 'Selected EMIs Currently Paid')}
                    className={`${styles.confirmSummaryCard} border border-emerald-500/40 bg-emerald-500/10 text-right`}
                  >
                    <span className="block text-[10px] uppercase font-bold opacity-80">Currently Paid</span>
                    <span className="text-sm font-extrabold text-emerald-600 dark:text-emerald-300 tabular-nums">
                      ₹{selectedTotalPaid.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <p className="text-[11px] opacity-85 leading-relaxed">
                  {isDelete
                    ? `All ${count} ticked EMI ${count === 1 ? 'row' : 'rows'} and their recorded payments will be removed from this schedule. Click Save & Sync afterwards to apply changes to the database.`
                    : `All ${count} ticked EMI ${count === 1 ? 'row' : 'rows'} will be reset to Pending (Paid = ₹0) and their payment entries cleared. Click Save & Sync afterwards to persist.`}
                </p>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setPendingBulkAction(null)}
                    className={`${styles.bulkBtnClear} px-4 py-2 rounded-xl font-bold text-xs cursor-pointer`}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmBulkAction}
                    className={`${
                      isDelete ? styles.confirmDeleteBtn : styles.bulkBtnPending
                    } px-4 py-2 rounded-xl font-bold text-xs cursor-pointer inline-flex items-center gap-1.5`}
                  >
                    {isDelete ? (
                      <>
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Confirm Delete</span>
                      </>
                    ) : (
                      <>
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Confirm Mark Pending</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </ModalFrame>
  );
};
