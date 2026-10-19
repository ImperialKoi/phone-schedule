import { isHHMM, type Settings } from '@reminder/shared';
import { HttpError } from './http';

const COLOR_KEY = /^(event:(1[01]?|[2-9])|calendar:.{1,200})$/;
const UPCOMING_MODES = ['normal', 'priority', 'once'] as const;

export function title(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'A task needs a title');
  const t = value.replace(/\s+/g, ' ').trim();
  if (t.length > 200) throw new HttpError(400, 'Keep the title under 200 characters');
  return t;
}

export function colorKey(value: unknown): string {
  if (typeof value !== 'string' || !COLOR_KEY.test(value)) throw new HttpError(400, 'Unknown category');
  return value;
}

/** `HH:mm`, or undefined when absent. */
export function time(value: unknown, field: string): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || !isHHMM(value)) throw new HttpError(400, `${field} must be HH:mm`);
  return value;
}

export function taskId(raw: string): string {
  let id = raw;
  try {
    if (id.includes('%')) id = decodeURIComponent(id);
  } catch {
    throw new HttpError(400, 'Bad task id');
  }
  if (!/^(gcal|local|carry):/.test(id) || id.length > 400) throw new HttpError(400, 'Bad task id');
  return id;
}

function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const clamp = (n: unknown, min: number, max: number, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;

/** Accepts settings from the client, keeping only known fields with sane values. */
export function settings(body: unknown, current: Settings): Settings {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Expected settings');
  const b = body as Partial<Settings>;
  const out: Settings = structuredClone(current);

  if (b.timezone !== undefined) {
    if (b.timezone === null || b.timezone === '') delete out.timezone;
    else if (typeof b.timezone === 'string' && isTimeZone(b.timezone)) out.timezone = b.timezone;
    else throw new HttpError(400, 'Unknown time zone');
  }
  if (b.clock === '12h' || b.clock === '24h') out.clock = b.clock;

  if (Array.isArray(b.categories)) {
    out.categories = b.categories.slice(0, 50).map((c, i) => ({
      colorKey: colorKey(c?.colorKey),
      name: typeof c?.name === 'string' ? c.name.trim().slice(0, 40) : '',
      order: typeof c?.order === 'number' ? c.order : i,
      onWallpaper: c?.onWallpaper !== false,
      upcoming: UPCOMING_MODES.find((m) => m === c?.upcoming),
    }));
  }

  if (b.calendars) {
    if (Array.isArray(b.calendars.excluded)) {
      out.calendars.excluded = b.calendars.excluded.filter((id): id is string => typeof id === 'string').slice(0, 100);
    }
    if (typeof b.calendars.writeTo === 'string' && b.calendars.writeTo) out.calendars.writeTo = b.calendars.writeTo;
    else if (b.calendars.writeTo === null || b.calendars.writeTo === '') delete out.calendars.writeTo;
  }

  if (b.wallpaper) {
    const w = b.wallpaper;
    out.wallpaper = {
      // The background only changes through /api/background.
      ...out.wallpaper,
      completed: w.completed === 'hide' ? 'hide' : w.completed === 'strike' ? 'strike' : out.wallpaper.completed,
      safeTop: clamp(w.safeTop, 0, 0.6, out.wallpaper.safeTop),
      safeBottom: clamp(w.safeBottom, 0, 0.4, out.wallpaper.safeBottom),
      fontScale: clamp(w.fontScale, 0.6, 1.6, out.wallpaper.fontScale),
      panel: typeof w.panel === 'boolean' ? w.panel : out.wallpaper.panel,
    };
  }
  return out;
}
