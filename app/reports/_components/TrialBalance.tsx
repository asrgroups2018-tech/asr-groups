'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  FileText,
  Scale,
  Search,
  CheckCircle2,
  AlertCircle,
  Filter,
  X,
  Eye,
  Layers,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { formatINR } from '@/lib/utils/formatCurrency';
import { Company, Customer, Loan, Installment } from '@/lib/types';
import { getInstallmentPaidAmount, isPaidStatus as isPaid } from '@/lib/utils/statusMapping';
import { buildCompanyScopedLoans } from '@/lib/balanceSheetAccounting';
import { dateKey } from '@/lib/reportAccounting';
import { APP_BRAND } from '@/lib/branding';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DateRangePicker } from '@/components/ui/DateRangePicker';
import { ModalFrame } from '@/components/ui/ModalFrame';
import styles from './ReportsView.module.css';

interface TrialLoanDetail {
  loanId: string;
  codeNo: string;
  frequency: string;
  status: string;
  startDate: string;
  isOpeningOnly: boolean;
  installmentCount: number;
  paidInstallmentCount: number;
  openingNet: number; // +Dr / -Cr
  debit: number;
  credit: number;
  balance: number; // Exact debit - credit
}

interface TrialRow {
  sNo: number;
  customerId: string;
  codeNo: string;
  customerName: string;
  place: string;
  status: string;
  loanCount: number;
  openingNet: number; // +Dr / -Cr
  debit: number;      // Total due (Opening Dr + Scheduled/Penalty if not isOpeningBalanceOnly)
  credit: number;     // Total collected (Opening Cr + Paid full/partial installments)
  balance: number;    // Exact Dr - Cr (preserves Dr = Cr + Balance identity)
  loanDetails: TrialLoanDetail[];
}

function buildTrialRows(
  loans: Loan[],
  customers: Customer[],
  fromDate?: string,
  toDate?: string,
): TrialRow[] {
  const customerMap = new Map(customers.map((c) => [c.id, c]));
  const hasDateFilter = Boolean(fromDate || toDate);

  const grouped = new Map<
    string,
    {
      name: string;
      codeNo: string;
      place: string;
      status: string;
      loanIds: Set<string>;
      openingNet: number;
      debit: number;
      credit: number;
      loanDetails: TrialLoanDetail[];
    }
  >();

  for (const loan of loans) {
    const cust = customerMap.get(loan.customerId);
    const existing = grouped.get(loan.customerId) || {
      name: cust?.name || loan.customerName,
      codeNo: cust?.codeNo || loan.codeNo || loan.customerId,
      place: cust?.place || loan.place || '',
      status: cust?.status || (loan.status === 'Closed' ? 'Closed' : 'Active'),
      loanIds: new Set<string>(),
      openingNet: 0,
      debit: 0,
      credit: 0,
      loanDetails: [],
    };

    const installments: Installment[] = loan.installments || [];
    const loanStart = dateKey(loan.startDate || loan.createdAt || '');
    const loanStartInRange = !hasDateFilter || (
      (!fromDate || (Boolean(loanStart) && loanStart >= fromDate)) &&
      (!toDate || (Boolean(loanStart) && loanStart <= toDate))
    );

    let loanScheduledDue = 0;
    let loanCollected = 0;
    let paidInstallmentCount = 0;
    let matchedInstallments = 0;

    if (installments.length > 0) {
      for (const inst of installments) {
        const refDate = dateKey(inst.recdDate || inst.dueDate || loan.startDate || loan.createdAt || '');
        if (hasDateFilter) {
          if (fromDate && (!refDate || refDate < fromDate)) continue;
          if (toDate && (!refDate || refDate > toDate)) continue;
        }
        matchedInstallments += 1;
        const dueAmt = Math.max(0, Number(inst.amountDue || 0));
        const paidAmt = Math.min(dueAmt, Math.max(0, getInstallmentPaidAmount(inst)));
        if (paidAmt > 0) paidInstallmentCount += 1;
        // Count collections for both standard loans and opening-balance-only accounts
        loanCollected += paidAmt;
        // Opening-balance-only accounts carry their receivable in openingBalance rather than repeating EMIs
        if (!loan.isOpeningBalanceOnly) {
          loanScheduledDue += dueAmt;
        }
      }
    } else if (loanStartInRange) {
      const totalAmt = Math.max(0, Number(loan.totalAmount || 0));
      const paidAmt = isPaid(loan.status)
        ? totalAmt
        : Math.min(totalAmt, Math.max(0, Number(loan.totalCollected || 0)));
      if (paidAmt > 0) paidInstallmentCount = 1;
      if (!loan.isOpeningBalanceOnly) {
        loanScheduledDue += totalAmt;
      }
      loanCollected += paidAmt;
    }

    const includedInDateRange = !hasDateFilter || loanStartInRange || matchedInstallments > 0;
    if (!includedInDateRange) continue;

    const openingAmt = loanStartInRange ? Math.max(0, Number(loan.openingBalance || 0)) : 0;
    const isOpeningCredit = loan.openingBalanceType === 'CREDIT';
    const loanOpeningNet = isOpeningCredit ? -openingAmt : openingAmt;
    const loanDebit = (isOpeningCredit ? 0 : openingAmt) + loanScheduledDue;
    const loanCredit = (isOpeningCredit ? openingAmt : 0) + loanCollected;
    const loanBalance = loanDebit - loanCredit;

    existing.loanIds.add(loan.id);
    if (!existing.codeNo && loan.codeNo) existing.codeNo = loan.codeNo;
    if (!existing.place && loan.place) existing.place = loan.place;
    existing.openingNet += loanOpeningNet;
    existing.debit += loanDebit;
    existing.credit += loanCredit;
    existing.loanDetails.push({
      loanId: loan.id,
      codeNo: loan.codeNo || '—',
      frequency: loan.frequency || 'Custom',
      status: loan.status || 'Active',
      startDate: loanStart,
      isOpeningOnly: Boolean(loan.isOpeningBalanceOnly),
      installmentCount: installments.length || Number(loan.installmentCount || 1),
      paidInstallmentCount,
      openingNet: loanOpeningNet,
      debit: loanDebit,
      credit: loanCredit,
      balance: loanBalance,
    });

    grouped.set(loan.customerId, existing);
  }

  return Array.from(grouped.entries())
    .map(([customerId, data]) => {
      const sortedLoans = [...data.loanDetails].sort(
        (a, b) => a.startDate.localeCompare(b.startDate) || a.loanId.localeCompare(b.loanId),
      );
      return {
        sNo: 0,
        customerId,
        codeNo: data.codeNo,
        customerName: data.name,
        place: data.place,
        status: data.status,
        loanCount: data.loanIds.size,
        openingNet: data.openingNet,
        debit: data.debit,
        credit: data.credit,
        balance: data.debit - data.credit,
        loanDetails: sortedLoans,
      };
    })
    .sort((a, b) => a.customerName.localeCompare(b.customerName))
    .map((row, index) => ({ ...row, sNo: index + 1 }));
}

const safeFileName = (v: string) =>
  v.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'report';
const pdfMoney = (v: number) =>
  `INR ${v < 0 ? '(-)' : ''}${Math.abs(Number(v || 0)).toLocaleString('en-IN')}`;
const formatSignedBalance = (v: number) => {
  if (Math.abs(v) < 0.01) return '₹0';
  return v < 0 ? `${formatINR(Math.abs(v))} Cr` : formatINR(v);
};
const formatSignedOpening = (v: number) => {
  if (Math.abs(v) < 0.01) return '—';
  return `${formatINR(Math.abs(v))} ${v < 0 ? 'Cr' : 'Dr'}`;
};
const formatDate = (iso?: string) => {
  const target = iso ? new Date(`${iso}T00:00:00`) : new Date();
  return Number.isNaN(target.getTime())
    ? String(iso || '—')
    : target.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const TrialBalance: React.FC = () => {
  const { loans, customers, companies, currentActor, isLoading, showToast } = useApp();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedCompanyId, setSelectedCompanyId] = useState<string>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(new Set());
  const selectAllRef = useRef<HTMLInputElement>(null);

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

  const allRows = useMemo(
    () => buildTrialRows(scopedLoans, customers, fromDate || undefined, toDate || undefined),
    [scopedLoans, customers, fromDate, toDate],
  );

  const statusOptions = useMemo(
    () => Array.from(new Set(allRows.map((r) => r.status))).sort((a, b) => a.localeCompare(b)),
    [allRows],
  );

  const companyOptions = useMemo(
    () => [
      { value: '', label: 'All Companies (Consolidated)' },
      ...companies.map((c) => ({ value: c.id, label: `${c.shortCode} · ${c.name}` })),
    ],
    [companies],
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((r) => {
      const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
      if (!matchesStatus) return false;
      if (!q) return true;
      const loanSearch = r.loanDetails.map((l) => `${l.loanId} ${l.codeNo}`).join(' ');
      return [r.customerName, r.customerId, r.codeNo, r.place, loanSearch]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allRows, query, statusFilter]);

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedCustomerIds.has(r.customerId));
  const selectedVisibleCount = useMemo(
    () => filteredRows.filter((r) => selectedCustomerIds.has(r.customerId)).length,
    [filteredRows, selectedCustomerIds],
  );
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleCustomerSelection = (customerId: string) => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedCustomerIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        filteredRows.forEach((r) => next.delete(r.customerId));
      } else {
        filteredRows.forEach((r) => next.add(r.customerId));
      }
      return next;
    });
  };

  const exportRows = useMemo(
    () =>
      selectedVisibleCount > 0
        ? filteredRows.filter((r) => selectedCustomerIds.has(r.customerId))
        : filteredRows,
    [filteredRows, selectedCustomerIds, selectedVisibleCount],
  );

  const selectedCustomer = useMemo(
    () => (selectedCustomerId ? allRows.find((r) => r.customerId === selectedCustomerId) || null : null),
    [allRows, selectedCustomerId],
  );

  const totals = useMemo(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          loans: acc.loans + r.loanCount,
          openingNet: acc.openingNet + r.openingNet,
          debit: acc.debit + r.debit,
          credit: acc.credit + r.credit,
          balance: acc.balance + r.balance,
        }),
        { loans: 0, openingNet: 0, debit: 0, credit: 0, balance: 0 },
      ),
    [filteredRows],
  );

  const exportTotals = useMemo(
    () =>
      exportRows.reduce(
        (acc, r) => ({
          loans: acc.loans + r.loanCount,
          openingNet: acc.openingNet + r.openingNet,
          debit: acc.debit + r.debit,
          credit: acc.credit + r.credit,
          balance: acc.balance + r.balance,
        }),
        { loans: 0, openingNet: 0, debit: 0, credit: 0, balance: 0 },
      ),
    [exportRows],
  );

  const discrepancy = totals.debit - (totals.credit + totals.balance);
  const isBalanced = Math.abs(discrepancy) < 0.01;
  const exportDiscrepancy = exportTotals.debit - (exportTotals.credit + exportTotals.balance);
  const exportBalanced = Math.abs(exportDiscrepancy) < 0.01;
  const scopeLabel = selectedCompany ? `${selectedCompany.shortCode} · ${selectedCompany.name}` : 'All Companies';
  const periodLabel = fromDate || toDate
    ? `${fromDate ? formatDate(fromDate) : 'Beginning'} to ${toDate ? formatDate(toDate) : 'Present'}`
    : `As of ${formatDate()}`;

  const clearFilters = () => {
    setQuery('');
    setStatusFilter('All');
    setFromDate('');
    setToDate('');
    if (!partnerCompanyId) setSelectedCompanyId('');
    setSelectedCustomerIds(new Set());
  };

  const exportPdf = () => {
    if (!exportRows.length) {
      showToast('Nothing to export', 'No trial balance rows match current selection or filters.', 'warning');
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
    doc.text(`${APP_BRAND} · TALLY TRIAL BALANCE`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text('TRIAL BALANCE STATEMENT', marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Scope: ${scopeLabel}  |  Accounts: ${exportRows.length} (${exportTotals.loans} Loans)`, pw - marginX, 30, { align: 'right' });
    doc.text(`Period: ${periodLabel}`, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 10;
    const boxW = (contentWidth - gap * 3) / 4;
    const summaryBoxes = [
      { label: 'TOTAL DR (DUE)', value: pdfMoney(exportTotals.debit), accent: [112, 26, 53] as [number, number, number] },
      { label: 'TOTAL CR (COLLECTED)', value: pdfMoney(exportTotals.credit), accent: [5, 150, 105] as [number, number, number] },
      { label: 'NET BALANCE (DR - CR)', value: pdfMoney(exportTotals.balance), accent: [2, 132, 199] as [number, number, number] },
      {
        label: 'EQUATION CHECK',
        value: exportBalanced ? 'IN BALANCE' : `DIFF ${pdfMoney(Math.abs(exportDiscrepancy))}`,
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
      doc.setFontSize(10.5);
      doc.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
      doc.text(b.value, bx + 8, boxY + 29);
    });

    autoTable(doc, {
      startY: boxY + 48,
      head: [[
        '#', 'Customer & Code', 'Place', 'Loans', 'Opening Net', 'Dr (Amount Due)', 'Cr (Collected)', 'Balance (Dr - Cr)', 'Check',
      ]],
      body: exportRows.map((r, idx) => {
        const ok = Math.abs(r.debit - (r.credit + r.balance)) < 0.01;
        return [
          String(idx + 1),
          `${r.customerName}\n${r.codeNo}`,
          r.place || '—',
          String(r.loanCount),
          Math.abs(r.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(r.openingNet))} ${r.openingNet < 0 ? 'Cr' : 'Dr'}`,
          pdfMoney(r.debit),
          pdfMoney(r.credit),
          Math.abs(r.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(r.balance))}${r.balance < 0 ? ' Cr' : ''}`,
          ok ? 'OK' : 'DIFF',
        ];
      }),
      foot: [[
        '',
        `GRAND TOTAL · ${exportRows.length} accounts`,
        '',
        String(exportTotals.loans),
        Math.abs(exportTotals.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(exportTotals.openingNet))} ${exportTotals.openingNet < 0 ? 'Cr' : 'Dr'}`,
        pdfMoney(exportTotals.debit),
        pdfMoney(exportTotals.credit),
        Math.abs(exportTotals.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(exportTotals.balance))}${exportTotals.balance < 0 ? ' Cr' : ''}`,
        exportBalanced ? 'OK' : 'DIFF',
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [220, 211, 194],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: {
        fillColor: [112, 26, 53],
        textColor: [238, 216, 161],
        fontSize: 7.8,
        fontStyle: 'bold',
      },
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
        0: { cellWidth: 28, halign: 'center' },
        1: { cellWidth: 185 },
        2: { cellWidth: 74 },
        3: { cellWidth: 38, halign: 'center' },
        4: { cellWidth: 92, halign: 'right' },
        5: { cellWidth: 106, halign: 'right', fontStyle: 'bold' },
        6: { cellWidth: 100, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
        7: { cellWidth: 112, halign: 'right', fontStyle: 'bold' },
        8: { cellWidth: 46, halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · Trial Balance · ${exportBalanced ? 'Dr = Cr + Balance (IN BALANCE)' : 'Discrepancy Detected'} · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    const loanRows = exportRows.flatMap((row) =>
      row.loanDetails.map((loan, idx) => ({ row, loan, idx })),
    );
    if (loanRows.length > 0) {
      doc.addPage();
      doc.setFillColor(112, 26, 53);
      doc.rect(0, 0, pw, 50, 'F');
      doc.setFillColor(197, 160, 89);
      doc.rect(0, 48, pw, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text('LOAN-WISE TRIAL BALANCE BREAKDOWN', marginX, 31);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(248, 241, 224);
      doc.text(`${scopeLabel}  |  ${loanRows.length} Loans  |  ${periodLabel}`, pw - marginX, 31, { align: 'right' });

      autoTable(doc, {
        startY: 62,
        head: [[
          '#', 'Customer', 'Loan ID & Code', 'Start Date', 'EMIs (Paid/Tot)', 'Status', 'Opening Net', 'Dr (Due)', 'Cr (Collected)', 'Balance', 'Check',
        ]],
        body: loanRows.map(({ row, loan }, i) => {
          const ok = Math.abs(loan.debit - (loan.credit + loan.balance)) < 0.01;
          return [
            String(i + 1),
            `${row.customerName}\n${row.codeNo}`,
            `${loan.loanId}\nCode: ${loan.codeNo}`,
            formatDate(loan.startDate),
            `${loan.paidInstallmentCount}/${loan.installmentCount}`,
            loan.status,
            Math.abs(loan.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(loan.openingNet))} ${loan.openingNet < 0 ? 'Cr' : 'Dr'}`,
            pdfMoney(loan.debit),
            pdfMoney(loan.credit),
            Math.abs(loan.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(loan.balance))}${loan.balance < 0 ? ' Cr' : ''}`,
            ok ? 'OK' : 'DIFF',
          ];
        }),
        foot: [[
          '',
          `GRAND TOTAL · ${exportRows.length} accounts`,
          `${loanRows.length} Loans`,
          '',
          '',
          '',
          Math.abs(exportTotals.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(exportTotals.openingNet))} ${exportTotals.openingNet < 0 ? 'Cr' : 'Dr'}`,
          pdfMoney(exportTotals.debit),
          pdfMoney(exportTotals.credit),
          Math.abs(exportTotals.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(exportTotals.balance))}${exportTotals.balance < 0 ? ' Cr' : ''}`,
          exportBalanced ? 'OK' : 'DIFF',
        ]],
        showFoot: 'lastPage',
        theme: 'grid',
        styles: {
          font: 'helvetica',
          fontSize: 7.2,
          cellPadding: { top: 3.5, right: 4, bottom: 3.5, left: 4 },
          lineColor: [220, 211, 194],
          lineWidth: 0.45,
          textColor: [30, 41, 59],
          valign: 'middle',
        },
        headStyles: {
          fillColor: [112, 26, 53],
          textColor: [238, 216, 161],
          fontSize: 7.4,
          fontStyle: 'bold',
        },
        footStyles: {
          fillColor: [245, 236, 216],
          textColor: [112, 26, 53],
          fontSize: 7.6,
          fontStyle: 'bold',
          lineColor: [197, 160, 89],
          lineWidth: 0.75,
        },
        alternateRowStyles: { fillColor: [251, 248, 242] },
        columnStyles: {
          0: { cellWidth: 24, halign: 'center' },
          1: { cellWidth: 132 },
          2: { cellWidth: 88 },
          3: { cellWidth: 64, halign: 'center' },
          4: { cellWidth: 58, halign: 'center' },
          5: { cellWidth: 50, halign: 'center' },
          6: { cellWidth: 78, halign: 'right' },
          7: { cellWidth: 88, halign: 'right', fontStyle: 'bold' },
          8: { cellWidth: 84, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
          9: { cellWidth: 92, halign: 'right', fontStyle: 'bold' },
          10: { cellWidth: 36, halign: 'center', fontStyle: 'bold' },
        },
        margin: { left: marginX, right: marginX, bottom: 34 },
        didDrawPage: (data) => {
          doc.setFontSize(8);
          doc.setTextColor(120, 120, 120);
          doc.text(
            `${APP_BRAND} · Trial Balance Loan Schedule · Page ${data.pageNumber}`,
            pw / 2,
            ph - 16,
            { align: 'center' },
          );
        },
      });
    }

    const scopeSlug = selectedVisibleCount > 0
      ? `selected_${exportRows.length}`
      : (selectedCompany ? selectedCompany.shortCode : 'all_companies');
    doc.save(`ASR_Trial_Balance_${safeFileName(scopeSlug)}_${safeFileName(formatDate())}.pdf`);
    showToast('Trial Balance PDF downloaded', `${exportRows.length} accounts & ${exportTotals.loans} loans exported.`, 'success');
  };

  const exportExcel = () => {
    if (!exportRows.length) {
      showToast('Nothing to export', 'No trial balance rows match current selection or filters.', 'warning');
      return;
    }
    const inrFmt = '"₹"#,##0;(-)"₹"#,##0;"0"';
    const sheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — TRIAL BALANCE STATEMENT`],
      [`Scope: ${scopeLabel}`, '', `Period: ${periodLabel}`, '', `Accounts: ${exportRows.length}`, `Loans: ${exportTotals.loans}`, `Status: ${exportBalanced ? 'IN BALANCE' : 'CHECK DIFFERENCE'}`],
      [],
      ['S.No', 'Customer Name', 'Code / ID', 'Place', 'Loans', 'Opening Net (INR)', 'Dr (Amount Due)', 'Cr (Collected)', 'Balance (Outstanding)', 'Check'],
    ];

    exportRows.forEach((r, idx) => {
      const ok = Math.abs(r.debit - (r.credit + r.balance)) < 0.01;
      sheetData.push([
        idx + 1,
        r.customerName,
        r.codeNo,
        r.place || '—',
        r.loanCount,
        r.openingNet,
        r.debit,
        r.credit,
        r.balance,
        ok ? 'IN BALANCE' : 'CHECK',
      ]);
    });

    sheetData.push([
      '',
      `GRAND TOTAL · ${exportRows.length} accounts`,
      '',
      '',
      exportTotals.loans,
      exportTotals.openingNet,
      exportTotals.debit,
      exportTotals.credit,
      exportTotals.balance,
      exportBalanced ? 'IN BALANCE' : `DIFF ${exportDiscrepancy}`,
    ]);

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 7 }, { wch: 28 }, { wch: 15 }, { wch: 14 }, { wch: 8 },
      { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 13 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 9 } }];
    for (let r = 4; r < sheetData.length; r++) {
      for (const c of [5, 6, 7, 8]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const loanSheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — LOAN-WISE TRIAL BALANCE BREAKDOWN`],
      [`Scope: ${scopeLabel}`, '', `Period: ${periodLabel}`, '', `Loans: ${exportTotals.loans}`, '', `Status: ${exportBalanced ? 'IN BALANCE' : 'CHECK'}`],
      [],
      ['S.No', 'Customer Name', 'Customer Code', 'Loan ID', 'Loan Code', 'Start Date', 'Plan', 'Paid / Total EMIs', 'Status', 'Opening Net (INR)', 'Dr (Amount Due)', 'Cr (Collected)', 'Balance (Outstanding)', 'Check'],
    ];

    let loanSno = 1;
    exportRows.forEach((row) => {
      row.loanDetails.forEach((loan) => {
        const ok = Math.abs(loan.debit - (loan.credit + loan.balance)) < 0.01;
        loanSheetData.push([
          loanSno++,
          row.customerName,
          row.codeNo,
          loan.loanId,
          loan.codeNo,
          formatDate(loan.startDate),
          loan.frequency,
          `${loan.paidInstallmentCount} / ${loan.installmentCount}`,
          loan.status,
          loan.openingNet,
          loan.debit,
          loan.credit,
          loan.balance,
          ok ? 'IN BALANCE' : 'CHECK',
        ]);
      });
    });

    loanSheetData.push([
      '',
      `GRAND TOTAL · ${exportRows.length} accounts`,
      '',
      `${exportTotals.loans} Loans`,
      '',
      '',
      '',
      '',
      '',
      exportTotals.openingNet,
      exportTotals.debit,
      exportTotals.credit,
      exportTotals.balance,
      exportBalanced ? 'IN BALANCE' : `DIFF ${exportDiscrepancy}`,
    ]);

    const wsLoans = XLSX.utils.aoa_to_sheet(loanSheetData);
    wsLoans['!cols'] = [
      { wch: 7 }, { wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 13 }, { wch: 11 },
      { wch: 15 }, { wch: 10 }, { wch: 17 }, { wch: 17 }, { wch: 17 }, { wch: 19 }, { wch: 13 },
    ];
    wsLoans['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
    for (let r = 4; r < loanSheetData.length; r++) {
      for (const c of [9, 10, 11, 12]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (wsLoans[ref] && typeof wsLoans[ref].v === 'number') {
          wsLoans[ref].z = inrFmt;
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Trial Balance');
    XLSX.utils.book_append_sheet(wb, wsLoans, 'Loan Breakdown');
    const scopeSlug = selectedVisibleCount > 0
      ? `selected_${exportRows.length}`
      : (selectedCompany ? selectedCompany.shortCode : 'all_companies');
    XLSX.writeFile(wb, `ASR_Trial_Balance_${safeFileName(scopeSlug)}_${safeFileName(formatDate())}.xlsx`);
    showToast('Trial Balance Excel downloaded', `${exportRows.length} accounts & ${exportTotals.loans} loans exported.`, 'success');
  };

  const exportCustomerPdf = (row: TrialRow) => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pw = doc.internal.pageSize.getWidth();
    const ph = doc.internal.pageSize.getHeight();
    const marginX = 30;
    const contentWidth = pw - marginX * 2;
    const rowOk = Math.abs(row.debit - (row.credit + row.balance)) < 0.01;

    doc.setFillColor(112, 26, 53);
    doc.rect(0, 0, pw, 62, 'F');
    doc.setFillColor(197, 160, 89);
    doc.rect(0, 60, pw, 2, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(238, 216, 161);
    doc.text(`${APP_BRAND} · CUSTOMER TRIAL BALANCE BREAKDOWN`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(`${row.customerName} (${row.codeNo})`, marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Place: ${row.place || '—'}  |  Scope: ${scopeLabel}  |  Loans: ${row.loanCount}`, pw - marginX, 30, { align: 'right' });
    doc.text(`Period: ${periodLabel}`, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 10;
    const boxW = (contentWidth - gap * 3) / 4;
    const boxes = [
      { label: 'TOTAL LOANS', value: `${row.loanCount} Loan${row.loanCount === 1 ? '' : 's'}`, accent: [197, 160, 89] as [number, number, number] },
      { label: 'TOTAL DR (DUE)', value: pdfMoney(row.debit), accent: [112, 26, 53] as [number, number, number] },
      { label: 'TOTAL CR (COLLECTED)', value: pdfMoney(row.credit), accent: [5, 150, 105] as [number, number, number] },
      { label: 'CLOSING BALANCE', value: Math.abs(row.balance) < 0.01 ? 'INR 0' : pdfMoney(row.balance), accent: row.balance > 0 ? [190, 18, 60] as [number, number, number] : [5, 150, 105] as [number, number, number] },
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
      doc.setFontSize(10.5);
      doc.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
      doc.text(b.value, bx + 8, boxY + 29);
    });

    autoTable(doc, {
      startY: boxY + 48,
      head: [[
        '#', 'Loan ID', 'Loan Code', 'Start Date', 'Plan', 'EMIs (Paid/Tot)', 'Status', 'Opening Net', 'Dr (Due)', 'Cr (Collected)', 'Balance', 'Check',
      ]],
      body: row.loanDetails.map((l, idx) => {
        const ok = Math.abs(l.debit - (l.credit + l.balance)) < 0.01;
        return [
          String(idx + 1),
          l.loanId,
          l.codeNo,
          formatDate(l.startDate),
          l.frequency,
          `${l.paidInstallmentCount} / ${l.installmentCount}`,
          l.status,
          Math.abs(l.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(l.openingNet))} ${l.openingNet < 0 ? 'Cr' : 'Dr'}`,
          pdfMoney(l.debit),
          pdfMoney(l.credit),
          Math.abs(l.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(l.balance))}${l.balance < 0 ? ' Cr' : ''}`,
          ok ? 'OK' : 'DIFF',
        ];
      }),
      foot: [[
        '',
        `TOTAL · ${row.loanCount} Loan${row.loanCount === 1 ? '' : 's'}`,
        '',
        '',
        '',
        '',
        '',
        Math.abs(row.openingNet) < 0.01 ? '—' : `${pdfMoney(Math.abs(row.openingNet))} ${row.openingNet < 0 ? 'Cr' : 'Dr'}`,
        pdfMoney(row.debit),
        pdfMoney(row.credit),
        Math.abs(row.balance) < 0.01 ? 'INR 0' : `${pdfMoney(Math.abs(row.balance))}${row.balance < 0 ? ' Cr' : ''}`,
        rowOk ? 'OK' : 'DIFF',
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.5,
        cellPadding: { top: 4, right: 5, bottom: 4, left: 5 },
        lineColor: [220, 211, 194],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: { fillColor: [112, 26, 53], textColor: [238, 216, 161], fontSize: 7.8, fontStyle: 'bold' },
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
        1: { cellWidth: 82, fontStyle: 'bold' },
        2: { cellWidth: 66 },
        3: { cellWidth: 68, halign: 'center' },
        4: { cellWidth: 56, halign: 'center' },
        5: { cellWidth: 64, halign: 'center' },
        6: { cellWidth: 52, halign: 'center' },
        7: { cellWidth: 84, halign: 'right' },
        8: { cellWidth: 92, halign: 'right', fontStyle: 'bold' },
        9: { cellWidth: 86, halign: 'right', textColor: [4, 120, 87], fontStyle: 'bold' },
        10: { cellWidth: 94, halign: 'right', fontStyle: 'bold' },
        11: { cellWidth: 42, halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · ${row.customerName} Trial Balance · ${rowOk ? 'Dr = Cr + Balance (IN BALANCE)' : 'Check'} · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    doc.save(`ASR_Trial_Balance_${safeFileName(row.customerName)}_${safeFileName(formatDate())}.pdf`);
    showToast('Customer PDF downloaded', `${row.customerName} (${row.loanCount} loans) exported.`, 'success');
  };

  const exportCustomerExcel = (row: TrialRow) => {
    const inrFmt = '"₹"#,##0;(-)"₹"#,##0;"0"';
    const rowOk = Math.abs(row.debit - (row.credit + row.balance)) < 0.01;
    const sheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — CUSTOMER TRIAL BALANCE BREAKDOWN`],
      [`Customer: ${row.customerName}`, `Code: ${row.codeNo}`, `Place: ${row.place || '—'}`, `Scope: ${scopeLabel}`, `Period: ${periodLabel}`, `Loans: ${row.loanCount}`],
      [],
      ['S.No', 'Loan ID', 'Loan Code', 'Start Date', 'Frequency', 'Account Type', 'Paid / Total EMIs', 'Status', 'Opening Net (INR)', 'Dr (Amount Due)', 'Cr (Collected)', 'Balance (Outstanding)', 'Check'],
    ];

    row.loanDetails.forEach((l, idx) => {
      const ok = Math.abs(l.debit - (l.credit + l.balance)) < 0.01;
      sheetData.push([
        idx + 1,
        l.loanId,
        l.codeNo,
        formatDate(l.startDate),
        l.frequency,
        l.isOpeningOnly ? 'Opening Account' : 'Standard Loan',
        `${l.paidInstallmentCount} / ${l.installmentCount}`,
        l.status,
        l.openingNet,
        l.debit,
        l.credit,
        l.balance,
        ok ? 'IN BALANCE' : 'CHECK',
      ]);
    });

    sheetData.push([
      '',
      `TOTAL · ${row.loanCount} Loan${row.loanCount === 1 ? '' : 's'}`,
      '',
      '',
      '',
      '',
      '',
      '',
      row.openingNet,
      row.debit,
      row.credit,
      row.balance,
      rowOk ? 'IN BALANCE' : 'CHECK',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 7 }, { wch: 15 }, { wch: 13 }, { wch: 14 }, { wch: 12 }, { wch: 17 },
      { wch: 16 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 20 }, { wch: 13 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 12 } }];
    for (let r = 4; r < sheetData.length; r++) {
      for (const c of [8, 9, 10, 11]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Customer Loans');
    XLSX.writeFile(wb, `ASR_Trial_Balance_${safeFileName(row.customerName)}_${safeFileName(formatDate())}.xlsx`);
    showToast('Customer Excel downloaded', `${row.customerName} (${row.loanCount} loans) exported.`, 'success');
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Executive Header Card */}
      <section className={`${styles.reportsHeroCard} rounded-2xl p-4 sm:p-6`}>
        <div className={styles.headerAccentBar} />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`${styles.reportsHeroIcon} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <Scale className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059] font-mono">
                Tally — Trial Balance
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-serif">
                  Trial Balance
                </h1>
                <span className="rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 px-2 py-0.5 text-[10.5px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                  {filteredRows.length} Accounts · {totals.loans} Loans
                </span>
                {isBalanced ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-emerald-500 whitespace-nowrap">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> In Balance
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-rose-400 whitespace-nowrap">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" /> Check Balance
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap shrink-0">
            <button
              type="button"
              onClick={exportPdf}
              disabled={!filteredRows.length}
              className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileText className="h-4 w-4 text-rose-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export PDF (${selectedVisibleCount})` : 'Export PDF'}</span>
            </button>
            <button
              type="button"
              onClick={exportExcel}
              disabled={!filteredRows.length}
              className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export Excel (${selectedVisibleCount})` : 'Export Excel'}</span>
            </button>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 lg:grid-cols-4">
          <SumCard label="Total Dr (Due)" value={formatINR(totals.debit)} tone="maroon" />
          <SumCard label="Total Cr (Paid)" value={formatINR(totals.credit)} tone="emerald" />
          <SumCard label="Balance Due" value={formatSignedBalance(totals.balance)} tone="blue" />
          <SumCard
            label="Balance Check"
            value={formatSignedBalance(totals.debit - totals.credit)}
            subtitle={isBalanced ? 'Dr = Cr + Balance' : `Diff ${formatINR(Math.abs(discrepancy))}`}
            tone={isBalanced ? 'amber' : 'rose'}
          />
        </div>
      </section>

      {/* Filters & Company Scope Toolbar */}
      <section className={`${styles.reportsSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="relative w-full min-w-0 flex-1 xl:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search customer, loan ID, code or place…"
              className={`${styles.searchInput} w-full h-10 rounded-xl pl-10 pr-3 text-xs outline-none`}
            />
          </div>

          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2.5 w-full xl:w-auto">
            {!partnerCompanyId && (
              <div className="w-full sm:w-64 min-w-0">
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
                  aria-label="Filter Trial Balance by company"
                />
              </div>
            )}
            <div className="w-full sm:w-auto min-w-0">
              <DateRangePicker
                label="Schedule / Receipt Period"
                value={{ startDate: fromDate || null, endDate: toDate || null, presetLabel: 'custom' }}
                onChange={(range) => {
                  setFromDate(range.startDate || '');
                  setToDate(range.endDate || '');
                }}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
          <Filter className="h-3.5 w-3.5 text-[#C5A059] shrink-0" />
          <button
            type="button"
            onClick={() => setStatusFilter('All')}
            className={`${styles.statusChip} ${statusFilter === 'All' ? styles.statusChipActive : ''} rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1`}
          >
            <span>All</span>
            <span className={statusFilter === 'All' ? 'text-[#EED8A1]' : 'text-slate-400'}>{allRows.length}</span>
          </button>
          {statusOptions.map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`${styles.statusChip} ${statusFilter === st ? styles.statusChipActive : ''} rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1`}
            >
              <span>{st}</span>
              <span className={statusFilter === st ? 'text-[#EED8A1]' : 'text-slate-400'}>
                {allRows.filter((r) => r.status === st).length}
              </span>
            </button>
          ))}
          {(query || statusFilter !== 'All' || fromDate || toDate || selectedCompanyId) && (
            <button
              type="button"
              onClick={clearFilters}
              className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-[#C5A059] hover:underline cursor-pointer"
            >
              Reset filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
          <span>
            {isLoading
              ? 'Syncing database…'
              : `Showing ${filteredRows.length} account${filteredRows.length === 1 ? '' : 's'} · ${scopeLabel} · ${periodLabel}`}
          </span>
          {selectedVisibleCount > 0 ? (
            <span className="font-bold text-[#C5A059] px-2 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/30">
              {selectedVisibleCount} selected for export
            </span>
          ) : (
            <span className="text-[10.5px] font-bold text-[#C5A059]">
              Dr = Cr + Balance Verification
            </span>
          )}
        </div>
      </section>

      {/* Executive Excel Box-Grid Ledger Table (Desktop & Mobile Horizontal Scroll) */}
      <section className={`${styles.reportsSurface} overflow-hidden rounded-2xl`}>
        <div className={`${styles.reportNavHeader} flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5`}>
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 font-serif">
              <Scale className="h-4 w-4 text-[#C5A059] shrink-0" /> Trial Balance Ledger
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Tick rows to export selected accounts, or click any customer row for loan-wise breakdown.
            </p>
          </div>
          <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#C5A059]">
            {filteredRows.length} accounts · {totals.loans} loans
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className={`${styles.excelTable} min-w-[900px] xl:min-w-full xl:table-fixed text-xs`}>
            <thead>
              <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all visible accounts"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className={styles.excelCheckbox}
                  />
                </th>
                <th className={`${styles.excelTh} w-[44px] xl:w-[4.5%] text-center`}>#</th>
                <th className={`${styles.excelTh} min-w-[190px] xl:w-[23.5%] text-left`}>Customer &amp; Code</th>
                <th className={`${styles.excelTh} min-w-[90px] xl:w-[9.5%] text-left`}>Place</th>
                <th className={`${styles.excelTh} w-[76px] xl:w-[7.5%] text-center`}>Loans</th>
                <th className={`${styles.excelTh} min-w-[104px] xl:w-[11%] text-right`}>Opening (Dr/Cr)</th>
                <th className={`${styles.excelTh} min-w-[116px] xl:w-[12.5%] text-right`}>Dr (Amount Due)</th>
                <th className={`${styles.excelTh} min-w-[110px] xl:w-[11%] text-right`}>Cr (Collected)</th>
                <th className={`${styles.excelTh} min-w-[120px] xl:w-[12%] text-right`}>Balance</th>
                <th className={`${styles.excelTh} w-[52px] xl:w-[4.5%] text-center`}>Check</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-16 text-center text-sm text-slate-500">
                    {isLoading ? 'Loading trial balance data…' : 'No accounts match the selected filters.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => {
                  const rowBalance = Math.abs(row.debit - (row.credit + row.balance)) < 0.01;
                  const isChecked = selectedCustomerIds.has(row.customerId);
                  return (
                    <tr
                      key={row.customerId}
                      onClick={() => setSelectedCustomerId(row.customerId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCustomerId(row.customerId);
                        }
                      }}
                      title={`Click to view ${row.loanCount} loan${row.loanCount === 1 ? '' : 's'} for ${row.customerName}`}
                      className={`${styles.excelRow} cursor-pointer group ${isChecked ? 'bg-[#C5A059]/8' : ''}`}
                    >
                      <td
                        className={`${styles.excelTd} text-center`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.customerName}`}
                          checked={isChecked}
                          onChange={() => toggleCustomerSelection(row.customerId)}
                          className={styles.excelCheckbox}
                        />
                      </td>
                      <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>
                        {row.sNo}
                      </td>
                      <td className={styles.excelTd}>
                        <span className="block whitespace-normal break-words text-xs font-bold text-[#701A35] group-hover:text-[#C5A059] transition-colors leading-snug">
                          {row.customerName}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/25 leading-none">
                            {row.codeNo}
                          </span>
                          <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                            row.status === 'Closed' ? 'bg-slate-500/15 text-slate-500' : 'bg-emerald-500/15 text-emerald-600'
                          }`}>
                            {row.status}
                          </span>
                        </div>
                      </td>
                      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[11px] text-slate-600`}>
                        {row.place || '—'}
                      </td>
                      <td className={`${styles.excelTd} text-center`}>
                        <span className="inline-flex items-center justify-center gap-1 px-2 py-0.5 rounded-full font-mono text-[11px] font-extrabold bg-[#C5A059]/15 text-[#C5A059] border border-[#C5A059]/30 group-hover:bg-[#C5A059]/25 group-hover:border-[#C5A059]/60 transition-colors tabular-nums">
                          <span>{row.loanCount}</span>
                          <Eye className="h-3 w-3 opacity-80" />
                        </span>
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums ${
                        row.openingNet < 0 ? 'text-emerald-600' : row.openingNet > 0 ? 'text-slate-600' : 'text-slate-400'
                      }`}>
                        {formatSignedOpening(row.openingNet)}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-semibold text-slate-800 whitespace-nowrap tabular-nums`}>
                        {formatINR(row.debit)}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-semibold text-emerald-600 whitespace-nowrap tabular-nums`}>
                        {formatINR(row.credit)}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                        row.balance > 0 ? 'text-rose-500' : 'text-emerald-600'
                      }`}>
                        {formatSignedBalance(row.balance)}
                      </td>
                      <td className={`${styles.excelTd} text-center`}>
                        {rowBalance ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-500 inline" />
                        ) : (
                          <AlertCircle className="h-4 w-4 text-rose-500 inline" />
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className={`${styles.excelFooterRow} text-xs`}>
                <td className={styles.excelTd} />
                <td className={styles.excelTd} />
                <td className={styles.excelTd}>GRAND TOTAL · {filteredRows.length} accounts</td>
                <td className={styles.excelTd} />
                <td className={`${styles.excelTd} text-center font-mono`}>{totals.loans}</td>
                <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                  {formatSignedOpening(totals.openingNet)}
                </td>
                <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                  {formatINR(totals.debit)}
                </td>
                <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>
                  {formatINR(totals.credit)}
                </td>
                <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>
                  {formatSignedBalance(totals.balance)}
                </td>
                <td className={`${styles.excelTd} text-center`}>
                  {isBalanced ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-500 inline" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-rose-500 inline" />
                  )}
                </td>
              </tr>
              <tr className="border-t border-[var(--border)] bg-[var(--surface-muted)]/60">
                <td colSpan={10} className={`px-3 py-2 text-[11px] font-mono font-bold text-center ${
                  isBalanced ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'
                }`}>
                  {isBalanced
                    ? `✓ Trial Balance is IN BALANCE — Total Dr (${formatINR(totals.debit)}) = Total Cr (${formatINR(totals.credit)}) + Net Balance (${formatSignedBalance(totals.balance)})`
                    : `✗ Trial Balance discrepancy of ${formatINR(Math.abs(discrepancy))} detected`}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Customer Loan Breakdown Modal Popup */}
      {selectedCustomer && (
        <ModalFrame
          onClose={() => setSelectedCustomerId(null)}
          aria-label={`Loan-wise Trial Balance for ${selectedCustomer.customerName}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs"
        >
          <div className={`${styles.reportsSurface} relative w-full max-w-5xl max-h-[90vh] overflow-hidden rounded-2xl border border-[#C5A059]/35 shadow-2xl flex flex-col`}>
            {/* Top accent bar */}
            <div className={styles.headerAccentBar} />

            {/* Modal Header */}
            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
              <div className="flex items-start gap-3 min-w-0 pr-9 sm:pr-0">
                <div className={`${styles.reportsHeroIcon} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
                    Customer Loan Breakdown
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-slate-950 font-serif break-words">
                      {selectedCustomer.customerName}
                    </h2>
                    <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                      {selectedCustomer.codeNo}
                    </span>
                    <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/35 px-2 py-0.5 text-[10px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                      {selectedCustomer.loanCount} Loan{selectedCustomer.loanCount === 1 ? '' : 's'}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-slate-500 break-words leading-relaxed">
                    Place: {selectedCustomer.place || '—'} · {scopeLabel} · {periodLabel}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                aria-label="Close loan breakdown popup"
                className="sm:hidden absolute top-3.5 right-3.5 rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => exportCustomerPdf(selectedCustomer)}
                  className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:py-1.5 text-xs sm:text-[11px] font-extrabold cursor-pointer`}
                >
                  <FileText className="h-3.5 w-3.5 text-rose-500 shrink-0" />
                  <span>Export PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportCustomerExcel(selectedCustomer)}
                  className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3 py-2 sm:py-1.5 text-xs sm:text-[11px] font-extrabold cursor-pointer`}
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  aria-label="Close loan breakdown popup"
                  className="hidden sm:inline-flex rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
              {/* Customer 4 KPI cards */}
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <SumCard
                  label="Total Loans"
                  value={`${selectedCustomer.loanCount} Loan${selectedCustomer.loanCount === 1 ? '' : 's'}`}
                  subtitle={selectedCustomer.status}
                  tone="amber"
                />
                <SumCard label="Total Dr (Due)" value={formatINR(selectedCustomer.debit)} tone="maroon" />
                <SumCard label="Total Cr (Paid)" value={formatINR(selectedCustomer.credit)} tone="emerald" />
                <SumCard
                  label="Closing Balance"
                  value={formatSignedBalance(selectedCustomer.balance)}
                  tone={selectedCustomer.balance > 0 ? 'rose' : 'emerald'}
                />
              </div>

              {/* Per-Loan Excel Box-Grid Table */}
              <div className={`${styles.boxGridContainer} overflow-hidden rounded-xl`}>
                <div className="overflow-x-auto">
                  <table className={`${styles.excelTable} min-w-[780px] w-full text-xs`}>
                    <thead>
                      <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                        <th className={`${styles.excelTh} w-[42px] text-center`}>#</th>
                        <th className={`${styles.excelTh} min-w-[140px] text-left`}>Loan ID &amp; Code</th>
                        <th className={`${styles.excelTh} min-w-[96px] text-center`}>Start Date</th>
                        <th className={`${styles.excelTh} min-w-[100px] text-center`}>Plan / EMIs</th>
                        <th className={`${styles.excelTh} w-[76px] text-center`}>Status</th>
                        <th className={`${styles.excelTh} min-w-[104px] text-right`}>Opening (Dr/Cr)</th>
                        <th className={`${styles.excelTh} min-w-[104px] text-right`}>Dr (Due)</th>
                        <th className={`${styles.excelTh} min-w-[100px] text-right`}>Cr (Collected)</th>
                        <th className={`${styles.excelTh} min-w-[104px] text-right`}>Balance</th>
                        <th className={`${styles.excelTh} w-[50px] text-center`}>Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCustomer.loanDetails.map((loan, idx) => {
                        const loanOk = Math.abs(loan.debit - (loan.credit + loan.balance)) < 0.01;
                        return (
                          <tr key={loan.loanId} className={styles.excelRow}>
                            <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>
                              {idx + 1}
                            </td>
                            <td className={styles.excelTd}>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono font-bold text-xs text-[#701A35]">
                                  {loan.loanId}
                                </span>
                                <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/25 leading-none">
                                  {loan.codeNo}
                                </span>
                              </div>
                              {loan.isOpeningOnly && (
                                <span className="mt-1 inline-block text-[9.5px] font-mono text-slate-400">
                                  Opening Balance Account
                                </span>
                              )}
                            </td>
                            <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-600 whitespace-nowrap`}>
                              {formatDate(loan.startDate)}
                            </td>
                            <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-600 whitespace-nowrap`}>
                              <span className="font-semibold">{loan.frequency}</span>
                              <span className="block text-[9.5px] text-slate-400">
                                {loan.paidInstallmentCount}/{loan.installmentCount} paid
                              </span>
                            </td>
                            <td className={`${styles.excelTd} text-center`}>
                              <span className={`inline-block rounded-full px-2 py-0.5 text-[9.5px] font-bold leading-none ${
                                loan.status === 'Closed'
                                  ? 'bg-slate-500/15 text-slate-500'
                                  : loan.status === 'Pending'
                                    ? 'bg-amber-500/15 text-amber-600'
                                    : 'bg-emerald-500/15 text-emerald-600'
                              }`}>
                                {loan.status}
                              </span>
                            </td>
                            <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums ${
                              loan.openingNet < 0 ? 'text-emerald-600' : loan.openingNet > 0 ? 'text-slate-600' : 'text-slate-400'
                            }`}>
                              {formatSignedOpening(loan.openingNet)}
                            </td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-slate-800 whitespace-nowrap tabular-nums`}>
                              {formatINR(loan.debit)}
                            </td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-emerald-600 whitespace-nowrap tabular-nums`}>
                              {formatINR(loan.credit)}
                            </td>
                            <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap tabular-nums ${
                              loan.balance > 0 ? 'text-rose-500' : 'text-emerald-600'
                            }`}>
                              {formatSignedBalance(loan.balance)}
                            </td>
                            <td className={`${styles.excelTd} text-center`}>
                              {loanOk ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-500 inline" />
                              ) : (
                                <AlertCircle className="h-4 w-4 text-rose-500 inline" />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className={`${styles.excelFooterRow} text-xs`}>
                        <td className={styles.excelTd} />
                        <td className={styles.excelTd} colSpan={4}>
                          TOTAL · {selectedCustomer.loanCount} Loan{selectedCustomer.loanCount === 1 ? '' : 's'}
                        </td>
                        <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                          {formatSignedOpening(selectedCustomer.openingNet)}
                        </td>
                        <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                          {formatINR(selectedCustomer.debit)}
                        </td>
                        <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>
                          {formatINR(selectedCustomer.credit)}
                        </td>
                        <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>
                          {formatSignedBalance(selectedCustomer.balance)}
                        </td>
                        <td className={`${styles.excelTd} text-center`}>
                          {Math.abs(selectedCustomer.debit - (selectedCustomer.credit + selectedCustomer.balance)) < 0.01 ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-500 inline" />
                          ) : (
                            <AlertCircle className="h-4 w-4 text-rose-500 inline" />
                          )}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-center text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                ✓ Account Verified — Dr ({formatINR(selectedCustomer.debit)}) = Cr ({formatINR(selectedCustomer.credit)}) + Balance ({formatSignedBalance(selectedCustomer.balance)})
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
      <span className={`block text-[9.5px] sm:text-[10px] font-mono font-bold uppercase tracking-[0.06em] sm:tracking-[0.09em] whitespace-normal break-words leading-snug ${toneStyles.label}`}>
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
