import { describe, expect, it } from 'vitest';
import { addDays, dayBounds } from './dates';
import { laterEvents, normalizeEvent, sortEvents, type GEvent } from './google';

const date = '2026-10-17';
const bounds = dayBounds(date, 'America/Toronto');
const norm = (e: Partial<GEvent>) => normalizeEvent({ id: 'x', ...e }, 'me@example.com', date, bounds);

describe('laterEvents', () => {
  const day = (id: string, on: string, extra: Partial<GEvent> = {}): GEvent => ({ id, summary: id, start: { date: on }, end: { date: addDays(on, 1) }, ...extra });
  const ids = (items: GEvent[]) => laterEvents(items, 'me@example.com', '2026-11-18', 'America/Toronto').map((e) => e.id);

  it('keeps what starts from that day on, in the owner’s time zone, however far ahead', () => {
    expect(
      ids([
        day('before', '2026-11-17'),
        day('first', '2026-11-18'),
        day('far', '2031-06-01'),
        { id: 'late', start: { dateTime: '2026-11-18T03:00:00Z' }, end: { dateTime: '2026-11-18T06:00:00Z' } },
        { id: 'timed', start: { dateTime: '2027-02-28T18:00:00-05:00' }, end: { dateTime: '2027-02-28T19:00:00-05:00' } },
      ]),
    ).toEqual(['first', 'far', 'timed']);
  });

  it('keeps the first few of something that repeats, but every renamed one', () => {
    const weekly = Array.from({ length: 6 }, (_, i) => day(`club-${i}`, `2026-12-0${i + 1}`, { recurringEventId: 'club', summary: i === 5 ? 'Club final' : 'Club' }));
    expect(ids(weekly)).toEqual(['club-0', 'club-1', 'club-2', 'club-5']);
  });

  it('counts a repeating event changed from some day on as one', () => {
    const series = ['club', 'club', 'club_R20270304T200000', 'club_R20270304T200000'];
    expect(ids(series.map((s, i) => day(`club-${i}`, `2027-03-0${i + 1}`, { recurringEventId: s, summary: 'Club' })))).toEqual(['club-0', 'club-1', 'club-2']);
  });

  it('drops birthdays, and cancelled occurrences, which have no time', () => {
    expect(ids([day('bday', '2027-01-05', { eventType: 'birthday', recurringEventId: 'b' }), { id: 'gone', status: 'cancelled' }])).toEqual([]);
  });
});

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
