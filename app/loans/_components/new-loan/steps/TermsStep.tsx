'use client';

import React from 'react';
import { Calendar, IndianRupee } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { AmountInput } from '@/components/ui/AmountInput';
import { DatePicker } from '@/components/ui/DatePicker';
import { DatabaseSelect } from '@/components/ui/DatabaseSelect';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { RepaymentFrequency } from '@/lib/types';
import { DraftNumberInput } from '@/components/ui/DraftNumberInput';
import styles from '../NewLoanModal.module.css';

interface TermsStepProps {
  totalAmount: number;
  setTotalAmount: (amount: number) => void;
  includeTotalAmount: boolean;
  setIncludeTotalAmount: (include: boolean) => void;
  setIsOpeningBalanceOnly: (openingBalanceOnly: boolean) => void;
  disbursedAmount: number;
  setDisbursedAmount: (amount: number) => void;
  interestAmount: number;
  setInterestAmount: (amount: number) => void;
  includeInterest: boolean;
  setIncludeInterest: (include: boolean) => void;
  openingBalance: number;
  setOpeningBalance: (amount: number) => void;
  openingBalanceType: 'DEBIT' | 'CREDIT';
  setOpeningBalanceType: (type: 'DEBIT' | 'CREDIT') => void;
  frequency: RepaymentFrequency;
  setFrequency: (freq: RepaymentFrequency) => void;
  installmentCount: number;
  setInstallmentCount: (count: number) => void;
  startDate: string;
  setStartDate: (date: string) => void;
  paymentThrough: string;
  setPaymentThrough: (value: string) => void;
}

export const TermsStep: React.FC<TermsStepProps> = ({
  totalAmount,
  setTotalAmount,
  includeTotalAmount,
  setIncludeTotalAmount,
  setIsOpeningBalanceOnly,
  disbursedAmount,
  setDisbursedAmount,
  interestAmount,
  setInterestAmount,
  includeInterest,
  setIncludeInterest,
  openingBalance,
  setOpeningBalance,
  openingBalanceType,
  setOpeningBalanceType,
  frequency,
  setFrequency,
  installmentCount,
  setInstallmentCount,
  startDate,
  setStartDate,
  paymentThrough,
  setPaymentThrough,
}) => {
  const { theme } = useTheme();

  const frequencyOptions: { label: string; value: RepaymentFrequency; subtitle?: string }[] = [
    { label: 'Monthly', value: 'Monthly' },
    { label: 'Weekly', value: 'Weekly' },
    { label: 'Bi-Weekly', value: 'Bi-Weekly', subtitle: '14 days' },
    { label: 'Custom', value: 'Custom', subtitle: 'Manual' },
  ];

  const estimatedInstallment = Math.round((totalAmount || 0) / (installmentCount || 1));
  const frequencyUnitLabel =
    frequency === 'Weekly'
      ? 'week'
      : frequency === 'Bi-Weekly'
      ? '14 days'
      : frequency === 'Custom'
      ? 'EMI'
      : 'month';

  return (
    <div className="space-y-2.5">
      {/* Row 1: Total Loan Capital + Opening Balance side-by-side */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
        <div className={`${styles.nlCardHighlight} md:col-span-7 p-3 rounded-xl space-y-2 shadow-sm`}>
          <div className="flex items-center justify-between gap-2">
            <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold flex items-center gap-1.5`}>
              <IndianRupee className="w-3.5 h-3.5 text-[#C5A059] shrink-0" /> Total Loan Amount (₹)
            </label>
            <button
              type="button"
              role="switch"
              aria-checked={includeTotalAmount}
              onClick={() => {
                const nextValue = !includeTotalAmount;
                setIncludeTotalAmount(nextValue);
                setIsOpeningBalanceOnly(!nextValue);
                if (!nextValue) {
                  setTotalAmount(openingBalance);
                  setDisbursedAmount(0);
                  setInterestAmount(0);
                  setIncludeInterest(false);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                includeTotalAmount
                  ? `${styles.nlSwitchOn} shadow-2xs`
                  : `${styles.nlCardAlt} ${styles.nlMuted}`
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${includeTotalAmount ? 'bg-[#C5A059]' : 'bg-slate-400'}`} />
              {includeTotalAmount ? 'ON' : 'OFF'}
            </button>
          </div>
          {includeTotalAmount ? (
            <AmountInput
              value={totalAmount}
              onChange={(val) => {
                setTotalAmount(val);
                if (!includeInterest || interestAmount <= 0) {
                  if (!includeInterest) setInterestAmount(0);
                  setDisbursedAmount(val);
                } else if (val > interestAmount) {
                  setDisbursedAmount(val - interestAmount);
                } else if (disbursedAmount > val) {
                  setDisbursedAmount(val);
                }
              }}
              placeholder="0"
              theme={theme}
              size="md"
              showWords={true}
              deferChange
              presets={[500000, 1000000, 2000000, 5000000]}
              onPresetClick={(val) => {
                setTotalAmount(val);
                if (!includeInterest || interestAmount <= 0) {
                  if (!includeInterest) setInterestAmount(0);
                  setDisbursedAmount(val);
                } else if (val > interestAmount) {
                  setDisbursedAmount(val - interestAmount);
                } else if (disbursedAmount > val) {
                  setDisbursedAmount(val);
                }
              }}
            />
          ) : (
            <div className={`${styles.nlCardAlt} ${styles.nlMuted} flex min-h-14 items-center rounded-lg border-dashed px-3 text-xs`}>
              Total loan amount is off. Tracking opening balance only.
            </div>
          )}
        </div>

        <div className={`${styles.nlCard} md:col-span-5 p-3 rounded-xl space-y-2 shadow-sm flex flex-col justify-between`}>
          <div className="flex items-center justify-between gap-2">
            <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold`}>
              Opening Balance <span className={`${styles.nlMuted} normal-case font-normal text-[10px]`}>(Opt.)</span>
            </label>
            <span className={`${styles.nlMuted} text-[10px]`}>Ledger start</span>
          </div>
          <div className="flex flex-col sm:flex-row md:flex-col lg:flex-row sm:items-start gap-2">
            <div className="min-w-0 flex-1">
              <AmountInput
                value={openingBalance}
                onChange={(amount) => {
                  setOpeningBalance(amount);
                  if (amount > 0) {
                    setIncludeTotalAmount(false);
                    setIsOpeningBalanceOnly(true);
                    setTotalAmount(amount);
                    setDisbursedAmount(0);
                    setInterestAmount(0);
                    setIncludeInterest(false);
                  } else if (!includeTotalAmount) {
                    setIncludeTotalAmount(true);
                    setIsOpeningBalanceOnly(false);
                    setTotalAmount(0);
                  }
                }}
                placeholder="0"
                theme={theme}
                size="md"
                showWords={true}
                deferChange
              />
            </div>
            <CustomSelect
              value={openingBalanceType}
              options={[
                { value: 'DEBIT', label: 'Debit (Dr)' },
                { value: 'CREDIT', label: 'Credit (Cr)' },
              ]}
              onChange={(val) => setOpeningBalanceType(val as 'DEBIT' | 'CREDIT')}
              size="sm"
              className="w-full sm:w-[124px] md:w-full lg:w-[124px] shrink-0"
              buttonClassName={`h-10 ${styles.selectTrigger}`}
              menuClassName="w-full min-w-[124px]"
            />
          </div>
          <span className={`${styles.nlMuted} text-[10px] block`}>
            Leave 0 if this loan starts fresh.
          </span>
        </div>
      </div>

      {/* Row 2: Disbursed Amount & Optional Upfront Interest */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className={`${styles.nlCard} p-3 rounded-xl space-y-1.5 shadow-sm`}>
          <label className={`${styles.nlText} text-xs font-mono uppercase font-bold block`}>
            Net Disbursed / Paid (₹)
          </label>
          <AmountInput
            value={disbursedAmount}
            onChange={(val) => {
              const cappedAmount = Math.min(val, totalAmount);
              setDisbursedAmount(cappedAmount);
              if (includeInterest && totalAmount > 0) setInterestAmount(totalAmount - cappedAmount);
            }}
            placeholder="0"
            theme={theme}
            size="md"
            showWords={true}
            max={totalAmount}
            deferChange
          />
          <span className={`${styles.nlMuted} text-[10px] block`}>
            {includeInterest ? 'Principal handed to the borrower' : 'Interest is off; net disbursed stays editable'}
          </span>
        </div>

        <div className={`${styles.nlCardHighlight} p-3 rounded-xl space-y-1.5 shadow-sm`}>
          <div className="flex items-center justify-between gap-2">
            <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold`}>
              Upfront Interest (₹)
            </label>
            <button
              type="button"
              role="switch"
              aria-checked={includeInterest}
              onClick={() => {
                const nextValue = !includeInterest;
                setIncludeInterest(nextValue);
                if (!nextValue) {
                  setInterestAmount(0);
                  setDisbursedAmount(totalAmount);
                } else if (disbursedAmount <= 0 && totalAmount > 0) {
                  setDisbursedAmount(Math.max(0, totalAmount - interestAmount));
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold transition-all cursor-pointer ${
                includeInterest
                  ? styles.nlSwitchOn
                  : `${styles.nlCardAlt} ${styles.nlMuted}`
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${includeInterest ? 'bg-[#C5A059]' : 'bg-slate-400'}`} />
              {includeInterest ? 'ON' : 'OFF'}
            </button>
          </div>
          {includeInterest ? (
            <>
              <AmountInput
                value={interestAmount}
                onChange={(val) => {
                  setInterestAmount(val);
                  if (totalAmount > 0 && val <= totalAmount) {
                    setDisbursedAmount(totalAmount - val);
                  }
                }}
                placeholder="0"
                theme={theme}
                size="md"
                showWords={true}
                deferChange
              />
              <span className={`${styles.nlGoldText} text-[10px] block`}>
                Deducted upfront upon loan creation
              </span>
            </>
          ) : (
            <div className={`${styles.nlCardAlt} ${styles.nlMuted} flex min-h-14 items-center rounded-lg border-dashed px-3 text-xs`}>
              Upfront interest is off for this loan.
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Repayment Terms with Live Est. EMI Pill */}
      <div className={`${styles.nlCard} p-3 rounded-xl space-y-2.5 shadow-sm`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className={`${styles.nlHeading} text-xs sm:text-sm font-bold flex items-center gap-1.5 font-serif`}>
            <Calendar className="w-4 h-4 text-[#C5A059]" /> Repayment Terms
          </h3>
          <div className={`${styles.nlCodeBadge} inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[11px] font-mono font-bold tabular-nums`}>
            <span className={`${styles.nlMuted} font-normal`}>Est. EMI:</span>
            <MoneyDisplay
              amount={estimatedInstallment}
              size="sm"
              amountClassName={`${styles.nlHeading} font-extrabold text-xs`}
            />
            <span className={`${styles.nlMuted} font-normal`}>/ {frequencyUnitLabel}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
          <div className="sm:col-span-6">
            <label className={`${styles.nlText} block text-[10px] font-mono uppercase font-bold mb-1`}>
              Frequency
            </label>
            <div className={`${styles.nlCardAlt} grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 rounded-xl items-center`}>
              {frequencyOptions.map((opt) => {
                const isSelected = frequency === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setFrequency(opt.value)}
                    className={`h-8 px-1.5 text-xs font-semibold rounded-lg transition-all cursor-pointer flex items-center justify-center text-center whitespace-nowrap ${
                      isSelected
                        ? `${styles.nextBtn} font-bold`
                        : `${styles.nlMuted} hover:bg-[#C5A059]/12`
                    }`}
                    title={opt.subtitle ? `${opt.label} (${opt.subtitle})` : opt.label}
                  >
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className={`${styles.nlText} block text-[10px] font-mono uppercase font-bold mb-1`}>
              EMIs
            </label>
            <DraftNumberInput
              value={installmentCount}
              onCommit={(value) => setInstallmentCount(Math.min(120, Math.max(0, Math.round(value))))}
              placeholder="1"
              className={`${styles.nlInput} w-full h-10 rounded-xl px-3 text-sm font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-center`}
            />
          </div>

          <div className="sm:col-span-4">
            <label className={`${styles.nlText} block text-[10px] font-mono uppercase font-bold mb-1`}>
              First Due Date
            </label>
            <DatePicker
              value={startDate}
              onChange={(d) => setStartDate(d)}
              theme={theme}
              size="md"
              placeholder="Select first due date..."
              className="w-full"
              buttonClassName="w-full h-10"
            />
          </div>
        </div>

        {/* Compact Payment Method Row */}
        <div className={`${styles.nlDivider} pt-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center`}>
          <div className="sm:col-span-8 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold`}>
                Payment Through <span className="text-rose-500">*</span>
              </label>
              {!paymentThrough.trim() && (
                <span className={`${styles.nlStatusErr} text-[10px] font-mono px-1.5 py-0.5 rounded border font-bold`}>
                  Required
                </span>
              )}
            </div>
            <span className={`${styles.nlMuted} text-[10px] block mt-0.5`}>
              Controls Step 3 schedule mode & default collection method
            </span>
          </div>
          <div className="sm:col-span-4 w-full">
            <DatabaseSelect
              optionType="PAYMENT_THROUGH"
              value={paymentThrough}
              onChange={setPaymentThrough}
              placeholder="Select payment method..."
              className={`w-full ${styles.selectTrigger}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
