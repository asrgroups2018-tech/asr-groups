'use client';

import React, { useState, useRef, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import styles from './DateRangePicker.module.css';
import { ModalFrame } from './ModalFrame';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Calendar,
  ArrowRight,
  Layers,
  Check,
  X,
} from 'lucide-react';

export interface DateRangeValue {
  startDate: string | null; // 'YYYY-MM-DD'
  endDate: string | null;   // 'YYYY-MM-DD'
  presetLabel?: string;
}

interface DateRangePickerProps {
  value: DateRangeValue;
  onChange: (val: DateRangeValue) => void;
  className?: string;
  label?: string;
  isOpenControlled?: boolean;
  onOpenChange?: (open: boolean) => void;
}

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const FULL_MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

function formatDateForDisplay(dateStr: string | null): string {
  if (!dateStr) return '';
  const d = parseDateValue(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const month = MONTH_NAMES[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();
  return `${month} ${day}, ${year}`;
}

function parseDateValue(value: string): Date {
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (isoMatch) {
    return new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const numericMatch = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(value.trim());
  if (numericMatch) {
    return new Date(Number(numericMatch[3]), Number(numericMatch[2]) - 1, Number(numericMatch[1]));
  }
  return new Date(value);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCurrentMonthRange(): { start: Date; end: Date; startIso: string; endIso: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  return {
    start,
    end,
    startIso: toIsoDate(start),
    endIso: toIsoDate(end),
  };
}

export const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  className = '',
  label = 'Date Range',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // Tab mode: 'presets' | 'calendar' | 'month-year'
  const [activeTab, setActiveTab] = useState<'presets' | 'calendar' | 'month-year'>('presets');
  const [activeSegment, setActiveSegment] = useState<'start' | 'end'>('start');

  // Working calendar view anchor date
  const [calendarAnchor, setCalendarAnchor] = useState<Date>(() => {
    if (value.startDate) return parseDateValue(value.startDate);
    return new Date();
  });

  // Internal working dates while popover is open
  const [tempStart, setTempStart] = useState<Date>(() => {
    if (value.startDate) return parseDateValue(value.startDate);
    return getCurrentMonthRange().start;
  });
  const [tempEnd, setTempEnd] = useState<Date>(() => {
    if (value.endDate) return parseDateValue(value.endDate);
    return getCurrentMonthRange().end;
  });
  const [activePreset, setActivePreset] = useState<string>(() => {
    if (!value.startDate && !value.endDate) return 'all';
    return value.presetLabel || 'custom';
  });

  const syncWorkingRangeFromValue = () => {
    const defaultRange = getCurrentMonthRange();
    const nextStart = value.startDate ? parseDateValue(value.startDate) : defaultRange.start;
    const nextEnd = value.endDate ? parseDateValue(value.endDate) : defaultRange.end;
    setTempStart(nextStart);
    setTempEnd(nextEnd);
    setCalendarAnchor(new Date(nextStart.getFullYear(), nextStart.getMonth(), 1));
    setActivePreset(!value.startDate && !value.endDate ? 'all' : value.presetLabel || 'custom');
  };

  // Click outside listener. The popover is portaled so it is not clipped by
  // table/card overflow or moved by nested scrolling containers.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (!containerRef.current?.contains(target) && !popoverRef.current?.contains(target)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handlePresetClick = (presetId: string) => {
    const now = new Date();
    let s = new Date(tempStart);
    let e = new Date(tempEnd);

    switch (presetId) {
      case 'all': {
        setActivePreset('all');
        return;
      }
      case 'today': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      }
      case 'yesterday': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        break;
      }
      case 'tomorrow': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
        break;
      }
      case 'last_7_days': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      }
      case 'next_7_days': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 6);
        break;
      }
      case 'last_30_days': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        break;
      }
      case 'next_30_days': {
        s = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        e = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 29);
        break;
      }
      case 'prev_month': {
        s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
        e = new Date(now.getFullYear(), now.getMonth(), 0);
        break;
      }
      case 'curr_month': {
        s = new Date(now.getFullYear(), now.getMonth(), 1);
        e = new Date(now.getFullYear(), now.getMonth() + 1, 0);
        break;
      }
      case 'custom': {
        setActiveTab('calendar');
        setActivePreset('custom');
        return;
      }
    }

    setTempStart(s);
    setTempEnd(e);
    setCalendarAnchor(new Date(s.getFullYear(), s.getMonth(), 1));
    setActivePreset(presetId);

  };

  const handleDaySelect = (dayDate: Date) => {
    let newStart = tempStart;
    let newEnd = tempEnd;

    if (activeSegment === 'start') {
      newStart = dayDate;
      // Start a new range from the selected day. The next click chooses its end.
      newEnd = dayDate;
      setTempStart(newStart);
      setTempEnd(newEnd);
      setActiveSegment('end');
    } else {
      if (dayDate < tempStart) {
        newStart = dayDate;
        newEnd = tempStart;
      } else {
        newEnd = dayDate;
      }
      setTempStart(newStart);
      setTempEnd(newEnd);
      setActiveSegment('start');
    }
    setActivePreset('custom');
  };

  const handleMonthYearSelect = (monthIdx: number, year: number) => {
    const s = new Date(year, monthIdx, 1);
    const e = new Date(year, monthIdx + 1, 0);
    setTempStart(s);
    setTempEnd(e);
    setCalendarAnchor(s);
    setActivePreset('custom');
    setActiveTab('calendar');
  };

  const handleClear = () => {
    setActivePreset('all');
    onChange({
      startDate: null,
      endDate: null,
      presetLabel: 'all',
    });
    setIsOpen(false);
  };

  const handleDone = () => {
    if (activePreset === 'all') {
      onChange({ startDate: null, endDate: null, presetLabel: 'all' });
    } else {
      const start = tempStart <= tempEnd ? tempStart : tempEnd;
      const end = tempStart <= tempEnd ? tempEnd : tempStart;
      onChange({
        startDate: toIsoDate(start),
        endDate: toIsoDate(end),
        presetLabel: activePreset,
      });
    }
    setIsOpen(false);
  };

  // Calendar calculations
  const currentYear = calendarAnchor.getFullYear();
  const currentMonthIdx = calendarAnchor.getMonth();
  const daysInMonth = new Date(currentYear, currentMonthIdx + 1, 0).getDate();
  const firstDayOfWeek = new Date(currentYear, currentMonthIdx, 1).getDay();

  // Range day count calculation
  const totalDaysSelected = useMemo(() => {
    if (activePreset === 'all') return null;
    const s = new Date(tempStart);
    const e = new Date(tempEnd);
    const diffTime = Math.abs(e.getTime() - s.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
    return diffDays;
  }, [activePreset, tempStart, tempEnd]);

  const yearsList = useMemo(() => {
    const list: number[] = [];
    const currentYear = new Date().getFullYear();
    const firstYear = currentYear - 6;
    const lastYear = currentYear + 6;
    for (let y = firstYear; y <= lastYear; y++) {
      list.push(y);
    }
    return list;
  }, []);

  const isAllDates = activePreset === 'all';

  const displayText = useMemo(() => {
    if (!value.startDate && !value.endDate) {
      return 'All Dates (No Filter)';
    }
    const startStr = formatDateForDisplay(value.startDate);
    const endStr = formatDateForDisplay(value.endDate);
    if (startStr === endStr) return startStr;
    return `${startStr} – ${endStr}`;
  }, [value.startDate, value.endDate]);

  return (
    <div className={`relative inline-block text-left ${className}`} ref={containerRef}>
      {/* Trigger Button */}
      <div className="flex flex-col w-full">
        {label && (
          <label className="text-[10px] font-bold uppercase tracking-wider text-slate-500 font-mono mb-1.5">
            {label}
          </label>
        )}
        <button
          type="button"
          onClick={() => {
            if (!isOpen) {
              syncWorkingRangeFromValue();
              setActiveTab('presets');
              setActiveSegment('start');
            }
            setIsOpen((open) => !open);
          }}
          className={`${styles.triggerBtn} flex h-9 w-full items-center justify-between gap-2.5 px-3 rounded-xl text-xs font-semibold cursor-pointer btn-press`}
        >
          <span className="truncate font-mono font-semibold">{displayText}</span>
          <div className="flex items-center gap-1.5 text-slate-400 shrink-0">
            <CalendarDays className="w-4 h-4 text-[#C5A059]" />
          </div>
        </button>
      </div>

      {/* Popover Modal (Symmetrical, Theme-Aware Enterprise Layout) */}
      {isOpen && typeof document !== 'undefined' && createPortal(
        <ModalFrame onClose={() => setIsOpen(false)}
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px] motion-popover"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <div
            ref={popoverRef}
            role="dialog"
            aria-modal="true"
            aria-label="Date range filter"
            className={`${styles.dateDialog} max-h-[calc(100dvh-2rem)] w-full max-w-[420px] rounded-2xl p-4 space-y-3.5 select-none`}
          >
          {/* Header */}
          <div className={`${styles.dialogHeader} flex items-center justify-between pb-3`}>
            <div className="flex items-center gap-2.5">
              <div className={`${styles.headerIcon} w-7 h-7 rounded-lg flex items-center justify-center`}>
                <Calendar className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-slate-900 font-serif">
                Date Range Filter
              </h3>
            </div>

            <div className="flex items-center gap-2">
              {(value.startDate || value.endDate) && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-xs text-rose-500 hover:text-rose-400 font-semibold cursor-pointer btn-press px-2 py-1 rounded-lg hover:bg-rose-500/10 transition-colors duration-120"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={handleDone}
                className={`${styles.doneBtn} px-3.5 py-1.5 text-xs font-bold rounded-lg cursor-pointer`}
              >
                Done
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close date range filter"
                title="Close"
                className={`${styles.closeBtn} inline-flex h-7 w-7 items-center justify-center rounded-lg cursor-pointer`}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Connected Range Display Card (From ➔ To) */}
          <div className={`${styles.rangePreviewBox} p-2 rounded-xl flex items-center justify-between gap-2 text-xs`}>
            {/* Start Date Box */}
            <button
              type="button"
              onClick={() => {
                setActiveSegment('start');
                setActiveTab('calendar');
              }}
              className={`${styles.rangeEndpoint} ${
                activeSegment === 'start' && activeTab === 'calendar' ? styles.rangeEndpointActive : ''
              } flex-1 px-2.5 py-2 rounded-lg text-left cursor-pointer`}
            >
              <span className="block text-[9px] uppercase tracking-wider font-bold text-slate-400 font-mono">
                From Date
              </span>
              <span className="block font-mono font-bold text-xs truncate mt-0.5">
                {isAllDates ? 'Earliest' : formatDateForDisplay(toIsoDate(tempStart))}
              </span>
            </button>

            <ArrowRight className="w-4 h-4 text-[#C5A059] shrink-0" />

            {/* End Date Box */}
            <button
              type="button"
              onClick={() => {
                setActiveSegment('end');
                setActiveTab('calendar');
              }}
              className={`${styles.rangeEndpoint} ${
                activeSegment === 'end' && activeTab === 'calendar' ? styles.rangeEndpointActive : ''
              } flex-1 px-2.5 py-2 rounded-lg text-left cursor-pointer`}
            >
              <span className="block text-[9px] uppercase tracking-wider font-bold text-slate-400 font-mono">
                To Date
              </span>
              <span className="block font-mono font-bold text-xs truncate mt-0.5">
                {isAllDates ? 'Latest' : formatDateForDisplay(toIsoDate(tempEnd))}
              </span>
            </button>
          </div>

          {/* Tab Switcher */}
          <div className={`${styles.tabBar} flex items-center p-1 rounded-xl text-xs font-semibold gap-1`}>
            <button
              type="button"
              onClick={() => setActiveTab('presets')}
              className={`${styles.tabBtn} ${
                activeTab === 'presets' ? styles.tabBtnActive : ''
              } flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5`}
            >
              <span>Presets</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('calendar')}
              className={`${styles.tabBtn} ${
                activeTab === 'calendar' ? styles.tabBtnActive : ''
              } flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Calendar</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('month-year')}
              className={`${styles.tabBtn} ${
                activeTab === 'month-year' ? styles.tabBtnActive : ''
              } flex-1 py-1.5 rounded-lg text-xs font-bold cursor-pointer flex items-center justify-center gap-1.5`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Month/Year</span>
            </button>
          </div>

          {/* ═══════════════════════════════════════════════════════════════════════
              TAB 1: SYMMETRICAL 2-COLUMN PRESETS GRID (5 vs 5 BALANCED ROWS)
             ═══════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'presets' && (
            <div className="space-y-3">
              {/* Primary Full Width Option: All Dates */}
              <button
                type="button"
                onClick={() => handlePresetClick('all')}
                className={`${isAllDates ? styles.presetBtnActive : styles.presetBtn} w-full p-2.5 rounded-xl text-left flex items-center justify-between cursor-pointer`}
              >
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold ${
                      isAllDates ? 'bg-white/20 text-[#EED8A1]' : 'bg-slate-200/70 text-slate-600'
                    }`}
                  >
                    ∞
                  </div>
                  <div>
                    <span className="text-xs font-bold block">All Dates (No Filter)</span>
                    <span className={`text-[10px] block ${isAllDates ? 'text-amber-200/90' : 'text-slate-500'}`}>
                      Show full lifetime database records
                    </span>
                  </div>
                </div>

                <div
                  className={`w-5 h-5 flex items-center justify-center transition-all duration-140 ${
                    isAllDates ? 'opacity-100 scale-100' : 'opacity-0 scale-75'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-[#EED8A1]" />
                </div>
              </button>

              {/* Symmetrical 2-Column Grid (5 left, 5 right) */}
              <div className="grid grid-cols-2 gap-2.5">
                {/* Column 1: Past & Current */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono block px-1">
                    Past &amp; Current
                  </span>

                  {[
                    { id: 'today', label: 'Today' },
                    { id: 'yesterday', label: 'Yesterday' },
                    { id: 'last_7_days', label: 'Last 7 Days' },
                    { id: 'last_30_days', label: 'Last 30 Days' },
                    { id: 'curr_month', label: 'Current Month' },
                  ].map((p) => {
                    const isSelected = activePreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePresetClick(p.id)}
                        className={`${isSelected ? styles.presetBtnActive : styles.presetBtn} w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between cursor-pointer`}
                      >
                        <span className="truncate">{p.label}</span>
                        <span
                          className={`w-4 h-4 shrink-0 flex items-center justify-center transition-all duration-140 ${
                            isSelected ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 text-[#EED8A1] stroke-[3]" />
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Column 2: Upcoming & Custom */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono block px-1">
                    Upcoming &amp; Custom
                  </span>

                  {[
                    { id: 'tomorrow', label: 'Tomorrow' },
                    { id: 'next_7_days', label: 'Next 7 Days' },
                    { id: 'next_30_days', label: 'Next 30 Days' },
                    { id: 'prev_month', label: 'Previous Month' },
                  ].map((p) => {
                    const isSelected = activePreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handlePresetClick(p.id)}
                        className={`${isSelected ? styles.presetBtnActive : styles.presetBtn} w-full px-3 py-2 rounded-xl text-xs font-medium flex items-center justify-between cursor-pointer`}
                      >
                        <span className="truncate">{p.label}</span>
                        <span
                          className={`w-4 h-4 shrink-0 flex items-center justify-center transition-all duration-140 ${
                            isSelected ? 'opacity-100 scale-100' : 'opacity-0 scale-75 pointer-events-none'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5 text-[#EED8A1] stroke-[3]" />
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('calendar');
                      setActivePreset('custom');
                    }}
                    className={`${styles.customPickerBtn} w-full px-3 py-2 rounded-xl text-xs font-bold flex items-center justify-between cursor-pointer`}
                  >
                    <span>Custom Picker</span>
                    <Calendar className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              TAB 2: INTERACTIVE CALENDAR WITH SMOOTH RANGE HIGHLIGHTING
             ═══════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'calendar' && (
            <div className="space-y-3">
              {/* Calendar Navigation Header */}
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={() => {
                    setCalendarAnchor(new Date(currentYear, currentMonthIdx - 1, 1));
                  }}
                  className={`${styles.closeBtn} p-1.5 rounded-lg cursor-pointer`}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <div className="text-center">
                  <span className="font-serif font-bold text-sm text-slate-900 block">
                    {FULL_MONTH_NAMES[currentMonthIdx]} {currentYear}
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    Selecting: <strong className="text-[#C5A059] font-bold">{activeSegment === 'start' ? 'Start Date' : 'End Date'}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCalendarAnchor(new Date(currentYear, currentMonthIdx + 1, 1));
                  }}
                  className={`${styles.closeBtn} p-1.5 rounded-lg cursor-pointer`}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* Calendar Grid */}
              <div className={`${styles.calendarGridCard} p-2.5 rounded-xl`}>
                {/* Day of Week Header */}
                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-slate-400 font-mono mb-1">
                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                    <span key={d} className="py-0.5">
                      {d}
                    </span>
                  ))}
                </div>

                {/* Day Cells */}
                <div className="grid grid-cols-7 gap-1 text-xs font-mono">
                  {Array.from({ length: firstDayOfWeek }).map((_, i) => (
                    <span key={`empty-${i}`} className="h-7 w-7" />
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const dayNum = i + 1;
                    const cellDate = new Date(currentYear, currentMonthIdx, dayNum);
                    const cellIso = toIsoDate(cellDate);
                    const startIso = toIsoDate(tempStart);
                    const endIso = toIsoDate(tempEnd);

                    const isStart = cellIso === startIso;
                    const isEnd = cellIso === endIso;
                    const isInRange = cellDate > tempStart && cellDate < tempEnd;

                    return (
                      <button
                        key={dayNum}
                        type="button"
                        onClick={() => handleDaySelect(cellDate)}
                        className={`h-7 w-7 mx-auto rounded-lg flex items-center justify-center font-bold text-xs cursor-pointer transition-all duration-120 ${
                          isStart || isEnd
                            ? 'bg-[#701A35] text-white scale-105 shadow-2xs font-bold'
                            : isInRange
                            ? 'bg-[#701A35]/20 text-[#701A35] font-semibold rounded-none'
                            : 'text-slate-700 hover:bg-amber-500/15 hover:scale-105'
                        }`}
                      >
                        {dayNum}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ═══════════════════════════════════════════════════════════════════════
              TAB 3: QUICK MONTH & YEAR JUMP MATRIX
             ═══════════════════════════════════════════════════════════════════════ */}
          {activeTab === 'month-year' && (
            <div className="space-y-3">
              {/* Year Chips */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono block mb-1.5">
                  Select Year
                </span>
                <div className="grid grid-cols-5 gap-1.5 text-xs font-mono">
                  {yearsList.map((y) => {
                    const isSelected = currentYear === y;
                    return (
                      <button
                        key={y}
                        type="button"
                        onClick={() => {
                          setCalendarAnchor(new Date(y, currentMonthIdx, 1));
                        }}
                        className={`${isSelected ? styles.presetBtnActive : styles.presetBtn} py-1.5 rounded-lg font-bold text-center cursor-pointer`}
                      >
                        {y}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Month Grid */}
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 font-mono block mb-1.5">
                  Select Month in {currentYear}
                </span>
                <div className="grid grid-cols-3 gap-1.5 text-xs font-sans">
                  {MONTH_NAMES.map((m, idx) => {
                    const isSelected = currentMonthIdx === idx;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleMonthYearSelect(idx, currentYear)}
                        className={`${isSelected ? styles.presetBtnActive : styles.presetBtn} py-2 rounded-xl font-bold text-center cursor-pointer`}
                      >
                        {FULL_MONTH_NAMES[idx]}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Footer Info Strip */}
          <div className={`${styles.dialogFooter} pt-2.5 flex items-center justify-between text-[11px] text-slate-500 font-mono`}>
            <span>
              {isAllDates
                ? 'All Dates Active'
                : totalDaysSelected
                ? `${totalDaysSelected} Days Selected`
                : 'Custom Selection'}
            </span>
            <span className="text-slate-400">Click Done to apply</span>
          </div>
          </div>
        </ModalFrame>,
        document.body
      )}
    </div>
  );
};
