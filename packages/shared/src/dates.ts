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

function viaFormatToParts(instant: Date, tz: string): ZonedParts {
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

const FIELDS = {
  year: { year: 'numeric' },
  month: { month: 'numeric' },
  day: { day: 'numeric' },
  hour: { hour: 'numeric', hourCycle: 'h23' },
  minute: { minute: 'numeric' },
  second: { second: 'numeric' },
} satisfies Record<keyof ZonedParts, Intl.DateTimeFormatOptions>;

const fieldFormatters = new Map<string, Record<keyof ZonedParts, Intl.DateTimeFormat>>();

/**
 * Formats each field on its own and reads its digits. Only needs `format()`,
 * which Hermes (React Native) supports on Android, unlike `formatToParts()`.
 */
function viaFields(instant: Date, tz: string): ZonedParts {
  let f = fieldFormatters.get(tz);
  if (!f) {
    const made = {} as Record<keyof ZonedParts, Intl.DateTimeFormat>;
    for (const [key, options] of Object.entries(FIELDS)) {
      made[key as keyof ZonedParts] = new Intl.DateTimeFormat('en-US', { ...options, timeZone: tz });
    }
    fieldFormatters.set(tz, made);
    f = made;
  }
  const formatters = f;
  const read = (key: keyof ZonedParts) => {
    const text = formatters[key].format(instant);
    const n = parseInt(text.replace(/\D+/g, ''), 10);
    if (Number.isNaN(n)) throw new Error(`Unreadable ${key}: ${text}`);
    return n;
  };
  const hourText = formatters.hour.format(instant);
  let hour = read('hour');
  // An engine that ignores hourCycle prints "2 PM".
  if (/pm/i.test(hourText) && hour < 12) hour += 12;
  if (/am/i.test(hourText) && hour === 12) hour = 0;
  if (hour === 24) hour = 0;
  return { year: read('year'), month: read('month'), day: read('day'), hour, minute: read('minute'), second: read('second') };
}

function viaDeviceClock(instant: Date): ZonedParts {
  return {
    year: instant.getFullYear(),
    month: instant.getMonth() + 1,
    day: instant.getDate(),
    hour: instant.getHours(),
    minute: instant.getMinutes(),
    second: instant.getSeconds(),
  };
}

function plausible(p: ZonedParts): ZonedParts {
  const ok =
    p.year > 1900 && p.month >= 1 && p.month <= 12 && p.day >= 1 && p.day <= 31 &&
    p.hour >= 0 && p.hour <= 23 && p.minute >= 0 && p.minute <= 59 && p.second >= 0 && p.second <= 60;
  if (!ok) throw new Error(`Implausible date parts: ${JSON.stringify(p)}`);
  return p;
}

const canFormatToParts =
  typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat.prototype.formatToParts === 'function';

/**
 * Wall-clock parts of an instant in a time zone. Uses `formatToParts` where the
 * JS engine has it (Node, browsers), formats field by field where it doesn't
 * (Hermes on Android), and falls back to the device's clock if the time zone
 * can't be handled at all.
 */
export function zonedParts(instant: Date, tz: string): ZonedParts {
  if (canFormatToParts) {
    try {
      return plausible(viaFormatToParts(instant, tz));
    } catch {
      // Fall through to the field-by-field path.
    }
  }
  try {
    return plausible(viaFields(instant, tz));
  } catch {
    return viaDeviceClock(instant);
  }
}

/** The individual strategies, for tests. */
export const zonedPartsStrategies = { viaFormatToParts, viaFields, viaDeviceClock };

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

/** "Oct 9" */
function shortMonthDay(date: ISODate): string {
  const [, m, d] = date.split('-').map(Number) as [number, number, number];
  return `${MONTHS[m - 1]!.slice(0, 3)} ${d}`;
}

/** "January 29", or "January 29, 2027" when that isn't this year. */
export function monthDayYear(date: ISODate, today: ISODate): string {
  const year = date.slice(0, 4);
  return year === today.slice(0, 4) ? monthDay(date) : `${monthDay(date)}, ${year}`;
}

/** The day a new task is for: "Today", "Fri, Dec 25", or "Sun, Feb 28, 2027" when that isn't this year. */
export function dayLabel(date: ISODate, today: ISODate): string {
  if (date === today) return 'Today';
  const year = date.slice(0, 4);
  return `${shortWeekday(date)}, ${shortMonthDay(date)}${year === today.slice(0, 4) ? '' : `, ${year}`}`;
}

/** "Thu", or "Oct 9" when more than six days ago. */
export function sinceLabel(firstDate: ISODate, today: ISODate): string {
  return daysBetween(firstDate, today) <= 6 ? shortWeekday(firstDate) : shortMonthDay(firstDate);
}

/** "Mon", or "Oct 29" when more than six days away. With the year from eleven months on, where "Dec 22" would read as yesterday. */
export function untilLabel(date: ISODate, today: ISODate): string {
  const days = daysBetween(today, date);
  if (days <= 6) return shortWeekday(date);
  return days < 335 ? shortMonthDay(date) : `${shortMonthDay(date)}, ${date.slice(0, 4)}`;
}

/** "2026-12" and 2 → "2027-02". */
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** "February 2027" */
export function monthYear(month: string): string {
  return `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;
}

/** A month (`YYYY-MM`) as six calendar rows, Sunday first, so every month is as tall. Null for days outside it. */
export function monthWeeks(month: string): (ISODate | null)[][] {
  const first = `${month}-01`;
  const days = daysBetween(first, `${addMonths(month, 1)}-01`);
  const before = WEEKDAYS.indexOf(weekdayOf(first));
  return Array.from({ length: 6 }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => {
      const day = week * 7 + weekday - before;
      return day >= 0 && day < days ? addDays(first, day) : null;
    }),
  );
}
