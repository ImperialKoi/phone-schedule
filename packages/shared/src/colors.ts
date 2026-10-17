import type { CalendarEvent } from './types';

/**
 * Event colours as the Google Calendar UI shows them. The API's `colors.get`
 * endpoint still returns the old palette, so these are hard-coded.
 */
export const EVENT_COLORS: Record<string, { name: string; hex: string }> = {
  '1': { name: 'Lavender', hex: '#7986CB' },
  '2': { name: 'Sage', hex: '#33B679' },
  '3': { name: 'Grape', hex: '#8E24AA' },
  '4': { name: 'Flamingo', hex: '#E67C73' },
  '5': { name: 'Banana', hex: '#F6BF26' },
  '6': { name: 'Tangerine', hex: '#F4511E' },
  '7': { name: 'Peacock', hex: '#039BE5' },
  '8': { name: 'Graphite', hex: '#616161' },
  '9': { name: 'Blueberry', hex: '#3F51B5' },
  '10': { name: 'Basil', hex: '#0B8043' },
  '11': { name: 'Tomato', hex: '#D50000' },
};

export const FALLBACK_COLOR = '#9E9E9E';

/** `event:<id>` when the event has its own colour, otherwise `calendar:<calendarId>`. */
export function colorKeyFor(event: Pick<CalendarEvent, 'colorId' | 'calendarId'>): string {
  return event.colorId && EVENT_COLORS[event.colorId]
    ? `event:${event.colorId}`
    : `calendar:${event.calendarId}`;
}

export function parseColorKey(
  key: string,
): { kind: 'event'; colorId: string } | { kind: 'calendar'; calendarId: string } | null {
  if (key.startsWith('event:')) return { kind: 'event', colorId: key.slice('event:'.length) };
  if (key.startsWith('calendar:')) return { kind: 'calendar', calendarId: key.slice('calendar:'.length) };
  return null;
}

/** Default display name and colour for a colour key, before the owner renames it. */
export function describeColorKey(
  key: string,
  calendars: { id: string; name: string; color: string }[] = [],
): { name: string; color: string } {
  const parsed = parseColorKey(key);
  if (parsed?.kind === 'event') {
    const c = EVENT_COLORS[parsed.colorId];
    if (c) return { name: c.name, color: c.hex };
  }
  if (parsed?.kind === 'calendar') {
    const cal = calendars.find((c) => c.id === parsed.calendarId);
    if (cal) return { name: cal.name, color: cal.color };
    return { name: 'Calendar', color: FALLBACK_COLOR };
  }
  return { name: 'Other', color: FALLBACK_COLOR };
}
