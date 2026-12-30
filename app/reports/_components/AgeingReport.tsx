'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  FileSpreadsheet,
  FileText,
  Layers,
  Search,
  X,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { formatINR } from '@/lib/utils/formatCurrency';
import { Company, Customer, Loan } from '@/lib/types';
import { getInstallmentPaidAmount, isPartialStatus } from '@/lib/utils/statusMapping';
import { buildCompanyScopedLoans } from '@/lib/balanceSheetAccounting';
import { dateKey } from '@/lib/reportAccounting';
import { APP_BRAND } from '@/lib/branding';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DatePicker, getTodayIsoDate } from '@/components/ui/DatePicker';
import { ModalFrame } from '@/components/ui/ModalFrame';
import styles from './ReportsView.module.css';

type AgeingBucket = '0-30' | '31-60' | '61-90' | '91-180' | '180+';
type RiskLevel = 'Critical' | 'High' | 'Medium' | 'Low';

interface SplitShare {
  code: string;
  percent: number;
  amount: number;
}

interface OverdueEntry {
  id: string;
  loanId: string;
  codeNo: string;
  loanStartDate: string;
  loanTotal: number;
  companySplit: string;
  splitShares: SplitShare[];
  seqNo: number;
  rowType: 'EMI' | 'PENALTY';
  dueDate: string;
  followUpDate: string;
  daysOverdue: number;
  bucket: AgeingBucket;
  status: string;
  dueAmount: number;
  paidAmount: number;
  overdueAmount: number;
}

interface OverdueLoanGroup {
  loanId: string;
  codeNo: string;
  loanStartDate: string;
  loanTotal: number;
  companySplit: string;
  totalOverdue: number;
  totalDue: number;
  totalPaid: number;
  maxDaysOverdue: number;
  entries: OverdueEntry[];
}

interface AgeingRow {
  sNo: number;
  customerId: string;
  codeNo: string;
  customerName: string;
  place: string;
  loanCount: number;
  overdueInstallments: number;
  maxDaysOverdue: number;
  bucket0_30: number;
  bucket31_60: number;
  bucket61_90: number;
  bucket91_180: number;
  bucket180plus: number;
  totalOverdue: number;
  risk: RiskLevel;
  loanCodesLabel: string;
  loanGroups: OverdueLoanGroup[];
  entries: OverdueEntry[];
}

interface BucketSummary {
  total_b0: number;
  total_b31: number;
  total_b61: number;
  total_b91: number;
  total_b180: number;
  grand: number;
  installments: number;
}

function parseIsoUtcMs(iso: string): number {
  const clean = dateKey(iso);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return Number.NaN;
  const [y, m, d] = clean.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function getBucket(days: number): AgeingBucket {
  if (days <= 30) return '0-30';
  if (days <= 60) return '31-60';
  if (days <= 90) return '61-90';
  if (days <= 180) return '91-180';
  return '180+';
}

function getRisk(b: { b180: number; b91: number; b61: number }): RiskLevel {
  if (b.b180 > 0) return 'Critical';
  if (b.b91 > 0) return 'High';
  if (b.b61 > 0) return 'Medium';
  return 'Low';
}

function computeInstallmentSplitShares(
  loan: Loan,
  instSplits: Record<string, number> | undefined,
  overdueAmount: number,
): SplitShare[] {
  const entries = instSplits ? Object.entries(instSplits).filter(([, v]) => Number(v) > 0) : [];
  const raw = entries.length > 0
    ? entries.map(([code, amt]) => ({ code, rawWeight: Number(amt) }))
    : (loan.splits || [])
        .filter((s) => Number(s.splitPercent || 0) > 0 || Number(s.splitAmount || 0) > 0)
        .map((s) => ({
          code: s.companyCode || s.companyName || 'Company',
          rawWeight: Number(s.splitPercent || 0) > 0 ? Number(s.splitPercent) : Number(s.splitAmount),
        }));

  if (raw.length === 0) return [];
  const totalWeight = raw.reduce((s, x) => s + x.rawWeight, 0);
  if (totalWeight <= 0) return [];

  let allocated = 0;
  return raw.map((item, idx) => {
    const ratio = item.rawWeight / totalWeight;
    const percent = Math.round(ratio * 1000) / 10;
    const amount = idx === raw.length - 1
      ? Math.max(0, Math.round(overdueAmount - allocated))
      : Math.round(overdueAmount * ratio);
    allocated += amount;
    return { code: item.code, percent, amount };
  });
}

function formatSplitSummary(loan: Loan): string {
  if (!loan.splits?.length) return 'All Companies';
  return loan.splits
    .map((s) => `${s.companyCode || s.companyName} ${Math.round(Number(s.splitPercent || 0))}%`)
    .join(' · ');
}

function formatSplitSharesText(shares: SplitShare[], fallback: string, forPdf = false): string {
  if (!shares.length) return fallback;
  return shares
    .map((s) => `${s.code} ${s.percent}% (${forPdf ? `INR ${s.amount.toLocaleString('en-IN')}` : formatINR(s.amount)})`)
    .join(forPdf ? '\n' : ' · ');
}

function buildAgeingRows(
  loans: Loan[],
  customers: Customer[],
  asOfDate: string,
): AgeingRow[] {
  const asOfMs = parseIsoUtcMs(asOfDate);
  if (Number.isNaN(asOfMs)) return [];
  const customerMap = new Map(customers.map((c) => [c.id, c]));

  const grouped = new Map<
    string,
    {
      name: string;
      codeNo: string;
      place: string;
      loanIds: Set<string>;
      b0: number;
      b31: number;
      b61: number;
      b91: number;
      b180: number;
      maxDays: number;
      entries: OverdueEntry[];
    }
  >();

  for (const loan of loans) {
    const cust = customerMap.get(loan.customerId);
    const loanCode = loan.codeNo || loan.id;
    const loanStartDate = dateKey(loan.startDate || loan.createdAt || '');
    const loanTotal = loan.isOpeningBalanceOnly
      ? Math.max(0, Number(loan.openingBalance || 0))
      : Math.max(0, Number(loan.totalAmount || 0));
    const companySplit = formatSplitSummary(loan);

    for (const inst of loan.installments || []) {
      const due = dateKey(inst.dueDate || '');
      const dueMs = parseIsoUtcMs(due);
      // Strictly overdue prior to asOfDate (matching LoansListView & PortfolioMetrics)
      if (Number.isNaN(dueMs) || dueMs >= asOfMs) continue;

      const dueAmt = Math.max(0, Number(inst.amountDue || 0));
      const paidAmt = Math.min(dueAmt, Math.max(0, getInstallmentPaidAmount(inst)));
      const remaining = Math.max(0, dueAmt - paidAmt);
      if (remaining <= 0) continue;

      const days = Math.max(1, Math.floor((asOfMs - dueMs) / 86400000));
      const bucket = getBucket(days);
      const isPartial = isPartialStatus(inst.status) || paidAmt > 0;

      const existing = grouped.get(loan.customerId) || {
        name: cust?.name || loan.customerName,
        codeNo: cust?.codeNo || loan.codeNo || loan.customerId,
        place: cust?.place || loan.place || '',
        loanIds: new Set<string>(),
        b0: 0,
        b31: 0,
        b61: 0,
        b91: 0,
        b180: 0,
        maxDays: 0,
        entries: [],
      };

      existing.loanIds.add(loan.id);
      if (days > existing.maxDays) existing.maxDays = days;
      if (bucket === '0-30') existing.b0 += remaining;
      else if (bucket === '31-60') existing.b31 += remaining;
      else if (bucket === '61-90') existing.b61 += remaining;
      else if (bucket === '91-180') existing.b91 += remaining;
      else existing.b180 += remaining;

      const companyShares = computeInstallmentSplitShares(loan, inst.companySplits, remaining);

      existing.entries.push({
        id: inst.id || `${loan.id}-seq-${inst.seqNo}`,
        loanId: loan.id,
        codeNo: loanCode,
        loanStartDate,
        loanTotal,
        companySplit: formatSplitSharesText(companyShares, companySplit),
        splitShares: companyShares,
        seqNo: Number(inst.seqNo || 1),
        rowType: String(inst.rowType || '').toUpperCase() === 'PENALTY' ? 'PENALTY' : 'EMI',
        dueDate: due,
        followUpDate: dateKey(inst.followUpDate || ''),
        daysOverdue: days,
        bucket,
        status: isPartial ? 'Partial' : String(inst.status || 'Pending'),
        dueAmount: dueAmt,
        paidAmount: paidAmt,
        overdueAmount: remaining,
      });

      grouped.set(loan.customerId, existing);
    }
  }

  return Array.from(grouped.entries())
    .map(([id, data]) => {
      const totalOverdue = data.b0 + data.b31 + data.b61 + data.b91 + data.b180;
      const loanMap = new Map<string, OverdueLoanGroup>();

      for (const e of data.entries) {
        const cur = loanMap.get(e.loanId) || {
          loanId: e.loanId,
          codeNo: e.codeNo,
          loanStartDate: e.loanStartDate,
          loanTotal: e.loanTotal,
          companySplit: e.companySplit,
          totalOverdue: 0,
          totalDue: 0,
          totalPaid: 0,
          maxDaysOverdue: 0,
          entries: [],
        };
        cur.totalOverdue += e.overdueAmount;
        cur.totalDue += e.dueAmount;
        cur.totalPaid += e.paidAmount;
        if (e.daysOverdue > cur.maxDaysOverdue) cur.maxDaysOverdue = e.daysOverdue;
        cur.entries.push(e);
        loanMap.set(e.loanId, cur);
      }

      const loanGroups = Array.from(loanMap.values())
        .map((g) => ({
          ...g,
          entries: [...g.entries].sort((a, b) => b.daysOverdue - a.daysOverdue || a.seqNo - b.seqNo),
        }))
        .sort(
          (a, b) =>
            b.maxDaysOverdue - a.maxDaysOverdue ||
            a.loanStartDate.localeCompare(b.loanStartDate) ||
            a.codeNo.localeCompare(b.codeNo),
        );

      const sortedEntries = loanGroups.flatMap((g) => g.entries);
      const loanCodesLabel = loanGroups.map((g) => g.codeNo).join(', ');

      return {
        sNo: 0,
        customerId: id,
        codeNo: data.codeNo,
        customerName: data.name,
        place: data.place,
        loanCount: loanGroups.length,
        overdueInstallments: sortedEntries.length,
        maxDaysOverdue: data.maxDays,
        bucket0_30: data.b0,
        bucket31_60: data.b31,
        bucket61_90: data.b61,
        bucket91_180: data.b91,
        bucket180plus: data.b180,
        totalOverdue,
        risk: getRisk({ b180: data.b180, b91: data.b91, b61: data.b61 }),
        loanCodesLabel,
        loanGroups,
        entries: sortedEntries,
      };
    })
    .filter((r) => r.totalOverdue > 0)
    .sort((a, b) => b.totalOverdue - a.totalOverdue || b.maxDaysOverdue - a.maxDaysOverdue)
    .map((r, i) => ({ ...r, sNo: i + 1 }));
}

const safeFileName = (v: string) =>
  v.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'report';
const pdfMoney = (v: number) => (v > 0 ? `INR ${Number(v).toLocaleString('en-IN')}` : '—');
const formatShortDate = (iso?: string) => {
  if (!iso) return '—';
  const d = new Date(`${dateKey(iso)}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? String(iso)
    : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const RISK_STYLES: Record<RiskLevel, string> = {
  Critical: 'bg-rose-500/15 text-rose-400 border-rose-500/35',
  High: 'bg-orange-500/15 text-orange-400 border-orange-500/35',
  Medium: 'bg-amber-500/15 text-amber-500 border-amber-500/35',
  Low: 'bg-emerald-500/15 text-emerald-500 border-emerald-500/35',
};

const BUCKET_LABELS: Record<AgeingBucket, string> = {
  '0-30': '0–30 Days',
  '31-60': '31–60 Days',
  '61-90': '61–90 Days',
  '91-180': '91–180 Days',
  '180+': '180+ Days',
};

export const AgeingReport: React.FC = () => {
  const { loans, customers, companies, currentActor, isLoading, showToast } = useApp();
  const today = getTodayIsoDate();
  const [asOfDate, setAsOfDate] = useState(today);
  const [selectedCompanyId, setSelectedCompanyId] = useState('');
  const [bucketFilter, setBucketFilter] = useState<'All' | AgeingBucket>('All');
  const [riskFilter, setRiskFilter] = useState<'All' | RiskLevel>('All');
  const [query, setQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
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
    () => buildAgeingRows(scopedLoans, customers, asOfDate),
    [scopedLoans, customers, asOfDate],
  );

  const companyOptions = useMemo(
    () => [
      { value: '', label: 'All Companies (Consolidated)' },
      ...companies.map((c) => ({ value: c.id, label: `${c.shortCode} · ${c.name}` })),
    ],
    [companies],
  );

  const bucketOptions = useMemo(
    () => [
      { value: 'All', label: `All Buckets (${allRows.length})` },
      { value: '0-30', label: `0–30 Days (${allRows.filter((r) => r.bucket0_30 > 0).length})` },
      { value: '31-60', label: `31–60 Days (${allRows.filter((r) => r.bucket31_60 > 0).length})` },
      { value: '61-90', label: `61–90 Days (${allRows.filter((r) => r.bucket61_90 > 0).length})` },
      { value: '91-180', label: `91–180 Days (${allRows.filter((r) => r.bucket91_180 > 0).length})` },
      { value: '180+', label: `180+ Days (${allRows.filter((r) => r.bucket180plus > 0).length})` },
    ],
    [allRows],
  );

  const riskOptions = useMemo(
    () => [
      { value: 'All', label: `All Risk Levels (${allRows.length})` },
      { value: 'Critical', label: `Critical · 180+d (${allRows.filter((r) => r.risk === 'Critical').length})` },
      { value: 'High', label: `High · 91–180d (${allRows.filter((r) => r.risk === 'High').length})` },
      { value: 'Medium', label: `Medium · 61–90d (${allRows.filter((r) => r.risk === 'Medium').length})` },
      { value: 'Low', label: `Low · 1–60d (${allRows.filter((r) => r.risk === 'Low').length})` },
    ],
    [allRows],
  );

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((r) => {
      if (riskFilter !== 'All' && r.risk !== riskFilter) return false;
      if (bucketFilter === '0-30' && r.bucket0_30 <= 0) return false;
      if (bucketFilter === '31-60' && r.bucket31_60 <= 0) return false;
      if (bucketFilter === '61-90' && r.bucket61_90 <= 0) return false;
      if (bucketFilter === '91-180' && r.bucket91_180 <= 0) return false;
      if (bucketFilter === '180+' && r.bucket180plus <= 0) return false;
      if (!q) return true;
      return [r.customerName, r.customerId, r.codeNo, r.place, r.loanCodesLabel]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [allRows, bucketFilter, query, riskFilter]);

  const selectedCustomer = useMemo(
    () => (selectedCustomerId ? allRows.find((r) => r.customerId === selectedCustomerId) || null : null),
    [allRows, selectedCustomerId],
  );

  const summary = useMemo<BucketSummary>(
    () =>
      filteredRows.reduce(
        (acc, r) => ({
          total_b0: acc.total_b0 + r.bucket0_30,
          total_b31: acc.total_b31 + r.bucket31_60,
          total_b61: acc.total_b61 + r.bucket61_90,
          total_b91: acc.total_b91 + r.bucket91_180,
          total_b180: acc.total_b180 + r.bucket180plus,
          grand: acc.grand + r.totalOverdue,
          installments: acc.installments + r.overdueInstallments,
        }),
        { total_b0: 0, total_b31: 0, total_b61: 0, total_b91: 0, total_b180: 0, grand: 0, installments: 0 },
      ),
    [filteredRows],
  );

  const allVisibleSelected =
    filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.customerId));
  const selectedVisibleCount = useMemo(
    () => filteredRows.filter((r) => selectedIds.has(r.customerId)).length,
    [filteredRows, selectedIds],
  );
  const someVisibleSelected = selectedVisibleCount > 0 && !allVisibleSelected;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleRowSelection = (customerId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(customerId)) next.delete(customerId);
      else next.add(customerId);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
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
        ? filteredRows.filter((r) => selectedIds.has(r.customerId))
        : filteredRows,
    [filteredRows, selectedIds, selectedVisibleCount],
  );

  const exportSummary = useMemo<BucketSummary>(
    () =>
      exportRows.reduce(
        (acc, r) => ({
          total_b0: acc.total_b0 + r.bucket0_30,
          total_b31: acc.total_b31 + r.bucket31_60,
          total_b61: acc.total_b61 + r.bucket61_90,
          total_b91: acc.total_b91 + r.bucket91_180,
          total_b180: acc.total_b180 + r.bucket180plus,
          grand: acc.grand + r.totalOverdue,
          installments: acc.installments + r.overdueInstallments,
        }),
        { total_b0: 0, total_b31: 0, total_b61: 0, total_b91: 0, total_b180: 0, grand: 0, installments: 0 },
      ),
    [exportRows],
  );

  const shortAsOf = formatShortDate(asOfDate);
  const scopeLabel = selectedCompany ? `${selectedCompany.shortCode} · ${selectedCompany.name}` : 'All Companies';

  const resetFilters = () => {
    setAsOfDate(today);
    setBucketFilter('All');
    setRiskFilter('All');
    setQuery('');
    setSelectedIds(new Set());
    if (!partnerCompanyId) setSelectedCompanyId('');
  };

  const exportPdf = () => {
    if (!exportRows.length) {
      showToast('No overdue receivables', 'No overdue installments match current filters.', 'warning');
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
    doc.text(`${APP_BRAND} · TALLY AGEING REPORT`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text('OUTSTANDING RECEIVABLES AGEING', marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Scope: ${scopeLabel}  |  Accounts: ${exportRows.length} (${exportSummary.installments} Overdue Inst.)`, pw - marginX, 30, { align: 'right' });
    doc.text(`As of ${shortAsOf}`, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 8;
    const boxW = (contentWidth - gap * 5) / 6;
    const boxes = [
      { label: 'TOTAL OVERDUE', value: pdfMoney(exportSummary.grand), accent: [190, 18, 60] as [number, number, number] },
      { label: '0–30 DAYS', value: exportSummary.total_b0 > 0 ? pdfMoney(exportSummary.total_b0) : 'INR 0', accent: [180, 130, 40] as [number, number, number] },
      { label: '31–60 DAYS', value: exportSummary.total_b31 > 0 ? pdfMoney(exportSummary.total_b31) : 'INR 0', accent: [217, 119, 6] as [number, number, number] },
      { label: '61–90 DAYS', value: exportSummary.total_b61 > 0 ? pdfMoney(exportSummary.total_b61) : 'INR 0', accent: [220, 38, 38] as [number, number, number] },
      { label: '91–180 DAYS', value: exportSummary.total_b91 > 0 ? pdfMoney(exportSummary.total_b91) : 'INR 0', accent: [185, 28, 28] as [number, number, number] },
      { label: '180+ DAYS', value: exportSummary.total_b180 > 0 ? pdfMoney(exportSummary.total_b180) : 'INR 0', accent: [112, 26, 53] as [number, number, number] },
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
      doc.setFontSize(6.8);
      doc.setTextColor(100, 116, 139);
      doc.text(b.label, bx + 6, boxY + 14);
      doc.setFontSize(9);
      doc.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
      doc.text(b.value, bx + 6, boxY + 29);
    });

    autoTable(doc, {
      startY: boxY + 48,
      head: [[
        '#', 'Customer & Loans', 'Place', '0–30 Days', '31–60 Days', '61–90 Days', '91–180 Days', '180+ Days', 'Total Overdue', 'Max Late', 'Risk',
      ]],
      body: exportRows.map((r, i) => [
        String(i + 1),
        `${r.customerName}\n${r.codeNo} · Loans: ${r.loanCodesLabel}`,
        r.place || '—',
        pdfMoney(r.bucket0_30),
        pdfMoney(r.bucket31_60),
        pdfMoney(r.bucket61_90),
        pdfMoney(r.bucket91_180),
        pdfMoney(r.bucket180plus),
        pdfMoney(r.totalOverdue),
        `${r.maxDaysOverdue}d`,
        r.risk,
      ]),
      foot: [[
        '',
        `TOTAL · ${exportRows.length} accounts`,
        '',
        exportSummary.total_b0 > 0 ? pdfMoney(exportSummary.total_b0) : 'INR 0',
        exportSummary.total_b31 > 0 ? pdfMoney(exportSummary.total_b31) : 'INR 0',
        exportSummary.total_b61 > 0 ? pdfMoney(exportSummary.total_b61) : 'INR 0',
        exportSummary.total_b91 > 0 ? pdfMoney(exportSummary.total_b91) : 'INR 0',
        exportSummary.total_b180 > 0 ? pdfMoney(exportSummary.total_b180) : 'INR 0',
        pdfMoney(exportSummary.grand),
        '',
        '',
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.2,
        cellPadding: { top: 4, right: 4, bottom: 4, left: 4 },
        lineColor: [220, 211, 194],
        lineWidth: 0.45,
        textColor: [30, 41, 59],
        valign: 'middle',
      },
      headStyles: { fillColor: [112, 26, 53], textColor: [238, 216, 161], fontSize: 7.4, fontStyle: 'bold' },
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
        1: { cellWidth: 155 },
        2: { cellWidth: 58 },
        3: { cellWidth: 76, halign: 'right' },
        4: { cellWidth: 76, halign: 'right' },
        5: { cellWidth: 72, halign: 'right' },
        6: { cellWidth: 76, halign: 'right' },
        7: { cellWidth: 72, halign: 'right' },
        8: { cellWidth: 88, halign: 'right', fontStyle: 'bold', textColor: [190, 18, 60] },
        9: { cellWidth: 42, halign: 'center' },
        10: { cellWidth: 42, halign: 'center', fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · Ageing Report · As of ${shortAsOf} · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    const instRows = exportRows.flatMap((r) =>
      r.loanGroups.flatMap((g, gi) =>
        g.entries.map((e) => ({ r, g, gi, totalLoans: r.loanGroups.length, e })),
      ),
    );
    if (instRows.length > 0) {
      doc.addPage();
      doc.setFillColor(112, 26, 53);
      doc.rect(0, 0, pw, 50, 'F');
      doc.setFillColor(197, 160, 89);
      doc.rect(0, 48, pw, 2, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(255, 255, 255);
      doc.text('LOAN-WISE OVERDUE INSTALLMENT SCHEDULE', marginX, 31);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(248, 241, 224);
      doc.text(`${scopeLabel}  |  ${instRows.length} Overdue Installments  |  As of ${shortAsOf}`, pw - marginX, 31, { align: 'right' });

      autoTable(doc, {
        startY: 62,
        head: [[
          '#', 'Customer', 'Loan Code & Details', 'Inst.', 'Due Date', 'Follow-Up', 'Days Late', 'Bucket', 'Due Amt', 'Paid Amt', 'Overdue Bal.',
        ]],
        body: instRows.map(({ r, g, gi, totalLoans, e }, i) => [
          String(i + 1),
          `${r.customerName}\n${r.codeNo}`,
          `${g.codeNo} (Loan ${gi + 1}/${totalLoans})\nStart: ${formatShortDate(e.loanStartDate)}\n${formatSplitSharesText(e.splitShares, e.companySplit, true)}`,
          `#${e.seqNo}${e.rowType === 'PENALTY' ? '\nPENALTY' : ''}`,
          formatShortDate(e.dueDate),
          e.followUpDate ? formatShortDate(e.followUpDate) : '—',
          `${e.daysOverdue}d`,
          BUCKET_LABELS[e.bucket],
          pdfMoney(e.dueAmount),
          e.paidAmount > 0 ? pdfMoney(e.paidAmount) : 'INR 0',
          pdfMoney(e.overdueAmount),
        ]),
        foot: [[
          '',
          `TOTAL · ${instRows.length} Overdue Installments`,
          '',
          '',
          '',
          '',
          '',
          '',
          pdfMoney(instRows.reduce((s, x) => s + x.e.dueAmount, 0)),
          pdfMoney(instRows.reduce((s, x) => s + x.e.paidAmount, 0)),
          pdfMoney(exportSummary.grand),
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
        headStyles: { fillColor: [112, 26, 53], textColor: [238, 216, 161], fontSize: 7.4, fontStyle: 'bold' },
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
          1: { cellWidth: 118 },
          2: { cellWidth: 132 },
          3: { cellWidth: 42, halign: 'center' },
          4: { cellWidth: 62, halign: 'center' },
          5: { cellWidth: 62, halign: 'center' },
          6: { cellWidth: 44, halign: 'center' },
          7: { cellWidth: 64, halign: 'center' },
          8: { cellWidth: 78, halign: 'right' },
          9: { cellWidth: 74, halign: 'right', textColor: [4, 120, 87] },
          10: { cellWidth: 82, halign: 'right', textColor: [190, 18, 60], fontStyle: 'bold' },
        },
        margin: { left: marginX, right: marginX, bottom: 34 },
        didDrawPage: (data) => {
          doc.setFontSize(8);
          doc.setTextColor(120, 120, 120);
          doc.text(
            `${APP_BRAND} · Overdue Installment Breakdown · Page ${data.pageNumber}`,
            pw / 2,
            ph - 16,
            { align: 'center' },
          );
        },
      });
    }

    const slug = selectedVisibleCount > 0 ? `selected_${exportRows.length}` : safeFileName(asOfDate);
    doc.save(`ASR_AgeingReport_${slug}_${safeFileName(asOfDate)}.pdf`);
    showToast('Ageing Report PDF downloaded', `${exportRows.length} overdue accounts exported.`, 'success');
  };

  const exportExcel = () => {
    if (!exportRows.length) {
      showToast('No overdue receivables', 'No overdue installments match current filters.', 'warning');
      return;
    }
    const inrFmt = '"₹"#,##0;(-)"₹"#,##0;"0"';
    const sheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — OUTSTANDING RECEIVABLES AGEING`],
      [`As of: ${shortAsOf}`, '', `Scope: ${scopeLabel}`, '', `Accounts: ${exportRows.length}`, `Total Overdue (INR): ${exportSummary.grand}`],
      [],
      ['S.No', 'Customer Name', 'Code', 'Place', 'Loans Count', 'Loan Codes', 'Overdue Inst.', 'Max Days Late', '0–30 Days', '31–60 Days', '61–90 Days', '91–180 Days', '180+ Days', 'Total Overdue', 'Risk'],
    ];

    exportRows.forEach((r, i) => {
      sheetData.push([
        i + 1,
        r.customerName,
        r.codeNo,
        r.place || '—',
        r.loanCount,
        r.loanCodesLabel,
        r.overdueInstallments,
        r.maxDaysOverdue,
        r.bucket0_30,
        r.bucket31_60,
        r.bucket61_90,
        r.bucket91_180,
        r.bucket180plus,
        r.totalOverdue,
        r.risk,
      ]);
    });

    sheetData.push([
      '',
      `TOTAL · ${exportRows.length} accounts`,
      '',
      '',
      exportRows.reduce((s, r) => s + r.loanCount, 0),
      '',
      exportSummary.installments,
      '',
      exportSummary.total_b0,
      exportSummary.total_b31,
      exportSummary.total_b61,
      exportSummary.total_b91,
      exportSummary.total_b180,
      exportSummary.grand,
      '',
    ]);

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 7 }, { wch: 28 }, { wch: 13 }, { wch: 12 }, { wch: 11 }, { wch: 24 }, { wch: 12 }, { wch: 13 },
      { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 11 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 14 } }];
    for (let r = 4; r < sheetData.length; r++) {
      for (const c of [8, 9, 10, 11, 12, 13]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const detailData: Array<Array<string | number>> = [
      [`${APP_BRAND} — LOAN-WISE OVERDUE INSTALLMENT BREAKDOWN (${shortAsOf})`],
      [`Scope: ${scopeLabel}`, '', `Accounts: ${exportRows.length}`, `Installments: ${exportSummary.installments}`],
      [],
      ['S.No', 'Customer Name', 'Customer Code', 'Loan #', 'Loan Code', 'Loan Start Date', 'Company Split', 'Inst. #', 'Type', 'Due Date', 'Follow-Up Date', 'Days Late', 'Bucket', 'Status', 'Due Amt (INR)', 'Paid Amt (INR)', 'Overdue Balance (INR)'],
    ];

    let sno = 1;
    exportRows.forEach((row) => {
      row.loanGroups.forEach((g, gi) => {
        g.entries.forEach((e) => {
          detailData.push([
            sno++,
            row.customerName,
            row.codeNo,
            `Loan ${gi + 1} of ${row.loanGroups.length}`,
            g.codeNo,
            formatShortDate(e.loanStartDate),
            e.companySplit,
            e.seqNo,
            e.rowType,
            formatShortDate(e.dueDate),
            e.followUpDate ? formatShortDate(e.followUpDate) : '—',
            e.daysOverdue,
            BUCKET_LABELS[e.bucket],
            e.status,
            e.dueAmount,
            e.paidAmount,
            e.overdueAmount,
          ]);
        });
      });
    });

    detailData.push([
      '',
      `TOTAL · ${exportRows.length} accounts`,
      '',
      '',
      '',
      '',
      '',
      `${exportSummary.installments} Inst.`,
      '',
      '',
      '',
      '',
      '',
      '',
      exportRows.reduce((s, r) => s + r.entries.reduce((es, e) => es + e.dueAmount, 0), 0),
      exportRows.reduce((s, r) => s + r.entries.reduce((es, e) => es + e.paidAmount, 0), 0),
      exportSummary.grand,
    ]);

    const wsDetails = XLSX.utils.aoa_to_sheet(detailData);
    wsDetails['!cols'] = [
      { wch: 7 }, { wch: 26 }, { wch: 14 }, { wch: 14 }, { wch: 13 }, { wch: 14 }, { wch: 22 }, { wch: 8 },
      { wch: 10 }, { wch: 13 }, { wch: 14 }, { wch: 10 }, { wch: 12 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 18 },
    ];
    wsDetails['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 16 } }];
    for (let r = 4; r < detailData.length; r++) {
      for (const c of [14, 15, 16]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (wsDetails[ref] && typeof wsDetails[ref].v === 'number') {
          wsDetails[ref].z = inrFmt;
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ageing Summary');
    XLSX.utils.book_append_sheet(wb, wsDetails, 'Overdue Installments');
    const slug = selectedVisibleCount > 0 ? `selected_${exportRows.length}` : safeFileName(asOfDate);
    XLSX.writeFile(wb, `ASR_AgeingReport_${slug}_${safeFileName(asOfDate)}.xlsx`);
    showToast('Ageing Report Excel downloaded', `${exportRows.length} overdue accounts exported.`, 'success');
  };

  const exportCustomerPdf = (row: AgeingRow) => {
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
    doc.text(`${APP_BRAND} · CUSTOMER OVERDUE STATEMENT`, marginX, 22);

    doc.setFontSize(16);
    doc.setTextColor(255, 255, 255);
    doc.text(`${row.customerName} (${row.codeNo})`, marginX, 44);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(248, 241, 224);
    doc.text(`Place: ${row.place || '—'}  |  Risk: ${row.risk}  |  Max Late: ${row.maxDaysOverdue}d`, pw - marginX, 30, { align: 'right' });
    doc.text(`As of ${shortAsOf}`, pw - marginX, 45, { align: 'right' });

    const boxY = 74;
    const gap = 10;
    const boxW = (contentWidth - gap * 3) / 4;
    const boxes = [
      { label: 'TOTAL OVERDUE', value: pdfMoney(row.totalOverdue), accent: [190, 18, 60] as [number, number, number] },
      { label: 'OVERDUE LOANS & INST.', value: `${row.loanCount} Loans · ${row.overdueInstallments} Inst.`, accent: [112, 26, 53] as [number, number, number] },
      { label: 'MAX DAYS OVERDUE', value: `${row.maxDaysOverdue} Days`, accent: [180, 130, 40] as [number, number, number] },
      { label: 'RISK LEVEL', value: row.risk.toUpperCase(), accent: [2, 132, 199] as [number, number, number] },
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

    const flatBody = row.loanGroups.flatMap((g, gi) =>
      g.entries.map((e, ei) => ({ g, gi, ei, e })),
    );

    autoTable(doc, {
      startY: boxY + 48,
      head: [[
        '#', 'Loan Code & Info', 'Company Split', 'Inst.', 'Due Date', 'Follow-Up', 'Days Late', 'Bucket', 'Due Amt', 'Paid Amt', 'Overdue Bal.',
      ]],
      body: flatBody.map(({ g, gi, e }, i) => [
        String(i + 1),
        `${g.codeNo} (Loan ${gi + 1}/${row.loanGroups.length})\nStart: ${formatShortDate(g.loanStartDate)}`,
        formatSplitSharesText(e.splitShares, g.companySplit, true),
        `#${e.seqNo}${e.rowType === 'PENALTY' ? '\nPENALTY' : ''}`,
        formatShortDate(e.dueDate),
        e.followUpDate ? formatShortDate(e.followUpDate) : '—',
        `${e.daysOverdue}d`,
        BUCKET_LABELS[e.bucket],
        pdfMoney(e.dueAmount),
        e.paidAmount > 0 ? pdfMoney(e.paidAmount) : 'INR 0',
        pdfMoney(e.overdueAmount),
      ]),
      foot: [[
        '',
        `TOTAL · ${row.loanCount} Loans · ${row.overdueInstallments} Overdue`,
        '',
        '',
        '',
        '',
        '',
        '',
        pdfMoney(row.entries.reduce((s, e) => s + e.dueAmount, 0)),
        pdfMoney(row.entries.reduce((s, e) => s + e.paidAmount, 0)),
        pdfMoney(row.totalOverdue),
      ]],
      showFoot: 'lastPage',
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7.4,
        cellPadding: { top: 4, right: 4, bottom: 4, left: 4 },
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
        0: { cellWidth: 24, halign: 'center' },
        1: { cellWidth: 112, fontStyle: 'bold' },
        2: { cellWidth: 118 },
        3: { cellWidth: 44, halign: 'center' },
        4: { cellWidth: 64, halign: 'center' },
        5: { cellWidth: 64, halign: 'center' },
        6: { cellWidth: 48, halign: 'center' },
        7: { cellWidth: 66, halign: 'center' },
        8: { cellWidth: 80, halign: 'right' },
        9: { cellWidth: 76, halign: 'right', textColor: [4, 120, 87] },
        10: { cellWidth: 86, halign: 'right', textColor: [190, 18, 60], fontStyle: 'bold' },
      },
      margin: { left: marginX, right: marginX, bottom: 34 },
      didDrawPage: (data) => {
        doc.setFontSize(8);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `${APP_BRAND} · ${row.customerName} Overdue Ageing · Page ${data.pageNumber}`,
          pw / 2,
          ph - 16,
          { align: 'center' },
        );
      },
    });

    doc.save(`ASR_Ageing_${safeFileName(row.customerName)}_${safeFileName(asOfDate)}.pdf`);
    showToast('Customer Ageing PDF downloaded', `${row.customerName} (${row.overdueInstallments} inst.) exported.`, 'success');
  };

  const exportCustomerExcel = (row: AgeingRow) => {
    const inrFmt = '"₹"#,##0;(-)"₹"#,##0;"0"';
    const sheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — CUSTOMER OVERDUE AGEING STATEMENT`],
      [`Customer: ${row.customerName}`, `Code: ${row.codeNo}`, `Place: ${row.place || '—'}`, `As of: ${shortAsOf}`, `Loans: ${row.loanCount}`, `Risk: ${row.risk}`],
      [],
      ['S.No', 'Loan #', 'Loan Code', 'Start Date', 'Company Split', 'Inst. #', 'Type', 'Due Date', 'Follow-Up Date', 'Days Late', 'Bucket', 'Status', 'Due Amt (INR)', 'Paid Amt (INR)', 'Overdue Balance (INR)'],
    ];

    let idx = 1;
    row.loanGroups.forEach((g, gi) => {
      g.entries.forEach((e) => {
        sheetData.push([
          idx++,
          `Loan ${gi + 1} of ${row.loanGroups.length}`,
          g.codeNo,
          formatShortDate(g.loanStartDate),
          e.companySplit,
          e.seqNo,
          e.rowType,
          formatShortDate(e.dueDate),
          e.followUpDate ? formatShortDate(e.followUpDate) : '—',
          e.daysOverdue,
          BUCKET_LABELS[e.bucket],
          e.status,
          e.dueAmount,
          e.paidAmount,
          e.overdueAmount,
        ]);
      });
    });

    sheetData.push([
      '',
      `TOTAL · ${row.loanCount} Loans`,
      '',
      '',
      '',
      `${row.overdueInstallments} Inst.`,
      '',
      '',
      '',
      row.maxDaysOverdue,
      '',
      '',
      row.entries.reduce((s, e) => s + e.dueAmount, 0),
      row.entries.reduce((s, e) => s + e.paidAmount, 0),
      row.totalOverdue,
    ]);

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    ws['!cols'] = [
      { wch: 7 }, { wch: 15 }, { wch: 13 }, { wch: 13 }, { wch: 24 }, { wch: 9 }, { wch: 10 }, { wch: 14 },
      { wch: 14 }, { wch: 10 }, { wch: 13 }, { wch: 11 }, { wch: 16 }, { wch: 16 }, { wch: 19 },
    ];
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 14 } }];
    for (let r = 4; r < sheetData.length; r++) {
      for (const c of [12, 13, 14]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref] && typeof ws[ref].v === 'number') {
          ws[ref].z = inrFmt;
        }
      }
    }

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Overdue Breakdown');
    XLSX.writeFile(wb, `ASR_Ageing_${safeFileName(row.customerName)}_${safeFileName(asOfDate)}.xlsx`);
    showToast('Customer Ageing Excel downloaded', `${row.customerName} (${row.overdueInstallments} inst.) exported.`, 'success');
  };

  return (
    <div className="space-y-4 pb-8">
      {/* Executive Hero Card */}
      <section className={`${styles.reportsHeroCard} rounded-2xl p-4 sm:p-6`}>
        <div className={styles.headerAccentBar} />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`${styles.reportsHeroIcon} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059] font-mono">
                Tally — Outstanding Receivables
              </p>
              <div className="mt-0.5 flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-serif">
                  Ageing Report
                </h1>
                <span className="rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 px-2 py-0.5 text-[10.5px] font-mono font-bold text-[#C5A059] whitespace-nowrap">
                  {filteredRows.length} Accounts · {summary.installments} Overdue
                </span>
                <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10.5px] font-mono font-bold text-rose-400 whitespace-nowrap">
                  <Calendar className="h-3 w-3 shrink-0" /> As of {shortAsOf}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap shrink-0">
            <button
              type="button"
              onClick={exportPdf}
              disabled={!filteredRows.length}
              className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileText className="h-4 w-4 text-rose-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export PDF (${selectedVisibleCount})` : 'Export PDF'}</span>
            </button>
            <button
              type="button"
              onClick={exportExcel}
              disabled={!filteredRows.length}
              className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{selectedVisibleCount > 0 ? `Export Excel (${selectedVisibleCount})` : 'Export Excel'}</span>
            </button>
          </div>
        </div>

        {/* 6 Ageing Bucket KPI Cards */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[var(--border)] pt-4 sm:grid-cols-3 lg:grid-cols-6">
          <SumCard label="Total Overdue" value={formatINR(summary.grand)} tone="maroon" />
          <SumCard label="0 – 30 Days" value={formatINR(summary.total_b0)} tone="amber" />
          <SumCard label="31 – 60 Days" value={formatINR(summary.total_b31)} tone="blue" />
          <SumCard label="61 – 90 Days" value={formatINR(summary.total_b61)} tone="rose" />
          <SumCard label="91 – 180 Days" value={formatINR(summary.total_b91)} tone="rose" />
          <SumCard label="180+ Days" value={formatINR(summary.total_b180)} tone="rose" />
        </div>
      </section>

      {/* Filters Toolbar */}
      <section className={`${styles.reportsSurface} rounded-2xl p-3.5 sm:p-4 space-y-3`}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <div className="min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              As of Date
            </span>
            <div className="mt-1">
              <DatePicker
                value={asOfDate}
                onChange={(d) => {
                  setAsOfDate(d);
                  setSelectedIds(new Set());
                }}
                size="sm"
                buttonClassName="w-full h-10 rounded-xl"
              />
            </div>
          </div>

          <div className="min-w-0 lg:col-span-1">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Search
            </span>
            <div className="relative mt-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Customer, loan code, place…"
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
                options={companyOptions}
                onChange={setSelectedCompanyId}
                size="sm"
                buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
                menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                aria-label="Filter Ageing Report by company"
              />
            </div>
          )}

          <div className="min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Ageing Bucket
            </span>
            <CustomSelect
              value={bucketFilter}
              options={bucketOptions}
              onChange={(v) => setBucketFilter(v as 'All' | AgeingBucket)}
              size="sm"
              buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
              menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
              aria-label="Filter by ageing bucket"
            />
          </div>

          <div className="min-w-0">
            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400">
              Risk Level
            </span>
            <CustomSelect
              value={riskFilter}
              options={riskOptions}
              onChange={(v) => setRiskFilter(v as 'All' | RiskLevel)}
              size="sm"
              buttonClassName="mt-1 w-full h-10 rounded-xl px-3 text-xs font-bold"
              menuClassName="min-w-full max-h-52 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
              aria-label="Filter by risk level"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500 border-t border-[var(--border)] pt-2.5">
          <span>
            {isLoading
              ? 'Syncing overdue installments…'
              : `Showing ${filteredRows.length} of ${allRows.length} overdue accounts · ${scopeLabel} · As of ${shortAsOf}`}
          </span>
          <div className="flex items-center gap-2">
            {selectedVisibleCount > 0 && (
              <span className="font-bold text-[#C5A059] px-2 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/30">
                {selectedVisibleCount} selected for export
              </span>
            )}
            {(query || bucketFilter !== 'All' || riskFilter !== 'All' || selectedCompanyId || asOfDate !== today || selectedVisibleCount > 0) && (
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

      {/* Overdue Receivables Box-Grid Table */}
      <section className={`${styles.reportsSurface} overflow-hidden rounded-2xl`}>
        <div className={`${styles.reportNavHeader} px-4 py-3 sm:px-5 space-y-1`}>
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 font-serif min-w-0">
              <AlertTriangle className="h-4 w-4 text-[#C5A059] shrink-0" />
              <span className="truncate sm:whitespace-normal">Overdue Receivables — {shortAsOf}</span>
            </h2>
            <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#C5A059] whitespace-nowrap shrink-0">
              {filteredRows.length} accounts
            </span>
          </div>
          <p className="text-[11px] text-slate-500">
            Tick accounts to export selected rows, or click any row to inspect loan-by-loan overdue installments.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className={`${styles.excelTable} min-w-[980px] xl:min-w-full xl:table-fixed text-xs`}>
            <thead>
              <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    aria-label="Select all visible overdue accounts"
                    checked={allVisibleSelected}
                    onChange={toggleAllVisible}
                    className={styles.excelCheckbox}
                  />
                </th>
                <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>#</th>
                <th className={`${styles.excelTh} min-w-[195px] xl:w-[21%] text-left`}>Customer &amp; Loans</th>
                <th className={`${styles.excelTh} min-w-[80px] xl:w-[8%] text-left`}>Place</th>
                <th className={`${styles.excelTh} min-w-[96px] xl:w-[10%] text-right`}>0–30 Days</th>
                <th className={`${styles.excelTh} min-w-[96px] xl:w-[10%] text-right`}>31–60 Days</th>
                <th className={`${styles.excelTh} min-w-[92px] xl:w-[9%] text-right`}>61–90 Days</th>
                <th className={`${styles.excelTh} min-w-[96px] xl:w-[10%] text-right`}>91–180 Days</th>
                <th className={`${styles.excelTh} min-w-[90px] xl:w-[8%] text-right`}>180+ Days</th>
                <th className={`${styles.excelTh} min-w-[112px] xl:w-[10%] text-right`}>Total Overdue</th>
                <th className={`${styles.excelTh} w-[74px] xl:w-[6%] text-center`}>Risk</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-6 py-16 text-center text-sm text-slate-500">
                    {isLoading
                      ? 'Calculating overdue ageing…'
                      : 'No overdue receivables found for selected filters.'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((r) => {
                  const isChecked = selectedIds.has(r.customerId);
                  return (
                    <tr
                      key={r.customerId}
                      onClick={() => setSelectedCustomerId(r.customerId)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedCustomerId(r.customerId);
                        }
                      }}
                      title={`Click to view ${r.loanCount} overdue loan${r.loanCount === 1 ? '' : 's'} for ${r.customerName}`}
                      className={`${styles.excelRow} cursor-pointer group ${isChecked ? 'bg-[#C5A059]/8' : ''}`}
                    >
                      <td
                        className={`${styles.excelTd} text-center`}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.customerName}`}
                          checked={isChecked}
                          onChange={() => toggleRowSelection(r.customerId)}
                          className={styles.excelCheckbox}
                        />
                      </td>
                      <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>
                        {r.sNo}
                      </td>
                      <td className={styles.excelTd}>
                        <span className="block whitespace-normal break-words text-xs font-bold text-[#701A35] group-hover:text-[#C5A059] transition-colors leading-snug">
                          {r.customerName}
                        </span>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/25 leading-none">
                            {r.codeNo}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {r.loanCount} {r.loanCount === 1 ? 'Loan' : 'Loans'} · {r.overdueInstallments} Inst. · {r.maxDaysOverdue}d
                          </span>
                        </div>
                        <span className="mt-0.5 block font-mono text-[9.5px] text-slate-400 whitespace-normal break-words">
                          Loans: {r.loanCodesLabel}
                        </span>
                      </td>
                      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[11px] text-slate-600`}>
                        {r.place || '—'}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums`}>
                        {r.bucket0_30 > 0 ? <span className="font-semibold text-amber-500">{formatINR(r.bucket0_30)}</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums`}>
                        {r.bucket31_60 > 0 ? <span className="font-semibold text-sky-500">{formatINR(r.bucket31_60)}</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums`}>
                        {r.bucket61_90 > 0 ? <span className="font-semibold text-orange-500">{formatINR(r.bucket61_90)}</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums`}>
                        {r.bucket91_180 > 0 ? <span className="font-bold text-rose-400">{formatINR(r.bucket91_180)}</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono text-[11px] whitespace-nowrap tabular-nums`}>
                        {r.bucket180plus > 0 ? <span className="font-bold text-rose-500">{formatINR(r.bucket180plus)}</span> : <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`${styles.excelTd} text-right font-mono font-bold text-rose-500 whitespace-nowrap tabular-nums`}>
                        {formatINR(r.totalOverdue)}
                      </td>
                      <td className={`${styles.excelTd} text-center`}>
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[9.5px] font-mono font-bold leading-none ${RISK_STYLES[r.risk]}`}>
                          {r.risk}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {filteredRows.length > 0 && (
              <tfoot>
                <tr className={`${styles.excelFooterRow} text-xs`}>
                  <td className={styles.excelTd} />
                  <td className={styles.excelTd} />
                  <td className={styles.excelTd} colSpan={2}>
                    TOTAL · {filteredRows.length} accounts ({summary.installments} inst.)
                  </td>
                  <td className={`${styles.excelTd} text-right font-mono text-amber-500 whitespace-nowrap`}>{formatINR(summary.total_b0)}</td>
                  <td className={`${styles.excelTd} text-right font-mono text-sky-500 whitespace-nowrap`}>{formatINR(summary.total_b31)}</td>
                  <td className={`${styles.excelTd} text-right font-mono text-orange-500 whitespace-nowrap`}>{formatINR(summary.total_b61)}</td>
                  <td className={`${styles.excelTd} text-right font-mono text-rose-400 whitespace-nowrap`}>{formatINR(summary.total_b91)}</td>
                  <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>{formatINR(summary.total_b180)}</td>
                  <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>{formatINR(summary.grand)}</td>
                  <td className={styles.excelTd} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Customer Overdue Loan-Grouped Modal */}
      {selectedCustomer && (
        <ModalFrame
          onClose={() => setSelectedCustomerId(null)}
          aria-label={`Overdue breakdown for ${selectedCustomer.customerName}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs"
        >
          <div className={`${styles.reportsSurface} relative w-full max-w-5xl max-h-[92vh] overflow-hidden rounded-2xl border border-[#C5A059]/35 shadow-2xl flex flex-col`}>
            <div className={styles.headerAccentBar} />

            {/* Modal Header */}
            <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3.5 sm:px-6">
              <div className="flex items-start gap-3 min-w-0 pr-9 sm:pr-0">
                <div className={`${styles.reportsHeroIcon} w-9 h-9 rounded-xl flex items-center justify-center shrink-0`}>
                  <Layers className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
                    Loan-Wise Overdue Breakdown
                  </p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <h2 className="text-base sm:text-lg font-bold text-slate-950 font-serif break-words">
                      {selectedCustomer.customerName}
                    </h2>
                    <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-700 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap">
                      {selectedCustomer.codeNo}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-mono font-bold ${RISK_STYLES[selectedCustomer.risk]}`}>
                      {selectedCustomer.risk} Risk
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-mono text-slate-500 break-words">
                    Place: {selectedCustomer.place || '—'} · {scopeLabel} · As of {shortAsOf}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCustomerId(null)}
                aria-label="Close overdue breakdown popup"
                className="sm:hidden absolute top-3.5 right-3.5 rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>

              <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => exportCustomerPdf(selectedCustomer)}
                  className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer`}
                >
                  <FileText className="h-4 w-4 text-rose-500 shrink-0" />
                  <span>Export PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => exportCustomerExcel(selectedCustomer)}
                  className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 sm:px-4 sm:py-2.5 text-xs font-extrabold cursor-pointer`}
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-500 shrink-0" />
                  <span>Export Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  aria-label="Close overdue breakdown popup"
                  className="hidden sm:inline-flex rounded-xl p-2 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0 ml-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
              <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <SumCard
                  label="Loans Overdue"
                  value={`${selectedCustomer.loanCount} Loan${selectedCustomer.loanCount === 1 ? '' : 's'}`}
                  subtitle={`${selectedCustomer.overdueInstallments} Overdue Inst.`}
                  tone="amber"
                />
                <SumCard
                  label="Max Days Late"
                  value={`${selectedCustomer.maxDaysOverdue} Days`}
                  subtitle={BUCKET_LABELS[getBucket(selectedCustomer.maxDaysOverdue)]}
                  tone="blue"
                />
                <SumCard
                  label="Paid (Partial)"
                  value={formatINR(selectedCustomer.entries.reduce((s, e) => s + e.paidAmount, 0))}
                  tone="emerald"
                />
                <SumCard
                  label="Total Overdue Bal."
                  value={formatINR(selectedCustomer.totalOverdue)}
                  tone="rose"
                />
              </div>

              {/* Loan-by-Loan Grouped Tables */}
              <div className="space-y-3.5">
                {selectedCustomer.loanGroups.map((group, gi) => (
                  <div key={group.loanId} className={`${styles.boxGridContainer} overflow-hidden rounded-xl`}>
                    {/* Clear Human-Readable Loan Banner */}
                    <div className={`${styles.reportNavHeader} flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5`}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-[#701A35] border border-[#C5A059]/40 px-2 py-0.5 font-mono text-[10.5px] font-extrabold text-[#EED8A1]">
                          Loan {gi + 1} of {selectedCustomer.loanGroups.length}
                        </span>
                        <span className="font-mono text-xs sm:text-sm font-extrabold text-[#C5A059]">
                          Code: {group.codeNo}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">
                          Started {formatShortDate(group.loanStartDate)}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                        <span className="text-slate-500">
                          Loan Amt: <strong className="text-slate-700">{formatINR(group.loanTotal)}</strong>
                        </span>
                        <span className="text-rose-500 font-bold">
                          Overdue: {formatINR(group.totalOverdue)}
                        </span>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className={`${styles.excelTable} min-w-[860px] w-full text-xs`}>
                        <thead>
                          <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.07em]`}>
                            <th className={`${styles.excelTh} w-[38px] text-center`}>#</th>
                            <th className={`${styles.excelTh} min-w-[112px] text-left`}>Installment</th>
                            <th className={`${styles.excelTh} min-w-[175px] text-left`}>Company Split</th>
                            <th className={`${styles.excelTh} min-w-[92px] text-center`}>Due Date</th>
                            <th className={`${styles.excelTh} min-w-[92px] text-center`}>Follow-Up</th>
                            <th className={`${styles.excelTh} w-[72px] text-center`}>Days Late</th>
                            <th className={`${styles.excelTh} min-w-[88px] text-center`}>Bucket</th>
                            <th className={`${styles.excelTh} min-w-[94px] text-right`}>Due Amt</th>
                            <th className={`${styles.excelTh} min-w-[88px] text-right`}>Paid Amt</th>
                            <th className={`${styles.excelTh} min-w-[102px] text-right`}>Overdue Bal.</th>
                          </tr>
                        </thead>
                        <tbody>
                          {group.entries.map((entry, idx) => (
                            <tr key={entry.id} className={styles.excelRow}>
                              <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>
                                {idx + 1}
                              </td>
                              <td className={styles.excelTd}>
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-xs text-slate-800">
                                    EMI #{entry.seqNo}
                                  </span>
                                  {entry.rowType === 'PENALTY' && (
                                    <span className="rounded bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-mono font-bold text-rose-400 border border-rose-500/30 leading-none">
                                      PENALTY
                                    </span>
                                  )}
                                  <span className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold leading-none ${
                                    entry.status === 'Partial'
                                      ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                                      : 'bg-rose-500/12 text-rose-400 border border-rose-500/25'
                                  }`}>
                                    {entry.status}
                                  </span>
                                </div>
                              </td>
                              <td className={styles.excelTd}>
                                {entry.splitShares.length > 0 ? (
                                  <div className="space-y-1">
                                    {entry.splitShares.map((share, sIdx) => (
                                      <div
                                        key={`${share.code}-${sIdx}`}
                                        className="flex items-center justify-between gap-2 rounded-md border border-[#C5A059]/25 bg-[#C5A059]/8 px-2 py-0.5 font-mono text-[10.5px]"
                                      >
                                        <span className="font-bold text-[#C5A059] whitespace-nowrap">
                                          {share.code} · {share.percent}%
                                        </span>
                                        <span className="font-bold text-slate-700 whitespace-nowrap tabular-nums">
                                          {formatINR(share.amount)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span className="font-mono text-[11px] text-slate-500">{entry.companySplit}</span>
                                )}
                              </td>
                              <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-600 whitespace-nowrap`}>
                                {formatShortDate(entry.dueDate)}
                              </td>
                              <td className={`${styles.excelTd} text-center font-mono text-[11px] whitespace-nowrap`}>
                                {entry.followUpDate ? (
                                  <span className="text-[#C5A059] font-semibold">{formatShortDate(entry.followUpDate)}</span>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className={`${styles.excelTd} text-center font-mono text-[11px] font-bold text-rose-400 whitespace-nowrap`}>
                                {entry.daysOverdue}d
                              </td>
                              <td className={`${styles.excelTd} text-center font-mono text-[10.5px] font-bold text-slate-600 whitespace-nowrap`}>
                                {BUCKET_LABELS[entry.bucket]}
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono text-[11px] text-slate-700 whitespace-nowrap tabular-nums`}>
                                {formatINR(entry.dueAmount)}
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono text-[11px] text-emerald-600 whitespace-nowrap tabular-nums`}>
                                {entry.paidAmount > 0 ? formatINR(entry.paidAmount) : '—'}
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono font-bold text-rose-500 whitespace-nowrap tabular-nums`}>
                                {formatINR(entry.overdueAmount)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        {group.entries.length > 1 && (
                          <tfoot>
                            <tr className={`${styles.excelFooterRow} text-xs`}>
                              <td className={styles.excelTd} />
                              <td className={styles.excelTd} colSpan={6}>
                                SUBTOTAL · {group.codeNo} ({group.entries.length} Inst.)
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>
                                {formatINR(group.totalDue)}
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>
                                {formatINR(group.totalPaid)}
                              </td>
                              <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>
                                {formatINR(group.totalOverdue)}
                              </td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </div>
                ))}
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
