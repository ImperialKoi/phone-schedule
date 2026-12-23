import type { Priority } from '@reminder/shared';

/** The three priorities, brighter than on paper (see PRIORITY_STYLE). */
export const PRIORITY_TEXT: Record<Priority, string> = { high: 'text-overdue', medium: 'text-now', low: 'text-done' };

/** A category's colour, light enough for a dark background: Google's Blueberry and Grape would disappear. */
export const onNight = (color: string) => `color-mix(in srgb, ${color} 62%, white)`;
