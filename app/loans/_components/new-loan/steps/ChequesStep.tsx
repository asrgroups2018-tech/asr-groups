'use client';

import React, { useRef } from 'react';
import { Plus, Trash2, CheckCircle2, AlertCircle, RotateCcw } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AmountInput } from '@/components/ui/AmountInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { DatabaseSelect } from '@/components/ui/DatabaseSelect';
import styles from '../NewLoanModal.module.css';

export interface LoanChequeRow {
  id: string;
  scheduleSeqNo: number | null;
  chequeNumber: string;
  depositDate: string;
  amount: number;
  followsScheduleDate: boolean;
  followsScheduleAmount: boolean;
  isUsed: boolean;
  isCustom?: boolean;
  paymentThrough?: string;
  remarks?: string;
}

interface ChequesStepProps {
  rows: LoanChequeRow[];
  onChange: (rows: LoanChequeRow[]) => void;
  onAddRow: () => void;
  onRemoveRow: (id: string) => void;
  onClearEntries: () => void;
  onBalanceLastEmi: () => void;
  paymentThrough: string;
  totalAmount: number;
  allocatedAmount: number;
  emiScheduleTotal: number;
  hasChequeDetails: boolean;
  isValid: boolean;
}

export const ChequesStep: React.FC<ChequesStepProps> = ({
  rows,
  onChange,
  onAddRow,
  onRemoveRow,
  onClearEntries,
  onBalanceLastEmi,
  paymentThrough,
  totalAmount,
  allocatedAmount,
  emiScheduleTotal,
  hasChequeDetails,
  isValid,
}) => {
  const { theme } = useTheme();
  const isChequeMode = (paymentThrough || '').trim().toUpperCase() === 'CHEQUE';
  const modeLabel = (paymentThrough || '').trim().replace(/_/g, ' ') || 'EMI Payment';
  const remainingAmount = totalAmount - allocatedAmount;
  const emiDiff = totalAmount - emiScheduleTotal;
  const isEmiBalanced = Math.abs(emiDiff) < 1;
  const chequeNumberRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const handleChequeNumberKeyDown = (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number
  ) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;

    const nextRowIndex = event.key === 'ArrowUp' ? rowIndex - 1 : rowIndex + 1;
    const nextRow = rows[nextRowIndex];
    const nextInput = nextRow ? chequeNumberRefs.current[nextRow.id] : null;

    if (nextInput) {
      event.preventDefault();
      nextInput.focus();
    }
  };

  const emiRows = rows.filter((r) => !r.isCustom);
  const hasAnyChequeMode =
    isChequeMode ||
    emiRows.some((r) => ((r.paymentThrough ?? paymentThrough) || '').trim().toUpperCase() === 'CHEQUE');
  const hasCustomRows = isChequeMode && rows.some((r) => r.isCustom);

  if (isChequeMode) {
    return (
      <div className="space-y-2.5">
        <div className={`${styles.nlCard} flex flex-wrap items-center justify-between gap-2 rounded-xl p-2.5 sm:p-3 shadow-sm`}>
          <div className="min-w-0">
            <h3 className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-2 font-serif`}>
              <span>Cheque Details</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#C5A059]/15 border border-[#C5A059]/30 text-[#C5A059] font-bold">
                {rows.length} {rows.length === 1 ? 'Cheque' : 'Cheques'}
              </span>
            </h3>
            <p className={`${styles.nlMuted} mt-0.5 text-[11px]`}>
              Enter cheque details in the table below. Cheque number is optional; EMI amounts must match the loan total.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {!isEmiBalanced && (
              <button
                type="button"
                onClick={onBalanceLastEmi}
                className={`${styles.nlPillBtn} rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-bold cursor-pointer`}
              >
                Auto-Balance
              </button>
            )}
            <button
              type="button"
              onClick={onClearEntries}
              className={`${styles.resetScheduleBtn} inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-semibold cursor-pointer`}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Equal Split
            </button>
            <button
              type="button"
              onClick={onAddRow}
              className={`${styles.nlPillBtn} inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer`}
            >
              <Plus className="h-3.5 w-3.5" /> Add Cheque
            </button>
          </div>
        </div>

        <div className={`${styles.nlTableWrap} rounded-xl overflow-x-auto shadow-sm`}>
          <table className="w-full min-w-[540px] table-fixed text-left border-collapse text-xs">
            <thead>
              <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} font-mono text-[10px] uppercase tracking-wider`}>
                <th className={`px-1.5 py-1.5 text-center ${hasCustomRows ? 'w-[96px]' : 'w-[64px]'}`}>
                  EMI
                </th>
                <th className="px-2 py-1.5 w-[144px]">Deposit Date</th>
                <th className="px-2 py-1.5">Cheque No. (Optional)</th>
                <th className={`${styles.nlHeading} px-2 py-1.5 w-[142px] text-right font-bold`}>Amount (₹)</th>
                <th className={`px-1.5 py-1.5 text-center ${hasCustomRows ? 'w-[82px]' : 'w-[62px]'}`}>
                  Status
                </th>
              </tr>
            </thead>
            <tbody className={`divide-y ${styles.nlTableDivider}`}>
              {rows.map((row, index) => (
                <tr key={row.id} className={`hover:bg-[#C5A059]/8 divide-x ${styles.nlTableDivider} font-mono transition-colors`}>
                  <td className="px-1.5 py-1 text-center">
                    {row.isCustom ? (
                      <CustomSelect
                        value={row.scheduleSeqNo !== null ? String(row.scheduleSeqNo) : ''}
                        options={[
                          { value: '', label: 'Select' },
                          ...emiRows
                            .filter((item) => item.scheduleSeqNo !== null)
                            .map((item) => ({
                              value: String(item.scheduleSeqNo),
                              label: `EMI ${item.scheduleSeqNo}`,
                            })),
                        ]}
                        onChange={(val) =>
                          onChange(
                            rows.map((item) =>
                              item.id === row.id
                                ? { ...item, scheduleSeqNo: val ? Number(val) : null }
                                : item
                            )
                          )
                        }
                        size="sm"
                        className="w-full"
                        buttonClassName={`h-8 text-[11px] ${styles.selectTrigger}`}
                      />
                    ) : (
                      <span className={`${styles.nlGoldText} inline-block rounded bg-[#C5A059]/12 border border-[#C5A059]/28 px-1.5 py-0.5 text-[10px] font-bold`}>
                        EMI {row.scheduleSeqNo ?? index + 1}
                      </span>
                    )}
                  </td>

                  <td className="px-1.5 py-1">
                    <DatePicker
                      value={row.depositDate || null}
                      onChange={(depositDate) =>
                        onChange(
                          rows.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  depositDate,
                                  followsScheduleDate: false,
                                  isUsed: true,
                                }
                              : item
                          )
                        )
                      }
                      theme={theme}
                      size="sm"
                      compact={true}
                      placeholder="Deposit date"
                      className="w-full"
                      showPresets={false}
                    />
                  </td>

                  <td className="px-1.5 py-1">
                    <input
                      type="text"
                      value={row.chequeNumber}
                      ref={(input) => {
                        chequeNumberRefs.current[row.id] = input;
                      }}
                      onKeyDown={(event) => handleChequeNumberKeyDown(event, index)}
                      onChange={(event) =>
                        onChange(
                          rows.map((item) =>
                            item.id === row.id
                              ? { ...item, chequeNumber: event.target.value, isUsed: Boolean(event.target.value.trim()) }
                              : item
                          )
                        )
                      }
                      placeholder="Optional cheque no."
                      className={`${styles.nlInput} h-8 w-full rounded px-2 text-xs font-mono`}
                    />
                  </td>

                  <td className="px-1.5 py-1">
                    <AmountInput
                      value={row.amount}
                      onChange={(amount) =>
                        onChange(
                          rows.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  amount: Math.round(amount),
                                  followsScheduleAmount: false,
                                  isUsed: true,
                                }
                              : item
                          )
                        )
                      }
                      theme={theme}
                      size="sm"
                      showWords={false}
                      deferChange
                      placeholder="0"
                      inputClassName="h-8 text-right font-bold text-xs"
                    />
                  </td>

                  <td className="px-1.5 py-1 text-center">
                    <div className="flex items-center justify-center gap-1">
                      {row.amount > 0 ? (
                        <span className={`${styles.nlStatusOk} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}>
                          OK
                        </span>
                      ) : (
                        <span className={`${styles.nlStatusErr} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}>
                          ₹0
                        </span>
                      )}
                      {row.isCustom && (
                        <button
                          type="button"
                          onClick={() => onRemoveRow(row.id)}
                          className={`${styles.nlMuted} rounded p-1 transition-colors hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer`}
                          aria-label={`Remove cheque ${index + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className={`${styles.nlTableFoot} font-mono text-xs font-bold`}>
              <tr className={`divide-x ${styles.nlTableDivider}`}>
                <td colSpan={3} className={`${styles.nlHeading} px-2 py-1.5 text-left font-extrabold tracking-wide whitespace-nowrap`}>
                  TOTAL · {emiRows.length} {emiRows.length === 1 ? 'EMI' : 'EMIs'}
                  {hasChequeDetails && ` · Cheques: ₹${allocatedAmount.toLocaleString('en-IN')}`}
                </td>
                <td className={`${styles.nlHeading} px-2 py-1.5 text-right font-extrabold tabular-nums`}>
                  ₹{emiScheduleTotal.toLocaleString('en-IN')}
                </td>
                <td className="px-1.5 py-1.5 text-center">
                  <span className={isEmiBalanced && isValid ? styles.nlEmeraldText : 'text-rose-500 font-bold'}>
                    {isEmiBalanced && isValid ? '✓ BAL' : 'ERR'}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-mono ${
            isEmiBalanced && isValid ? styles.nlStatusOk : styles.nlStatusErr
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {isEmiBalanced && isValid ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
            ) : (
              <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
            )}
            <span>
              EMI Total: ₹{emiScheduleTotal.toLocaleString('en-IN')} / Loan: ₹{totalAmount.toLocaleString('en-IN')}
            </span>
          </div>
          <span className={`${styles.nlBalancedBadge} px-2 py-0.5 rounded border border-current text-[11px] font-bold`}>
            {isEmiBalanced
              ? hasChequeDetails
                ? `BALANCED · Cheques: ₹${allocatedAmount.toLocaleString('en-IN')}`
                : 'BALANCED'
              : `Not Balanced (${emiDiff > 0 ? `Short ₹${emiDiff.toLocaleString('en-IN')}` : `Over ₹${Math.abs(emiDiff).toLocaleString('en-IN')}`})`}
          </span>
          {!isValid && hasChequeDetails && (
            <span className="w-full text-[11px]">
              For each cheque number entered, verify deposit date, positive amount ({remainingAmount >= 0 ? `₹${remainingAmount.toLocaleString('en-IN')} remaining` : `over by ₹${Math.abs(remainingAmount).toLocaleString('en-IN')}`}), and unique EMI link.
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className={`${styles.nlCard} flex flex-wrap items-center justify-between gap-2 rounded-xl p-2.5 sm:p-3 shadow-sm`}>
        <div className="min-w-0">
          <h3 className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-2 font-serif`}>
            <span>{modeLabel} · Installment Plan</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#C5A059]/15 border border-[#C5A059]/30 text-[#C5A059] font-bold">
              {emiRows.length} {emiRows.length === 1 ? 'EMI' : 'EMIs'}
            </span>
          </h3>
          <p className={`${styles.nlMuted} mt-0.5 text-[11px]`}>
            Adjust individual EMI dates, payment modes, and amounts. Cheque number is asked only if a row uses Cheque (optional).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isEmiBalanced && (
            <button
              type="button"
              onClick={onBalanceLastEmi}
              className={`${styles.nlPillBtn} inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-bold cursor-pointer`}
            >
              Auto-Balance
            </button>
          )}
          <button
            type="button"
            onClick={onClearEntries}
            className={`${styles.resetScheduleBtn} inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-mono font-semibold cursor-pointer`}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Equal Split
          </button>
        </div>
      </div>

      <div className={`${styles.nlTableWrap} rounded-xl overflow-x-auto shadow-sm`}>
        <table
          className={`w-full table-fixed text-left border-collapse text-xs ${
            hasAnyChequeMode ? 'min-w-[640px]' : 'min-w-[500px]'
          }`}
        >
          <thead>
            <tr className={`${styles.nlTableHead} divide-x ${styles.nlTableDivider} font-mono text-[10px] uppercase tracking-wider`}>
              <th className="px-1.5 py-1.5 w-[38px] text-center">#</th>
              <th className="px-2 py-1.5 w-[142px]">Due Date</th>
              <th className="px-2 py-1.5 w-[126px]">Payment Mode</th>
              {hasAnyChequeMode && (
                <th className="px-2 py-1.5 w-[148px]">Cheque No. (Opt.)</th>
              )}
              <th className={`${styles.nlHeading} px-2 py-1.5 w-[140px] text-right font-bold`}>EMI Amount (₹)</th>
              <th className="px-1.5 py-1.5 w-[64px] text-center">Status</th>
            </tr>
          </thead>
          <tbody className={`divide-y ${styles.nlTableDivider}`}>
            {emiRows.map((row, idx) => {
              const rowMode = (row.paymentThrough ?? paymentThrough) || '';
              const isRowCheque = rowMode.trim().toUpperCase() === 'CHEQUE';

              return (
                <tr key={row.id} className={`hover:bg-[#C5A059]/8 divide-x ${styles.nlTableDivider} font-mono transition-colors`}>
                  <td className={`${styles.nlMuted} px-1.5 py-1 text-center font-bold`}>
                    {row.scheduleSeqNo ?? idx + 1}
                  </td>
                  <td className="px-1.5 py-1">
                    <DatePicker
                      value={row.depositDate || null}
                      onChange={(newDate) =>
                        onChange(
                          rows.map((item) =>
                            item.id === row.id
                              ? { ...item, depositDate: newDate, followsScheduleDate: false }
                              : item
                          )
                        )
                      }
                      theme={theme}
                      size="sm"
                      compact={true}
                      className="w-full"
                      showPresets={false}
                    />
                  </td>
                  <td className="px-1.5 py-1">
                    <DatabaseSelect
                      optionType="PAYMENT_THROUGH"
                      value={rowMode}
                      onChange={(val) =>
                        onChange(
                          rows.map((item) => {
                            if (item.id !== row.id) return item;
                            const switchingToCheque = val.trim().toUpperCase() === 'CHEQUE';
                            return {
                              ...item,
                              paymentThrough: val,
                              chequeNumber: switchingToCheque ? item.chequeNumber : '',
                              isUsed: switchingToCheque && Boolean(item.chequeNumber.trim()),
                            };
                          })
                        )
                      }
                      placeholder={modeLabel}
                      compact={true}
                      className={`w-full ${styles.selectTrigger}`}
                    />
                  </td>
                  {hasAnyChequeMode && (
                    <td className="px-1.5 py-1">
                      {isRowCheque ? (
                        <input
                          type="text"
                          ref={(input) => {
                            chequeNumberRefs.current[row.id] = input;
                          }}
                          value={row.chequeNumber}
                          onKeyDown={(event) => handleChequeNumberKeyDown(event, idx)}
                          onChange={(e) =>
                            onChange(
                              rows.map((item) =>
                                item.id === row.id
                                  ? {
                                      ...item,
                                      chequeNumber: e.target.value,
                                      isUsed: Boolean(e.target.value.trim()),
                                    }
                                  : item
                              )
                            )
                          }
                          placeholder="Optional chq no."
                          className={`${styles.nlInput} h-8 w-full rounded px-2 text-[11px] font-mono`}
                        />
                      ) : (
                        <span className={`${styles.nlMuted} block text-center text-[11px]`}>—</span>
                      )}
                    </td>
                  )}
                  <td className="px-1.5 py-1">
                    <AmountInput
                      value={row.amount}
                      onChange={(amount) =>
                        onChange(
                          rows.map((item) =>
                            item.id === row.id
                              ? {
                                  ...item,
                                  amount: Math.round(amount),
                                  followsScheduleAmount: false,
                                }
                              : item
                          )
                        )
                      }
                      theme={theme}
                      size="sm"
                      showWords={false}
                      deferChange
                      placeholder="0"
                      inputClassName="h-8 text-right font-bold text-xs"
                    />
                  </td>
                  <td className="px-1.5 py-1 text-center">
                    {row.amount > 0 ? (
                      <span className={`${styles.nlStatusOk} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}>
                        OK
                      </span>
                    ) : (
                      <span className={`${styles.nlStatusErr} inline-block px-1.5 py-0.5 rounded border text-[10px] font-bold`}>
                        ₹0
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot className={`${styles.nlTableFoot} font-mono text-xs font-bold`}>
            <tr className={`divide-x ${styles.nlTableDivider}`}>
              <td
                colSpan={hasAnyChequeMode ? 4 : 3}
                className={`${styles.nlHeading} px-2 py-1.5 text-left font-extrabold tracking-wide whitespace-nowrap`}
              >
                TOTAL · {emiRows.length} {emiRows.length === 1 ? 'EMI' : 'EMIs'}
              </td>
              <td className={`${styles.nlHeading} px-2 py-1.5 text-right font-extrabold tabular-nums`}>
                ₹{emiScheduleTotal.toLocaleString('en-IN')}
              </td>
              <td className="px-1.5 py-1.5 text-center">
                <span className={isEmiBalanced ? styles.nlEmeraldText : 'text-rose-500 font-bold'}>
                  {isEmiBalanced ? '✓ BAL' : 'ERR'}
                </span>
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-mono ${
          isEmiBalanced ? styles.nlStatusOk : styles.nlStatusErr
        }`}
      >
        <div className="flex items-center gap-2 font-bold">
          {isEmiBalanced ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-500 shrink-0" />
          )}
          <span>
            Scheduled: ₹{emiScheduleTotal.toLocaleString('en-IN')} / Loan: ₹{totalAmount.toLocaleString('en-IN')}
          </span>
        </div>
        <span className={`${styles.nlBalancedBadge} px-2 py-0.5 rounded border border-current text-[11px] font-bold uppercase`}>
          {isEmiBalanced
            ? 'BALANCED'
            : `Not Balanced (${emiDiff > 0 ? `Short ₹${emiDiff.toLocaleString('en-IN')}` : `Over ₹${Math.abs(emiDiff).toLocaleString('en-IN')}`})`}
        </span>
      </div>
    </div>
  );
};
