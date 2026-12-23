/**
 * Renders the lock-screen image for a made-up day, to preview the design.
 *
 *   npx tsx scripts/render-sample.ts [--out sample.jpg] [--mode today|done|busy] [--at 14:20]
 *     [--overlay dark|light]   only the list, transparent, as an animated wallpaper draws it (WebP)
 */
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  addDays,
  atLocalTime,
  buildBoard,
  buildDayView,
  defaultSettings,
  localDateOf,
  type CalendarEvent,
  type CarryFile,
  type DayState,
  type Settings,
  type TasksFile,
} from '@reminder/shared';
import { buildWallpaperModel } from '../lib/wallpaper/model';
import { renderOverlay, renderWallpaper, wallpaperEtag } from '../lib/wallpaper/render';

const { values } = parseArgs({
  options: {
    out: { type: 'string', default: 'sample.jpg' },
    mode: { type: 'string', default: 'today' },
    at: { type: 'string', default: '14:20' },
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '3200' },
    overlay: { type: 'string' },
  },
});

const TZ = 'America/Toronto';
const today = '2026-10-17';

const settings: Settings = {
  ...defaultSettings(),
  categories: [
    { colorKey: 'event:9', name: 'School', order: 1, onWallpaper: true },
    { colorKey: 'event:2', name: 'Work', order: 2, onWallpaper: true },
    { colorKey: 'event:5', name: 'Clubs', order: 3, onWallpaper: true },
    { colorKey: 'event:3', name: 'Personal', order: 4, onWallpaper: true },
  ],
};

let n = 0;
function ev(date: string, title: string, colorId: string, start?: string, end?: string): CalendarEvent {
  n += 1;
  return start
    ? { id: `e${n}`, calendarId: 'me', title, colorId, allDay: false, start: atLocalTime(date, start, TZ).toISOString(), end: atLocalTime(date, end!, TZ).toISOString() }
    : { id: `e${n}`, calendarId: 'me', title, colorId, allDay: true, start: date, end: date };
}

const weekly = (date: string, title: string, colorId: string, start: string, end: string): CalendarEvent => ({
  ...ev(date, title, colorId, start, end),
  recurringEventId: title,
});

const day = (n: number) => addDays(today, n);
const events = [
  ev(today, 'Physics lab due', '9', '09:00', '10:00'),
  ev(today, 'Design review with Priya', '2', '14:00', '15:00'),
  ev(today, 'Reply to landlord email', '3'),
  weekly(today, 'Robotics club', '5', '16:30', '17:30'),
  ev(today, 'Call Mum', '3', '20:00', '20:30'),
  ev(day(1), 'Chemistry quiz', '9', '10:45', '11:15'),
  ev(day(2), 'Send the Acme invoice', '2'),
  ev(day(4), 'History essay due', '9'),
  { ...ev(day(-1), 'Science fair project', '9'), end: day(7) },
  ev(day(5), 'Haircut', '3', '17:30', '18:00'),
  weekly(day(7), 'Robotics club', '5', '16:30', '17:30'),
  ev(day(9), 'Data presentation', '9', '13:00', '13:30'),
  ev(day(11), 'Renew passport', '3'),
  ev(day(12), 'Debate tournament', '5'),
  ev(day(20), 'English portfolio', '9'),
  ...(values.mode === 'busy'
    ? [
        ev(today, 'Plan sprint goals for next week', '2', '15:30', '16:00'),
        ev(today, 'Buy groceries', '3'),
        ev(today, 'Return library books', '3'),
        ev(day(1), 'Dentist', '3', '12:30', '13:00'),
        ev(day(2), 'Calculus homework', '9'),
        ev(day(2), 'Bake sale posters', '5'),
        ev(day(3), 'Budget meeting', '5', '15:00', '16:00'),
        ev(day(3), 'Update the résumé', '2'),
        ev(day(5), 'Geography field notes', '9'),
        ev(day(6), 'Dinner with Alex', '3', '19:00', '21:00'),
        ev(day(8), 'French oral test', '9'),
        ev(day(10), 'Volunteer hours form', '9'),
        ev(day(13), 'Team offsite', '2'),
        ev(day(14), 'Order club hoodies', '5'),
        ev(day(16), 'Economics report', '9'),
        ev(day(18), 'Car service', '3'),
        ev(day(22), 'Concert', '3', '19:00', '22:00'),
        ev(day(25), 'Scholarship application', '9'),
      ]
    : []),
];

const carry: CarryFile = {
  date: today,
  from: '2026-10-16',
  tasks: [{ id: 'carry:local:tax', originalId: 'local:tax', title: 'File tax receipts', colorKey: 'event:3', firstDate: '2026-10-15' }],
};

const eventsOn = (date: string) => events.filter((e) => (e.allDay ? e.start <= date && date <= e.end : localDateOf(e.start, TZ) === date));
const ticked = values.mode === 'done' ? [...eventsOn(today).map((e) => `gcal:${e.id}`), 'carry:local:tax'] : ['gcal:e1'];
const state: DayState = { date: today, done: Object.fromEntries(ticked.map((id) => [id, atLocalTime(today, '08:00', TZ).toISOString()])), dismissed: {}, added: [] };
// Ticked off for today; it's back tomorrow.
const tasks: TasksFile = { tasks: { 'gcal:e8': { days: { [today]: atLocalTime(today, '08:00', TZ).toISOString() } } } };

const views = Array.from({ length: 31 }, (_, i) => day(i)).map((date) =>
  buildDayView({
    date,
    timezone: TZ,
    calendar: { date, timezone: TZ, events: eventsOn(date) },
    carry: date === today ? carry : null,
    state: date === today ? state : null,
    tasks,
    settings,
  }),
);

const model = buildWallpaperModel(buildBoard(views[0]!, views.slice(1)), views[0]!, {
  width: Number(values.width),
  height: Number(values.height),
  now: atLocalTime(today, values.at!, TZ),
  streak: 4,
  clock: settings.clock,
  wallpaper: settings.wallpaper,
});

async function main() {
  const t0 = Date.now();
  if (values.overlay) {
    const { image, ...at } = await renderOverlay(model, values.overlay === 'light' ? 'light' : 'dark');
    await writeFile(values.out!, image);
    console.log(`${values.out}: ${(image.length / 1024).toFixed(0)} KB in ${Date.now() - t0} ms, ${JSON.stringify(at)}`);
    return;
  }
  const jpeg = await renderWallpaper(model);
  await writeFile(values.out!, jpeg);
  console.log(`${values.out}: ${(jpeg.length / 1024).toFixed(0)} KB in ${Date.now() - t0} ms, font ${model.font}px, etag ${wallpaperEtag(model)}`);
}

main();
