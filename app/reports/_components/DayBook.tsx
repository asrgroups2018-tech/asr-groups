'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Search,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { formatINR } from '@/lib/utils/formatCurrency';
import { Company, Customer, Loan, ManualReceipt } from '@/lib/types';
import { DatePicker, getTodayIsoDate } from '@/components/ui/DatePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ModalFrame } from '@/components/ui/ModalFrame';
import {
  getInstallmentPaidAmount,
  isPartialStatus,
} from '@/lib/utils/statusMapping';
import { buildCompanyScopedLoans } from '@/lib/balanceSheetAccounting';
import { dateKey } from '@/lib/reportAccounting';
import { APP_BRAND } from '@/lib/branding';
import styles from './ReportsView.module.css';

interface DayEntry {
  id: string;
  sNo: number;
  source: 'INSTALLMENT' | 'MANUAL_RECEIPT';
  recdDate: string;
  dueDate: string;
  customerId: string;
  customerName: string;
  customerCode: string;
  loanId: string;
  codeNo: string;
  seqNo: number | null;
  rowType: 'EMI' | 'PENALTY' | 'RECEIPT';
  paymentStatus: string;
  mode: string;
  debitCredit: 'CREDIT' | 'DEBIT';
  reference: string;
  depositAccount: string;
  place: string;
  splitSummary: string;
  dueAmount: number;
  amount: number; // Positive collected (CREDIT) or manual payout (DEBIT)
  remarks: string;
}

interface ModeTotal {
  mode: string;
  count: number;
  total: number;
}

const formatModeLabel = (raw?: string | null, fallback?: string | null): string => {
  const val = String(raw || '').trim();
  if (val) return val.replace(/_/g, ' ').toUpperCase();
  const fb = String(fallback || '').trim();
  return fb ? fb.replace(/_/g, ' ').toUpperCase() : 'CASH';
};

const formatDisplayDate = (iso: string): string => {
  if (!iso) return '—';
  const d = new Date(`${dateKey(iso)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatSplitSummary = (loan?: Loan): string => {
  if (!loan?.splits?.length) return '—';
  return loan.splits
    .map((s) => `${s.companyCode || s.companyName} ${Math.round(Number(s.splitPercent || 0))}%`)
    .join(' · ');
};

function buildDayEntries(
  loans: Loan[],
  customers: Customer[],
  manualReceipts: ManualReceipt[],
  targetDate: string,
  includeManualReceipts: boolean,
): DayEntry[] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const entries: DayEntry[] = [];

  for (const loan of loans) {
    const cust = customerMap.get(loan.customerId);
    const customerName = cust?.name || loan.customerName;
    const customerCode = cust?.codeNo || loan.codeNo || loan.customerId;
    const defaultPlace = cust?.place || loan.place || '';
    const splitSummary = formatSplitSummary(loan);

    for (const inst of loan.installments || []) {
      const recdDate = dateKey(inst.recdDate || '');
      if (recdDate !== targetDate) continue;

      const dueAmt = Math.max(0, Number(inst.amountDue || 0));
      const paidAmt = Math.min(
        dueAmt > 0 ? dueAmt : Number(inst.paidAmount || 0),
        Math.max(0, getInstallmentPaidAmount(inst)),
      );
      if (paidAmt <= 0) continue;

      const isPartial = isPartialStatus(inst.status) || (dueAmt > 0 && paidAmt < dueAmt);
      const rowType = String(inst.rowType || '').toUpperCase() === 'PENALTY' ? 'PENALTY' : 'EMI';

      entries.push({
        id: inst.id || `${loan.id}-seq-${inst.seqNo}`,
        sNo: 0,
        source: 'INSTALLMENT',
        recdDate,
        dueDate: dateKey(inst.dueDate || ''),
        customerId: loan.customerId,
        customerName,
        customerCode,
        loanId: loan.id,
        codeNo: loan.codeNo || '—',
        seqNo: Number(inst.seqNo || 1),
        rowType,
        paymentStatus: isPartial ? 'Partial' : String(inst.status || 'Cleared'),
        mode: formatModeLabel(inst.paymentThrough, inst.status),
        debitCredit: 'CREDIT',
        reference: inst.chqNo || '',
        depositAccount: inst.depName || inst.bank || '',
        place: inst.place || defaultPlace,
        splitSummary,
        dueAmount: dueAmt,
        amount: paidAmt,
        remarks: inst.remarks || '',
      });
    }
  }

  if (includeManualReceipts) {
    const loanMap = new Map(loans.map((l) => [l.id, l]));
    for (const receipt of manualReceipts) {
      const txDate = dateKey(receipt.transactionDate || '');
      if (txDate !== targetDate) continue;

      const amt = Math.max(0, Number(receipt.transactionAmount || 0));
      if (amt <= 0) continue;

      const linkedLoan = receipt.loanId ? loanMap.get(receipt.loanId) : undefined;
      const cust = linkedLoan ? customerMap.get(linkedLoan.customerId) : undefined;

      entries.push({
        id: `MR-${receipt.id}`,
        sNo: 0,
        source: 'MANUAL_RECEIPT',
        recdDate: txDate,
        dueDate: txDate,
        customerId: linkedLoan?.customerId || receipt.accountNumber || 'MANUAL',
        customerName: cust?.name || linkedLoan?.customerName || receipt.transactionDescription || 'Manual Receipt',
        customerCode: cust?.codeNo || receipt.receiptNumber,
        loanId: receipt.loanId || receipt.receiptNumber,
        codeNo: linkedLoan?.codeNo || receipt.receiptNumber,
        seqNo: null,
        rowType: 'RECEIPT',
        paymentStatus: receipt.debitCredit === 'DEBIT' ? 'Payout' : 'Receipt',
        mode: formatModeLabel(receipt.paymentMode),
        debitCredit: receipt.debitCredit === 'DEBIT' ? 'DEBIT' : 'CREDIT',
        reference: receipt.chequeNumber || receipt.transactionId || '',
        depositAccount: receipt.accountNumber || '',
        place: cust?.place || linkedLoan?.place || '',
        splitSummary: formatSplitSummary(linkedLoan),
        dueAmount: amt,
        amount: amt,
        remarks: receipt.remarks || receipt.transactionDescription || '',
      });
    }
  }

  entries.sort(
    (a, b) =>
      a.customerName.localeCompare(b.customerName) ||
      a.loanId.localeCompare(b.loanId) ||
      Number(a.seqNo || 0) - Number(b.seqNo || 0),
  );
  return entries.map((e, i) => ({ ...e, sNo: i + 1 }));
}

function computeModeTotals(entries: DayEntry[]): ModeTotal[] {
  const map = new Map<string, { count: number; total: number }>();
  for (const e of entries) {
    if (e.debitCredit === 'DEBIT') continue;
    const existing = map.get(e.mode) || { count: 0, total: 0 };
    existing.count += 1;
    existing.total += e.amount;
    map.set(e.mode, existing);
  }
  return Array.from(map.entries())
    .map(([mode, data]) => ({ mode, ...data }))
    .sort((a, b) => b.total - a.total);
}

const safeFileName = (v: string) =>
  v.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'report';
const pdfMoney = (v: number) =>
  `INR ${v < 0 ? '(-)' : ''}${Math.abs(Number(v || 0)).toLocaleString('en-IN')}`;

const MODE_BADGE_STYLES: Record<string, string> = {
  CASH: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35',
  NEFT: 'bg-sky-500/15 text-sky-400 border-sky-500/35',
  RTGS: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/35',
  CHEQUE: 'bg-amber-500/15 text-amber-500 border-amber-500/35',
  'BANK TRANSFER': 'bg-cyan-500/15 text-cyan-400 border-cyan-500/35',
  UPI: 'bg-violet-500/15 text-violet-400 border-violet-500/35',
};

const modeBadgeClass = (mode: string) =>
  MODE_BADGE_STYLES[mode] || 'bg-[#C5A059]/15 text-[#C5A059] border-[#C5A059]/35';

const installmentLabel = (e: DayEntry) => {
  if (e.rowType === 'PENALTY') return `Penalty Fee${e.seqNo ? ` (#${e.seqNo})` : ''}`;
  if (e.rowType === 'RECEIPT') return 'Manual Receipt';
  return `Installment #${e.seqNo || 1} (Regular EMI)`;
};

export const DayBook: React.FC = () => {
  const { loans, customers, companies, currentActor, isLoading, showToast } = useApp();

  const today = getTodayIsoDate();
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState('All');
  const [manualReceipts, setManualReceipts] = useState<ManualReceipt[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeEntry, setActiveEntry] = useState<DayEntry | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/manual-receipts', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.receipts)) {
          setManualReceipts(data.receipts);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const partnerCompanyId = currentActor.partnerCompanyId || '';
  const effectiveCompanyId = partnerCompanyId || selectedCompanyId;
  const selectedCompany = useMemo<Company | null>(
    () => companies.find((c) => c.id === effectiveCompanyId) || null,
    [companies, effectiveCompanyId],
  );

  const scopedLoans = useMemo(
    () => (selectedCompany ? buildCompanyScopedLoans(loans, selectedCompany) : loans),
    [loans, selectedCompany],
  );

  const includeManualReceipts = !selectedCompany;

  const allEntries = useMemo(
    () => buildDayEntries(scopedLoans, customers, manualReceipts, selectedDate, includeManualReceipts),
    [scopedLoans, customers, manualReceipts, selectedDate, includeManualReceipts],
  );

  const allModeTotals = useMemo(() => computeModeTotals(allEntries), [allEntries]);

  const modeFilterOptions = useMemo(() => {
    const allTotal = allEntries
      .filter((r) => r.debitCredit === 'CREDIT')
      .reduce((s, r) => s + r.amount, 0);
    return [
      {
        value: 'All',
        label: `All Modes (${allEntries.length})${allEntries.length > 0 ? ` · ${formatINR(allTotal)}` : ''}`,
      },
      ...allModeTotals.map((m) => ({
        value: m.mode,
        label: `${m.mode} (${m.count}) · ${formatINR(m.total)}`,
      })),
    ];
  }, [allEntries, allModeTotals]);

  const companyOptions = useMemo(
    () => [
      { value: '', label: 'All Companies (Consolidated)' },
      ...companies.map((c) => ({ value: c.id, label: `${c.shortCode} · ${c.name}` })),
    ],
    [companies],
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (modeFilter !== 'All' && e.mode !== modeFilter) return false;
      if (!q) return true;
      return [
        e.customerName,
        e.customerCode,
        e.customerId,
        e.loanId,
        e.codeNo,
        e.mode,
        e.reference,
        e.depositAccount,
        e.place,
        e.remarks,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allEntries, modeFilter, query]);

  const allVisibleSelected =
    filteredEntries.length > 0 && filteredEntries.every((e) => selectedIds.has(e.id));
  const selectedVisibleCount = useMemo(
    () => filteredEntries.filter((e) => selectedIds.has(e.id)).length,
    [filteredEntries, selectedIds],
  );
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleRowSelection = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredEntries.forEach((e) => next.delete(e.id));
      } else {
        filteredEntries.forEach((e) => next.add(e.id));
      }
      return next;
    });
  };

  const exportRows = useMemo(
    () =>
      selectedVisibleCount > 0
        ? filteredEntries.filter((e) => selectedIds.has(e.id))
        : filteredEntries,
    [filteredEntries, selectedIds, selectedVisibleCount],
  );

  const modes = useMemo(() => computeModeTotals(filteredEntries), [filteredEntries]);

  const summary = useMemo(() => {
    let totalCollected = 0;
    let totalDue = 0;
    let totalPayouts = 0;
    let fullCount = 0;
    let partialCount = 0;
    let penaltyCount = 0;
    for (const e of filteredEntries) {
      totalDue += e.dueAmount;
      if (e.debitCredit === 'DEBIT') {
        totalPayouts += e.amount;
      } else {
        totalCollected += e.amount;
      }
      if (e.rowType === 'PENALTY') penaltyCount += 1;
      if (e.paymentStatus === 'Partial') partialCount += 1;
      else fullCount += 1;
    }
    return {
      totalCollected,
      totalDue,
      totalPending: Math.max(0, totalDue - totalCollected),
      totalPayouts,
      netTotal: totalCollected - totalPayouts,
      fullCount,
      partialCount,
      penaltyCount,
    };
  }, [filteredEntries]);

  const exportSummary = useMemo(() => {
    let collected = 0;
    let payouts = 0;
    for (const e of exportRows) {
      if (e.debitCredit === 'DEBIT') payouts += e.amount;
      else collected += e.amount;
    }
    return { collected, payouts, net: collected - payouts };
  }, [exportRows]);

  const moveDate = (days: number) => {
    const [year, month, day] = dateKey(selectedDate).split('-').map(Number);
    if (!year || !month || !day) return;
    const next = new Date(Date.UTC(year, month - 1, day + days));
    setSelectedDate(next.toISOString().slice(0, 10));
    setSelectedIds(new Set());
  };

  const selectSpecificDate = (iso: string) => {
    setSelectedDate(iso);
    setSelectedIds(new Set());
  };

  const resetFilters = () => {
    setQuery('');
    setModeFilter('All');
    setSelectedIds(new Set());
    if (!partnerCompanyId) setSelectedCompanyId('');
  };

  const displayDate = new Date(`${selectedDate}T00:00:00`).toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
  const shortDate = formatDisplayDate(selectedDate);
  const scopeLabel = selectedCompany ? `${selectedCompany.shortCode} · ${selectedCompany.name}` : 'All Companies';

  const modeSummaryLine = useMemo(() => {
    if (!modes.length) return 'No collections recorded';
    return modes.map((m) => m.mode).join(' · ');
  }, [modes]);

  const exportPdf = () => {
    if (!exportRows.length) {
      showToast('No transactions', `No collections found for ${shortDate}.`, 'warning');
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
    doc.text(`${APP_BRAND} · TALLY DAY BOOK`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(`DAILY COLLECTION REGISTER — ${shortDate.toUpperCase()}`, marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Scope: ${scopeLabel}  |  Entries: ${exportRows.length}`, pw - marginX, 30, { align: 'right' });
    doc.text(displayDate, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 10;
    const boxW = (contentWidth - gap * 3) / 4;
    const dueTotal = exportRows.reduce((s, r) => s + r.dueAmount, 0);
    const pendingTotal = Math.max(0, dueTotal - exportSummary.collected);
    const boxes = [
      { label: 'TOTAL COLLECTED', value: pdfMoney(exportSummary.collected), accent: [5, 150, 105] as [number, number, number] },
      { label: 'SCHEDULED DUE', value: pdfMoney(dueTotal), accent: [112, 26, 53] as [number, number, number] },
      { label: 'PENDING BALANCE', value: pdfMoney(pendingTotal), accent: [2, 132, 199] as [number, number, number] },
      { label: 'NET DAY CASHFLOW', value: pdfMoney(exportSummary.net), accent: [180, 130, 40] as [number, number, number] },
    ];
    boxes.forEach((b, idx) => {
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
        '#', 'Customer & Code', 'Loan / Inst.', 'Type', 'Mode', 'Reference / Deposit', 'Due Amt', 'Paid Amt', 'Status',
      ]],
      body: exportRows.map((e, i) => [
        String(i + 1),
        `${e.customerName}\n${e.customerCode}${e.place ? ` · ${e.place}` : ''}`,
        `${e.loanId}${e.seqNo ? ` (#${e.seqNo})` : ''}\nCode: ${e.codeNo}`,
        e.rowType,
        e.mode,
        `${e.reference || '—'}${e.depositAccount ? `\nA/c: ${e.depositAccount}` : ''}`,
        pdfMoney(e.dueAmount),
        e.debitCredit === 'DEBIT' ? `(-) ${pdfMoney(e.amount)}` : pdfMoney(e.amount),
        e.paymentStatus,
      ]),
      foot: [[
        '',
        `TOTAL · ${exportRows.length} entries`,
        '',
        '',
        '',
        '',
        pdfMoney(dueTotal),
        pdfMoney(exportSummary.net),
        'VERIFIED',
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
        0: { cellWidth: 26, halign: 'center' },
        1: { cellWidth: 165 },
        2: { cellWidth: 96 },
        3: { cellWidth: 52, halign: 'center' },
        4: { cellWidth: 74, halign: 'center' },
        5: { cellWidth: 120 },
        6: { cellWidth: 88, halign: 'right' },
        7: { cellWidth: 96, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
        8: { cellWidth: 64, halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · Day Book · ${shortDate} · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    const slug = selectedVisibleCount > 0 ? `selected_${exportRows.length}` : safeFileName(selectedDate);
    doc.save(`ASR_DayBook_${slug}_${safeFileName(selectedDate)}.pdf`);
    showToast('Day Book PDF downloaded', `${exportRows.length} entries exported for ${shortDate}.`, 'success');
  };

  const exportSingleEntryPdf = (entry: DayEntry) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();
    const marginX = 36;

    doc.setFillColor(112, 26, 53);
    doc.rect(0, 0, pw, 70, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(0, 68, pw, 2.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(238, 216, 161);
    doc.text(`${APP_BRAND} · COLLECTION RECEIPT VOUCHER`, marginX, 24);

    doc.setFontSize(17);
    doc.setTextColor(255, 255, 255);
    doc.text(entry.customerName, marginX, 49);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Received: ${formatDisplayDate(entry.recdDate)}`, pw - marginX, 30, { align: 'right' });
    doc.text(`Code: ${entry.customerCode}`, pw - marginX, 46, { align: 'right' });

    const pending = Math.max(0, entry.dueAmount - entry.amount);
    autoTable(doc, {
      startY: 92,
      head: [['Field', 'Details']],
      body: [
        ['Customer Name & Code', `${entry.customerName} (${entry.customerCode})`],
        ['Place / Location', entry.place || '—'],
        ['Loan ID & Code', `${entry.loanId} · Code ${entry.codeNo}`],
        ['Installment / Type', installmentLabel(entry)],
        ['Payment Mode', entry.mode],
        ['Status', entry.paymentStatus],
        ['Due Date', formatDisplayDate(entry.dueDate)],
        ['Received Date', formatDisplayDate(entry.recdDate)],
        ['Scheduled Due Amount', pdfMoney(entry.dueAmount)],
        ['Collected Amount', pdfMoney(entry.amount)],
        ['Pending Balance on Row', pdfMoney(pending)],
        ['Cheque / Reference No.', entry.reference || '—'],
        ['Deposit Account', entry.depositAccount || '—'],
        ['Funding Company Split', entry.splitSummary],
        ['Remarks', entry.remarks || '—'],
      ],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 9,
        cellPadding: 7,
        lineColor: [220, 211, 194],
        lineWidth: 0.5,
        textColor: [30, 41, 59],
      },
      headStyles: { fillColor: [112, 26, 53], textColor: [238, 216, 161], fontStyle: 'bold' },
      columnStyles: {
        0: { cellWidth: 165, fontStyle: 'bold', fillColor: [250, 248, 243] },
        1: { cellWidth: pw - marginX * 2 - 165 },
      },
      margin: { left: marginX, right: marginX },
    });

    doc.save(`ASR_Receipt_${safeFileName(entry.customerName)}_${safeFileName(entry.recdDate)}.pdf`);
    showToast('Receipt PDF downloaded', `${entry.customerName} · ${formatDisplayDate(entry.recdDate)}`, 'success');
  };

  const exportExcel = () => {
    if (!exportRows.length) {
      showToast('No transactions', `No collections found for ${shortDate}.`, 'warning');
      return;
    }
    const inrFmt = '"₹"#,##0;(-)"₹"#,##0;"0"';
    const sheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — DAY BOOK (${shortDate})`],
      [`Date: ${displayDate}`, '', `Scope: ${scopeLabel}`, '', `Entries: ${exportRows.length}`, `Net Cashflow (INR): ${exportSummary.net}`],
      [],
      ['S.No', 'Date', 'Customer Name', 'Customer Code', 'Place', 'Loan ID', 'Loan Code', 'Inst. #', 'Type', 'Payment Mode', 'Status', 'Reference / Chq No', 'Deposit A/c', 'Due Amount (INR)', 'Paid / Net (INR)', 'Remarks'],
    ];

    exportRows.forEach((e, i) => {
      sheetData.push([
        i + 1,
        shortDate,
        e.customerName,
        e.customerCode,
        e.place || '—',
        e.loanId,
        e.codeNo,
        e.seqNo ?? '—',
        e.rowType,
        e.mode,
        e.paymentStatus,
        e.reference || '—',
        e.depositAccount || '—',
        e.dueAmount,
        e.debitCredit === 'DEBIT' ? -e.amount : e.amount,
        e.remarks || '—',
      ]);
    });

    sheetData.push([
      '',
      '',
      `TOTAL · ${exportRows.length} entries`,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      exportRows.reduce((s, r) => s + r.dueAmount, 0),
      exportSummary.net,
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 7 }, { wch: 13 }, { wch: 26 }, { wch: 14 }, { wch: 12 }, { wch: 14 }, { wch: 11 },
      { wch: 8 }, { wch: 10 }, { wch: 15 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 17 }, { wch: 17 }, { wch: 24 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 15 } }];
    for (let r = 4; r < sheetData.length; r++) {
      for (const c of [13, 14]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const modeSheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — DAY BOOK MODE SUMMARY (${shortDate})`],
      [`Scope: ${scopeLabel}`, '', `Entries: ${exportRows.length}`],
      [],
      ['Payment Mode', 'Transaction Count', 'Total Amount (INR)'],
    ];
    computeModeTotals(exportRows).forEach((m) => {
      modeSheetData.push([m.mode, m.count, m.total]);
    });
    modeSheetData.push(['TOTAL COLLECTED (CR)', exportRows.filter((r) => r.debitCredit === 'CREDIT').length, exportSummary.collected]);
    const wsModes = XLSX.utils.aoa_to_sheet(modeSheetData);
    wsModes['!cols'] = [{ wch: 22 }, { wch: 18 }, { wch: 20 }];
    wsModes['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }];
    for (let r = 4; r < modeSheetData.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c: 2 });
      if (wsModes[ref] && typeof wsModes[ref].v === 'number') {
        wsModes[ref].z = inrFmt;
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Day Book');
    XLSX.utils.book_append_sheet(wb, wsModes, 'Mode Summary');
    const slug = selectedVisibleCount > 0 ? `selected_${exportRows.length}` : safeFileName(selectedDate);
    XLSX.writeFile(wb, `ASR_DayBook_${slug}_${safeFileName(selectedDate)}.xlsx`);
    showToast('Day Book Excel downloaded', `${exportRows.length} entries exported for ${shortDate}.`, 'success');
  };

  return (
    <div className="space-y-4 pb-8">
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
                Tally — Day Book
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-serif">
                  Day Book
                </h1>
                <span className="rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 px-2 py-0.5 text-[10.5px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                  {filteredEntries.length} {filteredEntries.length === 1 ? 'Entry' : 'Entries'}
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-emerald-500 whitespace-nowrap">
                  <Calendar className="h-3 w-3 shrink-0" /> {shortDate}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap shrink-0">
            <button
              type="button"
              onClick={exportPdf}
              disabled={!filteredEntries.length}
              className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileText className="h-4 w-4 text-rose-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export PDF (${selectedVisibleCount})` : 'Export PDF'}</span>
            </button>
            <button
              type="button"
              onClick={exportExcel}
              disabled={!filteredEntries.length}
              className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export Excel (${selectedVisibleCount})` : 'Export Excel'}</span>
            </button>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 lg:grid-cols-4">
          <SumCard
            label="Total Collected"
            value={formatINR(summary.totalCollected)}
            subtitle={`${summary.fullCount} Full · ${summary.partialCount} Partial${summary.penaltyCount > 0 ? ` · ${summary.penaltyCount} Penalty` : ''}`}
            tone="emerald"
          />
          <SumCard
            label="Scheduled Due"
            value={formatINR(summary.totalDue)}
            subtitle={summary.totalPending > 0 ? `Pending: ${formatINR(summary.totalPending)}` : 'All dues settled'}
            tone="maroon"
          />
          <SumCard
            label={summary.totalPayouts > 0 ? 'Net Cashflow' : 'Payment Modes'}
            value={
              summary.totalPayouts > 0
                ? formatINR(summary.netTotal)
                : `${modes.length} ${modes.length === 1 ? 'Mode' : 'Modes'}`
            }
            subtitle={
              summary.totalPayouts > 0
                ? `Dr Payouts: ${formatINR(summary.totalPayouts)}`
                : modeSummaryLine
            }
            tone="blue"
          />
          <SumCard
            label="Selected Date"
            value={shortDate}
            subtitle={displayDate.split(',')[0]}
            tone="amber"
          />
        </div>
      </section>

      {/* Date Navigator & Filters Toolbar */}
      <section className={`${styles.reportsSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
        {/* Unified Date Control & Company Scope Strip */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-end gap-2 min-w-0">
            <div className="w-full sm:w-48 min-w-0">
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Collection Date
              </span>
              <div className="mt-1">
                <DatePicker
                  value={selectedDate}
                  onChange={selectSpecificDate}
                  size="sm"
                  buttonClassName="w-full h-10 rounded-xl"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-1.5 sm:flex sm:items-center sm:gap-1.5">
              <button
                type="button"
                onClick={() => moveDate(-1)}
                className={`${styles.statusChip} inline-flex items-center justify-center gap-1 rounded-xl h-10 px-3 text-xs font-bold cursor-pointer`}
              >
                <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => selectSpecificDate(today)}
                className={`${styles.statusChip} ${selectedDate === today ? styles.statusChipActive : ''} inline-flex items-center justify-center rounded-xl h-10 px-3.5 text-xs font-bold cursor-pointer`}
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => moveDate(1)}
                className={`${styles.statusChip} inline-flex items-center justify-center gap-1 rounded-xl h-10 px-3 text-xs font-bold cursor-pointer`}
              >
                <span>Next</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0" />
              </button>
            </div>
          </div>

          {!partnerCompanyId && (
            <div className="w-full lg:w-64 min-w-0">
              <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
                Company View
              </span>
              <CustomSelect
                value={selectedCompanyId}
                options={companyOptions}
                onChange={setSelectedCompanyId}
                size="sm"
                buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
                menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                aria-label="Filter Day Book by company"
              />
            </div>
          )}
        </div>

        {/* Search & Payment Mode Dropdown Row */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between border-t border-[var(--border)] pt-3">
          <div className="relative w-full min-w-0 sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer, loan ID, cheque, place…"
              className={`${styles.searchInput} w-full h-10 rounded-xl pl-10 pr-3 text-xs outline-none`}
            />
          </div>

          <div className="w-full sm:w-64 min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Payment Mode
            </span>
            <CustomSelect
              value={modeFilter}
              options={modeFilterOptions}
              onChange={setModeFilter}
              size="sm"
              buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
              menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
              aria-label="Filter Day Book by payment mode"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
          <span>
            {isLoading
              ? 'Syncing database…'
              : `Showing ${filteredEntries.length} of ${allEntries.length} entries · ${displayDate} · ${scopeLabel}`}
          </span>
          <div className="flex items-center gap-2">
            {selectedVisibleCount > 0 && (
              <span className="font-bold text-[#C5A059] px-2 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/30">
                {selectedVisibleCount} selected for export
              </span>
            )}
            {(query || modeFilter !== 'All' || selectedCompanyId || selectedVisibleCount > 0) && (
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-bold text-[#C5A059] hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Transactions Excel Box-Grid Table (Desktop & Mobile Horizontal Scroll) */}
      <section className={`${styles.reportsSurface} overflow-hidden rounded-2xl`}>
        <div className={`${styles.reportNavHeader} px-4 py-3 sm:px-5 space-y-1`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 font-serif min-w-0">
              <BookOpen className="h-4 w-4 text-[#C5A059] shrink-0" />
              <span className="truncate sm:whitespace-normal">Daily Collection Register — {shortDate}</span>
            </h2>
            <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#C5A059] whitespace-nowrap shrink-0">
              {filteredEntries.length} {filteredEntries.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            {filteredEntries.length
              ? 'Tick rows to export selected entries, or click any row for full receipt details.'
              : `No collections recorded on ${shortDate}. Pick another date above.`}
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className={`${styles.excelTable} min-w-[920px] xl:min-w-full xl:table-fixed text-xs`}>
            <thead>
              <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all visible day book entries"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className={styles.excelCheckbox}
                  />
                </th>
                <th className={`${styles.excelTh} w-[44px] xl:w-[4%] text-center`}>#</th>
                <th className={`${styles.excelTh} min-w-[190px] xl:w-[22%] text-left`}>Customer &amp; Code</th>
                <th className={`${styles.excelTh} min-w-[120px] xl:w-[13%] text-left`}>Loan / Inst.</th>
                <th className={`${styles.excelTh} w-[108px] xl:w-[11%] text-center`}>Payment Mode</th>
                <th className={`${styles.excelTh} min-w-[130px] xl:w-[14%] text-left`}>Reference / A/c</th>
                <th className={`${styles.excelTh} min-w-[84px] xl:w-[9%] text-left`}>Place</th>
                <th className={`${styles.excelTh} min-w-[100px] xl:w-[11%] text-right`}>Due Amt</th>
                <th className={`${styles.excelTh} min-w-[110px] xl:w-[12%] text-right`}>Collected Amt</th>
              </tr>
            </thead>
            <tbody>
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-16 text-center text-sm text-slate-500">
                    {isLoading
                      ? 'Loading daily collections…'
                      : `No receipts found for ${displayDate}. Select another date using the picker above.`}
                  </td>
                </tr>
              ) : (
                filteredEntries.map((entry) => {
                  const isChecked = selectedIds.has(entry.id);
                  const isPartial = entry.paymentStatus === 'Partial';
                  return (
                    <tr
                      key={entry.id}
                      onClick={() => setActiveEntry(entry)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setActiveEntry(entry);
                        }
                      }}
                      title="Click to inspect full collection receipt details"
                      className={`${styles.excelRow} cursor-pointer group ${isChecked ? 'bg-[#C5A059]/8' : ''}`}
                    >
                      <td
                        className={`${styles.excelTd} text-center`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${entry.customerName}`}
                          checked={isChecked}
                          onChange={() => toggleRowSelection(entry.id)}
                          className={styles.excelCheckbox}
                        />
                      </td>
                      <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>
                        {entry.sNo}
                      </td>
                      <td className={styles.excelTd}>
                        <span className="block whitespace-normal break-words text-xs font-bold text-[#701A35] group-hover:text-[#C5A059] transition-colors leading-snug">
                          {entry.customerName}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/25 leading-none">
                            {entry.customerCode}
                          </span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                            isPartial
                              ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                              : entry.debitCredit === 'DEBIT'
                                ? 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                                : 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          }`}>
                            {entry.paymentStatus}
                          </span>
                        </div>
                      </td>
                      <td className={styles.excelTd}>
                        <span className="block font-mono text-[11px] font-bold text-slate-800 whitespace-nowrap">
                          {entry.loanId}
                        </span>
                        <div className="mt-0.5 flex items-center gap-1 flex-wrap">
                          <span className="font-mono text-[10px] text-slate-500">
                            {entry.seqNo ? `EMI #${entry.seqNo}` : 'Receipt'} · {entry.codeNo}
                          </span>
                          {entry.rowType === 'PENALTY' && (
                            <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-mono font-bold text-rose-400 border border-rose-500/30 leading-none">
                              PENALTY
                            </span>
                          )}
                        </div>
                      </td>
                      <td className={`${styles.excelTd} text-center`}>
                        <span className={`inline-flex items-center justify-center rounded-full border px-2 py-0.5 text-[10px] font-mono font-bold whitespace-nowrap ${modeBadgeClass(entry.mode)}`}>
                          {entry.mode}
                        </span>
                      </td>
                      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[11px] text-slate-600`}>
                        <span className="block">{entry.reference || '—'}</span>
                        {entry.depositAccount && (
                          <span className="block text-[10px] text-slate-400">
                            A/c: {entry.depositAccount}
                          </span>
                        )}
                      </td>
                      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[11px] text-slate-600`}>
                        {entry.place || '—'}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums`}>
                        {formatINR(entry.dueAmount)}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                        entry.debitCredit === 'DEBIT' ? 'text-rose-500' : 'text-emerald-600'
                      }`}>
                        {entry.debitCredit === 'DEBIT' ? `-${formatINR(entry.amount)}` : formatINR(entry.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredEntries.length > 0 && (
              <tfoot>
                <tr className={`${styles.excelFooterRow} text-xs`}>
                  <td className={styles.excelTd} />
                  <td className={styles.excelTd} />
                  <td className={styles.excelTd} colSpan={5}>
                    TOTAL COLLECTED · {filteredEntries.length} {filteredEntries.length === 1 ? 'entry' : 'entries'}
                  </td>
                  <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                    {formatINR(summary.totalDue)}
                  </td>
                  <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>
                    {formatINR(summary.netTotal)}
                  </td>
                </tr>
                <tr className="border-t border-[var(--border)] bg-[var(--surface-muted)]/60">
                  <td colSpan={9} className="px-3 py-2 text-[11px] font-mono font-bold text-center text-emerald-600 dark:text-emerald-400">
                    ✓ Day Total Verified — Collected {formatINR(summary.totalCollected)} of {formatINR(summary.totalDue)} scheduled
                    {summary.totalPending > 0 ? ` · Pending ${formatINR(summary.totalPending)}` : ' · Fully Settled'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Collection Receipt Voucher Modal Popup */}
      {activeEntry && (
        <ModalFrame
          onClose={() => setActiveEntry(null)}
          aria-label={`Collection voucher for ${activeEntry.customerName}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs"
        >
          <div className={`${styles.reportsSurface} relative w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-2xl border border-[#C5A059]/35 shadow-2xl flex flex-col`}>
            <div className={styles.headerAccentBar} />

            {/* Modal Header */}
            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
              <div className="flex items-start gap-3 min-w-0 pr-9 sm:pr-0">
                <div className={`${styles.reportsHeroIcon} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
                    Collection Receipt Voucher
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <h2 className="text-base sm:text-lg font-bold text-slate-950 font-serif break-words">
                      {activeEntry.customerName}
                    </h2>
                    <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                      {activeEntry.customerCode}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-mono font-bold ${modeBadgeClass(activeEntry.mode)}`}>
                      {activeEntry.mode}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] font-mono text-slate-500 break-words">
                    {activeEntry.loanId} · Received {formatDisplayDate(activeEntry.recdDate)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveEntry(null)}
                aria-label="Close receipt popup"
                className="sm:hidden absolute top-3.5 right-3.5 rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => exportSingleEntryPdf(activeEntry)}
                  className={`${styles.exportPdfBtn} w-full sm:w-auto inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:py-1.5 text-xs sm:text-[11px] font-extrabold cursor-pointer`}
                >
                  <FileText className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  <span>Receipt PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveEntry(null)}
                  aria-label="Close receipt popup"
                  className="hidden sm:inline-flex rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3.5">
              {/* 3 Clear Financial KPI Boxes */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5">
                <SumCard
                  label="Collected Now"
                  value={formatINR(activeEntry.amount)}
                  subtitle={activeEntry.paymentStatus}
                  tone="emerald"
                />
                <SumCard
                  label="Scheduled Due"
                  value={formatINR(activeEntry.dueAmount)}
                  subtitle={`Due ${formatDisplayDate(activeEntry.dueDate)}`}
                  tone="maroon"
                />
                <div className="col-span-2 sm:col-span-1">
                  <SumCard
                    label="Remaining Balance"
                    value={formatINR(Math.max(0, activeEntry.dueAmount - activeEntry.amount))}
                    subtitle={activeEntry.dueAmount - activeEntry.amount > 0 ? 'Balance still open' : 'Settled in full'}
                    tone={activeEntry.dueAmount - activeEntry.amount > 0 ? 'rose' : 'amber'}
                  />
                </div>
              </div>

              {/* Clean Box-Grid Details Table */}
              <div className={`${styles.boxGridContainer} overflow-hidden rounded-xl`}>
                <table className={`${styles.excelTable} w-full text-xs`}>
                  <tbody>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} w-[42%] sm:w-[34%] text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Installment / Type
                      </th>
                      <td className={`${styles.excelTd} font-mono font-semibold text-slate-800`}>
                        {installmentLabel(activeEntry)}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Loan &amp; Code
                      </th>
                      <td className={`${styles.excelTd} font-mono font-semibold text-slate-800`}>
                        {activeEntry.loanId} · Code {activeEntry.codeNo}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Place / Branch
                      </th>
                      <td className={`${styles.excelTd} font-mono text-slate-700`}>
                        {activeEntry.place || '—'}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Cheque / Reference
                      </th>
                      <td className={`${styles.excelTd} font-mono text-slate-700`}>
                        {activeEntry.reference || 'No reference entered'}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Deposit Account
                      </th>
                      <td className={`${styles.excelTd} font-mono text-slate-700`}>
                        {activeEntry.depositAccount || 'Default Cash / Bank Ledger'}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Company Split
                      </th>
                      <td className={`${styles.excelTd} font-mono text-slate-700 whitespace-normal break-words`}>
                        {activeEntry.splitSummary}
                      </td>
                    </tr>
                    <tr className={styles.excelRow}>
                      <th className={`${styles.excelTd} text-left font-mono text-[10.5px] uppercase tracking-[0.06em] text-slate-400`}>
                        Remarks
                      </th>
                      <td className={`${styles.excelTd} font-mono text-slate-700 whitespace-normal break-words`}>
                        {activeEntry.remarks || '—'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </ModalFrame>
      )}
    </div>
  );
};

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
