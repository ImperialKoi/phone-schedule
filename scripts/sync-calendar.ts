/**
 * Pulls the events from today on from Google Calendar into a checkout of the
 * `data` branch: a file for each of the next 30 days, and for each later day
 * with something on it. On the first run of a new day it also writes
 * that day's rollover file and adds the finished day to the stats.
 *
 * Only writes files the sync owns (calendar/, calendars.json, carry/,
 * stats.json); the workflow commits and pushes them.
 *
 *   GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… GOOGLE_REFRESH_TOKEN=… \
 *     npx tsx scripts/sync-calendar.ts --data-dir ./data [--dry-run] [--today 2026-10-17]
 *
 * --offline skips Google and only does the rollover and stats, using the
 * calendar files already in the folder (handy for testing).
 */
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  CATCH_UP_DAYS,
  DEFAULT_TIMEZONE,
  LOOKAHEAD_DAYS,
  addDayToStats,
  addDays,
  buildDayView,
  computeCarry,
  dayBounds,
  emptyStats,
  eventsElsewhere,
  isISODate,
  localDateOf,
  summarizeDay,
  todayIn,
  withDefaults,
  type CalendarEvent,
  type CalendarSnapshot,
  type CalendarsFile,
  type CarryFile,
  type DayState,
  type ISODate,
  type Settings,
  type StatsFile,
  type TasksFile,
} from '@reminder/shared';
import {
  listCalendars,
  listEvents,
  listLaterEvents,
  normalizeEvent,
  refreshAccessToken,
  sortEvents,
  toCalendarInfo,
} from '@reminder/shared/google';

/** Holidays, birthdays and week numbers aren't tasks, and would roll over every day. */
const NOT_TASKS = /#(holiday|contacts|weeknum)@group\.v\.calendar\.google\.com$/;

const { values: args } = parseArgs({
  options: {
    'data-dir': { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    offline: { type: 'boolean', default: false },
    today: { type: 'string' },
  },
});

const dryRun = args['dry-run'];
const dataDir = path.resolve(args['data-dir'] ?? 'data');
const changed: string[] = [];

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}`);
  return v;
}

async function readJson<T>(rel: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(path.join(dataDir, rel), 'utf8')) as T;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

/** Writes pretty JSON, but only when the content differs, so unchanged runs make no commit. */
async function writeJson(rel: string, data: unknown): Promise<void> {
  const file = path.join(dataDir, rel);
  const next = `${JSON.stringify(data, null, 2)}\n`;
  const prev = await readFile(file, 'utf8').catch(() => null);
  if (prev === next) return;
  changed.push(rel);
  if (dryRun) return;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, next);
  await rename(`${file}.tmp`, file);
}

/** The days with a file in a folder, from `first` on. */
async function storedDates(folder: string, first: ISODate): Promise<ISODate[]> {
  const names = await readdir(path.join(dataDir, folder)).catch(() => [] as string[]);
  return names.map((n) => n.replace(/\.json$/, '')).filter((d) => isISODate(d) && d >= first);
}

/** How long the later days may take. The next month matters more, and isn't saved until this is done. */
const LATER_TIMEOUT_MS = 45_000;

/** Today and the days that always get a file. */
const datesFrom = (today: ISODate) => Array.from({ length: LOOKAHEAD_DAYS + 1 }, (_, i) => addDays(today, i));

async function syncCalendar(settings: Settings, todayOverride?: ISODate) {
  const token = await refreshAccessToken({
    clientId: env('GOOGLE_CLIENT_ID'),
    clientSecret: env('GOOGLE_CLIENT_SECRET'),
    refreshToken: env('GOOGLE_REFRESH_TOKEN'),
  });

  const calendars = (await listCalendars(token)).map(toCalendarInfo);
  const primary = calendars.find((c) => c.primary);
  const timezone = settings.timezone ?? primary?.timeZone ?? DEFAULT_TIMEZONE;
  const included = calendars.filter(
    (c) => c.selected && !NOT_TASKS.test(c.id) && !settings.calendars.excluded.includes(c.id),
  );

  const today = todayOverride ?? todayIn(timezone);
  const dates = datesFrom(today);
  const from = dayBounds(today, timezone).start;
  const to = dayBounds(dates.at(-1)!, timezone).end;
  const perCalendar = await Promise.all(
    included.map(async (cal) => ({ cal, items: await listEvents(token, cal.id, from, to, timezone) })),
  );
  for (const date of dates) {
    const bounds = dayBounds(date, timezone);
    const events = perCalendar.flatMap(({ cal, items }) => items.flatMap((e) => normalizeEvent(e, cal.id, date, bounds) ?? []));
    const snapshot: CalendarSnapshot = { date, timezone, events: sortEvents(events) };
    await writeJson(`calendar/${date}.json`, snapshot);
    console.log(`${date}: ${snapshot.events.length} events from ${included.length} calendars`);
    if (dryRun) for (const e of snapshot.events) console.log(`  ${e.allDay ? 'all day' : e.start.slice(11, 16)}  ${e.title}  [${e.colorId ?? 'calendar colour'}]`);
  }

  let laterSyncedOn = (await readJson<CalendarsFile>('calendars.json'))?.laterSyncedOn;
  try {
    // Free/busy calendars can't be asked for each repeating event once, so their list would never end.
    await syncLater(token, included.filter((c) => c.accessRole !== 'freeBusyReader').map((c) => c.id), addDays(dates.at(-1)!, 1), timezone);
    laterSyncedOn = today;
  } catch (err) {
    // What's known about those days stays as it was, with the day it's from.
    console.log(`::warning::Couldn't sync the events more than ${LOOKAHEAD_DAYS} days ahead: ${err instanceof Error ? err.message : err}`);
  }
  const calendarsFile: CalendarsFile = { timezone, calendars, ...(laterSyncedOn ? { laterSyncedOn } : {}) };
  await writeJson('calendars.json', calendarsFile);
  return { timezone, today, calendars, laterSyncedOn };
}

/** Writes a file for each day from `first` on that has an event. */
async function syncLater(token: string, calendarIds: string[], first: ISODate, timezone: string) {
  const signal = AbortSignal.timeout(LATER_TIMEOUT_MS);
  const events = (await Promise.all(calendarIds.map((id) => listLaterEvents(token, id, first, timezone, signal)))).flat();
  // Also the days that had one before, or that a task was added to in the app: that's how its deletion in Google Calendar shows.
  const byDate = new Map<ISODate, CalendarEvent[]>();
  for (const d of [...(await storedDates('calendar', first)), ...(await storedDates('state', first))]) byDate.set(d, []);
  for (const e of events) {
    const date = localDateOf(e.start, timezone);
    byDate.set(date, [...(byDate.get(date) ?? []), e]);
  }
  for (const [date, on] of byDate) {
    const snapshot: CalendarSnapshot = { date, timezone, events: sortEvents(on) };
    await writeJson(`calendar/${date}.json`, snapshot);
  }
  console.log(`From ${first} on: ${events.length} events`);
}

/**
 * Writes `carry/<day>.json` for today, and for any recent day the sync missed,
 * oldest first so each day carries what the previous one left unfinished.
 */
async function rollover(today: ISODate, settings: Settings, { timezone, calendars, laterSyncedOn }: CalendarsFile) {
  let stats = (await readJson<StatsFile>('stats.json')) ?? emptyStats();
  let statsChanged = false;
  const tasks = await readJson<TasksFile>('tasks.json');
  // Where every event is now. Later days that weren't synced today could still hold one that has moved.
  const known = laterSyncedOn === today ? await storedDates('calendar', today) : datesFrom(today);
  const current = await Promise.all(known.map((d) => readJson<CalendarSnapshot>(`calendar/${d}.json`)));
  // The last day the sync ran before now. Checked first: this fills in the days it missed.
  let syncedOn: ISODate | undefined;
  for (let back = 1; back <= CATCH_UP_DAYS && !syncedOn; back++) {
    const day = addDays(today, -back);
    if (await readJson<CarryFile>(`carry/${day}.json`)) syncedOn = day;
  }

  for (let back = CATCH_UP_DAYS - 1; back >= 0; back--) {
    const day = addDays(today, -back);
    if (await readJson<CarryFile>(`carry/${day}.json`)) continue;

    const prev = addDays(day, -1);
    const [calendar, carry, state] = await Promise.all([
      readJson<CalendarSnapshot>(`calendar/${prev}.json`),
      readJson<CarryFile>(`carry/${prev}.json`),
      readJson<DayState>(`state/${prev}.json`),
    ]);
    const prevHasData = Boolean(calendar || carry || state);
    // Before the first day with any data there is nothing to roll over.
    if (!prevHasData && day !== today) continue;

    const prevView = buildDayView({
      date: prev,
      timezone,
      calendar,
      carry,
      state,
      tasks,
      settings,
      calendars,
      elsewhere: eventsElsewhere(current, prev),
      syncedOn: syncedOn && syncedOn <= prev ? syncedOn : undefined,
    });
    const next = computeCarry(prevView, day);
    await writeJson(`carry/${day}.json`, next);
    console.log(`${day}: ${next.tasks.length} tasks rolled over from ${prev}`);

    if (prevHasData) {
      stats = addDayToStats(stats, summarizeDay(prevView), next);
      statsChanged = true;
    }
  }
  if (statsChanged) await writeJson('stats.json', stats);
}

async function main() {
  if (args.today && !isISODate(args.today)) throw new Error('--today must be YYYY-MM-DD');
  const settings = withDefaults(await readJson<Partial<Settings>>('settings.json'));
  let synced: CalendarsFile & { today: ISODate };
  if (args.offline) {
    const file = await readJson<CalendarsFile>('calendars.json');
    const timezone = settings.timezone ?? file?.timezone ?? DEFAULT_TIMEZONE;
    synced = { timezone, today: args.today ?? todayIn(timezone), calendars: file?.calendars ?? [], laterSyncedOn: file?.laterSyncedOn };
  } else {
    synced = await syncCalendar(settings, args.today);
  }
  await rollover(synced.today, settings, synced);
  console.log(changed.length ? `${dryRun ? 'Would change' : 'Changed'}: ${changed.join(', ')}` : 'No changes');
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
