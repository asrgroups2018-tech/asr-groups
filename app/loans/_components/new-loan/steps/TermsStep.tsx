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
  depositDate: string;
  setDepositDate: (date: string) => void;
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
  depositDate,
  setDepositDate,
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

  return (
    <div className="space-y-3.5 sm:space-y-4">
      {/* Total Loan Capital Amount */}
      <div className={`${styles.nlCardHighlight} p-4 sm:p-5 rounded-xl space-y-2.5 shadow-sm`}>
        <div className="flex items-center justify-between gap-3">
          <label className={`${styles.nlHeading} text-xs sm:text-sm font-semibold flex items-center gap-2`}>
            <IndianRupee className="w-4 h-4 text-[#C5A059] shrink-0" /> Total Loan Account Amount (₹)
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
            className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-all cursor-pointer ${
              includeTotalAmount
                ? `${styles.nlSwitchOn} shadow-2xs`
                : `${styles.nlCardAlt} ${styles.nlMuted}`
            }`}
          >
            <span className={`h-2 w-2 rounded-full ${includeTotalAmount ? 'bg-[#C5A059]' : 'bg-slate-400'}`} />
            {includeTotalAmount ? 'ON' : 'OFF'}
          </button>
        </div>
        {includeTotalAmount ? (
          <AmountInput
            value={totalAmount}
            onChange={(val) => {
              setTotalAmount(val);
              if (!includeInterest) {
                setInterestAmount(0);
                setDisbursedAmount(val);
              } else if (interestAmount > 0 && val > interestAmount) {
                setDisbursedAmount(val - interestAmount);
              } else if (disbursedAmount > val) {
                setDisbursedAmount(val);
              }
            }}
            placeholder="0"
            theme={theme}
            size="lg"
            showWords={true}
            deferChange
            presets={[500000, 1000000, 2000000, 5000000]}
            onPresetClick={(val) => {
              setTotalAmount(val);
              if (!includeInterest) {
                setInterestAmount(0);
                setDisbursedAmount(val);
              } else if (interestAmount > 0 && val > interestAmount) {
                setDisbursedAmount(val - interestAmount);
              } else if (disbursedAmount > val) {
                setDisbursedAmount(val);
              }
            }}
          />
        ) : (
          <div className={`${styles.nlCardAlt} ${styles.nlMuted} flex min-h-20 items-center rounded-lg border-dashed px-3 text-xs`}>
            Total loan account amount is off. Only the opening balance will be tracked.
          </div>
        )}
      </div>

      {/* Optional Opening Balance */}
      <div className={`${styles.nlCard} p-4 rounded-xl space-y-2 shadow-sm`}>
        <div className="flex items-center justify-between gap-3">
          <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold block`}>
            Opening Balance <span className={`${styles.nlMuted} normal-case font-normal`}>(Optional)</span>
          </label>
          <span className={`${styles.nlMuted} text-[10px]`}>Starting ledger balance</span>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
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
            className="w-full sm:w-[135px] shrink-0"
            buttonClassName={`h-[42px] ${styles.selectTrigger}`}
            menuClassName="w-full min-w-[135px]"
          />
        </div>
        <span className={`${styles.nlMuted} text-[11px] block`}>
          Leave blank if this loan has no opening balance.
        </span>
      </div>

      {/* Disbursed Amount & Optional Upfront Interest (ASR Earnings) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className={`${styles.nlCard} p-4 rounded-xl space-y-2 shadow-sm`}>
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
          <span className={`${styles.nlMuted} text-[11px] block`}>
            {includeInterest ? 'Principal given to the borrower' : 'Interest is off; net disbursed remains editable'}
          </span>
        </div>

        <div className={`${styles.nlCardHighlight} p-4 rounded-xl space-y-2 shadow-sm`}>
          <div className="flex items-center justify-between">
            <div>
              <label className={`${styles.nlHeading} text-xs font-mono uppercase font-bold block`}>
                Upfront Interest (₹)
              </label>
              <span className={`${styles.nlMuted} text-[10px]`}>Only for this new loan</span>
            </div>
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
                }
              }}
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-[10px] font-bold transition-all cursor-pointer ${
                includeInterest
                  ? styles.nlSwitchOn
                  : `${styles.nlCardAlt} ${styles.nlMuted}`
              }`}
            >
              <span className={`h-2 w-2 rounded-full ${includeInterest ? 'bg-[#C5A059]' : 'bg-slate-400'}`} />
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
              <span className={`${styles.nlGoldText} text-[11px] block`}>
                Deducted upfront upon loan creation
              </span>
            </>
          ) : (
            <div className={`${styles.nlCardAlt} ${styles.nlMuted} flex min-h-20 items-center rounded-lg border-dashed px-3 text-xs`}>
              Upfront interest is off for this loan. Net Disbursed remains available above.
            </div>
          )}
        </div>
      </div>

      {/* Repayment Terms */}
      <div className={`${styles.nlCard} p-4 sm:p-5 rounded-xl space-y-3.5 shadow-sm`}>
        <h3 className={`${styles.nlHeading} text-sm font-bold flex items-center gap-2 font-serif`}>
          <Calendar className="w-4 h-4 text-[#C5A059]" /> Repayment Terms
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3.5 items-end">
          {/* Frequency - 4 Options: Monthly, Weekly, Bi-Weekly, Custom */}
          <div className="md:col-span-6">
            <label className={`${styles.nlText} block text-[11px] font-mono uppercase font-bold mb-1.5`}>
              Repayment Frequency
            </label>
            <div className={`${styles.nlCardAlt} grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl items-center`}>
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

          {/* Number of Installments */}
          <div className="md:col-span-2">
            <label className={`${styles.nlText} block text-[11px] font-mono uppercase font-bold mb-1.5`}>
              Number of EMIs
            </label>
            <DraftNumberInput
              value={installmentCount}
              onCommit={(value) => setInstallmentCount(Math.min(120, Math.max(0, Math.round(value))))}
              placeholder="1"
              className={`${styles.nlInput} w-full h-10 rounded-xl px-3 text-sm font-mono font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none text-center`}
            />
          </div>

          {/* Start Date / First Due Date with Custom DatePicker */}
          <div className="md:col-span-4">
            <label className={`${styles.nlText} block text-[11px] font-mono uppercase font-bold mb-1.5`}>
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

        <div className={`${styles.nlCardHighlight} p-3.5 rounded-xl flex items-center justify-between text-xs shadow-inner`}>
          <span className={`${styles.nlText} font-medium`}>Estimated Equal Installment</span>
          <div className="text-right flex items-baseline gap-1.5 tabular-nums">
            <MoneyDisplay
              amount={Math.round((totalAmount || 0) / (installmentCount || 1))}
              size="md"
              amountClassName={`${styles.nlHeading} font-bold text-base`}
            />
            <span className={`${styles.nlMuted} text-xs font-normal`}>
              /{' '}
              {frequency === 'Weekly'
                ? 'week'
                : frequency === 'Bi-Weekly'
                ? '14 days'
                : frequency === 'Custom'
                ? 'installment'
                : 'month'}
            </span>
          </div>
        </div>
      </div>

      {/* Payment Details */}
      <div className={`${styles.nlCard} p-4 sm:p-5 rounded-xl space-y-3.5 shadow-sm`}>
        <h3 className={`${styles.nlHeading} text-sm font-bold font-serif`}>Payment Details</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div>
            <label className={`${styles.nlText} block text-[11px] font-mono uppercase font-bold mb-1.5`}>
              Payment Through
            </label>
            <DatabaseSelect
              optionType="PAYMENT_THROUGH"
              value={paymentThrough}
              onChange={setPaymentThrough}
              placeholder="Select payment method..."
              className={`w-full ${styles.selectTrigger}`}
            />
          </div>

          <div>
            <label className={`${styles.nlText} block text-[11px] font-mono uppercase font-bold mb-1.5`}>
              Payment Date
            </label>
            <DatePicker
              value={depositDate || null}
              onChange={setDepositDate}
              theme={theme}
              size="md"
              placeholder="Select payment date..."
              className="w-full"
              buttonClassName="w-full h-10"
              showPresets={false}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
