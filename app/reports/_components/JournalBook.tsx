'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { formatINR } from '@/lib/utils/formatCurrency';
import {
  scopeJournalVouchers,
  type JournalBookResult,
  type JournalLedgerType,
  type JournalLine,
  type JournalVoucher,
  type JournalVoucherType,
} from '@/lib/journalBook';
import { APP_BRAND } from '@/lib/branding';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DatePicker, getTodayIsoDate } from '@/components/ui/DatePicker';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { ReportPeriodBar, useReportPeriod } from './ReportPeriodBar';
import styles from './ReportsView.module.css';

interface FormLine {
  ledger: string;
  ledgerId: string;
  ledgerType: JournalLedgerType | '';
  debit: string;
  credit: string;
}

interface FormSplit {
  companyId: string;
  amount: string;
}

interface FormState {
  date: string;
  voucherNumber: string;
  voucherType: JournalVoucherType;
  narration: string;
  reference: string;
  lines: FormLine[];
  splits: FormSplit[];
}

interface DisplayRow {
  voucher: JournalVoucher;
  line: JournalLine;
  lineIndex: number;
  isVoucherStart: boolean;
  voucherLineCount: number;
  voucherBalanced: boolean;
  runningBalance: number | null;
}

const JOURNAL_TYPES: JournalVoucherType[] = [
  'Opening Balance',
  'Capital',
  'Loan Disbursement',
  'Receipt',
  'Payment',
  'Journal',
];

const LEDGER_TYPES: { value: JournalLedgerType; label: string }[] = [
  { value: 'ASSET', label: 'Asset' },
  { value: 'LIABILITY', label: 'Liability' },
  { value: 'CAPITAL', label: 'Capital' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expense' },
  { value: 'CUSTOMER', label: 'Customer Receivable' },
  { value: 'CASH', label: 'Cash / Bank' },
];

const round2 = (v: number) => Math.round(v * 100) / 100;
const valueOf = (value: string) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? round2(parsed) : 0;
};
const blankLine = (): FormLine => ({ ledger: '', ledgerId: '', ledgerType: '', debit: '', credit: '' });
const blankForm = (): FormState => ({
  date: getTodayIsoDate(),
  voucherNumber: '',
  voucherType: 'Journal',
  narration: '',
  reference: '',
  lines: [blankLine(), blankLine()],
  splits: [],
});
const emptyResult = (): JournalBookResult => ({
  period: { fromDate: '', toDate: '' },
  vouchers: [],
  totalDebit: 0,
  totalCredit: 0,
});
const dateKey = (value: string) => String(value || '').slice(0, 10);
const safeFileName = (value: string) =>
  value.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'journal_book';
const formatDate = (value: string) => {
  const date = new Date(`${dateKey(value)}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? value || '—'
    : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const pdfMoney = (v: number) =>
  `INR ${v < 0 ? '(-)' : ''}${Math.abs(Number(v || 0)).toLocaleString('en-IN')}`;
const formatSignedRunning = (v: number) => {
  if (Math.abs(v) < 0.01) return '₹0';
  return `${formatINR(Math.abs(v))} ${v < 0 ? 'Cr' : 'Dr'}`;
};

export const JournalBook: React.FC = () => {
  const { authReady, isAuthenticated, currentActor, companies, customers, showToast } = useApp();
  const period = useReportPeriod({ optional: true });
  const [result, setResult] = useState<JournalBookResult>(emptyResult());
  const [query, setQuery] = useState('');
  const [ledger, setLedger] = useState('All ledgers');
  const [voucherType, setVoucherType] = useState('All voucher types');
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<JournalVoucher | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

  const partnerCompanyId = currentActor.partnerCompanyId || '';
  const readOnly = Boolean(partnerCompanyId);
  const effectiveCompanyId = partnerCompanyId || selectedCompanyId;

  const companyNames = useMemo(
    () => new Map(companies.map((c) => [c.id, `${c.shortCode} · ${c.name}`])),
    [companies],
  );
  const companyShortNames = useMemo(
    () => new Map(companies.map((c) => [c.id, c.shortCode || c.name])),
    [companies],
  );

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setIsLoading(true);
      setError('');
      try {
        const params = new URLSearchParams();
        if (period.fromDate) params.set('fromDate', period.fromDate);
        if (period.toDate) params.set('toDate', period.toDate);
        const token = typeof window !== 'undefined' ? sessionStorage.getItem('asr_token') : null;
        const response = await fetch(
          `/api/reports/journal-book${params.toString() ? `?${params}` : ''}`,
          {
            cache: 'no-store',
            signal,
            headers: token ? { 'x-asr-session': token } : undefined,
          },
        );
        const json = await response.json().catch(() => ({}));
        if (!response.ok || !json.success) {
          throw new Error(json.error || 'Unable to load Journal Book.');
        }
        setResult(json.data as JournalBookResult);
      } catch (requestError) {
        const isAbortError = requestError instanceof DOMException && requestError.name === 'AbortError';
        if (!isAbortError) {
          setError(requestError instanceof Error ? requestError.message : 'Unable to load Journal Book.');
        }
        throw requestError;
      } finally {
        if (!signal?.aborted) setIsLoading(false);
      }
    },
    [period.fromDate, period.toDate],
  );

  useEffect(() => {
    if (!authReady || !isAuthenticated) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void load(controller.signal).catch(() => undefined);
    }, 0);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [authReady, isAuthenticated, load]);

  const scopedVouchers = useMemo(() => {
    if (!effectiveCompanyId || partnerCompanyId) return result.vouchers;
    return scopeJournalVouchers(result.vouchers, effectiveCompanyId);
  }, [effectiveCompanyId, partnerCompanyId, result.vouchers]);

  const ledgerOptions = useMemo(
    () =>
      Array.from(
        new Set(scopedVouchers.flatMap((voucher) => voucher.lines.map((line) => line.ledger))),
      ).sort((a, b) => a.localeCompare(b)),
    [scopedVouchers],
  );

  const ledgerSuggestions = useMemo(
    () =>
      Array.from(
        new Set([
          ...customers.map((customer) => customer.name.trim()).filter(Boolean),
          ...companies.map((company) => company.name.trim()).filter(Boolean),
          ...ledgerOptions,
        ]),
      ).sort((a, b) => a.localeCompare(b)),
    [companies, customers, ledgerOptions],
  );

  const voucherTypes = useMemo(
    () => Array.from(new Set(scopedVouchers.map((voucher) => voucher.voucherType))).sort(),
    [scopedVouchers],
  );

  const companySelectOptions = useMemo(
    () => [
      { value: '', label: 'All Companies (Consolidated)' },
      ...companies.map((c) => ({ value: c.id, label: `${c.shortCode} · ${c.name}` })),
    ],
    [companies],
  );

  const ledgerSelectOptions = useMemo(
    () => [
      { value: 'All ledgers', label: 'All Ledgers' },
      ...ledgerOptions.map((val) => ({ value: val, label: val })),
    ],
    [ledgerOptions],
  );

  const voucherTypeSelectOptions = useMemo(
    () => [
      { value: 'All voucher types', label: 'All Voucher Types' },
      ...voucherTypes.map((val) => ({ value: val, label: val })),
    ],
    [voucherTypes],
  );

  const normalizedQuery = query.trim().toLowerCase();

  const filteredVouchers = useMemo(
    () =>
      scopedVouchers.filter((voucher) => {
        if (voucherType !== 'All voucher types' && voucher.voucherType !== voucherType) return false;
        if (ledger !== 'All ledgers' && !voucher.lines.some((l) => l.ledger === ledger)) return false;
        if (!normalizedQuery) return true;
        const splitText = (voucher.splits || [])
          .map((split) => companyNames.get(split.companyId) || split.companyId)
          .join(' ');
        const text = [
          voucher.date,
          voucher.voucherNumber,
          voucher.voucherType,
          voucher.narration,
          voucher.reference,
          splitText,
          ...voucher.lines.map((line) => `${line.ledger} ${line.ledgerType || ''}`),
        ]
          .join(' ')
          .toLowerCase();
        return text.includes(normalizedQuery);
      }),
    [companyNames, ledger, normalizedQuery, scopedVouchers, voucherType],
  );

  const rows = useMemo<DisplayRow[]>(() => {
    let running = 0;
    const output: DisplayRow[] = [];
    for (const voucher of filteredVouchers) {
      const vDr = round2(voucher.lines.reduce((s, l) => s + Number(l.debit || 0), 0));
      const vCr = round2(voucher.lines.reduce((s, l) => s + Number(l.credit || 0), 0));
      const voucherBalanced = vDr > 0 && Math.abs(vDr - vCr) < 0.01;
      const visibleLines = voucher.lines.filter(
        (line) => ledger === 'All ledgers' || line.ledger === ledger,
      );
      visibleLines.forEach((line, visibleIdx) => {
        running = round2(running + Number(line.debit || 0) - Number(line.credit || 0));
        output.push({
          voucher,
          line,
          lineIndex: visibleIdx,
          isVoucherStart: visibleIdx === 0,
          voucherLineCount: visibleLines.length,
          voucherBalanced,
          runningBalance: ledger === 'All ledgers' ? null : running,
        });
      });
    }
    return output;
  }, [filteredVouchers, ledger]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (sum, row) => ({
          debit: round2(sum.debit + Number(row.line.debit || 0)),
          credit: round2(sum.credit + Number(row.line.credit || 0)),
        }),
        { debit: 0, credit: 0 },
      ),
    [rows],
  );

  const difference = round2(totals.debit - totals.credit);
  const balanced = Math.abs(difference) < 0.01;

  // Tick-box selection operates cleanly per voucher so exported Debits & Credits never split mid-voucher
  const allVisibleSelected =
    filteredVouchers.length > 0 && filteredVouchers.every((v) => selectedVoucherIds.has(v.id));
  const selectedVisibleCount = useMemo(
    () => filteredVouchers.filter((v) => selectedVoucherIds.has(v.id)).length,
    [filteredVouchers, selectedVoucherIds],
  );
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleVoucherSelection = (voucherId: string) => {
    setSelectedVoucherIds((prev) => {
      const next = new Set(prev);
      if (next.has(voucherId)) next.delete(voucherId);
      else next.add(voucherId);
      return next;
    });
  };

  const toggleAllVouchers = () => {
    setSelectedVoucherIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredVouchers.forEach((v) => next.delete(v.id));
      } else {
        filteredVouchers.forEach((v) => next.add(v.id));
      }
      return next;
    });
  };

  const exportRows = useMemo(
    () =>
      selectedVisibleCount > 0
        ? rows.filter((r) => selectedVoucherIds.has(r.voucher.id))
        : rows,
    [rows, selectedVisibleCount, selectedVoucherIds],
  );

  const exportVouchers = useMemo(
    () =>
      selectedVisibleCount > 0
        ? filteredVouchers.filter((v) => selectedVoucherIds.has(v.id))
        : filteredVouchers,
    [filteredVouchers, selectedVisibleCount, selectedVoucherIds],
  );

  const reload = async () => {
    try {
      await load();
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Unable to load Journal Book.');
    }
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(blankForm());
  };

  const openEdit = (voucher: JournalVoucher) => {
    // When editing while filtered by a company, always load full un-scoped voucher if present
    const fullVoucher = result.vouchers.find((v) => v.id === voucher.id) || voucher;
    setEditingId(fullVoucher.id);
    setForm({
      date: fullVoucher.date,
      voucherNumber: fullVoucher.voucherNumber,
      voucherType: fullVoucher.voucherType,
      narration: fullVoucher.narration,
      reference: fullVoucher.reference,
      lines: fullVoucher.lines.map((line) => ({
        ledger: line.ledger,
        ledgerId: line.ledgerId || '',
        ledgerType: line.ledgerType || '',
        debit: line.debit ? String(line.debit) : '',
        credit: line.credit ? String(line.credit) : '',
      })),
      splits: (fullVoucher.splits || []).map((split) => ({
        companyId: split.companyId,
        amount: String(split.splitAmount),
      })),
    });
  };

  const closeForm = () => {
    setForm(null);
    setEditingId(null);
  };

  const updateForm = (update: (current: FormState) => FormState) =>
    setForm((current) => (current ? update(current) : current));

  const updateLine = (index: number, key: keyof FormLine, value: string) =>
    updateForm((current) => ({
      ...current,
      lines: current.lines.map((line, lineIndex) => {
        if (lineIndex !== index) return line;
        // Enforce single-sided Dr/Cr per row dynamically
        if (key === 'debit' && value && Number(value) > 0) {
          return { ...line, debit: value, credit: '' };
        }
        if (key === 'credit' && value && Number(value) > 0) {
          return { ...line, credit: value, debit: '' };
        }
        return { ...line, [key]: value };
      }),
    }));

  const selectLedger = (index: number, value: string) =>
    updateForm((current) => {
      const customer = customers.find(
        (item) => item.name.trim().toLowerCase() === value.trim().toLowerCase(),
      );
      return {
        ...current,
        lines: current.lines.map((line, lineIndex) =>
          lineIndex === index
            ? {
                ...line,
                ledger: value,
                ledgerId: customer?.id || '',
                ledgerType: customer ? 'CUSTOMER' : line.ledgerType,
              }
            : line,
        ),
      };
    });

  const addLine = () =>
    updateForm((current) => ({ ...current, lines: [...current.lines, blankLine()] }));

  const removeLine = (index: number) =>
    updateForm((current) =>
      current.lines.length > 2
        ? { ...current, lines: current.lines.filter((_, lineIndex) => lineIndex !== index) }
        : current,
    );

  const addSplit = () =>
    updateForm((current) => ({
      ...current,
      splits: [...current.splits, { companyId: '', amount: '' }],
    }));

  const removeSplit = (index: number) =>
    updateForm((current) => ({
      ...current,
      splits: current.splits.filter((_, splitIndex) => splitIndex !== index),
    }));

  const updateSplit = (index: number, key: keyof FormSplit, value: string) =>
    updateForm((current) => ({
      ...current,
      splits: current.splits.map((split, splitIndex) =>
        splitIndex === index ? { ...split, [key]: value } : split,
      ),
    }));

  const distributeEqualSplits = () =>
    updateForm((current) => {
      if (!current.splits.length) return current;
      const voucherTotal = round2(current.lines.reduce((s, l) => s + valueOf(l.debit), 0));
      if (voucherTotal <= 0) return current;
      const count = current.splits.length;
      const base = round2(voucherTotal / count);
      let runningAssigned = 0;
      return {
        ...current,
        splits: current.splits.map((split, idx) => {
          const share = idx === count - 1 ? round2(voucherTotal - runningAssigned) : base;
          runningAssigned = round2(runningAssigned + share);
          return { ...split, amount: String(share) };
        }),
      };
    });

  const saveForm = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const lines = form.lines
      .map((line, index) => ({
        id: `line-${index + 1}`,
        ledger: line.ledger.trim(),
        ledgerId: line.ledgerId || null,
        ledgerType: line.ledgerType || undefined,
        debit: valueOf(line.debit),
        credit: valueOf(line.credit),
      }))
      .filter((line) => line.ledger || line.debit || line.credit);

    const debit = round2(lines.reduce((sum, line) => sum + line.debit, 0));
    const credit = round2(lines.reduce((sum, line) => sum + line.credit, 0));
    const splits = form.splits
      .filter((split) => split.companyId && valueOf(split.amount) > 0)
      .map((split) => ({ companyId: split.companyId, splitAmount: valueOf(split.amount) }));

    if (!form.date || !form.voucherNumber.trim()) {
      showToast('Entry incomplete', 'Enter the date and voucher number.', 'warning');
      return;
    }
    if (lines.length < 2 || lines.some((line) => !line.ledger || !line.ledgerType)) {
      showToast('Entry incomplete', 'Every line needs a ledger name and ledger type.', 'warning');
      return;
    }
    if (
      lines.some((line) => line.debit > 0 && line.credit > 0) ||
      debit <= 0 ||
      credit <= 0 ||
      Math.abs(debit - credit) > 0.01
    ) {
      showToast(
        'Journal is not balanced',
        'Each line must have either Debit or Credit, and total Debit must equal total Credit.',
        'warning',
      );
      return;
    }
    if (
      splits.length > 0 &&
      Math.abs(round2(splits.reduce((sum, split) => sum + split.splitAmount, 0)) - debit) > 0.01
    ) {
      showToast(
        'Company split mismatch',
        'Company split amounts must equal the voucher Debit total.',
        'warning',
      );
      return;
    }

    const token = sessionStorage.getItem('asr_token');
    const response = await fetch('/api/reports/journal-book', {
      method: editingId ? 'PUT' : 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'x-asr-session': token } : {}),
      },
      body: JSON.stringify({ id: editingId, ...form, companyId: null, lines, splits }),
    });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.success) {
      showToast('Unable to save', json.error || 'The journal voucher was not saved.', 'error');
      return;
    }
    closeForm();
    await reload();
    window.dispatchEvent(new CustomEvent('asr:journal-book-updated'));
    showToast(
      editingId ? 'Journal voucher updated' : 'Journal voucher saved',
      'Saved in database and posted to Balance Sheet.',
      'success',
    );
  };

  const confirmDeleteVoucher = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      const token = sessionStorage.getItem('asr_token');
      const response = await fetch(
        `/api/reports/journal-book?id=${encodeURIComponent(deleteTarget.id)}`,
        {
          method: 'DELETE',
          headers: token ? { 'x-asr-session': token } : undefined,
        },
      );
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.success) {
        showToast('Unable to delete', json.error || 'The journal voucher was not deleted.', 'error');
        return;
      }
      setSelectedVoucherIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      setDeleteTarget(null);
      await reload();
      window.dispatchEvent(new CustomEvent('asr:journal-book-updated'));
      showToast('Journal voucher deleted', `Voucher ${deleteTarget.voucherNumber} removed.`, 'success');
    } finally {
      setIsDeleting(false);
    }
  };

  const clearFilters = () => {
    setQuery('');
    setLedger('All ledgers');
    setVoucherType('All voucher types');
    setSelectedVoucherIds(new Set());
    if (!partnerCompanyId) setSelectedCompanyId('');
  };

  const exportDebitTotal = round2(exportRows.reduce((s, r) => s + Number(r.line.debit || 0), 0));
  const exportCreditTotal = round2(exportRows.reduce((s, r) => s + Number(r.line.credit || 0), 0));
  const exportDiff = round2(exportDebitTotal - exportCreditTotal);
  const exportBalanced = Math.abs(exportDiff) < 0.01;
  const scopeLabel = effectiveCompanyId
    ? companyNames.get(effectiveCompanyId) || 'Scoped Company'
    : 'All Companies';

  const exportPdf = () => {
    if (!exportRows.length) {
      showToast('Nothing to export', 'No journal vouchers match current filters or selection.', 'warning');
      return;
    }
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const marginX = 30;
    const contentWidth = pw - marginX * 2;

    doc.setFillColor(112, 26, 53);
    doc.rect(0, 0, pw, 62, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(0, 60, pw, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(238, 216, 161);
    doc.text(`${APP_BRAND} · TALLY JOURNAL BOOK`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text('JOURNAL VOUCHER REGISTER', marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Scope: ${scopeLabel}  |  Vouchers: ${exportVouchers.length} (${exportRows.length} Lines)`, pw - marginX, 30, { align: 'right' });
    const periodText = period.fromDate || period.toDate
      ? `${period.fromDate ? formatDate(period.fromDate) : 'Start'} to ${period.toDate ? formatDate(period.toDate) : 'Present'}`
      : 'All Dates';
    doc.text(`Period: ${periodText}`, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 10;
    const boxW = (contentWidth - gap * 3) / 4;
    const summaryBoxes = [
      { label: 'VOUCHERS / LINES', value: `${exportVouchers.length} (${exportRows.length} Lines)`, accent: [180, 130, 40] as [number, number, number] },
      { label: 'TOTAL DEBIT (DR)', value: pdfMoney(exportDebitTotal), accent: [2, 132, 199] as [number, number, number] },
      { label: 'TOTAL CREDIT (CR)', value: pdfMoney(exportCreditTotal), accent: [5, 150, 105] as [number, number, number] },
      {
        label: 'DOUBLE-ENTRY CHECK',
        value: exportBalanced ? 'BALANCED (DR = CR)' : `DIFF ${pdfMoney(Math.abs(exportDiff))}`,
        accent: exportBalanced ? [5, 150, 105] as [number, number, number] : [190, 18, 60] as [number, number, number],
      },
    ];
    summaryBoxes.forEach((b, idx) => {
      const bx = marginX + idx * (boxW + gap);
      doc.setFillColor(250, 248, 243);
      doc.setDrawColor(214, 204, 184);
      doc.setLineWidth(0.75);
      doc.roundedRect(bx, boxY, boxW, 38, 4, 4, 'FD');
      doc.setFillColor(b.accent[0], b.accent[1], b.accent[2]);
      doc.rect(bx, boxY, boxW, 3, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(b.label, bx + 8, boxY + 14);
      doc.setFontSize(10);
      doc.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
      doc.text(b.value, bx + 8, boxY + 29);
    });

    autoTable(doc, {
      startY: boxY + 48,
      head: [[
        'Date', 'Voucher', 'Type', 'Particulars & Class', 'Debit (Dr)', 'Credit (Cr)', 'Company Split', 'Ref / Narration',
      ]],
      body: exportRows.map((row) => [
        formatDate(row.voucher.date),
        row.voucher.voucherNumber,
        row.voucher.voucherType,
        `${row.line.ledger}\n${row.line.ledgerType || 'UNCLASSIFIED'}`,
        row.line.debit ? pdfMoney(row.line.debit) : '—',
        row.line.credit ? pdfMoney(row.line.credit) : '—',
        (row.voucher.splits || [])
          .map((s) => `${companyShortNames.get(s.companyId) || s.companyId} ${s.splitPercent.toFixed(1)}%`)
          .join(', ') || 'All Companies',
        [row.voucher.reference, row.voucher.narration].filter(Boolean).join(' · ') || '—',
      ]),
      foot: [[
        '',
        `TOTAL · ${exportVouchers.length} vouchers`,
        `${exportRows.length} lines`,
        '',
        pdfMoney(exportDebitTotal),
        pdfMoney(exportCreditTotal),
        exportBalanced ? 'BALANCED' : `DIFF ${pdfMoney(Math.abs(exportDiff))}`,
        '',
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [220, 211, 194],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: { fillColor: [112, 26, 53], textColor: [238, 216, 161], fontSize: 7.6, fontStyle: 'bold' },
      footStyles: {
        fillColor: [245, 236, 216],
        textColor: [112, 26, 53],
        fontSize: 8,
        fontStyle: 'bold',
        lineColor: [197, 160, 89],
        lineWidth: 0.75,
      },
      alternateRowStyles: { fillColor: [251, 248, 242] },
      columnStyles: {
        0: { cellWidth: 64 },
        1: { cellWidth: 64, fontStyle: 'bold' },
        2: { cellWidth: 66 },
        3: { cellWidth: 150 },
        4: { cellWidth: 88, halign: 'right', textColor: [2, 132, 199], fontStyle: 'bold' },
        5: { cellWidth: 88, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
        6: { cellWidth: 136 },
        7: { cellWidth: 125 },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · Journal Book · ${exportBalanced ? 'Dr = Cr (BALANCED)' : 'Check Totals'} · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    const slug = selectedVisibleCount > 0 ? `selected_${exportVouchers.length}` : safeFileName(scopeLabel);
    doc.save(`ASR_Journal_Book_${slug}.pdf`);
    showToast('Journal Book PDF downloaded', `${exportVouchers.length} vouchers (${exportRows.length} lines) exported.`, 'success');
  };

  const exportExcel = () => {
    if (!exportRows.length) {
      showToast('Nothing to export', 'No journal vouchers match current filters or selection.', 'warning');
      return;
    }
    const inrFmt = '"₹"#,##0.00;(-)"₹"#,##0.00;"0"';
    const lineSheet: Array<Array<string | number>> = [
      [`${APP_BRAND} — JOURNAL BOOK`],
      [`Scope: ${scopeLabel}`, '', `Vouchers: ${exportVouchers.length}`, `Lines: ${exportRows.length}`, `Status: ${exportBalanced ? 'BALANCED' : 'CHECK'}`],
      [],
      ['Date', 'Voucher No', 'Voucher Type', 'Particulars', 'Ledger Type', 'Debit (INR)', 'Credit (INR)', 'Running Balance (INR)', 'Company Split', 'Reference', 'Narration'],
    ];

    exportRows.forEach((row) => {
      const splitStr = (row.voucher.splits || [])
        .map((s) => `${companyShortNames.get(s.companyId) || s.companyId} (${s.splitPercent.toFixed(1)}%)`)
        .join(', ') || 'All Companies';
      lineSheet.push([
        formatDate(row.voucher.date),
        row.voucher.voucherNumber,
        row.voucher.voucherType,
        row.line.ledger,
        row.line.ledgerType || 'UNCLASSIFIED',
        row.line.debit || 0,
        row.line.credit || 0,
        row.runningBalance == null ? '' : row.runningBalance,
        splitStr,
        row.voucher.reference || '—',
        row.voucher.narration || '—',
      ]);
    });

    lineSheet.push([
      '',
      `TOTAL · ${exportVouchers.length} vouchers`,
      `${exportRows.length} lines`,
      '',
      '',
      exportDebitTotal,
      exportCreditTotal,
      '',
      exportBalanced ? 'BALANCED (DR = CR)' : `DIFF ${exportDiff}`,
      '',
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(lineSheet);
    ws['!cols'] = [
      { wch: 13 }, { wch: 14 }, { wch: 16 }, { wch: 24 }, { wch: 15 },
      { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 28 }, { wch: 16 }, { wch: 26 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 10 } }];
    for (let r = 4; r < lineSheet.length; r++) {
      for (const c of [5, 6, 7]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const voucherSheet: Array<Array<string | number>> = [
      [`${APP_BRAND} — JOURNAL VOUCHER SUMMARY`],
      [`Scope: ${scopeLabel}`, '', `Vouchers: ${exportVouchers.length}`],
      [],
      ['Date', 'Voucher No', 'Type', 'Lines', 'Debit (INR)', 'Credit (INR)', 'Company Split', 'Reference', 'Narration'],
    ];
    exportVouchers.forEach((v) => {
      const dr = round2(v.lines.reduce((s, l) => s + Number(l.debit || 0), 0));
      const cr = round2(v.lines.reduce((s, l) => s + Number(l.credit || 0), 0));
      voucherSheet.push([
        formatDate(v.date),
        v.voucherNumber,
        v.voucherType,
        v.lines.length,
        dr,
        cr,
        (v.splits || [])
          .map((s) => `${companyShortNames.get(s.companyId) || s.companyId}: INR ${s.splitAmount}`)
          .join(', ') || 'All Companies',
        v.reference || '—',
        v.narration || '—',
      ]);
    });
    const wsSummary = XLSX.utils.aoa_to_sheet(voucherSheet);
    wsSummary['!cols'] = [
      { wch: 13 }, { wch: 14 }, { wch: 16 }, { wch: 8 },
      { wch: 16 }, { wch: 16 }, { wch: 28 }, { wch: 16 }, { wch: 26 },
    ];
    wsSummary['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 8 } }];
    for (let r = 4; r < voucherSheet.length; r++) {
      for (const c of [4, 5]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (wsSummary[ref] && typeof wsSummary[ref].v === 'number') {
          wsSummary[ref].z = inrFmt;
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Journal Entries');
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Vouchers Summary');
    const slug = selectedVisibleCount > 0 ? `selected_${exportVouchers.length}` : safeFileName(scopeLabel);
    XLSX.writeFile(wb, `ASR_Journal_Book_${slug}.xlsx`);
    showToast('Journal Book Excel downloaded', `${exportVouchers.length} vouchers exported.`, 'success');
  };

  return (
    <div className="space-y-4 pb-8">
      <ReportPeriodBar optional />

      {/* Executive Hero Card */}
      <section className={`${styles.reportsHeroCard} rounded-2xl p-4 sm:p-6`}>
        <div className={styles.headerAccentBar} />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`${styles.reportsHeroIcon} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059] font-mono">
                Tally — Journal Book
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-serif">
                  Journal Book
                </h1>
                <span className="rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 px-2 py-0.5 text-[10.5px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                  {filteredVouchers.length} {filteredVouchers.length === 1 ? 'Voucher' : 'Vouchers'} · {rows.length} Lines
                </span>
                {balanced ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-emerald-500 whitespace-nowrap">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Balanced
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-rose-400 whitespace-nowrap">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" /> Check Diff
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Action Buttons: Clean Single Row on Desktop, Full Grid on Mobile */}
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 shrink-0">
            {!readOnly && (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2 sm:py-2.5 text-xs font-extrabold text-white cursor-pointer shadow-sm transition-all bg-gradient-to-r from-[#701A35] to-[#8C2446] border border-[#C5A059]/45 hover:border-[#C5A059] hover:shadow-[0_0_16px_rgba(197,160,89,0.28)]"
              >
                <Plus className="h-4 w-4 text-[#EED8A1] shrink-0" />
                <span>New Journal</span>
              </button>
            )}
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <button
                type="button"
                onClick={exportPdf}
                disabled={!rows.length}
                className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
              >
                <FileText className="h-4 w-4 text-rose-500 shrink-0" />
                <span>{selectedVisibleCount > 0 ? `Export PDF (${selectedVisibleCount})` : 'Export PDF'}</span>
              </button>
              <button
                type="button"
                onClick={exportExcel}
                disabled={!rows.length}
                className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
                <span>{selectedVisibleCount > 0 ? `Export Excel (${selectedVisibleCount})` : 'Export Excel'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 lg:grid-cols-4">
          <SumCard
            label="Saved Vouchers"
            value={String(filteredVouchers.length)}
            subtitle={`${rows.length} Journal Lines`}
            tone="amber"
          />
          <SumCard label="Total Debit (Dr)" value={formatINR(totals.debit)} tone="blue" />
          <SumCard label="Total Credit (Cr)" value={formatINR(totals.credit)} tone="emerald" />
          <SumCard
            label="Double-Entry Check"
            value={balanced ? 'Balanced' : formatINR(Math.abs(difference))}
            subtitle={balanced ? 'Dr = Cr Verified' : 'Debit ≠ Credit'}
            tone={balanced ? 'emerald' : 'rose'}
          />
        </div>
      </section>

      {/* Filters Toolbar */}
      <section className={`${styles.reportsSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end">
          <div className="sm:col-span-2 lg:col-span-1">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Search
            </span>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Voucher, customer, ledger…"
                className={`${styles.searchInput} w-full h-10 rounded-xl pl-10 pr-3 text-xs outline-none`}
              />
            </div>
          </div>

          {!partnerCompanyId && (
            <div className="min-w-0">
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Company View
              </span>
              <CustomSelect
                value={selectedCompanyId}
                options={companySelectOptions}
                onChange={setSelectedCompanyId}
                size="sm"
                buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
                menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                aria-label="Filter Journal Book by company"
              />
            </div>
          )}

          <div className="min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Ledger Account
            </span>
            <CustomSelect
              value={ledger}
              options={ledgerSelectOptions}
              onChange={setLedger}
              size="sm"
              buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
              menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
              aria-label="Filter Journal Book by ledger account"
            />
          </div>

          <div className="min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Voucher Type
            </span>
            <CustomSelect
              value={voucherType}
              options={voucherTypeSelectOptions}
              onChange={setVoucherType}
              size="sm"
              buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
              menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
              aria-label="Filter Journal Book by voucher type"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 border-t border-[var(--border)] pt-2.5">
          <span>
            {isLoading
              ? 'Loading saved journal vouchers…'
              : ledger === 'All ledgers'
                ? `Showing ${filteredVouchers.length} voucher${filteredVouchers.length === 1 ? '' : 's'} · ${rows.length} lines · ${scopeLabel}`
                : `Ledger statement for ${ledger} · Running balance shown (${scopeLabel})`}
          </span>
          <div className="flex items-center gap-2">
            {selectedVisibleCount > 0 && (
              <span className="font-bold text-[#C5A059] px-2 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/30">
                {selectedVisibleCount} voucher{selectedVisibleCount === 1 ? '' : 's'} selected
              </span>
            )}
            {(query || ledger !== 'All ledgers' || voucherType !== 'All voucher types' || selectedCompanyId || selectedVisibleCount > 0) && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-[11px] font-bold text-[#C5A059] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Date-wise Journal Entries Box-Grid Table */}
      <section className={`${styles.reportsSurface} overflow-hidden rounded-2xl`}>
        <div className={`${styles.reportNavHeader} px-4 py-3 sm:px-5 space-y-1`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 font-serif min-w-0">
              <BookOpen className="h-4 w-4 text-[#C5A059] shrink-0" />
              <span className="truncate sm:whitespace-normal">Date-wise Journal Entries</span>
            </h2>
            <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#C5A059] whitespace-nowrap shrink-0">
              {filteredVouchers.length} vouchers
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Database-saved manual vouchers posted directly to the Balance Sheet. Tick vouchers to export selected entries.
          </p>
        </div>

        {isLoading ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">Loading saved journal entries…</div>
        ) : error ? (
          <div className="px-6 py-16 text-center text-sm text-rose-500">{error}</div>
        ) : rows.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">
            No journal entries match current filters. {!readOnly ? 'Click “New Journal” to add one.' : ''}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className={`${styles.excelTable} min-w-[980px] xl:min-w-full xl:table-fixed text-xs`}>
              <thead>
                <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                  <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>
                    <input
                      ref={selectAllRef}
                      type="checkbox"
                      aria-label="Select all visible journal vouchers"
                      checked={allVisibleSelected}
                      onChange={toggleAllVouchers}
                      className={styles.excelCheckbox}
                    />
                  </th>
                  <th className={`${styles.excelTh} w-[96px] xl:w-[9.5%] text-left`}>Date</th>
                  <th className={`${styles.excelTh} w-[108px] xl:w-[10.5%] text-left`}>Voucher &amp; Type</th>
                  <th className={`${styles.excelTh} min-w-[170px] xl:w-[20%] text-left`}>Particulars</th>
                  <th className={`${styles.excelTh} w-[104px] xl:w-[10.5%] text-right`}>Debit (Dr)</th>
                  <th className={`${styles.excelTh} w-[104px] xl:w-[10.5%] text-right`}>Credit (Cr)</th>
                  <th className={`${styles.excelTh} min-w-[155px] xl:w-[17%] text-left`}>Company Split</th>
                  <th className={`${styles.excelTh} w-[112px] xl:w-[10%] text-right`}>
                    {ledger === 'All ledgers' ? 'Voucher Check' : 'Running Bal.'}
                  </th>
                  <th className={`${styles.excelTh} w-[88px] xl:w-[8%] text-center`}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const isChecked = selectedVoucherIds.has(row.voucher.id);
                  const splitsLabel =
                    (row.voucher.splits || [])
                      .map((split) => `${companyShortNames.get(split.companyId) || split.companyId} ${round2(split.splitPercent)}%`)
                      .join(', ') || 'All Companies';

                  return (
                    <tr
                      key={`${row.voucher.id}-${row.line.id}-${idx}`}
                      className={`${styles.excelRow} ${
                        row.isVoucherStart && idx > 0 ? 'border-t-2 border-[#C5A059]/25' : ''
                      } ${isChecked ? 'bg-[#C5A059]/8' : ''}`}
                    >
                      <td className={`${styles.excelTd} text-center`}>
                        {row.isVoucherStart && (
                          <input
                            type="checkbox"
                            aria-label={`Select voucher ${row.voucher.voucherNumber}`}
                            checked={isChecked}
                            onChange={() => toggleVoucherSelection(row.voucher.id)}
                            className={styles.excelCheckbox}
                          />
                        )}
                      </td>
                      <td className={`${styles.excelTd} whitespace-nowrap font-mono text-[11px] font-semibold text-slate-700`}>
                        {row.isVoucherStart ? formatDate(row.voucher.date) : ''}
                      </td>
                      <td className={styles.excelTd}>
                        {row.isVoucherStart ? (
                          <div className="space-y-1">
                            <span className="block font-mono text-[11px] font-extrabold text-[#701A35]">
                              {row.voucher.voucherNumber}
                            </span>
                            <span className="inline-block rounded-full bg-amber-500/12 border border-amber-500/25 px-2 py-0.5 text-[9.5px] font-mono font-bold text-amber-700 dark:text-amber-300 leading-none">
                              {row.voucher.voucherType}
                            </span>
                          </div>
                        ) : (
                          <span className="font-mono text-[10px] text-slate-400">↳ {row.voucher.voucherNumber}</span>
                        )}
                      </td>
                      <td className={styles.excelTd}>
                        <span className="block whitespace-normal break-words font-bold text-slate-900 leading-snug">
                          {row.line.ledger}
                        </span>
                        <span className="mt-0.5 inline-block rounded bg-slate-500/12 px-1.5 py-0.5 text-[9.5px] font-mono font-semibold text-slate-500 leading-none">
                          {row.line.ledgerType || 'UNCLASSIFIED'}
                        </span>
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap tabular-nums text-sky-600`}>
                        {row.line.debit ? formatINR(row.line.debit) : '—'}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap tabular-nums text-emerald-600`}>
                        {row.line.credit ? formatINR(row.line.credit) : '—'}
                      </td>
                      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[10.5px] text-slate-600 leading-relaxed`}>
                        {splitsLabel}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] font-bold whitespace-nowrap tabular-nums`}>
                        {row.runningBalance == null ? (
                          row.isVoucherStart ? (
                            row.voucherBalanced ? (
                              <span className="inline-flex items-center gap-1 text-emerald-500">
                                <CheckCircle2 className="h-3.5 w-3.5" /> Dr = Cr
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-rose-500">
                                <AlertCircle className="h-3.5 w-3.5" /> Diff
                              </span>
                            )
                          ) : (
                            ''
                          )
                        ) : (
                          <span className={row.runningBalance < 0 ? 'text-emerald-600' : 'text-sky-600'}>
                            {formatSignedRunning(row.runningBalance)}
                          </span>
                        )}
                      </td>
                      <td className={`${styles.excelTd} text-center whitespace-nowrap`}>
                        {row.isVoucherStart && !readOnly && (
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(row.voucher)}
                              aria-label={`Edit voucher ${row.voucher.voucherNumber}`}
                              className="rounded-lg border border-[#C5A059]/40 bg-[#C5A059]/10 p-1.5 text-[#C5A059] hover:bg-[#C5A059]/20 transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(row.voucher)}
                              aria-label={`Delete voucher ${row.voucher.voucherNumber}`}
                              className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-1.5 text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={`${styles.excelFooterRow} text-xs`}>
                  <td className={styles.excelTd} />
                  <td className={styles.excelTd} colSpan={3}>
                    TOTAL · {filteredVouchers.length} vouchers ({rows.length} lines)
                  </td>
                  <td className={`${styles.excelTd} text-right font-mono text-sky-600 whitespace-nowrap`}>
                    {formatINR(totals.debit)}
                  </td>
                  <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>
                    {formatINR(totals.credit)}
                  </td>
                  <td className={styles.excelTd} colSpan={3}>
                    <span className={`font-mono font-bold ${balanced ? 'text-emerald-600' : 'text-rose-500'}`}>
                      {balanced
                        ? `✓ Balanced — Dr (${formatINR(totals.debit)}) = Cr (${formatINR(totals.credit)})`
                        : `✗ Difference ${formatINR(Math.abs(difference))}`}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {form && (
        <JournalFormModal
          form={form}
          editingId={editingId}
          companies={companies}
          customers={customers}
          ledgerOptions={ledgerSuggestions}
          onChange={setForm}
          onLineChange={updateLine}
          onLedgerSelect={selectLedger}
          onAddLine={addLine}
          onRemoveLine={removeLine}
          onSplitChange={updateSplit}
          onAddSplit={addSplit}
          onRemoveSplit={removeSplit}
          onEqualSplit={distributeEqualSplits}
          onSubmit={saveForm}
          onClose={closeForm}
        />
      )}

      {/* Delete Voucher Confirmation Modal */}
      {deleteTarget && (
        <ModalFrame
          onClose={() => !isDeleting && setDeleteTarget(null)}
          aria-label="Confirm delete journal voucher"
          className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/75 backdrop-blur-xs"
        >
          <div className={`${styles.reportsSurface} relative w-full max-w-md overflow-hidden rounded-2xl border border-rose-500/40 shadow-2xl`}>
            <div className={styles.headerAccentBar} />
            <div className="p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400 shrink-0">
                    <Trash2 className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-rose-400">
                      Confirm Deletion
                    </p>
                    <h3 className="text-base font-bold text-slate-950 font-serif">
                      Delete Voucher {deleteTarget.voucherNumber}?
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => !isDeleting && setDeleteTarget(null)}
                  aria-label="Cancel deletion"
                  className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:text-[#C5A059] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className={`${styles.boxGridContainer} rounded-xl p-3 text-xs font-mono space-y-1.5`}>
                <div className="flex justify-between">
                  <span className="text-slate-400">Date &amp; Type:</span>
                  <strong className="text-slate-800">{formatDate(deleteTarget.date)} · {deleteTarget.voucherType}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Voucher Amount:</span>
                  <strong className="text-rose-400">
                    {formatINR(deleteTarget.lines.reduce((s, l) => s + Number(l.debit || 0), 0))}
                  </strong>
                </div>
              </div>

              <p className="text-xs text-slate-500">
                Deleting this voucher will also remove its adjustment from the Balance Sheet.
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteTarget(null)}
                  className={`${styles.statusChip} rounded-xl py-2.5 text-xs font-bold cursor-pointer`}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void confirmDeleteVoucher()}
                  className="rounded-xl bg-rose-600 hover:bg-rose-500 py-2.5 text-xs font-extrabold text-white cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {isDeleting ? 'Deleting…' : 'Delete Voucher'}
                </button>
              </div>
            </div>
          </div>
        </ModalFrame>
      )}
    </div>
  );
};

function JournalFormModal({
  form,
  editingId,
  companies,
  customers,
  ledgerOptions,
  onChange,
  onLineChange,
  onLedgerSelect,
  onAddLine,
  onRemoveLine,
  onSplitChange,
  onAddSplit,
  onRemoveSplit,
  onEqualSplit,
  onSubmit,
  onClose,
}: {
  form: FormState;
  editingId: string | null;
  companies: ReturnType<typeof useApp>['companies'];
  customers: ReturnType<typeof useApp>['customers'];
  ledgerOptions: string[];
  onChange: React.Dispatch<React.SetStateAction<FormState | null>>;
  onLineChange: (index: number, key: keyof FormLine, value: string) => void;
  onLedgerSelect: (index: number, value: string) => void;
  onAddLine: () => void;
  onRemoveLine: (index: number) => void;
  onSplitChange: (index: number, key: keyof FormSplit, value: string) => void;
  onAddSplit: () => void;
  onRemoveSplit: (index: number) => void;
  onEqualSplit: () => void;
  onSubmit: (event: React.FormEvent) => void;
  onClose: () => void;
}) {
  const debit = round2(form.lines.reduce((sum, line) => sum + valueOf(line.debit), 0));
  const credit = round2(form.lines.reduce((sum, line) => sum + valueOf(line.credit), 0));
  const diff = round2(debit - credit);
  const balanced = debit > 0 && Math.abs(diff) < 0.01;
  const splitTotal = round2(form.splits.reduce((sum, split) => sum + valueOf(split.amount), 0));
  const splitBalanced = !form.splits.length || Math.abs(splitTotal - debit) < 0.01;

  const voucherTypeOpts = useMemo(
    () => JOURNAL_TYPES.map((t) => ({ value: t, label: t })),
    [],
  );
  const ledgerTypeOpts = useMemo(
    () => [
      { value: '', label: 'Select Ledger Type' },
      ...LEDGER_TYPES.map((t) => ({ value: t.value, label: t.label })),
    ],
    [],
  );
  const companyOpts = useMemo(
    () => [
      { value: '', label: 'Select Company' },
      ...companies.map((c) => ({ value: c.id, label: `${c.shortCode} · ${c.name}` })),
    ],
    [companies],
  );

  return (
    <ModalFrame
      onClose={onClose}
      aria-label={editingId ? 'Edit journal voucher' : 'New journal voucher'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs"
    >
      <form
        onSubmit={onSubmit}
        className={`${styles.reportsSurface} relative w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-2xl border border-[#C5A059]/35 shadow-2xl flex flex-col`}
      >
        <div className={styles.headerAccentBar} />

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`${styles.reportsHeroIcon} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
              <BookOpen className="h-4 w-4" />
            </div>
            <div>
              <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
                Double-Entry Voucher
              </p>
              <h2 className="text-base sm:text-lg font-bold text-slate-950 font-serif">
                {editingId ? 'Edit Journal Voucher' : 'New Journal Voucher'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close journal voucher form"
            className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Form Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
            <div>
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Voucher Date
              </span>
              <div className="mt-1">
                <DatePicker
                  value={form.date}
                  onChange={(d) => onChange((cur) => (cur ? { ...cur, date: d } : cur))}
                  size="sm"
                  buttonClassName="w-full h-10 rounded-xl"
                />
              </div>
            </div>

            <div>
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Voucher Number *
              </span>
              <input
                value={form.voucherNumber}
                onChange={(e) =>
                  onChange((cur) => (cur ? { ...cur, voucherNumber: e.target.value } : cur))
                }
                placeholder="e.g. JV-001"
                required
                className={`${styles.searchInput} mt-1 w-full h-10 rounded-xl px-3 text-xs font-mono font-bold outline-none`}
              />
            </div>

            <div>
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Voucher Type
              </span>
              <CustomSelect
                value={form.voucherType}
                options={voucherTypeOpts}
                onChange={(v) =>
                  onChange((cur) => (cur ? { ...cur, voucherType: v as JournalVoucherType } : cur))
                }
                size="sm"
                buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
                aria-label="Voucher Type"
              />
            </div>

            <div>
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Reference (Optional)
              </span>
              <input
                value={form.reference}
                onChange={(e) =>
                  onChange((cur) => (cur ? { ...cur, reference: e.target.value } : cur))
                }
                placeholder="Chq / Bill / Ref No."
                className={`${styles.searchInput} mt-1 w-full h-10 rounded-xl px-3 text-xs outline-none`}
              />
            </div>
          </div>

          <div>
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Narration (Optional)
            </span>
            <input
              value={form.narration}
              onChange={(e) =>
                onChange((cur) => (cur ? { ...cur, narration: e.target.value } : cur))
              }
              placeholder="Short note explaining this voucher"
              className={`${styles.searchInput} mt-1 w-full h-10 rounded-xl px-3 text-xs outline-none`}
            />
          </div>

          {/* Debit / Credit Lines Box-Grid */}
          <div className={`${styles.boxGridContainer} rounded-xl overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className={`${styles.excelTable} min-w-[700px] w-full text-xs`}>
                <thead>
                  <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                    <th className={`${styles.excelTh} min-w-[190px] text-left`}>Ledger / Particulars</th>
                    <th className={`${styles.excelTh} min-w-[165px] text-left`}>Ledger Type</th>
                    <th className={`${styles.excelTh} w-[125px] text-right`}>Debit (Dr)</th>
                    <th className={`${styles.excelTh} w-[125px] text-right`}>Credit (Cr)</th>
                    <th className={`${styles.excelTh} w-[46px] text-center`}>Del</th>
                  </tr>
                </thead>
                <tbody>
                  {form.lines.map((line, index) => (
                    <tr key={index} className={styles.excelRow}>
                      <td className={styles.excelTd}>
                        <input
                          list="journal-ledgers"
                          value={line.ledger}
                          onChange={(e) => onLedgerSelect(index, e.target.value)}
                          placeholder="Customer, Cash, Expense…"
                          className={`${styles.searchInput} w-full h-9 rounded-lg px-2.5 text-xs outline-none`}
                        />
                      </td>
                      <td className={styles.excelTd}>
                        <CustomSelect
                          value={line.ledgerType}
                          options={ledgerTypeOpts}
                          onChange={(v) => onLineChange(index, 'ledgerType', v)}
                          size="sm"
                          buttonClassName="w-full h-9 rounded-lg px-2.5 text-[11px] font-bold"
                          menuClassName="min-w-full max-h-48 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                          aria-label={`Ledger type for line ${index + 1}`}
                        />
                      </td>
                      <td className={styles.excelTd}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.debit}
                          onChange={(e) => onLineChange(index, 'debit', e.target.value)}
                          placeholder="0"
                          className={`${styles.searchInput} w-full h-9 rounded-lg px-2.5 text-right font-mono text-xs outline-none`}
                        />
                      </td>
                      <td className={styles.excelTd}>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={line.credit}
                          onChange={(e) => onLineChange(index, 'credit', e.target.value)}
                          placeholder="0"
                          className={`${styles.searchInput} w-full h-9 rounded-lg px-2.5 text-right font-mono text-xs outline-none`}
                        />
                      </td>
                      <td className={`${styles.excelTd} text-center`}>
                        <button
                          type="button"
                          onClick={() => onRemoveLine(index)}
                          disabled={form.lines.length <= 2}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                          aria-label="Remove journal line"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <datalist id="journal-ledgers">
              {customers.map((customer) => (
                <option key={customer.id} value={customer.name} />
              ))}
              {ledgerOptions.map((value) => (
                <option key={`ledger-${value}`} value={value} />
              ))}
            </datalist>

            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[var(--border)] px-3.5 py-2.5 bg-[var(--surface-muted)]/40">
              <button
                type="button"
                onClick={onAddLine}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C5A059] hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Add Line
              </button>
              <div className="flex flex-wrap items-center gap-3 text-xs font-mono font-bold">
                <span className="text-sky-500">Dr {formatINR(debit)}</span>
                <span className="text-emerald-500">Cr {formatINR(credit)}</span>
                <span className={balanced ? 'text-emerald-500' : 'text-rose-400'}>
                  {balanced ? '✓ Balanced' : `Diff ${formatINR(Math.abs(diff))}`}
                </span>
              </div>
            </div>
          </div>

          {/* Optional Company Split Section */}
          <div className={`${styles.boxGridContainer} rounded-xl p-3.5 space-y-3`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900 font-serif">
                  Company Split (Optional)
                </h3>
                <p className="mt-0.5 text-[11px] text-slate-500">
                  Leave empty for Consolidated, or split exact amounts summing to {formatINR(debit)}.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {form.splits.length > 0 && debit > 0 && (
                  <button
                    type="button"
                    onClick={onEqualSplit}
                    className={`${styles.statusChip} rounded-lg px-2.5 py-1 text-[11px] font-bold cursor-pointer`}
                  >
                    Equal Split
                  </button>
                )}
                <button
                  type="button"
                  onClick={onAddSplit}
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#C5A059] hover:underline cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Company
                </button>
              </div>
            </div>

            {form.splits.length > 0 && (
              <div className="space-y-2">
                {form.splits.map((split, index) => {
                  const pct = debit > 0 ? round2((valueOf(split.amount) / debit) * 100) : 0;
                  return (
                    <div key={index} className="grid grid-cols-[1fr_115px_56px_38px] sm:grid-cols-[1fr_150px_68px_40px] items-center gap-2">
                      <CustomSelect
                        value={split.companyId}
                        options={companyOpts}
                        onChange={(v) => onSplitChange(index, 'companyId', v)}
                        size="sm"
                        buttonClassName="w-full h-9 rounded-lg px-2.5 text-xs font-bold"
                        menuClassName="min-w-full max-h-48 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                        aria-label={`Split company ${index + 1}`}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={split.amount}
                        onChange={(e) => onSplitChange(index, 'amount', e.target.value)}
                        placeholder="Amount"
                        className={`${styles.searchInput} w-full h-9 rounded-lg px-2.5 text-right font-mono text-xs outline-none`}
                      />
                      <span className="text-right font-mono text-[11px] font-bold text-[#C5A059]">
                        {pct}%
                      </span>
                      <button
                        type="button"
                        onClick={() => onRemoveSplit(index)}
                        aria-label="Remove company split"
                        className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15 cursor-pointer flex justify-center"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
                <p className={`text-right text-[11px] font-mono font-bold ${splitBalanced ? 'text-emerald-500' : 'text-rose-400'}`}>
                  Split Total: {formatINR(splitTotal)}{' '}
                  {splitBalanced ? '· Matched' : `· Difference ${formatINR(Math.abs(round2(debit - splitTotal)))}`}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[var(--border)] px-4 py-3.5 sm:px-6 bg-[var(--surface-muted)]/35">
          <button
            type="button"
            onClick={onClose}
            className={`${styles.statusChip} rounded-xl px-4 py-2 text-xs font-bold cursor-pointer`}
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-gradient-to-r from-[#701A35] to-[#8C2446] border border-[#C5A059]/45 hover:border-[#C5A059] px-5 py-2 text-xs font-extrabold text-white cursor-pointer transition-all"
          >
            {editingId ? 'Update Voucher' : 'Save Voucher'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

function SumCard({
  label,
  value,
  subtitle,
  tone,
}: {
  label: string;
  value: string;
  subtitle?: string;
  tone: 'maroon' | 'emerald' | 'blue' | 'amber' | 'rose';
}) {
  const toneStyles = {
    maroon: { card: styles.kpiMaroon, label: 'text-[#701A35]', val: 'text-[#701A35]' },
    emerald: { card: styles.kpiEmerald, label: 'text-emerald-800', val: 'text-emerald-600' },
    blue: { card: styles.kpiBlue, label: 'text-sky-700', val: 'text-sky-600' },
    amber: { card: styles.kpiAmber, label: 'text-amber-800', val: 'text-amber-600' },
    rose: { card: styles.kpiRose, label: 'text-rose-800', val: 'text-rose-500' },
  }[tone];

  return (
    <div className={`${styles.kpiCard} ${toneStyles.card} min-w-0 flex flex-col justify-between h-full`}>
      <span className={`block text-[9.5px] sm:text-[10px] font-mono font-bold uppercase tracking-[0.06em] sm:tracking-[0.09em] break-normal leading-snug ${toneStyles.label}`}>
        {label}
      </span>
      <div className="mt-1.5">
        <strong className={`block whitespace-normal break-words text-[15px] sm:text-xl font-black font-mono tabular-nums leading-tight ${toneStyles.val}`}>
          {value}
        </strong>
        {subtitle && (
          <span className="mt-0.5 block whitespace-normal break-words text-[9.5px] sm:text-[10px] font-mono text-slate-500 leading-tight">
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
}
