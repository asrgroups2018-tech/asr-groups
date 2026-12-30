'use client';

import React, { useEffect, useRef, useState } from 'react';
import { formatIndianCommas, parseFormattedNumber } from '@/lib/utils/numberToWords';

interface DraftNumberInputProps {
  value: number;
  onCommit: (value: number) => void;
  onEnter?: () => void;
  registerRef?: (element: HTMLInputElement | null) => void;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  readOnly?: boolean;
  commitOnChange?: boolean;
  showAmountWords?: boolean;
}

/** Edits locally and commits only when the user leaves the cell or presses Enter. */
export const DraftNumberInput = React.memo<DraftNumberInputProps>(({
  value,
  onCommit,
  onEnter,
  registerRef,
  placeholder,
  className = '',
  ariaLabel,
  readOnly = false,
  commitOnChange = false,
  showAmountWords = false,
}) => {
  const [draft, setDraft] = useState(() => (value > 0 ? formatIndianCommas(value) : ''));
  const isFocused = useRef(false);
  const isDirty = useRef(false);
  const committedValue = useRef(value);
  const currentNumericValue = parseFormattedNumber(draft);

  useEffect(() => {
    if (!(isFocused.current && isDirty.current)) {
      setDraft(value > 0 ? formatIndianCommas(value) : '');
      committedValue.current = value;
    }
  }, [value]);

  const commit = () => {
    isFocused.current = false;
    const wasDirty = isDirty.current;
    isDirty.current = false;
    const nextValue = parseFormattedNumber(draft);
    if (wasDirty && nextValue !== committedValue.current) {
      setDraft(nextValue > 0 ? formatIndianCommas(nextValue) : '');
      committedValue.current = nextValue;
      onCommit(nextValue);
    } else {
      setDraft(value > 0 ? formatIndianCommas(value) : '');
      committedValue.current = value;
    }
  };

  return (
    <input
      ref={registerRef}
      type="text"
      inputMode="decimal"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      readOnly={readOnly}
      data-amount-words={showAmountWords && currentNumericValue > 0 ? 'true' : undefined}
      data-amount-words-value={showAmountWords && currentNumericValue > 0 ? String(currentNumericValue) : undefined}
      onFocus={() => {
        isFocused.current = true;
        isDirty.current = false;
      }}
      onChange={(event) => {
        if (!readOnly) {
          isDirty.current = true;
          const nextDraft = event.currentTarget.value.replace(/[^0-9.]/g, '');
          setDraft(nextDraft);
          if (commitOnChange) {
            const nextValue = parseFormattedNumber(nextDraft);
            committedValue.current = nextValue;
            onCommit(nextValue);
          }
        }
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          onEnter?.();
        }
      }}
      className={`${className}${readOnly ? ' cursor-default text-slate-500' : ''}`}
    />
  );
});

DraftNumberInput.displayName = 'DraftNumberInput';
