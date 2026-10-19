import { describe, expect, it } from 'vitest';
import { addDays } from './dates';
import { buildDayView } from './merge';
import { defaultSettings } from './settings';
import { upcomingTasks } from './upcoming';
import type { CalendarEvent, DayState, Settings } from './types';

const TZ = 'America/Toronto';
const today = '2026-10-18';
const d = (n: number) => addDays(today, n);

const settings: Settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'calendar:me@example.com', name: 'School', order: 0, onWallpaper: true },
    { colorKey: 'event:9', name: 'Clubs', order: 1, onWallpaper: true },
    { colorKey: 'event:5', name: 'Hackathon', order: 2, onWallpaper: true },
    { colorKey: 'event:10', name: 'Book club', order: 3, onWallpaper: true, upcoming: 'normal' },
    { colorKey: 'event:8', name: 'Hidden', order: 4, onWallpaper: false },
  ],
};

const SCHOOL = undefined;
const CLUBS = '9';
const HACK = '5';

function ev(id: string, date: string, title: string, colorId: string | undefined, time?: string, series?: string): CalendarEvent {
  const base = { id, calendarId: 'me@example.com', title, ...(colorId ? { colorId } : {}), ...(series ? { recurringEventId: series } : {}) };
  return time
    ? { ...base, allDay: false, start: `${date}T${time}:00-04:00`, end: `${date}T${time}:30-04:00` }
    : { ...base, allDay: true, start: date, end: addDays(date, 1) };
}

function view(date: string, events: CalendarEvent[], state: Partial<DayState> = {}) {
  return buildDayView({
    date,
    timezone: TZ,
    calendar: { date, timezone: TZ, events },
    carry: null,
    state: { date, done: {}, dismissed: {}, added: [], ...state },
    settings,
  });
}

const empty = view(today, []);
const titles = (current: ReturnType<typeof view>, later: ReturnType<typeof view>[]) =>
  upcomingTasks(current, later).map((u) => `${u.date.slice(8)} ${u.task.title}`);

describe('category modes', () => {
  it('come from settings, or from the category name until set', () => {
    const v = view(today, [
      ev('a', today, 'Lab', SCHOOL),
      ev('b', today, 'DECA', CLUBS),
      ev('c', today, 'Sync', HACK),
      ev('e', today, 'Novel', '10'),
    ]);
    expect(Object.fromEntries(v.sections.map((s) => [s.name, s.upcoming]))).toEqual({
      School: 'priority',
      Clubs: 'once',
      Hackathon: 'normal',
      'Book club': 'normal',
    });
  });
});

describe('upcomingTasks', () => {
  it('lists priority categories first, each part by date', () => {
    const later = [
      view(d(1), [ev('club', d(1), 'DECA', CLUBS, '15:30')]),
      view(d(2), [ev('hack', d(2), 'Sponsor call', HACK, '19:00')]),
      view(d(3), [ev('quiz', d(3), 'Chem quiz', SCHOOL, '09:00')]),
      view(d(5), [ev('essay', d(5), 'Essay due', SCHOOL)]),
    ];
    expect(titles(empty, later)).toEqual(['21 Chem quiz', '23 Essay due', '19 DECA', '20 Sponsor call']);
    expect(upcomingTasks(empty, later).map((u) => u.priority)).toEqual([true, true, false, false]);
  });

  it('orders a day all-day first, then by time', () => {
    const later = [view(d(1), [ev('late', d(1), 'Late', HACK, '15:00'), ev('allday', d(1), 'All day', HACK), ev('early', d(1), 'Early', HACK, '09:00')])];
    expect(titles(empty, later)).toEqual(['19 All day', '19 Early', '19 Late']);
  });

  it('shows a recurring series once, at its next occurrence', () => {
    const later = [1, 2, 3].map((n) => view(d(n), [ev(`gym${n}`, d(n), 'Gym', HACK, '18:00', 'gym')]));
    expect(titles(empty, later)).toEqual(['19 Gym']);
  });

  it('shows each club once, even when its events are not a series', () => {
    const later = [
      view(d(3), [ev('deca1', d(3), 'DECA', CLUBS, '15:30')]),
      view(d(4), [ev('easa1', d(4), 'EASA', CLUBS, '15:30', 'easa')]),
      view(d(10), [ev('deca2', d(10), ' deca ', CLUBS, '15:30')]),
      view(d(11), [ev('easa2', d(11), 'EASA', CLUBS, '15:30', 'easa')]),
    ];
    expect(titles(empty, later)).toEqual(['21 DECA', '22 EASA']);
  });

  it('still shows an occurrence that was renamed', () => {
    const later = [
      view(d(3), [ev('deca1', d(3), 'DECA', CLUBS, '15:30', 'deca')]),
      view(d(10), [ev('deca2', d(10), 'DECA regionals', CLUBS, undefined, 'deca')]),
    ];
    expect(titles(empty, later)).toEqual(['21 DECA', '28 DECA regionals']);
  });

  it('keeps same-named tasks apart outside "once" categories', () => {
    const later = [
      view(d(1), [ev('lab1', d(1), 'Lab report due', SCHOOL), ev('call1', d(1), 'Call', HACK, '10:00')]),
      view(d(8), [ev('lab2', d(8), 'Lab report due', SCHOOL), ev('call2', d(8), 'Call', HACK, '10:00')]),
    ];
    expect(titles(empty, later)).toEqual(['19 Lab report due', '26 Lab report due', '19 Call', '26 Call']);
  });

  it('shows a multi-day event once', () => {
    const trip = { ...ev('trip', d(2), 'Field trip', SCHOOL), end: d(5) };
    const later = [2, 3, 4].map((n) => view(d(n), [trip]));
    expect(titles(empty, later)).toEqual(['20 Field trip']);
  });

  it('leaves out what is already on the list on screen', () => {
    const current = view(today, [
      ev('deca0', today, 'DECA', CLUBS, '15:30', 'deca'),
      ev('easa0', today, 'EASA', CLUBS, '16:30'),
      ev('gym0', today, 'Gym', HACK, '18:00', 'gym'),
    ], { done: { 'gcal:gym0': 'x' } });
    const later = [
      view(d(1), [ev('gym1', d(1), 'Gym', HACK, '18:00', 'gym'), ev('essay', d(1), 'Essay due', SCHOOL)]),
      view(d(7), [ev('deca1', d(7), 'DECA', CLUBS, '15:30', 'deca'), ev('easa1', d(7), 'EASA', CLUBS, '16:30')]),
    ];
    expect(titles(current, later)).toEqual(['19 Essay due']);
  });

  it('shows the next one when today’s was dismissed', () => {
    const current = view(today, [ev('deca0', today, 'DECA', CLUBS, '15:30', 'deca')], { dismissed: { 'gcal:deca0': 'x' } });
    const later = [view(d(7), [ev('deca1', d(7), 'DECA', CLUBS, '15:30', 'deca')])];
    expect(titles(current, later)).toEqual(['25 DECA']);
  });

  it('skips finished and dismissed tasks, and categories kept off the lock screen', () => {
    const later = [
      view(
        d(1),
        [ev('done', d(1), 'Done early', SCHOOL), ev('gone', d(1), 'Dismissed', SCHOOL), ev('hidden', d(1), 'Hidden', '8'), ev('ok', d(1), 'Kept', SCHOOL)],
        { done: { 'gcal:done': 'x' }, dismissed: { 'gcal:gone': 'x' } },
      ),
    ];
    expect(titles(empty, later)).toEqual(['19 Kept']);
  });

  it('includes tasks added in the app for a later day', () => {
    const later = [view(d(2), [], { added: [{ id: 'local:pack', title: 'Pack lunch', allDay: true, colorKey: 'event:5', createdAt: '' }] })];
    expect(titles(empty, later)).toEqual(['20 Pack lunch']);
  });

  it('only looks at days after the one on screen', () => {
    const current = view(d(1), []);
    const later = [view(today, [ev('a', today, 'Earlier', HACK)]), view(d(1), [ev('b', d(1), 'Same day', HACK)]), view(d(2), [ev('c', d(2), 'Later', HACK)])];
    expect(titles(current, later)).toEqual(['20 Later']);
  });
});
