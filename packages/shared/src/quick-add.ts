// English only: smaller, and avoids regex features some JS engines lack (Hermes on older React Native).
import type { ParsedComponents, ParsedResult } from 'chrono-node';
import * as chrono from 'chrono-node/en';
import { EVENT_COLORS } from './colors';
import { addDays, todayIn, zonedParts } from './dates';
import type { Importance, ISODate } from './types';

export interface QuickAddResult {
  title: string;
  /** Only set when the text names a day ("tomorrow", "fri", "feb 28"): the next one, unless it gives the year. */
  date?: ISODate;
  /** `HH:mm` */
  start?: string;
  /** `HH:mm` */
  end?: string;
  /** Category matched from a `#tag`. */
  colorKey?: string;
  /** A `#tag` that matched no category. */
  unknownTag?: string;
  /** From `!high`, `!medium` or `!low`. */
  importance?: Importance;
  /** From `!ongoing` or `!once`. */
  ongoing?: boolean;
}

export interface QuickAddOptions {
  now: Date;
  timezone: string;
  categories: { colorKey: string; name: string }[];
}

const TAG = /(^|\s)#([\w\u00C0-\u024F-]+)/;
const DURATION = /(^|\s)(\d+(?:\.\d+)?)\s?(m|mins?|minutes?|h|hrs?|hours?)(?=\s|$)/i;
const CHOICE = /(^|\s)!(high|medium|med|low|ongoing|once)(?=\s|$)/gi;
const CONNECTOR_END = /\s+(at|on|from|by|@)$/i;
const CONNECTOR_START = /^(at|on|from|by|@)\s+/i;

/** Months whose misspellings don't look like other words ("march" is one letter from "match"). */
const MONTHS = ['january', 'february', 'april', 'august', 'september', 'october', 'november', 'december'];
/** A word right before or after a day of the month: "feburary 28th", "28 feburary", "28th of feburary". */
const WORD_BY_DAY = /(\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?)([a-z]{4,11})\b|\b([a-z]{4,11})(?=\s+\d{1,2}(?:st|nd|rd|th)?\b)/gi;
/** A number that belongs to the title, before a month and its day: the "3" in "hw 3 feb 26". */
const ITEM_NUMBER = /^\d{1,2}\s+(?=[a-z]+\.?\s+\d{1,2}(?:st|nd|rd|th)?\b(?!\s*(?:[:–-]|[ap]\.?m)))/i;
/** Counted from now, unlike the length in "cancel 1 month trial". */
const FROM_NOW = /^(in|within)\b|\b(later|from now)$/i;

const pad = (n: number) => String(n).padStart(2, '0');
const squash = (s: string) => s.replace(/\s+/g, ' ').trim();
const simplify = (s: string) => s.toLowerCase().replace(/\s+/g, '');

/** Matches a tag against category names first, then Google colour names; exact before prefix. */
export function matchTag(tag: string, categories: QuickAddOptions['categories']): string | undefined {
  const t = simplify(tag);
  const named = categories.filter((c) => c.name.trim());
  const colours = Object.entries(EVENT_COLORS).map(([id, c]) => ({ colorKey: `event:${id}`, name: c.name }));
  for (const list of [named, colours]) {
    const exact = list.find((c) => simplify(c.name) === t);
    if (exact) return exact.colorKey;
    const prefix = list.find((c) => simplify(c.name).startsWith(t));
    if (prefix) return prefix.colorKey;
  }
  return undefined;
}

/** Letters to add, drop, change or swap with their neighbour to turn `a` into `b`. */
function typos(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i && j ? 0 : i + j)));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1);
    }
  }
  return d[a.length]![b.length]!;
}

/** Corrects a misspelled month next to a day, which would otherwise leave the task on today: "feburary 28th". */
function fixMonths(text: string): string {
  const fix = (word: string) => {
    const w = word.toLowerCase();
    if (MONTHS.includes(w) || w.startsWith('jaguar')) return word;
    return MONTHS.find((m) => m[0] === w[0] && typos(w, m) <= (m.length > 6 ? 2 : 1)) ?? word;
  };
  return text.replace(WORD_BY_DAY, (_, day: string | undefined, after: string, before: string) => (day ? day + fix(after) : fix(before)));
}

/** "fri", "feb 28", or counted from today: "in 3 months". */
function namesDay({ start, text }: ParsedResult): boolean {
  if (start.isCertain('day') || start.isCertain('weekday')) return true;
  return isRelative(start) && FROM_NOW.test(text);
}

const isRelative = (c: ParsedComponents): boolean => c.tags().has('result/relativeDate');

/** Only a month, a year or a length of time ("march for science", "plan next year"), which is no deadline, so it stays in the title. */
const namesPeriod = ({ start }: ParsedResult): boolean => !start.isCertain('hour') && (start.isCertain('month') || start.isCertain('year'));

function hhmmFrom(components: ParsedComponents): string {
  let hour = components.get('hour') ?? 0;
  const minute = components.get('minute') ?? 0;
  // "dinner at 7" almost always means the evening.
  if (!components.isCertain('meridiem') && hour >= 1 && hour <= 7) hour += 12;
  return `${pad(hour)}:${pad(minute)}`;
}

function addMinutes(hhmm: string, minutes: number): string | undefined {
  const [h, m] = hhmm.split(':').map(Number) as [number, number];
  const total = h * 60 + m + minutes;
  if (total >= 24 * 60) return undefined;
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

/** Parses text such as "gym 6pm #health", "call mum tomorrow 14:30 30m" or "essay fri !high". */
export function parseQuickAdd(input: string, opts: QuickAddOptions): QuickAddResult {
  let text = ` ${input} `;
  const result: QuickAddResult = { title: '' };

  const tag = text.match(TAG);
  if (tag) {
    text = text.replace(tag[0], ' ');
    const colorKey = matchTag(tag[2]!, opts.categories);
    if (colorKey) result.colorKey = colorKey;
    else result.unknownTag = tag[2];
  }

  text = text.replace(CHOICE, (_, before: string, word: string) => {
    const choice = word.toLowerCase();
    if (choice === 'ongoing' || choice === 'once') result.ongoing = choice === 'ongoing';
    else result.importance = choice === 'med' ? 'medium' : (choice as Importance);
    return before;
  });

  let durationMin: number | undefined;
  const duration = text.match(DURATION);
  if (duration) {
    const n = Number(duration[2]);
    durationMin = Math.round(duration[3]!.toLowerCase().startsWith('h') ? n * 60 : n);
    text = text.replace(duration[0], ' ');
  }

  // chrono works on the runtime's local clock, so give it a reference whose
  // local wall-clock time equals the owner's.
  const p = zonedParts(opts.now, opts.timezone);
  const reference = new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  const today = todayIn(opts.timezone, opts.now);
  const spelled = fixMonths(text);
  const find = (from: number) => {
    const found = chrono.parse(spelled.slice(from), reference, { forwardDate: true }).find((r) => namesDay(r) || !namesPeriod(r));
    return found && { result: found, at: from + found.index };
  };
  let match = find(0);
  if (match && spelled.slice(0, match.at).trim() && match.result.start.isCertain('month') && !isRelative(match.result.start)) {
    const number = spelled.slice(match.at).match(ITEM_NUMBER);
    if (number) match = find(match.at + number[0].length);
  }

  if (match) {
    const { result: parsed, at } = match;
    text = spelled.slice(0, at) + ' ' + spelled.slice(at + parsed.text.length);
    const s = parsed.start;
    if (namesDay(parsed)) {
      const day = s.get('day')!;
      let date = `${s.get('year')}-${pad(s.get('month')!)}-${pad(day)}`;
      // chrono takes a day to be at noon, so in the afternoon it would move today's own date to next year.
      if (!s.isCertain('year') && date.slice(4) === today.slice(4)) date = today;
      // A month from January 31 is the end of February, not March 3.
      if (isRelative(s) && !s.isCertain('day') && day < p.day) date = addDays(date, -day);
      result.date = date < today ? today : date;
    }
    if (s.isCertain('hour')) {
      result.start = hhmmFrom(s);
      if (parsed.end?.isCertain('hour')) {
        const end = hhmmFrom(parsed.end);
        if (end > result.start) result.end = end;
      }
    }
  }

  if (result.start && !result.end && durationMin) {
    result.end = addMinutes(result.start, durationMin);
  }

  result.title = squash(squash(text).replace(CONNECTOR_END, '').replace(CONNECTOR_START, ''));
  return result;
}

/** Default end time for a timed task without one: 30 minutes later, capped at 23:59. */
export function defaultEnd(start: string, minutes = 30): string {
  return addMinutes(start, minutes) ?? '23:59';
}

/** Resolves the date a parsed task belongs to. */
export function targetDate(parsed: QuickAddResult, viewDate: ISODate): ISODate {
  return parsed.date ?? viewDate;
}

