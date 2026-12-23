import { describe, expect, it } from 'vitest';
import { addDays, buildBoard, buildDayView, defaultSettings, type CalendarEvent, type DayState } from '@reminder/shared';
import { buildWallpaperModel } from './model';

const TZ = 'America/Toronto';
const today = '2026-10-18';
const settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'event:9', name: 'Work', order: 0, onWallpaper: true },
    { colorKey: 'event:5', name: 'Home', order: 1, onWallpaper: true },
    { colorKey: 'event:8', name: 'Hidden', order: 2, onWallpaper: false },
  ],
};

function ev(n: number, title: string, colorId = '9', time?: string): CalendarEvent {
  const date = addDays(today, n);
  const base = { id: `${title}-${n}`, calendarId: 'me@example.com', title, colorId };
  return time
    ? { ...base, allDay: false, start: `${date}T${time}:00-04:00`, end: `${date}T${time.slice(0, 2)}:30:00-04:00` }
    : { ...base, allDay: true, start: date, end: addDays(date, 1) };
}

function model(events: CalendarEvent[], state: Partial<DayState> = {}) {
  const views = Array.from({ length: 31 }, (_, i) => addDays(today, i)).map((date) =>
    buildDayView({
      date,
      timezone: TZ,
      calendar: { date, timezone: TZ, events: events.filter((e) => e.start.slice(0, 10) === date) },
      carry: null,
      state: date === today ? { date, done: {}, dismissed: {}, added: [], ...state } : null,
      settings,
    }),
  );
  return buildWallpaperModel(buildBoard(views[0]!, views.slice(1)), views[0]!, {
    width: 1440,
    height: 3200,
    now: new Date(`${today}T09:10:00-04:00`),
    streak: 0,
    clock: '24h',
    wallpaper: settings.wallpaper,
  });
}

const shown = (m: ReturnType<typeof model>) => m.groups.reduce((n, g) => n + g.tasks.length, 0);
const chores = (n: number) => Array.from({ length: n }, (_, i) => ev(i % 28, `Chore ${i}`, i % 2 ? '9' : '5'));

describe('buildWallpaperModel', () => {
  it('groups tasks from every day by priority, each in its category colour', () => {
    const m = model([ev(0, 'Standup', '9', '09:00'), ev(5, 'Water plants', '5'), ev(20, 'Book flights', '5')]);
    expect(m.groups.map((g) => [g.name, ...g.tasks.map((t) => `${t.label} ${t.title}`)])).toEqual([
      ['High priority', '09:00 Standup'],
      ['Medium priority', 'Fri Water plants'],
      ['Low priority', 'Nov 7 Book flights'],
    ]);
    expect(m.groups[0]!.tasks[0]).toMatchObject({ color: '#3F51B5', mark: 'now' });
    expect(m.legend.map((c) => c.name)).toEqual(['Work', 'Home']);
    expect(m.subline).toBe('October 18 · 1 due today');
  });

  it('shrinks the text to fit everything before leaving anything out', () => {
    const few = model(chores(5));
    const many = model(chores(22));
    expect(shown(many)).toBe(22);
    expect(many.more).toBe(0);
    expect(many.font).toBeLessThan(few.font);
  });

  it('leaves out the least pressing tasks when not everything fits, and says how many', () => {
    const m = model([...chores(60), ev(0, 'Urgent')]);
    expect(m.more).toBeGreaterThan(0);
    expect(shown(m) + m.more).toBe(61);
    expect(shown(m)).toBeGreaterThan(20);
    expect(m.groups[0]!.tasks.map((t) => t.title)).toContain('Urgent');
    expect(m.legend).toEqual([]);
  });

  it('leaves out low priority first, then medium', () => {
    const some = (title: string, days: number, n: number) => Array.from({ length: n }, (_, i) => ev(days, `${title}${i}`));
    const groups = (high: number) => {
      const m = model([...some('Low', 25, 10), ...some('Medium', 5, 10), ...some('High', 0, high)]);
      expect(m.more).toBeGreaterThan(0);
      return m.groups.map((g) => [g.name, g.tasks.length]);
    };
    expect(groups(10)).toEqual([['High priority', 10], ['Medium priority', 10], ['Low priority', expect.any(Number)]]);
    expect(groups(20)).toEqual([['High priority', 20], ['Medium priority', expect.any(Number)]]);
  });

  it('drops ticked-off tasks and categories kept off the lock screen', () => {
    const m = model([ev(0, 'Done'), ev(1, 'Secret', '8'), ev(1, 'Open')], { done: { 'gcal:Done-0': `${today}T12:00:00Z` } });
    expect(m.groups.flatMap((g) => g.tasks.map((t) => t.title))).toEqual(['Open']);
    expect(m.banner).toBe('All done for today');
  });
});
