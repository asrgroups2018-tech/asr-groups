'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState } from 'react';
import { Cheque } from '@/lib/types';
import { useApp } from '@/lib/store';
import { useTheme } from '@/components/providers/ThemeProvider';
import { CheckCircle2, X, User, AlertTriangle, CalendarClock } from 'lucide-react';
import { DatePicker, toIsoDate, formatDisplayDate } from '@/components/ui/DatePicker';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import {
  formatIndianCommas,
  numberToIndianWords,
  parseFormattedNumber,
} from '@/lib/utils/numberToWords';
import { getDisplayLoanCode } from '@/lib/utils/exportChequesRegister';

interface DepositConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  cheque?: Cheque | null;
  cheques?: Cheque[];
  onSuccess?: () => void;
}

export const DepositConfirmModal: React.FC<DepositConfirmModalProps> = ({
  isOpen,
  onClose,
  cheque,
  cheques,
  onSuccess,
}) => {
  const { markChequeDeposited, currentActor } = useApp();
  const { theme } = useTheme();
  const items = cheques && cheques.length > 0 ? cheques : cheque ? [cheque] : [];
  const isBatch = items.length > 1;
  const totalAmount = items.reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
  const single = items[0];

  const [depositedAt, setDepositedAt] = useState<string>(toIsoDate(new Date()));
  const [followUpDate, setFollowUpDate] = useState<string>(single?.followUpDate || '');
  const [amountText, setAmountText] = useState<string>(
    totalAmount > 0 ? formatIndianCommas(totalAmount) : ''
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  if (!isOpen || items.length === 0) return null;

  const missingChequeItems = items.filter((item) => !String(item.chequeNumber || '').trim());
  const expectedAmountRounded = Math.round(totalAmount);
  const confirmedAmount = Math.round(parseFormattedNumber(amountText) || 0);
  const isFullMatch = expectedAmountRounded > 0 && confirmedAmount === expectedAmountRounded;
  const isPartialPayment = !isBatch && confirmedAmount > 0 && confirmedAmount < expectedAmountRounded;
  const remainingAfterPayment = Math.max(0, expectedAmountRounded - confirmedAmount);
  const hasFollowUpDate = Boolean(followUpDate.trim());
  const isExceeding = confirmedAmount > expectedAmountRounded;
  const isAmountValid = isFullMatch || isPartialPayment;

  const canConfirm =
    !isSubmitting &&
    missingChequeItems.length === 0 &&
    Boolean(depositedAt.trim()) &&
    (isFullMatch || (isPartialPayment && hasFollowUpDate));

  const singleCode = single ? getDisplayLoanCode(single.loanCodeNo, single.customerCodeNo) : null;
  const previouslyPaid = Math.round(Number(single?.paidAmount || 0));

  const amountBorderColor = isFullMatch
    ? 'rgba(16, 185, 129, 0.5)'
    : isPartialPayment
    ? 'rgba(245, 158, 11, 0.58)'
    : 'rgba(244, 63, 94, 0.6)';

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirm) return;
    setIsSubmitting(true);
    try {
      let allOk = true;
      if (!isBatch && single) {
        allOk = await markChequeDeposited(
          single.id,
          depositedAt,
          confirmedAmount,
          isPartialPayment ? followUpDate : undefined
        );
      } else {
        for (const item of items) {
          const ok = await markChequeDeposited(item.id, depositedAt, Number(item.amount || 0));
          if (!ok) allOk = false;
        }
      }
      if (allOk) {
        onSuccess?.();
        onClose();
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <ModalFrame
      onClose={onClose}
      dismissible={!isSubmitting}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className="rounded-2xl border shadow-2xl max-h-[calc(100dvh-1.5rem)] max-w-md w-full overflow-hidden flex flex-col motion-modal transition-all duration-200"
        style={{
          background: 'var(--surface)',
          borderColor: isPartialPayment
            ? 'color-mix(in srgb, #f59e0b 40%, var(--border))'
            : 'color-mix(in srgb, #10b981 36%, var(--border))',
          boxShadow: isPartialPayment
            ? '0 20px 50px rgba(0, 0, 0, 0.48), 0 0 28px rgba(245, 158, 11, 0.14)'
            : '0 20px 50px rgba(0, 0, 0, 0.48), 0 0 28px rgba(16, 185, 129, 0.14)',
          color: 'var(--foreground)',
        }}
      >
        {/* Compact Header */}
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            background: isPartialPayment
              ? 'color-mix(in srgb, #f59e0b 11%, var(--surface))'
              : 'color-mix(in srgb, #10b981 11%, var(--surface))',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${
                isPartialPayment
                  ? 'bg-amber-500/15 border-amber-500/35 text-amber-500'
                  : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-500'
              }`}
            >
              {isPartialPayment ? (
                <CalendarClock className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight break-words">
                {isBatch
                  ? `Deposit ${items.length} Selected Cheques`
                  : isPartialPayment
                  ? 'Record Partial Cheque Payment'
                  : 'Confirm Bank Deposit'}
              </h2>
              <p className="text-[11px] leading-snug" style={{ color: 'var(--text-muted)' }}>
                {isPartialPayment
                  ? 'Record partial amount & schedule follow-up date for remaining balance'
                  : 'Enter full or partial cheque amount & bank presentation date'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Body */}
        <form onSubmit={handleConfirm} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3.5 sm:p-4 space-y-3 text-xs">
          {/* Compact 2-Column Summary Box */}
          <div
            className="p-3 rounded-xl border space-y-2"
            style={{
              background: 'var(--surface-muted)',
              borderColor: 'var(--border)',
            }}
          >
            {isBatch ? (
              <>
                <div className="flex justify-between items-center text-xs">
                  <span style={{ color: 'var(--text-muted)' }}>Selected ({items.length}) Total:</span>
                  <MoneyDisplay amount={totalAmount} size="sm" amountClassName="font-bold text-sm" />
                </div>
                <div className="max-h-24 overflow-y-auto space-y-1 pt-1.5 border-t" style={{ borderColor: 'var(--border)' }}>
                  {items.map((item) => {
                    const code = getDisplayLoanCode(item.loanCodeNo, item.customerCodeNo);
                    return (
                      <div key={item.id} className="flex items-start justify-between gap-2 text-[11px]">
                        <span className="font-medium break-words">
                          {item.chequeNumber ? `#${item.chequeNumber}` : 'Missing #'} · {item.customerName}
                          {code ? ` (${code}` : ''}
                          {item.seqNo ? `${code ? ' · ' : ' ('}EMI #${item.seqNo})` : code ? ')' : ''}
                        </span>
                        <span className="font-bold shrink-0">₹{Number(item.amount || 0).toLocaleString('en-IN')}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px]">
                <div>
                  <span className="block text-[10px] uppercase tracking-wider opacity-65">Cheque No.</span>
                  <span className="font-mono font-bold text-xs">
                    {single.chequeNumber ? `#${single.chequeNumber}` : 'Missing Chq #'}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-wider opacity-65">
                    {previouslyPaid > 0 ? 'Remaining Balance' : 'Loan EMI Amount'}
                  </span>
                  <MoneyDisplay amount={single.amount} size="sm" amountClassName="font-bold text-xs inline-block" />
                  {previouslyPaid > 0 && single.emiAmount != null && (
                    <span className="block text-[9.5px] opacity-70">
                      ₹{previouslyPaid.toLocaleString('en-IN')} paid of ₹{Number(single.emiAmount).toLocaleString('en-IN')}
                    </span>
                  )}
                </div>
                <div>
                  <span className="block text-[10px] uppercase tracking-wider opacity-65">Borrower / Code</span>
                  <span className="font-bold break-words block leading-snug">
                    {single.customerName}
                    {singleCode ? ` · ${singleCode}` : ''}
                    {single.seqNo ? ` (EMI #${single.seqNo})` : ''}
                  </span>
                </div>
                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-wider opacity-65">Planned Date</span>
                  <span className="font-semibold">
                    {single.depositDate ? formatDisplayDate(single.depositDate) : '—'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {missingChequeItems.length > 0 && (
            <div className="rounded-xl border border-rose-500/45 bg-rose-500/10 px-3 py-2 text-[11px] font-semibold text-rose-500 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                {missingChequeItems.length === 1
                  ? 'Cheque number is missing on this EMI. Click Edit to enter it first.'
                  : `${missingChequeItems.length} selected EMIs are missing cheque numbers. Enter them first.`}
              </span>
            </div>
          )}

          {/* Clean Theme-Matched Confirmed Amount Input */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label className="font-bold text-[10.5px] uppercase tracking-wider opacity-85">
                Confirmed Bank Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-colors ${
                  isFullMatch
                    ? 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30'
                    : isPartialPayment
                    ? 'bg-amber-500/15 text-amber-500 border-amber-500/35'
                    : 'bg-rose-500/15 text-rose-500 border-rose-500/30'
                }`}
              >
                {isFullMatch
                  ? previouslyPaid > 0
                    ? 'Clears Remaining Balance'
                    : 'Matches Exact EMI'
                  : isPartialPayment
                  ? `Partial · ₹${remainingAfterPayment.toLocaleString('en-IN')} Left`
                  : isExceeding
                  ? `Max: ₹${expectedAmountRounded.toLocaleString('en-IN')}`
                  : `Due: ₹${expectedAmountRounded.toLocaleString('en-IN')}`}
              </span>
            </div>
            <div
              className="flex items-center h-9 rounded-xl border px-3 transition-all focus-within:ring-2 focus-within:ring-emerald-500/25"
              style={{
                background: 'var(--surface-muted)',
                borderColor: amountBorderColor,
              }}
            >
              <span className="font-bold text-xs opacity-70 mr-1.5 select-none">₹</span>
              <input
                type="text"
                inputMode="numeric"
                value={amountText}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9]/g, '');
                  if (!cleaned) {
                    setAmountText('');
                  } else {
                    setAmountText(formatIndianCommas(Number(cleaned)));
                  }
                }}
                placeholder={`Enter ₹${expectedAmountRounded.toLocaleString('en-IN')}`}
                className="w-full bg-transparent text-xs font-mono font-bold focus:outline-none tabular-nums"
                style={{ color: 'var(--foreground)' }}
              />
            </div>
            {confirmedAmount > 0 && (
              <p className="text-[10px] text-[#C5A059] font-semibold mt-1">
                {numberToIndianWords(confirmedAmount)}
              </p>
            )}
            {isExceeding && (
              <p className="text-[10.5px] text-rose-500 font-semibold mt-0.5">
                Cannot exceed remaining cheque balance of ₹{expectedAmountRounded.toLocaleString('en-IN')}.
              </p>
            )}
            {confirmedAmount <= 0 && (
              <p className="text-[10.5px] text-rose-500 font-semibold mt-0.5">
                Enter an amount greater than ₹0 (up to ₹{expectedAmountRounded.toLocaleString('en-IN')}).
              </p>
            )}
            {isBatch && !isExceeding && confirmedAmount > 0 && !isFullMatch && (
              <p className="text-[10.5px] text-rose-500 font-semibold mt-0.5">
                Batch deposit requires exact selected total ₹{expectedAmountRounded.toLocaleString('en-IN')}. Use single-cheque Deposit for partial payments.
              </p>
            )}
            {isPartialPayment && (
              <p className="text-[10.5px] text-amber-500 font-semibold mt-0.5">
                Partial payment of ₹{confirmedAmount.toLocaleString('en-IN')} will be recorded; remaining ₹
                {remainingAfterPayment.toLocaleString('en-IN')} stays Pending for follow-up.
              </p>
            )}
          </div>

          {/* Full-Width Bank Deposit Date Picker */}
          <div>
            <label className="block font-bold text-[10.5px] uppercase tracking-wider opacity-85 mb-1">
              Actual Bank Deposit Date <span className="text-rose-500">*</span>
            </label>
            <DatePicker
              value={depositedAt}
              onChange={(d) => setDepositedAt(d)}
              theme={theme}
              placeholder="Select date deposited in bank"
              className="w-full"
              buttonClassName="w-full h-9 !bg-[var(--surface-muted)] !border-[var(--border-strong)] hover:!border-emerald-500/60"
            />
            {isAmountValid && !isPartialPayment && (
              <span className="text-[10px] mt-1 block" style={{ color: 'var(--text-muted)' }}>
                Marks {isBatch ? 'selected cheques' : 'this cheque'} Deposited and clears the linked Loan EMI.
              </span>
            )}
          </div>

          {/* Dynamic Follow-Up Date (Mandatory whenever payment is partial) */}
          {isPartialPayment && (
            <div
              className="p-3 rounded-xl border space-y-1.5 animate-in fade-in duration-150"
              style={{
                background: 'color-mix(in srgb, #f59e0b 9%, var(--surface))',
                borderColor: hasFollowUpDate
                  ? 'rgba(245, 158, 11, 0.45)'
                  : 'rgba(244, 63, 94, 0.55)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="font-bold text-[10.5px] uppercase tracking-wider text-amber-600 dark:text-amber-400">
                  Follow-Up Date for Remaining ₹{remainingAfterPayment.toLocaleString('en-IN')}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                {!hasFollowUpDate && (
                  <span className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30">
                    Required
                  </span>
                )}
              </div>
              <DatePicker
                value={followUpDate}
                onChange={(d) => setFollowUpDate(d)}
                theme={theme}
                placeholder="Select follow-up date for balance"
                className="w-full"
                buttonClassName="w-full h-9 !bg-[var(--surface-muted)] !border-[var(--border-strong)] hover:!border-amber-500/60"
              />
              <span className="text-[10px] block" style={{ color: 'var(--text-muted)' }}>
                Saved on this loan EMI schedule so the remaining ₹{remainingAfterPayment.toLocaleString('en-IN')} is tracked until cleared.
              </span>
            </div>
          )}

          {/* Confirmed By Strip */}
          <div
            className="rounded-xl border px-3 py-2 flex items-center gap-2"
            style={{
              background: isPartialPayment
                ? 'color-mix(in srgb, #f59e0b 8%, var(--surface))'
                : 'color-mix(in srgb, #10b981 8%, var(--surface))',
              borderColor: isPartialPayment
                ? 'color-mix(in srgb, #f59e0b 28%, var(--border))'
                : 'color-mix(in srgb, #10b981 28%, var(--border))',
            }}
          >
            <User className={`w-3.5 h-3.5 shrink-0 ${isPartialPayment ? 'text-amber-500' : 'text-emerald-500'}`} />
            <div className="min-w-0 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span
                className={`font-bold uppercase tracking-wider text-[10px] shrink-0 ${
                  isPartialPayment
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                Confirmed by:
              </span>
              <span className="font-semibold break-words">{currentActor.name}</span>
            </div>
          </div>

          {/* Compact Footer */}
          <div className="pt-2.5 flex items-center justify-end gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors btn-press"
              style={{ color: 'var(--text-muted)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canConfirm}
              className={`px-4 py-1.5 rounded-lg text-white font-bold cursor-pointer transition-all shadow-sm hover:shadow-md flex items-center gap-1.5 btn-press disabled:opacity-45 disabled:cursor-not-allowed ${
                isPartialPayment
                  ? 'bg-amber-600 hover:bg-amber-500'
                  : 'bg-emerald-600 hover:bg-emerald-500'
              }`}
            >
              {isPartialPayment ? (
                <CalendarClock className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {isSubmitting
                  ? 'Updating Loan...'
                  : isBatch
                  ? `Deposit ${items.length} Cheques`
                  : isPartialPayment
                  ? 'Record Partial Payment'
                  : 'Confirm Deposit'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
};
