import type { CategorySetting, Settings, UpcomingMode } from './types';

export const DEFAULT_TIMEZONE = 'America/Toronto';

/** How repeats show in a category that hasn't been set in Settings: only the next one for clubs. */
export function defaultUpcoming(name: string): UpcomingMode {
  return /\bclubs?\b/i.test(name) ? 'once' : 'normal';
}

/** Categories could once be listed "first" (`upcoming: 'priority'`). That's now high importance. */
export function migrateCategory(c: CategorySetting): CategorySetting {
  if ((c.upcoming as string | undefined) !== 'priority') return c;
  const { upcoming: _, ...rest } = c;
  return { ...rest, importance: c.importance ?? 'high' };
}

export function defaultSettings(): Settings {
  return {
    clock: '12h',
    categories: [],
    calendars: { excluded: [] },
    wallpaper: { safeTop: 0.3, safeBottom: 0.12, fontScale: 1, panel: false },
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
    categories: Array.isArray(stored.categories) ? stored.categories.map(migrateCategory) : [],
  };
}
