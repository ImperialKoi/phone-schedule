import type { ISODate } from './types';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const HH_MM = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isISODate(s: string): boolean {
  return ISO_DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function isHHMM(s: string): boolean {
  return HH_MM.test(s);
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Wall-clock parts of an instant in a time zone. */
export function zonedParts(instant: Date, tz: string): ZonedParts {
  const out: Record<string, number> = {};
  for (const p of partsFormatter(tz).formatToParts(instant)) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year!,
    month: out.month!,
    day: out.day!,
    hour: out.hour === 24 ? 0 : out.hour!,
    minute: out.minute!,
    second: out.second!,
  };
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

export function todayIn(tz: string, now: Date = new Date()): ISODate {
  const p = zonedParts(now, tz);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** The calendar date of an instant (or an all-day `YYYY-MM-DD`) in a time zone. */
export function localDateOf(value: string | Date, tz: string): ISODate {
  if (typeof value === 'string' && ISO_DATE.test(value)) return value;
  return todayIn(tz, typeof value === 'string' ? new Date(value) : value);
}

export function addDays(date: ISODate, n: number): ISODate {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Whole days from `a` to `b` (positive when `b` is later). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

function offsetMs(instant: number, tz: string): number {
  const p = zonedParts(new Date(instant), tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - (instant - (instant % 1000));
}

/** The instant at which the wall clock in `tz` shows `date` `hour:minute`. */
export function zonedTimeToUtc(date: ISODate, hour: number, minute: number, tz: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const first = guess - offsetMs(guess, tz);
  const second = guess - offsetMs(first, tz);
  return new Date(second);
}

/** `HH:mm` on `date` in `tz`, as an instant. */
export function atLocalTime(date: ISODate, hhmm: string, tz: string): Date {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  return zonedTimeToUtc(date, h, m, tz);
}

/** Start (inclusive) and end (exclusive) of a day in `tz`. */
export function dayBounds(date: ISODate, tz: string): { start: Date; end: Date } {
  return { start: zonedTimeToUtc(date, 0, 0, tz), end: zonedTimeToUtc(addDays(date, 1), 0, 0, tz) };
}

/** `HH:mm` wall-clock time of an instant in `tz`. */
export function hhmmIn(value: string | Date, tz: string): string {
  const p = zonedParts(typeof value === 'string' ? new Date(value) : value, tz);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/** "6pm", "6:30pm" or "18:30". */
export function formatTime(value: string | Date, tz: string, clock: '12h' | '24h' = '12h'): string {
  const [h, m] = hhmmIn(value, tz).split(':').map(Number) as [number, number];
  if (clock === '24h') return `${pad(h)}:${pad(m)}`;
  const suffix = h < 12 ? 'am' : 'pm';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${h12}${suffix}` : `${h12}:${pad(m)}${suffix}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export function weekdayOf(date: ISODate): string {
  return WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]!;
}

export function shortWeekday(date: ISODate): string {
  return weekdayOf(date).slice(0, 3);
}

/** "October 17" */
export function monthDay(date: ISODate): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]} ${d}`;
}

/** "Thu", or "Oct 9" when more than six days ago. */
export function sinceLabel(firstDate: ISODate, today: ISODate): string {
  if (daysBetween(firstDate, today) <= 6) return shortWeekday(firstDate);
  const [, m, d] = firstDate.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]!.slice(0, 3)} ${d}`;
}
