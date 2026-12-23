'use client';

import { useEffect, useRef } from 'react';
import { isISODate } from '@reminder/shared';

interface Props {
  /** The day picked here. */
  picked: string | null;
  /** The day named in the text, for the calendar to open on. */
  typed?: string;
  /** The first day that can be picked. There's no last one. */
  min: string;
  /** Null when the date is cleared, or half typed. */
  onPick: (date: string | null) => void;
}

/** A calendar icon that opens the browser's own date picker: an invisible date field lies over it. */
export function DateButton({ picked, typed, min, onPick }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  /** What the field last said was picked. */
  const said = useRef<string | null>(null);
  // Empty rather than today, or picking today wouldn't count as a change.
  const value = picked ?? typed ?? '';

  // Not a controlled field: setting its value while a date is being typed into it would undo the typing.
  useEffect(() => {
    const el = ref.current;
    if (el && (picked !== said.current || document.activeElement !== el)) el.value = value;
    said.current = picked;
  }, [picked, value]);

  return (
    <span
      className={`relative grid w-10 shrink-0 place-items-center rounded-xl border bg-field transition focus-within:border-ink-soft hover:text-ink ${
        picked ? 'border-ink-soft text-ink' : 'border-field text-ink-soft'
      }`}
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-4">
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </svg>
      <input
        ref={ref}
        type="date"
        min={min}
        // Without it, Chrome takes six digits for the year.
        max="9999-12-31"
        onChange={({ target: { value: v } }) => {
          said.current = isISODate(v) && v >= min ? v : null;
          onPick(said.current);
        }}
        onBlur={(e) => {
          e.target.value = value;
        }}
        onClick={(e) => {
          if (!e.currentTarget.showPicker) return;
          // Firefox would close the picker again.
          e.preventDefault();
          e.currentTarget.showPicker();
        }}
        aria-label="Date"
        title="Pick a date"
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </span>
  );
}
