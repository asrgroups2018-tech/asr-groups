'use client';

import React, { useState } from 'react';
import { Cheque } from '@/lib/types';
import { useApp } from '@/lib/store';
import { useTheme } from '@/components/providers/ThemeProvider';
import { ModalFrame } from '@/components/ui/ModalFrame';
import { DatePicker } from '@/components/ui/DatePicker';
import { MoneyDisplay } from '@/components/ui/MoneyDisplay';
import { CompanySplitBadge } from '@/components/ui/CompanySplitBadge';
import { getDisplayLoanCode } from '@/lib/utils/exportChequesRegister';
import { Edit3, Landmark, Save, X } from 'lucide-react';

interface EditChequeDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
  cheque: Cheque | null;
}

export const EditChequeDetailsModal: React.FC<EditChequeDetailsModalProps> = ({
  isOpen,
  onClose,
  cheque,
}) => {
  const { updateChequeDetails } = useApp();
  const { theme } = useTheme();

  const [chequeNumber, setChequeNumber] = useState<string>(cheque?.chequeNumber || '');
  const [depositDate, setDepositDate] = useState<string>(cheque?.depositDate || cheque?.dueDate || '');
  const [isSaving, setIsSaving] = useState(false);

  if (!isOpen || !cheque) return null;

  const trimmedChq = chequeNumber.trim();
  const displayCode = getDisplayLoanCode(cheque.loanCodeNo, cheque.customerCodeNo);
  const canSave = !isSaving && Boolean(trimmedChq) && Boolean(depositDate.trim());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    try {
      const updated = await updateChequeDetails(cheque.id, {
        chequeNumber: trimmedChq,
        depositDate: depositDate.trim(),
      });
      if (updated) {
        onClose();
      }
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <ModalFrame
      onClose={onClose}
      dismissible={!isSaving}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        className="rounded-2xl border shadow-2xl max-h-[calc(100dvh-1.5rem)] max-w-md w-full overflow-hidden flex flex-col motion-modal transition-all duration-200"
        style={{
          background: 'var(--surface)',
          borderColor: 'color-mix(in srgb, var(--gold-primary) 45%, var(--border))',
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.48), 0 0 28px rgba(197, 160, 89, 0.14)',
          color: 'var(--foreground)',
        }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0"
          style={{
            background: 'linear-gradient(90deg, rgba(112, 26, 53, 0.14) 0%, rgba(197, 160, 89, 0.12) 100%)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#C5A059]/18 border border-[#C5A059]/40 text-[#C5A059] flex items-center justify-center shrink-0 shadow-2xs">
              <Edit3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-bold leading-tight break-words">
                {cheque.chequeNumber ? `Edit Cheque #${cheque.chequeNumber}` : 'Enter Cheque Number'}
              </h2>
              <p className="text-[11px] break-words font-mono opacity-80 leading-snug">
                {cheque.customerName}
                {displayCode ? ` · ${displayCode}` : ''}
                {cheque.seqNo ? ` · EMI #${cheque.seqNo}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Close edit cheque dialog"
            className="p-1.5 rounded-lg hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-3 text-xs">
          {/* Compact Summary Strip */}
          <div
            className="px-3 py-2.5 rounded-xl border space-y-2 transition-colors hover:border-[#C5A059]/45"
            style={{
              background: 'var(--surface-muted)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="flex justify-between items-center gap-2">
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                EMI Cheque Amount
              </span>
              <MoneyDisplay amount={cheque.amount} size="sm" amountClassName="font-bold text-sm" />
            </div>

            {cheque.loanSplits && cheque.loanSplits.length > 0 && (
              <div className="flex items-center justify-between gap-2 pt-2 border-t flex-wrap" style={{ borderColor: 'var(--border)' }}>
                <span className="text-[11px] shrink-0" style={{ color: 'var(--text-muted)' }}>
                  Split
                </span>
                <div className="flex items-center justify-end gap-1.5 flex-wrap">
                  {cheque.loanSplits.map((sp, idx) => (
                    <CompanySplitBadge
                      key={sp.id || `${sp.companyCode}-${idx}`}
                      split={{
                        ...sp,
                        splitAmount:
                          cheque.companySplits?.[sp.companyCode] ??
                          Math.round((Number(cheque.amount || 0) * Number(sp.splitPercent || 0)) / 100),
                      }}
                      size="xs"
                    />
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 2-Column Aligned Input Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold uppercase tracking-wider text-[10px] mb-1 opacity-85">
                Cheque Number <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Landmark
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--gold-primary)' }}
                />
                <input
                  type="text"
                  autoFocus
                  value={chequeNumber}
                  onChange={(e) => setChequeNumber(e.target.value)}
                  placeholder="e.g. 458901"
                  className="w-full h-9 rounded-xl pl-8 pr-3 text-xs font-mono font-bold border focus:outline-none focus:ring-2 focus:ring-[#C5A059]/40 transition-all"
                  style={{
                    background: 'var(--surface-muted)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--foreground)',
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block font-bold uppercase tracking-wider text-[10px] mb-1 opacity-85">
                Deposit Date <span className="text-rose-500">*</span>
              </label>
              <DatePicker
                value={depositDate}
                onChange={(val) => setDepositDate(val)}
                theme={theme}
                placeholder="Select deposit date"
                className="w-full"
                buttonClassName="w-full h-9 !bg-[var(--surface-muted)] !border-[var(--border-strong)] hover:!border-[#C5A059]/60"
              />
            </div>
          </div>

          <p className="text-[10.5px] leading-snug" style={{ color: 'var(--text-muted)' }}>
            Saves directly to this Loan EMI &amp; Cheques Register in the database.
          </p>

          {/* Compact Footer */}
          <div className="pt-2.5 flex items-center justify-end gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors btn-press"
              style={{ color: 'var(--text-muted)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSave}
              className="px-4 py-1.5 rounded-lg bg-[#701A35] hover:bg-[#5C142B] text-[#EED8A1] border border-[#C5A059]/45 font-bold cursor-pointer transition-all shadow-sm hover:shadow-md flex items-center gap-1.5 btn-press disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{isSaving ? 'Saving...' : 'Save Cheque'}</span>
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
};
