'use client';

import React, { useEffect } from 'react';
import styles from './Toast.module.css';
import { useApp } from '@/lib/store';
import { CheckCircle2, AlertTriangle, XCircle, Bell, X } from 'lucide-react';

export const ToastContainer: React.FC = () => {
  const { toasts, removeToast } = useApp();

  useEffect(() => {
    const timers = toasts.map((toast) => window.setTimeout(() => removeToast(toast.id), 5000));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [toasts, removeToast]);

  if (toasts.length === 0) return null;

  const variantMap = {
    success: {
      icon: <CheckCircle2 className="w-4 h-4" />,
      cardClass: styles.toastSuccess,
      badgeClass: styles.iconBadgeSuccess,
      progressClass: styles.progressSuccess,
    },
    warning: {
      icon: <AlertTriangle className="w-4 h-4" />,
      cardClass: styles.toastWarning,
      badgeClass: styles.iconBadgeWarning,
      progressClass: styles.progressWarning,
    },
    error: {
      icon: <XCircle className="w-4 h-4" />,
      cardClass: styles.toastError,
      badgeClass: styles.iconBadgeError,
      progressClass: styles.progressError,
    },
    info: {
      icon: <Bell className="w-4 h-4" />,
      cardClass: styles.toastInfo,
      badgeClass: styles.iconBadgeInfo,
      progressClass: styles.progressInfo,
    },
  };

  return (
    <div
      aria-live="polite"
      aria-atomic="false"
      className="fixed top-16 right-3 left-3 sm:left-auto sm:top-5 sm:right-5 z-[1300] flex flex-col gap-2 sm:w-[348px] sm:max-w-[calc(100vw-2.5rem)] pointer-events-none"
    >
      {toasts.map((toast) => {
        const variant = variantMap[toast.type] || variantMap.info;

        return (
          <div
            key={toast.id}
            role="status"
            className={`${styles.toastCard} ${variant.cardClass} pointer-events-auto flex items-center gap-3`}
          >
            <div
              className={`${variant.badgeClass} flex h-8 w-8 shrink-0 items-center justify-center rounded-xl`}
            >
              {variant.icon}
            </div>

            <div className="flex-1 min-w-0">
              <h4 className={`${styles.toastTitle} text-xs sm:text-[13px] font-bold leading-tight tracking-tight`}>
                {toast.title}
              </h4>
              {toast.description && (
                <p className={`${styles.toastDesc} text-[11px] mt-0.5 leading-snug`}>
                  {toast.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => removeToast(toast.id)}
              aria-label="Dismiss notification"
              className={`${styles.toastDismiss} inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg cursor-pointer`}
            >
              <X className="w-3.5 h-3.5" />
            </button>

            <span className={`${styles.toastProgressBar} ${variant.progressClass}`} aria-hidden="true" />
          </div>
        );
      })}
    </div>
  );
};
