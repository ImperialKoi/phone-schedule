import { describe, expect, it } from 'vitest';
import { boardSummary, boardTasks, buildBoard, dueLabel, remindersFor } from './board';
import { addDays } from './dates';
import { buildDayView, computeCarry } from './merge';
import { defaultSettings, withDefaults } from './settings';
import type { CalendarEvent, CarryFile, DayState, Settings, TasksFile } from './types';

const TZ = 'America/Toronto';
const today = '2026-10-18';
const NOW = `${today}T15:00:00Z`;
const d = (n: number) => addDays(today, n);

const settings: Settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'calendar:me@example.com', name: 'School', order: 0, onWallpaper: true },
    { colorKey: 'event:9', name: 'Clubs', order: 1, onWallpaper: true },
    { colorKey: 'event:5', name: 'Hackathon', order: 2, onWallpaper: true },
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

interface World {
  events: CalendarEvent[];
  state?: Record<string, Partial<DayState>>;
  tasks?: TasksFile['tasks'];
  carry?: CarryFile;
}

/** The list on `on`, given every event there is. */
function world({ events, state = {}, tasks = {}, carry }: World, on = today) {
  const view = (date: string) =>
    buildDayView({
      date,
      timezone: TZ,
      calendar: {
        date,
        timezone: TZ,
        events: events.filter((e) => (e.allDay ? e.start <= date && date < e.end : e.start.slice(0, 10) <= date && date <= e.end.slice(0, 10))),
      },
      carry: carry?.date === date ? carry : null,
      state: { date, done: {}, dismissed: {}, added: [], ...state[date] },
      tasks: { tasks },
      settings,
    });
  const views = Array.from({ length: 15 }, (_, i) => view(addDays(on, i)));
  return { views, board: buildBoard(views[0]!, views.slice(1)) };
}

const list = (w: World, on = today) =>
  world(w, on).board.groups.map((g) => `${g.priority}: ${g.tasks.map((t) => `${t.due.slice(8)} ${t.title}`).join(', ')}`);

describe('buildBoard', () => {
  it('shows every day’s tasks at once, by importance and time left', () => {
    const events = [
      ev('essay', d(1), 'Essay due', SCHOOL),
      ev('project', d(9), 'Data project', SCHOOL),
      ev('call', today, 'Sponsor call', HACK, '19:00'),
      ev('mail', d(5), 'Email sponsors', HACK),
      ev('party', d(12), 'Launch party', HACK),
      ev('deca', d(3), 'DECA', CLUBS, '15:00', 'deca'),
    ];
    expect(list({ events })).toEqual([
      'high: 18 Sponsor call, 19 Essay due',
      'medium: 23 Email sponsors, 27 Data project',
      'low: 21 DECA, 30 Launch party',
    ]);
  });

  it('orders one day all-day first, then by time', () => {
    const events = [ev('late', d(1), 'Late', HACK, '15:00'), ev('allday', d(1), 'All day', HACK), ev('early', d(1), 'Early', HACK, '09:00')];
    expect(list({ events })[1]).toBe('medium: 19 All day, 19 Early, 19 Late');
  });

  it('puts what rolled over first, as overdue', () => {
    const carry: CarryFile = {
      date: today,
      from: d(-1),
      tasks: [{ id: 'carry:gcal:form', originalId: 'gcal:form', title: 'Return the form', colorKey: 'event:5', firstDate: d(-4), eventId: 'form' }],
    };
    const { board } = world({ events: [ev('call', today, 'Sponsor call', HACK, '19:00')], carry });
    expect(boardTasks(board).map((t) => [t.title, t.daysLeft, t.priority])).toEqual([
      ['Return the form', -4, 'high'],
      ['Sponsor call', 0, 'high'],
    ]);
    expect(boardSummary(boardTasks(board))).toBe('1 due today, 1 overdue');
  });

  it('keeps the category of each task for its colour', () => {
    const { board } = world({ events: [ev('deca', d(3), 'DECA', CLUBS, '15:00')] });
    expect(boardTasks(board)[0]).toMatchObject({ category: 'Clubs', color: '#3F51B5', date: d(3), daysLeft: 3 });
  });
});

describe('repeats', () => {
  it('show a recurring series once, at its next date', () => {
    const events = [1, 2, 3].map((n) => ev(`gym${n}`, d(n), 'Gym', HACK, '18:00', 'gym'));
    expect(list({ events })).toEqual(['high: ', 'medium: 19 Gym', 'low: ']);
  });

  it('show a series once when it was changed from some day on, which splits it', () => {
    const events = [ev('gym1', d(1), 'Gym', HACK, '18:00', 'gym'), ev('gym2', d(8), 'Gym', HACK, '19:00', 'gym_R20261026T230000')];
    expect(list({ events })).toEqual(['high: ', 'medium: 19 Gym', 'low: ']);
  });

  it('show each club once, even when its events are not a series', () => {
    const events = [ev('deca1', d(3), 'DECA', CLUBS, '15:30'), ev('deca2', d(10), ' deca ', CLUBS, '15:30')];
    expect(list({ events })[1]).toBe('medium: 21 DECA');
  });

  it('still show an occurrence that was renamed', () => {
    const events = [ev('a', d(3), 'DECA', CLUBS, '15:30', 'deca'), ev('b', d(10), 'DECA regionals', CLUBS, undefined, 'deca')];
    expect(list({ events })[2]).toBe('low: 21 DECA, 28 DECA regionals');
  });

  it('keep same-named tasks apart in other categories', () => {
    const events = [ev('lab1', d(1), 'Lab report due', SCHOOL), ev('lab2', d(8), 'Lab report due', SCHOOL)];
    expect(list({ events })).toEqual(['high: 19 Lab report due', 'medium: 26 Lab report due', 'low: ']);
  });

  it('don’t bring up the next date on the day one is ticked off', () => {
    const events = [ev('deca0', today, 'DECA', CLUBS, '15:30', 'deca'), ev('deca1', d(7), 'DECA', CLUBS, '15:30', 'deca')];
    const state = { [today]: { done: { 'gcal:deca0': NOW } } };
    expect(boardTasks(world({ events, state }).board)).toEqual([]);
    expect(list({ events, state }, d(1))[2]).toBe('low: 25 DECA');
  });

  it('keep showing the next date after one was ticked off early', () => {
    const events = [ev('deca0', d(2), 'DECA', CLUBS, '15:30', 'deca'), ev('deca1', d(9), 'DECA', CLUBS, '15:30', 'deca')];
    const tasks = { 'gcal:deca0': { finishedAt: NOW } };
    expect(boardTasks(world({ events, tasks }).board)).toEqual([]);
    for (const n of [1, 2, 3]) expect(boardTasks(world({ events, tasks }, d(n)).board).map((t) => t.due)).toEqual([d(9)]);
  });

  it('show the next one when this one was dismissed, and beside one that was missed', () => {
    const next = ev('deca1', d(7), 'DECA', CLUBS, '15:30', 'deca');
    const dismissed = world({ events: [ev('deca0', today, 'DECA', CLUBS, '15:30', 'deca'), next], state: { [today]: { dismissed: { 'gcal:deca0': NOW } } } });
    expect(boardTasks(dismissed.board).map((t) => t.due)).toEqual([d(7)]);
    expect(dismissed.board.dismissed.map((t) => [t.title, t.date])).toEqual([['DECA', today]]);

    const carry: CarryFile = {
      date: today,
      from: d(-1),
      tasks: [{ id: 'carry:gcal:deca9', originalId: 'gcal:deca9', title: 'DECA', colorKey: 'event:9', firstDate: d(-1), eventId: 'deca9', recurringEventId: 'deca' }],
    };
    expect(boardTasks(world({ events: [next], carry }).board).map((t) => t.due)).toEqual([d(-1), d(7)]);
  });
});

describe('ticking off', () => {
  it('removes a one-off task for good, on any day', () => {
    const events = [ev('mail', d(5), 'Email sponsors', HACK)];
    const state = { [d(5)]: { done: { 'gcal:mail': NOW } } };
    const { board } = world({ events, state });
    expect(boardTasks(board)).toEqual([]);
    expect(board.done.map((t) => t.title)).toEqual(['Email sponsors']);
    const tomorrow = world({ events, state }, d(1)).board;
    expect(boardTasks(tomorrow)).toEqual([]);
    expect(tomorrow.done).toEqual([]);
  });

  it('clears an ongoing task for the day, and brings it back the next', () => {
    const events = [ev('essay', d(6), 'Essay due', SCHOOL)];
    const tasks = { 'gcal:essay': { days: { [today]: NOW } } };
    const { board } = world({ events, tasks });
    expect(boardTasks(board)).toEqual([]);
    expect(board.done).toMatchObject([{ title: 'Essay due', done: true, final: false, date: d(6) }]);
    expect(boardTasks(world({ events, tasks }, d(1)).board)).toMatchObject([{ title: 'Essay due', done: false, daysLeft: 5 }]);
  });

  it('finishes an ongoing task ticked off the day before it’s due', () => {
    const events = [ev('essay', d(6), 'Essay due', SCHOOL)];
    expect(boardTasks(world({ events }, d(4)).board)[0]!.final).toBe(false);
    expect(boardTasks(world({ events }, d(5)).board)[0]!.final).toBe(true);
    const tasks = { 'gcal:essay': { finishedAt: `${d(5)}T15:00:00Z` } };
    for (const n of [5, 6, 7]) expect(boardTasks(world({ events, tasks }, d(n)).board)).toEqual([]);
  });

  it('handles an event that lasts several days as one task, due on its last day', () => {
    const events = [{ ...ev('trip', d(-1), 'Science fair', SCHOOL), end: d(4) }];
    const before = boardTasks(world({ events }).board);
    expect(before).toMatchObject([{ title: 'Science fair', due: d(3), date: today, ongoing: true, final: false }]);

    const worked = { 'gcal:trip': { days: { [today]: NOW } } };
    expect(boardTasks(world({ events, tasks: worked }).board)).toEqual([]);
    expect(boardTasks(world({ events, tasks: worked }, d(1)).board)).toHaveLength(1);

    const finished = { 'gcal:trip': { finishedAt: `${d(2)}T15:00:00Z` } };
    expect(world({ events, tasks: finished }, d(2)).board.done).toHaveLength(1);
    const lastDay = world({ events, tasks: finished }, d(3));
    expect(boardTasks(lastDay.board)).toEqual([]);
    expect(lastDay.board.done).toEqual([]);
    expect(computeCarry(lastDay.views[0]!, d(4)).tasks).toEqual([]);
  });

  it('doesn’t count a day as done because the task was finished later', () => {
    const events = [{ ...ev('trip', today, 'Science fair', SCHOOL), end: d(2) }];
    const tasks = { 'gcal:trip': { finishedAt: `${d(1)}T04:40:00Z` } };
    expect(world({ events, tasks }).views[0]!.allDone).toBe(false);
    expect(world({ events, tasks }, d(1)).views[0]!.allDone).toBe(true);
  });

  it('doesn’t lose an ongoing task whose deadline moved to a day it was ticked off for', () => {
    const events = [ev('essay', today, 'Essay due', SCHOOL)];
    const { board, views } = world({ events, tasks: { 'gcal:essay': { days: { [today]: NOW } } } });
    expect(boardTasks(board)).toHaveLength(1);
    expect(computeCarry(views[0]!, d(1)).tasks).toHaveLength(1);
  });
});

describe('events that cross midnight', () => {
  const party = { ...ev('party', d(2), 'Party', HACK, '23:00'), end: `${d(3)}T00:30:00-04:00` };
  const hackathon = { ...ev('hack', today, 'Hackathon', HACK, '18:00'), end: `${d(2)}T16:00:00-04:00` };
  const label = (w: World, on: string, withTime = false) => boardTasks(world(w, on).board).map((t) => dueLabel(t, on, TZ, '24h', withTime));

  it('are one-off when they’re over within a day', () => {
    expect(boardTasks(world({ events: [party] }).board)).toMatchObject([{ title: 'Party', due: d(2), ongoing: false, final: true }]);
    expect(label({ events: [party] }, today, true)).toEqual(['Tue 23:00']);
    // Not due "today at 23:00" once it's over.
    expect(boardTasks(world({ events: [party] }, d(3)).board)).toMatchObject([{ due: d(2), daysLeft: -1 }]);
    expect(label({ events: [party] }, d(3))).toEqual(['Tue']);
  });

  it('are due at their end when they last longer', () => {
    expect(boardTasks(world({ events: [hackathon] }).board)).toMatchObject([{ due: d(2), ongoing: true, final: false }]);
    expect(label({ events: [hackathon] }, today, true)).toEqual(['Tue 16:00']);
    expect(label({ events: [hackathon] }, d(2))).toEqual(['16:00']);
  });
});

describe('the owner’s choices', () => {
  it('apply to a task, and to every date of a repeating one', () => {
    const events = [ev('mail', d(5), 'Email sponsors', HACK), ev('deca1', d(1), 'DECA', CLUBS, '15:30', 'deca')];
    const tasks = { 'gcal:mail': { importance: 'low' }, 'series:deca': { importance: 'high' } } as const;
    expect(list({ events, tasks })).toEqual(['high: 19 DECA', 'medium: ', 'low: 23 Email sponsors']);
    expect(boardTasks(world({ events, tasks }).board)[0]!.chosen).toEqual({ importance: 'high', ongoing: undefined });
  });

  it('turn a category once listed "first" into an important one', () => {
    const stored = { categories: [{ colorKey: 'event:5', name: 'Hackathon', order: 0, onWallpaper: true, upcoming: 'priority' }] } as unknown as Settings;
    expect(withDefaults(stored).categories).toEqual([{ colorKey: 'event:5', name: 'Hackathon', order: 0, onWallpaper: true, importance: 'high' }]);
  });
});

describe('dueLabel', () => {
  it('is a time today, a day after that, and the missed day when overdue', () => {
    const events = [
      ev('a', today, 'Now', HACK, '15:00'),
      ev('b', today, 'Any time', HACK),
      ev('c', d(2), 'Soon', HACK, '09:00'),
      ev('e', d(11), 'Later', HACK),
    ];
    const byTitle = Object.fromEntries(boardTasks(world({ events }).board).map((t) => [t.title, t]));
    const label = (title: string, withTime = false) => dueLabel(byTitle[title]!, today, TZ, '24h', withTime);
    expect([label('Now'), label('Any time'), label('Soon'), label('Soon', true), label('Later', true)]).toEqual(['15:00', 'today', 'Tue', 'Tue 09:00', 'Oct 29']);
  });
});

describe('remindersFor', () => {
  it('lists unfinished tasks with a time, once each, on the day they start', () => {
    const events = [
      ev('call', today, 'Sponsor call', HACK, '19:00'),
      ev('early', today, 'Standup', HACK, '09:00'),
      ev('done', today, 'Finished', HACK, '12:00'),
      ev('allday', today, 'All day', HACK),
      ev('deca1', d(3), 'DECA', CLUBS, '15:30', 'deca'),
      ev('deca2', d(10), 'DECA', CLUBS, '15:30', 'deca'),
      { ...ev('camp', d(1), 'Camp', HACK, '08:00'), end: `${d(4)}T12:00:00-04:00` },
    ];
    const { views } = world({ events, state: { [today]: { done: { 'gcal:done': NOW } } } });
    expect(remindersFor(views).map((r) => `${r.date.slice(8)} ${r.title}`)).toEqual(['18 Standup', '18 Sponsor call', '19 Camp', '21 DECA', '28 DECA']);
  });
});
