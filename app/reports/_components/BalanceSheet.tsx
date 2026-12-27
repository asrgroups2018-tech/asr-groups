'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Plus,
  Scale,
  Trash2,
  AlertCircle,
  BookOpen,
  X,
  ChevronDown,
  Search,
} from 'lucide-react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { useApp } from '@/lib/store';
import { BalanceSheetDocument, BalanceSheetEntry, BalanceSheetSide, sumBalanceSheetSide } from '@/lib/balanceSheet';
import { formatINR } from '@/lib/utils/formatCurrency';
import { numberToIndianWords } from '@/lib/utils/numberToWords';
import { AccountingLine, dateKey } from '@/lib/reportAccounting';
import {
  buildBalanceSheetAccounting,
  buildCompanyScopedBalanceSheetEntries,
  buildCompanyScopedLoans,
  buildCompanyScopedReceipts,
} from '@/lib/balanceSheetAccounting';
import { Company, ManualReceipt } from '@/lib/types';
import type { JournalVoucher } from '@/lib/journalBook';
import { scopeJournalVouchers } from '@/lib/journalBook';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { Loan } from '@/lib/types';
import { buildCashLedger, buildReceivablesLedger, type CashLedgerRow, ReceivablesLedgerRow } from '@/lib/receivablesLedger';
import { buildCapitalLedger, type CapitalLedgerRow } from '@/lib/capitalLedger';
import { APP_BRAND } from '@/lib/branding';
import { ReportPeriodBar, useReportPeriod } from './ReportPeriodBar';
import styles from './ReportsView.module.css';

const SIDE_LABELS: Record<BalanceSheetSide, string> = {
  liabilities: 'Liabilities',
  assets: 'Assets',
};

const makeId = () => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2)}`;
};
const makeOverrideId = (id: string) => `manual-override-${id}`;

const formatAsOfDate = (value: string) => {
  if (!value) return 'All dates';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

const formatTallyDate = (value: string) => {
  if (!value) return 'All dates';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  const month = date.toLocaleDateString('en-IN', { month: 'short' }).replace('.', '');
  return `${date.getDate()}-${month}-${String(date.getFullYear()).slice(-2)}`;
};

const safeFileName = (value: string) => value.replace(/[^a-z0-9_-]+/gi, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'balance_sheet';
const formatBalanceAmount = (value: number) => value < 0 ? `(-)${formatINR(Math.abs(value))}` : formatINR(value);
const pdfMoney = (value: number) => `INR ${value < 0 ? '(-)' : ''}${Math.abs(Number(value || 0)).toLocaleString('en-IN')}`;

interface CapitalContributionDraft {
  contributor: string;
  date: string;
  amount: string;
  reference: string;
}

function groupEntries(entries: BalanceSheetEntry[], side: BalanceSheetSide) {
  const groups = new Map<string, BalanceSheetEntry[]>();
  entries
    .filter((entry) => entry.side === side)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id))
    .forEach((entry) => {
      const current = groups.get(entry.groupName) || [];
      current.push(entry);
      groups.set(entry.groupName, current);
    });
  return Array.from(groups.entries());
}

function normalizeManualCapitalEntries(entries: BalanceSheetEntry[], ensureCapitalLedger = true) {
  const manualEntries = entries
    .filter((entry) => !entry.sourceKey || entry.sourceKey === 'MANUAL')
    .map((entry) => {
      const normalizedGroupName = entry.groupName.trim().toLowerCase();
      const isManualCapital = entry.side === 'liabilities'
        && (
          normalizedGroupName === 'capital account'
          || normalizedGroupName.startsWith('capital ')
          || (
            normalizedGroupName === 'loans (liability)'
            && entry.label.trim().toLowerCase().includes('capital')
            && !entry.label.trim().toLowerCase().includes('funding')
          )
        );
      return isManualCapital ? { ...entry, groupName: 'Capital Account', accountType: 'CAPITAL' as const } : entry;
    });
  const hasCapitalLedger = manualEntries.some((entry) => (
    entry.side === 'liabilities' && entry.groupName.trim().toLowerCase() === 'capital account'
  ));
  if (ensureCapitalLedger && !hasCapitalLedger) {
    manualEntries.push({
      id: 'manual-capital-account',
      side: 'liabilities',
      groupName: 'Capital Account',
      label: 'Capital Amount',
      amount: 0,
      sortOrder: 5,
    });
  }
  return manualEntries;
}

function mergeLiveBalanceSheet(
  document: BalanceSheetDocument,
  accounting: ReturnType<typeof buildBalanceSheetAccounting>,
  manualEntriesOverride?: BalanceSheetEntry[],
  displayAsOfDate = accounting.period.toDate,
  companyId?: string,
): BalanceSheetDocument {
  // Only entries explicitly marked manual survive the live overlay. This
  // removes legacy calculated IDs as well as old capital/receivable rows,
  // preventing stale values from being counted alongside the current period.
  const storedEntries = (manualEntriesOverride || normalizeManualCapitalEntries(document.entries))
    .filter((entry) => !entry.companyId || entry.companyId === companyId);
  const effectiveStoredEntries = storedEntries.filter((entry) => !(
    entry.overridesId === 'asset-cash-bank' && Number(entry.amount) === 0
  ));
  const overriddenIds = new Set(effectiveStoredEntries.filter((entry) => entry.overridesId).map((entry) => entry.overridesId as string));
  const manualEntries = effectiveStoredEntries.filter((entry) => !entry.hidden);
  const generatedEntries: BalanceSheetEntry[] = [...accounting.balanceSheetLiabilities, ...accounting.balanceSheetAssets]
    .filter((line: AccountingLine) => !overriddenIds.has(line.id))
    .map((line: AccountingLine) => ({
      id: line.id,
      side: line.side,
      groupName: line.groupName,
      label: line.label,
      amount: line.amount,
      sortOrder: line.sortOrder,
      sourceKey: line.sourceKey,
    }));
  return { ...document, asOfDate: displayAsOfDate, entries: [...manualEntries, ...generatedEntries] };
}

export const BalanceSheet: React.FC = () => {
  const { showToast, loans, companies, currentActor, authReady, isAuthenticated } = useApp();
  const [savedDocument, setSavedDocument] = useState<BalanceSheetDocument | null>(null);
  const [manualReceipts, setManualReceipts] = useState<ManualReceipt[]>([]);
  const [journalVouchers, setJournalVouchers] = useState<JournalVoucher[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const editRevision = useRef(0);
  const [isReceivablesLedgerOpen, setIsReceivablesLedgerOpen] = useState(false);
  const [isCashLedgerOpen, setIsCashLedgerOpen] = useState(false);
  const [isCapitalLedgerOpen, setIsCapitalLedgerOpen] = useState(false);
  const [isCapitalModalOpen, setIsCapitalModalOpen] = useState(false);
  const [capitalDraft, setCapitalDraft] = useState<CapitalContributionDraft>({
    contributor: '',
    date: new Date().toISOString().slice(0, 10),
    amount: '',
    reference: '',
  });
  const [selectedCompanyId, setSelectedCompanyId] = useState<string | null>(null);
  const partnerCompanyId = currentActor.partnerCompanyId;
  const effectiveSelectedCompanyId = partnerCompanyId || selectedCompanyId;
  const selectedCompany = useMemo<Company | null>(
    () => companies.find((company) => company.id === effectiveSelectedCompanyId) || null,
    [companies, effectiveSelectedCompanyId],
  );
  const isCompanyView = Boolean(selectedCompany);
  const isPartnerView = Boolean(partnerCompanyId);
  const period = useReportPeriod({ optional: isCompanyView });
  const reportCompanyName = selectedCompany ? `${selectedCompany.shortCode} · ${selectedCompany.name}` : 'All Companies';
  const scopedLoans = useMemo(
    () => selectedCompany ? buildCompanyScopedLoans(loans, selectedCompany) : loans,
    [loans, selectedCompany],
  );
  const scopedReceipts = useMemo(
    () => selectedCompany ? buildCompanyScopedReceipts(manualReceipts, loans, selectedCompany) : manualReceipts,
    [loans, manualReceipts, selectedCompany],
  );
  const companyDateBounds = useMemo(() => {
    if (!isCompanyView) return { fromDate: '', toDate: '' };
    const dates = [
      ...scopedLoans.flatMap((loan) => [
        loan.startDate,
        loan.createdAt,
        ...(loan.installments || []).flatMap((installment) => [installment.dueDate, installment.recdDate, installment.createdAt]),
      ]),
      ...scopedReceipts.map((receipt) => receipt.transactionDate),
    ].map(dateKey).filter(Boolean).sort();
    const fallback = new Date().toISOString().slice(0, 10);
    return { fromDate: dates[0] || fallback, toDate: dates[dates.length - 1] || fallback };
  }, [isCompanyView, scopedLoans, scopedReceipts]);
  const calculationPeriod = useMemo(
    () => isCompanyView
      ? {
        fromDate: period.fromDate || companyDateBounds.fromDate,
        toDate: period.toDate || companyDateBounds.toDate,
      }
      : period,
    [companyDateBounds, isCompanyView, period],
  );
  const scopedEntries = useMemo(
    () => selectedCompany && savedDocument
      ? buildCompanyScopedBalanceSheetEntries(savedDocument.entries, selectedCompany)
      : savedDocument?.entries || [],
    [savedDocument, selectedCompany],
  );
  const scopedJournalVouchers = useMemo(
    () => selectedCompany && !isPartnerView
      ? scopeJournalVouchers(journalVouchers, selectedCompany.id)
      : journalVouchers,
    [isPartnerView, journalVouchers, selectedCompany],
  );
  const accounting = useMemo(
    () => buildBalanceSheetAccounting(scopedLoans, scopedReceipts, calculationPeriod, scopedEntries, selectedCompany || undefined, scopedJournalVouchers),
    [calculationPeriod, scopedEntries, scopedJournalVouchers, scopedLoans, scopedReceipts, selectedCompany],
  );
  const manualEntriesForView = useMemo(
    () => isCompanyView ? normalizeManualCapitalEntries(scopedEntries, false) : undefined,
    [isCompanyView, scopedEntries],
  );
  const document = useMemo(
    () => savedDocument ? mergeLiveBalanceSheet(savedDocument, accounting, manualEntriesForView, period.toDate, selectedCompany?.id) : null,
    [accounting, manualEntriesForView, period.toDate, savedDocument, selectedCompany?.id],
  );
  const periodLabel = period.fromDate || period.toDate
    ? `${period.fromDate ? formatTallyDate(period.fromDate) : 'Beginning'} to ${period.toDate ? formatTallyDate(period.toDate) : 'Present'}`
    : 'All dates';

  const capitalGroupName = useMemo(() => {
    const capitalGroup = groupEntries(document?.entries || [], 'liabilities').find(([name]) => {
      const normalized = name.trim().toLowerCase();
      return normalized === 'capital account' || normalized.startsWith('capital ');
    });
    return capitalGroup?.[0] || 'Capital Account';
  }, [document]);

  const capitalLedgerRows = useMemo(
    () => buildCapitalLedger(document?.entries || [], scopedLoans, scopedReceipts, calculationPeriod.toDate, selectedCompany),
    [calculationPeriod.toDate, document?.entries, scopedLoans, scopedReceipts, selectedCompany],
  );

  const load = useCallback(async (documentId?: string) => {
    setIsLoading(true);
    try {
      const response = await fetch(`/api/reports/balance-sheet${documentId ? `?id=${encodeURIComponent(documentId)}` : ''}`, { cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.success) throw new Error(json.error || 'Unable to load balance sheet.');
      const normalizedDocument = json.data ? { ...json.data, entries: normalizeManualCapitalEntries(json.data.entries || []) } : json.data;
      setSavedDocument(normalizedDocument);
      setIsDirty(false);
    } catch (error) {
      showToast('Balance sheet unavailable', error instanceof Error ? error.message : 'Please try again.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  const loadManualReceipts = useCallback(async () => {
    try {
      const response = await fetch('/api/manual-receipts', { cache: 'no-store' });
      const json = await response.json().catch(() => ({}));
      if (response.ok && json.success) setManualReceipts(json.data || []);
    } catch {
      // Loan and installment data remains available if optional receipts fail.
    }
  }, []);

  const loadJournalVouchers = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined' ? sessionStorage.getItem('asr_token') : null;
      const response = await fetch('/api/reports/journal-book', {
        cache: 'no-store',
        headers: token ? { 'x-asr-session': token } : undefined,
      });
      const json = await response.json().catch(() => ({}));
      if (response.ok && json.success) setJournalVouchers(json.data?.vouchers || []);
    } catch {
      // Journal Book is an optional posting source; existing loan and receipt
      // calculations remain available if it cannot be loaded.
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadManualReceipts(), 0);
    return () => window.clearTimeout(timer);
  }, [loadManualReceipts]);

  useEffect(() => {
    if (!authReady || !isAuthenticated) return;
    const timer = window.setTimeout(() => void loadJournalVouchers(), 0);
    const refresh = () => void loadJournalVouchers();
    window.addEventListener('asr:journal-book-updated', refresh);
    return () => { window.clearTimeout(timer); window.removeEventListener('asr:journal-book-updated', refresh); };
  }, [authReady, isAuthenticated, loadJournalVouchers]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const totals = useMemo(() => {
    const entries = document?.entries || [];
    const liabilities = sumBalanceSheetSide(entries, 'liabilities');
    const assets = sumBalanceSheetSide(entries, 'assets');
    return { liabilities, assets, difference: assets - liabilities, balanced: Math.abs(assets - liabilities) < 0.01 };
  }, [document]);

  const editDocument = (update: (current: BalanceSheetDocument) => BalanceSheetDocument) => {
    editRevision.current += 1;
    setSavedDocument((current) => current ? update(current) : current);
    setIsDirty(true);
  };

  const updateEntry = (id: string, updates: Partial<BalanceSheetEntry>) => {
    const currentEntry = document?.entries.find((entry) => entry.id === id);
    if (!currentEntry) return;
    const isLive = Boolean(currentEntry.sourceKey && currentEntry.sourceKey !== 'MANUAL');
    if (isLive) {
      const overrideId = makeOverrideId(id);
      editDocument((current) => ({
        ...current,
        entries: [
          ...current.entries.filter((entry) => entry.id !== id && entry.id !== overrideId && entry.overridesId !== id),
          { ...currentEntry, ...updates, id: overrideId, sourceKey: 'MANUAL', overridesId: id, hidden: false, companyId: selectedCompany?.id },
        ],
      }));
      return;
    }
    editDocument((current) => ({
      ...current,
      entries: current.entries.map((entry) => entry.id === id ? { ...entry, ...updates } : entry),
    }));
  };

  const addEntry = (side: BalanceSheetSide, groupName: string) => {
    const normalizedGroupName = groupName.trim().toLowerCase();
    const isCapitalGroup = side === 'liabilities' && (normalizedGroupName === 'capital account' || normalizedGroupName.startsWith('capital '));
    editDocument((current) => ({
      ...current,
      entries: [...current.entries, {
        id: makeId(),
        side,
        groupName,
        label: 'New Ledger',
        amount: 0,
        companyId: selectedCompany?.id,
        accountType: isCapitalGroup ? 'CAPITAL' as const : undefined,
        sortOrder: Math.max(0, ...current.entries.filter((entry) => entry.side === side).map((entry) => entry.sortOrder)) + 10,
      }],
    }));
  };

  const addGroup = (side: BalanceSheetSide) => {
    if (side === 'liabilities') {
      editDocument((current) => ({
        ...current,
        entries: [...current.entries, {
          id: makeId(),
          side: 'liabilities',
          groupName: 'Capital Account',
          label: 'Capital Amount',
          amount: 0,
          companyId: selectedCompany?.id,
          accountType: 'CAPITAL',
          sortOrder: Math.max(0, ...current.entries.filter((entry) => entry.side === 'liabilities').map((entry) => entry.sortOrder)) + 10,
        }],
      }));
      return;
    }
    addEntry(side, 'New Asset Group');
  };

  const openCapitalModal = () => {
    setCapitalDraft({
      contributor: '',
      date: new Date().toISOString().slice(0, 10),
      amount: '',
      reference: '',
    });
    setIsCapitalModalOpen(true);
  };

  const addCapitalContribution = () => {
    const amount = Number(capitalDraft.amount.replace(/,/g, '')) || 0;
    const contributor = capitalDraft.contributor.trim();
    if (!contributor || amount <= 0 || !capitalDraft.date) {
      showToast('Capital entry incomplete', 'Enter the contributor, date and a positive amount.', 'error');
      return;
    }
    editDocument((current) => ({
      ...current,
      entries: [...current.entries, {
        id: makeId(),
        side: 'liabilities',
        groupName: capitalGroupName,
        label: contributor,
        amount,
        companyId: selectedCompany?.id,
        capitalDate: capitalDraft.date,
        capitalContributor: contributor,
        capitalReference: capitalDraft.reference.trim() || undefined,
        accountType: 'CAPITAL',
        sortOrder: Math.max(0, ...current.entries.filter((entry) => entry.side === 'liabilities').map((entry) => entry.sortOrder)) + 10,
      }],
    }));
    setIsCapitalModalOpen(false);
  };

  const removeEntry = (id: string) => {
    const currentEntry = document?.entries.find((entry) => entry.id === id);
    const isLive = Boolean(currentEntry?.sourceKey && currentEntry.sourceKey !== 'MANUAL');
    if (currentEntry && isLive) {
      const overrideId = makeOverrideId(id);
      editDocument((current) => ({
        ...current,
        entries: [
          ...current.entries.filter((entry) => entry.id !== id && entry.id !== overrideId && entry.overridesId !== id),
          { ...currentEntry, id: overrideId, sourceKey: 'MANUAL', overridesId: id, hidden: true, companyId: selectedCompany?.id },
        ],
      }));
      return;
    }
    editDocument((current) => ({ ...current, entries: current.entries.filter((entry) => entry.id !== id) }));
  };

  const renameGroup = (side: BalanceSheetSide, currentName: string, nextName: string) => {
    const cleanName = nextName.trim() || currentName;
    if (cleanName === currentName) return;
    const visibleGroupEntries = document?.entries.filter((entry) => entry.side === side && entry.groupName === currentName) || [];
    const liveEntries = visibleGroupEntries.filter((entry) => entry.sourceKey && entry.sourceKey !== 'MANUAL');
    const currentGroupIsCapital = side === 'liabilities' && (currentName.trim().toLowerCase() === 'capital account' || currentName.trim().toLowerCase().startsWith('capital '));
    const nextGroupIsCapital = side === 'liabilities' && (cleanName.toLowerCase() === 'capital account' || cleanName.toLowerCase().startsWith('capital '));
    const shouldMarkCapital = currentGroupIsCapital || nextGroupIsCapital;
    editDocument((current) => {
      let entries = current.entries.map((entry) => entry.side === side
        && entry.groupName === currentName
        && (!selectedCompany || entry.companyId === selectedCompany.id)
        ? { ...entry, groupName: cleanName, accountType: shouldMarkCapital ? 'CAPITAL' as const : entry.accountType }
        : entry);
      liveEntries.forEach((entry) => {
        const overrideId = makeOverrideId(entry.id);
        entries = [
          ...entries.filter((item) => item.id !== entry.id && item.id !== overrideId && item.overridesId !== entry.id),
          { ...entry, id: overrideId, sourceKey: 'MANUAL', overridesId: entry.id, hidden: false, companyId: selectedCompany?.id, groupName: cleanName, accountType: shouldMarkCapital ? 'CAPITAL' as const : entry.accountType },
        ];
      });
      return { ...current, entries };
    });
  };

  const saveAsOfDate = isCompanyView
    ? savedDocument?.asOfDate || document?.asOfDate || period.toDate
    : period.toDate;

  const save = useCallback(async (showSuccessToast = true) => {
    const documentToSave = isCompanyView ? savedDocument : document;
    if (!documentToSave || isSaving || isPartnerView) return;
    const revisionAtStart = editRevision.current;
    setIsSaving(true);
    try {
      const response = await fetch('/api/reports/balance-sheet', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...documentToSave, asOfDate: saveAsOfDate }),
      });
      const json = await response.json().catch(() => ({}));
      if (json.queued) {
        if (showSuccessToast) showToast('Save sent for approval', json.message || 'Your edit is waiting for approval.', 'warning');
        return;
      }
      if (!response.ok || !json.success) throw new Error(json.error || 'Unable to save balance sheet.');
      if (editRevision.current === revisionAtStart) {
        setSavedDocument({ ...json.data, entries: normalizeManualCapitalEntries(json.data.entries || []) });
        setIsDirty(false);
      } else {
        setIsDirty(true);
      }
      if (showSuccessToast) showToast('Balance sheet saved', 'Your editable Tally statement was updated.', 'success');
    } catch (error) {
      showToast('Save failed', error instanceof Error ? error.message : 'Please try again.', 'error');
    } finally {
      setIsSaving(false);
    }
  }, [document, isCompanyView, isPartnerView, isSaving, saveAsOfDate, savedDocument, showToast]);

  useEffect(() => {
    if (!document || !isDirty || isSaving) return;
    const timer = window.setTimeout(() => void save(false), 900);
    return () => window.clearTimeout(timer);
  }, [document, isDirty, isSaving, save]);

  const companyViewOptions = useMemo(
    () => [
      { value: '', label: 'All companies · Existing balance sheet' },
      ...companies.map((company) => ({
        value: company.id,
        label: `${company.shortCode} · ${company.name}`,
      })),
    ],
    [companies],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const exportExcel = () => {
    if (!document) return;
    const asAtDate = period.toDate || document.asOfDate;
    const buildSideRows = (side: BalanceSheetSide) => {
      const list: Array<{ label: string; amount: number | string; isGroup: boolean }> = [];
      groupEntries(document.entries, side).forEach(([group, entries]) => {
        list.push({
          label: group,
          amount: entries.reduce((sum, entry) => sum + entry.amount, 0),
          isGroup: true,
        });
        entries.forEach((entry) => {
          list.push({
            label: `   ${entry.label}`,
            amount: entry.amount,
            isGroup: false,
          });
        });
      });
      return list;
    };

    const liabRows = buildSideRows('liabilities');
    const assetRows = buildSideRows('assets');
    const maxLen = Math.max(liabRows.length, assetRows.length);
    const tallySheetData: Array<Array<string | number>> = [
      [`${APP_BRAND} — ${document.title.toUpperCase()}`],
      [`Scope: ${reportCompanyName}`, '', '', `Period: ${periodLabel}`, `As at: ${formatAsOfDate(asAtDate)}`],
      [
        `Balance Check: ${totals.balanced ? 'IN BALANCE' : `OUT OF BALANCE (${formatINR(Math.abs(totals.difference))})`}`,
        '',
        '',
        `Liabilities: ${formatINR(totals.liabilities)}`,
        `Assets: ${formatINR(totals.assets)}`,
      ],
      [],
      ['LIABILITIES (Particulars)', 'AMOUNT (INR)', '', 'ASSETS (Particulars)', 'AMOUNT (INR)'],
    ];

    for (let i = 0; i < maxLen; i++) {
      const left = liabRows[i];
      const right = assetRows[i];
      tallySheetData.push([
        left ? left.label : '',
        left ? Number(left.amount) : '',
        '',
        right ? right.label : '',
        right ? Number(right.amount) : '',
      ]);
    }
    tallySheetData.push(['TOTAL LIABILITIES', totals.liabilities, '', 'TOTAL ASSETS', totals.assets]);

    const tallySheet = XLSX.utils.aoa_to_sheet(tallySheetData);
    tallySheet['!cols'] = [{ wch: 36 }, { wch: 18 }, { wch: 4 }, { wch: 36 }, { wch: 18 }];
    tallySheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
    const inrFormat = '"₹"#,##0;(-)"₹"#,##0;"0"';
    for (let r = 5; r < tallySheetData.length; r++) {
      for (const c of [1, 4]) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (tallySheet[ref] && typeof tallySheet[ref].v === 'number') {
          tallySheet[ref].z = inrFormat;
        }
      }
    }

    const detailData: Array<Array<string | number>> = [
      [`${APP_BRAND} — ${document.title} (Detailed Breakdown)`],
      [`Scope: ${reportCompanyName}`, `Period: ${periodLabel}`, '', `As at: ${formatAsOfDate(asAtDate)}`, ''],
      [],
      ['Side', 'Group', 'Ledger Particulars', 'Source', 'Amount (INR)'],
    ];
    (['liabilities', 'assets'] as BalanceSheetSide[]).forEach((side) => {
      groupEntries(document.entries, side).forEach(([group, entries]) => {
        detailData.push([SIDE_LABELS[side], group, 'GROUP TOTAL', 'Calculated', entries.reduce((s, e) => s + e.amount, 0)]);
        entries.forEach((entry) => {
          detailData.push([
            SIDE_LABELS[side],
            group,
            entry.label,
            entry.sourceKey && entry.sourceKey !== 'MANUAL' ? 'Live' : 'Manual',
            entry.amount,
          ]);
        });
      });
      detailData.push([SIDE_LABELS[side], 'ALL GROUPS', `TOTAL ${SIDE_LABELS[side].toUpperCase()}`, '', sumBalanceSheetSide(document.entries, side)]);
    });

    const detailSheet = XLSX.utils.aoa_to_sheet(detailData);
    detailSheet['!cols'] = [{ wch: 14 }, { wch: 24 }, { wch: 32 }, { wch: 14 }, { wch: 18 }];
    detailSheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
    for (let r = 4; r < detailData.length; r++) {
      const ref = XLSX.utils.encode_cell({ r, c: 4 });
      if (detailSheet[ref] && typeof detailSheet[ref].v === 'number') {
        detailSheet[ref].z = inrFormat;
      }
    }

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, tallySheet, 'Balance Sheet');
    XLSX.utils.book_append_sheet(workbook, detailSheet, 'Detailed Breakdown');
    const fileScope = selectedCompany ? selectedCompany.shortCode : 'all_companies';
    XLSX.writeFile(workbook, `ASR_${safeFileName(`${document.title}_${fileScope}`)}_${asAtDate}.xlsx`);
    showToast('Excel downloaded', 'Tally-style Balance Sheet workbook exported.', 'success');
  };

  const exportPdf = () => {
    if (!document) return;
    const asAtDate = period.toDate || document.asOfDate;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const marginX = 32;
    const contentWidth = pageWidth - marginX * 2;

    // Executive ASR Burgundy Top Header
    pdf.setFillColor(112, 26, 53);
    pdf.rect(0, 0, pageWidth, 68, 'F');
    pdf.setDrawColor(197, 160, 89);
    pdf.setLineWidth(2);
    pdf.line(0, 68, pageWidth, 68);

    pdf.setTextColor(238, 216, 161);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`${APP_BRAND} · TALLY BALANCE SHEET STATEMENT`, marginX, 24);

    pdf.setTextColor(255, 255, 255);
    pdf.setFontSize(16);
    pdf.text(document.title.toUpperCase(), marginX, 46);

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(248, 241, 224);
    pdf.text(`Scope: ${reportCompanyName}  |  ${periodLabel}`, pageWidth - marginX, 34, { align: 'right' });
    pdf.text(`As at ${formatAsOfDate(asAtDate)}`, pageWidth - marginX, 49, { align: 'right' });

    // Summary Strip (Total Liabilities · Total Assets · Balance Check)
    const boxY = 84;
    const gap = 10;
    const boxW = (contentWidth - gap * 2) / 3;
    const boxes = [
      { label: 'TOTAL LIABILITIES', value: pdfMoney(totals.liabilities), accent: [112, 26, 53] as [number, number, number] },
      { label: 'TOTAL ASSETS', value: pdfMoney(totals.assets), accent: [2, 132, 199] as [number, number, number] },
      {
        label: totals.balanced ? 'BALANCE CHECK (IN BALANCE)' : 'DIFFERENCE (NEEDS REVIEW)',
        value: totals.balanced ? 'Matched' : pdfMoney(Math.abs(totals.difference)),
        accent: totals.balanced ? [5, 150, 105] as [number, number, number] : [190, 18, 60] as [number, number, number],
      },
    ];
    boxes.forEach((b, idx) => {
      const bx = marginX + idx * (boxW + gap);
      pdf.setFillColor(250, 248, 243);
      pdf.setDrawColor(214, 204, 184);
      pdf.setLineWidth(0.75);
      pdf.roundedRect(bx, boxY, boxW, 42, 4, 4, 'FD');
      pdf.setFillColor(b.accent[0], b.accent[1], b.accent[2]);
      pdf.rect(bx, boxY, boxW, 3, 'F');
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      pdf.text(b.label, bx + 9, boxY + 16);
      pdf.setFontSize(11);
      pdf.setTextColor(b.accent[0], b.accent[1], b.accent[2]);
      pdf.text(b.value, bx + 9, boxY + 33);
    });

    // Build Paired Equal-Height Tally T-Account Rows
    const flattenSide = (side: BalanceSheetSide) => {
      const list: Array<{ label: string; amount: string; isGroup: boolean }> = [];
      groupEntries(document.entries, side).forEach(([group, entries]) => {
        list.push({
          label: group,
          amount: pdfMoney(entries.reduce((sum, entry) => sum + entry.amount, 0)),
          isGroup: true,
        });
        entries.forEach((entry) => {
          list.push({
            label: `   ${entry.label}`,
            amount: pdfMoney(entry.amount),
            isGroup: false,
          });
        });
      });
      return list;
    };

    const liabFlat = flattenSide('liabilities');
    const assetFlat = flattenSide('assets');
    const rowCount = Math.max(liabFlat.length, assetFlat.length, 1);
    const bodyRows: string[][] = [];
    const leftGroups = new Set<number>();
    const rightGroups = new Set<number>();

    for (let i = 0; i < rowCount; i++) {
      const left = liabFlat[i];
      const right = assetFlat[i];
      if (left?.isGroup) leftGroups.add(i);
      if (right?.isGroup) rightGroups.add(i);
      bodyRows.push([
        left ? left.label : '',
        left ? left.amount : '',
        right ? right.label : '',
        right ? right.amount : '',
      ]);
    }

    autoTable(pdf, {
      startY: boxY + 56,
      margin: { left: marginX, right: marginX },
      tableWidth: contentWidth,
      head: [[
        `LIABILITIES (${formatTallyDate(asAtDate)})`,
        'AMOUNT',
        `ASSETS (${formatTallyDate(asAtDate)})`,
        'AMOUNT',
      ]],
      body: bodyRows,
      foot: [[
        'TOTAL LIABILITIES',
        pdfMoney(totals.liabilities),
        'TOTAL ASSETS',
        pdfMoney(totals.assets),
      ]],
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.5,
        textColor: [30, 41, 59],
        lineColor: [214, 204, 184],
        lineWidth: 0.5,
        cellPadding: { top: 4.5, right: 6, bottom: 4.5, left: 6 },
      },
      headStyles: {
        fillColor: [112, 26, 53],
        textColor: [238, 216, 161],
        fontStyle: 'bold',
        fontSize: 9,
        cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
      },
      footStyles: {
        fillColor: [246, 239, 224],
        textColor: [112, 26, 53],
        fontStyle: 'bold',
        fontSize: 9.5,
        lineColor: [197, 160, 89],
        lineWidth: 0.8,
        cellPadding: { top: 6, right: 6, bottom: 6, left: 6 },
      },
      columnStyles: {
        0: { cellWidth: contentWidth * 0.32 },
        1: { cellWidth: contentWidth * 0.18, halign: 'right' },
        2: { cellWidth: contentWidth * 0.32 },
        3: { cellWidth: contentWidth * 0.18, halign: 'right' },
      },
      didParseCell: (data) => {
        if (data.section === 'body') {
          const isLeft = data.column.index <= 1;
          const isGroup = isLeft ? leftGroups.has(data.row.index) : rightGroups.has(data.row.index);
          if (isGroup) {
            data.cell.styles.fillColor = [249, 245, 236];
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.fontSize = 9;
            data.cell.styles.textColor = [112, 26, 53];
          } else if (data.column.index === 0 || data.column.index === 2) {
            data.cell.styles.fontStyle = 'italic';
            data.cell.styles.textColor = [71, 85, 105];
          }
        }
        if (data.column.index === 2) {
          data.cell.styles.lineWidth = { top: 0.5, right: 0.5, bottom: 0.5, left: 1.5 };
        }
      },
    });

    const finalY = Math.min(pageHeight - 42, ((pdf as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || 420) + 18);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8.5);
    pdf.setTextColor(totals.balanced ? 5 : 190, totals.balanced ? 150 : 18, totals.balanced ? 105 : 60);
    pdf.text(
      totals.balanced
        ? `Balance Verification: IN BALANCE (${pdfMoney(totals.assets)} = ${pdfMoney(totals.liabilities)})`
        : `Balance Verification: OUT OF BALANCE BY ${pdfMoney(Math.abs(totals.difference))}`,
      pageWidth / 2,
      finalY,
      { align: 'center' },
    );

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7.5);
    pdf.setTextColor(100, 116, 139);
    pdf.text(`${numberToIndianWords(totals.assets)} · ${APP_BRAND}`, pageWidth / 2, pageHeight - 24, { align: 'center' });

    const fileScope = selectedCompany ? selectedCompany.shortCode : 'all_companies';
    pdf.save(`ASR_${safeFileName(`${document.title}_${fileScope}`)}_${asAtDate}.pdf`);
    showToast('PDF downloaded', 'Tally-style Balance Sheet PDF exported.', 'success');
  };

  if (isLoading || !document) {
    return (
      <section className={`${styles.reportsHeroCard} rounded-2xl p-8 text-center text-sm text-slate-500`}>
        Loading balance sheet…
      </section>
    );
  }

  return (
    <div className="space-y-3 sm:space-y-4 pb-8">
      <section className={`${styles.reportsHeroCard} rounded-2xl p-3.5 sm:p-5`}>
        {/* Unified Tally Statement Toolbar (Non-Editable Heading · Compact Period Pill · Live Auto-Save) */}
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-1 items-start sm:items-center gap-3">
            <span className={`${styles.reportsHeroIcon} flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-xl`}>
              <Scale className="h-4 w-4 sm:h-5 sm:w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 font-serif">
                  {document.title || 'Balance Sheet'}
                </h1>
                {selectedCompany && (
                  <span className="shrink-0 rounded-md border border-indigo-400/40 bg-indigo-500/12 px-2 py-0.5 text-[10px] font-mono font-bold text-indigo-400">
                    {selectedCompany.shortCode} · {selectedCompany.name}
                  </span>
                )}
                <span className="shrink-0 rounded-md border border-[#C5A059]/35 bg-[#C5A059]/10 px-2 py-0.5 text-[10.5px] font-mono font-semibold text-[#C5A059]">
                  {periodLabel}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500">
                {isCompanyView
                  ? `Company-only calculated Tally balance sheet for ${selectedCompany?.name}.`
                  : 'Editable Tally T-account statement. Edit any group, ledger or amount freely — changes auto-save silently.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={exportPdf}
              className={`${styles.exportPdfBtn} inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer`}
            >
              <FileText className="h-3.5 w-3.5 text-rose-500" /> PDF
            </button>
            <button
              type="button"
              onClick={exportExcel}
              className={`${styles.exportExcelBtn} inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 whitespace-nowrap px-3.5 py-2 text-[11px] sm:text-xs font-extrabold cursor-pointer`}
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-500" /> Excel
            </button>
            {!isPartnerView && (
              <span
                className={`inline-flex w-full sm:w-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border px-3 py-2 text-[11px] font-mono font-bold ${
                  isSaving
                    ? 'border-[#C5A059]/45 bg-[#C5A059]/12 text-[#C5A059]'
                    : isDirty
                      ? 'border-amber-400/40 bg-amber-500/12 text-amber-400'
                      : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                }`}
              >
                <CheckCircle2 className={`h-3.5 w-3.5 ${isSaving ? 'animate-pulse' : ''}`} />
                <span>{isSaving ? 'Auto-saving…' : isDirty ? 'Syncing…' : 'Auto-saved'}</span>
              </span>
            )}
          </div>
        </div>

        {/* Compact Company Scope Selector (Short Clean Dropdown) */}
        <div className="mt-3.5 border-t border-[var(--border)] pt-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
            <span className="text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-slate-400 shrink-0">
              Company View
            </span>
            {isPartnerView ? (
              <span className="h-9 flex items-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)] px-3 text-xs font-bold text-slate-800 sm:w-72">
                {selectedCompany?.shortCode || 'Company'} - Read-only
              </span>
            ) : (
              <div className="w-full sm:w-72">
                <CustomSelect
                  value={selectedCompanyId || ''}
                  options={companyViewOptions}
                  onChange={(val) => setSelectedCompanyId(val || null)}
                  aria-label="Select company balance sheet"
                  size="sm"
                  buttonClassName="h-9 rounded-xl font-bold text-xs px-3"
                  menuClassName="min-w-full max-h-48 overflow-y-auto [&>button]:py-1.5 [&>button]:text-[11px]"
                />
              </div>
            )}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[var(--border)] pt-3.5 sm:grid-cols-3">
          <SummaryCard label="Total Liabilities" value={totals.liabilities} tone="maroon" />
          <SummaryCard label="Total Assets" value={totals.assets} tone="blue" />
          <SummaryCard
            label={totals.balanced ? 'Balance Check' : 'Difference'}
            value={totals.balanced ? totals.assets : Math.abs(totals.difference)}
            tone={totals.balanced ? 'green' : 'red'}
            status={totals.balanced ? 'In Balance' : 'Needs Review'}
          />
        </div>
      </section>

      <ReportPeriodBar optional={isCompanyView} />

      {/* Unified Tally-Style Horizontal T-Account Balance Sheet */}
      <section className={styles.tallySheetShell}>
        <div className={styles.tallyTopTitleBar}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-extrabold uppercase tracking-[0.14em] text-[#C5A059]">
              {document.title}
            </span>
            <span className="text-[10.5px] font-mono text-slate-500">
              · {periodLabel}
            </span>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[10px] font-bold border ${
              totals.balanced
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-500'
                : 'border-rose-500/35 bg-rose-500/12 text-rose-400'
            }`}
          >
            {totals.balanced
              ? `In Balance · ${formatINR(totals.assets)}`
              : `Difference · ${formatINR(Math.abs(totals.difference))}`}
          </span>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-2 items-stretch">
          {(['liabilities', 'assets'] as BalanceSheetSide[]).map((side) => (
            <BalanceSide
              key={side}
              side={side}
              entries={document.entries}
              total={sumBalanceSheetSide(document.entries, side)}
              asOfDate={period.toDate}
              onAddGroup={() => addGroup(side)}
              onAddEntry={(groupName) => addEntry(side, groupName)}
              onUpdateEntry={updateEntry}
              onRemoveEntry={removeEntry}
              onRenameGroup={renameGroup}
              onOpenReceivables={() => setIsReceivablesLedgerOpen(true)}
              onOpenCashLedger={() => setIsCashLedgerOpen(true)}
              onOpenCapitalLedger={() => setIsCapitalLedgerOpen(true)}
              onAddCapital={openCapitalModal}
              readOnly={isPartnerView}
            />
          ))}
        </div>
      </section>

      {isReceivablesLedgerOpen && (
        <ReceivablesLedgerDrawer
          loans={scopedLoans}
          receipts={scopedReceipts}
          asOfDate={calculationPeriod.toDate}
          onClose={() => setIsReceivablesLedgerOpen(false)}
        />
      )}

      {isCashLedgerOpen && (
        <CashLedgerDrawer
          receipts={scopedReceipts}
          asOfDate={calculationPeriod.toDate}
          onClose={() => setIsCashLedgerOpen(false)}
        />
      )}

      {isCapitalLedgerOpen && (
        <CapitalLedgerDrawer
          rows={capitalLedgerRows}
          closingCash={accounting.balanceSheetAssets.find((line) => line.id === 'asset-cash-bank')?.amount || 0}
          onClose={() => setIsCapitalLedgerOpen(false)}
        />
      )}

      {isCapitalModalOpen && (
        <CapitalContributionModal
          draft={capitalDraft}
          onChange={setCapitalDraft}
          onClose={() => setIsCapitalModalOpen(false)}
          onSave={addCapitalContribution}
        />
      )}

      <section
        className={`rounded-2xl border p-4 text-center shadow-sm ${
          totals.balanced
            ? 'border-emerald-500/35 bg-emerald-500/10'
            : 'border-rose-500/35 bg-rose-500/10'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-center gap-2 text-xs sm:text-sm font-bold ${
            totals.balanced ? 'text-emerald-600' : 'text-rose-500'
          }`}
        >
          {totals.balanced ? <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" /> : <AlertCircle className="h-4 w-4 sm:h-5 sm:w-5 shrink-0" />}
          <span>
            {totals.balanced
              ? 'Balance Sheet is IN BALANCE — Total Assets = Total Liabilities'
              : `Out of balance by ${formatINR(Math.abs(totals.difference))} — edit the ledgers before saving`}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] font-mono text-slate-500">
          {numberToIndianWords(totals.assets)} · As at {formatAsOfDate(document.asOfDate)}
        </p>
      </section>
    </div>
  );
};

function BalanceSide({
  side,
  entries,
  total,
  asOfDate,
  onAddGroup,
  onAddEntry,
  onUpdateEntry,
  onRemoveEntry,
  onRenameGroup,
  onOpenReceivables,
  onOpenCashLedger,
  onOpenCapitalLedger,
  onAddCapital,
  readOnly = false,
}: {
  side: BalanceSheetSide;
  entries: BalanceSheetEntry[];
  total: number;
  asOfDate: string;
  onAddGroup: () => void;
  onAddEntry: (groupName: string) => void;
  onUpdateEntry: (id: string, updates: Partial<BalanceSheetEntry>) => void;
  onRemoveEntry: (id: string) => void;
  onRenameGroup: (side: BalanceSheetSide, currentName: string, nextName: string) => void;
  onOpenReceivables: () => void;
  onOpenCashLedger: () => void;
  onOpenCapitalLedger: () => void;
  onAddCapital: () => void;
  readOnly?: boolean;
}) {
  const groups = groupEntries(entries, side);

  return (
    <div className={`flex flex-col justify-between ${side === 'liabilities' ? styles.tallySideDivider : ''}`}>
      <div>
        <div className={`${styles.reportNavHeader} flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5`}>
          <div className="flex items-center gap-2">
            <h2 className="text-xs sm:text-sm font-extrabold uppercase tracking-[0.12em] text-slate-900 font-serif">
              {SIDE_LABELS[side]}
            </h2>
            <span className="rounded-md bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-mono text-slate-500 border border-[var(--border)]">
              as at {formatTallyDate(asOfDate)}
            </span>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={onAddGroup}
              className={`${styles.loanFilterPill} inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10.5px] font-bold cursor-pointer`}
            >
              <Plus className="h-3.5 w-3.5 text-[#C5A059]" /> Add group
            </button>
          )}
        </div>

        {/* Classic Tally T-Account Grid (Group Totals Prominent, Child Ledgers Recessed) */}
        <table className={`${styles.excelTable} table-fixed text-xs`}>
          <thead>
            <tr className={`${styles.excelHeaderRow} text-[9.5px] sm:text-[10px] font-mono uppercase tracking-[0.08em]`}>
              <th className={`${styles.excelTh} w-[55%] sm:w-[59%] text-left`}>Particulars</th>
              <th className={`${styles.excelTh} w-[31%] sm:w-[29%] text-right`}>Amount (₹)</th>
              <th className={`${styles.excelTh} w-[14%] sm:w-[12%] text-center`} aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-5 py-12 text-center text-sm text-slate-400">
                  No ledgers yet. Add a group to begin.
                </td>
              </tr>
            ) : (
              groups.map(([groupName, groupEntriesForSide]) => {
                const groupTotal = groupEntriesForSide.reduce((sum, entry) => sum + entry.amount, 0);
                const normalizedGroupName = groupName.trim().toLowerCase();
                const isCapitalGroup =
                  side === 'liabilities' &&
                  (normalizedGroupName === 'capital account' || normalizedGroupName.startsWith('capital '));

                return (
                  <React.Fragment key={groupName}>
                    <tr className={styles.tallyGroupRow}>
                      <td className={`${styles.excelTd} py-2.5`}>
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            defaultValue={groupName}
                            readOnly={readOnly}
                            onFocus={(event) => event.currentTarget.select()}
                            onBlur={(event) => onRenameGroup(side, groupName, event.target.value)}
                            aria-label={`${SIDE_LABELS[side]} group name`}
                            className={`min-w-0 flex-1 bg-transparent text-xs sm:text-[13px] font-extrabold text-slate-900 outline-none focus:rounded focus:ring-1 focus:ring-[#C5A059] ${readOnly ? 'cursor-default' : ''}`}
                          />
                          {isCapitalGroup && (
                            <button
                              type="button"
                              onClick={onOpenCapitalLedger}
                              className="shrink-0 rounded-full border border-indigo-400/35 bg-indigo-500/10 px-2 py-0.5 text-[9.5px] font-mono font-bold text-indigo-400 hover:bg-indigo-500/20 cursor-pointer"
                              title="Open complete capital account history"
                            >
                              History
                            </button>
                          )}
                        </div>
                      </td>
                      <td className={`${styles.excelTd} ${styles.tallyGroupTotalCell} text-right font-mono text-xs sm:text-[13px] font-black text-[#701A35] dark:text-[#EED8A1] tabular-nums whitespace-nowrap`}>
                        {formatBalanceAmount(groupTotal)}
                      </td>
                      <td className={styles.excelTd} />
                    </tr>

                    {groupEntriesForSide.map((entry) => {
                      const isLive = Boolean(entry.sourceKey && entry.sourceKey !== 'MANUAL');
                      const isReceivables = entry.sourceKey === 'CUSTOMER_RECEIVABLES';
                      const isCashLedger = entry.sourceKey === 'COLLECTIONS';

                      return (
                        <tr key={entry.id} className={styles.excelRow}>
                          <td className={`${styles.excelTd} pl-3 sm:pl-5`}>
                            <div className={`${styles.tallyLedgerBranch} flex items-center gap-1.5 min-w-0`}>
                              <input
                                value={entry.label}
                                readOnly={readOnly}
                                onFocus={(event) => event.currentTarget.select()}
                                onChange={(event) => onUpdateEntry(entry.id, { label: event.target.value })}
                                aria-label={`${groupName} ledger name`}
                                className={`min-w-0 flex-1 bg-transparent text-[11px] sm:text-xs font-medium italic outline-none placeholder:text-slate-400 focus:rounded focus:bg-[var(--surface-muted)] focus:px-1.5 focus:ring-1 focus:ring-[#C5A059] ${readOnly ? 'cursor-not-allowed text-slate-400' : 'text-slate-700'}`}
                                placeholder="Ledger name"
                              />
                              {(isReceivables || isCashLedger) && (
                                <button
                                  type="button"
                                  onClick={isReceivables ? onOpenReceivables : onOpenCashLedger}
                                  className="shrink-0 rounded-full border border-indigo-400/35 bg-indigo-500/10 px-2 py-0.5 text-[9.5px] font-mono font-bold text-indigo-400 hover:bg-indigo-500/20 cursor-pointer"
                                  title={isReceivables ? 'Open Customer Receivables ledger history' : 'Open Cash-in-Hand and Bank history'}
                                >
                                  History
                                </button>
                              )}
                            </div>
                          </td>
                          <td className={`${styles.excelTd} ${styles.tallySubColumnCell}`}>
                            {isLive && readOnly ? (
                              <button
                                type="button"
                                onClick={isReceivables ? onOpenReceivables : isCashLedger ? onOpenCashLedger : undefined}
                                className={`w-full text-right text-[11px] sm:text-xs font-mono font-semibold tabular-nums ${
                                  isReceivables || isCashLedger
                                    ? 'cursor-pointer text-indigo-400 underline decoration-dotted underline-offset-4 hover:text-indigo-300'
                                    : 'cursor-default text-slate-500'
                                }`}
                                title={
                                  isReceivables
                                    ? 'Open Customer Receivables ledger history'
                                    : isCashLedger
                                      ? 'Open Cash-in-Hand and Bank history'
                                      : 'Calculated from loan and collection data'
                                }
                              >
                                {formatBalanceAmount(entry.amount)}
                              </button>
                            ) : (
                              <DraftNumberInput
                                value={entry.amount}
                                readOnly={readOnly}
                                commitOnChange
                                onCommit={(amount) => onUpdateEntry(entry.id, { amount: Math.max(0, amount) })}
                                ariaLabel={`${entry.label} amount`}
                                className="w-full rounded bg-transparent px-1 py-1 text-right text-[11px] sm:text-xs font-mono font-medium tabular-nums text-slate-700 outline-none focus:bg-[var(--surface-muted)] focus:ring-1 focus:ring-[#C5A059]"
                              />
                            )}
                          </td>
                          <td className={`${styles.excelTd} text-center`}>
                            {entry.sourceKey && entry.sourceKey !== 'MANUAL' ? (
                              <span className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[9px] font-mono font-bold text-slate-400">
                                Live
                              </span>
                            ) : (
                              !readOnly && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveEntry(entry.id)}
                                  aria-label={`Delete ${entry.label}`}
                                  title="Delete ledger"
                                  className="rounded-md p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )
                            )}
                          </td>
                        </tr>
                      );
                    })}

                    {!readOnly && (
                      <tr className="border-b border-[var(--border)]">
                        <td colSpan={3} className="px-3 sm:px-4 py-1.5">
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                            <button
                              type="button"
                              onClick={() => onAddEntry(groupName)}
                              className="inline-flex items-center gap-1 text-[10.5px] font-bold text-slate-600 hover:text-[#C5A059] transition-colors cursor-pointer"
                            >
                              <Plus className="h-3 w-3" /> Add ledger under {groupName}
                            </button>
                            {isCapitalGroup && (
                              <button
                                type="button"
                                onClick={onAddCapital}
                                className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#C5A059] hover:underline cursor-pointer"
                              >
                                <Plus className="h-3 w-3" /> Add capital contribution
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom-Aligned Total Row (Keeps Liabilities & Assets Totals Perfectly Level on Desktop) */}
      <div className={`${styles.excelFooterRow} mt-auto flex items-center justify-between px-3 sm:px-4 py-3 text-xs`}>
        <span className="font-extrabold uppercase tracking-[0.08em]">
          Total {SIDE_LABELS[side]}
        </span>
        <span className="font-mono text-sm font-black tabular-nums">
          {formatBalanceAmount(total)}
        </span>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, tone, status }: { label: string; value: number; tone: 'maroon' | 'blue' | 'green' | 'red'; status?: string }) {
  const toneStyles = {
    maroon: { card: styles.kpiMaroon, label: 'text-[#701A35]', val: 'text-[#701A35]', badge: 'bg-[#701A35]/10 text-[#701A35]' },
    blue: { card: styles.kpiBlue, label: 'text-sky-600', val: 'text-sky-600', badge: 'bg-sky-500/15 text-sky-600' },
    green: { card: styles.kpiEmerald, label: 'text-emerald-700', val: 'text-emerald-600', badge: 'bg-emerald-500/15 text-emerald-600' },
    red: { card: styles.kpiRose, label: 'text-rose-700', val: 'text-rose-500', badge: 'bg-rose-500/15 text-rose-500' },
  }[tone];
  return (
    <div className={`${styles.kpiCard} ${toneStyles.card}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`block text-[10px] font-mono font-bold uppercase tracking-[0.1em] ${toneStyles.label}`}>
          {label}
        </span>
        {status && (
          <span className={`rounded-full px-2 py-0.5 text-[9.5px] font-mono font-bold ${toneStyles.badge}`}>
            {status}
          </span>
        )}
      </div>
      <strong className={`mt-1 block truncate text-lg sm:text-xl font-black font-mono tabular-nums ${toneStyles.val}`}>
        {formatINR(value)}
      </strong>
    </div>
  );
}

function formatLedgerDate(value: string) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function formatSignedLedgerBalance(value: number) {
  if (Math.abs(value) < 0.005) return '—';
  return `${formatINR(Math.abs(value))} ${value < 0 ? 'Cr' : 'Dr'}`;
}

function CashLedgerDrawer({ receipts, asOfDate, onClose }: { receipts: ManualReceipt[]; asOfDate: string; onClose: () => void }) {
  const rows = useMemo(() => {
    return buildCashLedger(receipts, asOfDate).reduce<Array<CashLedgerRow & { runningBalance: number }>>((ledgerRows, row) => {
      const previousBalance = ledgerRows[ledgerRows.length - 1]?.runningBalance || 0;
      return [...ledgerRows, { ...row, runningBalance: previousBalance + row.credit - row.debit }];
    }, []);
  }, [asOfDate, receipts]);
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  const closingBalance = rows[rows.length - 1]?.runningBalance || 0;

  return (
    <ModalFrame onClose={onClose} placement="end" aria-label="Cash-in-Hand and Bank history" className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
      <aside className={`${styles.reportsSurface} relative flex h-full w-full max-w-5xl flex-col overflow-hidden sm:my-3 sm:mr-3 sm:h-[calc(100%-1.5rem)] sm:rounded-2xl border border-[#C5A059]/45 shadow-[0_24px_70px_rgba(0,0,0,0.62),0_0_32px_rgba(197,160,89,0.16)]`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />
        <header className={`${styles.reportNavHeader} flex items-start justify-between gap-4 px-4 py-3.5 sm:px-6 sm:py-4`}>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
              <BookOpen className="h-3.5 w-3.5" /> Tally-style ledger
            </p>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900 font-serif">Cash-in-Hand &amp; Bank</h2>
            <p className="mt-0.5 text-[11px] font-mono text-slate-500">Saved receipt history · As at {formatLedgerDate(asOfDate)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Cash-in-Hand and Bank history" className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="overflow-y-auto p-3.5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <LedgerSummary label="Total debit" value={totalDebit} tone="blue" />
            <LedgerSummary label="Total credit" value={totalCredit} tone="green" />
            <div className={`${styles.kpiCard} ${styles.kpiMaroon} col-span-2 sm:col-span-1`}>
              <span className="block text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#701A35]">Net movement</span>
              <strong className="mt-1 block text-lg font-black font-mono tabular-nums text-[#701A35]">{formatSignedLedgerBalance(closingBalance)}</strong>
            </div>
          </div>

          <section className={styles.boxGridContainer}>
            <div className={`${styles.reportNavHeader} px-4 py-3`}>
              <h3 className="text-xs font-bold text-slate-900 font-serif">Receipt history</h3>
              <p className="mt-0.5 text-[10px] text-slate-500">Every separately saved cash or bank receipt is shown here.</p>
            </div>
            {rows.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-slate-500">No saved cash or bank receipts for this date.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className={`${styles.excelTable} w-full min-w-[700px] text-xs`}>
                  <thead>
                    <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.08em]`}>
                      <th className={`${styles.excelTh} text-left`}>Date</th>
                      <th className={`${styles.excelTh} text-left`}>Particulars</th>
                      <th className={`${styles.excelTh} text-left`}>Receipt / Ref</th>
                      <th className={`${styles.excelTh} text-left`}>Mode</th>
                      <th className={`${styles.excelTh} text-right`}>Debit</th>
                      <th className={`${styles.excelTh} text-right`}>Credit</th>
                      <th className={`${styles.excelTh} text-right`}>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.id} className={styles.excelRow}>
                        <td className={`${styles.excelTd} whitespace-nowrap font-mono font-semibold text-slate-700`}>{formatLedgerDate(row.date)}</td>
                        <td className={`${styles.excelTd} font-semibold text-slate-800`}>{row.particulars}</td>
                        <td className={`${styles.excelTd} font-mono text-[10px] font-bold text-slate-600`}>{row.reference}</td>
                        <td className={`${styles.excelTd} text-[10px] font-bold text-slate-500`}>{row.mode}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-sky-600`}>{row.debit > 0 ? formatINR(row.debit) : '—'}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-emerald-600`}>{row.credit > 0 ? formatINR(row.credit) : '—'}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-bold ${row.runningBalance < 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{formatSignedLedgerBalance(row.runningBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className={`${styles.excelFooterRow} text-xs`}>
                      <td className={styles.excelTd} />
                      <td colSpan={3} className={styles.excelTd}>TOTAL · {rows.length} receipt{rows.length === 1 ? '' : 's'}</td>
                      <td className={`${styles.excelTd} text-right font-mono text-sky-600`}>{formatINR(totalDebit)}</td>
                      <td className={`${styles.excelTd} text-right font-mono text-emerald-600`}>{formatINR(totalCredit)}</td>
                      <td className={`${styles.excelTd} text-right font-mono`}>{formatSignedLedgerBalance(closingBalance)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      </aside>
    </ModalFrame>
  );
}

function CapitalLedgerDrawer({ rows, closingCash, onClose }: { rows: CapitalLedgerRow[]; closingCash: number; onClose: () => void }) {
  const ledgerRows = useMemo(() => rows.reduce<Array<CapitalLedgerRow & { runningCash: number }>>((result, row) => {
    const runningCash = (result[result.length - 1]?.runningCash || 0) + row.cashEffect;
    return [...result, { ...row, runningCash }];
  }, []), [rows]);
  const contributions = rows.filter((row) => row.category === 'Capital contribution').reduce((sum, row) => sum + row.credit, 0);
  const disbursements = rows.filter((row) => row.category === 'Loan disbursement').reduce((sum, row) => sum + row.debit, 0);
  const collections = rows.filter((row) => row.category === 'Collection').reduce((sum, row) => sum + row.credit, 0);
  const interest = rows.filter((row) => row.category === 'Interest booked').reduce((sum, row) => sum + row.credit, 0);

  return (
    <ModalFrame onClose={onClose} placement="end" aria-label="Capital account history" className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
      <aside className={`${styles.reportsSurface} relative flex h-full w-full max-w-6xl flex-col overflow-hidden sm:my-3 sm:mr-3 sm:h-[calc(100%-1.5rem)] sm:rounded-2xl border border-[#C5A059]/45 shadow-[0_24px_70px_rgba(0,0,0,0.62),0_0_32px_rgba(197,160,89,0.16)]`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />
        <header className={`${styles.reportNavHeader} flex items-start justify-between gap-4 px-4 py-3.5 sm:px-6 sm:py-4`}>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
              <BookOpen className="h-3.5 w-3.5" /> Tally-style ledger
            </p>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900 font-serif">Capital Account</h2>
            <p className="mt-0.5 text-[11px] font-mono text-slate-500">Capital contributions, loan deployment, collections and other cash movements.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Capital Account history" className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="overflow-y-auto p-3.5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-5">
            <LedgerSummary label="Capital contributions" value={contributions} tone="green" />
            <LedgerSummary label="Loan disbursements" value={disbursements} tone="blue" />
            <LedgerSummary label="Collections" value={collections} tone="green" />
            <LedgerSummary label="Interest booked" value={interest} tone="blue" />
            <div className={`${styles.kpiCard} ${styles.kpiMaroon} col-span-2 sm:col-span-1`}>
              <span className="block text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#701A35]">Balance-sheet cash</span>
              <strong className="mt-1 block text-lg font-black font-mono tabular-nums text-[#701A35]">{formatINR(closingCash)}</strong>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">Interest is booked as income and does not increase cash until the customer actually pays it.</p>

          <section className={styles.boxGridContainer}>
            <div className={`${styles.reportNavHeader} px-4 py-3`}>
              <h3 className="text-xs font-bold text-slate-900 font-serif">Complete capital flow</h3>
              <p className="mt-0.5 text-[10px] text-slate-500">Each row is generated from the saved capital, loan, installment and receipt records.</p>
            </div>
            {ledgerRows.length === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-slate-500">No capital or related transactions are available.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className={`${styles.excelTable} w-full min-w-[860px] text-xs`}>
                  <thead>
                    <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.08em]`}>
                      <th className={`${styles.excelTh} text-left`}>Date</th>
                      <th className={`${styles.excelTh} text-left`}>Particulars</th>
                      <th className={`${styles.excelTh} text-left`}>Category</th>
                      <th className={`${styles.excelTh} text-left`}>Loan Code / Reference</th>
                      <th className={`${styles.excelTh} text-right`}>Debit / Outflow</th>
                      <th className={`${styles.excelTh} text-right`}>Credit / Inflow</th>
                      <th className={`${styles.excelTh} text-right`}>Running cash</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledgerRows.map((row) => (
                      <tr key={row.id} className={styles.excelRow}>
                        <td className={`${styles.excelTd} whitespace-nowrap font-mono font-semibold text-slate-700`}>{formatLedgerDate(row.date)}</td>
                        <td className={`${styles.excelTd} font-semibold text-slate-800`}>
                          {row.particulars}
                          {row.nonCash && <span className="ml-2 rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[9px] font-bold text-slate-400">Non-cash</span>}
                        </td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-[10px] font-bold text-slate-500`}>{row.category}</td>
                        <td className={`${styles.excelTd} font-mono text-[10px] font-bold text-slate-600`}>{row.reference || '-'}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-sky-600`}>{row.debit > 0 ? formatINR(row.debit) : '-'}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-emerald-600`}>{row.credit > 0 ? formatINR(row.credit) : '-'}</td>
                        <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-bold ${row.runningCash < 0 ? 'text-rose-500' : 'text-[#C5A059]'}`}>{formatSignedLedgerBalance(row.runningCash)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className={`${styles.excelFooterRow} text-xs`}>
                      <td className={styles.excelTd} />
                      <td colSpan={3} className={styles.excelTd}>TOTAL - {ledgerRows.length} transaction{ledgerRows.length === 1 ? '' : 's'}</td>
                      <td className={`${styles.excelTd} text-right font-mono text-sky-600`}>{formatINR(rows.reduce((sum, row) => sum + row.debit, 0))}</td>
                      <td className={`${styles.excelTd} text-right font-mono text-emerald-600`}>{formatINR(rows.reduce((sum, row) => sum + row.credit, 0))}</td>
                      <td className={`${styles.excelTd} text-right font-mono`}>{formatSignedLedgerBalance(ledgerRows[ledgerRows.length - 1]?.runningCash || 0)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>
      </aside>
    </ModalFrame>
  );
}

function CapitalContributionModal({ draft, onChange, onClose, onSave }: { draft: CapitalContributionDraft; onChange: React.Dispatch<React.SetStateAction<CapitalContributionDraft>>; onClose: () => void; onSave: () => void }) {
  return (
    <ModalFrame onClose={onClose} aria-label="Add capital contribution" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <form onSubmit={(event) => { event.preventDefault(); onSave(); }} className={`${styles.reportsHeroCard} relative w-full max-w-lg overflow-hidden rounded-2xl border border-[#C5A059]/45 p-4 sm:p-6 shadow-[0_24px_70px_rgba(0,0,0,0.62),0_0_32px_rgba(197,160,89,0.18)]`}>
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-3.5">
          <div>
            <p className="text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">Capital account</p>
            <h2 className="mt-0.5 text-lg font-bold text-slate-900 font-serif">Add capital contribution</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Saved as a dated liability entry in the live balance-sheet calculation.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close capital contribution form" className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="text-[10px] font-mono font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
            Contributor
            <input autoFocus required value={draft.contributor} onChange={(event) => onChange((current) => ({ ...current, contributor: event.target.value }))} placeholder="Contributor name" className={`${styles.reportPeriodInput} mt-1 h-10 w-full rounded-lg px-3 text-sm font-semibold normal-case tracking-normal outline-none`} />
          </label>
          <label className="text-[10px] font-mono font-bold uppercase tracking-wide text-slate-500">
            Contribution date
            <input required type="date" value={draft.date} onChange={(event) => onChange((current) => ({ ...current, date: event.target.value }))} className={`${styles.reportPeriodInput} mt-1 h-10 w-full rounded-lg px-3 text-sm font-semibold normal-case tracking-normal outline-none`} />
          </label>
          <label className="text-[10px] font-mono font-bold uppercase tracking-wide text-slate-500">
            Amount
            <input required inputMode="decimal" value={draft.amount} onChange={(event) => onChange((current) => ({ ...current, amount: event.target.value }))} placeholder="Enter amount" className={`${styles.reportPeriodInput} mt-1 h-10 w-full rounded-lg px-3 text-sm font-semibold normal-case tracking-normal outline-none`} />
          </label>
          <label className="text-[10px] font-mono font-bold uppercase tracking-wide text-slate-500 sm:col-span-2">
            Reference (optional)
            <input value={draft.reference} onChange={(event) => onChange((current) => ({ ...current, reference: event.target.value }))} placeholder="Voucher, bank reference or note" className={`${styles.reportPeriodInput} mt-1 h-10 w-full rounded-lg px-3 text-sm font-semibold normal-case tracking-normal outline-none`} />
          </label>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} className={`${styles.loanFilterPill} rounded-xl px-4 py-2 text-xs font-bold cursor-pointer`}>Cancel</button>
          <button type="submit" className={`${styles.actionBtnPrimary} rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer`}>Save contribution</button>
        </div>
      </form>
    </ModalFrame>
  );
}

interface ReceivablesCustomerGroup {
  key: string;
  customerId: string;
  customerName: string;
  loanIds: string[];
  rows: ReceivablesLedgerRow[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
}

function groupReceivablesRows(rows: ReceivablesLedgerRow[]): ReceivablesCustomerGroup[] {
  const grouped = new Map<string, ReceivablesLedgerRow[]>();
  rows.forEach((row) => {
    const key = row.customerId || row.customerName || row.loanId;
    grouped.set(key, [...(grouped.get(key) || []), row]);
  });

  return Array.from(grouped.entries())
    .map(([key, customerRows]) => {
      let runningBalance = 0;
      const ledgerRows = customerRows.map((row) => {
        runningBalance += row.debit - row.credit;
        return { ...row, runningBalance };
      });
      return {
        key,
        customerId: customerRows[0]?.customerId || key,
        customerName: customerRows[0]?.customerName || 'Unassigned customer',
        loanIds: Array.from(new Set(customerRows.map((row) => row.loanId))),
        rows: ledgerRows,
        totalDebit: customerRows.reduce((sum, row) => sum + row.debit, 0),
        totalCredit: customerRows.reduce((sum, row) => sum + row.credit, 0),
        closingBalance: runningBalance,
      };
    })
    .sort((a, b) => a.customerName.localeCompare(b.customerName));
}

function ReceivablesLedgerDrawer({ loans, receipts, asOfDate, onClose }: { loans: Loan[]; receipts: ManualReceipt[]; asOfDate: string; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [expandedCustomers, setExpandedCustomers] = useState<Set<string>>(new Set());
  const rows = useMemo(() => buildReceivablesLedger(loans, asOfDate, receipts), [asOfDate, loans, receipts]);
  const customerGroups = useMemo(() => groupReceivablesRows(rows), [rows]);
  const visibleGroups = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return customerGroups;
    return customerGroups.filter((group) => [group.customerName, group.customerId, ...group.loanIds].join(' ').toLowerCase().includes(normalizedQuery));
  }, [customerGroups, query]);
  const totalDebit = rows.reduce((sum, row) => sum + row.debit, 0);
  const totalCredit = rows.reduce((sum, row) => sum + row.credit, 0);
  const closingBalance = rows[rows.length - 1]?.runningBalance || 0;

  const toggleCustomer = (key: string) => setExpandedCustomers((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });

  return (
    <ModalFrame onClose={onClose} placement="end" aria-label="Customer Receivables ledger" className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs">
      <aside className={`${styles.reportsSurface} relative flex h-full w-full max-w-5xl flex-col overflow-hidden sm:my-3 sm:mr-3 sm:h-[calc(100%-1.5rem)] sm:rounded-2xl border border-[#C5A059]/45 shadow-[0_24px_70px_rgba(0,0,0,0.62),0_0_32px_rgba(197,160,89,0.16)]`}>
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />
        <header className={`${styles.reportNavHeader} flex items-start justify-between gap-4 px-4 py-3.5 sm:px-6 sm:py-4`}>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.14em] text-[#C5A059]">
              <BookOpen className="h-3.5 w-3.5" /> Tally-style ledger
            </p>
            <h2 className="mt-1 truncate text-lg font-bold text-slate-900 font-serif">Customer Receivables</h2>
            <p className="mt-0.5 text-[11px] font-mono text-slate-500">Complete loan and collection history · As at {formatLedgerDate(asOfDate)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close Customer Receivables ledger" className="rounded-xl p-1.5 text-slate-400 border border-[var(--border)] hover:border-[#C5A059]/50 hover:bg-[#C5A059]/12 hover:text-[#C5A059] transition-all cursor-pointer shrink-0">
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="overflow-y-auto p-3.5 sm:p-6 space-y-4">
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <LedgerSummary label="Total debit" value={totalDebit} tone="blue" />
            <LedgerSummary label="Total credit" value={totalCredit} tone="green" />
            <div className={`${styles.kpiCard} ${styles.kpiMaroon} col-span-2 sm:col-span-1`}>
              <span className="block text-[10px] font-mono font-bold uppercase tracking-[0.1em] text-[#701A35]">Closing balance</span>
              <strong className="mt-1 block text-lg font-black font-mono tabular-nums text-[#701A35]">{formatSignedLedgerBalance(closingBalance)}</strong>
            </div>
          </div>

          <section className={styles.boxGridContainer}>
            <div className={`${styles.reportNavHeader} px-3.5 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4`}>
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs font-bold text-slate-900 font-serif">Customer-wise receivables</h3>
                    <span className="rounded-full bg-[#C5A059]/15 border border-[#C5A059]/30 px-2 py-0.5 text-[9.5px] font-mono font-bold text-[#C5A059]">
                      {visibleGroups.length} Clients
                    </span>
                  </div>
                  <p className="mt-0.5 text-[10px] text-slate-500">Click any customer row to inspect complete date-wise loan &amp; collection ledger.</p>
                </div>
              </div>
              <label className="relative block w-full sm:w-64 shrink-0">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search customer or loan"
                  aria-label="Search receivables customers"
                  className={`${styles.searchInput} h-9 w-full rounded-xl pl-9 pr-3 text-xs outline-none`}
                />
              </label>
            </div>
            <div className="divide-y divide-[var(--border)]">
              {visibleGroups.length === 0 ? (
                <p className="px-5 py-12 text-center text-sm text-slate-500">No customers match this search.</p>
              ) : (
                visibleGroups.map((group) => {
                  const expanded = expandedCustomers.has(group.key);
                  return (
                    <article key={group.key} className={expanded ? 'border-l-2 border-[#C5A059] bg-[var(--surface-muted)]/35' : ''}>
                      <button
                        type="button"
                        onClick={() => toggleCustomer(group.key)}
                        aria-expanded={expanded}
                        className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-[#C5A059]/8 sm:px-5 sm:py-3 cursor-pointer"
                      >
                        <span className="min-w-0 flex-1">
                          <strong className="block whitespace-normal break-words text-xs sm:text-sm text-[#C5A059] font-serif leading-snug">{group.customerName}</strong>
                          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-slate-500">
                            <span className="rounded bg-amber-500/12 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-500 border border-amber-500/25">{group.customerId}</span>
                            <span>{group.loanIds.length} loan{group.loanIds.length === 1 ? '' : 's'}</span>
                            <span>·</span>
                            <span>{group.rows.length} txn{group.rows.length === 1 ? '' : 's'}</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2.5 sm:gap-3">
                          <span className="text-right">
                            <span className="block text-[9px] font-mono font-bold uppercase tracking-[0.08em] text-slate-400">Closing</span>
                            <strong className={`mt-0.5 block text-xs sm:text-[13px] font-mono font-extrabold tabular-nums ${group.closingBalance < 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{formatSignedLedgerBalance(group.closingBalance)}</strong>
                          </span>
                          <ChevronDown className={`h-4 w-4 text-slate-400 transition-transform ${expanded ? 'rotate-180 text-[#C5A059]' : ''}`} />
                        </span>
                      </button>
                      {expanded && <ReceivablesLedgerTable rows={group.rows} totalDebit={group.totalDebit} totalCredit={group.totalCredit} closingBalance={group.closingBalance} />}
                    </article>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </aside>
    </ModalFrame>
  );
}

function ReceivablesLedgerTable({ rows, totalDebit, totalCredit, closingBalance }: { rows: ReceivablesLedgerRow[]; totalDebit: number; totalCredit: number; closingBalance: number }) {
  return (
    <div className="overflow-x-auto border-t border-[var(--border)]">
      <table className={`${styles.excelTable} w-full min-w-[820px] text-xs`}>
        <thead>
          <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-[0.08em]`}>
            <th className={`${styles.excelTh} text-left`}>Date</th>
            <th className={`${styles.excelTh} text-left`}>Customer / Particular</th>
            <th className={`${styles.excelTh} text-left`}>Loan / Ref</th>
            <th className={`${styles.excelTh} text-left`}>Status</th>
            <th className={`${styles.excelTh} text-right`}>Debit</th>
            <th className={`${styles.excelTh} text-right`}>Credit</th>
            <th className={`${styles.excelTh} text-right`}>Running balance</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => <ReceivablesLedgerTableRow key={row.id} row={row} />)}
        </tbody>
        <tfoot>
          <tr className={`${styles.excelFooterRow} text-xs`}>
            <td className={styles.excelTd} />
            <td colSpan={3} className={styles.excelTd}>TOTAL · {rows.length} transaction{rows.length === 1 ? '' : 's'}</td>
            <td className={`${styles.excelTd} text-right font-mono text-sky-600`}>{formatINR(totalDebit)}</td>
            <td className={`${styles.excelTd} text-right font-mono text-emerald-600`}>{formatINR(totalCredit)}</td>
            <td className={`${styles.excelTd} text-right font-mono`}>{formatSignedLedgerBalance(closingBalance)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function ReceivablesLedgerTableRow({ row }: { row: ReceivablesLedgerRow }) {
  return (
    <tr className={styles.excelRow}>
      <td className={`${styles.excelTd} whitespace-nowrap font-mono font-semibold text-slate-700`}>{formatLedgerDate(row.date)}</td>
      <td className={styles.excelTd}>
        <span className="block font-semibold text-slate-800">{row.customerName || 'Unassigned customer'}</span>
        <span className="mt-0.5 block text-[10px] text-slate-500">{row.installmentNo ? `Installment #${row.installmentNo}` : row.remarks || 'Receivable entry'}</span>
      </td>
      <td className={styles.excelTd}>
        <span className="block font-mono text-[10px] font-bold text-slate-700">{row.loanId}</span>
        <span className="mt-0.5 block text-[10px] text-slate-400">{row.reference || '—'}</span>
      </td>
      <td className={styles.excelTd}>
        <span className="inline-flex rounded-full bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold text-slate-500">{row.status}</span>
        {row.receivedDate && <span className="mt-1 block text-[10px] text-emerald-600">Received {formatLedgerDate(row.receivedDate)}</span>}
      </td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-sky-600`}>{row.debit > 0 ? formatINR(row.debit) : '—'}</td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-semibold text-emerald-600`}>{row.credit > 0 ? formatINR(row.credit) : '—'}</td>
      <td className={`${styles.excelTd} whitespace-nowrap text-right font-mono font-bold ${row.runningBalance < 0 ? 'text-emerald-600' : 'text-rose-500'}`}>{formatSignedLedgerBalance(row.runningBalance)}</td>
    </tr>
  );
}

function LedgerSummary({ label, value, tone }: { label: string; value: number; tone: 'blue' | 'green' }) {
  const toneStyles = tone === 'blue'
    ? { card: styles.kpiBlue, label: 'text-sky-600', val: 'text-sky-600' }
    : { card: styles.kpiEmerald, label: 'text-emerald-700', val: 'text-emerald-600' };
  return (
    <div className={`${styles.kpiCard} ${toneStyles.card}`}>
      <span className={`block text-[10px] font-mono font-bold uppercase tracking-[0.1em] ${toneStyles.label}`}>{label}</span>
      <strong className={`mt-1 block text-lg font-black font-mono tabular-nums ${toneStyles.val}`}>{formatINR(value)}</strong>
    </div>
  );
}

