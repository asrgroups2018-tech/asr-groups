'use client';

import { ModalFrame } from '@/components/ui/ModalFrame';

import React, { useState, useEffect } from 'react';
import { AlertTriangle, Trash2, X, AlertCircle, Info, Loader2 } from 'lucide-react';
import { MoneyDisplay } from './MoneyDisplay';
import css from './ConfirmModal.module.css';

export interface ConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title?: string;
  message?: React.ReactNode;
  itemName?: string;
  itemCode?: string;
  itemAmount?: number;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'warning' | 'info';
  isLoading?: boolean;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title = 'Confirm Deletion',
  message,
  itemName,
  itemCode,
  itemAmount,
  confirmText = 'Delete',
  cancelText = 'Cancel',
  variant = 'danger',
  isLoading: externalLoading = false,
}) => {
  const [internalLoading, setInternalLoading] = useState(false);

  // Close on ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen && !internalLoading && !externalLoading) {
        onClose();
      }
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, internalLoading, externalLoading]);

  if (!isOpen) return null;

  const isLoading = externalLoading || internalLoading;

  const handleConfirm = async () => {
    try {
      setInternalLoading(true);
      await onConfirm();
    } catch (err) {
      console.error('ConfirmModal action error:', err);
    } finally {
      setInternalLoading(false);
    }
  };

  const getVariantStyles = () => {
    switch (variant) {
      case 'danger':
        return {
          iconBg: css.iconBadgeDanger,
          icon: <Trash2 className="w-4 h-4 sm:w-5 sm:h-5" />,
          confirmBtn: css.dangerConfirmBtn,
          headerBg: css.headerDanger,
        };
      case 'warning':
        return {
          iconBg: css.iconBadgeWarning,
          icon: <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />,
          confirmBtn: 'bg-[#701A35] hover:bg-[#5C142B] text-white shadow-[#701A35]/20',
          headerBg: css.headerWarning,
        };
      case 'info':
      default:
        return {
          iconBg: css.iconBadgeInfo,
          icon: <Info className="w-4 h-4 sm:w-5 sm:h-5" />,
          confirmBtn: 'bg-[#701A35] hover:bg-[#5C142B] text-white shadow-[#701A35]/20',
          headerBg: css.headerInfo,
        };
    }
  };

  const styles = getVariantStyles();

  return (
    <ModalFrame onClose={onClose} dismissible={!(isLoading)}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isLoading) {
          onClose();
        }
      }}
    >
      <div className={`${css.confirmDialog} rounded-2xl max-w-md w-full overflow-hidden motion-modal animate-in zoom-in-95 duration-150`}>
        {/* Header */}
        <div className={`px-4 py-3.5 sm:px-5 sm:py-4 ${css.dialogHeader} ${styles.headerBg} flex items-center justify-between gap-3`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${styles.iconBg}`}>
              {styles.icon}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 font-serif truncate">
                {title}
              </h3>
              <p className="text-[11px] text-slate-500 font-mono">
                Action confirmation
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close confirmation dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 space-y-3.5 sm:space-y-4">
          {message ? (
            <div className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {message}
            </div>
          ) : (
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              Are you sure you want to delete this record? This action is permanent and cannot be undone.
            </p>
          )}

          {/* Item details callout if provided */}
          {(itemName || itemCode || itemAmount !== undefined) && (
            <div className={`${css.summaryBox} p-3.5 rounded-xl flex items-center justify-between gap-3`}>
              <div className="min-w-0 flex-1">
                {itemName && (
                  <div className="text-xs sm:text-sm font-bold text-slate-900 truncate" title={itemName}>
                    {itemName}
                  </div>
                )}
                {itemCode && (
                  <div className="text-[11px] font-mono font-semibold text-[#701A35] mt-0.5 break-words">
                    ID: {itemCode}
                  </div>
                )}
              </div>
              {itemAmount !== undefined && (
                <div className="text-right shrink-0 pl-2">
                  <span className="text-[10px] text-slate-400 font-mono block uppercase tracking-wider">Amount</span>
                  <MoneyDisplay amount={itemAmount} size="sm" amountClassName="font-extrabold text-slate-900 tabular-nums" />
                </div>
              )}
            </div>
          )}

          <div className={`${css.warningBanner} p-3 rounded-xl text-[11px] sm:text-xs flex items-start gap-2.5`}>
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 opacity-90" />
            <span className="leading-snug">
              All associated payment schedules, installments, and split logs will be permanently deleted from the cloud database.
            </span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className={`px-4 py-3.5 sm:px-5 ${css.dialogFooter} grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5`}>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            className={`${css.cancelBtn} px-4 py-2 text-xs font-bold rounded-xl shadow-2xs transition-all cursor-pointer disabled:opacity-50 btn-press text-center justify-center`}
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isLoading}
            className={`px-4 py-2 ${styles.confirmBtn} text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50 btn-press`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Deleting...</span>
              </>
            ) : (
              <>
                <Trash2 className="w-3.5 h-3.5" />
                <span>{confirmText}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
};
