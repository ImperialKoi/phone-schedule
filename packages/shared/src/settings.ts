import type { Settings, UpcomingMode } from './types';

export const DEFAULT_TIMEZONE = 'America/Toronto';

/**
 * The "Coming up" mode of a category that hasn't been set in Settings: clubs
 * show once, school work comes first, everything else goes by date.
 */
export function defaultUpcoming(name: string): UpcomingMode {
  if (/\bclubs?\b/i.test(name)) return 'once';
  if (/\b(school|homework|assignments?)\b/i.test(name)) return 'priority';
  return 'normal';
}

export function defaultSettings(): Settings {
  return {
    clock: '12h',
    categories: [],
    calendars: { excluded: [] },
    wallpaper: { completed: 'strike', safeTop: 0.3, safeBottom: 0.12, fontScale: 1, panel: false },
  };
}

/** Fills in anything missing from a stored `settings.json`. */
export function withDefaults(stored: Partial<Settings> | null | undefined): Settings {
  const d = defaultSettings();
  if (!stored) return d;
  return {
    ...d,
    ...stored,
    calendars: { ...d.calendars, ...stored.calendars },
    wallpaper: { ...d.wallpaper, ...stored.wallpaper },
    categories: Array.isArray(stored.categories) ? stored.categories : [],
  };
}
