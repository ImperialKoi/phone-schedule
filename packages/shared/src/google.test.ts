import { describe, expect, it } from 'vitest';
import { dayBounds } from './dates';
import { normalizeEvent, sortEvents, type GEvent } from './google';

const date = '2026-10-17';
const bounds = dayBounds(date, 'America/Toronto');
const norm = (e: Partial<GEvent>) => normalizeEvent({ id: 'x', ...e }, 'me@example.com', date, bounds);

describe('normalizeEvent', () => {
  it('keeps a timed event and its colour', () => {
    expect(
      norm({
        summary: ' Standup ',
        colorId: '9',
        start: { dateTime: '2026-10-17T09:00:00-04:00' },
        end: { dateTime: '2026-10-17T09:15:00-04:00' },
      }),
    ).toEqual({
      id: 'x',
      calendarId: 'me@example.com',
      title: 'Standup',
      allDay: false,
      start: '2026-10-17T09:00:00-04:00',
      end: '2026-10-17T09:15:00-04:00',
      colorId: '9',
    });
  });

  it('drops cancelled, declined and working-location events', () => {
    const t = { start: { dateTime: '2026-10-17T09:00:00-04:00' }, end: { dateTime: '2026-10-17T10:00:00-04:00' } };
    expect(norm({ ...t, status: 'cancelled' })).toBeNull();
    expect(norm({ ...t, eventType: 'workingLocation' })).toBeNull();
    expect(norm({ ...t, attendees: [{ self: true, responseStatus: 'declined' }] })).toBeNull();
    expect(norm({ ...t, attendees: [{ self: true, responseStatus: 'accepted' }] })).not.toBeNull();
  });

  it('keeps multi-day all-day events only on the days they cover', () => {
    const e = { start: { date: '2026-10-16' }, end: { date: '2026-10-18' } };
    expect(norm(e)?.allDay).toBe(true);
    expect(norm({ start: { date: '2026-10-16' }, end: { date: '2026-10-17' } })).toBeNull();
  });

  it('drops timed events that end exactly at midnight before the day', () => {
    expect(norm({ start: { dateTime: '2026-10-16T23:00:00-04:00' }, end: { dateTime: '2026-10-17T00:00:00-04:00' } })).toBeNull();
    expect(norm({ start: { dateTime: '2026-10-16T23:00:00-04:00' }, end: { dateTime: '2026-10-17T00:30:00-04:00' } })).not.toBeNull();
  });

  it('names untitled events', () => {
    expect(norm({ start: { date: '2026-10-17' }, end: { date: '2026-10-18' } })?.title).toBe('(No title)');
  });
});

describe('sortEvents', () => {
  it('puts all-day events first, then by start time across offsets', () => {
    const base = { calendarId: 'c', allDay: false };
    const sorted = sortEvents([
      { ...base, id: 'b', title: 'B', start: '2026-10-17T15:00:00Z', end: '' },
      { ...base, id: 'a', title: 'A', start: '2026-10-17T10:00:00-04:00', end: '' },
      { ...base, id: 'c', title: 'C', allDay: true, start: '2026-10-17', end: '2026-10-18' },
    ]);
    expect(sorted.map((e) => e.id)).toEqual(['c', 'a', 'b']);
  });
});
