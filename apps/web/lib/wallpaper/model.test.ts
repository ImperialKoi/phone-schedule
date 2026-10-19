import { describe, expect, it } from 'vitest';
import { addDays, buildDayView, defaultSettings, focusDay, upcomingTasks, type CalendarEvent } from '@reminder/shared';
import { buildWallpaperModel } from './model';

const TZ = 'America/Toronto';
const today = '2026-10-18';
const settings = defaultSettings();

function day(date: string, titles: string[]) {
  const events: CalendarEvent[] = titles.map((title, i) => ({
    id: `${date}-${i}`,
    calendarId: 'me@example.com',
    title,
    colorId: '9',
    allDay: false,
    start: `${date}T${String(8 + (i % 12)).padStart(2, '0')}:00:00-04:00`,
    end: `${date}T${String(8 + (i % 12)).padStart(2, '0')}:30:00-04:00`,
  }));
  return buildDayView({ date, timezone: TZ, calendar: { date, timezone: TZ, events }, carry: null, state: null, settings });
}

const later = Array.from({ length: 14 }, (_, i) => addDays(today, i + 1)).map((d) => day(d, [`Task on ${d}`, `Other on ${d}`]));

function model(todayTitles: string[], withUpcoming = true) {
  const focus = focusDay(day(today, todayTitles), later[0]!);
  return buildWallpaperModel(focus, {
    width: 1440,
    height: 3200,
    now: new Date(`${today}T07:00:00-04:00`),
    streak: 0,
    clock: '24h',
    wallpaper: settings.wallpaper,
    upcoming: withUpcoming ? upcomingTasks(focus.view, later) : [],
  });
}

describe('buildWallpaperModel', () => {
  it('fills the room under the day with later tasks, without changing the day', () => {
    const filled = model(['Standup', 'Gym']);
    const alone = model(['Standup', 'Gym'], false);
    expect(filled.font).toBe(alone.font);
    expect(filled.sections).toEqual(alone.sections);
    expect(filled.upcoming.length).toBeGreaterThan(5);
    expect(filled.upcoming.length).toBeLessThan(28);
    expect(filled.upcoming[0]).toMatchObject({ title: 'Task on 2026-10-19', label: 'Mon' });
  });

  it('fits fewer later tasks under a longer day, and none when the day itself is cut short', () => {
    const short = model(['One']).upcoming.length;
    const longer = model(['One', 'Two', 'Three', 'Four', 'Five']).upcoming.length;
    expect(longer).toBeLessThan(short);
    expect(model(Array.from({ length: 40 }, (_, i) => `Task ${i}`)).upcoming).toEqual([]);
  });

  it('labels days a week or more away by date, and widens the time column for them', () => {
    const m = model(['One']);
    const labels = m.upcoming.map((u) => u.label);
    expect(labels).toContain('Sat');
    expect(labels).toContain('Oct 25');
    expect(m.timeColumn).toBeGreaterThan(model(['One'], false).timeColumn);
  });
});
