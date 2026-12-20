'use client';

import React, { useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { AmountInput } from '@/components/ui/AmountInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { CustomSelect } from '@/components/ui/CustomSelect';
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
}

interface ChequesStepProps {
  rows: LoanChequeRow[];
  onChange: (rows: LoanChequeRow[]) => void;
  onAddRow: () => void;
  onRemoveRow: (id: string) => void;
  onClearEntries: () => void;
  totalAmount: number;
  allocatedAmount: number;
  hasChequeDetails: boolean;
  isValid: boolean;
}

export const ChequesStep: React.FC<ChequesStepProps> = ({
  rows,
  onChange,
  onAddRow,
  onRemoveRow,
  onClearEntries,
  totalAmount,
  allocatedAmount,
  hasChequeDetails,
  isValid,
}) => {
  const { theme } = useTheme();
  const remainingAmount = totalAmount - allocatedAmount;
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

  return (
    <div className="space-y-4">
      <div className={`${styles.nlCard} flex flex-wrap items-start justify-between gap-3 rounded-xl p-4`}>
        <div>
          <h3 className={`${styles.nlHeading} text-sm font-bold`}>Cheque Details</h3>
          <p className={`${styles.nlMuted} mt-1 text-xs`}>
            Enter cheque details only for EMIs paid by cheque. Leave other cheque numbers blank; link any added cheque row to its EMI.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {hasChequeDetails && (
            <button
              type="button"
              onClick={onClearEntries}
              className={`${styles.backBtn} rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer`}
            >
              Clear Entries
            </button>
          )}
          <button
            type="button"
            onClick={onAddRow}
            className={`${styles.nlPillBtn} inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold cursor-pointer`}
          >
            <Plus className="h-4 w-4" /> Add Cheque
          </button>
        </div>
      </div>

      <div className="space-y-3">
        {rows.map((row, index) => (
          <div
            key={row.id}
            className={`${styles.nlCard} grid grid-cols-1 items-end gap-3 rounded-xl p-3.5 sm:grid-cols-12 shadow-2xs`}
          >
            <div className={`${styles.nlHeading} text-xs font-bold sm:col-span-1`}>
              Cheque {index + 1}
              {row.scheduleSeqNo !== null && (
                <span className={`${styles.nlGoldText} mt-1 inline-block rounded bg-[#C5A059]/15 border border-[#C5A059]/30 px-1.5 py-0.5 text-[10px] font-mono`}>
                  EMI {row.scheduleSeqNo}
                </span>
              )}
            </div>

            {row.isCustom && (
              <div className="sm:col-span-3">
                <label className={`${styles.nlText} mb-1.5 block text-[11px] font-bold uppercase tracking-wide`}>
                  Link to EMI
                </label>
                <CustomSelect
                  value={row.scheduleSeqNo !== null ? String(row.scheduleSeqNo) : ''}
                  options={[
                    { value: '', label: 'Select an EMI' },
                    ...rows
                      .filter((item) => !item.isCustom && item.scheduleSeqNo !== null)
                      .map((item) => ({
                        value: String(item.scheduleSeqNo),
                        label: `EMI ${item.scheduleSeqNo}`,
                      })),
                  ]}
                  onChange={(val) =>
                    onChange(
                      rows.map((item) =>
                        item.id === row.id
                          ? {
                              ...item,
                              scheduleSeqNo: val ? Number(val) : null,
                            }
                          : item
                      )
                    )
                  }
                  size="sm"
                  className="w-full"
                  buttonClassName={`h-10 ${styles.selectTrigger}`}
                />
              </div>
            )}

            <label className={`${styles.nlText} block text-[11px] font-bold uppercase tracking-wide ${row.isCustom ? 'sm:col-span-3' : 'sm:col-span-4'}`}>
              Cheque No.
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
                        ? { ...item, chequeNumber: event.target.value, isUsed: true }
                        : item
                    )
                  )
                }
                placeholder="Enter cheque number"
                className={`${styles.nlInput} mt-1.5 h-10 w-full rounded-lg px-3 text-sm font-mono font-normal normal-case`}
              />
            </label>

            <div className={row.isCustom ? 'sm:col-span-2' : 'sm:col-span-3'}>
              <label className={`${styles.nlText} mb-1.5 block text-[11px] font-bold uppercase tracking-wide`}>
                Deposit Date
              </label>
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
                size="md"
                placeholder="Select deposit date"
                className="w-full"
                buttonClassName="h-10 w-full"
                showPresets={false}
              />
            </div>

            <div className={row.isCustom ? 'sm:col-span-2' : 'sm:col-span-3'}>
              <label className={`${styles.nlText} mb-1.5 block text-[11px] font-bold uppercase tracking-wide`}>
                Cheque Amount (₹)
              </label>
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
                size="md"
                showWords={false}
                placeholder="Enter amount"
                inputClassName="h-10"
              />
            </div>

            <div className="flex justify-end sm:col-span-1">
              {row.isCustom && (
                <button
                  type="button"
                  onClick={() => onRemoveRow(row.id)}
                  className={`${styles.nlMuted} rounded-lg p-2 transition-colors hover:bg-rose-500/10 hover:text-rose-500 cursor-pointer`}
                  aria-label={`Remove cheque ${index + 1}`}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      {hasChequeDetails && (
        <div
          className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-xs font-mono ${
            isValid ? styles.nlStatusOk : styles.nlStatusWarn
          }`}
        >
          <span>
            Allocated: ₹{allocatedAmount.toLocaleString('en-IN')} / ₹{totalAmount.toLocaleString('en-IN')}
          </span>
          <span>
            {remainingAmount >= 0 ? 'Remaining' : 'Over by'}: ₹
            {Math.abs(remainingAmount).toLocaleString('en-IN')}
          </span>
          {!isValid && (
            <span className="w-full text-[11px]">
              Add a deposit date, positive amount, and unique EMI link for each cheque number entered. Blank cheque-number rows are skipped, and entered amounts cannot exceed the loan total.
            </span>
          )}
          {isValid && (
            <span className="w-full text-[11px]">
              Only rows with a cheque number will be saved; other cheque rows are optional.
            </span>
          )}
        </div>
      )}
    </div>
  );
};
