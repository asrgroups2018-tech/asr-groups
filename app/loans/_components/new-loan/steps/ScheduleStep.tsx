'use client';

import React, { useCallback, useMemo, useRef } from 'react';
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
  const cellRefs = useRef(new Map<string, HTMLInputElement>());
  const cellKeys = useMemo(
    () => scheduleRows.flatMap((row) => [
      `${row.seqNo}:amount`,
      ...selectedCompanies.map((company) => `${row.seqNo}:${company.shortCode}`),
    ]),
    [scheduleRows, selectedCompanies]
  );

  const registerCell = useCallback((key: string) => (element: HTMLInputElement | null) => {
    if (element) cellRefs.current.set(key, element);
    else cellRefs.current.delete(key);
  }, []);

  const focusNextCell = useCallback((key: string) => {
    const nextKey = cellKeys[cellKeys.indexOf(key) + 1];
    if (!nextKey) return;
    requestAnimationFrame(() => {
      const nextCell = cellRefs.current.get(nextKey);
      nextCell?.focus();
      nextCell?.select();
    });
  }, [cellKeys]);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <span className={`${styles.nlMuted} leading-snug min-w-0`}>
          Edit individual installment amounts, due dates, or company cells below. Row company splits automatically recalculate when changing installment amount.
        </span>
        <button
          type="button"
          onClick={generateInitialSchedule}
          className={`${styles.resetScheduleBtn} px-3 py-1.5 rounded-lg text-[11px] font-mono font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto`}
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          Reset Schedule
        </button>
      </div>

      {/* Schedule Table */}
      <div className={`${styles.nlTableWrap} rounded-xl overflow-x-auto shadow-sm`}>
        <table className="w-full min-w-[740px] table-fixed text-left border-collapse text-xs">
          <thead>
            <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} font-mono`}>
              <th className="px-2 py-1.5 w-[44px] text-center">#</th>
              <th className="px-2 py-1.5 w-[158px]">Due Date</th>
              <th className={`${styles.nlHeading} px-2 py-1.5 w-[118px] text-right font-bold`}>Installment (₹)</th>
              {selectedCompanies.map((c) => (
                <th key={c.id} className="px-2 py-1.5 font-bold text-right align-bottom">
                  <div className={`${styles.nlTextStrong} text-[10px] font-bold leading-tight break-words`}>{c.name}</div>
                  <div className={`text-[9px] font-mono font-semibold mt-0.5 ${c.isOutsideParty ? styles.nlPurpleText : styles.nlEmeraldText}`}>
                    {c.shortCode}
                  </div>
                </th>
              ))}
              <th className="px-2 py-1.5 w-[72px] text-center">Status</th>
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
                      onEnter={() => focusNextCell(`${row.seqNo}:amount`)}
                      registerRef={registerCell(`${row.seqNo}:amount`)}
                      showAmountWords={true}
                      className={`${styles.nlInput} w-full min-w-0 rounded px-1.5 py-1 text-[11px] font-bold text-right`}
                    />
                  </td>
                  {selectedCompanies.map((c) => {
                    const val = row.companySplits[c.shortCode] || 0;
                    return (
                      <td key={c.id} className="px-1.5 py-1">
                        <DraftNumberInput
                          value={val}
                          onCommit={(value) => handleCellSplitChange(row.seqNo, c.shortCode, value)}
                          onEnter={() => focusNextCell(`${row.seqNo}:${c.shortCode}`)}
                          registerRef={registerCell(`${row.seqNo}:${c.shortCode}`)}
                          showAmountWords={true}
                          className={`${styles.nlInputSubtle} w-full min-w-0 rounded px-1.5 py-1 text-[11px] text-right font-semibold`}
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

      {/* Step 4 Live Running Totals Bar */}
      <div
        className={`px-3 py-2 rounded-xl border flex flex-wrap items-center justify-between gap-2 font-mono text-xs ${
          isStep4Valid ? styles.nlStatusOk : styles.nlStatusErr
        }`}
      >
        <div className="flex min-w-0 items-start gap-2">
          {isStep4Valid ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <div className="min-w-0">
            <span className="font-bold block flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>
                Scheduled Total:{' '}
                <strong
                  aria-label={numberToIndianWords(scheduledTotal)}
                  className={`${styles.nlHeading} underline decoration-dotted cursor-default`}
                >
                  ₹{scheduledTotal.toLocaleString('en-IN')}
                </strong>
              </span>
              <span>
                vs Loan Total:{' '}
                <strong
                  aria-label={numberToIndianWords(totalAmount)}
                  className={`${styles.nlHeading} underline decoration-dotted cursor-default`}
                >
                  ₹{totalAmount.toLocaleString('en-IN')}
                </strong>
              </span>
            </span>
            <span className="text-[11px] opacity-85 mt-0.5 block font-sans">
              {isStep4Valid
                ? 'All installments and company splits are perfectly balanced.'
                : !isScheduledTotalBalanced
                ? `Difference of ₹${Math.abs(totalAmount - scheduledTotal).toLocaleString('en-IN')} between installments and loan capital.`
                : 'Some individual row company splits do not sum to their installment amount.'}
            </span>
          </div>
        </div>
        <span className={`${styles.nlBalancedBadge} font-bold text-xs uppercase px-2.5 py-1 rounded border border-current`}>
          {isStep4Valid ? 'BALANCED' : 'REBALANCE REQUIRED'}
        </span>
      </div>
    </div>
  );
};
