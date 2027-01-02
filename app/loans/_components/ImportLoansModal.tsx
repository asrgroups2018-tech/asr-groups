'use client';

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { useApp } from '@/lib/store';
import {
  downloadNewLoanExcelTemplate,
  parseNewLoanExcelFile,
  ParsedNewLoanRow,
  ParsedNewLoanInstallment,
  EditableLoanDraft,
  revalidateImportedLoanRow,
} from '@/lib/utils/loanImportExcel';
import { computeLoanInterestSplit } from '@/lib/utils/interestSplit';
import { CompanySplitBadge } from '@/components/ui/CompanySplitBadge';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
import { DropdownOption, RepaymentFrequency } from '@/lib/types';
import {
  Upload,
  Download,
  FileSpreadsheet,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RotateCcw,
  Sparkles,
  Users,
  Landmark,
  Calendar,
  ChevronRight,
  ChevronDown,
  Edit3,
  Trash2,
  Check,
} from 'lucide-react';
import styles from './LoansListView.module.css';

interface ImportLoansModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const FREQUENCY_OPTIONS = [
  { value: 'Monthly', label: 'Monthly' },
  { value: 'Weekly', label: 'Weekly' },
  { value: 'Bi-Weekly', label: 'Bi-Weekly' },
  { value: 'Custom', label: 'Custom' },
];

const OPENING_TYPE_OPTIONS = [
  { value: 'DEBIT', label: 'DEBIT (Dr)' },
  { value: 'CREDIT', label: 'CREDIT (Cr)' },
];

const isChequePaymentMode = (mode?: string | null): boolean =>
  String(mode || '').trim().toUpperCase().includes('CHEQ');

interface ImportRowEditorCardProps {
  editDraft: EditableLoanDraft;
  companies: ReturnType<typeof useApp>['companies'];
  paymentModeOptions: DropdownOption[];
  draftSplitSum: number;
  setEditDraft: React.Dispatch<React.SetStateAction<EditableLoanDraft | null>>;
  onCancel: () => void;
  onSave: () => void;
}

const ImportRowEditorCard: React.FC<ImportRowEditorCardProps> = ({
  editDraft,
  companies,
  paymentModeOptions,
  draftSplitSum,
  setEditDraft,
  onCancel,
  onSave,
}) => {
  const modeSelectOptions = useMemo(() => {
    const opts = paymentModeOptions.map((o) => ({ value: o.value, label: o.label }));
    const cur = String(editDraft.paymentThrough || '').trim();
    if (cur && !opts.some((o) => o.value.toUpperCase() === cur.toUpperCase())) {
      opts.unshift({ value: cur, label: cur });
    }
    return opts;
  }, [paymentModeOptions, editDraft.paymentThrough]);

  const chequeModeOptionValue = useMemo(() => {
    const match = paymentModeOptions.find((o) => isChequePaymentMode(o.value));
    return match?.value || 'CHEQUE';
  }, [paymentModeOptions]);

  const liveDraftBreakdown = useMemo(() => {
    const activeSplits = Object.entries(editDraft.companyPcts)
      .filter(([, pct]) => (Number(pct) || 0) > 0)
      .map(([cid, pct]) => {
        const comp = companies.find((c) => c.id === cid);
        return {
          companyId: cid,
          companyCode: comp?.shortCode || cid,
          companyName: comp?.name || cid,
          isOutsideParty: comp?.isOutsideParty,
          splitPercent: Number(pct) || 0,
          splitAmount: Math.round(((Number(editDraft.totalAmount) || 0) * (Number(pct) || 0)) / 100),
        };
      });
    return computeLoanInterestSplit({
      totalAmount: editDraft.totalAmount,
      disbursedAmount: editDraft.disbursedAmount,
      interestAmount: editDraft.interestAmount,
      splits: activeSplits,
      companies,
    });
  }, [editDraft.companyPcts, editDraft.totalAmount, editDraft.disbursedAmount, editDraft.interestAmount, companies]);

  return (
  <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/45 bg-[var(--surface)] shadow-[0_12px_34px_rgba(197,160,89,0.12)] p-3.5 sm:p-4 space-y-3.5 animate-in fade-in slide-in-from-top-1 duration-200">
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-[#701A35]" />

    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--border)]">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/40 text-[#C5A059]">
          <Edit3 className="w-3.5 h-3.5" />
        </span>
        <span className="text-xs font-extrabold font-mono uppercase tracking-wider text-[#C5A059]">
          Edit Row #{editDraft.rowNumber} Details &amp; Splits
        </span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          className={`${styles.actionBtnSecondary} px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer`}
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSave}
          className={`${styles.actionBtnPrimary} px-3.5 py-1.5 rounded-lg text-[11px] font-extrabold inline-flex items-center gap-1 shadow-[0_0_14px_rgba(197,160,89,0.3)] cursor-pointer`}
        >
          <Check className="w-3.5 h-3.5" />
          <span>Save &amp; Rebuild EMIs</span>
        </button>
      </div>
    </div>

    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Client Name *
        </label>
        <input
          type="text"
          value={editDraft.customerName}
          onChange={(e) =>
            setEditDraft((d) => (d ? { ...d, customerName: e.target.value } : d))
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] text-xs font-semibold focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Place / City
        </label>
        <input
          type="text"
          value={editDraft.place}
          onChange={(e) =>
            setEditDraft((d) => (d ? { ...d, place: e.target.value } : d))
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Loan Code No
        </label>
        <input
          type="text"
          value={editDraft.codeNo}
          onChange={(e) =>
            setEditDraft((d) => (d ? { ...d, codeNo: e.target.value } : d))
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Total Loan Amount (₹) *
        </label>
        <DraftNumberInput
          value={editDraft.totalAmount}
          commitOnChange
          showAmountWords
          placeholder="e.g. 1,00,000"
          ariaLabel="Total Loan Amount"
          onCommit={(val) =>
            setEditDraft((d) => {
              if (!d) return d;
              const intAmt = Math.max(0, Number(d.interestAmount) || 0);
              const nextDisb =
                intAmt > 0 && val >= intAmt
                  ? val - intAmt
                  : d.disbursedAmount === null || intAmt === 0
                    ? val > 0
                      ? val
                      : null
                    : d.disbursedAmount;
              return { ...d, totalAmount: val, disbursedAmount: nextDisb };
            })
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs font-bold focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>

      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Start Date (YYYY-MM-DD) *
        </label>
        <input
          type="date"
          value={editDraft.startDate}
          onChange={(e) =>
            setEditDraft((d) => (d ? { ...d, startDate: e.target.value } : d))
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Payment Plan *
        </label>
        <CustomSelect
          value={editDraft.frequency}
          options={FREQUENCY_OPTIONS}
          onChange={(val) =>
            setEditDraft((d) =>
              d ? { ...d, frequency: val as RepaymentFrequency } : d
            )
          }
          size="sm"
          buttonClassName="h-8 rounded-lg text-xs"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Total EMIs *
        </label>
        <input
          type="number"
          min="1"
          value={editDraft.installmentCount}
          onChange={(e) =>
            setEditDraft((d) =>
              d
                ? { ...d, installmentCount: Math.max(1, Number(e.target.value) || 1) }
                : d
            )
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Balance Type
        </label>
        <CustomSelect
          value={editDraft.openingBalanceType}
          options={OPENING_TYPE_OPTIONS}
          onChange={(val) =>
            setEditDraft((d) =>
              d ? { ...d, openingBalanceType: val as 'DEBIT' | 'CREDIT' } : d
            )
          }
          size="sm"
          buttonClassName="h-8 rounded-lg text-xs"
        />
      </div>

      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Principal Given (₹)
        </label>
        <DraftNumberInput
          value={editDraft.disbursedAmount ?? 0}
          commitOnChange
          showAmountWords
          placeholder="e.g. 85,000"
          ariaLabel="Principal Given"
          onCommit={(val) =>
            setEditDraft((d) => {
              if (!d) return d;
              const tot = Number(d.totalAmount) || 0;
              const nextDisb = val > 0 ? val : null;
              const nextInt =
                tot > 0 && val >= 0 && val <= tot
                  ? tot - val > 0
                    ? tot - val
                    : null
                  : d.interestAmount;
              return { ...d, disbursedAmount: nextDisb, interestAmount: nextInt };
            })
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="flex items-center justify-between gap-1 text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          <span>Upfront Interest (₹)</span>
          {liveDraftBreakdown.totalInterest > 0 &&
            (liveDraftBreakdown.ownershipKind === 'MIXED' ? (
              <span className="text-[9px] text-[#C5A059] normal-case font-extrabold">
                ASR ₹{liveDraftBreakdown.asrInterest.toLocaleString('en-IN')} · Out ₹{liveDraftBreakdown.outsideInterest.toLocaleString('en-IN')}
              </span>
            ) : liveDraftBreakdown.ownershipKind === 'OUTSIDE' ? (
              <span className="text-[9px] text-purple-500 normal-case font-extrabold">Outside</span>
            ) : liveDraftBreakdown.ownershipKind === 'ASR' ? (
              <span className="text-[9px] text-emerald-500 normal-case font-extrabold">ASR Own</span>
            ) : null)}
        </label>
        <DraftNumberInput
          value={editDraft.interestAmount ?? 0}
          commitOnChange
          showAmountWords
          placeholder="e.g. 15,000"
          ariaLabel="Upfront Interest Amount"
          onCommit={(val) =>
            setEditDraft((d) => {
              if (!d) return d;
              const tot = Number(d.totalAmount) || 0;
              const nextInt = val > 0 ? val : null;
              const nextDisb =
                tot > 0 && val >= 0 && val <= tot ? tot - val : d.disbursedAmount;
              return { ...d, interestAmount: nextInt, disbursedAmount: nextDisb };
            })
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Payment Mode
        </label>
        <CustomSelect
          value={editDraft.paymentThrough}
          options={modeSelectOptions}
          placeholder="Select mode..."
          onChange={(val) =>
            setEditDraft((d) =>
              d
                ? {
                    ...d,
                    paymentThrough: val,
                    chequeNumber: isChequePaymentMode(val) ? d.chequeNumber : '',
                  }
                : d
            )
          }
          size="sm"
          buttonClassName="h-8 rounded-lg text-xs"
        />
      </div>
      <div>
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Cheque No
        </label>
        <input
          type="text"
          value={editDraft.chequeNumber}
          placeholder="e.g. 123456"
          onChange={(e) => {
            const nextChq = e.target.value;
            setEditDraft((d) =>
              d
                ? {
                    ...d,
                    chequeNumber: nextChq,
                    paymentThrough:
                      nextChq.trim() && !isChequePaymentMode(d.paymentThrough)
                        ? chequeModeOptionValue
                        : d.paymentThrough,
                  }
                : d
            );
          }}
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <label className="block text-[10px] font-mono uppercase font-bold text-slate-500 mb-1">
          Remarks
        </label>
        <input
          type="text"
          value={editDraft.remarks}
          placeholder="Optional loan notes..."
          onChange={(e) =>
            setEditDraft((d) => (d ? { ...d, remarks: e.target.value } : d))
          }
          className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] text-xs focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_3px_rgba(197,160,89,0.14)] transition"
        />
      </div>
    </div>

    {/* Live Company Split Percentages */}
    <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
        <span className="font-bold text-slate-500 uppercase">
          Company Funding Splits (%)
        </span>
        <span
          className={`px-2 py-0.5 rounded-full font-extrabold ${
            Math.abs(draftSplitSum - 100) <= 0.5
              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
              : 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
          }`}
        >
          Total: {draftSplitSum.toFixed(1)}% (Must be 100%)
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {companies.map((c) => {
          const pctVal = Number(editDraft.companyPcts[c.id]) || 0;
          const isActiveSplit = pctVal > 0;
          return (
            <div
              key={c.id}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 transition ${
                isActiveSplit
                  ? 'border-[#C5A059]/65 bg-[#C5A059]/10 shadow-[0_0_12px_rgba(197,160,89,0.15)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface-muted)]'
              }`}
            >
              <span
                className={`text-[10px] font-mono font-bold truncate flex-1 ${
                  isActiveSplit ? 'text-[#C5A059]' : 'text-slate-500'
                }`}
                title={c.name}
              >
                {c.shortCode}
              </span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={editDraft.companyPcts[c.id] || ''}
                placeholder="0"
                onChange={(e) => {
                  const val = Number(e.target.value) || 0;
                  setEditDraft((d) =>
                    d
                      ? {
                          ...d,
                          companyPcts: {
                            ...d.companyPcts,
                            [c.id]: val,
                          },
                        }
                      : d
                  );
                }}
                className="w-14 h-6 px-1.5 text-right rounded border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] font-mono text-xs focus:outline-none focus:border-[#C5A059]"
              />
              <span className="text-[10px] text-slate-400">%</span>
            </div>
          );
        })}
      </div>
    </div>
  </div>
  );
};

interface ImportScheduleDropdownProps {
  row: ParsedNewLoanRow;
  companies: ReturnType<typeof useApp>['companies'];
  emiSum: number;
  isEmiBalanced: boolean;
  paymentModeOptions: DropdownOption[];
  onEditRow: () => void;
  onRebalance: () => void;
  onUpdateInstallment: (emiIdx: number, patch: Partial<ParsedNewLoanInstallment>) => void;
}

const ImportScheduleDropdown: React.FC<ImportScheduleDropdownProps> = ({
  row,
  companies,
  emiSum,
  isEmiBalanced,
  paymentModeOptions,
  onEditRow,
  onRebalance,
  onUpdateInstallment,
}) => {
  const buildInstModeOptions = (currentVal?: string) => {
    const opts = paymentModeOptions.map((o) => ({ value: o.value, label: o.label }));
    const trimmed = String(currentVal || '').trim();
    if (trimmed && !opts.some((o) => o.value.toUpperCase() === trimmed.toUpperCase())) {
      opts.unshift({ value: trimmed, label: trimmed });
    }
    return opts;
  };

  const rowBreakdown = useMemo(
    () =>
      computeLoanInterestSplit({
        totalAmount: row.totalAmount,
        disbursedAmount: row.disbursedAmount,
        interestAmount: row.interestAmount,
        splits: row.splits.map((s) => ({
          companyId: s.companyId,
          companyCode: s.companyCode,
          isOutsideParty: s.isOutsideParty,
          splitPercent: s.splitPercent,
          splitAmount: s.splitAmount,
          principalAmount: s.principalAmount,
          interestAmount: s.interestAmount,
        })),
        companies,
      }),
    [row.totalAmount, row.disbursedAmount, row.interestAmount, row.splits, companies]
  );

  const totInt = rowBreakdown.totalInterest;
  const asrPct = totInt > 0 ? (rowBreakdown.asrInterest / totInt) * 100 : 0;
  const outPct = totInt > 0 ? (rowBreakdown.outsideInterest / totInt) * 100 : 0;
  const intRatePct = rowBreakdown.totalFunded > 0 ? (totInt / rowBreakdown.totalFunded) * 100 : 0;
  const compCount = rowBreakdown.companyBreakdown.length;
  const gridColsClass =
    compCount === 1
      ? 'sm:grid-cols-1'
      : compCount === 2
        ? 'sm:grid-cols-2'
        : compCount === 3
          ? 'sm:grid-cols-2 lg:grid-cols-3'
          : 'sm:grid-cols-2 lg:grid-cols-4';

  return (
  <div className="relative overflow-hidden rounded-xl border border-[#C5A059]/35 bg-[var(--surface)]/95 shadow-[0_10px_28px_rgba(15,23,42,0.18)] p-3 sm:p-4 space-y-3 animate-in fade-in slide-in-from-top-1 duration-200">
    <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-indigo-500/60 via-[#C5A059] to-emerald-500/60" />

    {/* Company Capital & Upfront Interest Split Cards (Dynamic ASR vs Outside) */}
    {compCount > 0 && (
      <div className="space-y-2 pb-2.5 border-b border-[var(--border)]">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)]/65 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wide text-[#701A35] dark:text-[#eed8a1]">
              Upfront Interest Split
            </span>
            <span className="font-extrabold text-[#C5A059] tabular-nums">
              ₹{totInt.toLocaleString('en-IN')} ({intRatePct.toFixed(1)}%)
            </span>
            <span className="hidden sm:inline text-[10.5px] opacity-75 tabular-nums">
              · Capital ₹{rowBreakdown.totalFunded.toLocaleString('en-IN')} · Principal ₹{rowBreakdown.totalPrincipal.toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 tabular-nums text-[10.5px] font-bold">
            <span className="rounded-md border border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 px-2 py-0.5">
              ASR ({asrPct.toFixed(0)}%): ₹{rowBreakdown.asrInterest.toLocaleString('en-IN')}
            </span>
            <span className="rounded-md border border-purple-500/30 bg-purple-500/12 text-purple-700 dark:text-purple-300 px-2 py-0.5">
              Outside ({outPct.toFixed(0)}%): ₹{rowBreakdown.outsideInterest.toLocaleString('en-IN')}
            </span>
          </div>
        </div>

        <div className={`grid grid-cols-1 ${gridColsClass} gap-1.5`}>
          {rowBreakdown.companyBreakdown.map((b) => (
            <div
              key={b.companyId}
              className="rounded-lg border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 px-2.5 py-1.5 space-y-1"
            >
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <span className="font-bold text-[11px] leading-snug block break-words text-[var(--foreground)]">
                    {b.companyName}
                  </span>
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="text-[9px] font-bold px-1.5 py-[1px] rounded bg-black/5 dark:bg-white/10">
                      {b.companyCode}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-[1px] text-[9px] font-bold ${
                        b.isOutsideParty
                          ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {b.isOutsideParty ? 'Outside' : 'ASR'}
                    </span>
                  </div>
                </div>
                <span className="text-[11px] font-extrabold text-[#C5A059] tabular-nums shrink-0 pt-0.5">
                  {b.splitPercent.toFixed(1)}%
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-[var(--border)] tabular-nums text-[10.5px]">
                <div>
                  <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Capital</span>
                  <span className="font-bold whitespace-nowrap">₹{b.fundedAmount.toLocaleString('en-IN')}</span>
                </div>
                <div>
                  <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Principal</span>
                  <span className="font-semibold opacity-90 whitespace-nowrap">₹{b.principalAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="text-right">
                  <span className="block text-[8.5px] uppercase opacity-65 font-semibold">Interest</span>
                  <span
                    className={`font-extrabold whitespace-nowrap ${
                      b.isOutsideParty ? 'text-purple-600 dark:text-purple-300' : 'text-emerald-600 dark:text-emerald-300'
                    }`}
                  >
                    ₹{b.interestAmount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    )}

    {/* Dropdown Header Bar */}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2 text-xs font-bold font-mono text-slate-900">
        <span className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-[#C5A059]/15 border border-[#C5A059]/35 text-[#C5A059]">
          <Calendar className="w-3.5 h-3.5" />
        </span>
        <span className="tracking-wide">
          PAYMENT SCHEDULE ({row.installments.length}{' '}
          {row.installments.length === 1 ? 'EMI' : 'EMIS'})
        </span>
        <span
          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${
            isEmiBalanced
              ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/35 shadow-[0_0_12px_rgba(16,185,129,0.18)]'
              : 'bg-rose-500/15 text-rose-500 border border-rose-500/35 shadow-[0_0_12px_rgba(244,63,94,0.18)]'
          }`}
        >
          {isEmiBalanced
            ? `Balanced · ₹${emiSum.toLocaleString('en-IN')}`
            : `Sum ₹${emiSum.toLocaleString('en-IN')} / ₹${row.totalAmount.toLocaleString('en-IN')}`}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {!isEmiBalanced && row.installments.length > 0 && (
          <button
            type="button"
            onClick={onRebalance}
            className="px-2.5 py-1 rounded-lg text-[10px] font-extrabold bg-amber-500/15 text-amber-500 border border-amber-500/40 hover:bg-amber-500/25 shadow-[0_0_10px_rgba(245,158,11,0.18)] transition cursor-pointer"
          >
            Auto-Balance EMIs
          </button>
        )}
        <button
          type="button"
          onClick={onEditRow}
          className={`${styles.actionBtnSecondary} px-2.5 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer`}
        >
          <Edit3 className="w-3 h-3 text-[#C5A059]" />
          <span>Edit Loan Terms</span>
        </button>
      </div>
    </div>

    {row.installments.length === 0 ? (
      <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-500 font-medium">
        Fix the row errors using <strong>Edit Loan Terms</strong> above to preview and edit the generated EMI schedule.
      </div>
    ) : (
      <>
        {/* Desktop Box-Grid EMI Schedule Table */}
        <div className={`hidden md:block ${styles.subScheduleCard}`}>
          <table className={styles.subScheduleTable}>
            <thead>
              <tr className={`${styles.subScheduleHeadRow} text-[10px] font-mono uppercase`}>
                <th className={`${styles.subScheduleTh} text-center`}>#</th>
                <th className={`${styles.subScheduleTh} text-center`}>Due Date</th>
                <th className={`${styles.subScheduleTh} text-right`}>Amount Due (₹)</th>
                <th className={`${styles.subScheduleTh} text-left`}>Company Splits</th>
                <th className={`${styles.subScheduleTh} text-center`}>Cheque / Mode</th>
                <th className={`${styles.subScheduleTh} text-left`}>Notes</th>
              </tr>
            </thead>
            <tbody>
              {row.installments.map((inst, idx) => (
                <tr key={idx} className={styles.subScheduleRow}>
                  <td className={`${styles.subScheduleTd} text-center font-mono`}>
                    <span className="inline-flex items-center justify-center min-w-[1.6rem] px-1.5 py-0.5 rounded-md bg-[#C5A059]/12 border border-[#C5A059]/25 text-[#C5A059] text-[10px] font-extrabold">
                      #{idx + 1}
                    </span>
                  </td>
                  <td className={`${styles.subScheduleTd} text-center`}>
                    <input
                      type="date"
                      value={inst.dueDate}
                      onChange={(e) => onUpdateInstallment(idx, { dueDate: e.target.value })}
                      className="h-7 px-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-[11px] focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_2px_rgba(197,160,89,0.16)] transition"
                    />
                  </td>
                  <td className={`${styles.subScheduleTd} text-right`}>
                    <DraftNumberInput
                      value={inst.amountDue}
                      commitOnChange
                      showAmountWords
                      ariaLabel={`EMI ${idx + 1} Amount Due`}
                      onCommit={(val) =>
                        onUpdateInstallment(idx, { amountDue: val })
                      }
                      className="w-28 h-7 px-2 text-right rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-[11px] font-bold focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_2px_rgba(197,160,89,0.16)] transition"
                    />
                  </td>
                  <td className={styles.subScheduleTd}>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(inst.companySplits).map(([code, amt]) => (
                        <span key={code} className={styles.splitAmountChip}>
                          <span className={styles.splitCodeTag}>{code}</span>
                          <span className={styles.splitAmountValue}>
                            ₹{Number(amt).toLocaleString('en-IN')}
                          </span>
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className={styles.subScheduleTd}>
                    <div className="flex items-center justify-center gap-1.5 min-w-[130px]">
                      <div className="w-[106px] shrink-0">
                        <CustomSelect
                          value={inst.paymentThrough || (inst.chqNo ? 'CHEQUE' : '')}
                          options={buildInstModeOptions(inst.paymentThrough || (inst.chqNo ? 'CHEQUE' : ''))}
                          placeholder="Mode..."
                          onChange={(val) =>
                            onUpdateInstallment(idx, {
                              paymentThrough: val,
                              chqNo: isChequePaymentMode(val) ? (inst.chqNo || '') : undefined,
                            })
                          }
                          size="sm"
                          buttonClassName="h-7 rounded-md text-[11px] font-mono"
                          aria-label={`EMI ${idx + 1} Payment Mode`}
                        />
                      </div>
                      {(isChequePaymentMode(inst.paymentThrough) || Boolean(inst.chqNo)) && (
                        <input
                          type="text"
                          value={inst.chqNo || ''}
                          placeholder="Cheque No..."
                          aria-label={`EMI ${idx + 1} Cheque Number`}
                          onChange={(e) =>
                            onUpdateInstallment(idx, {
                              chqNo: e.target.value,
                              paymentThrough: inst.paymentThrough || 'CHEQUE',
                            })
                          }
                          className="w-24 h-7 px-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] font-mono text-[11px] focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_2px_rgba(197,160,89,0.16)] transition"
                        />
                      )}
                    </div>
                  </td>
                  <td className={styles.subScheduleTd}>
                    <input
                      type="text"
                      value={inst.remarks || ''}
                      placeholder="Add note..."
                      onChange={(e) => onUpdateInstallment(idx, { remarks: e.target.value })}
                      className="w-full min-w-[110px] h-7 px-2 rounded-md border border-[var(--border-strong)] bg-[var(--surface-muted)] text-[var(--foreground)] text-[11px] focus:outline-none focus:border-[#C5A059] focus:shadow-[0_0_0_2px_rgba(197,160,89,0.16)] transition"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Stack (Zero horizontal scroll, crisp spacing) */}
        <div className="md:hidden space-y-2.5">
          {row.installments.map((inst, idx) => (
            <div
              key={idx}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/75 p-3 space-y-2.5 hover:border-[#C5A059]/45 transition"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 text-[#C5A059] font-mono text-[10px] font-extrabold">
                    EMI #{idx + 1}
                  </span>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--border-strong)] bg-[var(--surface)] font-mono text-[10px] font-bold text-slate-500">
                    {inst.chqNo || inst.paymentThrough || '—'}
                  </span>
                </div>
                <span className="font-mono text-xs font-extrabold text-slate-900">
                  ₹{Number(inst.amountDue || 0).toLocaleString('en-IN')}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[9px] font-mono uppercase font-bold text-slate-500 mb-1">
                    Due Date
                  </label>
                  <input
                    type="date"
                    value={inst.dueDate}
                    onChange={(e) => onUpdateInstallment(idx, { dueDate: e.target.value })}
                    className="w-full h-8 px-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] font-mono text-[11px] focus:outline-none focus:border-[#C5A059]"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-mono uppercase font-bold text-slate-500 mb-1">
                    Amount Due (₹)
                  </label>
                  <DraftNumberInput
                    value={inst.amountDue}
                    commitOnChange
                    showAmountWords
                    ariaLabel={`Mobile EMI ${idx + 1} Amount Due`}
                    onCommit={(val) => onUpdateInstallment(idx, { amountDue: val })}
                    className="w-full h-8 px-2 text-right rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] font-mono text-[11px] font-bold focus:outline-none focus:border-[#C5A059]"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-mono uppercase font-bold text-slate-500 mb-1">
                    Payment Mode
                  </label>
                  <CustomSelect
                    value={inst.paymentThrough || (inst.chqNo ? 'CHEQUE' : '')}
                    options={buildInstModeOptions(inst.paymentThrough || (inst.chqNo ? 'CHEQUE' : ''))}
                    placeholder="Select mode..."
                    onChange={(val) =>
                      onUpdateInstallment(idx, {
                        paymentThrough: val,
                        chqNo: isChequePaymentMode(val) ? (inst.chqNo || '') : undefined,
                      })
                    }
                    size="sm"
                    buttonClassName="h-8 rounded-lg text-[11px] font-mono"
                    aria-label={`Mobile EMI ${idx + 1} Payment Mode`}
                  />
                </div>
                {(isChequePaymentMode(inst.paymentThrough) || Boolean(inst.chqNo)) && (
                  <div>
                    <label className="block text-[9px] font-mono uppercase font-bold text-slate-500 mb-1">
                      Cheque No
                    </label>
                    <input
                      type="text"
                      value={inst.chqNo || ''}
                      placeholder="Cheque No..."
                      aria-label={`Mobile EMI ${idx + 1} Cheque Number`}
                      onChange={(e) =>
                        onUpdateInstallment(idx, {
                          chqNo: e.target.value,
                          paymentThrough: inst.paymentThrough || 'CHEQUE',
                        })
                      }
                      className="w-full h-8 px-2 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] font-mono text-[11px] focus:outline-none focus:border-[#C5A059]"
                    />
                  </div>
                )}
              </div>

              {Object.keys(inst.companySplits).length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(inst.companySplits).map(([code, amt]) => (
                    <span key={code} className={styles.splitAmountChip}>
                      <span className={styles.splitCodeTag}>{code}</span>
                      <span className={styles.splitAmountValue}>
                        ₹{Number(amt).toLocaleString('en-IN')}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              <div>
                <input
                  type="text"
                  value={inst.remarks || ''}
                  placeholder="EMI note (optional)..."
                  onChange={(e) => onUpdateInstallment(idx, { remarks: e.target.value })}
                  className="w-full h-8 px-2.5 rounded-lg border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--foreground)] text-[11px] focus:outline-none focus:border-[#C5A059]"
                />
              </div>
            </div>
          ))}
        </div>
      </>
    )}
  </div>
  );
};

export const ImportLoansModal: React.FC<ImportLoansModalProps> = ({ isOpen, onClose }) => {
  const {
    customers,
    companies,
    loans,
    createLoanBorrower,
    createLoan,
    createCheque,
    showToast,
  } = useApp();
  const fileInputId = useId();
  const isImportingRef = useRef(false);
  const selectAllValidRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'UPLOAD' | 'REVIEW' | 'IMPORTING' | 'DONE'>('UPLOAD');
  const [fileName, setFileName] = useState('');
  const [isDownloadingTemplate, setIsDownloadingTemplate] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isDragActive, setIsDragActive] = useState(false);
  const [isClosingSmoothly, setIsClosingSmoothly] = useState(false);
  const [parsedRows, setParsedRows] = useState<ParsedNewLoanRow[]>([]);
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<Set<number>>(new Set());
  const [expandedRowNumbers, setExpandedRowNumbers] = useState<Set<number>>(new Set());
  const [editingRowNumber, setEditingRowNumber] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<EditableLoanDraft | null>(null);
  const [progressCount, setProgressCount] = useState({ current: 0, total: 0 });
  const [importSummary, setImportSummary] = useState({ createdLoans: 0, newBorrowers: 0, failed: 0 });
  const [paymentModeOptions, setPaymentModeOptions] = useState<DropdownOption[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/dropdown-options?type=PAYMENT_THROUGH', { cache: 'no-store' });
        const json = (await res.json()) as { success?: boolean; data?: DropdownOption[] };
        if (!cancelled && res.ok && json.success && Array.isArray(json.data)) {
          setPaymentModeOptions(json.data);
        }
      } catch {
        // Keep current options if dropdown endpoint is unavailable
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const validRows = useMemo(() => parsedRows.filter((r) => r.isValid), [parsedRows]);
  const invalidRows = useMemo(() => parsedRows.filter((r) => !r.isValid), [parsedRows]);
  const selectedValidRows = useMemo(
    () => validRows.filter((r) => selectedRowNumbers.has(r.rowNumber)),
    [validRows, selectedRowNumbers]
  );
  const totalSelectedVolume = useMemo(
    () => selectedValidRows.reduce((s, r) => s + r.totalAmount, 0),
    [selectedValidRows]
  );

  const selectedInterestSummary = useMemo(() => {
    let totalPrincipal = 0;
    let totalInterest = 0;
    let asrInterest = 0;
    let outsideInterest = 0;
    const byRowNumber = new Map<number, ReturnType<typeof computeLoanInterestSplit>>();

    parsedRows.forEach((row) => {
      const breakdown = computeLoanInterestSplit({
        totalAmount: row.totalAmount,
        disbursedAmount: row.disbursedAmount,
        interestAmount: row.interestAmount,
        splits: row.splits.map((s) => ({
          companyId: s.companyId,
          companyCode: s.companyCode,
          isOutsideParty: s.isOutsideParty,
          splitPercent: s.splitPercent,
          splitAmount: s.splitAmount,
          principalAmount: s.principalAmount,
          interestAmount: s.interestAmount,
        })),
        companies,
      });
      byRowNumber.set(row.rowNumber, breakdown);
      if (row.isValid && selectedRowNumbers.has(row.rowNumber)) {
        totalPrincipal += breakdown.totalPrincipal;
        totalInterest += breakdown.totalInterest;
        asrInterest += breakdown.asrInterest;
        outsideInterest += breakdown.outsideInterest;
      }
    });

    return {
      totalPrincipal,
      totalInterest,
      asrInterest,
      outsideInterest,
      byRowNumber,
    };
  }, [parsedRows, selectedRowNumbers, companies]);

  const allValidSelected = validRows.length > 0 && selectedValidRows.length === validRows.length;
  const someValidSelected = selectedValidRows.length > 0 && selectedValidRows.length < validRows.length;

  useEffect(() => {
    if (selectAllValidRef.current) {
      selectAllValidRef.current.indeterminate = someValidSelected;
    }
  }, [someValidSelected]);

  if (!isOpen) return null;

  const resetState = () => {
    if (isImportingRef.current) return;
    setStep('UPLOAD');
    setFileName('');
    setIsClosingSmoothly(false);
    setParsedRows([]);
    setSelectedRowNumbers(new Set());
    setExpandedRowNumbers(new Set());
    setEditingRowNumber(null);
    setEditDraft(null);
    setProgressCount({ current: 0, total: 0 });
    setImportSummary({ createdLoans: 0, newBorrowers: 0, failed: 0 });
  };

  const handleClose = () => {
    if (isImportingRef.current) return;
    resetState();
    onClose();
  };

  const handleDownloadTemplate = async () => {
    if (isDownloadingTemplate) return;
    setIsDownloadingTemplate(true);
    try {
      await downloadNewLoanExcelTemplate(companies, customers, loans);
      showToast(
        'Template Downloaded',
        `Downloaded easy Excel template with live examples and ${companies.length} company columns.`,
        'success'
      );
    } catch (error) {
      showToast(
        'Template Error',
        error instanceof Error ? error.message : 'Unable to generate Excel template.',
        'error'
      );
    } finally {
      setIsDownloadingTemplate(false);
    }
  };

  const processExcelFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      showToast('Invalid Format', 'Please upload an Excel file (.xlsx or .xls) only.', 'warning');
      return;
    }

    setFileName(file.name);
    setIsParsing(true);
    try {
      const rows = await parseNewLoanExcelFile(file, companies, customers);
      if (rows.length === 0) {
        showToast(
          'Empty Sheet',
          'No new loan rows were found (sample example rows are automatically skipped).',
          'warning'
        );
        return;
      }
      setParsedRows(rows);
      setSelectedRowNumbers(new Set(rows.filter((r) => r.isValid).map((r) => r.rowNumber)));
      setExpandedRowNumbers(new Set());
      setEditingRowNumber(null);
      setEditDraft(null);
      setStep('REVIEW');
    } catch (error) {
      showToast(
        'Excel Parse Error',
        error instanceof Error ? error.message : 'Unable to read the uploaded Excel workbook.',
        'error'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processExcelFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processExcelFile(file);
    }
  };

  const toggleRowSelection = (row: ParsedNewLoanRow) => {
    if (!row.isValid) return;
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(row.rowNumber)) next.delete(row.rowNumber);
      else next.add(row.rowNumber);
      return next;
    });
  };

  const toggleAllValidRows = () => {
    if (allValidSelected) {
      setSelectedRowNumbers(new Set());
    } else {
      setSelectedRowNumbers(new Set(validRows.map((r) => r.rowNumber)));
    }
  };

  const toggleExpandRow = (rowNumber: number) => {
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(rowNumber)) next.delete(rowNumber);
      else next.add(rowNumber);
      return next;
    });
  };

  const startEditingRow = (row: ParsedNewLoanRow) => {
    if (editingRowNumber === row.rowNumber) {
      setEditingRowNumber(null);
      setEditDraft(null);
      return;
    }
    const companyPcts: Record<string, number> = {};
    row.splits.forEach((s) => {
      companyPcts[s.companyId] = s.splitPercent;
    });
    setEditingRowNumber(row.rowNumber);
    setEditDraft({
      rowNumber: row.rowNumber,
      customerName: row.customerName,
      place: row.place || '',
      codeNo: row.codeNo || '',
      totalAmount: row.totalAmount,
      disbursedAmount: row.disbursedAmount,
      interestAmount: row.interestAmount,
      openingBalance: row.openingBalance,
      openingBalanceType: row.openingBalanceType,
      startDate: row.startDate,
      frequency: row.frequency,
      installmentCount: row.installmentCount,
      paymentThrough: row.paymentThrough || '',
      chequeNumber: row.chequeNumber || '',
      depositDate: row.depositDate || '',
      registerCode: row.registerCode || '',
      borrowerCode: row.borrowerCode || '',
      remarks: row.remarks || '',
      companyPcts,
    });
  };

  const handleSaveRowEdit = () => {
    if (!editDraft) return;
    const rebuilt = revalidateImportedLoanRow(editDraft, companies, customers);
    setParsedRows((prev) =>
      prev.map((r) => (r.rowNumber === rebuilt.rowNumber ? rebuilt : r))
    );
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      if (rebuilt.isValid) next.add(rebuilt.rowNumber);
      else next.delete(rebuilt.rowNumber);
      return next;
    });
    setEditingRowNumber(null);
    setEditDraft(null);
    if (rebuilt.isValid) {
      setExpandedRowNumbers((prev) => new Set(prev).add(rebuilt.rowNumber));
      showToast('Row Updated', `Row #${rebuilt.rowNumber} updated & schedule rebuilt.`, 'success');
    } else {
      showToast('Validation Needed', rebuilt.errors[0] || 'Check highlighted errors.', 'warning');
    }
  };

  const handleDeletePreviewRow = (rowNumber: number) => {
    setParsedRows((prev) => prev.filter((r) => r.rowNumber !== rowNumber));
    setSelectedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(rowNumber);
      return next;
    });
    setExpandedRowNumbers((prev) => {
      const next = new Set(prev);
      next.delete(rowNumber);
      return next;
    });
    if (editingRowNumber === rowNumber) {
      setEditingRowNumber(null);
      setEditDraft(null);
    }
    showToast('Row Removed', `Removed row #${rowNumber} from the import queue.`, 'info');
  };

  const handleUpdateInstallmentCell = (
    rowNumber: number,
    emiIdx: number,
    patch: Partial<ParsedNewLoanInstallment>
  ) => {
    setParsedRows((prev) =>
      prev.map((row) => {
        if (row.rowNumber !== rowNumber) return row;
        const nextInstallments = row.installments.map((inst, idx) => {
          if (idx !== emiIdx) return inst;
          const nextAmount =
            patch.amountDue !== undefined ? Math.max(0, Number(patch.amountDue) || 0) : inst.amountDue;
          const nextSplits: Record<string, number> = {};
          let allocated = 0;
          row.splits.forEach((s, splitIdx) => {
            if (splitIdx === row.splits.length - 1) {
              nextSplits[s.companyCode] = Math.max(0, nextAmount - allocated);
            } else {
              const cut = Math.round((nextAmount * s.splitPercent) / 100);
              nextSplits[s.companyCode] = cut;
              allocated += cut;
            }
          });
          return {
            ...inst,
            ...patch,
            amountDue: nextAmount,
            companySplits: patch.amountDue !== undefined ? nextSplits : inst.companySplits,
          };
        });

        const emiSum = nextInstallments.reduce((s, inst) => s + (Number(inst.amountDue) || 0), 0);
        const isEmiBalanced = Math.abs(emiSum - row.totalAmount) <= 1;
        const baseErrors = row.errors.filter((e) => !e.startsWith('EMI schedule sum'));
        if (!isEmiBalanced) {
          baseErrors.push(
            `EMI schedule sum (₹${emiSum.toLocaleString('en-IN')}) must match Loan Amount (₹${row.totalAmount.toLocaleString('en-IN')}).`
          );
        }

        const updatedRow: ParsedNewLoanRow = {
          ...row,
          installments: nextInstallments,
          errors: baseErrors,
          isValid: baseErrors.length === 0,
        };

        if (!updatedRow.isValid) {
          setSelectedRowNumbers((sel) => {
            const next = new Set(sel);
            next.delete(rowNumber);
            return next;
          });
        }
        return updatedRow;
      })
    );
  };

  const handleRebalanceRowInstallments = (rowNumber: number) => {
    setParsedRows((prev) =>
      prev.map((row) => {
        if (row.rowNumber !== rowNumber || row.installments.length === 0) return row;
        const count = row.installments.length;
        const equalAmt = Math.round(row.totalAmount / count);
        const rebalanced = row.installments.map((inst, idx) => {
          const amt = idx === count - 1 ? row.totalAmount - equalAmt * (count - 1) : equalAmt;
          const nextSplits: Record<string, number> = {};
          let allocated = 0;
          row.splits.forEach((s, splitIdx) => {
            if (splitIdx === row.splits.length - 1) {
              nextSplits[s.companyCode] = Math.max(0, amt - allocated);
            } else {
              const cut = Math.round((amt * s.splitPercent) / 100);
              nextSplits[s.companyCode] = cut;
              allocated += cut;
            }
          });
          return { ...inst, amountDue: amt, companySplits: nextSplits };
        });

        const baseErrors = row.errors.filter((e) => !e.startsWith('EMI schedule sum'));
        const isNowValid = baseErrors.length === 0;
        if (isNowValid) {
          setSelectedRowNumbers((sel) => new Set(sel).add(rowNumber));
        }
        return {
          ...row,
          installments: rebalanced,
          errors: baseErrors,
          isValid: isNowValid,
        };
      })
    );
  };

  const handleCommitImport = async () => {
    if (isImportingRef.current || selectedValidRows.length === 0) return;
    isImportingRef.current = true;
    setStep('IMPORTING');
    setProgressCount({ current: 0, total: selectedValidRows.length });

    let createdLoans = 0;
    let newBorrowers = 0;
    let failed = 0;
    const createdCustomerCache = new Map<string, string>();

    try {
      for (let i = 0; i < selectedValidRows.length; i++) {
        const row = selectedValidRows[i];
        setProgressCount({ current: i + 1, total: selectedValidRows.length });

        let customerId = row.matchedCustomerId;
        const nameKey = row.customerName.trim().toLowerCase();

        if (!customerId && createdCustomerCache.has(nameKey)) {
          customerId = createdCustomerCache.get(nameKey);
        }

        if (!customerId) {
          const createdCustomer = await createLoanBorrower({
            name: row.customerName,
            place: row.place,
            codeNo: row.borrowerCode || row.codeNo,
          });
          if (!createdCustomer) {
            failed += 1;
            continue;
          }
          customerId = createdCustomer.id;
          createdCustomerCache.set(nameKey, createdCustomer.id);
          newBorrowers += 1;
        }

        const createdLoan = await createLoan({
          customerId,
          codeNo: row.codeNo,
          totalAmount: row.totalAmount,
          disbursedAmount: row.disbursedAmount,
          interestAmount: row.interestAmount,
          openingBalance: row.openingBalance,
          openingBalanceType: row.openingBalanceType,
          isOpeningBalanceOnly: row.isOpeningBalanceOnly,
          startDate: row.startDate,
          frequency: row.frequency,
          splits: row.splits.map((s) => ({
            companyId: s.companyId,
            splitPercent: s.splitPercent,
            splitAmount: s.splitAmount,
          })),
          installments: row.installments,
        });

        if (!createdLoan) {
          failed += 1;
          continue;
        }

        createdLoans += 1;

        const seenCheques = new Set<string>();
        for (const inst of row.installments) {
          const chq = inst.chqNo?.trim();
          if (chq && !seenCheques.has(chq)) {
            seenCheques.add(chq);
            await createCheque({
              chequeNumber: chq,
              customerId,
              customerName: row.customerName,
              amount: Number(inst.amountDue) || row.totalAmount,
              depositDate: inst.depositDate || inst.dueDate || row.depositDate || row.startDate,
            });
          }
        }
        if (seenCheques.size === 0 && row.chequeNumber && row.depositDate) {
          const firstChq = row.chequeNumber.split(',')[0]?.trim();
          if (firstChq) {
            await createCheque({
              chequeNumber: firstChq,
              customerId,
              customerName: row.customerName,
              amount: row.installments[0]?.amountDue || row.totalAmount,
              depositDate: row.depositDate,
            });
          }
        }
      }

      setImportSummary({ createdLoans, newBorrowers, failed });
      if (createdLoans > 0) {
        showToast(
          'Excel Import Complete',
          `Imported ${createdLoans} ${createdLoans === 1 ? 'loan' : 'loans'}${newBorrowers > 0 ? ` and created ${newBorrowers} borrower(s)` : ''}${failed > 0 ? ` (${failed} failed)` : ''}.`,
          'success'
        );
        setStep('DONE');
        setIsClosingSmoothly(true);
        isImportingRef.current = false;
        window.setTimeout(() => {
          setStep('UPLOAD');
          setFileName('');
          setIsClosingSmoothly(false);
          setParsedRows([]);
          setSelectedRowNumbers(new Set());
          setExpandedRowNumbers(new Set());
          setEditingRowNumber(null);
          setEditDraft(null);
          onClose();
        }, 420);
        return;
      }

      showToast(
        'Import Failed',
        'Unable to save the selected loans. Please review the rows and try again.',
        'error'
      );
      setStep('REVIEW');
    } finally {
      isImportingRef.current = false;
    }
  };

  const draftSplitSum = editDraft
    ? Object.values(editDraft.companyPcts).reduce((s, v) => s + (Number(v) || 0), 0)
    : 0;

  return (
    <ModalFrame
      onClose={handleClose}
      dismissible={step !== 'IMPORTING' && !isClosingSmoothly}
      className={`fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-xs transition-opacity duration-300 ${
        isClosingSmoothly ? 'opacity-0 pointer-events-none' : 'animate-in fade-in duration-150'
      }`}
    >
      <div
        className={`${styles.loansSurface} relative rounded-2xl w-full max-w-6xl max-h-[92dvh] overflow-hidden flex flex-col motion-modal border border-[#C5A059]/35 shadow-[0_24px_70px_rgba(0,0,0,0.55),0_0_38px_rgba(197,160,89,0.12)] transition-all duration-300 ${
          isClosingSmoothly ? 'opacity-0 scale-95 translate-y-2' : 'opacity-100 scale-100'
        }`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] z-20 bg-gradient-to-r from-[#701A35] via-[#EED8A1] to-emerald-400" />
        {/* Header */}
        <div className={`${styles.loansHeader} px-4 py-3.5 sm:px-6 sm:py-4 flex items-center justify-between gap-3 border-b border-slate-200/20 shrink-0`}>
          <div className={styles.loansHeaderAccent} />
          <div className="flex items-center gap-3 pl-2 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#701A35] to-[#461022] text-[#EED8A1] border border-[#C5A059]/45 shadow-[0_0_18px_rgba(197,160,89,0.22)] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-950 font-serif leading-tight">
                Import Loans from Excel (.xlsx / .xls)
              </h2>
              <p className="text-[11px] text-slate-500 font-mono mt-0.5 truncate">
                Template &amp; columns match New Loan Wizard · Expand EMIs, edit or delete before saving
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={step === 'IMPORTING'}
            className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100/10 hover:border-[#C5A059]/35 border border-transparent transition-all cursor-pointer shrink-0 disabled:opacity-40"
            aria-label="Close Excel import modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-3.5 sm:p-4 overflow-y-auto flex-1 min-h-0 space-y-3">
          {step === 'UPLOAD' && (
            <div className="space-y-3">
              {/* Step 1 Hero Card */}
              <div className="group relative overflow-hidden rounded-2xl border border-[#C5A059]/40 bg-gradient-to-r from-[#701A35]/12 via-[#C5A059]/8 to-emerald-500/8 px-3.5 py-3 sm:px-4 sm:py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all duration-300 hover:border-[#C5A059]/75 hover:shadow-[0_0_28px_rgba(197,160,89,0.18)]">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400 opacity-85" />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-extrabold text-[#C5A059]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35 shadow-[0_0_10px_rgba(197,160,89,0.2)]">
                      <Sparkles className="w-3 h-3 text-[#C5A059]" />
                    </span>
                    <span>Step 1 · Download New Loan Excel Template</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Synced dynamically with <strong className="text-slate-900">{customers.length} live clients</strong> and{' '}
                    <strong className="text-slate-900">{companies.length} registered companies</strong>, including simple column guides and 2 live client examples.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={isDownloadingTemplate}
                  className={`${styles.exportExcelBtn} px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shrink-0 cursor-pointer hover:shadow-[0_0_22px_rgba(16,185,129,0.35)] hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-50`}
                >
                  {isDownloadingTemplate ? (
                    <Loader2 className="w-4 h-4 text-emerald-500 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 text-emerald-500" />
                  )}
                  <span>{isDownloadingTemplate ? 'Generating...' : 'Download Excel Template'}</span>
                </button>
              </div>

              {/* Step 2 Interactive Glow Dropzone */}
              <label
                htmlFor={fileInputId}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragActive(true);
                }}
                onDragLeave={() => setIsDragActive(false)}
                onDrop={handleDrop}
                className={`group relative overflow-hidden block rounded-2xl border-2 border-dashed p-5 sm:p-6 text-center cursor-pointer transition-all duration-300 ${
                  isDragActive
                    ? 'scale-[1.01] border-[#C5A059] bg-amber-500/12 shadow-[0_0_38px_rgba(197,160,89,0.28)]'
                    : 'border-[var(--border-strong)] bg-[var(--surface-muted)]/35 hover:border-[#C5A059]/80 hover:bg-amber-500/6 hover:shadow-[0_0_30px_rgba(197,160,89,0.16)]'
                }`}
              >
                <div className="pointer-events-none absolute -top-14 left-1/2 -translate-x-1/2 w-60 h-28 rounded-full bg-[#C5A059]/10 blur-2xl opacity-60 group-hover:opacity-100 transition-opacity duration-300" />
                <input
                  id={fileInputId}
                  type="file"
                  accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                  onChange={handleFileInputChange}
                  className="sr-only"
                />
                <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-[#701A35]/20 to-[#C5A059]/15 border border-[#C5A059]/45 text-[#C5A059] shadow-[0_0_18px_rgba(197,160,89,0.18)] group-hover:scale-110 group-hover:shadow-[0_0_26px_rgba(197,160,89,0.34)] flex items-center justify-center mx-auto mb-2.5 transition-all duration-300">
                  {isParsing ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <Upload className="w-5 h-5" />
                  )}
                </div>
                <p className="relative text-sm font-bold text-slate-900 font-serif">
                  {isParsing ? 'Reading Excel workbook...' : 'Step 2 · Click or Drop Filled Excel File'}
                </p>
                <p className="relative text-[11px] font-mono text-slate-500 mt-1">
                  Accepts .xlsx and .xls workbooks only · Inspect EMIs, edit rows, or remove mistakes before saving
                </p>
              </label>

              {/* Feature Cards with Hover Glow (Clean, no badge pills) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#C5A059]/65 hover:shadow-[0_0_22px_rgba(197,160,89,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#C5A059] to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-[#C5A059]">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#C5A059]/15 border border-[#C5A059]/35">
                      <Users className="w-3 h-3" />
                    </span>
                    <span>1. Borrower Match</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Matches existing clients by name/code automatically, or creates new borrowers cleanly.
                  </p>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-400/65 hover:shadow-[0_0_22px_rgba(99,102,241,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-indigo-400 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-indigo-400">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-500/15 border border-indigo-400/35">
                      <Calendar className="w-3 h-3" />
                    </span>
                    <span>2. EMI Dropdown</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Click any preview row to review or edit installment due dates, amounts, and notes.
                  </p>
                </div>

                <div className="group relative overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]/45 p-3 space-y-1.5 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/65 hover:shadow-[0_0_22px_rgba(16,185,129,0.16)]">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
                  <div className="flex items-center gap-2 font-mono text-[10px] font-extrabold uppercase tracking-wider text-emerald-500">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-emerald-500/15 border border-emerald-500/35">
                      <Landmark className="w-3 h-3" />
                    </span>
                    <span>3. Dynamic Splits</span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Supports both % splits (total 100%) and INR amounts (total loan) per company.
                  </p>
                </div>
              </div>
            </div>
          )}

          {step === 'REVIEW' && (
            <div className="space-y-3">
              {/* Review Summary Strip */}
              <div className="relative overflow-hidden flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-2xl border border-[#C5A059]/40 bg-gradient-to-r from-[#701A35]/10 via-[#C5A059]/8 to-transparent shadow-[0_6px_22px_rgba(197,160,89,0.1)]">
                <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#701A35] via-[#C5A059] to-emerald-400 opacity-80" />
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                  <span className="px-2.5 py-1 rounded-lg bg-slate-500/10 border border-slate-400/25 font-bold text-slate-800">
                    {fileName}
                  </span>
                  <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 font-bold">
                    {selectedValidRows.length} / {validRows.length} Selected
                  </span>
                  {invalidRows.length > 0 && (
                    <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-500 font-bold">
                      {invalidRows.length} Wrong Entry
                    </span>
                  )}
                  <span className="text-slate-500 font-semibold">
                    Volume:{' '}
                    <strong className="text-slate-900">
                      ₹{totalSelectedVolume.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  <span className="text-slate-500 font-semibold">
                    Principal:{' '}
                    <strong className="text-slate-900">
                      ₹{selectedInterestSummary.totalPrincipal.toLocaleString('en-IN')}
                    </strong>
                  </span>
                  {selectedInterestSummary.totalInterest > 0 && (
                    <>
                      <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-bold">
                        Interest: ₹{selectedInterestSummary.totalInterest.toLocaleString('en-IN')}
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-bold">
                        ASR: ₹{selectedInterestSummary.asrInterest.toLocaleString('en-IN')} (
                        {((selectedInterestSummary.asrInterest / selectedInterestSummary.totalInterest) * 100).toFixed(0)}%)
                      </span>
                      <span className="px-2 py-0.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-700 dark:text-purple-300 font-bold">
                        Outside: ₹{selectedInterestSummary.outsideInterest.toLocaleString('en-IN')} (
                        {((selectedInterestSummary.outsideInterest / selectedInterestSummary.totalInterest) * 100).toFixed(0)}%)
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {parsedRows.some((r) => r.installments.length > 0) && (
                    <>
                      <button
                        type="button"
                        onClick={() => setExpandedRowNumbers(new Set(parsedRows.map((r) => r.rowNumber)))}
                        className={`${styles.actionBtnSecondary} px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer`}
                      >
                        Expand All EMIs
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedRowNumbers(new Set())}
                        className={`${styles.actionBtnSecondary} px-2.5 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer`}
                      >
                        Collapse All
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={resetState}
                    className={`${styles.actionBtnSecondary} px-3 py-1.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer`}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>New File</span>
                  </button>
                </div>
              </div>

              {parsedRows.length === 0 ? (
                <div className="rounded-2xl border border-slate-200/25 p-10 text-center space-y-3">
                  <p className="text-sm font-bold text-slate-900">All preview rows were removed</p>
                  <button
                    type="button"
                    onClick={resetState}
                    className={`${styles.actionBtnPrimary} px-4 py-2 rounded-xl text-xs font-extrabold cursor-pointer`}
                  >
                    Upload Another Excel File
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Desktop Excel Box-Grid Table */}
                  <div className={`hidden md:block ${styles.boxGridContainer}`}>
                    <table className={styles.excelTable}>
                      <colgroup>
                        <col style={{ width: '4%' }} />
                        <col style={{ width: '19.5%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '10%' }} />
                        <col style={{ width: '6.5%' }} />
                        <col style={{ width: '11%' }} />
                        <col style={{ width: '16%' }} />
                        <col style={{ width: '13%' }} />
                        <col style={{ width: '9%' }} />
                      </colgroup>
                      <thead>
                        <tr className={`${styles.excelHeaderRow} text-[10px] font-mono uppercase tracking-wider select-none`}>
                          <th
                            onClick={validRows.length > 0 ? toggleAllValidRows : undefined}
                            className={`${styles.excelTh} ${styles.excelCheckboxTh} ${
                              validRows.length > 0 ? `${styles.excelThSortable} cursor-pointer` : ''
                            }`}
                            title={allValidSelected ? 'Deselect all valid loans' : 'Select all valid loans'}
                          >
                            <input
                              ref={selectAllValidRef}
                              type="checkbox"
                              checked={allValidSelected}
                              disabled={validRows.length === 0}
                              onChange={toggleAllValidRows}
                              onClick={(e) => e.stopPropagation()}
                              aria-label="Select all valid loans to import"
                              className={styles.excelCheckbox}
                            />
                          </th>
                          <th className={`${styles.excelTh} text-left`}>Borrower / Code</th>
                          <th className={`${styles.excelTh} text-right`}>Capital / Prin.</th>
                          <th className={`${styles.excelTh} text-right`}>Interest (₹)</th>
                          <th className={`${styles.excelTh} text-center`}>EMIs</th>
                          <th className={`${styles.excelTh} text-center`}>Schedule</th>
                          <th className={`${styles.excelTh} text-left`}>Company Splits</th>
                          <th className={`${styles.excelTh} text-left`}>Status</th>
                          <th className={`${styles.excelTh} text-center`}>Actions</th>
                        </tr>
                      </thead>

                      <tbody>
                        {parsedRows.map((row) => {
                          const isChecked = row.isValid && selectedRowNumbers.has(row.rowNumber);
                          const isExpanded = expandedRowNumbers.has(row.rowNumber);
                          const isEditingRow = editingRowNumber === row.rowNumber && editDraft !== null;
                          const emiSum = row.installments.reduce(
                            (s, inst) => s + (Number(inst.amountDue) || 0),
                            0
                          );
                          const isEmiBalanced = Math.abs(emiSum - row.totalAmount) <= 1;

                          return (
                            <React.Fragment key={row.rowNumber}>
                              <tr
                                onClick={() => toggleExpandRow(row.rowNumber)}
                                title={isExpanded ? 'Click anywhere on row to hide EMIs' : 'Click anywhere on row to view & edit EMIs'}
                                className={`${styles.excelRow} ${
                                  isExpanded ? styles.excelRowExpanded : ''
                                } ${isChecked ? styles.excelRowSelected : ''} ${
                                  row.isValid ? '' : 'opacity-90'
                                } cursor-pointer`}
                              >
                                <td
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleRowSelection(row);
                                  }}
                                  className={`${styles.excelTd} ${styles.excelRowFirstTd} ${styles.excelCheckboxTd} ${
                                    row.isValid ? 'cursor-pointer' : 'cursor-not-allowed'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={!row.isValid}
                                    onChange={() => toggleRowSelection(row)}
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={`Select row ${row.rowNumber}`}
                                    className={styles.excelCheckbox}
                                  />
                                </td>

                                <td className={styles.excelTd}>
                                  <div className="flex items-start gap-1.5 min-w-0">
                                    <span
                                      className={`p-0.5 rounded text-slate-400 transition-transform duration-200 shrink-0 mt-0.5 ${
                                        isExpanded ? 'rotate-90 text-[#C5A059]' : ''
                                      }`}
                                    >
                                      <ChevronRight className="w-3.5 h-3.5" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="font-bold text-xs text-slate-900 break-words">
                                        {row.customerName || '—'}
                                      </div>
                                      <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                        <span className="text-[9px] font-mono text-slate-400">#{row.rowNumber}</span>
                                        {row.codeNo && (
                                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 font-bold">
                                            {row.codeNo}
                                          </span>
                                        )}
                                        {row.place && (
                                          <span className="text-[10px] font-mono text-slate-500">{row.place}</span>
                                        )}
                                        {row.customerName && (
                                          <span
                                            className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                              row.isNewBorrower
                                                ? 'bg-amber-500/15 text-amber-600'
                                                : 'bg-emerald-500/15 text-emerald-600'
                                            }`}
                                          >
                                            {row.isNewBorrower ? 'New Client' : 'Matched'}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>
                                </td>

                                <td className={`${styles.excelTd} text-right font-mono`}>
                                  <MoneyDisplay
                                    amount={row.totalAmount}
                                    size="sm"
                                    amountClassName="text-slate-900 font-bold block text-right"
                                  />
                                  {(() => {
                                    const bd = selectedInterestSummary.byRowNumber.get(row.rowNumber);
                                    if (!bd || bd.totalPrincipal <= 0 || bd.totalPrincipal === row.totalAmount) return null;
                                    return (
                                      <span className="text-[9.5px] text-slate-500 font-semibold block mt-0.5 tabular-nums">
                                        Prin: ₹{bd.totalPrincipal.toLocaleString('en-IN')}
                                      </span>
                                    );
                                  })()}
                                </td>

                                <td className={`${styles.excelTd} text-right font-mono`}>
                                  {(() => {
                                    const bd = selectedInterestSummary.byRowNumber.get(row.rowNumber);
                                    if (!bd || bd.totalInterest <= 0) {
                                      return <span className="text-slate-400 font-mono text-xs font-bold">—</span>;
                                    }
                                    return (
                                      <div className="flex flex-col items-end gap-0.5">
                                        <span className="inline-block px-1.5 py-0.5 rounded-md bg-amber-100/90 text-amber-950 border border-amber-300/80 font-mono text-[11px] font-bold">
                                          ₹{bd.totalInterest.toLocaleString('en-IN')}
                                        </span>
                                        {bd.ownershipKind === 'MIXED' ? (
                                          <div className="flex flex-col items-end text-[9px] font-bold tabular-nums leading-tight">
                                            <span className="text-emerald-700 dark:text-emerald-300">
                                              ASR ₹{bd.asrInterest.toLocaleString('en-IN')}
                                            </span>
                                            <span className="text-purple-700 dark:text-purple-300">
                                              Out ₹{bd.outsideInterest.toLocaleString('en-IN')}
                                            </span>
                                          </div>
                                        ) : bd.ownershipKind === 'OUTSIDE' ? (
                                          <span className="text-[9.5px] font-bold text-purple-700 dark:text-purple-300 leading-tight">
                                            Outside
                                          </span>
                                        ) : bd.ownershipKind === 'ASR' ? (
                                          <span className="text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 leading-tight">
                                            ASR Own
                                          </span>
                                        ) : null}
                                      </div>
                                    );
                                  })()}
                                </td>

                                <td className={`${styles.excelTd} text-center`}>
                                  <span
                                    className={`inline-flex items-center gap-1 font-mono text-xs font-extrabold px-2 py-0.5 rounded-full border transition ${
                                      isExpanded
                                        ? 'bg-[#C5A059]/20 text-[#C5A059] border-[#C5A059]/50 shadow-[0_0_12px_rgba(197,160,89,0.22)]'
                                        : 'bg-indigo-500/12 text-indigo-400 border-indigo-400/30 hover:border-[#C5A059]'
                                    }`}
                                  >
                                    <span>{row.installments.length || row.installmentCount}</span>
                                    {isExpanded ? (
                                      <ChevronDown className="w-3 h-3" />
                                    ) : (
                                      <ChevronRight className="w-3 h-3" />
                                    )}
                                  </span>
                                </td>

                                <td className={`${styles.excelTd} text-center font-mono text-[11px] text-slate-600`}>
                                  <div>{row.startDate}</div>
                                  <div className="text-[10px] text-slate-400">{row.frequency}</div>
                                </td>

                                <td className={styles.excelTd}>
                                  <div className="flex flex-wrap gap-1.5">
                                    {row.splits.length > 0 ? (
                                      row.splits.map((s) => {
                                        const companyMeta = companies.find((c) => c.id === s.companyId);
                                        return (
                                          <CompanySplitBadge
                                            key={s.companyId}
                                            size="sm"
                                            split={{
                                              companyId: s.companyId,
                                              companyCode: s.companyCode,
                                              companyName: companyMeta?.name,
                                              splitPercent: s.splitPercent,
                                              splitAmount: s.splitAmount,
                                              isOutsideParty: companyMeta?.isOutsideParty,
                                            }}
                                          />
                                        );
                                      })
                                    ) : (
                                      <span className="text-[10px] text-slate-400 font-mono">—</span>
                                    )}
                                  </div>
                                </td>

                                <td className={styles.excelTd}>
                                  {row.isValid ? (
                                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                      <span>{isChecked ? 'Valid · Selected' : 'Valid · Skipped'}</span>
                                    </span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      {row.errors.map((err, idx) => (
                                        <div key={idx} className="inline-flex items-start gap-1 text-[11px] text-rose-500 font-medium">
                                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                          <span>{err}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>

                                <td className={`${styles.excelTd} text-center`} onClick={(e) => e.stopPropagation()}>
                                  <div className="flex items-center justify-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => startEditingRow(row)}
                                      className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer`}
                                      title="Edit Row & Fix Mistakes"
                                      aria-label={`Edit row ${row.rowNumber}`}
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeletePreviewRow(row.rowNumber)}
                                      className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                                      title="Delete Row from Import"
                                      aria-label={`Delete row ${row.rowNumber}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>

                              {isEditingRow && editDraft && (
                                <tr className={styles.subScheduleDrawer}>
                                  <td colSpan={9} className="p-3 sm:p-4">
                                    <ImportRowEditorCard
                                      editDraft={editDraft}
                                      companies={companies}
                                      paymentModeOptions={paymentModeOptions}
                                      draftSplitSum={draftSplitSum}
                                      setEditDraft={setEditDraft}
                                      onCancel={() => {
                                        setEditingRowNumber(null);
                                        setEditDraft(null);
                                      }}
                                      onSave={handleSaveRowEdit}
                                    />
                                  </td>
                                </tr>
                              )}

                              {isExpanded && (
                                <tr className={styles.subScheduleDrawer}>
                                  <td colSpan={9} className="p-3 sm:p-4">
                                    <ImportScheduleDropdown
                                      row={row}
                                      companies={companies}
                                      emiSum={emiSum}
                                      isEmiBalanced={isEmiBalanced}
                                      paymentModeOptions={paymentModeOptions}
                                      onEditRow={() => startEditingRow(row)}
                                      onRebalance={() => handleRebalanceRowInstallments(row.rowNumber)}
                                      onUpdateInstallment={(emiIdx, patch) =>
                                        handleUpdateInstallmentCell(row.rowNumber, emiIdx, patch)
                                      }
                                    />
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Interactive Preview Cards (Click anywhere on card to open dropdown) */}
                  <div className="md:hidden space-y-2.5">
                    {validRows.length > 0 && (
                      <div className="flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-muted)]">
                        <label className="flex items-center gap-2 text-xs font-bold text-slate-900 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={allValidSelected}
                            onChange={toggleAllValidRows}
                            className={styles.excelCheckbox}
                          />
                          <span>Select All Valid ({validRows.length})</span>
                        </label>
                        <span className="text-[10px] font-mono text-slate-500">
                          Tap card to open EMIs
                        </span>
                      </div>
                    )}

                    {parsedRows.map((row) => {
                      const isChecked = row.isValid && selectedRowNumbers.has(row.rowNumber);
                      const isExpanded = expandedRowNumbers.has(row.rowNumber);
                      const isEditingRow = editingRowNumber === row.rowNumber && editDraft !== null;
                      const emiSum = row.installments.reduce(
                        (s, inst) => s + (Number(inst.amountDue) || 0),
                        0
                      );
                      const isEmiBalanced = Math.abs(emiSum - row.totalAmount) <= 1;

                      return (
                        <div
                          key={row.rowNumber}
                          className={`rounded-2xl border overflow-hidden transition-all ${
                            isExpanded || isChecked
                              ? 'border-[#C5A059]/60 shadow-[0_0_20px_rgba(197,160,89,0.14)] bg-[var(--surface)]'
                              : 'border-[var(--border-strong)] bg-[var(--surface)]'
                          }`}
                        >
                          <div
                            onClick={() => toggleExpandRow(row.rowNumber)}
                            className="p-3.5 space-y-2.5 cursor-pointer active:scale-[0.995] transition"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleRowSelection(row);
                                  }}
                                  className="pt-0.5 shrink-0"
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={!row.isValid}
                                    onChange={() => toggleRowSelection(row)}
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={`Select row ${row.rowNumber}`}
                                    className={styles.excelCheckbox}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <ChevronRight
                                      className={`w-3.5 h-3.5 text-[#C5A059] transition-transform duration-200 shrink-0 ${
                                        isExpanded ? 'rotate-90' : ''
                                      }`}
                                    />
                                    <span className="font-bold text-sm text-slate-900 break-words">
                                      {row.customerName || '—'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 flex-wrap mt-1">
                                    <span className="text-[10px] font-mono text-slate-400">#{row.rowNumber}</span>
                                    {row.codeNo && (
                                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 font-bold">
                                        {row.codeNo}
                                      </span>
                                    )}
                                    {row.place && (
                                      <span className="text-[10px] font-mono text-slate-500">{row.place}</span>
                                    )}
                                    {row.customerName && (
                                      <span
                                        className={`text-[9px] font-mono px-1.5 py-0.5 rounded font-bold ${
                                          row.isNewBorrower
                                            ? 'bg-amber-500/15 text-amber-600'
                                            : 'bg-emerald-500/15 text-emerald-600'
                                        }`}
                                      >
                                        {row.isNewBorrower ? 'New Client' : 'Matched'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 shrink-0"
                              >
                                <button
                                  type="button"
                                  onClick={() => startEditingRow(row)}
                                  className={`${styles.rowActionBtn} ${styles.rowActionEdit} cursor-pointer`}
                                  title="Edit Row"
                                  aria-label={`Edit row ${row.rowNumber}`}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeletePreviewRow(row.rowNumber)}
                                  className={`${styles.rowActionBtn} ${styles.rowActionDelete} cursor-pointer`}
                                  title="Delete Row"
                                  aria-label={`Delete row ${row.rowNumber}`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border)]">
                              <div>
                                <MoneyDisplay
                                  amount={row.totalAmount}
                                  size="sm"
                                  amountClassName="text-slate-900 font-bold"
                                />
                                {(() => {
                                  const bd = selectedInterestSummary.byRowNumber.get(row.rowNumber);
                                  if (!bd || bd.totalInterest <= 0) return null;
                                  return (
                                    <div className="text-[10.5px] font-mono mt-0.5 space-x-1.5 tabular-nums">
                                      <span className="text-slate-500">
                                        Prin: ₹{bd.totalPrincipal.toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-amber-600 dark:text-amber-300 font-bold">
                                        Int: ₹{bd.totalInterest.toLocaleString('en-IN')}
                                      </span>
                                      <span className="text-emerald-600 dark:text-emerald-300 font-bold">
                                        (ASR ₹{bd.asrInterest.toLocaleString('en-IN')} · Out ₹{bd.outsideInterest.toLocaleString('en-IN')})
                                      </span>
                                    </div>
                                  );
                                })()}
                              </div>
                              <div className="flex items-center gap-2 font-mono text-[11px] text-slate-500">
                                <span>{row.startDate}</span>
                                <span>·</span>
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-extrabold border ${
                                    isExpanded
                                      ? 'bg-[#C5A059]/20 text-[#C5A059] border-[#C5A059]/50'
                                      : 'bg-indigo-500/12 text-indigo-400 border-indigo-400/30'
                                  }`}
                                >
                                  {row.installments.length || row.installmentCount} EMIs
                                  {isExpanded ? (
                                    <ChevronDown className="w-3 h-3" />
                                  ) : (
                                    <ChevronRight className="w-3 h-3" />
                                  )}
                                </span>
                              </div>
                            </div>

                            {row.splits.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {row.splits.map((s) => {
                                  const companyMeta = companies.find((c) => c.id === s.companyId);
                                  return (
                                    <CompanySplitBadge
                                      key={s.companyId}
                                      size="sm"
                                      split={{
                                        companyId: s.companyId,
                                        companyCode: s.companyCode,
                                        companyName: companyMeta?.name,
                                        splitPercent: s.splitPercent,
                                        splitAmount: s.splitAmount,
                                        isOutsideParty: companyMeta?.isOutsideParty,
                                      }}
                                    />
                                  );
                                })}
                              </div>
                            )}

                            <div>
                              {row.isValid ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600">
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                                  <span>{isChecked ? 'Valid · Selected' : 'Valid · Skipped'}</span>
                                </span>
                              ) : (
                                <div className="space-y-0.5">
                                  {row.errors.map((err, idx) => (
                                    <div key={idx} className="inline-flex items-start gap-1 text-[11px] text-rose-500 font-medium">
                                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                      <span>{err}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </div>

                          {isEditingRow && editDraft && (
                            <div className="p-3 border-t border-[var(--border)] bg-[var(--surface-muted)]/60">
                              <ImportRowEditorCard
                                editDraft={editDraft}
                                companies={companies}
                                paymentModeOptions={paymentModeOptions}
                                draftSplitSum={draftSplitSum}
                                setEditDraft={setEditDraft}
                                onCancel={() => {
                                  setEditingRowNumber(null);
                                  setEditDraft(null);
                                }}
                                onSave={handleSaveRowEdit}
                              />
                            </div>
                          )}

                          {isExpanded && (
                            <div className="p-3 border-t border-[var(--border)] bg-[var(--surface-muted)]/60">
                              <ImportScheduleDropdown
                                row={row}
                                companies={companies}
                                emiSum={emiSum}
                                isEmiBalanced={isEmiBalanced}
                                paymentModeOptions={paymentModeOptions}
                                onEditRow={() => startEditingRow(row)}
                                onRebalance={() => handleRebalanceRowInstallments(row.rowNumber)}
                                onUpdateInstallment={(emiIdx, patch) =>
                                  handleUpdateInstallmentCell(row.rowNumber, emiIdx, patch)
                                }
                              />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'IMPORTING' && (
            <div className="py-12 text-center space-y-3">
              <Loader2 className="w-10 h-10 text-[#C5A059] animate-spin mx-auto" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Saving Selected Loans to Database ({progressCount.current} of {progressCount.total})
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Creating borrowers, payment schedules, and partner company splits...
                </p>
              </div>
            </div>
          )}

          {step === 'DONE' && (
            <div className="py-10 text-center space-y-3 animate-in zoom-in-95 duration-200">
              <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-500 shadow-[0_0_24px_rgba(16,185,129,0.28)] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 font-serif">
                  Loans Imported Successfully
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  Saved <strong className="text-slate-900">{importSummary.createdLoans}</strong> loan(s)
                  {importSummary.newBorrowers > 0
                    ? ` and ${importSummary.newBorrowers} borrower profile(s)`
                    : ''}
                  .
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 border-t border-slate-200/20 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
            {step === 'REVIEW'
              ? 'Click anywhere on a row to inspect & edit EMIs; tick rows you want to save.'
              : 'Matches New Loan Wizard schema.'}
          </span>

          <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
            {step === 'DONE' ? (
              <button
                type="button"
                onClick={handleClose}
                className={`${styles.actionBtnPrimary} px-5 py-2 rounded-xl text-xs font-extrabold cursor-pointer`}
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={step === 'IMPORTING'}
                  className={`${styles.actionBtnSecondary} px-4 py-2 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-45`}
                >
                  Cancel
                </button>
                {step === 'REVIEW' && (
                  <button
                    type="button"
                    onClick={handleCommitImport}
                    disabled={selectedValidRows.length === 0}
                    className={`${styles.actionBtnPrimary} px-5 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45`}
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      Import {selectedValidRows.length}{' '}
                      {selectedValidRows.length === 1 ? 'Selected Loan' : 'Selected Loans'}
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </ModalFrame>
  );
};
