'use client';

import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Percent, IndianRupee } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';
import { numberToWordsINR } from '@/lib/utils/formatCurrency';

export interface CompanySplitData {
  id?: string;
  companyId?: string;
  companyCode: string;
  companyName?: string;
  splitPercent: number;
  splitAmount: number;
  isOutsideParty?: boolean;
}

interface CompanySplitBadgeProps {
  split: CompanySplitData;
  size?: 'xs' | 'sm' | 'md';
}

interface PortalCoords {
  left: number;
  top: number;
  place: 'top' | 'bottom';
  notchLeft: number;
}

export const CompanySplitBadge = React.memo<CompanySplitBadgeProps>(({
  split,
  size = 'sm',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const triggerRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<PortalCoords | null>(null);

  const isOutside = Boolean(split.isOutsideParty);
  const displayName = split.companyName || split.companyCode;
  const percent = Number(split.splitPercent) || 0;
  const formattedPercent = percent.toFixed(2);
  const amount = Number(split.splitAmount) || 0;
  const amountWords = numberToWordsINR(amount);

  const sizeClasses = {
    xs: 'px-1.5 py-0.5 text-[9px]',
    sm: 'px-2 py-0.5 text-[10px]',
    md: 'px-2.5 py-1 text-xs',
  }[size];

  const openTooltip = () => {
    if (typeof window === 'undefined' || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipW = Math.min(296, window.innerWidth - 20);
    const margin = 10;
    const center = rect.left + rect.width / 2;
    const clampedLeft = Math.min(
      Math.max(margin, center - tooltipW / 2),
      window.innerWidth - tooltipW - margin
    );
    const place: 'top' | 'bottom' = rect.top > 185 ? 'top' : 'bottom';
    const top = place === 'top' ? rect.top - 10 : rect.bottom + 10;
    const notchLeft = Math.min(Math.max(16, center - clampedLeft), tooltipW - 16);
    setCoords({ left: clampedLeft, top, place, notchLeft });
  };

  const closeTooltip = () => {
    setCoords(null);
  };

  return (
    <div
      ref={triggerRef}
      className="relative inline-block"
      onMouseEnter={openTooltip}
      onMouseLeave={closeTooltip}
      onFocus={openTooltip}
      onBlur={closeTooltip}
      tabIndex={0}
    >
      {/* Interactive Trigger Badge with Glow */}
      <div
        className={`inline-flex items-center gap-1 font-mono font-bold rounded-md border transition-all duration-150 cursor-pointer select-none ${sizeClasses} ${
          isOutside
            ? isDark
              ? 'bg-amber-500/15 text-amber-200 border-amber-400/40 hover:bg-amber-500/25 hover:border-amber-300 hover:shadow-[0_0_12px_rgba(251,191,36,0.28)]'
              : 'bg-amber-100/90 text-amber-950 border-amber-300 hover:bg-amber-200 hover:border-amber-500 hover:shadow-[0_0_10px_rgba(245,158,11,0.24)]'
            : isDark
              ? 'bg-[#701A35]/35 text-[#EED8A1] border-[#C5A059]/40 hover:bg-[#701A35]/55 hover:border-[#EED8A1] hover:shadow-[0_0_12px_rgba(238,216,161,0.26)]'
              : 'bg-[#701A35]/10 text-[#701A35] border-[#701A35]/30 hover:bg-[#701A35]/18 hover:border-[#701A35] hover:shadow-[0_0_10px_rgba(112,26,53,0.2)]'
        }`}
      >
        <span className="tracking-tight">{split.companyCode}</span>
        {percent > 0 && (
          <span className="font-semibold opacity-90">{formattedPercent}%</span>
        )}
      </div>

      {/* Portal Popover so overflow containers/modals never clip hover cards */}
      {coords && typeof document !== 'undefined' &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: 'fixed',
              left: `${coords.left}px`,
              top: `${coords.top}px`,
              transform: coords.place === 'top' ? 'translateY(-100%)' : 'none',
              width: '296px',
              maxWidth: 'calc(100vw - 20px)',
              zIndex: 9999,
            }}
            className="pointer-events-none animate-in fade-in zoom-in-95 duration-150"
          >
            <div
              className={`relative rounded-xl p-3 border backdrop-blur-md ${
                isDark
                  ? 'bg-[#180B14]/98 text-white border-[#C5A059]/55 shadow-2xl shadow-black/80'
                  : 'bg-white/98 text-slate-900 border-[#C5A059]/65 shadow-[0_16px_36px_rgba(15,23,42,0.18)]'
              }`}
            >
              {/* Header */}
              <div
                className={`flex items-start justify-between gap-2 pb-1.5 border-b ${
                  isDark ? 'border-white/10' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start gap-1.5 min-w-0">
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center font-mono font-bold text-[10px] shrink-0 mt-0.5 ${
                      isDark
                        ? 'bg-[#C5A059]/20 text-[#EED8A1] border-[#C5A059]/35'
                        : 'bg-[#FAF4E8] text-[#701A35] border-[#C5A059]/45'
                    }`}
                  >
                    {split.companyCode.slice(0, 2)}
                  </span>
                  <span
                    className={`text-[11.5px] font-bold font-serif leading-tight break-words ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {displayName}
                  </span>
                </div>

                <span
                  className={`text-[8.5px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap ${
                    isOutside
                      ? isDark
                        ? 'bg-amber-950/80 text-amber-300 border-amber-500/40'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                      : isDark
                      ? 'bg-emerald-950/80 text-emerald-300 border-emerald-500/40'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {isOutside ? 'Outside Partner' : 'ASR GROUP'}
                </span>
              </div>

              {/* Financial Breakdown */}
              <div className="pt-2 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span
                    className={`text-[11px] flex items-center gap-1 ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <Percent className="w-3 h-3 text-[#C5A059]" />
                    Company Share
                  </span>
                  <span
                    className={`font-mono font-bold ${
                      isDark ? 'text-slate-100' : 'text-slate-900'
                    }`}
                  >
                    {formattedPercent}%
                  </span>
                </div>

                <div
                  className={`w-full h-2 rounded-full overflow-hidden border ${
                    isDark ? 'border-white/15' : 'border-slate-200'
                  }`}
                  style={{
                    backgroundColor: isDark
                      ? 'rgba(255, 255, 255, 0.14)'
                      : 'rgba(112, 26, 53, 0.10)',
                  }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.min(100, Math.max(0, percent))}%`,
                      background: isOutside
                        ? 'linear-gradient(90deg, #f59e0b 0%, #fcd34d 60%, #fef08a 100%)'
                        : isDark
                        ? 'linear-gradient(90deg, #c5a059 0%, #eed8a1 65%, #fef3c7 100%)'
                        : 'linear-gradient(90deg, #701a35 0%, #c5a059 75%, #e5c372 100%)',
                      boxShadow: isOutside
                        ? '0 0 10px rgba(252, 211, 77, 0.45)'
                        : isDark
                        ? '0 0 10px rgba(238, 216, 161, 0.5)'
                        : '0 0 8px rgba(197, 160, 89, 0.35)',
                    }}
                  />
                </div>

                <div className="flex items-center justify-between text-xs pt-0.5">
                  <span
                    className={`text-[11px] flex items-center gap-1 ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <IndianRupee
                      className={`w-3 h-3 ${
                        isDark ? 'text-emerald-400' : 'text-emerald-600'
                      }`}
                    />
                    Amount Funded
                  </span>
                  <span
                    className={`font-mono font-bold text-xs ${
                      isDark ? 'text-[#EED8A1]' : 'text-[#701A35]'
                    }`}
                  >
                    ₹{amount.toLocaleString('en-IN')}
                  </span>
                </div>

                {amountWords && (
                  <p
                    className={`text-[10px] leading-snug pt-1 border-t ${
                      isDark
                        ? 'text-slate-400 border-white/10'
                        : 'text-slate-500 border-slate-200'
                    }`}
                  >
                    {amountWords}
                  </p>
                )}
              </div>

              {/* Pointer Triangle */}
              <div
                style={{ left: `${coords.notchLeft}px`, transform: 'translateX(-50%) rotate(45deg)' }}
                className={`absolute w-3 h-3 ${
                  isDark
                    ? 'bg-[#180B14] border-[#C5A059]/55'
                    : 'bg-white border-[#C5A059]/65'
                } ${
                  coords.place === 'top'
                    ? '-bottom-1.5 border-r border-b'
                    : '-top-1.5 border-l border-t'
                }`}
              />
            </div>
          </div>,
          document.body
        )}
    </div>
  );
});

CompanySplitBadge.displayName = 'CompanySplitBadge';
