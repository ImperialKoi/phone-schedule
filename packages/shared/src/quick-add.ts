// English only: smaller, and avoids regex features some JS engines lack (Hermes on older React Native).
import type { ParsedComponents } from 'chrono-node';
import * as chrono from 'chrono-node/en';
import { EVENT_COLORS } from './colors';
import { todayIn, zonedParts } from './dates';
import type { Importance, ISODate } from './types';

export interface QuickAddResult {
  title: string;
  /** Only set when the text names a day ("tomorrow", "fri"). */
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
  const parsed = chrono.parse(text, reference, { forwardDate: true })[0];

  if (parsed) {
    text = text.slice(0, parsed.index) + ' ' + text.slice(parsed.index + parsed.text.length);
    const s = parsed.start;
    if (s.isCertain('day') || s.isCertain('weekday')) {
      const date = `${s.get('year')}-${pad(s.get('month')!)}-${pad(s.get('day')!)}`;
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

