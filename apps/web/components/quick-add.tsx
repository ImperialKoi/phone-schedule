'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { dayLabel, type Importance } from '@reminder/shared';
import { defaultEnd, parseQuickAdd } from '@reminder/shared/quick-add';
import type { CategoryOption } from '@/lib/types';
import { DateButton } from './date-button';
import { XIcon } from './icons';
import { onNight } from './night';

export interface NewTask {
  date: string;
  title: string;
  start?: string;
  end?: string;
  colorKey: string;
  addToCalendar: boolean;
  /** Absent: worked out from the title and category. */
  importance?: Importance;
  ongoing?: boolean;
}

interface Props {
  today: string;
  timezone: string;
  categories: CategoryOption[];
  onAdd: (task: NewTask) => Promise<boolean>;
}

const LAST_CATEGORY = 'quick-add:category';
const TO_CALENDAR = 'quick-add:calendar';

function load(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const hhmmLabel = (s: string) => {
  const [h, m] = s.split(':').map(Number) as [number, number];
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m ? `${h12}:${String(m).padStart(2, '0')}${suffix}` : `${h12}${suffix}`;
};

export function QuickAdd({ today, timezone, categories, onAdd }: Props) {
  const [text, setText] = useState('');
  const [category, setCategory] = useState<string>('');
  const [importance, setImportance] = useState<Importance | ''>('');
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [toCalendar, setToCalendar] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCategory(load(LAST_CATEGORY) ?? '');
    setToCalendar(load(TO_CALENDAR) !== 'false');
  }, []);

  const parsed = useMemo(
    () => (text.trim() ? parseQuickAdd(text, { now: new Date(), timezone, categories }) : null),
    [text, timezone, categories],
  );
  const chosen = parsed?.colorKey ?? (categories.some((c) => c.colorKey === category) ? category : categories[0]?.colorKey);
  const chosenCat = categories.find((c) => c.colorKey === chosen);
  // One picked before midnight may be over by now.
  const picked = pickedDate && pickedDate >= today ? pickedDate : null;
  const date = picked ?? parsed?.date ?? today;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!parsed?.title || !chosen) return;
    setBusy(true);
    const ok = await onAdd({
      date,
      title: parsed.title,
      start: parsed.start,
      end: parsed.start ? (parsed.end ?? defaultEnd(parsed.start)) : undefined,
      colorKey: chosen,
      addToCalendar: toCalendar,
      importance: parsed.importance ?? (importance || undefined),
      ongoing: parsed.ongoing,
    });
    setBusy(false);
    if (ok) {
      setText('');
      setImportance('');
      setPickedDate(null);
      save(LAST_CATEGORY, chosen);
    }
  }

  return (
    <form onSubmit={submit} className="card p-2">
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='Add a task, like "essay fri !high"'
          aria-label="New task"
          className="field min-w-0 flex-1"
        />
        <DateButton picked={picked} typed={parsed?.date} min={today} onPick={setPickedDate} />
        <button
          type="submit"
          disabled={busy || !parsed?.title}
          className="button button-main"
        >
          {busy ? 'Adding…' : 'Add'}
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 px-1 text-sm text-ink-soft">
        {parsed?.title || picked ? (
          <Chip>
            {dayLabel(date, today)}
            {picked ? (
              <button type="button" onClick={() => setPickedDate(null)} aria-label="Clear the date" className="-mr-1 ml-1 align-middle hover:text-ink">
                <XIcon className="size-3" />
              </button>
            ) : null}
          </Chip>
        ) : null}
        {parsed?.title ? (
          <>
            <Chip>{parsed.start ? `${hhmmLabel(parsed.start)}–${hhmmLabel(parsed.end ?? defaultEnd(parsed.start))}` : 'No time'}</Chip>
            {parsed.importance ? <Chip>{parsed.importance} importance</Chip> : null}
            {parsed.ongoing !== undefined ? <Chip>{parsed.ongoing ? 'ongoing' : 'one-off'}</Chip> : null}
            {parsed.unknownTag ? <Chip warn>#{parsed.unknownTag}?</Chip> : null}
          </>
        ) : null}
        <label className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: chosenCat && onNight(chosenCat.color) }} />
          <select
            value={chosen}
            onChange={(e) => setCategory(e.target.value)}
            disabled={Boolean(parsed?.colorKey)}
            aria-label="Category"
            className="rounded bg-paper py-0.5 disabled:opacity-100"
          >
            {categories.map((c) => (
              <option key={c.colorKey} value={c.colorKey}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        {parsed?.importance ? null : (
          <select
            value={importance}
            onChange={(e) => setImportance(e.target.value as Importance | '')}
            aria-label="Importance"
            className="rounded bg-paper py-0.5"
          >
            <option value="">auto importance</option>
            <option value="high">high importance</option>
            <option value="medium">medium importance</option>
            <option value="low">low importance</option>
          </select>
        )}
        <label className="ml-auto flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={toCalendar}
            onChange={(e) => {
              setToCalendar(e.target.checked);
              save(TO_CALENDAR, String(e.target.checked));
            }}
          />
          Add to Google Calendar
        </label>
      </div>
    </form>
  );
}

function Chip({ children, warn }: { children: React.ReactNode; warn?: boolean }) {
  return <span className={`rounded-lg px-2 py-0.5 ${warn ? 'bg-overdue/10 text-overdue' : 'bg-field text-ink'}`}>{children}</span>;
}
