'use client';

import React from 'react';
import { CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { Company } from '@/lib/types';
import { useTheme } from '@/components/providers/ThemeProvider';
import { numberToIndianWords } from '@/lib/utils/numberToWords';
import { formatIndianCommas } from '@/lib/utils/numberToWords';
import { DatePicker } from '@/components/ui/DatePicker';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
import styles from '../NewLoanModal.module.css';

export interface ScheduleStepRow {
  seqNo: number;
  dueDate: string;
  amountDue: number;
  companySplits: Record<string, number>;
  remarks?: string;
  paymentThrough?: string;
  chqNo?: string;
  depositDate?: string;
  registerCode?: string;
  borrowerCode?: string;
}

export interface RowBalance {
  seqNo: number;
  amountDue: number;
  splitSum: number;
  diff: number;
  isBalanced: boolean;
}

interface ScheduleStepProps {
  scheduleRows: ScheduleStepRow[];
  setScheduleRows: React.Dispatch<React.SetStateAction<ScheduleStepRow[]>>;
  selectedCompanies: Company[];
  companyPcts?: Record<string, number>;
  generateInitialSchedule: () => void;
  rowBalances: RowBalance[];
  handleRowAmountChange: (seqNo: number, newAmt: number) => void;
  handleCellSplitChange: (seqNo: number, compCode: string, newAmt: number) => void;
  scheduledTotal: number;
  totalAmount: number;
  isScheduledTotalBalanced: boolean;
  isStep4Valid: boolean;
}

export const ScheduleStep: React.FC<ScheduleStepProps> = ({
  scheduleRows,
  setScheduleRows,
  selectedCompanies,
  companyPcts,
  generateInitialSchedule,
  rowBalances,
  handleRowAmountChange,
  handleCellSplitChange,
  scheduledTotal,
  totalAmount,
  isScheduledTotalBalanced,
  isStep4Valid,
}) => {
  const { theme } = useTheme();
  const tableMinWidth = Math.max(540, 390 + selectedCompanies.length * 124);

  return (
    <div className="space-y-2.5">
      <div className={`${styles.nlCard} rounded-xl p-2.5 sm:p-3 flex flex-wrap items-center justify-between gap-2 text-xs shadow-sm`}>
        <div className="min-w-0">
          <h3 className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-2 font-serif`}>
            <span>EMI Schedule & Company Splits</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#C5A059]/15 border border-[#C5A059]/30 text-[#C5A059] font-bold">
              {scheduleRows.length} {scheduleRows.length === 1 ? 'EMI' : 'EMIs'}
            </span>
          </h3>
          <p className={`${styles.nlMuted} mt-0.5 text-[11px] leading-snug`}>
            Edit any due date, installment amount, or company share cell. Changing an EMI recalculates its company splits automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={generateInitialSchedule}
          className={`${styles.resetScheduleBtn} px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer`}
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Reset Schedule
        </button>
      </div>

      {/* Schedule Table */}
      <div className={`${styles.nlTableWrap} rounded-xl overflow-x-auto shadow-sm`}>
        <table
          style={{ minWidth: `${tableMinWidth}px` }}
          className="w-full table-fixed text-left border-collapse text-xs"
        >
          <thead>
            <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} font-mono text-[10px] uppercase tracking-wider`}>
              <th className="px-1.5 py-1.5 w-[38px] text-center">#</th>
              <th className="px-2 py-1.5 w-[142px]">Due Date</th>
              <th className={`${styles.nlHeading} px-2 py-1.5 w-[124px] text-right font-bold`}>Installment (₹)</th>
              {selectedCompanies.map((c) => {
                const targetPct = companyPcts?.[c.id];
                return (
                  <th key={c.id} className="px-2 py-1.5 font-bold text-right align-bottom">
                    <div className={`${styles.nlTextStrong} text-[10px] font-bold leading-tight truncate font-serif normal-case`} title={c.name}>
                      {c.name}
                    </div>
                    <div className={`text-[9px] font-mono font-semibold mt-0.5 ${c.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText}`}>
                      {c.shortCode}{typeof targetPct === 'number' ? ` · ${targetPct}%` : ''}
                    </div>
                  </th>
                );
              })}
              <th className="px-1.5 py-1.5 w-[64px] text-center">Status</th>
            </tr>
          </thead>
          <tbody className={`divide-y ${styles.nlTableDivider}`}>
            {scheduleRows.map((row, idx) => {
              const bal = rowBalances[idx];
              return (
                <tr key={row.seqNo} className={`hover:bg-[#C5A059]/8 divide-x ${styles.nlTableDivider} font-mono transition-colors`}>
                  <td className={`${styles.nlMuted} px-1.5 py-1 text-center font-bold`}>{row.seqNo}</td>
                  <td className="px-1.5 py-1">
                    <DatePicker
                      value={row.dueDate}
                      onChange={(newDate) => {
                        setScheduleRows((prev) =>
                          prev.map((r) => (r.seqNo === row.seqNo ? { ...r, dueDate: newDate } : r))
                        );
                      }}
                      theme={theme}
                      size="sm"
                      compact={true}
                      className="w-full"
                    />
                  </td>
                  <td className="px-1.5 py-1">
                    <DraftNumberInput
                      value={row.amountDue}
                      onCommit={(value) => handleRowAmountChange(row.seqNo, value)}
                      showAmountWords={true}
                      className={`${styles.nlInput} h-8 w-full min-w-0 rounded px-1.5 text-[11px] font-bold text-right`}
                    />
                  </td>
                  {selectedCompanies.map((c) => {
                    const val = row.companySplits[c.shortCode] || 0;
                    return (
                      <td key={c.id} className="px-1.5 py-1">
                        <DraftNumberInput
                          value={val}
                          onCommit={(value) => handleCellSplitChange(row.seqNo, c.shortCode, value)}
                          showAmountWords={true}
                          className={`${styles.nlInputSubtle} h-8 w-full min-w-0 rounded px-1.5 text-[11px] text-right font-semibold`}
                        />
                      </td>
                    );
                  })}
                  <td className="px-1.5 py-1 text-center">
                    {bal?.isBalanced ? (
                      <span className={`${styles.nlStatusOk} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}>
                        OK
                      </span>
                    ) : (
                      <span
                        title={`Row split mismatch: Diff ₹${formatIndianCommas(bal?.diff)}`}
                        className={`${styles.nlStatusErr} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}
                      >
                        {bal?.diff > 0
                          ? `+₹${formatIndianCommas(bal?.diff)}`
                          : `-₹${formatIndianCommas(Math.abs(bal?.diff))}`}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>

          {/* Schedule Column Totals Footer */}
          <tfoot className={`${styles.nlTableFoot} font-mono text-xs font-bold`}>
            <tr className={`divide-x ${styles.nlTableDivider}`}>
              <td colSpan={2} className={`${styles.nlHeading} px-2 py-1.5 text-left font-extrabold tracking-wide whitespace-nowrap`}>
                TOTAL · {scheduleRows.length} {scheduleRows.length === 1 ? 'EMI' : 'EMIs'}
              </td>
              <td className={`${styles.nlHeading} px-2 py-1.5 text-right font-extrabold tabular-nums`}>
                ₹{scheduledTotal.toLocaleString('en-IN')}
              </td>
              {selectedCompanies.map((c) => {
                const compSum = scheduleRows.reduce(
                  (sum, r) => sum + (Number(r.companySplits[c.shortCode]) || 0),
                  0
                );
                return (
                  <td key={c.id} className={`${styles.nlGoldText} px-1.5 py-1.5 text-right font-bold tabular-nums`}>
                    ₹{compSum.toLocaleString('en-IN')}
                  </td>
                );
              })}
              <td className={`${styles.nlEmeraldText} px-1.5 py-1.5 text-center text-[10px] font-bold`}>
                {isStep4Valid ? '✓ BAL' : 'DIFF'}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Step 5 Live Running Totals Bar */}
      <div
        className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 font-mono text-xs ${
          isStep4Valid ? styles.nlStatusOk : styles.nlStatusErr
        }`}
      >
        <div className="flex min-w-0 items-center gap-2 font-bold">
          {isStep4Valid ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                Scheduled:{' '}
                <strong
                  aria-label={numberToIndianWords(scheduledTotal)}
                  className={`${styles.nlHeading} underline decoration-dotted cursor-default`}
                >
                  ₹{scheduledTotal.toLocaleString('en-IN')}
                </strong>
              </span>
              <span>
                / Loan:{' '}
                <strong
                  aria-label={numberToIndianWords(totalAmount)}
                  className={`${styles.nlHeading} underline decoration-dotted cursor-default`}
                >
                  ₹{totalAmount.toLocaleString('en-IN')}
                </strong>
              </span>
            </span>
          </div>
        </div>
        <span className={`${styles.nlBalancedBadge} font-bold text-[11px] uppercase px-2 py-0.5 rounded border border-current`}>
          {isStep4Valid
            ? 'BALANCED'
            : !isScheduledTotalBalanced
            ? `DIFF ₹${Math.abs(totalAmount - scheduledTotal).toLocaleString('en-IN')}`
            : 'ROW SPLIT DIFF'}
        </span>
      </div>
    </div>
  );
};
