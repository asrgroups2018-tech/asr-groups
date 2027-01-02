'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useApp } from '@/lib/store';
import { Company } from '@/lib/types';
import {
  Building2,
  Plus,
  Edit3,
  Trash2,
  Search,
  X,
  Upload,
  FileSpreadsheet,
  FileText,
  Loader2,
  Wallet,
  ShieldCheck,
  Landmark,
  TrendingUp,
  ArrowUp,
  ArrowDown,
} from 'lucide-react';
import { AddCompanyModal } from './AddCompanyModal';

const ImportCompaniesModal = dynamic(
  () => import('./ImportCompaniesModal').then((module) => module.ImportCompaniesModal),
  { ssr: false }
);
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { InlineOpeningBalanceEditor } from '@/components/ui/InlineOpeningBalanceEditor';
import {
  buildCompanyExportFilename,
  CompanyExportRow,
  exportCompaniesToExcel,
  exportCompaniesToPDF,
} from '@/lib/exportUtils';
import { computeCompanyLoansMetrics, buildCompanyExportRow } from './companyMetrics';
import styles from './CompaniesListView.module.css';

type CompanySortKey =
  | 'shortCode'
  | 'name'
  | 'ownership'
  | 'openingBalance'
  | 'totalFunded'
  | 'totalInterest'
  | 'totalCollected'
  | 'totalBalanceDue'
  | 'activeLoansCount';

export const CompaniesListView: React.FC = () => {
  const router = useRouter();
  const {
    companies,
    loans,
    setSelectedCompanyId,
    deleteCompany,
    updateCompanyOpeningBalance,
    showToast,
    isLoading,
  } = useApp();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [partyFilter, setPartyFilter] = useState<'ALL' | 'ASR' | 'OUTSIDE'>('ALL');
  const [companySearchQuery, setCompanySearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<CompanySortKey | 'default'>('default');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [selectedCompanyIds, setSelectedCompanyIds] = useState<Set<string>>(new Set());
  const [companyToDelete, setCompanyToDelete] = useState<Company | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [exportFormatActive, setExportFormatActive] = useState<'excel' | 'pdf' | null>(null);
  const selectAllCheckboxRef = useRef<HTMLInputElement>(null);

  const enrichedCompanies = useMemo(() => {
    return companies.map((c) => {
      const m = computeCompanyLoansMetrics(c, loans);
      return {
        ...c,
        totalFunded: m.totalFunded,
        totalPrincipal: m.totalPrincipal,
        totalInterest: m.totalInterest,
        totalCollected: m.totalCollected,
        totalBalanceDue: m.totalBalanceDue,
        activeLoansCount: m.loansCount,
        liveActiveLoansCount: m.activeLoansCount,
        liveClosedLoansCount: m.closedLoansCount,
      };
    });
  }, [companies, loans]);

  const filteredAndSorted = useMemo(() => {
    const query = companySearchQuery.trim().toLowerCase();

    const filtered = enrichedCompanies.filter((company) => {
      if (partyFilter === 'ASR' && company.isOutsideParty) return false;
      if (partyFilter === 'OUTSIDE' && !company.isOutsideParty) return false;
      if (!query) return true;

      return [
        company.shortCode,
        company.name,
        company.isOutsideParty ? 'Outside Party' : 'ASR GROUP',
        company.openingBalance,
        company.openingBalanceType,
        company.totalFunded,
        company.activeLoansCount,
      ].some((value) => String(value ?? '').toLowerCase().includes(query));
    });

    return [...filtered].sort((a, b) => {
      if (sortKey === 'default') {
        if (Boolean(a.isOutsideParty) !== Boolean(b.isOutsideParty)) {
          return a.isOutsideParty ? 1 : -1;
        }
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      }
      let cmp = 0;
      if (sortKey === 'shortCode') {
        cmp = a.shortCode.localeCompare(b.shortCode, undefined, { sensitivity: 'base' });
      } else if (sortKey === 'name') {
        cmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      } else if (sortKey === 'ownership') {
        cmp = Number(Boolean(a.isOutsideParty)) - Number(Boolean(b.isOutsideParty));
      } else if (sortKey === 'openingBalance') {
        cmp = (a.openingBalance || 0) - (b.openingBalance || 0);
      } else if (sortKey === 'totalFunded') {
        cmp = (a.totalFunded || 0) - (b.totalFunded || 0);
      } else if (sortKey === 'totalInterest') {
        cmp = (a.totalInterest || 0) - (b.totalInterest || 0);
      } else if (sortKey === 'totalCollected') {
        cmp = (a.totalCollected || 0) - (b.totalCollected || 0);
      } else if (sortKey === 'totalBalanceDue') {
        cmp = (a.totalBalanceDue || 0) - (b.totalBalanceDue || 0);
      } else if (sortKey === 'activeLoansCount') {
        cmp = (a.activeLoansCount || 0) - (b.activeLoansCount || 0);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [enrichedCompanies, partyFilter, companySearchQuery, sortKey, sortDir]);

  const totalPortfolioFunded = useMemo(
    () => enrichedCompanies.reduce((sum, c) => sum + (c.totalFunded || 0), 0),
    [enrichedCompanies]
  );

  const totalPortfolioPrincipal = useMemo(
    () => enrichedCompanies.reduce((sum, c) => sum + (c.totalPrincipal || 0), 0),
    [enrichedCompanies]
  );

  const totalPortfolioInterest = useMemo(
    () => enrichedCompanies.reduce((sum, c) => sum + (c.totalInterest || 0), 0),
    [enrichedCompanies]
  );

  const totalPortfolioCollected = useMemo(
    () => enrichedCompanies.reduce((sum, c) => sum + (c.totalCollected || 0), 0),
    [enrichedCompanies]
  );

  const totalPortfolioBalance = useMemo(
    () => enrichedCompanies.reduce((sum, c) => sum + (c.totalBalanceDue || 0), 0),
    [enrichedCompanies]
  );

  const asrCompanies = useMemo(() => enrichedCompanies.filter((c) => !c.isOutsideParty), [enrichedCompanies]);
  const outsideCompanies = useMemo(() => enrichedCompanies.filter((c) => c.isOutsideParty), [enrichedCompanies]);

  const asrTotalFunded = useMemo(
    () => asrCompanies.reduce((sum, c) => sum + (c.totalFunded || 0), 0),
    [asrCompanies]
  );
  const asrTotalInterest = useMemo(
    () => asrCompanies.reduce((sum, c) => sum + (c.totalInterest || 0), 0),
    [asrCompanies]
  );
  const asrTotalBalance = useMemo(
    () => asrCompanies.reduce((sum, c) => sum + (c.totalBalanceDue || 0), 0),
    [asrCompanies]
  );

  const outsideTotalFunded = useMemo(
    () => outsideCompanies.reduce((sum, c) => sum + (c.totalFunded || 0), 0),
    [outsideCompanies]
  );
  const outsideTotalInterest = useMemo(
    () => outsideCompanies.reduce((sum, c) => sum + (c.totalInterest || 0), 0),
    [outsideCompanies]
  );
  const outsideTotalBalance = useMemo(
    () => outsideCompanies.reduce((sum, c) => sum + (c.totalBalanceDue || 0), 0),
    [outsideCompanies]
  );

  const filteredTotalFunded = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalFunded || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalPrincipal = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalPrincipal || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalInterest = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalInterest || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalCollected = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalCollected || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalBalance = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.totalBalanceDue || 0), 0),
    [filteredAndSorted]
  );

  const filteredTotalLoans = useMemo(
    () => filteredAndSorted.reduce((sum, c) => sum + (c.activeLoansCount || 0), 0),
    [filteredAndSorted]
  );

  const visibleIds = useMemo(() => filteredAndSorted.map((c) => c.id), [filteredAndSorted]);
  const visibleSelectedCount = useMemo(
    () => visibleIds.filter((id) => selectedCompanyIds.has(id)).length,
    [visibleIds, selectedCompanyIds]
  );
  const allVisibleSelected = visibleIds.length > 0 && visibleSelectedCount === visibleIds.length;
  const someVisibleSelected = visibleSelectedCount > 0 && visibleSelectedCount < visibleIds.length;

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const activeSelectedCompanies = useMemo(
    () => enrichedCompanies.filter((c) => selectedCompanyIds.has(c.id)),
    [enrichedCompanies, selectedCompanyIds]
  );

  const exportTargets =
    activeSelectedCompanies.length > 0 ? activeSelectedCompanies : filteredAndSorted;

  const toggleCompanySelection = (id: string) => {
    setSelectedCompanyIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    setSelectedCompanyIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  const handleSort = (key: CompanySortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(
        key === 'shortCode' || key === 'name' || key === 'ownership' ? 'asc' : 'desc'
      );
    }
  };

  const handleOpenCompany = (company: Company) => {
    setSelectedCompanyId(company.id);
    router.push(`/companies/${company.id}`);
  };

  const handleDeleteConfirm = async () => {
    if (!companyToDelete) return;
    setIsDeleting(true);
    try {
      const ok = await deleteCompany(companyToDelete.id);
      if (ok) {
        setSelectedCompanyIds((prev) => {
          const next = new Set(prev);
          next.delete(companyToDelete.id);
          return next;
        });
      }
      setCompanyToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (activeSelectedCompanies.length === 0) return;
    setIsBulkDeleting(true);
    try {
      const next = new Set(selectedCompanyIds);
      for (const comp of activeSelectedCompanies) {
        const deleted = await deleteCompany(comp.id);
        if (deleted) next.delete(comp.id);
      }
      setSelectedCompanyIds(next);
      setIsBulkDeleteOpen(false);
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleExport = async (format: 'excel' | 'pdf') => {
    if (exportFormatActive || exportTargets.length === 0) return;
    const isSelectionExport = activeSelectedCompanies.length > 0;
    const exportRows: CompanyExportRow[] = exportTargets.map((c) => buildCompanyExportRow(c, loans));

    const filenamePrefix = buildCompanyExportFilename(exportRows, isSelectionExport);
    const subtitleTag = isSelectionExport
      ? 'Selected Companies'
      : partyFilter !== 'ALL' || companySearchQuery.trim()
        ? 'Filtered Companies'
        : 'All Companies';

    setExportFormatActive(format);
    try {
      if (format === 'excel') {
        await exportCompaniesToExcel(exportRows, filenamePrefix, subtitleTag);
      } else {
        await exportCompaniesToPDF(exportRows, filenamePrefix, subtitleTag);
      }
      showToast(
        format === 'excel' ? 'Excel Downloaded' : 'PDF Downloaded',
        `Saved ${filenamePrefix}.${format === 'excel' ? 'xlsx' : 'pdf'} (${exportRows.length} ${exportRows.length === 1 ? 'company' : 'companies'}).`,
        'success'
      );
    } finally {
      setExportFormatActive(null);
    }
  };

  if (isLoading && (!companies || companies.length === 0)) {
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
    <div className={`${styles.companiesPage} space-y-4 sm:space-y-5`}>
      {/* ─── Executive Header Bar ─── */}
      <div className={`${styles.companiesHeader} p-4 sm:px-6 sm:py-5 rounded-2xl flex flex-col lg:flex-row lg:items-center justify-between gap-3.5`}>
        <div className={styles.headerAccent} />
        <div className="relative z-10 flex items-start sm:items-center gap-3 pl-2 min-w-0">
          <div className={`${styles.headerBadge} w-10 h-10 rounded-xl flex items-center justify-center shrink-0`}>
            <Building2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-xl font-bold text-slate-950 font-serif">
                Funding Companies
              </h1>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 border border-amber-500/30">
                {companies.length} {companies.length === 1 ? 'Entity' : 'Entities'}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Internal ASR entities and outside investor funding sources
            </p>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-2 shrink-0 pl-2 sm:pl-0">
          <button
            type="button"
            onClick={() => setIsImportModalOpen(true)}
            className={`${styles.importExcelBtn} px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer`}
            title="Download template or import companies from Excel (.xlsx / .xls)"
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
              activeSelectedCompanies.length > 0
                ? `Export ${activeSelectedCompanies.length} selected to Excel (.xlsx)`
                : 'Export companies to Excel (.xlsx)'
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
                : activeSelectedCompanies.length > 0
                  ? `Excel (${activeSelectedCompanies.length})`
                  : 'Export Excel'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={exportFormatActive !== null || exportTargets.length === 0}
            className={`${styles.exportPdfBtn} px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed`}
            title={
              activeSelectedCompanies.length > 0
                ? `Export ${activeSelectedCompanies.length} selected to PDF (.pdf)`
                : 'Export companies to PDF (.pdf)'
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
                : activeSelectedCompanies.length > 0
                  ? `PDF (${activeSelectedCompanies.length})`
                  : 'Export PDF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className={`${styles.actionBtnPrimary} flex-1 sm:flex-none px-4 py-2 sm:py-2.5 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap`}
          >
            <Plus className="w-4 h-4" />
            <span>New Company</span>
          </button>
        </div>
      </div>

      {/* ─── 4 Glowing Executive KPI Cards (Including Dynamic Upfront Interest Split) ─── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className={`${styles.kpiCard} ${styles.kpiMaroon}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-[#701A35] uppercase tracking-wider font-mono">
              Total Funded Loans
            </span>
            <div className="w-7 h-7 rounded-lg bg-[#701A35]/10 text-[#701A35] flex items-center justify-center shrink-0">
              <Wallet className="w-3.5 h-3.5" />
            </div>
          </div>
          <div>
            <MoneyDisplay
              amount={totalPortfolioFunded}
              size="lg"
              amountClassName="text-[#701A35] font-black text-xl sm:text-2xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] font-mono text-slate-600 font-semibold flex flex-col gap-0.5`}>
            <span>Prin: ₹{totalPortfolioPrincipal.toLocaleString('en-IN')} · {asrCompanies.length} ASR + {outsideCompanies.length} Out</span>
            <span className="text-emerald-700">Paid: ₹{totalPortfolioCollected.toLocaleString('en-IN')} · <strong className="text-rose-600">Bal: ₹{totalPortfolioBalance.toLocaleString('en-IN')}</strong></span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiAmber}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-amber-900 uppercase tracking-wider font-mono">
              Interest Earnings
            </span>
            <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <MoneyDisplay
              amount={totalPortfolioInterest}
              size="lg"
              amountClassName="text-[#701A35] font-black text-xl sm:text-2xl leading-none tracking-tight"
            />
            <span className="text-[10px] font-mono font-bold text-amber-800 tabular-nums">
              {totalPortfolioFunded > 0 ? ((totalPortfolioInterest / totalPortfolioFunded) * 100).toFixed(1) : '0.0'}% yield
            </span>
          </div>
          <div className={`${styles.kpiFooter} text-[10px] font-mono font-bold flex flex-col gap-0.5`}>
            <span className="text-emerald-700 dark:text-emerald-300 tabular-nums">
              ASR Own: ₹{asrTotalInterest.toLocaleString('en-IN')} (
              {totalPortfolioInterest > 0 ? ((asrTotalInterest / totalPortfolioInterest) * 100).toFixed(0) : 0}%)
            </span>
            <span className="text-purple-700 dark:text-purple-300 tabular-nums">
              Outside: ₹{outsideTotalInterest.toLocaleString('en-IN')} (
              {totalPortfolioInterest > 0 ? ((outsideTotalInterest / totalPortfolioInterest) * 100).toFixed(0) : 0}%)
            </span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiEmerald}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-emerald-900 uppercase tracking-wider font-mono">
              ASR GROUP Funded
            </span>
            <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" />
            </div>
          </div>
          <div>
            <MoneyDisplay
              amount={asrTotalFunded}
              size="lg"
              amountClassName="text-emerald-700 font-black text-xl sm:text-2xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] font-mono text-emerald-800 font-bold flex flex-col gap-0.5`}>
            <span className="break-words">{asrCompanies.length} {asrCompanies.length === 1 ? 'Co.' : 'Cos.'}{asrCompanies.length > 0 ? ` · ${asrCompanies.map((c) => c.shortCode).join(' · ')}` : ''}</span>
            <span className="text-amber-700 dark:text-amber-300">Int: ₹{asrTotalInterest.toLocaleString('en-IN')} · <span className="text-rose-700">Bal: ₹{asrTotalBalance.toLocaleString('en-IN')}</span></span>
          </div>
        </div>

        <div className={`${styles.kpiCard} ${styles.kpiPurple}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold text-purple-900 uppercase tracking-wider font-mono">
              Outside Parties Funded
            </span>
            <div className="w-7 h-7 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
              <Landmark className="w-3.5 h-3.5" />
            </div>
          </div>
          <div>
            <MoneyDisplay
              amount={outsideTotalFunded}
              size="lg"
              amountClassName="text-purple-700 font-black text-xl sm:text-2xl leading-none tracking-tight"
            />
          </div>
          <div className={`${styles.kpiFooter} text-[10px] font-mono text-purple-800 font-bold flex flex-col gap-0.5`}>
            <span className="break-words">{outsideCompanies.length} {outsideCompanies.length === 1 ? 'Co.' : 'Cos.'}{outsideCompanies.length > 0 ? ` · ${outsideCompanies.map((c) => c.shortCode).join(' · ')}` : ''}</span>
            <span className="text-amber-700 dark:text-amber-300">Int: ₹{outsideTotalInterest.toLocaleString('en-IN')} · <span className="text-rose-700">Bal: ₹{outsideTotalBalance.toLocaleString('en-IN')}</span></span>
          </div>
        </div>
      </div>

      {/* ─── Filter & Search Toolbar ─── */}
      {companies.length > 0 && (
        <div className={`${styles.companiesSurface} p-3 sm:p-4 rounded-2xl space-y-2.5`}>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            <div className="w-full sm:w-auto">
              <div className={`${styles.filterGroup} grid grid-cols-3 sm:inline-flex w-full sm:w-auto`}>
                {([
                  { id: 'ALL', mobileLabel: 'All', label: 'All Entities' },
                  { id: 'ASR', mobileLabel: 'ASR Own', label: 'ASR GROUP Internal' },
                  { id: 'OUTSIDE', mobileLabel: 'Outside', label: 'Outside Parties' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPartyFilter(tab.id)}
                    className={`${styles.filterPill} cursor-pointer whitespace-nowrap text-center !px-2 sm:!px-3.5 ${
                      partyFilter === tab.id ? styles.filterPillActive : ''
                    }`}
                  >
                    <span className="sm:hidden">{tab.mobileLabel}</span>
                    <span className="hidden sm:inline">{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className={`${styles.searchInputWrap} w-full md:w-80`}>
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={companySearchQuery}
                onChange={(e) => setCompanySearchQuery(e.target.value)}
                placeholder="Search company name, short code, ownership..."
                className={`${styles.searchInput} w-full h-10 rounded-xl pl-9 ${
                  companySearchQuery ? 'pr-9' : 'pr-3.5'
                } text-xs sm:text-sm`}
              />
              {companySearchQuery && (
                <button
                  type="button"
                  onClick={() => setCompanySearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500 pt-0.5">
            <span>
              Showing <strong className="text-slate-800">{filteredAndSorted.length}</strong> of{' '}
              <strong className="text-slate-800">{companies.length}</strong> funding entities
            </span>
            <span className="lg:hidden text-[10px] text-slate-400">← Swipe table →</span>
          </div>
        </div>
      )}

      {/* ─── Bulk Selection Delete Bar ─── */}
      {activeSelectedCompanies.length > 0 && (
        <div className={`${styles.bulkSelectionBar} animate-in fade-in duration-150`}>
          <div className="flex items-center gap-2 min-w-0">
            <span className={`${styles.selectedCountPill} font-mono text-[11px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap shrink-0`}>
              {activeSelectedCompanies.length} selected
            </span>
            <span className="hidden sm:inline text-xs text-slate-600 font-medium break-words">
              {activeSelectedCompanies.length === 1
                ? activeSelectedCompanies[0].name
                : `${activeSelectedCompanies.length} company profiles ready`}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedCompanyIds(new Set())}
              className={`${styles.actionBtnSecondary} px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap`}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setIsBulkDeleteOpen(true)}
              disabled={isBulkDeleting}
              className={`${styles.bulkDeleteBtn} px-3 sm:px-3.5 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap`}
            >
              <Trash2 className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Delete ({activeSelectedCompanies.length})</span>
              <span className="hidden sm:inline">Delete Selected ({activeSelectedCompanies.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* ─── Empty State or Unified Excel Box-Grid Table ─── */}
      {companies.length === 0 ? (
        <div className={`${styles.companiesSurface} rounded-2xl p-10 sm:p-14 text-center space-y-3`}>
          <div className="w-12 h-12 rounded-2xl bg-[#701A35]/10 text-[#701A35] flex items-center justify-center mx-auto">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 font-serif">No Companies Registered</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
              Add funding companies before creating partner loan splits.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className={`${styles.actionBtnPrimary} px-4 py-2.5 text-xs font-extrabold rounded-xl cursor-pointer inline-flex items-center gap-1.5`}
          >
            <Plus className="w-4 h-4" />
            <span>Add First Company</span>
          </button>
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className={`${styles.companiesSurface} rounded-2xl p-10 text-center space-y-3`}>
          <Search className="w-8 h-8 text-slate-400 mx-auto" />
          <div>
            <h3 className="text-sm font-bold text-slate-900">No Matching Companies</h3>
            <p className="text-xs text-slate-500 mt-1">
              Try clearing your search or ownership filter to see all registered entities.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setPartyFilter('ALL');
              setCompanySearchQuery('');
            }}
            className={`${styles.actionBtnSecondary} px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer`}
          >
            Show All Companies
          </button>
        </div>
      ) : (
        <div className={styles.boxGridContainer}>
          <table className={styles.excelTable}>
            <colgroup>
              <col style={{ width: '3.5%' }} />
              <col style={{ width: '8.5%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '10.5%' }} />
              <col style={{ width: '9.5%' }} />
              <col style={{ width: '10%' }} />
              <col style={{ width: '5.5%' }} />
              <col style={{ width: '6%' }} />
            </colgroup>
            <thead>
              <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
                <th
                  onClick={toggleSelectAllVisible}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${styles.excelCheckboxTh} cursor-pointer`}
                  title={allVisibleSelected ? 'Deselect all visible companies' : 'Select all visible companies'}
                >
                  <input
                    ref={selectAllCheckboxRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAllVisible}
                    onClick={(e) => e.stopPropagation()}
                    aria-label={allVisibleSelected ? 'Deselect all visible companies' : 'Select all visible companies'}
                    className={styles.excelCheckbox}
                  />
                </th>
                <th
                  onClick={() => handleSort('shortCode')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'shortCode' ? styles.excelThActive : ''
                  } text-center cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-center gap-1">
                    <span>Short Code</span>
                    {sortKey === 'shortCode' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('name')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'name' ? styles.excelThActive : ''
                  } text-left cursor-pointer`}
                >
                  <span className="inline-flex items-center gap-1">
                    <span>Company Name</span>
                    {sortKey === 'name' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('ownership')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'ownership' ? styles.excelThActive : ''
                  } text-center cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-center gap-1">
                    <span>Ownership</span>
                    {sortKey === 'ownership' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('openingBalance')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'openingBalance' ? styles.excelThActive : ''
                  } text-right cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Opening Balance</span>
                    {sortKey === 'openingBalance' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('totalFunded')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'totalFunded' ? styles.excelThActive : ''
                  } text-right cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Funded (₹)</span>
                    {sortKey === 'totalFunded' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('totalInterest')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'totalInterest' ? styles.excelThActive : ''
                  } text-right cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Interest (₹)</span>
                    {sortKey === 'totalInterest' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('totalCollected')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'totalCollected' ? styles.excelThActive : ''
                  } text-right cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Collected (₹)</span>
                    {sortKey === 'totalCollected' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
                  </span>
                </th>
                <th
                  onClick={() => handleSort('totalBalanceDue')}
                  className={`${styles.excelTh} ${styles.excelThSortable} ${
                    sortKey === 'totalBalanceDue' ? styles.excelThActive : ''
                  } text-right cursor-pointer`}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Balance Due</span>
                    {sortKey === 'totalBalanceDue' && (sortDir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />)}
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
                <th className={`${styles.excelTh} text-center`}>
                  Actions
                </th>
              </tr>
            </thead>

            <tbody>
              {filteredAndSorted.map((c) => {
                const isSelected = selectedCompanyIds.has(c.id);
                return (
                  <tr
                    key={c.id}
                    onClick={() => handleOpenCompany(c)}
                    className={`${styles.excelRow} ${isSelected ? styles.excelRowSelected : ''} cursor-pointer group`}
                  >
                    <td
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleCompanySelection(c.id);
                      }}
                      className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} cursor-pointer`}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleCompanySelection(c.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${c.name}`}
                        className={styles.excelCheckbox}
                      />
                    </td>

                    <td className={`${styles.excelTd} text-center`}>
                      <span className="font-mono text-xs font-extrabold px-2 py-0.5 rounded bg-amber-500/12 border border-amber-500/28 text-[#701A35] inline-block">
                        {c.shortCode}
                      </span>
                    </td>

                    <td className={styles.excelTd}>
                      <div className="min-w-0">
                        <span className="font-bold text-[#701A35] group-hover:underline text-xs block whitespace-normal break-words leading-snug">
                          {c.name}
                        </span>
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          {c.isOutsideParty ? 'Outside Party Entity' : 'ASR GROUP Internal Entity'}
                        </span>
                      </div>
                    </td>

                    <td className={`${styles.excelTd} text-center`}>
                      <span
                        className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border inline-block whitespace-nowrap ${
                          c.isOutsideParty
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {c.isOutsideParty ? 'Outside Party' : 'ASR GROUP'}
                      </span>
                    </td>

                    <td className={`${styles.excelTd} text-right`} onClick={(e) => e.stopPropagation()}>
                      <div className="flex justify-end">
                        <InlineOpeningBalanceEditor
                          amount={c.openingBalance}
                          type={c.openingBalanceType}
                          onSave={async (amount, type) => {
                            await updateCompanyOpeningBalance(c.id, amount, type);
                          }}
                          compact
                        />
                      </div>
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      <MoneyDisplay
                        amount={c.totalFunded || 0}
                        size="sm"
                        amountClassName="text-slate-900 font-bold block text-right"
                      />
                      {(c.totalInterest || 0) > 0 && (
                        <span className="text-[9.5px] text-slate-500 font-semibold block mt-0.5 tabular-nums">
                          Prin: ₹{(c.totalPrincipal || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      {(c.totalInterest || 0) > 0 ? (
                        <div className="flex flex-col items-end gap-0.5">
                          <span className="inline-block px-1.5 py-0.5 rounded-md bg-amber-100/90 text-amber-950 border border-amber-300/80 font-mono text-[11px] font-bold">
                            ₹{(c.totalInterest || 0).toLocaleString('en-IN')}
                          </span>
                          <span
                            className={`text-[9px] font-bold leading-tight ${
                              c.isOutsideParty
                                ? 'text-purple-700 dark:text-purple-300'
                                : 'text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {c.isOutsideParty ? 'Outside' : 'ASR Own'} ·{' '}
                            {(c.totalFunded || 0) > 0
                              ? `${(((c.totalInterest || 0) / (c.totalFunded || 1)) * 100).toFixed(1)}%`
                              : '0%'}
                          </span>
                        </div>
                      ) : (
                        <span className="text-slate-400 font-mono text-xs font-bold">—</span>
                      )}
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      <MoneyDisplay
                        amount={c.totalCollected || 0}
                        size="sm"
                        amountClassName="text-emerald-600 font-bold block text-right"
                      />
                    </td>

                    <td className={`${styles.excelTd} text-right font-mono`}>
                      {(c.totalBalanceDue || 0) === 0 && (c.totalFunded || 0) > 0 ? (
                        <span className="font-mono text-xs font-extrabold text-emerald-600 block text-right">
                          ₹0 ✓
                        </span>
                      ) : (
                        <MoneyDisplay
                          amount={c.totalBalanceDue || 0}
                          size="sm"
                          amountClassName={`${(c.totalBalanceDue || 0) > 0 ? 'text-rose-500' : 'text-emerald-600'} font-bold block text-right`}
                        />
                      )}
                    </td>

                    <td className={`${styles.excelTd} text-center`}>
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-slate-800 font-bold inline-block tabular-nums whitespace-nowrap">
                          {c.activeLoansCount || 0}
                        </span>
                        {(c.activeLoansCount || 0) > 0 && (
                          <span className={`font-mono text-[9.5px] font-bold whitespace-nowrap ${
                            c.liveActiveLoansCount === 0 ? 'text-slate-500' : 'text-emerald-600'
                          }`}>
                            {c.liveActiveLoansCount === 0
                              ? 'Closed'
                              : c.liveClosedLoansCount > 0
                                ? `${c.liveActiveLoansCount}A · ${c.liveClosedLoansCount}C`
                                : 'Active'}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className={`${styles.excelTd} text-center`} onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCompanyId(c.id);
                            router.push(`/companies/${c.id}?edit=1`);
                          }}
                          className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer`}
                          title="Edit Company Details & Banking"
                          aria-label={`Edit ${c.name}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCompanyToDelete(c)}
                          className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                          title="Delete Company"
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
              <tr className={`${styles.excelFooterRow} text-xs font-mono font-bold`}>
                <td colSpan={5} className={`${styles.excelTd} text-left text-[#701A35] uppercase tracking-wider text-[11px]`}>
                  Total · {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'Company' : 'Companies'}
                </td>
                <td className={`${styles.excelTd} text-right text-[#701A35]`}>
                  <MoneyDisplay
                    amount={filteredTotalFunded}
                    size="sm"
                    amountClassName="text-[#701A35] font-black block text-right"
                  />
                  {filteredTotalInterest > 0 && (
                    <span className="text-[9.5px] text-slate-500 font-semibold block mt-0.5 tabular-nums">
                      Prin: ₹{filteredTotalPrincipal.toLocaleString('en-IN')}
                    </span>
                  )}
                </td>
                <td className={`${styles.excelTd} text-right text-amber-700`}>
                  <MoneyDisplay
                    amount={filteredTotalInterest}
                    size="sm"
                    amountClassName="text-amber-700 dark:text-amber-300 font-black block text-right"
                  />
                </td>
                <td className={`${styles.excelTd} text-right text-emerald-600`}>
                  <MoneyDisplay
                    amount={filteredTotalCollected}
                    size="sm"
                    amountClassName="text-emerald-600 font-black block text-right"
                  />
                </td>
                <td className={`${styles.excelTd} text-right text-rose-500`}>
                  <MoneyDisplay
                    amount={filteredTotalBalance}
                    size="sm"
                    amountClassName={`${filteredTotalBalance > 0 ? 'text-rose-500' : 'text-emerald-600'} font-black block text-right`}
                  />
                </td>
                <td className={`${styles.excelTd} text-center text-[#701A35] tabular-nums`}>
                  {filteredTotalLoans}
                </td>
                <td className={styles.excelTd} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Add Company Modal */}
      <AddCompanyModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
      />

      {/* Import Companies from Excel Modal */}
      <ImportCompaniesModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
      />

      {/* Delete Company Confirmation */}
      <ConfirmModal
        isOpen={!!companyToDelete}
        onClose={() => setCompanyToDelete(null)}
        onConfirm={handleDeleteConfirm}
        isLoading={isDeleting}
        title="Delete Company"
        message={`Please confirm deletion of ${companyToDelete?.name} (${companyToDelete?.shortCode}). Existing historical loan records will remain intact.`}
        itemName={companyToDelete?.name}
        itemCode={companyToDelete?.shortCode}
        itemAmount={companyToDelete?.totalFunded}
        confirmText="Delete Company"
        variant="danger"
      />

      {/* Bulk Delete Selected Companies Confirmation */}
      <ConfirmModal
        isOpen={isBulkDeleteOpen}
        onClose={() => {
          if (!isBulkDeleting) setIsBulkDeleteOpen(false);
        }}
        onConfirm={handleBulkDeleteConfirm}
        isLoading={isBulkDeleting}
        title="Delete Selected Companies"
        message={`Please confirm deletion of ${activeSelectedCompanies.length} selected ${
          activeSelectedCompanies.length === 1 ? 'company' : 'companies'
        }. Existing historical loan splits remain intact.`}
        itemName={`${activeSelectedCompanies.length} Selected ${
          activeSelectedCompanies.length === 1 ? 'Company' : 'Companies'
        }`}
        itemCode={
          activeSelectedCompanies
            .slice(0, 4)
            .map((c) => c.shortCode)
            .join(', ') +
          (activeSelectedCompanies.length > 4
            ? ` +${activeSelectedCompanies.length - 4} more`
            : '')
        }
        confirmText={`Delete ${activeSelectedCompanies.length} ${
          activeSelectedCompanies.length === 1 ? 'Company' : 'Companies'
        }`}
        variant="danger"
      />
    </div>
  );
};
