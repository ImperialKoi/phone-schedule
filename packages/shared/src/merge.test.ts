import { describe, expect, it } from 'vitest';
import { buildDayView, carriedIdFor, computeCarry, focusDay, nowNext, type DayInputs } from './merge';
import { defaultSettings } from './settings';
import type { CalendarEvent, CalendarSnapshot, DayState, Settings } from './types';

const TZ = 'America/Toronto';

const settings: Settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'event:9', name: 'Work', order: 1, onWallpaper: true },
    { colorKey: 'event:10', name: 'Health', order: 2, onWallpaper: true },
  ],
};

function ev(id: string, partial: Partial<CalendarEvent>): CalendarEvent {
  return { id, calendarId: 'me@example.com', title: id, allDay: false, start: '', end: '', ...partial };
}

const day17: CalendarSnapshot = {
  date: '2026-10-17',
  timezone: TZ,
  events: [
    ev('e1', { title: 'Standup', colorId: '9', start: '2026-10-17T09:00:00-04:00', end: '2026-10-17T09:15:00-04:00' }),
    ev('e2', {
      title: 'Gym',
      colorId: '10',
      recurringEventId: 'gym',
      start: '2026-10-17T18:00:00-04:00',
      end: '2026-10-17T19:00:00-04:00',
    }),
    ev('conf', { title: 'Conference', allDay: true, start: '2026-10-16', end: '2026-10-19' }),
    ev('e4', { title: 'Dentist', colorId: '4', start: '2026-10-17T11:00:00-04:00', end: '2026-10-17T12:00:00-04:00' }),
  ],
};

const state17: DayState = {
  date: '2026-10-17',
  done: { 'gcal:e1': '2026-10-17T13:20:00Z' },
  dismissed: { 'gcal:e4': '2026-10-17T13:21:00Z' },
  added: [{ id: 'local:milk', title: 'Buy milk', allDay: true, colorKey: 'event:10', createdAt: '2026-10-17T12:00:00Z' }],
};

const inputs17: DayInputs = { date: '2026-10-17', timezone: TZ, calendar: day17, carry: null, state: state17, settings };

describe('buildDayView', () => {
  const view = buildDayView(inputs17);

  it('orders sections by category, then unnamed colours', () => {
    expect(view.sections.map((s) => s.name)).toEqual(['Work', 'Health', 'Calendar']);
  });

  it('sorts all-day tasks before timed tasks', () => {
    const health = view.sections.find((s) => s.name === 'Health')!;
    expect(health.tasks.map((t) => t.title)).toEqual(['Buy milk', 'Gym']);
  });

  it('applies done and dismissed', () => {
    expect(view.sections[0]!.tasks[0]).toMatchObject({ title: 'Standup', done: true });
    expect(view.dismissed.map((t) => t.title)).toEqual(['Dentist']);
    expect(view.counts).toEqual({ total: 4, done: 1, remaining: 3, dismissed: 1 });
    expect(view.allDone).toBe(false);
  });

  it('uses the Google colour name for colours without a category', () => {
    const v = buildDayView({ ...inputs17, state: null });
    expect(v.sections.map((s) => s.name)).toContain('Flamingo');
  });

  it('merges a task added from the app with its synced calendar copy', () => {
    const v = buildDayView({
      ...inputs17,
      calendar: { ...day17, events: [ev('new', { title: 'Call', colorId: '9', start: '2026-10-17T15:00:00Z', end: '2026-10-17T15:30:00Z' })] },
      state: {
        date: '2026-10-17',
        done: {},
        dismissed: {},
        added: [{ id: 'gcal:new', title: 'Call', allDay: false, start: '2026-10-17T15:00:00Z', end: '2026-10-17T15:30:00Z', colorKey: 'event:9', createdAt: '' }],
      },
    });
    expect(v.counts.total).toBe(1);
    expect(v.sections[0]!.tasks[0]).toMatchObject({ source: 'calendar', editable: true, inCalendar: true });
  });

  it('counts a day where everything is done or dismissed as all done', () => {
    const v = buildDayView({
      ...inputs17,
      state: { ...state17, done: { 'gcal:e1': 'x', 'gcal:e2': 'x', 'gcal:conf': 'x', 'local:milk': 'x' } },
    });
    expect(v.allDone).toBe(true);
    expect(v.counts.remaining).toBe(0);
  });
});

describe('computeCarry', () => {
  const view17 = buildDayView(inputs17);
  const carry18 = computeCarry(view17, '2026-10-18');

  it('rolls over every unfinished task, whatever its source', () => {
    expect(carry18.tasks.map((t) => t.id).sort()).toEqual(['carry:gcal:conf', 'carry:gcal:e2', 'carry:local:milk']);
    expect(carry18.tasks.every((t) => t.firstDate === '2026-10-17')).toBe(true);
  });

  const day18: CalendarSnapshot = {
    date: '2026-10-18',
    timezone: TZ,
    events: [
      ev('e2b', { title: 'Gym', colorId: '10', recurringEventId: 'gym', start: '2026-10-18T18:00:00-04:00', end: '2026-10-18T19:00:00-04:00' }),
      ev('conf', { title: 'Conference', allDay: true, start: '2026-10-16', end: '2026-10-19' }),
    ],
  };
  const view18 = buildDayView({ date: '2026-10-18', timezone: TZ, calendar: day18, carry: carry18, state: null, settings });

  it('does not duplicate recurring or multi-day events', () => {
    const titles = view18.sections.flatMap((s) => s.tasks.map((t) => `${t.source}:${t.title}`));
    expect(titles.sort()).toEqual(['calendar:Conference', 'calendar:Gym', 'carried:Buy milk']);
  });

  it('puts carried tasks first in their section', () => {
    const health = view18.sections.find((s) => s.name === 'Health')!;
    expect(health.tasks[0]).toMatchObject({ title: 'Buy milk', source: 'carried', carriedFrom: '2026-10-17' });
  });

  it('keeps the first due date when a task rolls over again', () => {
    const carry19 = computeCarry(view18, '2026-10-19');
    const milk = carry19.tasks.find((t) => t.title === 'Buy milk')!;
    expect(milk).toMatchObject({ id: 'carry:local:milk', originalId: 'local:milk', firstDate: '2026-10-17' });
  });

  it('maps ids to their carried form exactly once', () => {
    expect(carriedIdFor('gcal:e2')).toBe('carry:gcal:e2');
    expect(carriedIdFor('carry:gcal:e2')).toBe('carry:gcal:e2');
  });
});

describe('focusDay', () => {
  const tomorrow = buildDayView({ date: '2026-10-18', timezone: TZ, calendar: null, carry: null, state: null, settings });

  it('stays on today while tasks remain', () => {
    expect(focusDay(buildDayView(inputs17), tomorrow).mode).toBe('today');
  });

  it('moves to tomorrow when everything is done', () => {
    const done = buildDayView({ ...inputs17, state: { ...state17, done: { 'gcal:e1': 'x', 'gcal:e2': 'x', 'gcal:conf': 'x', 'local:milk': 'x' } } });
    expect(focusDay(done, tomorrow)).toMatchObject({ mode: 'tomorrow', todayAllDone: true });
  });

  it('moves to tomorrow on an empty day, without claiming it was finished', () => {
    const empty = buildDayView({ ...inputs17, calendar: null, state: null });
    expect(focusDay(empty, tomorrow)).toMatchObject({ mode: 'tomorrow', todayAllDone: false });
  });

  it('comes back to today when a new task arrives', () => {
    const extra = buildDayView({
      ...inputs17,
      state: {
        ...state17,
        done: { 'gcal:e1': 'x', 'gcal:e2': 'x', 'gcal:conf': 'x', 'local:milk': 'x' },
        added: [...state17.added, { id: 'local:new', title: 'New', allDay: true, colorKey: 'event:9', createdAt: '' }],
      },
    });
    expect(focusDay(extra, tomorrow).mode).toBe('today');
  });
});

describe('nowNext', () => {
  const view = buildDayView({ ...inputs17, state: null });

  it('marks the task in progress and the next one', () => {
    expect(nowNext(view, new Date('2026-10-17T09:05:00-04:00'))).toEqual({ now: ['gcal:e1'], next: 'gcal:e4', overdue: [] });
  });

  it('marks unfinished tasks whose time has passed as overdue', () => {
    const r = nowNext(view, new Date('2026-10-17T19:30:00-04:00'));
    expect(r.now).toEqual([]);
    expect(r.next).toBeUndefined();
    expect(r.overdue.sort()).toEqual(['gcal:e1', 'gcal:e2', 'gcal:e4']);
  });

  it('treats the end time as exclusive', () => {
    expect(nowNext(view, new Date('2026-10-17T09:15:00-04:00')).now).toEqual([]);
  });

  it('ignores ticked-off tasks', () => {
    const v = buildDayView(inputs17);
    expect(nowNext(v, new Date('2026-10-17T09:05:00-04:00')).now).toEqual([]);
  });
});
