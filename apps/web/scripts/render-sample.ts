/**
 * Renders the lock-screen image for a made-up day, to preview the design.
 *
 *   npx tsx scripts/render-sample.ts [--out sample.jpg] [--mode today|tomorrow|busy] [--at 14:20]
 */
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  addDays,
  atLocalTime,
  buildDayView,
  defaultSettings,
  focusDay,
  localDateOf,
  upcomingTasks,
  type CalendarEvent,
  type CarryFile,
  type DayState,
  type Settings,
} from '@reminder/shared';
import { buildWallpaperModel } from '../lib/wallpaper/model';
import { renderWallpaper, wallpaperEtag } from '../lib/wallpaper/render';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'sample.jpg' },
    mode: { type: 'string', default: 'today' },
    at: { type: 'string', default: '14:20' },
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '3200' },
  },
});

const TZ = 'America/Toronto';
const today = '2026-10-17';
const tomorrow = '2026-10-18';

const settings: Settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'event:9', name: 'Work', order: 1, onWallpaper: true, upcoming: 'priority' },
    { colorKey: 'event:10', name: 'Health', order: 2, onWallpaper: true },
    { colorKey: 'event:5', name: 'Errands', order: 3, onWallpaper: true },
    { colorKey: 'event:3', name: 'Personal', order: 4, onWallpaper: true, upcoming: 'once' },
  ],
};

let n = 0;
function ev(date: string, title: string, colorId: string, start?: string, end?: string): CalendarEvent {
  n += 1;
  return start
    ? { id: `e${n}`, calendarId: 'me', title, colorId, allDay: false, start: atLocalTime(date, start, TZ).toISOString(), end: atLocalTime(date, end!, TZ).toISOString() }
    : { id: `e${n}`, calendarId: 'me', title, colorId, allDay: true, start: date, end: date };
}

const daily = (date: string, title: string, colorId: string, start?: string, end?: string): CalendarEvent => ({
  ...ev(date, title, colorId, start, end),
  recurringEventId: title,
});

const busy = values.mode === 'busy';
const todayEvents = [
  daily(today, 'Standup', '9', '09:00', '09:15'),
  ev(today, 'Finish quarterly report draft', '9', '10:00', '12:00'),
  ev(today, 'Design review with Priya', '9', '14:00', '15:00'),
  ev(today, 'Reply to landlord email', '9'),
  ev(today, 'Gym — legs', '10', '18:00', '19:00'),
  daily(today, 'Take vitamins', '10'),
  ev(today, 'Pick up dry cleaning', '5', '16:30', '17:00'),
  ev(today, 'Call Mum', '3', '20:00', '20:30'),
  ...(busy
    ? [
        ev(today, '1:1 with manager', '9', '11:00', '11:30'),
        ev(today, 'Code review backlog', '9', '15:30', '16:30'),
        ev(today, 'Plan sprint goals for next week', '9', '16:30', '17:00'),
        ev(today, 'Stretching', '10', '07:00', '07:20'),
        ev(today, 'Meal prep for the week', '10', '19:30', '20:30'),
        ev(today, 'Buy groceries', '5'),
        ev(today, 'Return library books', '5'),
        ev(today, 'Post office', '5', '12:30', '13:00'),
        ev(today, 'Book dentist appointment', '3'),
        ev(today, 'Read 30 pages', '3', '21:30', '22:00'),
      ]
    : []),
];
const tomorrowEvents = [
  ev(tomorrow, 'Long run', '10', '08:00', '09:30'),
  ev(tomorrow, 'Brunch with Sam', '3', '11:00', '12:30'),
  ev(tomorrow, 'Water the plants', '5'),
  ev(tomorrow, 'Prep slides for Monday', '9', '16:00', '17:00'),
  daily(tomorrow, 'Take vitamins', '10'),
];

// The two weeks after that, for "Coming up". Repeats show once.
const day = (n: number) => addDays(today, n);
const laterEvents = [
  ...[2, 3, 4, 5, 6, 9, 10, 11, 12, 13].flatMap((n) => [daily(day(n), 'Standup', '9', '09:00', '09:15'), daily(day(n), 'Take vitamins', '10')]),
  ev(day(2), 'Send the Acme invoice', '9'),
  ev(day(3), 'Book club', '3', '19:00', '20:30'),
  ev(day(4), 'Quarterly report due', '9'),
  ev(day(5), 'Haircut', '5', '17:30', '18:00'),
  ev(day(6), 'Dinner with Alex', '3', '19:00', '21:00'),
  ev(day(10), 'Book club', '3', '19:00', '20:30'),
  ev(day(11), 'Renew passport', '5'),
  ev(day(12), 'Team offsite', '9'),
];

const carry: CarryFile = {
  date: today,
  from: '2026-10-16',
  tasks: [{ id: 'carry:local:tax', originalId: 'local:tax', title: 'File tax receipts', colorKey: 'event:3', firstDate: '2026-10-15' }],
};

const allDoneState = (events: CalendarEvent[]): DayState => ({
  date: today,
  done: Object.fromEntries([...events.map((e) => `gcal:${e.id}`), 'carry:local:tax'].map((id) => [id, 'x'])),
  dismissed: {},
  added: [],
});

const state: DayState =
  values.mode === 'tomorrow'
    ? allDoneState(todayEvents)
    : { date: today, done: { 'gcal:e1': 'x', 'gcal:e2': 'x', 'gcal:e4': 'x', 'gcal:e6': 'x' }, dismissed: {}, added: [] };

const todayView = buildDayView({ date: today, timezone: TZ, calendar: { date: today, timezone: TZ, events: todayEvents }, carry, state, settings });
const viewOf = (date: string, events: CalendarEvent[]) =>
  buildDayView({ date, timezone: TZ, calendar: { date, timezone: TZ, events }, carry: null, state: null, settings });
const tomorrowView = viewOf(tomorrow, tomorrowEvents);
const laterViews = Array.from({ length: 13 }, (_, i) => day(i + 2)).map((d) => viewOf(d, laterEvents.filter((e) => localDateOf(e.start, TZ) === d)));
const focus = focusDay(todayView, tomorrowView);

const model = buildWallpaperModel(focus, {
  width: Number(values.width),
  height: Number(values.height),
  now: atLocalTime(today, values.at!, TZ),
  streak: 4,
  clock: settings.clock,
  wallpaper: settings.wallpaper,
  upcoming: upcomingTasks(focus.view, [tomorrowView, ...laterViews]),
});

async function main() {
  const t0 = Date.now();
  const jpeg = await renderWallpaper(model);
  await writeFile(values.out!, jpeg);
  console.log(`${values.out}: ${(jpeg.length / 1024).toFixed(0)} KB in ${Date.now() - t0} ms, font ${model.font}px, etag ${wallpaperEtag(model)}`);
}

main();
