/**
 * Writes a made-up few weeks into a local data folder, so the web app
 * can run without Google or GitHub (set DATA_DIR in apps/web/.env.local).
 *
 *   npx tsx scripts/seed-local.ts [--data-dir data-local]
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  addDays,
  atLocalTime,
  todayIn,
  type CalendarEvent,
  type CalendarSnapshot,
  type CalendarsFile,
  type Settings,
} from '@reminder/shared';

const { values } = parseArgs({ options: { 'data-dir': { type: 'string', default: 'data-local' } } });
const dir = path.resolve(values['data-dir']!);
const TZ = 'America/Toronto';
const today = todayIn(TZ);
const tomorrow = addDays(today, 1);

let n = 0;
function ev(date: string, title: string, colorId: string | undefined, start?: string, end?: string): CalendarEvent {
  n += 1;
  const base = { id: `seed${n}${date.replaceAll('-', '')}`, calendarId: 'me@example.com', title, ...(colorId ? { colorId } : {}) };
  return start
    ? { ...base, allDay: false, start: atLocalTime(date, start, TZ).toISOString(), end: atLocalTime(date, end!, TZ).toISOString() }
    : { ...base, allDay: true, start: date, end: addDays(date, 1) };
}

async function write(rel: string, data: unknown) {
  const file = path.join(dir, rel);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`wrote ${file}`);
}

const calendars: CalendarsFile = {
  timezone: TZ,
  calendars: [
    { id: 'me@example.com', name: 'Main calendar', color: '#9fc6e7', accessRole: 'owner', primary: true, timeZone: TZ, selected: true },
    { id: 'en.canadian#holiday@group.v.calendar.google.com', name: 'Holidays in Canada', color: '#16a765', accessRole: 'reader', primary: false, selected: true },
  ],
};

const settings: Settings = {
  clock: '12h',
  categories: [
    { colorKey: 'event:9', name: 'Work', order: 0, onWallpaper: true },
    { colorKey: 'event:10', name: 'Health', order: 1, onWallpaper: true },
    { colorKey: 'event:5', name: 'Errands', order: 2, onWallpaper: true },
    { colorKey: 'event:3', name: 'Personal', order: 3, onWallpaper: true },
  ],
  calendars: { excluded: [] },
  wallpaper: { safeTop: 0.3, safeBottom: 0.12, fontScale: 1, panel: false },
};

const day = (date: string, events: CalendarEvent[]): CalendarSnapshot => ({ date, timezone: TZ, events });

async function main() {
  await write('calendars.json', calendars);
  await write('settings.json', settings);
  await write(
    `calendar/${today}.json`,
    day(today, [
      ev(today, 'Standup', '9', '09:00', '09:15'),
      ev(today, 'Finish quarterly report draft', '9', '10:00', '12:00'),
      ev(today, 'Design review', '9', '14:00', '15:00'),
      ev(today, 'Gym', '10', '18:00', '19:00'),
      ev(today, 'Take vitamins', '10'),
      ev(today, 'Pick up dry cleaning', '5', '16:30', '17:00'),
      ev(today, 'Call Mum', '3', '20:00', '20:30'),
      ev(today, 'Water the plants', undefined),
    ]),
  );
  await write(
    `calendar/${tomorrow}.json`,
    day(tomorrow, [
      ev(tomorrow, 'Long run', '10', '08:00', '09:30'),
      ev(tomorrow, 'Brunch with Sam', '3', '11:00', '12:30'),
      ev(tomorrow, 'Prep slides for Monday', '9', '16:00', '17:00'),
    ]),
  );

  // Later days. The book club repeats weekly, so it shows once.
  const later = (n: number) => addDays(today, n);
  const bookClub = (date: string) => ({ ...ev(date, 'Book club', '3', '19:00', '20:30'), recurringEventId: 'seed-book-club' });
  // Lasts four days: one ongoing task, due on the last.
  const course = { ...ev(later(5), 'First aid course', '10'), end: later(9) };
  await write(`calendar/${later(3)}.json`, day(later(3), [bookClub(later(3)), ev(later(3), 'Quarterly report due', '9')]));
  await write(`calendar/${later(5)}.json`, day(later(5), [course]));
  await write(`calendar/${later(6)}.json`, day(later(6), [course, ev(later(6), 'Renew passport', '5')]));
  await write(`calendar/${later(7)}.json`, day(later(7), [course]));
  await write(`calendar/${later(8)}.json`, day(later(8), [course]));
  await write(`calendar/${later(10)}.json`, day(later(10), [bookClub(later(10))]));
  await write(`calendar/${later(20)}.json`, day(later(20), [ev(later(20), 'Conference presentation', '9', '10:00', '10:45')]));
}

main();
