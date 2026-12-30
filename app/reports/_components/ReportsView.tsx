'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  AlertOctagon,
  AlertTriangle,
  Banknote,
  Building2,
  BarChart3,
  BookOpen,
  Calculator,
  ChevronRight,
  FileBarChart,
  Layers,
  FileSpreadsheet,
  FileText,
  Filter,
  Landmark,
  MapPin,
  Scale,
  Search,
  ShieldCheck,
  TrendingUp,
  User,
  X,
} from 'lucide-react';
import type jsPDF from 'jspdf';
import { useApp } from '@/lib/store';
import { Customer, Installment, Loan } from '@/lib/types';
import { formatINR } from '@/lib/utils/formatCurrency';
import { CompanySplitBadge } from '@/components/ui/CompanySplitBadge';
import { DateRangePicker } from '@/components/ui/DateRangePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ModalFrame } from '@/components/ui/ModalFrame';
import {
  getInstallmentPaidAmount,
  isPaidStatus as isPaid,
  isPartialStatus,
} from '@/lib/utils/statusMapping';
import styles from './ReportsView.module.css';

const reportLoading = () => <div className="rounded-2xl border border-slate-200/10 bg-slate-900/30 p-6 text-sm text-slate-400">Loading report…</div>;
const TrialBalance = dynamic(() => import('./TrialBalance').then((module) => module.TrialBalance), { loading: reportLoading });
const DayBook = dynamic(() => import('./DayBook').then((module) => module.DayBook), { loading: reportLoading });
const AgeingReport = dynamic(() => import('./AgeingReport').then((module) => module.AgeingReport), { loading: reportLoading });
const MonthlyCollectionSummary = dynamic(() => import('./MonthlyCollectionSummary').then((module) => module.MonthlyCollectionSummary), { loading: reportLoading });
const AccountStatement = dynamic(() => import('./AccountStatement').then((module) => module.AccountStatement), { loading: reportLoading });
const PortfolioPnL = dynamic(() => import('./PortfolioPnL').then((module) => module.PortfolioPnL), { loading: reportLoading });
const CashReceiptBook = dynamic(() => import('./CashReceiptBook').then((module) => module.CashReceiptBook), { loading: reportLoading });
const LoanLedger = dynamic(() => import('./LoanLedger').then((module) => module.LoanLedger), { loading: reportLoading });
const BounceReturnRegister = dynamic(() => import('./BounceReturnRegister').then((module) => module.BounceReturnRegister), { loading: reportLoading });
const AreaWiseReport = dynamic(() => import('./AreaWiseReport').then((module) => module.AreaWiseReport), { loading: reportLoading });
const ForeclosureStatement = dynamic(() => import('./ForeclosureStatement').then((module) => module.ForeclosureStatement), { loading: reportLoading });
const CompanySyndicationReport = dynamic(() => import('./CompanySyndicationReport').then((module) => module.CompanySyndicationReport), { loading: reportLoading });
const BalanceSheet = dynamic(() => import('./BalanceSheet').then((module) => module.BalanceSheet), { loading: reportLoading });
const JournalBook = dynamic(() => import('./JournalBook').then((module) => module.JournalBook), { loading: reportLoading });

interface LedgerRow {
  id: string;
  customerId: string;
  customerName: string;
  dueDate: string;
  receivedDate: string;
  followUpDate: string;
  date: string;
  loanId: string;
  codeNo: string;
  sequence: number;
  amountDue: number;
  amountPaid: number;
  balance: number;
  status: string;
  reference: string;
  companySplitsLabel: string;
  depositName: string;
  remarks: string;
}

interface CustomerLoanSplitSummary {
  loanId: string;
  codeNo: string;
  startDate: string;
  frequency: string;
  status: string;
  principal: number;
  collected: number;
  balance: number;
  splits: {
    companyId: string;
    companyCode: string;
    companyName?: string;
    splitPercent: number;
    splitAmount: number;
    isOutsideParty?: boolean;
  }[];
  splitsLabel: string;
}

interface CustomerReport {
  id: string;
  codeNo: string;
  name: string;
  place: string;
  phone: string;
  address: string;
  aadhaarNumber: string;
  panNumber: string;
  bankAccountName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNumber: string;
  ifscCode: string;
  micrCode: string;
  upiId: string;
  notes: string;
  principal: number;
  collected: number;
  balance: number;
  profileClosingBalance: number;
  loanCount: number;
  loansSummary: CustomerLoanSplitSummary[];
  companySplitsLabel: string;
  transactions: LedgerRow[];
  status: string;
}

interface LedgerEntry extends LedgerRow {
  runningBalance: number;
}

const formatCustomerPhone = (c?: Customer) =>
  [c?.phoneCountryCode, c?.phone].filter(Boolean).join(' ').trim();

const dateKey = (value: string) => String(value || '').slice(0, 10);
const formatDate = (value: string) => {
  if (!value) return '—';
  const date = new Date(`${dateKey(value)}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};
const formatMonth = (value: string) => {
  const date = new Date(`${value}-01T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
};
const pdfMoney = (value: number) => `INR ${Number(value || 0).toLocaleString('en-IN')}`;
const safeFileName = (value: string) => value.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'report';

function formatLoanSplitsLabel(loan?: Loan, amountBasis?: number, inst?: Installment): string {
  const instSplits = inst?.companySplits
    ? Object.entries(inst.companySplits).filter(([, v]) => Number(v) > 0)
    : [];
  if (instSplits.length > 0) {
    const total = instSplits.reduce((s, [, v]) => s + Number(v || 0), 0);
    return instSplits
      .map(([code, val]) => {
        const amt = Number(val || 0);
        const pct = total > 0 ? (amt / total) * 100 : 0;
        return `${code} ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}% (${formatINR(amt)})`;
      })
      .join(' · ');
  }
  const activeSplits = (loan?.splits || []).filter(
    (s) => Number(s.splitPercent) > 0 || Number(s.splitAmount) > 0
  );
  if (activeSplits.length === 0) return '—';
  const basis = amountBasis !== undefined ? amountBasis : Number(loan?.totalAmount || 0);
  return activeSplits
    .map((s) => {
      const pct = Number(s.splitPercent || 0);
      const amt = amountBasis !== undefined
        ? Math.round((basis * pct) / 100)
        : Number(s.splitAmount || 0);
      return `${s.companyCode} ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}% (${formatINR(amt)})`;
    })
    .join(' · ');
}

function getCompanyScopedRowAmounts(
  loan: Loan,
  amountDue: number,
  amountPaid: number,
  companyFilter: string,
  installment?: Installment
): { amountDue: number; amountPaid: number; balance: number; companySplitsLabel: string } | null {
  if (!companyFilter || companyFilter === 'ALL') {
    return {
      amountDue,
      amountPaid,
      balance: Math.max(0, amountDue - amountPaid),
      companySplitsLabel: formatLoanSplitsLabel(loan, amountDue, installment),
    };
  }

  const target = companyFilter.trim().toUpperCase();
  const instSplits = installment?.companySplits
    ? Object.entries(installment.companySplits).filter(([, v]) => Number(v) > 0)
    : [];

  if (instSplits.length > 0) {
    const matched = instSplits.find(([code]) => code.trim().toUpperCase() === target);
    if (!matched) return null;
    const shareDue = Math.round(Number(matched[1] || 0));
    if (shareDue <= 0) return null;
    const sharePaid = amountDue > 0 ? Math.min(shareDue, Math.round((amountPaid * shareDue) / amountDue)) : 0;
    const instTotal = instSplits.reduce((s, [, v]) => s + Number(v || 0), 0);
    const pct = instTotal > 0 ? (shareDue / instTotal) * 100 : 0;
    return {
      amountDue: shareDue,
      amountPaid: sharePaid,
      balance: Math.max(0, shareDue - sharePaid),
      companySplitsLabel: `${matched[0]} ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}% (${formatINR(shareDue)})`,
    };
  }

  const loanSplit = (loan.splits || []).find(
    (s) =>
      String(s.companyCode || s.companyName || '').trim().toUpperCase() === target &&
      (Number(s.splitPercent) > 0 || Number(s.splitAmount) > 0)
  );
  if (!loanSplit) return null;

  const loanTotal = Number(loan.totalAmount || 0);
  const ratio =
    Number(loanSplit.splitPercent || 0) > 0
      ? Number(loanSplit.splitPercent) / 100
      : loanTotal > 0
        ? Number(loanSplit.splitAmount || 0) / loanTotal
        : 0;
  if (ratio <= 0) return null;

  const shareDue = Math.round(amountDue * ratio);
  const sharePaid = Math.min(shareDue, Math.round(amountPaid * ratio));
  const pct = ratio * 100;
  const code = (loanSplit.companyCode || loanSplit.companyName || target).trim();
  return {
    amountDue: shareDue,
    amountPaid: sharePaid,
    balance: Math.max(0, shareDue - sharePaid),
    companySplitsLabel: `${code} ${pct.toFixed(pct % 1 === 0 ? 0 : 1)}% (${formatINR(shareDue)})`,
  };
}

function buildLedgerRows(loans: Loan[], companyFilter = 'ALL'): LedgerRow[] {
  return loans.flatMap((loan) => {
    const installments = loan.installments || [];
    if (!installments.length) {
      const totalAmount = Number(loan.totalAmount || 0);
      const collected = isPaid(loan.status)
        ? totalAmount
        : Math.min(totalAmount, Math.max(0, Number(loan.totalCollected || 0)));
      const scoped = getCompanyScopedRowAmounts(loan, totalAmount, collected, companyFilter);
      if (!scoped) return [];
      return [{
        id: loan.id,
        customerId: loan.customerId,
        customerName: loan.customerName,
        dueDate: loan.startDate || '',
        receivedDate: '',
        followUpDate: '',
        date: loan.startDate || loan.createdAt || '',
        loanId: loan.id,
        codeNo: loan.codeNo || '',
        sequence: 1,
        amountDue: scoped.amountDue,
        amountPaid: scoped.amountPaid,
        balance: scoped.balance,
        status: String(loan.status || 'Scheduled'),
        reference: '',
        companySplitsLabel: scoped.companySplitsLabel,
        depositName: '',
        remarks: 'Loan has no installment schedule.',
      }];
    }
    return installments.flatMap((installment: Installment, index) => {
      const rawDue = Number(installment.amountDue || 0);
      const rawPaid = Math.min(rawDue, Math.max(0, getInstallmentPaidAmount(installment)));
      const scoped = getCompanyScopedRowAmounts(loan, rawDue, rawPaid, companyFilter, installment);
      if (!scoped) return [];
      const amountDue = scoped.amountDue;
      const amountPaid = scoped.amountPaid;
      const balance = scoped.balance;
      const paid = isPaid(installment.status);
      const partial = isPartialStatus(installment.status) || (!paid && amountPaid > 0 && balance > 0);
      const latestPayment = installment.payments?.length
        ? installment.payments[installment.payments.length - 1]
        : undefined;
      const receivedDate = installment.recdDate || latestPayment?.recdDate || '';
      const chq = installment.chqNo || latestPayment?.chqNo || '';
      const mode = installment.paymentThrough || latestPayment?.paymentThrough || '';
      const reference = chq && mode && mode.toUpperCase() !== 'CHEQUE'
        ? `${mode} · ${chq}`
        : chq
          ? `CHEQUE · ${chq}`
          : mode;
      const displayStatus = partial
        ? 'Partial'
        : String(installment.status || 'PENDING');

      return [{
        id: installment.id || `${loan.id}-${index + 1}`,
        customerId: loan.customerId,
        customerName: loan.customerName,
        dueDate: installment.dueDate || '',
        receivedDate,
        followUpDate: !paid && installment.followUpDate ? installment.followUpDate : '',
        date: receivedDate || installment.dueDate || loan.startDate || '',
        loanId: loan.id,
        codeNo: loan.codeNo || '',
        sequence: Number(installment.seqNo || index + 1),
        amountDue,
        amountPaid,
        balance,
        status: displayStatus,
        reference,
        companySplitsLabel: scoped.companySplitsLabel,
        depositName: installment.depName || '',
        remarks: installment.remarks || '',
      }];
    });
  });
}

function makeCustomerReports(rows: LedgerRow[], customers: Customer[], loans: Loan[], companyFilter = 'ALL'): CustomerReport[] {
  const customerMap = new Map(customers.map((customer) => [customer.id, customer]));
  const loanMap = new Map(loans.map((loan) => [loan.id, loan]));
  const grouped = new Map<string, CustomerReport>();
  rows.forEach((row) => {
    const customer = customerMap.get(row.customerId);
    const current = grouped.get(row.customerId) || {
      id: row.customerId,
      codeNo: customer?.codeNo || row.customerId,
      name: row.customerName,
      place: customer?.place || '',
      phone: formatCustomerPhone(customer),
      address: customer?.address || '',
      aadhaarNumber: customer?.aadhaarNumber || '',
      panNumber: customer?.panNumber || '',
      bankAccountName: customer?.bankAccountName || '',
      bankName: customer?.bankName || '',
      bankBranch: customer?.bankBranch || '',
      bankAccountNumber: customer?.bankAccountNumber || '',
      ifscCode: customer?.ifscCode || '',
      micrCode: customer?.micrCode || '',
      upiId: customer?.upiId || '',
      notes: customer?.notes || '',
      principal: 0,
      collected: 0,
      balance: 0,
      profileClosingBalance: Number(customer?.closingBalance || 0),
      loanCount: 0,
      loansSummary: [],
      companySplitsLabel: '—',
      transactions: [],
      status: customer?.status || 'Active',
    };
    current.principal += row.amountDue;
    current.collected += row.amountPaid;
    current.balance += row.balance;
    current.transactions.push(row);
    grouped.set(row.customerId, current);
  });
  return Array.from(grouped.values())
    .map((report) => {
      const txByLoan = new Map<string, LedgerRow[]>();
      report.transactions.forEach((t) => {
        if (!txByLoan.has(t.loanId)) txByLoan.set(t.loanId, []);
        txByLoan.get(t.loanId)!.push(t);
      });

      const loansSummary: CustomerLoanSplitSummary[] = Array.from(txByLoan.entries()).map(([loanId, lRows]) => {
        const loanObj = loanMap.get(loanId);
        const lPrincipal = lRows.reduce((s, r) => s + r.amountDue, 0);
        const lCollected = lRows.reduce((s, r) => s + r.amountPaid, 0);
        const lBalance = lRows.reduce((s, r) => s + r.balance, 0);
        const normalizedTarget = companyFilter !== 'ALL' ? companyFilter.trim().toUpperCase() : '';
        const activeSplits = (loanObj?.splits || [])
          .filter((sp) => {
            if (!(Number(sp.splitPercent) > 0 || Number(sp.splitAmount) > 0)) return false;
            if (!normalizedTarget) return true;
            return String(sp.companyCode || sp.companyName || '').trim().toUpperCase() === normalizedTarget;
          })
          .map((sp) => ({
            companyId: sp.companyId,
            companyCode: sp.companyCode,
            companyName: sp.companyName,
            splitPercent: Number(sp.splitPercent || 0),
            splitAmount: normalizedTarget ? lPrincipal : Number(sp.splitAmount || 0),
            isOutsideParty: sp.isOutsideParty,
          }));
        const splitsLabel = normalizedTarget
          ? activeSplits.map((sp) => `${sp.companyCode} ${Number(sp.splitPercent || 0).toFixed(sp.splitPercent % 1 === 0 ? 0 : 1)}% (${formatINR(sp.splitAmount)})`).join(' · ') || '—'
          : formatLoanSplitsLabel(loanObj);
        return {
          loanId,
          codeNo: loanObj?.codeNo || lRows[0]?.codeNo || loanId,
          startDate: loanObj?.startDate || lRows[0]?.dueDate || '—',
          frequency: loanObj?.frequency || 'Monthly',
          status: loanObj?.status || (lBalance > 0 ? 'Active' : 'Closed'),
          principal: lPrincipal,
          collected: lCollected,
          balance: lBalance,
          splits: activeSplits,
          splitsLabel,
        };
      });

      const distinctSplitLabels = Array.from(
        new Set(loansSummary.map((ls) => ls.splitsLabel).filter((s) => s && s !== '—'))
      );

      return {
        ...report,
        loanCount: loansSummary.length,
        loansSummary,
        companySplitsLabel: distinctSplitLabels.join(' | ') || '—',
        transactions: report.transactions.sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date))),
        status: customerMap.get(report.id)?.status || (report.balance > 0 ? 'Active' : 'Closed'),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

function makeLedgerEntries(report: CustomerReport): LedgerEntry[] {
  let runningBalance = 0;
  return report.transactions.map((row) => {
    runningBalance += row.amountDue - row.amountPaid;
    return { ...row, runningBalance: Math.max(0, runningBalance) };
  });
}

function buildLoanLedgerGroups(report: CustomerReport): { summary: CustomerLoanSplitSummary; entries: LedgerEntry[] }[] {
  return report.loansSummary.map((summary) => {
    const loanRows = report.transactions
      .filter((row) => row.loanId === summary.loanId)
      .slice()
      .sort((a, b) => a.sequence - b.sequence || dateKey(a.date).localeCompare(dateKey(b.date)));
    let running = 0;
    const entries: LedgerEntry[] = loanRows.map((row) => {
      running += row.amountDue - row.amountPaid;
      return { ...row, runningBalance: Math.max(0, running) };
    });
    return {
      summary: {
        ...summary,
        principal: entries.reduce((s, e) => s + e.amountDue, 0),
        collected: entries.reduce((s, e) => s + e.amountPaid, 0),
        balance: entries.reduce((s, e) => s + e.balance, 0),
      },
      entries,
    };
  });
}

function reportForTransactions(report: CustomerReport, transactions: LedgerRow[]): CustomerReport {
  const loanIds = new Set(transactions.map((row) => row.loanId));
  return {
    ...report,
    principal: transactions.reduce((sum, row) => sum + row.amountDue, 0),
    collected: transactions.reduce((sum, row) => sum + row.amountPaid, 0),
    balance: transactions.reduce((sum, row) => sum + row.balance, 0),
    transactions,
    loanCount: loanIds.size,
    loansSummary: report.loansSummary
      .filter((ls) => loanIds.has(ls.loanId))
      .map((ls) => {
        const lRows = transactions.filter((t) => t.loanId === ls.loanId);
        return {
          ...ls,
          principal: lRows.reduce((s, r) => s + r.amountDue, 0),
          collected: lRows.reduce((s, r) => s + r.amountPaid, 0),
          balance: lRows.reduce((s, r) => s + r.balance, 0),
        };
      }),
  };
}

type ReportTab = 'master' | 'balance-sheet' | 'trial-balance' | 'day-book' | 'journal-book' | 'ageing' | 'monthly' | 'statement' | 'company-ledger' | 'pnl' | 'receipt-book' | 'loan-ledger' | 'bounce-register' | 'area-wise' | 'foreclosure';

const TABS: { id: ReportTab; label: string; icon: React.ReactNode; description: string; dividerBefore?: boolean }[] = [
  { id: 'master', label: 'Master Report', icon: <FileBarChart className="h-3.5 w-3.5" />, description: 'Customer-wise ledger statements' },
  { id: 'balance-sheet', label: 'Balance Sheet', icon: <Scale className="h-3.5 w-3.5" />, description: 'Editable Tally-style assets and liabilities' },
  { id: 'trial-balance', label: 'Trial Balance', icon: <Scale className="h-3.5 w-3.5" />, description: 'Dr vs Cr balance check' },
  { id: 'day-book', label: 'Day Book', icon: <BookOpen className="h-3.5 w-3.5" />, description: 'Daily collection register' },
  { id: 'journal-book', label: 'Journal Book', icon: <BookOpen className="h-3.5 w-3.5" />, description: 'Tally-style double-entry journal' },
  { id: 'ageing', label: 'Ageing Report', icon: <AlertTriangle className="h-3.5 w-3.5" />, description: 'Outstanding receivables' },
  { id: 'monthly', label: 'Monthly Summary', icon: <BarChart3 className="h-3.5 w-3.5" />, description: 'Month-wise collection rates' },
  { id: 'statement', label: 'Account Statement', icon: <User className="h-3.5 w-3.5" />, description: 'Print-ready customer statement' },
  { id: 'company-ledger', label: 'Company Ledger', icon: <Building2 className="h-3.5 w-3.5" />, description: 'Opening, funding, recovery, and closing balances by company' },
  { id: 'pnl', label: 'Portfolio P&L', icon: <TrendingUp className="h-3.5 w-3.5" />, description: 'Income vs capital deployed', dividerBefore: true },
  { id: 'receipt-book', label: 'Receipt Book', icon: <Banknote className="h-3.5 w-3.5" />, description: 'Mode-wise receipt register' },
  { id: 'loan-ledger', label: 'Loan Ledger', icon: <Layers className="h-3.5 w-3.5" />, description: 'Per-loan Dr/Cr ledger' },
  { id: 'bounce-register', label: 'Bounce Register', icon: <AlertOctagon className="h-3.5 w-3.5" />, description: 'RET/bounce tracker with recovery' },
  { id: 'area-wise', label: 'Area-wise', icon: <MapPin className="h-3.5 w-3.5" />, description: 'Location-level analytics' },
  { id: 'foreclosure', label: 'Foreclosure', icon: <Calculator className="h-3.5 w-3.5" />, description: 'Pre-closure calculator' },
];

export const ReportsView: React.FC = () => {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const urlReportParam = searchParams.get('report') || searchParams.get('tab') || '';
  const activeReportTab = useMemo<ReportTab>(() => {
    const matched = TABS.find((t) => t.id === urlReportParam);
    return matched ? matched.id : TABS[0].id;
  }, [urlReportParam]);

  const handleSelectReportTab = (nextTab: ReportTab) => {
    const nextParams = new URLSearchParams(searchParams.toString());
    if (nextTab === TABS[0].id) {
      nextParams.delete('report');
      nextParams.delete('tab');
    } else {
      nextParams.set('report', nextTab);
      nextParams.delete('tab');
    }
    const qs = nextParams.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const { customers, loans, companies, isLoading, showToast } = useApp();
  const [query, setQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState('ALL');
  const [status, setStatus] = useState('All statuses');
  const [month, setMonth] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedCustomerIds, setSelectedCustomerIds] = useState<Set<string>>(new Set());
  const [ledgerCustomer, setLedgerCustomer] = useState<CustomerReport | null>(null);
  const selectAllCustomersRef = useRef<HTMLInputElement>(null);

  const companyOptions = useMemo(() => {
    const map = new Map<string, string>();
    companies.forEach((c) => {
      const code = (c.shortCode || c.name || '').trim().toUpperCase();
      if (!code) return;
      map.set(code, (c.name || code).trim());
    });
    loans.forEach((l) => {
      (l.splits || []).forEach((sp) => {
        const code = (sp.companyCode || sp.companyName || '').trim().toUpperCase();
        if (!code || map.has(code)) return;
        map.set(code, (sp.companyName || code).trim());
      });
      (l.installments || []).forEach((inst) => {
        Object.keys(inst.companySplits || {}).forEach((rawCode) => {
          const code = rawCode.trim().toUpperCase();
          if (!code || map.has(code)) return;
          map.set(code, code);
        });
      });
    });
    return Array.from(map.entries())
      .map(([code, name]) => ({
        code,
        label: name && name.toUpperCase() !== code ? `${code} · ${name}` : code,
      }))
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [companies, loans]);

  const allRows = useMemo(() => buildLedgerRows(loans, companyFilter), [loans, companyFilter]);
  const months = useMemo(() => Array.from(new Set(allRows.map((row) => dateKey(row.date).slice(0, 7)).filter(Boolean)).values()).sort().reverse(), [allRows]);
  const dateFilteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return allRows.filter((row) => {
      const rowDate = dateKey(row.date);
      const searchable = [row.customerName, row.customerId, row.loanId, row.codeNo, row.reference, row.companySplitsLabel].join(' ').toLowerCase();
      return (!normalized || searchable.includes(normalized)) && (!month || month === 'all' || rowDate.startsWith(month)) && (!fromDate || rowDate >= fromDate) && (!toDate || rowDate <= toDate);
    });
  }, [allRows, fromDate, month, query, toDate]);
  const allCustomerReports = useMemo(() => makeCustomerReports(dateFilteredRows, customers, loans, companyFilter), [customers, dateFilteredRows, loans, companyFilter]);
  const statusOptions = useMemo(() => Array.from(new Set(allCustomerReports.map((report) => report.status))).sort((a, b) => a.localeCompare(b)), [allCustomerReports]);
  const customerReports = useMemo(() => allCustomerReports.filter((report) => status === 'All statuses' || report.status === status), [allCustomerReports, status]);
  const totals = useMemo(() => customerReports.reduce((summary, report) => ({ principal: summary.principal + report.principal, collected: summary.collected + report.collected, balance: summary.balance + report.balance }), { principal: 0, collected: 0, balance: 0 }), [customerReports]);
  const activeCount = customerReports.filter((report) => report.status === 'Active').length;
  const closedCount = customerReports.filter((report) => report.status === 'Closed').length;
  const visibleSelectedCount = useMemo(
    () => customerReports.filter((report) => selectedCustomerIds.has(report.id)).length,
    [customerReports, selectedCustomerIds]
  );
  const allVisibleSelected = customerReports.length > 0 && visibleSelectedCount === customerReports.length;
  const someVisibleSelected = visibleSelectedCount > 0 && visibleSelectedCount < customerReports.length;
  useEffect(() => {
    if (selectAllCustomersRef.current) {
      selectAllCustomersRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);
  const exportTargets = selectedCustomerIds.size > 0 ? customerReports.filter((report) => selectedCustomerIds.has(report.id)) : customerReports;

  const toggleCustomer = (id: string) => setSelectedCustomerIds((current) => { const next = new Set(current); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const toggleAllCustomers = () => setSelectedCustomerIds(allVisibleSelected ? new Set() : new Set(customerReports.map((report) => report.id)));
  const clearFilters = () => { setQuery(''); setCompanyFilter('ALL'); setStatus('All statuses'); setMonth('all'); setFromDate(''); setToDate(''); setSelectedCustomerIds(new Set()); };
  const setLedger = (report: CustomerReport) => setLedgerCustomer(report);

  const exportExcel = async (reports: CustomerReport[], ledgerOnly = false) => {
    if (!reports.length) {
      showToast('Nothing to export', 'Select at least one customer or adjust the filters.', 'warning');
      return;
    }

    const ExcelJS = (await import('exceljs')).default;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'ASR GROUP';
    workbook.lastModifiedBy = 'ASR GROUP';
    workbook.created = new Date();
    workbook.modified = new Date();

    const expTotals = reports.reduce(
      (acc, r) => ({
        principal: acc.principal + r.principal,
        collected: acc.collected + r.collected,
        balance: acc.balance + r.balance,
        closing: acc.closing + r.profileClosingBalance,
        loans: acc.loans + r.loanCount,
      }),
      { principal: 0, collected: 0, balance: 0, closing: 0, loans: 0 }
    );

    const profileSheetName = ledgerOnly ? 'Client Profile & KYC' : 'Customer Summary';
    const ws = workbook.addWorksheet(profileSheetName, {
      views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
      pageSetup: { orientation: 'landscape', fitToPage: true },
    });
    const headers = [
      'Code No', 'Customer Name', 'Place / City', 'Mobile Number', 'Address',
      'Aadhaar No', 'PAN Card', 'Account Holder', 'Bank Name', 'Branch',
      'Account No', 'IFSC Code', 'MICR Code', 'UPI ID', 'Loans', 'Company Splits (%)',
      'Principal (INR)', 'Collected (INR)', 'Balance Due (INR)', 'Closing Ledger (INR)',
      'Status', 'Notes',
    ];
    ws.mergeCells(1, 1, 1, headers.length);
    ws.getCell('A1').value = 'ASR GROUP — MASTER REPORT & CUSTOMER KYC / BANKING / SPLITS SUMMARY';
    ws.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
    ws.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
    ws.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(1).height = 28;

    ws.mergeCells(2, 1, 2, headers.length);
    ws.getCell('A2').value = `Exported ${new Date().toLocaleString('en-IN')}   •   ${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'}   •   Principal: ₹${expTotals.principal.toLocaleString('en-IN')}   •   Collected: ₹${expTotals.collected.toLocaleString('en-IN')}   •   Balance Due: ₹${expTotals.balance.toLocaleString('en-IN')}`;
    ws.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    ws.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
    ws.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    ws.getRow(2).height = 22;

    const aligns: Array<'left' | 'center' | 'right'> = [
      'center', 'left', 'left', 'left', 'left', 'center', 'center',
      'left', 'left', 'left', 'left', 'center', 'center', 'left',
      'center', 'left', 'right', 'right', 'right', 'right', 'center', 'left',
    ];
    const hRow = ws.getRow(3);
    hRow.height = 26;
    headers.forEach((h, i) => {
      const cell = hRow.getCell(i + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
      cell.alignment = { vertical: 'middle', horizontal: aligns[i] };
      cell.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
    });

    reports.forEach((r, idx) => {
      const row = ws.getRow(4 + idx);
      row.height = 23;
      const vals: (string | number)[] = [
        r.codeNo || r.id, r.name, r.place || '—', r.phone || '—', r.address || '—',
        r.aadhaarNumber || '—', r.panNumber || '—', r.bankAccountName || '—', r.bankName || '—',
        r.bankBranch || '—', r.bankAccountNumber || '—', r.ifscCode || '—', r.micrCode || '—',
        r.upiId || '—', r.loanCount, r.companySplitsLabel || '—', r.principal, r.collected, r.balance, r.profileClosingBalance,
        r.status, r.notes || '—',
      ];
      vals.forEach((val, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = val;
        cell.alignment = { vertical: 'middle', horizontal: aligns[cIdx] };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF' } };
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
        if ([16, 17, 18, 19].includes(cIdx)) {
          cell.numFmt = '"₹"#,##0';
          const amt = Number(val) || 0;
          cell.font = {
            name: 'Calibri', size: 10, bold: true,
            color: { argb: cIdx === 17 && amt > 0 ? 'FF047857' : cIdx === 18 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
          };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: cIdx <= 1 || cIdx === 14, color: { argb: cIdx === 1 ? 'FF701A35' : 'FF334155' } };
        }
      });
    });

    const foot = ws.getRow(4 + reports.length);
    foot.height = 25;
    for (let i = 1; i <= headers.length; i++) {
      const c = foot.getCell(i);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
      c.alignment = { vertical: 'middle', horizontal: aligns[i - 1] };
      c.border = { top: { style: 'medium', color: { argb: 'FF701A35' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
    }
    foot.getCell(1).value = 'TOTAL';
    foot.getCell(2).value = `${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'}`;
    const endR = 3 + reports.length;
    foot.getCell(15).value = { formula: `SUM(O4:O${endR})`, result: expTotals.loans };
    foot.getCell(17).value = { formula: `SUM(Q4:Q${endR})`, result: expTotals.principal };
    foot.getCell(18).value = { formula: `SUM(R4:R${endR})`, result: expTotals.collected };
    foot.getCell(19).value = { formula: `SUM(S4:S${endR})`, result: expTotals.balance };
    foot.getCell(20).value = { formula: `SUM(T4:T${endR})`, result: expTotals.closing };
    [17, 18, 19, 20].forEach((c) => { foot.getCell(c).numFmt = '"₹"#,##0'; });
    [14, 26, 15, 16, 26, 16, 14, 20, 16, 15, 20, 14, 12, 20, 9, 26, 18, 18, 18, 18, 11, 22].forEach((w, i) => {
      ws.getColumn(i + 1).width = w;
    });

    // Sheet: Loans & Company Share Splits
    const wsSplits = workbook.addWorksheet('Loans & Company Splits', {
      views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
      pageSetup: { orientation: 'landscape', fitToPage: true },
    });
    const flatLoanSplits = reports.flatMap((r) =>
      buildLoanLedgerGroups(r).map((g, gIdx, arr) => ({ r, ls: g.summary, loanSeq: `${gIdx + 1}/${arr.length}` }))
    );
    const sHeaders = [
      'Client Code', 'Customer Name', 'Loan #', 'Loan Code', 'Start Date', 'Frequency',
      'Company Splits (%)', 'Company Share Values', 'Principal (INR)', 'Collected (INR)',
      'Balance Due (INR)', 'Status',
    ];
    wsSplits.mergeCells(1, 1, 1, sHeaders.length);
    wsSplits.getCell('A1').value = 'ASR GROUP — LOAN CONTRACTS & COMPANY SHARE SPLITS';
    wsSplits.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
    wsSplits.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
    wsSplits.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsSplits.getRow(1).height = 28;

    wsSplits.mergeCells(2, 1, 2, sHeaders.length);
    wsSplits.getCell('A2').value = `${flatLoanSplits.length} Loan Contracts across ${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'}`;
    wsSplits.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    wsSplits.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
    wsSplits.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsSplits.getRow(2).height = 22;

    const sAligns: Array<'left' | 'center' | 'right'> = [
      'center', 'left', 'center', 'center', 'center', 'center', 'left', 'left', 'right', 'right', 'right', 'center',
    ];
    const shRow = wsSplits.getRow(3);
    shRow.height = 26;
    sHeaders.forEach((h, i) => {
      const c = shRow.getCell(i + 1);
      c.value = h;
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
      c.alignment = { vertical: 'middle', horizontal: sAligns[i] };
      c.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
    });

    flatLoanSplits.forEach(({ r, ls, loanSeq }, idx) => {
      const row = wsSplits.getRow(4 + idx);
      row.height = 22;
      const shareStr = ls.splits.length > 0
        ? ls.splits.map((sp) => `${sp.companyCode}: ₹${Math.round(sp.splitAmount).toLocaleString('en-IN')}`).join(' · ')
        : '—';
      const vals: (string | number)[] = [
        r.codeNo || r.id, r.name, loanSeq, ls.codeNo || ls.loanId, ls.startDate || '—',
        ls.frequency, ls.splitsLabel || '—', shareStr, ls.principal, ls.collected, ls.balance, ls.status,
      ];
      vals.forEach((val, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = val;
        cell.alignment = { vertical: 'middle', horizontal: sAligns[cIdx] };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF' } };
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
        if ([8, 9, 10].includes(cIdx)) {
          cell.numFmt = '"₹"#,##0';
          const amt = Number(val) || 0;
          cell.font = {
            name: 'Calibri', size: 10, bold: true,
            color: { argb: cIdx === 9 && amt > 0 ? 'FF047857' : cIdx === 10 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
          };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: cIdx <= 3, color: { argb: cIdx === 1 ? 'FF701A35' : 'FF334155' } };
        }
      });
    });

    const sFoot = wsSplits.getRow(4 + flatLoanSplits.length);
    sFoot.height = 25;
    for (let i = 1; i <= sHeaders.length; i++) {
      const c = sFoot.getCell(i);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
      c.alignment = { vertical: 'middle', horizontal: sAligns[i - 1] };
      c.border = { top: { style: 'medium', color: { argb: 'FF701A35' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
    }
    sFoot.getCell(1).value = 'TOTAL';
    sFoot.getCell(2).value = `${flatLoanSplits.length} Contracts`;
    if (flatLoanSplits.length > 0) {
      const endS = 3 + flatLoanSplits.length;
      sFoot.getCell(9).value = { formula: `SUM(I4:I${endS})`, result: flatLoanSplits.reduce((s, x) => s + x.ls.principal, 0) };
      sFoot.getCell(10).value = { formula: `SUM(J4:J${endS})`, result: flatLoanSplits.reduce((s, x) => s + x.ls.collected, 0) };
      sFoot.getCell(11).value = { formula: `SUM(K4:K${endS})`, result: flatLoanSplits.reduce((s, x) => s + x.ls.balance, 0) };
    }
    [9, 10, 11].forEach((c) => { sFoot.getCell(c).numFmt = '"₹"#,##0'; });
    [14, 26, 9, 13, 13, 12, 24, 30, 18, 17, 18, 12].forEach((w, i) => {
      wsSplits.getColumn(i + 1).width = w;
    });

    // Sheet: Per-Loan Running Balance Ledgers (Grouped cleanly Loan-by-Loan)
    const wsLedger = workbook.addWorksheet('Per-Loan Ledgers', {
      views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
      pageSetup: { orientation: 'landscape', fitToPage: true },
    });
    const totalTxCount = reports.reduce((s, r) => s + r.transactions.length, 0);
    const lHeaders = [
      'Client Code', 'Customer Name', 'Loan Code', 'EMI #', 'Company Splits (%)',
      'Due Date', 'Recd Date', 'Follow-Up Date', 'Mode / Ref',
      'Due (INR)', 'Paid (INR)', 'Loan Running Bal. (INR)', 'Status', 'Remarks',
    ];
    wsLedger.mergeCells(1, 1, 1, lHeaders.length);
    wsLedger.getCell('A1').value = 'ASR GROUP — DETAILED PER-LOAN RUNNING BALANCE LEDGERS';
    wsLedger.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
    wsLedger.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
    wsLedger.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsLedger.getRow(1).height = 28;

    wsLedger.mergeCells(2, 1, 2, lHeaders.length);
    wsLedger.getCell('A2').value = `${totalTxCount} Transactions across ${flatLoanSplits.length} Loan Contracts (${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'})   •   Total Due: ₹${expTotals.principal.toLocaleString('en-IN')}   •   Collected: ₹${expTotals.collected.toLocaleString('en-IN')}   •   Balance: ₹${expTotals.balance.toLocaleString('en-IN')}`;
    wsLedger.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    wsLedger.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
    wsLedger.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsLedger.getRow(2).height = 22;

    const lAligns: Array<'left' | 'center' | 'right'> = [
      'center', 'left', 'center', 'center', 'left', 'center', 'center', 'center', 'left',
      'right', 'right', 'right', 'center', 'left',
    ];
    const lhRow = wsLedger.getRow(3);
    lhRow.height = 26;
    lHeaders.forEach((h, i) => {
      const cell = lhRow.getCell(i + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
      cell.alignment = { vertical: 'middle', horizontal: lAligns[i] };
      cell.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
    });

    let curLedgerRow = 4;
    reports.forEach((report) => {
      const groups = buildLoanLedgerGroups(report);
      groups.forEach((group, gIdx) => {
        const ls = group.summary;
        const splitsTxt = ls.splits.length > 0
          ? ls.splits.map((sp) => `${sp.companyCode} ${Number(sp.splitPercent || 0).toFixed(sp.splitPercent % 1 === 0 ? 0 : 1)}% (₹${Math.round(sp.splitAmount).toLocaleString('en-IN')})`).join(' · ')
          : '—';

        wsLedger.mergeCells(curLedgerRow, 1, curLedgerRow, lHeaders.length);
        const bannerRow = wsLedger.getRow(curLedgerRow);
        bannerRow.height = 22;
        const bCell = bannerRow.getCell(1);
        bCell.value = `${report.codeNo || report.id} · ${report.name}   —   LOAN ${gIdx + 1} OF ${groups.length}: ${ls.codeNo || ls.loanId} (${ls.frequency} · ${ls.status})   |   Splits: ${splitsTxt}`;
        bCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF5C142B' } };
        bCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
        bCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
        bCell.border = { top: { style: 'medium', color: { argb: 'FFC5A059' } }, bottom: { style: 'thin', color: { argb: 'FFC5A059' } } };
        curLedgerRow += 1;

        const firstEntryRow = curLedgerRow;
        group.entries.forEach((entry, idx) => {
          const row = wsLedger.getRow(curLedgerRow);
          row.height = 22;
          const stLower = entry.status.toLowerCase();
          const rowFill = stLower === 'cleared' || stLower === 'paid'
            ? 'FFECFDF5'
            : stLower === 'partial'
              ? 'FFEFF6FF'
              : stLower === 'overdue' || stLower.includes('bounce')
                ? 'FFFFF1F2'
                : (idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF');

          const vals: (string | number)[] = [
            report.codeNo || report.id,
            report.name,
            entry.codeNo || entry.loanId,
            `#${entry.sequence}`,
            entry.companySplitsLabel || splitsTxt,
            entry.dueDate || '—',
            entry.receivedDate || '—',
            entry.followUpDate || '—',
            entry.reference || '—',
            entry.amountDue,
            entry.amountPaid,
            entry.runningBalance,
            entry.status,
            [entry.depositName ? `By: ${entry.depositName}` : '', entry.remarks || ''].filter(Boolean).join(' · ') || '—',
          ];
          vals.forEach((val, cIdx) => {
            const cell = row.getCell(cIdx + 1);
            cell.value = val;
            cell.alignment = { vertical: 'middle', horizontal: lAligns[cIdx] };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: rowFill } };
            cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
            if ([9, 10, 11].includes(cIdx)) {
              cell.numFmt = '"₹"#,##0';
              const amt = Number(val) || 0;
              cell.font = {
                name: 'Calibri', size: 10, bold: true,
                color: { argb: cIdx === 10 && amt > 0 ? 'FF047857' : cIdx === 11 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
              };
            } else {
              cell.font = { name: 'Calibri', size: 10, bold: cIdx === 1 || cIdx === 2 || cIdx === 12, color: { argb: cIdx === 1 ? 'FF701A35' : 'FF334155' } };
            }
          });
          curLedgerRow += 1;
        });
        const lastEntryRow = curLedgerRow - 1;

        const subRow = wsLedger.getRow(curLedgerRow);
        subRow.height = 23;
        for (let i = 1; i <= lHeaders.length; i++) {
          const c = subRow.getCell(i);
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E9D3' } };
          c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF5C142B' } };
          c.alignment = { vertical: 'middle', horizontal: lAligns[i - 1] };
          c.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
        }
        subRow.getCell(1).value = 'SUBTOTAL';
        subRow.getCell(2).value = `${ls.codeNo || ls.loanId} (${group.entries.length} ${group.entries.length === 1 ? 'Entry' : 'Entries'})`;
        if (lastEntryRow >= firstEntryRow) {
          subRow.getCell(10).value = { formula: `SUM(J${firstEntryRow}:J${lastEntryRow})`, result: ls.principal };
          subRow.getCell(11).value = { formula: `SUM(K${firstEntryRow}:K${lastEntryRow})`, result: ls.collected };
        } else {
          subRow.getCell(10).value = ls.principal;
          subRow.getCell(11).value = ls.collected;
        }
        subRow.getCell(12).value = ls.balance;
        [10, 11, 12].forEach((c) => { subRow.getCell(c).numFmt = '"₹"#,##0'; });
        curLedgerRow += 2; // blank spacing row before next loan card
      });
    });

    const lFoot = wsLedger.getRow(curLedgerRow);
    lFoot.height = 26;
    for (let i = 1; i <= lHeaders.length; i++) {
      const c = lFoot.getCell(i);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
      c.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFEED8A1' } };
      c.alignment = { vertical: 'middle', horizontal: lAligns[i - 1] };
      c.border = { top: { style: 'medium', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
    }
    lFoot.getCell(1).value = 'GRAND TOTAL';
    lFoot.getCell(2).value = `${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'} · ${flatLoanSplits.length} Loans · ${totalTxCount} Entries`;
    lFoot.getCell(10).value = expTotals.principal;
    lFoot.getCell(11).value = expTotals.collected;
    lFoot.getCell(12).value = expTotals.balance;
    [10, 11, 12].forEach((c) => { lFoot.getCell(c).numFmt = '"₹"#,##0'; });
    [13, 24, 12, 8, 24, 13, 13, 14, 19, 16, 15, 19, 11, 24].forEach((w, i) => {
      wsLedger.getColumn(i + 1).width = w;
    });

    // Sheet 4: Month-Wise Totals per Customer
    const wsMonthly = workbook.addWorksheet('Month-Wise Totals', {
      views: [{ state: 'frozen', ySplit: 3, activeCell: 'A4' }],
      pageSetup: { orientation: 'landscape', fitToPage: true },
    });
    const monthlyRows = reports.flatMap((report) => {
      const mMap = new Map<string, { count: number; due: number; paid: number }>();
      report.transactions.forEach((t) => {
        const m = dateKey(t.date).slice(0, 7) || 'Unknown';
        const cur = mMap.get(m) || { count: 0, due: 0, paid: 0 };
        cur.count += 1;
        cur.due += t.amountDue;
        cur.paid += t.amountPaid;
        mMap.set(m, cur);
      });
      return Array.from(mMap.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .map(([monthKey, t]) => ({ report, monthKey, ...t }));
    });
    const mHeaders = [
      'Client Code', 'Customer Name', 'Month', 'Transactions',
      'Total Due (INR)', 'Total Paid (INR)', 'Balance Due (INR)',
    ];
    wsMonthly.mergeCells(1, 1, 1, mHeaders.length);
    wsMonthly.getCell('A1').value = 'ASR GROUP — CUSTOMER MONTH-WISE TOTALS SUMMARY';
    wsMonthly.getCell('A1').font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFEED8A1' } };
    wsMonthly.getCell('A1').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5C142B' } };
    wsMonthly.getCell('A1').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsMonthly.getRow(1).height = 28;

    wsMonthly.mergeCells(2, 1, 2, mHeaders.length);
    wsMonthly.getCell('A2').value = `${monthlyRows.length} Monthly Periods across ${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'}`;
    wsMonthly.getCell('A2').font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
    wsMonthly.getCell('A2').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAF3E4' } };
    wsMonthly.getCell('A2').alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
    wsMonthly.getRow(2).height = 22;

    const mAligns: Array<'left' | 'center' | 'right'> = [
      'center', 'left', 'center', 'center', 'right', 'right', 'right',
    ];
    const mhRow = wsMonthly.getRow(3);
    mhRow.height = 26;
    mHeaders.forEach((h, i) => {
      const cell = mhRow.getCell(i + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFEED8A1' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF701A35' } };
      cell.alignment = { vertical: 'middle', horizontal: mAligns[i] };
      cell.border = { top: { style: 'thin', color: { argb: 'FFC5A059' } }, bottom: { style: 'medium', color: { argb: 'FFC5A059' } } };
    });

    monthlyRows.forEach((mRow, idx) => {
      const r = wsMonthly.getRow(4 + idx);
      r.height = 22;
      const bal = Math.max(0, mRow.due - mRow.paid);
      const vals: (string | number)[] = [
        mRow.report.codeNo || mRow.report.id,
        mRow.report.name,
        formatMonth(mRow.monthKey),
        mRow.count,
        mRow.due,
        mRow.paid,
        bal,
      ];
      vals.forEach((val, cIdx) => {
        const cell = r.getCell(cIdx + 1);
        cell.value = val;
        cell.alignment = { vertical: 'middle', horizontal: mAligns[cIdx] };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: idx % 2 === 1 ? 'FFFAF7F1' : 'FFFFFFFF' } };
        cell.border = { bottom: { style: 'thin', color: { argb: 'FFE5DDD0' } }, left: { style: 'thin', color: { argb: 'FFE5DDD0' } }, right: { style: 'thin', color: { argb: 'FFE5DDD0' } } };
        if ([4, 5, 6].includes(cIdx)) {
          cell.numFmt = '"₹"#,##0';
          const amt = Number(val) || 0;
          cell.font = {
            name: 'Calibri', size: 10, bold: true,
            color: { argb: cIdx === 5 && amt > 0 ? 'FF047857' : cIdx === 6 ? (amt > 0 ? 'FFBE123C' : 'FF047857') : 'FF0F172A' },
          };
        } else {
          cell.font = { name: 'Calibri', size: 10, bold: cIdx === 1 || cIdx === 2, color: { argb: cIdx === 1 ? 'FF701A35' : 'FF334155' } };
        }
      });
    });

    const mFoot = wsMonthly.getRow(4 + monthlyRows.length);
    mFoot.height = 25;
    for (let i = 1; i <= mHeaders.length; i++) {
      const c = mFoot.getCell(i);
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5E9CC' } };
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF701A35' } };
      c.alignment = { vertical: 'middle', horizontal: mAligns[i - 1] };
      c.border = { top: { style: 'medium', color: { argb: 'FF701A35' } }, bottom: { style: 'medium', color: { argb: 'FF701A35' } } };
    }
    mFoot.getCell(1).value = 'TOTAL';
    mFoot.getCell(2).value = `${monthlyRows.length} Periods`;
    if (monthlyRows.length > 0) {
      const endM = 3 + monthlyRows.length;
      mFoot.getCell(4).value = { formula: `SUM(D4:D${endM})`, result: totalTxCount };
      mFoot.getCell(5).value = { formula: `SUM(E4:E${endM})`, result: expTotals.principal };
      mFoot.getCell(6).value = { formula: `SUM(F4:F${endM})`, result: expTotals.collected };
      mFoot.getCell(7).value = { formula: `SUM(G4:G${endM})`, result: expTotals.balance };
    }
    [5, 6, 7].forEach((c) => { mFoot.getCell(c).numFmt = '"₹"#,##0'; });
    [14, 28, 16, 14, 18, 18, 18].forEach((w, i) => { wsMonthly.getColumn(i + 1).width = w; });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const name = reports.length === 1 ? reports[0].name : selectedCustomerIds.size ? `selected_${reports.length}_customers` : 'all_customers';
    link.download = `ASR_${safeFileName(name)}_master_report.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Excel downloaded', `${reports.length} customer ledger${reports.length === 1 ? '' : 's'} exported.`, 'success');
  };

  const exportPdf = async (reports: CustomerReport[], ledgerOnly = false) => {
    if (!reports.length) {
      showToast('Nothing to export', 'Select at least one customer or adjust the filters.', 'warning');
      return;
    }
    const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([
      import('jspdf'),
      import('jspdf-autotable'),
    ]);
    const doc = new JsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();
    const marginX = 26;
    const pdfNum = (v: number) => Math.round(Number(v) || 0).toLocaleString('en-IN');
    const generatedStr = new Date().toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const drawBanner = (titleStr: string, rightTop: string, rightSub: string) => {
      doc.setFillColor(92, 20, 43);
      doc.rect(0, 0, pageWidth, 62, 'F');
      doc.setFillColor(197, 160, 89);
      doc.rect(0, 62, pageWidth, 2.5, 'F');
      doc.setFillColor(197, 160, 89);
      doc.roundedRect(marginX, 15, 4, 32, 2, 2, 'F');

      doc.setFont('times', 'bold');
      doc.setFontSize(17);
      doc.setTextColor(238, 216, 161);
      doc.text('ASR GROUP', marginX + 12, 29);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(255, 255, 255);
      doc.text(titleStr, marginX + 12, 45);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.8);
      doc.setTextColor(238, 216, 161);
      doc.text(rightTop, pageWidth - marginX, 27, { align: 'right' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.8);
      doc.setTextColor(226, 232, 240);
      doc.text(rightSub, pageWidth - marginX, 43, { align: 'right' });
    };

    const drawFooter = (pageNum: number) => {
      const totalPages = doc.getNumberOfPages();
      doc.setDrawColor(214, 195, 150);
      doc.setLineWidth(0.5);
      doc.line(marginX, pageHeight - 24, pageWidth - marginX, pageHeight - 24);
      doc.setFont('times', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(92, 20, 43);
      doc.text('ASR GROUP', marginX, pageHeight - 12);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text('Confidential Master Financial Report & Customer Ledger', marginX + 54, pageHeight - 12);
      doc.text(`Generated ${generatedStr}`, pageWidth / 2, pageHeight - 12, { align: 'center' });
      doc.text(`Page ${pageNum} of ${totalPages}`, pageWidth - marginX, pageHeight - 12, { align: 'right' });
    };

    const drawKpiRow = (
      y: number,
      kpis: { label: string; value: string; sub?: string; accent: [number, number, number] }[]
    ) => {
      const h = 40;
      const gap = 10;
      const cardW = (pageWidth - marginX * 2 - gap * 3) / 4;
      kpis.forEach((kpi, idx) => {
        const cardX = marginX + idx * (cardW + gap);
        doc.setFillColor(251, 248, 241);
        doc.setDrawColor(219, 204, 173);
        doc.setLineWidth(0.6);
        doc.roundedRect(cardX, y, cardW, h, 4, 4, 'FD');
        doc.setFillColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
        doc.roundedRect(cardX, y, cardW, 2.5, 1.5, 1.5, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(100, 116, 139);
        doc.text(kpi.label, cardX + 9, y + 13);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.2);
        doc.setTextColor(kpi.accent[0], kpi.accent[1], kpi.accent[2]);
        doc.text(kpi.value, cardX + 9, y + 26);
        if (kpi.sub) {
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.4);
          doc.setTextColor(100, 116, 139);
          doc.text(kpi.sub, cardX + 9, y + 35);
        }
      });
      return y + h;
    };

    const renderedBannerPages = new Set<number>();
    const ensurePageBanner = (pageNum: number, titleStr: string, rightTop: string, rightSub: string) => {
      if (renderedBannerPages.has(pageNum)) return;
      renderedBannerPages.add(pageNum);
      drawBanner(titleStr, rightTop, rightSub);
    };

    const renderCustomerLedgerPage = (report: CustomerReport, addPageFirst: boolean) => {
      if (addPageFirst) doc.addPage();
      const currentStartPage = doc.getNumberOfPages();
      const bannerTitle = `${report.name.toUpperCase()} (${report.codeNo || report.id}) — DETAILED MASTER LEDGER STATEMENT`;
      const bannerRightTop = report.place || 'Place Not Recorded';
      const bannerRightSub = `Generated ${generatedStr}`;
      ensurePageBanner(currentStartPage, bannerTitle, bannerRightTop, bannerRightSub);

      const groups = buildLoanLedgerGroups(report);
      const entries = makeLedgerEntries(report);
      const mTotals = Array.from(
        entries.reduce((map, entry) => {
          const m = dateKey(entry.date).slice(0, 7) || 'Unknown';
          const cur = map.get(m) || { due: 0, paid: 0, count: 0 };
          cur.due += entry.amountDue;
          cur.paid += entry.amountPaid;
          cur.count += 1;
          map.set(m, cur);
          return map;
        }, new Map<string, { due: number; paid: number; count: number }>())
      ).sort((a, b) => b[0].localeCompare(a[0]));

      let cursorY = drawKpiRow(73, [
        { label: 'TOTAL PRINCIPAL DUE', value: pdfMoney(report.principal), sub: `${report.loanCount} ${report.loanCount === 1 ? 'Loan' : 'Loans'} (${report.status})`, accent: [112, 26, 53] },
        { label: 'TOTAL COLLECTED', value: pdfMoney(report.collected), sub: report.principal > 0 ? `${Math.round((report.collected / report.principal) * 100)}% collected` : 'No collections yet', accent: [4, 120, 87] },
        { label: 'PENDING BALANCE DUE', value: pdfMoney(report.balance), sub: report.balance === 0 ? 'All dues cleared' : `${entries.filter((e) => e.balance > 0).length} Pending Entries`, accent: report.balance > 0 ? [190, 18, 60] : [4, 120, 87] },
        { label: 'CLOSING LEDGER BAL', value: pdfMoney(report.profileClosingBalance), sub: report.phone ? `Mobile: ${report.phone}` : 'Borrower Dossier', accent: [29, 78, 216] },
      ]);

      cursorY += 8;
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
        head: [[{ content: 'CUSTOMER PROFILE, CONTACT & KYC DETAILS', colSpan: 4 }]],
        body: [
          ['Customer Name', report.name, 'Code / ID', `${report.codeNo || report.id} (${report.id})`],
          ['Place / Region', report.place || '—', 'Mobile Number', report.phone || '—'],
          ['Aadhaar Number', report.aadhaarNumber || '—', 'PAN Card Number', report.panNumber || '—'],
          ['Registered Address', report.address || '—', 'Notes / Remarks', report.notes || '—'],
        ],
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.3, cellPadding: { top: 3.6, right: 5, bottom: 3.6, left: 5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
        headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.4 },
        columnStyles: {
          0: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
          1: { cellWidth: 287, fontStyle: 'bold' },
          2: { cellWidth: 108, fontStyle: 'bold', fillColor: [248, 243, 233], textColor: [92, 20, 43] },
          3: { cellWidth: 287, fontStyle: 'bold' },
        },
        didDrawPage: (d) => {
          ensurePageBanner(d.pageNumber, bannerTitle, bannerRightTop, bannerRightSub);
          drawFooter(d.pageNumber);
        },
      });

      cursorY = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 75) + 7;
      const bankBranch = [report.bankName, report.bankBranch].filter(Boolean).join(' · ') || '—';
      autoTable(doc, {
        startY: cursorY,
        margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
        head: [[{ content: 'BANK ACCOUNT & UPI DETAILS', colSpan: 6 }], ['Account Holder', 'Bank & Branch', 'Account Number', 'IFSC Code', 'MICR Code', 'UPI ID']],
        body: [[report.bankAccountName || '—', bankBranch, report.bankAccountNumber || '—', report.ifscCode || '—', report.micrCode || '—', report.upiId || '—']],
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.3, cellPadding: { top: 3.6, right: 5, bottom: 3.6, left: 5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
        headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.3 },
        columnStyles: { 0: { cellWidth: 138, fontStyle: 'bold' }, 1: { cellWidth: 162 }, 2: { cellWidth: 132, fontStyle: 'bold' }, 3: { cellWidth: 102, fontStyle: 'bold' }, 4: { cellWidth: 94 }, 5: { cellWidth: 'auto' } },
        didDrawPage: (d) => {
          ensurePageBanner(d.pageNumber, bannerTitle, bannerRightTop, bannerRightSub);
          drawFooter(d.pageNumber);
        },
      });

      cursorY = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 45) + 8;

      if (groups.length > 0) {
        autoTable(doc, {
          startY: cursorY,
          margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
          head: [[{ content: `LOANS BOUGHT & COMPANY SHARE SPLITS (${groups.length} ${groups.length === 1 ? 'Loan' : 'Loans'})`, colSpan: 8 }], ['Loan Code', 'Start Date', 'Freq', 'Company Splits (%)', 'Principal (INR)', 'Collected (INR)', 'Balance Due (INR)', 'Status']],
          body: groups.map(({ summary: ls }) => [
            ls.codeNo || ls.loanId,
            ls.startDate || '—',
            ls.frequency,
            ls.splits.length > 0 ? ls.splits.map((sp) => `${sp.companyCode} ${Number(sp.splitPercent || 0).toFixed(sp.splitPercent % 1 === 0 ? 0 : 1)}% (INR ${pdfNum(sp.splitAmount)})`).join(' · ') : '—',
            pdfNum(ls.principal),
            pdfNum(ls.collected),
            ls.balance === 0 ? '0' : pdfNum(ls.balance),
            ls.status,
          ]),
          foot: [[
            `TOTAL (${groups.length} ${groups.length === 1 ? 'Loan' : 'Loans'})`, '', '', '',
            pdfNum(report.principal),
            pdfNum(report.collected),
            report.balance === 0 ? '0' : pdfNum(report.balance),
            '',
          ]],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: { font: 'helvetica', fontSize: 7.2, cellPadding: { top: 3.4, right: 4.5, bottom: 3.4, left: 4.5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
          headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.2 },
          footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.3 },
          alternateRowStyles: { fillColor: [251, 248, 242] },
          columnStyles: { 0: { cellWidth: 66, halign: 'center', fontStyle: 'bold' }, 1: { cellWidth: 66, halign: 'center' }, 2: { cellWidth: 50, halign: 'center' }, 3: { cellWidth: 'auto', fontStyle: 'bold' }, 4: { cellWidth: 74, halign: 'right', fontStyle: 'bold' }, 5: { cellWidth: 70, halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] }, 6: { cellWidth: 76, halign: 'right', fontStyle: 'bold' }, 7: { cellWidth: 54, halign: 'center', fontStyle: 'bold' } },
          didParseCell: (hookData) => {
            if (hookData.section === 'foot' && [4, 5, 6].includes(hookData.column.index)) {
              hookData.cell.styles.halign = 'right';
            }
          },
          didDrawPage: (d) => {
            ensurePageBanner(d.pageNumber, bannerTitle, bannerRightTop, bannerRightSub);
            drawFooter(d.pageNumber);
          },
        });
        cursorY = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 45) + 8;
      }

      if (mTotals.length > 0) {
        autoTable(doc, {
          startY: cursorY,
          margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
          head: [[{ content: `MONTH-WISE COLLECTION SUMMARY (${mTotals.length} ${mTotals.length === 1 ? 'Month' : 'Months'})`, colSpan: 5 }], ['Month', 'Transactions', 'Due (INR)', 'Paid (INR)', 'Pending Balance (INR)']],
          body: mTotals.map(([m, t]) => [
            formatMonth(m),
            String(t.count),
            pdfNum(t.due),
            pdfNum(t.paid),
            t.due - t.paid <= 0 ? '0' : pdfNum(t.due - t.paid),
          ]),
          foot: [[
            `TOTAL (${mTotals.length} ${mTotals.length === 1 ? 'Month' : 'Months'})`,
            String(entries.length),
            pdfNum(report.principal),
            pdfNum(report.collected),
            report.balance === 0 ? '0' : pdfNum(report.balance),
          ]],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: { font: 'helvetica', fontSize: 7.2, cellPadding: { top: 3.2, right: 5, bottom: 3.2, left: 5 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
          headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.2 },
          footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.3 },
          alternateRowStyles: { fillColor: [251, 248, 242] },
          columnStyles: { 0: { cellWidth: 170, fontStyle: 'bold' }, 1: { cellWidth: 90, halign: 'center' }, 2: { cellWidth: 175, halign: 'right', fontStyle: 'bold' }, 3: { cellWidth: 175, halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] }, 4: { cellWidth: 'auto', halign: 'right', fontStyle: 'bold' } },
          didParseCell: (hookData) => {
            if (hookData.section === 'foot') {
              if (hookData.column.index === 1) hookData.cell.styles.halign = 'center';
              if ([2, 3, 4].includes(hookData.column.index)) hookData.cell.styles.halign = 'right';
            }
          },
          didDrawPage: (d) => {
            ensurePageBanner(d.pageNumber, bannerTitle, bannerRightTop, bannerRightSub);
            drawFooter(d.pageNumber);
          },
        });
        cursorY = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 45) + 9;
      }

      // Render Individual Loan-By-Loan Ledger Tables (Exact Match to UI Cards)
      groups.forEach((group, gIdx) => {
        const ls = group.summary;
        const splitsTxt = ls.splits.length > 0
          ? ls.splits.map((sp) => `${sp.companyCode} ${Number(sp.splitPercent || 0).toFixed(sp.splitPercent % 1 === 0 ? 0 : 1)}% (INR ${pdfNum(sp.splitAmount)})`).join(' · ')
          : 'No splits';
        const loanTitle = `LOAN ${gIdx + 1} OF ${groups.length}: ${ls.codeNo || ls.loanId}  ·  ${ls.frequency} · ${ls.status}  ·  Splits: ${splitsTxt}`;

        if (cursorY > pageHeight - 95) {
          doc.addPage();
          cursorY = 74;
        }

        autoTable(doc, {
          startY: cursorY,
          margin: { left: marginX, right: marginX, top: 72, bottom: 34 },
          head: [[{ content: loanTitle, colSpan: 10 }], [
            '#', 'EMI #', 'Due Date', 'Recd Date', 'Follow-Up', 'Status', 'Mode / Ref / Notes', 'Due (INR)', 'Paid (INR)', 'Running Bal. (INR)',
          ]],
          body: group.entries.map((e, idx) => {
            const refNotes = [
              e.reference || '',
              e.depositName ? `By: ${e.depositName}` : '',
              e.remarks ? `Note: ${e.remarks}` : '',
            ].filter(Boolean).join(' · ') || '—';
            return [
              String(idx + 1),
              `#${e.sequence}`,
              e.dueDate ? formatDate(e.dueDate) : '—',
              e.receivedDate ? formatDate(e.receivedDate) : '—',
              e.followUpDate ? formatDate(e.followUpDate) : '—',
              e.status,
              refNotes,
              pdfNum(e.amountDue),
              pdfNum(e.amountPaid),
              e.runningBalance === 0 ? '0' : pdfNum(e.runningBalance),
            ];
          }),
          foot: [[
            '',
            `${ls.codeNo || ls.loanId} SUBTOTAL`,
            `${group.entries.length} ${group.entries.length === 1 ? 'Entry' : 'Entries'}`,
            '', '', '', '',
            pdfNum(ls.principal),
            pdfNum(ls.collected),
            ls.balance === 0 ? '0' : pdfNum(ls.balance),
          ]],
          showFoot: 'lastPage',
          theme: 'grid',
          styles: { font: 'helvetica', fontSize: 7.2, cellPadding: { top: 3.6, right: 4, bottom: 3.6, left: 4 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle' },
          headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.2 },
          footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.3 },
          alternateRowStyles: { fillColor: [251, 248, 242] },
          columnStyles: {
            0: { cellWidth: 22, halign: 'center' },
            1: { cellWidth: 38, halign: 'center', fontStyle: 'bold' },
            2: { cellWidth: 66, halign: 'center' },
            3: { cellWidth: 66, halign: 'center' },
            4: { cellWidth: 62, halign: 'center' },
            5: { cellWidth: 56, halign: 'center', fontStyle: 'bold' },
            6: { cellWidth: 'auto', halign: 'left' },
            7: { cellWidth: 76, halign: 'right', fontStyle: 'bold' },
            8: { cellWidth: 72, halign: 'right', fontStyle: 'bold' },
            9: { cellWidth: 82, halign: 'right', fontStyle: 'bold' },
          },
          didParseCell: (hookData) => {
            const col = hookData.column.index;
            if ((hookData.section === 'head' && hookData.row.index === 1) || hookData.section === 'foot') {
              if ([0, 1, 2, 3, 4, 5].includes(col)) hookData.cell.styles.halign = 'center';
              if ([7, 8, 9].includes(col)) hookData.cell.styles.halign = 'right';
            }
            if (hookData.section === 'body') {
              if (col === 8) {
                const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
                hookData.cell.styles.textColor = v > 0 ? [4, 120, 87] : [100, 116, 139];
              }
              if (col === 9) {
                const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
                hookData.cell.styles.textColor = v > 0 ? [190, 18, 60] : [4, 120, 87];
              }
              if (col === 5) {
                const st = String(hookData.cell.raw || '').toLowerCase();
                if (st === 'cleared' || st === 'paid') {
                  hookData.cell.styles.textColor = [5, 150, 105];
                  hookData.cell.styles.fillColor = [236, 253, 245];
                } else if (st === 'partial') {
                  hookData.cell.styles.textColor = [3, 105, 161];
                  hookData.cell.styles.fillColor = [239, 246, 255];
                } else if (st === 'overdue' || st.includes('bounce')) {
                  hookData.cell.styles.textColor = [190, 18, 60];
                  hookData.cell.styles.fillColor = [255, 241, 242];
                } else {
                  hookData.cell.styles.textColor = [180, 83, 9];
                  hookData.cell.styles.fillColor = [254, 249, 235];
                }
              }
            }
          },
          didDrawPage: (d) => {
            ensurePageBanner(d.pageNumber, bannerTitle, bannerRightTop, bannerRightSub);
            drawFooter(d.pageNumber);
          },
        });
        cursorY = ((doc as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || cursorY + 60) + 10;
      });

      if (groups.length > 1) {
        if (cursorY > pageHeight - 60) {
          doc.addPage();
          ensurePageBanner(doc.getNumberOfPages(), bannerTitle, bannerRightTop, bannerRightSub);
          drawFooter(doc.getNumberOfPages());
          cursorY = 74;
        }
        doc.setFillColor(245, 233, 204);
        doc.setDrawColor(112, 26, 53);
        doc.setLineWidth(0.9);
        doc.roundedRect(marginX, cursorY, pageWidth - marginX * 2, 26, 4, 4, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(92, 20, 43);
        doc.text(
          `GRAND TOTAL (${groups.length} Loans · ${entries.length} Entries)`,
          marginX + 12,
          cursorY + 16
        );
        doc.text(
          `Principal: ${pdfMoney(report.principal)}    |    Collected: ${pdfMoney(report.collected)}    |    Balance Due: ${pdfMoney(report.balance)}`,
          pageWidth - marginX - 12,
          cursorY + 16,
          { align: 'right' }
        );
      }
    };

    if (ledgerOnly) {
      reports.forEach((report, idx) => renderCustomerLedgerPage(report, idx > 0));
    } else {
      const pdfTotals = reports.reduce(
        (acc, report) => ({
          principal: acc.principal + report.principal,
          collected: acc.collected + report.collected,
          balance: acc.balance + report.balance,
          loans: acc.loans + report.loanCount,
        }),
        { principal: 0, collected: 0, balance: 0, loans: 0 }
      );
      drawBanner(
        'MASTER REPORT — CUSTOMER SUMMARY, KYC, BANKING, SPLITS & LEDGERS',
        `${reports.length} ${reports.length === 1 ? 'Client' : 'Clients'}`,
        `Generated ${generatedStr}`
      );
      const kpiEndY = drawKpiRow(73, [
        { label: 'CLIENTS IN REPORT', value: `${reports.length}`, sub: `${pdfTotals.loans} Total Loan Contracts`, accent: [112, 26, 53] },
        { label: 'TOTAL PRINCIPAL DUE', value: pdfMoney(pdfTotals.principal), sub: 'Across selected ledgers', accent: [180, 125, 30] },
        { label: 'TOTAL COLLECTED', value: pdfMoney(pdfTotals.collected), sub: pdfTotals.principal > 0 ? `${Math.round((pdfTotals.collected / pdfTotals.principal) * 100)}% collected` : '—', accent: [4, 120, 87] },
        { label: 'PENDING BALANCE DUE', value: pdfMoney(pdfTotals.balance), sub: 'Outstanding receivables', accent: pdfTotals.balance > 0 ? [190, 18, 60] : [4, 120, 87] },
      ]);

      autoTable(doc, {
        startY: kpiEndY + 12,
        margin: { left: marginX, right: marginX, top: 70, bottom: 34 },
        head: [[
          '#', 'Code', 'Customer Name', 'City · Mobile', 'KYC & Bank / UPI',
          'Loans', 'Company Splits (%)', 'Principal', 'Collected', 'Balance Due', 'Status',
        ]],
        body: reports.map((r, index) => {
          const kycBankStr = [
            r.aadhaarNumber ? `Aadhaar: ${r.aadhaarNumber}` : '',
            r.panNumber ? `PAN: ${r.panNumber}` : '',
            r.bankName ? `Bank: ${r.bankName}${r.bankAccountNumber ? ` (${r.bankAccountNumber})` : ''}` : '',
            r.upiId ? `UPI: ${r.upiId}` : '',
          ].filter(Boolean).join('\n') || '—';
          const placePhone = [r.place || '—', r.phone || '', r.address || ''].filter(Boolean).join('\n');
          return [
            String(index + 1),
            r.codeNo || r.id,
            r.name,
            placePhone,
            kycBankStr,
            String(r.loanCount),
            r.companySplitsLabel || '—',
            pdfNum(r.principal),
            pdfNum(r.collected),
            r.balance === 0 ? '0' : pdfNum(r.balance),
            r.status,
          ];
        }),
        foot: [[
          '', '', `TOTAL · ${reports.length} Clients`, '', '',
          String(pdfTotals.loans),
          '',
          pdfNum(pdfTotals.principal),
          pdfNum(pdfTotals.collected),
          pdfNum(pdfTotals.balance),
          '',
        ]],
        showFoot: 'lastPage',
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 7.1, cellPadding: { top: 4, right: 3.8, bottom: 4, left: 3.8 }, lineColor: [226, 217, 200], lineWidth: 0.45, textColor: [30, 41, 59], valign: 'middle', overflow: 'linebreak' },
        headStyles: { fillColor: [92, 20, 43], textColor: [238, 216, 161], fontStyle: 'bold', fontSize: 7.1 },
        footStyles: { fillColor: [245, 233, 204], textColor: [92, 20, 43], fontStyle: 'bold', fontSize: 7.4 },
        alternateRowStyles: { fillColor: [251, 248, 242] },
        columnStyles: {
          0: { cellWidth: 20, halign: 'center' },
          1: { cellWidth: 60, halign: 'center', fontStyle: 'bold' },
          2: { cellWidth: 92, fontStyle: 'bold', textColor: [92, 20, 43] },
          3: { cellWidth: 88 },
          4: { cellWidth: 132 },
          5: { cellWidth: 32, halign: 'center', fontStyle: 'bold' },
          6: { cellWidth: 112, fontStyle: 'bold' },
          7: { cellWidth: 68, halign: 'right', fontStyle: 'bold' },
          8: { cellWidth: 64, halign: 'right', fontStyle: 'bold', textColor: [4, 120, 87] },
          9: { cellWidth: 70, halign: 'right', fontStyle: 'bold' },
          10: { cellWidth: 'auto', halign: 'center', fontStyle: 'bold' },
        },
        didParseCell: (hookData) => {
          const col = hookData.column.index;
          if (hookData.section === 'head' || hookData.section === 'foot') {
            if ([0, 1, 5, 10].includes(col)) hookData.cell.styles.halign = 'center';
            if ([7, 8, 9].includes(col)) hookData.cell.styles.halign = 'right';
          }
          if (hookData.section === 'body' && col === 9) {
            const v = Number(String(hookData.cell.raw || '').replace(/[^\d]/g, ''));
            hookData.cell.styles.textColor = v > 0 ? [190, 18, 60] : [4, 120, 87];
          }
        },
        didDrawPage: (d) => drawFooter(d.pageNumber),
      });

      reports.forEach((report) => renderCustomerLedgerPage(report, true));
    }

    const name = reports.length === 1 ? reports[0].name : selectedCustomerIds.size ? `selected_${reports.length}_customers` : 'all_customers';
    doc.save(`ASR_${safeFileName(name)}_${ledgerOnly ? 'ledger' : 'master_report'}.pdf`);
    showToast('PDF downloaded', `${reports.length} customer report${reports.length === 1 ? '' : 's'} exported.`, 'success');
  };

  const currentTabMeta = useMemo(
    () => TABS.find((t) => t.id === activeReportTab) || TABS[0],
    [activeReportTab]
  );

  return <div className={`${styles.reportsScope} space-y-4 sm:space-y-5 pb-8`}>
    {/* ── Executive Report Navigator (Single Clean Button Strip Across Mobile & Desktop — Zero Duplicates) ── */}
    <nav className={`${styles.reportNavCard} rounded-2xl`}>
      <div className={styles.headerAccentBar} />
      <div className={`${styles.reportNavHeader} px-3.5 py-2.5 sm:px-5 flex items-center justify-between gap-2 pl-4 sm:pl-5`}>
        <div className="flex items-center gap-2 min-w-0">
          <span className={`${styles.reportsHeroIcon} w-7 h-7 rounded-lg flex items-center justify-center shrink-0`}>
            <FileBarChart className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0">
            <span className="text-[10.5px] sm:text-[11px] font-extrabold uppercase tracking-[0.12em] sm:tracking-[0.14em] text-[#C5A059] font-mono block leading-none truncate">
              Financial Reports Suite
            </span>
            <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
              {currentTabMeta.description}
            </span>
          </div>
        </div>
        <span className="text-[10px] font-mono font-bold px-2 sm:px-2.5 py-0.5 rounded-full bg-[#C5A059]/12 text-[#C5A059] border border-[#C5A059]/30 whitespace-nowrap shrink-0">
          {TABS.length} Reports
        </span>
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-2.5 sm:flex-wrap sm:overflow-visible sm:p-3 sm:px-4">
        {TABS.map((tab) => (
          <React.Fragment key={tab.id}>
            {tab.dividerBefore && (
              <div className="my-1 mx-0.5 w-px self-stretch bg-[var(--border)] hidden lg:block" />
            )}
            <button
              type="button"
              title={tab.description}
              onClick={() => handleSelectReportTab(tab.id)}
              className={`${styles.reportTabPill} ${
                activeReportTab === tab.id ? styles.reportTabPillActive : ''
              } inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11px] font-semibold cursor-pointer shrink-0`}
            >
              <span>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          </React.Fragment>
        ))}
      </div>
    </nav>

    {/* Render active tab */}
    {activeReportTab === 'balance-sheet' && <BalanceSheet />}
    {activeReportTab === 'trial-balance' && <TrialBalance />}
    {activeReportTab === 'day-book' && <DayBook />}
    {activeReportTab === 'journal-book' && <JournalBook />}
    {activeReportTab === 'ageing' && <AgeingReport />}
    {activeReportTab === 'monthly' && <MonthlyCollectionSummary />}
    {activeReportTab === 'statement' && <AccountStatement />}
    {activeReportTab === 'company-ledger' && <CompanySyndicationReport />}
    {activeReportTab === 'pnl' && <PortfolioPnL />}
    {activeReportTab === 'receipt-book' && <CashReceiptBook />}
    {activeReportTab === 'loan-ledger' && <LoanLedger />}
    {activeReportTab === 'bounce-register' && <BounceReturnRegister />}
    {activeReportTab === 'area-wise' && <AreaWiseReport />}
    {activeReportTab === 'foreclosure' && <ForeclosureStatement />}

    {/* Master Report (existing — shown only when master tab is active) */}
    {activeReportTab === 'master' && <>
      <section className={`${styles.reportsHeroCard} rounded-2xl p-4 sm:p-6`}>
        <div className={styles.headerAccentBar} />
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pl-2">
          <div className="flex items-start gap-3 min-w-0">
            <div className={`${styles.reportsHeroIcon} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
              <FileBarChart className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#C5A059] font-mono">
                Financial Reporting
              </p>
              <div className="mt-0.5 flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 font-serif">
                  Master Report &amp; Ledger
                </h1>
                <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/35 px-2.5 py-0.5 text-[11px] font-mono font-bold text-[#C5A059]">
                  {customerReports.length} {customerReports.length === 1 ? 'Client' : 'Clients'}
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-xs sm:text-sm text-slate-500">
                Customer-wise financial statements with date-wise ledger details, running balances, and downloadable reports.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap shrink-0">
            <button
              type="button"
              onClick={() => exportPdf(exportTargets, false)}
              disabled={!exportTargets.length}
              className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-rose-500 shrink-0" />
              <span>
                {selectedCustomerIds.size > 0
                  ? `Export PDF (${selectedCustomerIds.size})`
                  : 'Export PDF'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => exportExcel(exportTargets, false)}
              disabled={!exportTargets.length}
              className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 whitespace-nowrap px-2.5 py-2 sm:px-4 sm:py-2.5 text-[11px] sm:text-xs font-extrabold cursor-pointer disabled:opacity-45`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-emerald-500 shrink-0" />
              <span>
                {selectedCustomerIds.size > 0
                  ? `Export Excel (${selectedCustomerIds.size})`
                  : 'Export Excel'}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5 border-t border-[var(--border)] pt-4">
          <MetricCard label="Total Principal" value={formatINR(totals.principal)} tone="maroon" />
          <MetricCard label="Total Collected" value={formatINR(totals.collected)} tone="green" />
          <MetricCard label="Total Balance" value={formatINR(totals.balance)} tone="rose" />
          <MetricCard label="Active Customers" value={String(activeCount)} tone="amber" />
          <MetricCard label="Closed Customers" value={String(closedCount)} tone="slate" className="col-span-2 sm:col-span-1" />
        </div>
      </section>

      <section className={`${styles.reportsSurface} rounded-2xl p-3.5 sm:p-4 space-y-3.5`}>
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end xl:justify-between">
          <div className="relative min-w-0 flex-1 xl:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search customer, loan, code or reference..."
              className={`${styles.searchInput} w-full h-10 rounded-xl pl-10 pr-3 text-xs outline-none`}
            />
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-end gap-2.5">
            <SelectField label="Company" value={companyFilter} onChange={setCompanyFilter}>
              <option value="ALL">All Companies</option>
              {companyOptions.map((c) => (
                <option key={c.code} value={c.code}>{c.label}</option>
              ))}
            </SelectField>
            <SelectField label="Month" value={month} onChange={setMonth}>
              <option value="all">All months</option>
              {months.map((value) => (
                <option key={value} value={value}>{formatMonth(value)}</option>
              ))}
            </SelectField>
            <DateRangePicker
              label="Ledger Date Range"
              value={{ startDate: fromDate || null, endDate: toDate || null, presetLabel: 'custom' }}
              onChange={(range) => {
                setFromDate(range.startDate || '');
                setToDate(range.endDate || '');
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-3">
          <Filter className="h-3.5 w-3.5 text-[#C5A059] shrink-0" />
          <StatusChip label="All" count={allCustomerReports.length} active={status === 'All statuses'} onClick={() => setStatus('All statuses')} />
          {statusOptions.map((value) => (
            <StatusChip key={value} label={value} count={allCustomerReports.filter((report) => report.status === value).length} active={status === value} onClick={() => setStatus(value)} />
          ))}
          {(query || companyFilter !== 'ALL' || month !== 'all' || fromDate || toDate || status !== 'All statuses') && (
            <button type="button" onClick={clearFilters} className="ml-auto inline-flex items-center gap-1.5 text-[11px] font-bold text-[#C5A059] hover:underline cursor-pointer">
              Reset filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-slate-500">
          <span>
            {isLoading
              ? 'Syncing records…'
              : `Showing ${customerReports.length} customer${customerReports.length === 1 ? '' : 's'} from ${dateFilteredRows.length} ledger transaction${dateFilteredRows.length === 1 ? '' : 's'}${companyFilter !== 'ALL' ? ` · Company: ${companyFilter}` : ''}`}
          </span>
          {selectedCustomerIds.size > 0 && (
            <span className="font-bold text-[#C5A059] px-2 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/30">
              {selectedCustomerIds.size} selected for export
            </span>
          )}
        </div>
      </section>

      <section className={`${styles.reportsSurface} overflow-hidden rounded-2xl`}>
        <div className={`${styles.reportNavHeader} flex flex-wrap items-center justify-between gap-2 px-4 py-3.5 sm:px-5`}>
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 font-serif">
              <FileBarChart className="h-4 w-4 text-[#C5A059] shrink-0" /> Customer Master Report
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Tick rows to export selected customers, or click any row to open its full KYC, Bank, Splits &amp; Ledger view.
            </p>
          </div>
          <span className="inline-flex shrink-0 rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#C5A059]">
            {customerReports.length} customers
          </span>
        </div>

        {/* Unified Responsive Excel Box-Grid Table (Desktop & Mobile Horizontal Scroll) */}
        <div className="overflow-x-auto">
          <table className={`${styles.excelTable} min-w-[960px] xl:min-w-full xl:table-fixed`}>
            <thead>
              <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.08em]`}>
                <th className={`${styles.excelTh} w-[42px] xl:w-[4%] text-center`}>
                  <input
                    ref={selectAllCustomersRef}
                    type="checkbox"
                    aria-label="Select all visible customers"
                    checked={allVisibleSelected}
                    onChange={toggleAllCustomers}
                    className={styles.excelCheckbox}
                  />
                </th>
                <th className={`${styles.excelTh} w-[46px] xl:w-[4.5%] text-center`}>#</th>
                <th className={`${styles.excelTh} min-w-[200px] xl:w-[20.5%] text-left`}>Customer &amp; Code</th>
                <th className={`${styles.excelTh} min-w-[90px] xl:w-[9%] text-left`}>Place</th>
                <th className={`${styles.excelTh} w-[68px] xl:w-[6.5%] text-center`}>Loans</th>
                <th className={`${styles.excelTh} min-w-[210px] xl:w-[19%] text-left`}>Company Splits (%)</th>
                <th className={`${styles.excelTh} min-w-[112px] xl:w-[10%] text-right`}>Principal</th>
                <th className={`${styles.excelTh} min-w-[104px] xl:w-[10%] text-right`}>Collected</th>
                <th className={`${styles.excelTh} min-w-[108px] xl:w-[10%] text-right`}>Balance</th>
                <th className={`${styles.excelTh} w-[76px] xl:w-[6.5%] text-center`}>Status</th>
              </tr>
            </thead>
            <tbody>
              {customerReports.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-6 py-16 text-center text-sm text-slate-500">
                    No customer records match these filters.
                  </td>
                </tr>
              ) : (
                customerReports.map((report, index) => (
                  <CustomerTableRow key={report.id} report={report} index={index} selected={selectedCustomerIds.has(report.id)} onToggle={() => toggleCustomer(report.id)} onView={() => setLedger(report)} />
                ))
              )}
            </tbody>
            <tfoot>
              <tr className={`${styles.excelFooterRow} text-xs`}>
                <td className={styles.excelTd} />
                <td className={styles.excelTd} />
                <td className={styles.excelTd}>TOTAL · {customerReports.length} clients</td>
                <td className={styles.excelTd} />
                <td className={`${styles.excelTd} text-center font-mono`}>
                  {customerReports.reduce((s, r) => s + r.loanCount, 0)}
                </td>
                <td className={styles.excelTd} />
                <td className={`${styles.excelTd} text-right font-mono`}>{formatINR(totals.principal)}</td>
                <td className={`${styles.excelTd} text-right font-mono text-emerald-600`}>{formatINR(totals.collected)}</td>
                <td className={`${styles.excelTd} text-right font-mono text-rose-500`}>{formatINR(totals.balance)}</td>
                <td className={styles.excelTd} />
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {ledgerCustomer && <LedgerDrawer report={ledgerCustomer} onClose={() => setLedgerCustomer(null)} onPdf={(rows) => exportPdf([reportForTransactions(ledgerCustomer, rows)], true)} onExcel={(rows) => exportExcel([reportForTransactions(ledgerCustomer, rows)], true)} />}
    </>}
  </div>;
};

function MetricCard({
  label,
  value,
  subtitle,
  tone,
  className = '',
}: {
  label: string;
  value: string;
  subtitle?: string;
  tone: 'maroon' | 'green' | 'rose' | 'amber' | 'slate' | 'blue' | 'violet';
  className?: string;
}) {
  const toneConfigs = {
    maroon: { card: styles.kpiMaroon, label: 'text-[#701A35]', value: 'text-[#701A35]' },
    green: { card: styles.kpiEmerald, label: 'text-emerald-800', value: 'text-emerald-700' },
    rose: { card: styles.kpiRose, label: 'text-rose-800', value: 'text-rose-600' },
    amber: { card: styles.kpiAmber, label: 'text-amber-800', value: 'text-amber-600' },
    slate: { card: styles.kpiIndigo, label: 'text-indigo-800', value: 'text-indigo-700' },
    blue: { card: styles.kpiIndigo, label: 'text-blue-800', value: 'text-blue-700' },
    violet: { card: styles.kpiIndigo, label: 'text-violet-800', value: 'text-violet-700' },
  };

  const config = toneConfigs[tone] || toneConfigs.maroon;

  return (
    <div className={`${styles.kpiCard} ${config.card} ${className}`}>
      <span className={`text-[10px] font-bold uppercase tracking-wider font-mono block ${config.label}`}>
        {label}
      </span>
      <div>
        <span className={`font-black text-lg sm:text-xl tracking-tight block font-mono ${config.value}`}>
          {value}
        </span>
      </div>
      {subtitle && (
        <span className="text-[10px] block truncate text-slate-500 font-medium">
          {subtitle}
        </span>
      )}
    </div>
  );
}

function StatusChip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`${styles.statusChip} ${active ? styles.statusChipActive : ''} rounded-full px-3 py-1.5 text-[11px] font-bold cursor-pointer inline-flex items-center gap-1`}
    >
      <span>{label}</span>
      <span className={active ? 'text-[#EED8A1]' : 'text-slate-400'}>{count}</span>
    </button>
  );
}

function SelectField({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  const options = React.Children.toArray(children).flatMap((child) => {
    if (!React.isValidElement<{ value?: string; children?: React.ReactNode }>(child)) return [];
    return [{ value: String(child.props.value ?? ''), label: String(child.props.children ?? '') }];
  });
  return (
    <label className="block min-w-[140px] text-[9px] font-mono font-bold uppercase tracking-[0.1em] text-slate-500">
      {label}
      <CustomSelect
        value={value}
        onChange={onChange}
        options={options}
        buttonClassName="mt-1 h-10 rounded-xl px-3 text-xs"
        menuClassName="min-w-full"
        size="md"
      />
    </label>
  );
}

function CustomerTableRow({ report, index, selected, onToggle, onView }: { report: CustomerReport; index: number; selected: boolean; onToggle: () => void; onView: () => void }) {
  const uniqueSplits = useMemo(() => {
    const map = new Map<string, CustomerLoanSplitSummary['splits'][number]>();
    report.loansSummary.forEach((ls) => {
      ls.splits.forEach((sp) => {
        const key = `${sp.companyId}-${sp.splitPercent}`;
        const cur = map.get(key);
        if (cur) {
          map.set(key, { ...cur, splitAmount: cur.splitAmount + sp.splitAmount });
        } else {
          map.set(key, { ...sp });
        }
      });
    });
    return Array.from(map.values());
  }, [report.loansSummary]);

  return (
    <tr
      onClick={onView}
      className={`${styles.excelRow} ${selected ? styles.excelRowSelected : ''} cursor-pointer group`}
    >
      <td className={`${styles.excelTd} text-center`} onClick={(e) => e.stopPropagation()}>
        <input type="checkbox" aria-label={`Select ${report.name}`} checked={selected} onChange={onToggle} className={styles.excelCheckbox} />
      </td>
      <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-500`}>{index + 1}</td>
      <td className={styles.excelTd} title="Click row to open KYC, Bank, Splits & Ledger Grid">
        <div className="flex items-start gap-1.5 min-w-0">
          <ChevronRight className="w-3.5 h-3.5 text-[#C5A059] opacity-65 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1">
            <span className="block whitespace-normal break-words text-xs font-bold text-[#701A35] group-hover:underline leading-snug">{report.name}</span>
            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/12 text-amber-800 border border-amber-500/25 font-bold leading-none">
                {report.codeNo || report.id}
              </span>
              {report.phone && (
                <span className="font-mono text-[10px] text-slate-500 whitespace-nowrap">{report.phone}</span>
              )}
            </div>
          </div>
        </div>
      </td>
      <td className={`${styles.excelTd} whitespace-normal break-words font-mono text-[11px] text-slate-600`}>{report.place || '—'}</td>
      <td className={`${styles.excelTd} text-center`}>
        <span
          title={`${report.loanCount} ${report.loanCount === 1 ? 'loan' : 'loans'} bought`}
          className="inline-flex items-center justify-center min-w-[1.75rem] px-2 py-0.5 rounded-full font-mono text-xs font-extrabold bg-[#C5A059]/15 text-[#C5A059] border border-[#C5A059]/35 tabular-nums"
        >
          {report.loanCount}
        </span>
      </td>
      <td className={styles.excelTd}>
        <div className="flex flex-wrap gap-1.5">
          {uniqueSplits.length > 0 ? (
            uniqueSplits.map((sp, idx) => (
              <CompanySplitBadge
                key={`${sp.companyId}-${idx}`}
                size="sm"
                split={{
                  companyId: sp.companyId,
                  companyCode: sp.companyCode,
                  companyName: sp.companyName,
                  splitPercent: sp.splitPercent,
                  splitAmount: sp.splitAmount,
                  isOutsideParty: sp.isOutsideParty,
                }}
              />
            ))
          ) : (
            <span className="font-mono text-[10px] text-slate-400">—</span>
          )}
        </div>
      </td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono text-xs font-semibold text-slate-800`}>{formatINR(report.principal)}</td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono text-xs font-semibold text-emerald-600`}>{formatINR(report.collected)}</td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono text-xs font-bold text-rose-500`}>{formatINR(report.balance)}</td>
      <td className={`${styles.excelTd} text-center`}>
        <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${report.status === 'Closed' ? 'bg-slate-500/15 text-slate-500' : report.status === 'Overdue' ? 'bg-rose-500/15 text-rose-500' : 'bg-emerald-500/15 text-emerald-600'}`}>
          {report.status}
        </span>
      </td>
    </tr>
  );
}

function DrawerInfoItem({ label, value, mono = false }: { label: string; value?: string; mono?: boolean }) {
  return (
    <div className="min-w-0 rounded-lg border border-[var(--border)] bg-[var(--surface-muted)]/75 px-2.5 py-1.5">
      <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.07em] text-slate-400">
        {label}
      </span>
      <span className={`mt-0.5 block text-[11px] font-semibold break-words ${mono ? 'font-mono' : ''} ${value && value !== '—' ? 'text-slate-900' : 'text-slate-400'}`}>
        {value || '—'}
      </span>
    </div>
  );
}

function LedgerEntriesSection({
  entries,
  selectedEntryIds,
  onToggleEntry,
  onToggleEntriesGroup,
  footerLabel,
  totalPrincipal,
  totalCollected,
  totalBalance,
}: {
  entries: LedgerEntry[];
  selectedEntryIds: Set<string>;
  onToggleEntry: (id: string) => void;
  onToggleEntriesGroup: (ids: string[], selectAll: boolean) => void;
  footerLabel: string;
  totalPrincipal: number;
  totalCollected: number;
  totalBalance: number;
}) {
  const selectAllRef = useRef<HTMLInputElement>(null);
  const entryIds = entries.map((e) => e.id);
  const selectedInGroup = entries.filter((e) => selectedEntryIds.has(e.id)).length;
  const allInGroupSelected = entries.length > 0 && selectedInGroup === entries.length;
  const someInGroupSelected = selectedInGroup > 0 && selectedInGroup < entries.length;

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someInGroupSelected;
    }
  }, [someInGroupSelected]);

  return (
    <div className="overflow-x-auto">
      <table className={`${styles.excelTable} min-w-[660px] md:min-w-full md:table-fixed text-left text-[11px] sm:text-[11.5px]`}>
        <thead>
          <tr className={`${styles.excelHeaderRow} text-[9.5px] sm:text-[10px] font-mono uppercase tracking-[0.06em]`}>
            <th className={`${styles.excelTh} w-[34px] md:w-[4%] text-center`}>
              <input
                ref={selectAllRef}
                type="checkbox"
                aria-label="Select ledger rows"
                checked={allInGroupSelected}
                onChange={() => onToggleEntriesGroup(entryIds, !allInGroupSelected)}
                className={styles.excelCheckbox}
              />
            </th>
            <th className={`${styles.excelTh} w-[34px] md:w-[5%] text-center`}>#</th>
            <th className={`${styles.excelTh} min-w-[92px] md:w-[16%]`}>Date</th>
            <th className={`${styles.excelTh} min-w-[152px] md:w-[23%]`}>Loan &amp; Splits</th>
            <th className={`${styles.excelTh} min-w-[82px] md:w-[12%]`}>Mode / Ref</th>
            <th className={`${styles.excelTh} w-[70px] md:w-[10%] text-center`}>Status</th>
            <th className={`${styles.excelTh} min-w-[78px] md:w-[10%] text-right`}>Due</th>
            <th className={`${styles.excelTh} min-w-[72px] md:w-[10%] text-right`}>Paid</th>
            <th className={`${styles.excelTh} min-w-[84px] md:w-[10%] text-right`}>Running Bal.</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, index) => (
            <tr key={entry.id} className={`${styles.excelRow} ${selectedEntryIds.has(entry.id) ? styles.excelRowSelected : ''}`}>
              <td className={`${styles.excelTd} text-center`}>
                <input
                  type="checkbox"
                  aria-label={`Select transaction ${index + 1}`}
                  checked={selectedEntryIds.has(entry.id)}
                  onChange={() => onToggleEntry(entry.id)}
                  className={styles.excelCheckbox}
                />
              </td>
              <td className={`${styles.excelTd} text-center font-mono text-[10.5px] text-slate-500`}>{index + 1}</td>
              <td className={`${styles.excelTd} font-mono whitespace-nowrap`}>
                <span className="block text-[11px] font-semibold text-slate-700 leading-tight">{formatDate(entry.dueDate || entry.date)}</span>
                {entry.receivedDate && (
                  <span className="mt-0.5 block text-[9.5px] text-emerald-600 leading-tight">Recd: {formatDate(entry.receivedDate)}</span>
                )}
              </td>
              <td className={styles.excelTd}>
                <span className="block font-mono text-[11px] font-bold text-slate-700">
                  {entry.codeNo || entry.loanId} · EMI #{entry.sequence}
                </span>
                <span className="mt-0.5 block font-mono text-[10px] text-[#C5A059] whitespace-normal break-words leading-tight">
                  {entry.companySplitsLabel}
                </span>
              </td>
              <td className={`${styles.excelTd} font-mono text-[10.5px] text-slate-500 whitespace-normal break-words`}>
                {entry.reference || '—'}
              </td>
              <td className={`${styles.excelTd} text-center`}>
                <span className={`inline-flex rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                  isPaid(entry.status)
                    ? 'bg-emerald-500/15 text-emerald-600'
                    : entry.status.toLowerCase() === 'partial'
                      ? 'bg-sky-500/15 text-sky-400'
                      : 'bg-amber-500/15 text-amber-500'
                }`}>
                  {entry.status}
                </span>
              </td>
              <td className={`${styles.excelTd} text-right font-mono text-[11px] font-semibold text-slate-700 whitespace-nowrap`}>{formatINR(entry.amountDue)}</td>
              <td className={`${styles.excelTd} text-right font-mono text-[11px] font-semibold text-emerald-600 whitespace-nowrap`}>{formatINR(entry.amountPaid)}</td>
              <td className={`${styles.excelTd} text-right font-mono text-[11px] font-bold text-rose-500 whitespace-nowrap`}>{formatINR(entry.runningBalance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className={`${styles.excelFooterRow} text-xs`}>
            <td className={styles.excelTd} />
            <td colSpan={5} className={styles.excelTd}>{footerLabel}</td>
            <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>{formatINR(totalPrincipal)}</td>
            <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>{formatINR(totalCollected)}</td>
            <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>{formatINR(totalBalance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function LedgerDrawer({ report, onClose, onPdf, onExcel }: { report: CustomerReport; onClose: () => void; onPdf: (rows: LedgerRow[]) => void; onExcel: (rows: LedgerRow[]) => void }) {
  const entries = makeLedgerEntries(report);
  const hasMultipleLoans = report.loansSummary.length > 1;
  const [selectedLoanId, setSelectedLoanId] = useState<string>('ALL');
  const [selectedEntryIds, setSelectedEntryIds] = useState<Set<string>>(new Set());

  const loanGroups = useMemo(() => buildLoanLedgerGroups(report), [report]);

  const activeLoanGroup = selectedLoanId === 'ALL'
    ? null
    : loanGroups.find((g) => g.summary.loanId === selectedLoanId) || null;
  const visibleEntries = activeLoanGroup ? activeLoanGroup.entries : entries;
  const selectedEntries = visibleEntries.filter((entry) => selectedEntryIds.has(entry.id));
  const exportEntries = selectedEntries.length > 0 ? selectedEntries : visibleEntries;

  const toggleEntry = (id: string) => setSelectedEntryIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleEntriesGroup = (ids: string[], selectAll: boolean) => setSelectedEntryIds((current) => {
    const next = new Set(current);
    ids.forEach((id) => {
      if (selectAll) next.add(id);
      else next.delete(id);
    });
    return next;
  });
  const selectLoan = (loanId: string) => {
    setSelectedLoanId((prev) => (prev === loanId ? 'ALL' : loanId));
  };
  const monthlyTotals = Array.from(entries.reduce((map, entry) => { const month = dateKey(entry.date).slice(0, 7) || 'Unknown'; const current = map.get(month) || { due: 0, paid: 0, count: 0 }; current.due += entry.amountDue; current.paid += entry.amountPaid; current.count += 1; map.set(month, current); return map; }, new Map<string, { due: number; paid: number; count: number }>())).sort((a, b) => b[0].localeCompare(a[0]));
  const bankBranchCombined = [report.bankName, report.bankBranch].filter(Boolean).join(' · ');

  return (
    <ModalFrame onClose={onClose} aria-label="Customer Master Ledger Grid" className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/75 backdrop-blur-xs">
      <div className={`${styles.reportsSurface} relative flex w-full max-w-6xl max-h-[92dvh] flex-col overflow-hidden rounded-2xl border border-[#C5A059]/40 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_32px_rgba(197,160,89,0.14)]`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />
        <header className={`${styles.reportNavHeader} flex flex-col sm:flex-row sm:items-center sm:justify-between px-3.5 py-3 sm:px-5 sm:py-3.5 gap-2.5 shrink-0`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap min-w-0 flex-1">
                <span className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059] whitespace-nowrap">Master Ledger &amp; Dossier Grid</span>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-800 border border-amber-500/30 font-bold leading-none whitespace-nowrap">
                  {report.codeNo || report.id}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#C5A059]/15 text-[#C5A059] border border-[#C5A059]/30 font-bold leading-none whitespace-nowrap">
                  {report.loanCount} {report.loanCount === 1 ? 'Loan' : 'Loans'}
                </span>
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="sm:hidden rounded-lg p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-500/10 border border-transparent hover:border-[#C5A059]/35 transition-all cursor-pointer shrink-0">
                <X className="h-5 w-5" />
              </button>
            </div>
            <h2 className="mt-1 text-base sm:text-lg font-bold text-slate-900 font-serif whitespace-normal break-words leading-snug" title={report.name}>{report.name}</h2>
            <p className="font-mono text-[10px] text-slate-400 whitespace-normal break-words">
              {report.id} · {report.place || '—'}{report.phone ? ` · ${report.phone}` : ''}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex items-center gap-1.5 sm:gap-2 shrink-0 w-full sm:w-auto">
            <button type="button" onClick={() => onPdf(exportEntries)} className={`${styles.exportPdfBtn} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-extrabold cursor-pointer whitespace-nowrap`}>
              <FileText className="h-3.5 w-3.5 text-rose-500 shrink-0" /> <span>{selectedEntries.length ? `PDF (${selectedEntries.length})` : activeLoanGroup ? `Export ${activeLoanGroup.summary.codeNo} PDF` : 'Export PDF'}</span>
            </button>
            <button type="button" onClick={() => onExcel(exportEntries)} className={`${styles.exportExcelBtn} inline-flex items-center justify-center gap-1.5 px-3 py-2 text-[11px] font-extrabold cursor-pointer whitespace-nowrap`}>
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500 shrink-0" /> <span>{selectedEntries.length ? `Excel (${selectedEntries.length})` : activeLoanGroup ? `Export ${activeLoanGroup.summary.codeNo} Excel` : 'Export Excel'}</span>
            </button>
            <button type="button" onClick={onClose} aria-label="Close" className="hidden sm:inline-flex rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-500/10 border border-transparent hover:border-[#C5A059]/35 transition-all cursor-pointer">
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="overflow-y-auto p-2.5 sm:p-5 space-y-3">
          {/* Compact 4-KPI Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <DrawerMetric label="Loans Bought" value={String(report.loanCount)} tone="amber" />
            <DrawerMetric label="Total Principal" value={formatINR(report.principal)} tone="maroon" />
            <DrawerMetric label="Total Collected" value={formatINR(report.collected)} tone="emerald" />
            <DrawerMetric label="Balance Due" value={formatINR(report.balance)} tone="rose" />
          </div>

          {/* Top Balanced 2-Column Info Grid (Identity/KYC & Bank/UPI) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-stretch">
            {/* Top-Left: Identity, Contact & KYC */}
            <div className={`${styles.reportsHeroCard} rounded-xl p-3 space-y-2 flex flex-col justify-between`}>
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#C5A059]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Identity &amp; KYC Details</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">
                    Closing: <strong className="text-indigo-400">{formatINR(report.profileClosingBalance)}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  <DrawerInfoItem label="Mobile" value={report.phone} mono />
                  <DrawerInfoItem label="Place" value={report.place} />
                  <DrawerInfoItem label="Aadhaar" value={report.aadhaarNumber} mono />
                  <DrawerInfoItem label="PAN" value={report.panNumber} mono />
                  <DrawerInfoItem label="Address" value={report.address} />
                  <DrawerInfoItem label="Notes" value={report.notes} />
                </div>
              </div>
            </div>

            {/* Top-Right: Bank Account & UPI */}
            <div className={`${styles.reportsHeroCard} rounded-xl p-3 space-y-2 flex flex-col justify-between`}>
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#C5A059]">
                  <Landmark className="h-3.5 w-3.5" />
                  <span>Bank Account &amp; UPI Details</span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  <DrawerInfoItem label="Holder" value={report.bankAccountName} />
                  <DrawerInfoItem label="Bank & Branch" value={bankBranchCombined} />
                  <DrawerInfoItem label="Account No" value={report.bankAccountNumber} mono />
                  <DrawerInfoItem label="IFSC / MICR" value={[report.ifscCode, report.micrCode].filter(Boolean).join(' / ')} mono />
                  <div className="col-span-2 sm:col-span-2">
                    <DrawerInfoItem label="UPI ID" value={report.upiId} mono />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Middle Compact Excel Grids (Loans & Company Share Splits + Month-Wise Totals) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
            {/* Middle-Left: Loans & Company Share Splits (Clickable to Isolate Any Loan Ledger) */}
            <div className={styles.boxGridContainer}>
              <div className={`${styles.reportNavHeader} flex items-center justify-between gap-2 px-3.5 py-2.5`}>
                <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#C5A059]">
                  <Building2 className="h-3.5 w-3.5" />
                  <span>Loans &amp; Company Share Splits</span>
                </span>
                <span className="font-mono text-[10px] font-bold text-[#C5A059]">
                  {hasMultipleLoans ? 'Click loan row to filter · ' : ''}
                  {report.loansSummary.length} {report.loansSummary.length === 1 ? 'Loan' : 'Loans'}
                </span>
              </div>

              {report.loansSummary.length ? (
                <div className="max-h-80 overflow-x-auto overflow-y-auto">
                  <table className={`${styles.excelTable} min-w-[490px] sm:min-w-full sm:table-fixed text-left text-[11px]`}>
                    <thead>
                      <tr className={`${styles.excelHeaderRow} text-[9.5px] font-mono uppercase tracking-[0.06em]`}>
                        <th className={`${styles.excelTh} min-w-[94px] sm:w-[22%]`}>Loan</th>
                        <th className={`${styles.excelTh} min-w-[162px] sm:w-[34%]`}>Company Splits (%)</th>
                        <th className={`${styles.excelTh} min-w-[78px] sm:w-[15%] text-right`}>Due</th>
                        <th className={`${styles.excelTh} min-w-[74px] sm:w-[14%] text-right`}>Paid</th>
                        <th className={`${styles.excelTh} min-w-[80px] sm:w-[15%] text-right`}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.loansSummary.map((ls) => {
                        const isSelectedLoan = selectedLoanId === ls.loanId;
                        return (
                          <tr
                            key={ls.loanId}
                            onClick={() => hasMultipleLoans && selectLoan(ls.loanId)}
                            className={`${styles.excelRow} ${hasMultipleLoans ? 'cursor-pointer' : ''} ${isSelectedLoan ? styles.excelRowSelected : ''}`}
                          >
                            <td className={styles.excelTd}>
                              <span className="flex items-center gap-1 font-mono text-[11px] font-bold text-[#C5A059] whitespace-nowrap">
                                <span>{ls.codeNo || ls.loanId}</span>
                                {isSelectedLoan && <span className="text-[9px] text-amber-400">●</span>}
                              </span>
                              <span className="block font-mono text-[9.5px] text-slate-500 whitespace-nowrap">
                                {ls.frequency} · {ls.status}
                              </span>
                            </td>
                            <td className={styles.excelTd}>
                              <div className="flex flex-wrap gap-1">
                                {ls.splits.length > 0 ? ls.splits.map((sp, sIdx) => (
                                  <CompanySplitBadge
                                    key={`${sp.companyId}-${sIdx}`}
                                    size="sm"
                                    split={{
                                      companyId: sp.companyId,
                                      companyCode: sp.companyCode,
                                      companyName: sp.companyName,
                                      splitPercent: sp.splitPercent,
                                      splitAmount: sp.splitAmount,
                                      isOutsideParty: sp.isOutsideParty,
                                    }}
                                  />
                                )) : <span className="font-mono text-[10px] text-slate-400">—</span>}
                              </div>
                            </td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-slate-700 whitespace-nowrap`}>{formatINR(ls.principal)}</td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-emerald-600 whitespace-nowrap`}>{formatINR(ls.collected)}</td>
                            <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap ${ls.balance > 0 ? 'text-rose-500' : 'text-slate-400'}`}>{formatINR(ls.balance)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className={`${styles.excelFooterRow} text-[11px]`}>
                        <td colSpan={2} className={styles.excelTd}>
                          TOTAL ({report.loansSummary.length} {report.loansSummary.length === 1 ? 'Loan' : 'Loans'})
                        </td>
                        <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>{formatINR(report.principal)}</td>
                        <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>{formatINR(report.collected)}</td>
                        <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>{formatINR(report.balance)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="p-4 text-xs text-slate-500">No loans linked.</p>
              )}
            </div>

            {/* Middle-Right: Month-Wise Totals (Excel Grid Format) */}
            <div className={styles.boxGridContainer}>
              <div className={`${styles.reportNavHeader} flex items-center justify-between gap-2 px-3.5 py-2.5`}>
                <span className="text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#C5A059]">
                  Month-Wise Totals
                </span>
                <span className="font-mono text-[10px] text-slate-500">
                  {monthlyTotals.length} {monthlyTotals.length === 1 ? 'month' : 'months'} ·{' '}
                  <strong className="text-emerald-600">{formatINR(report.collected)} paid</strong>
                </span>
              </div>
              {monthlyTotals.length ? (
                <div className="max-h-80 overflow-x-auto overflow-y-auto">
                  <table className={`${styles.excelTable} min-w-[390px] sm:min-w-full sm:table-fixed text-left text-[11px]`}>
                    <thead>
                      <tr className={`${styles.excelHeaderRow} text-[9.5px] font-mono uppercase tracking-[0.06em]`}>
                        <th className={`${styles.excelTh} min-w-[86px] sm:w-[31%]`}>Month</th>
                        <th className={`${styles.excelTh} w-[46px] sm:w-[13%] text-center`}>EMIs</th>
                        <th className={`${styles.excelTh} min-w-[82px] sm:w-[19%] text-right`}>Due</th>
                        <th className={`${styles.excelTh} min-w-[74px] sm:w-[18%] text-right`}>Paid</th>
                        <th className={`${styles.excelTh} min-w-[82px] sm:w-[19%] text-right`}>Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyTotals.map(([month, total]) => {
                        const bal = Math.max(0, total.due - total.paid);
                        return (
                          <tr key={month} className={styles.excelRow}>
                            <td className={`${styles.excelTd} font-semibold text-slate-700 whitespace-nowrap`}>{formatMonth(month)}</td>
                            <td className={`${styles.excelTd} text-center font-mono text-slate-500`}>{total.count}</td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-slate-700 whitespace-nowrap`}>{formatINR(total.due)}</td>
                            <td className={`${styles.excelTd} text-right font-mono font-semibold text-emerald-600 whitespace-nowrap`}>{formatINR(total.paid)}</td>
                            <td className={`${styles.excelTd} text-right font-mono font-bold whitespace-nowrap ${bal > 0 ? 'text-rose-500' : 'text-slate-400'}`}>{formatINR(bal)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className={`${styles.excelFooterRow} text-[11px]`}>
                        <td className={styles.excelTd}>TOTAL</td>
                        <td className={`${styles.excelTd} text-center font-mono`}>{entries.length}</td>
                        <td className={`${styles.excelTd} text-right font-mono whitespace-nowrap`}>{formatINR(report.principal)}</td>
                        <td className={`${styles.excelTd} text-right font-mono text-emerald-600 whitespace-nowrap`}>{formatINR(report.collected)}</td>
                        <td className={`${styles.excelTd} text-right font-mono text-rose-500 whitespace-nowrap`}>{formatINR(report.balance)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              ) : (
                <p className="p-4 text-xs text-slate-500">No dated transactions.</p>
              )}
            </div>
          </div>

          {/* Full-Width Bottom Per-Loan Ledgers (Clean Spaced Cards per Loan) */}
          <div className="space-y-4">
            <div className={styles.boxGridContainer}>
              <div className={`${styles.reportNavHeader} flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5`}>
                <div>
                  <h3 className="text-xs sm:text-sm font-bold text-slate-900 font-serif">
                    {activeLoanGroup
                      ? `Loan Ledger — ${activeLoanGroup.summary.codeNo || activeLoanGroup.summary.loanId}`
                      : hasMultipleLoans
                        ? `Loan-Wise Ledgers (${report.loansSummary.length} Loans)`
                        : 'Date-wise Ledger'}
                  </h3>
                  <p className="text-[10px] text-slate-500">
                    {hasMultipleLoans
                      ? 'Each loan is displayed in its own ledger card below · click a loan pill to isolate · tick rows to export'
                      : 'Complete transaction schedule · tick rows to filter PDF/Excel export'}
                  </p>
                </div>
                <span className="font-mono text-[10px] font-bold text-[#C5A059]">
                  {visibleEntries.length} {visibleEntries.length === 1 ? 'Entry' : 'Entries'} · Opening Bal: {formatINR(0)}
                </span>
              </div>

              {/* Interactive Loan Filter Pills when customer bought multiple loans */}
              {hasMultipleLoans && (
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap sm:overflow-visible px-3 sm:px-4 py-2.5 bg-[var(--surface-muted)]/60">
                  <button
                    type="button"
                    onClick={() => setSelectedLoanId('ALL')}
                    className={`${styles.loanFilterPill} ${selectedLoanId === 'ALL' ? styles.loanFilterPillActive : ''} px-3 py-1.5 rounded-full text-[10.5px] font-mono font-bold cursor-pointer shrink-0 whitespace-nowrap`}
                  >
                    All Loans ({report.loansSummary.length})
                  </button>
                  {loanGroups.map((g, gIdx) => {
                    const isActive = selectedLoanId === g.summary.loanId;
                    return (
                      <button
                        key={g.summary.loanId}
                        type="button"
                        onClick={() => setSelectedLoanId(isActive ? 'ALL' : g.summary.loanId)}
                        className={`${styles.loanFilterPill} ${isActive ? styles.loanFilterPillActive : ''} px-3 py-1.5 rounded-full text-[10.5px] font-mono font-bold cursor-pointer shrink-0 whitespace-nowrap`}
                      >
                        #{gIdx + 1} {g.summary.codeNo || g.summary.loanId} ({g.entries.length}) · {formatINR(g.summary.principal)}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Single Loan Customer (No Extra Multiple-Loan Cards Needed) */}
              {!hasMultipleLoans && (
                <LedgerEntriesSection
                  entries={entries}
                  selectedEntryIds={selectedEntryIds}
                  onToggleEntry={toggleEntry}
                  onToggleEntriesGroup={toggleEntriesGroup}
                  footerLabel={`TOTAL (${entries.length} ${entries.length === 1 ? 'Entry' : 'Entries'})`}
                  totalPrincipal={report.principal}
                  totalCollected={report.collected}
                  totalBalance={report.balance}
                />
              )}
            </div>

            {/* Multi-Loan Customer: Distinct Spaced Card Per Loan (or Isolated Single Loan) */}
            {hasMultipleLoans && (
              <div className="space-y-4">
                {(activeLoanGroup ? [activeLoanGroup] : loanGroups).map((g) => {
                  const loanNumber = loanGroups.findIndex((item) => item.summary.loanId === g.summary.loanId) + 1;
                  return (
                    <div key={g.summary.loanId} className={`${styles.boxGridContainer} ${styles.loanLedgerCard}`}>
                      <div className={`${styles.reportNavHeader} flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3`}>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`${styles.loanSeqBadge} inline-flex items-center rounded-md px-2.5 py-0.5 font-mono text-[10px] font-bold`}>
                            LOAN {loanNumber} OF {loanGroups.length}
                          </span>
                          <span className="font-mono text-xs font-bold text-[#C5A059]">
                            {g.summary.codeNo || g.summary.loanId}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {g.summary.frequency} · {g.summary.status}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {g.summary.splits.map((sp, sIdx) => (
                              <CompanySplitBadge
                                key={`${sp.companyId}-${sIdx}`}
                                size="sm"
                                split={{
                                  companyId: sp.companyId,
                                  companyCode: sp.companyCode,
                                  companyName: sp.companyName,
                                  splitPercent: sp.splitPercent,
                                  splitAmount: sp.splitAmount,
                                  isOutsideParty: sp.isOutsideParty,
                                }}
                              />
                            ))}
                          </div>
                        </div>
                        <div className="font-mono text-[10px] text-slate-500">
                          {g.entries.length} {g.entries.length === 1 ? 'Entry' : 'Entries'} · Due{' '}
                          <strong className="text-slate-800">{formatINR(g.summary.principal)}</strong> · Bal{' '}
                          <strong className="text-rose-500">{formatINR(g.summary.balance)}</strong>
                        </div>
                      </div>
                      <LedgerEntriesSection
                        entries={g.entries}
                        selectedEntryIds={selectedEntryIds}
                        onToggleEntry={toggleEntry}
                        onToggleEntriesGroup={toggleEntriesGroup}
                        footerLabel={`${g.summary.codeNo || g.summary.loanId} SUBTOTAL (${g.entries.length} ${g.entries.length === 1 ? 'Entry' : 'Entries'})`}
                        totalPrincipal={g.summary.principal}
                        totalCollected={g.summary.collected}
                        totalBalance={g.summary.balance}
                      />
                    </div>
                  );
                })}

                {!activeLoanGroup && (
                  <div className={`${styles.boxGridContainer} ${styles.excelFooterRow} flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3 text-xs`}>
                    <span className="font-mono font-extrabold">
                      GRAND TOTAL ({report.loansSummary.length} Loans · {entries.length} Entries)
                    </span>
                    <div className="grid grid-cols-3 gap-2 sm:flex sm:items-center sm:gap-4 font-mono font-bold">
                      <span className="min-w-0">
                        <span className="block sm:inline text-[9.5px] sm:text-xs opacity-75">Principal </span>
                        <strong>{formatINR(report.principal)}</strong>
                      </span>
                      <span className="min-w-0 text-emerald-600">
                        <span className="block sm:inline text-[9.5px] sm:text-xs opacity-80">Collected </span>
                        <strong>{formatINR(report.collected)}</strong>
                      </span>
                      <span className="min-w-0 text-right sm:text-left text-rose-500">
                        <span className="block sm:inline text-[9.5px] sm:text-xs opacity-80">Balance </span>
                        <strong>{formatINR(report.balance)}</strong>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

function DrawerMetric({ label, value, tone = 'maroon' }: { label: string; value: string; tone?: 'maroon' | 'emerald' | 'rose' | 'amber' }) {
  const toneClass =
    tone === 'emerald'
      ? { card: styles.kpiEmerald, label: 'text-emerald-800', val: 'text-emerald-600' }
      : tone === 'rose'
        ? { card: styles.kpiRose, label: 'text-rose-800', val: 'text-rose-600' }
        : tone === 'amber'
          ? { card: styles.kpiAmber, label: 'text-amber-800', val: 'text-amber-600' }
          : { card: styles.kpiMaroon, label: 'text-[#701A35]', val: 'text-[#701A35]' };
  return (
    <div className={`${styles.kpiCard} ${toneClass.card} min-w-0`}>
      <span className={`block text-[9px] font-bold uppercase tracking-[0.08em] font-mono truncate ${toneClass.label}`}>
        {label}
      </span>
      <strong className={`mt-0.5 block truncate text-xs sm:text-sm font-black font-mono ${toneClass.val}`}>
        {value}
      </strong>
    </div>
  );
}

