'use client';

import React, { useState } from 'react';
import { Building2, ShieldCheck, ExternalLink, Percent, IndianRupee } from 'lucide-react';
import { useTheme } from '@/components/providers/ThemeProvider';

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

export const CompanySplitBadge = React.memo<CompanySplitBadgeProps>(({
  split,
  size = 'sm',
}) => {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const [isHovered, setIsHovered] = useState(false);
  const [dynamicPos, setDynamicPos] = useState<'top' | 'bottom'>('top');
  const [dynamicAlign, setDynamicAlign] = useState<'left' | 'right' | 'center'>('center');

  const isOutside = Boolean(split.isOutsideParty);
  const displayName = split.companyName || split.companyCode;
  const percent = Number(split.splitPercent) || 0;
  const formattedPercent = percent.toFixed(2);
  const amount = Number(split.splitAmount) || 0;

  const sizeClasses = {
    xs: 'px-1.5 py-0.5 text-[9px]',
    sm: 'px-2 py-0.5 text-[10px]',
    md: 'px-2.5 py-1 text-xs',
  }[size];

  const handleMouseEnter = (e: React.MouseEvent<HTMLDivElement>) => {
    setIsHovered(true);
    if (typeof window === 'undefined') return;

    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const windowWidth = window.innerWidth;
    const rightSpace = windowWidth - rect.right;
    const leftSpace = rect.left;

    // Check closest table, card, or scroll container
    const tableContainer = el.closest('table, .overflow-x-auto, [class*="overflow"]');
    if (tableContainer) {
      const parentRect = tableContainer.getBoundingClientRect();
      const spaceAbove = rect.top - parentRect.top;
      // If less than 150px space above inside container -> Open downwards
      if (spaceAbove < 150) {
        setDynamicPos('bottom');
      } else {
        setDynamicPos('top');
      }
    } else {
      if (rect.top < 180) {
        setDynamicPos('bottom');
      } else {
        setDynamicPos('top');
      }
    }

    // Horizontal check
    if (rightSpace < 160) {
      setDynamicAlign('right');
    } else if (leftSpace < 160) {
      setDynamicAlign('left');
    } else {
      setDynamicAlign('center');
    }
  };

  const isTop = dynamicPos === 'top';

  const alignClasses: Record<string, string> = {
    left: 'left-0',
    right: 'right-0',
    center: 'left-1/2 -translate-x-1/2',
  };

  const notchClasses: Record<string, string> = {
    left: 'left-5',
    right: 'right-5',
    center: 'left-1/2 -translate-x-1/2',
  };

  return (
    <div
      className="relative inline-block"
      onMouseEnter={handleMouseEnter}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={(e) => handleMouseEnter(e as any)}
      onBlur={() => setIsHovered(false)}
    >
      {/* Interactive Trigger Badge */}
      <div
        className={`inline-flex items-center gap-1 font-mono font-bold rounded-md border transition-all duration-150 cursor-pointer select-none ${sizeClasses} ${
          isOutside
            ? 'bg-amber-100/90 text-amber-950 border-amber-300 hover:bg-amber-200 hover:border-amber-500 shadow-2xs'
            : 'bg-[#701A35]/12 text-[#701A35] border-[#701A35]/30 hover:bg-[#701A35]/20 hover:border-[#701A35] shadow-2xs'
        }`}
      >
        <span className="tracking-tight">{split.companyCode}</span>
        {percent > 0 && (
          <span
            className={`font-semibold opacity-95 ${
              isOutside ? 'text-amber-800' : 'text-[#701A35]'
            }`}
          >
            {formattedPercent}%
          </span>
        )}
      </div>

      {/* Modern Popover / Tooltip with rich UI/UX */}
      {isHovered && (
        <div
          role="tooltip"
          className={`absolute ${alignClasses[dynamicAlign]} ${
            isTop ? 'bottom-full mb-2.5' : 'top-full mt-2.5'
          } z-[100] w-64 pointer-events-none animate-in fade-in zoom-in-95 duration-150`}
        >
          <div
            className={`relative rounded-xl p-3.5 border backdrop-blur-md ${
              isDark
                ? 'bg-[#180B14] text-white border-[#C5A059]/50 shadow-2xl shadow-black/80'
                : 'bg-white text-slate-900 border-[#C5A059]/60 shadow-[0_14px_34px_rgba(15,23,42,0.16)]'
            }`}
          >
            {/* Header: Company Code & Entity Tag */}
            <div
              className={`flex items-center justify-between gap-2 pb-2 border-b ${
                isDark ? 'border-white/10' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <span
                  className={`w-5 h-5 rounded-md border flex items-center justify-center font-mono font-bold text-[10px] ${
                    isDark
                      ? 'bg-[#C5A059]/20 text-[#EED8A1] border-[#C5A059]/30'
                      : 'bg-[#FAF4E8] text-[#701A35] border-[#C5A059]/45'
                  }`}
                >
                  {split.companyCode.slice(0, 2)}
                </span>
                <span
                  className={`text-xs font-bold font-serif truncate max-w-[120px] ${
                    isDark ? 'text-slate-100' : 'text-slate-900'
                  }`}
                >
                  {displayName}
                </span>
              </div>

              <span
                className={`text-[9px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${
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

            {/* Financial Metrics Breakdown */}
            <div className="pt-2.5 space-y-2">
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

              {/* Progress Bar for Allocation (inline gradient avoids dark-mode bg-gradient override) */}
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
                  className={`font-mono font-bold text-xs block cursor-help ${
                    isDark ? 'text-[#EED8A1]' : 'text-[#701A35]'
                  }`}
                >
                  ₹{amount.toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {/* Pointer Triangle / Arrow */}
            <div
              className={`absolute ${notchClasses[dynamicAlign]} w-3 h-3 rotate-45 ${
                isDark
                  ? 'bg-[#180B14] border-[#C5A059]/50'
                  : 'bg-white border-[#C5A059]/60'
              } ${
                isTop
                  ? '-bottom-1.5 border-r border-b'
                  : '-top-1.5 border-l border-t'
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
});

CompanySplitBadge.displayName = 'CompanySplitBadge';
