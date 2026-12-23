import {
  CATCH_UP_DAYS,
  DEFAULT_TIMEZONE,
  EVENT_COLORS,
  LOOKAHEAD_DAYS,
  REMINDER_DAYS,
  addDays,
  buildBoard,
  buildDayView,
  computeCarry,
  computeStreaks,
  describeColorKey,
  emptyState,
  eventsElsewhere,
  focusDay,
  isISODate,
  remindersFor,
  summarizeDay,
  todayIn,
  withDefaults,
  type CalendarInfo,
  type CalendarSnapshot,
  type CalendarsFile,
  type CarryFile,
  type DayState,
  type DayView,
  type ISODate,
  type Settings,
  type StatsFile,
  type TasksFile,
} from '@reminder/shared';
import { HttpError } from './http';
import { ConflictError, getStore, type StoredFile } from './store';
import type { CategoryOption, FocusPayload } from './types';

export const paths = {
  settings: 'settings.json',
  calendars: 'calendars.json',
  stats: 'stats.json',
  tasks: 'tasks.json',
  calendar: (d: ISODate) => `calendar/${d}.json`,
  carry: (d: ISODate) => `carry/${d}.json`,
  state: (d: ISODate) => `state/${d}.json`,
};

/** `today`, `tomorrow` or `YYYY-MM-DD`. */
export type DayRef = string;

export interface Context {
  timezone: string;
  today: ISODate;
  settings: Settings;
  calendars: CalendarInfo[];
  /** The last day the calendar files more than a month ahead were synced. */
  laterSyncedOn?: ISODate;
  stats: StatsFile | null;
  files: Map<string, StoredFile>;
  now: Date;
  /** Files this request changed. GitHub can keep returning the old version for a moment. */
  written?: string[];
}

export function resolveDay(ref: DayRef, today: ISODate): ISODate | null {
  if (ref === 'today') return today;
  if (ref === 'tomorrow') return addDays(today, 1);
  return isISODate(ref) ? ref : null;
}

/** Nothing has rolled over into a day that hasn't started yet. */
const dayFiles = (d: ISODate, today: ISODate) => [paths.calendar(d), paths.state(d), ...(d <= today ? [paths.carry(d)] : [])];

/** The days after today that always have a calendar file. */
const nextDays = (today: ISODate) => Array.from({ length: LOOKAHEAD_DAYS }, (_, i) => addDays(today, i + 1));

/** The days after those that have anything on them. */
function farDays(files: Iterable<string>, today: ISODate): ISODate[] {
  const last = addDays(today, LOOKAHEAD_DAYS);
  const days = [...files].flatMap((f) => f.match(/^(?:calendar|state)\/(\d{4}-\d{2}-\d{2})\.json$/)?.[1] ?? []);
  return [...new Set(days)].filter((d) => d > last).sort();
}

/** Every day after today that the list covers. */
const laterDays = (ctx: Context) => [...nextDays(ctx.today), ...farDays(ctx.files.keys(), ctx.today)];

/** Files needed to build the list for the next month and these days, including yesterday's for today's in-memory rollover. */
function filesFor(dates: ISODate[], today: ISODate): string[] {
  const days = new Set([addDays(today, -1), today, ...nextDays(today), ...dates]);
  return [paths.settings, paths.calendars, paths.stats, paths.tasks, ...[...days].flatMap((d) => dayFiles(d, today))];
}

function data<T>(files: Map<string, StoredFile>, p: string): T | null {
  return (files.get(p)?.data as T | null | undefined) ?? null;
}

/**
 * Reads everything the list needs, and any other days given: normally in a
 * single round trip, or two when there's something more than a month ahead.
 * Always the whole list: whether a task is still on a day depends on where its
 * event is now.
 */
export async function loadContext(refs: DayRef[] = [], { now = new Date() }: { now?: Date } = {}): Promise<Context> {
  const store = getStore();
  const resolveAll = (today: ISODate) => refs.map((r) => resolveDay(r, today)).filter((d): d is ISODate => d !== null);

  const guessTz = process.env.TIMEZONE || DEFAULT_TIMEZONE;
  let today = todayIn(guessTz, now);
  const [read, stored] = await Promise.all([store.read(filesFor(resolveAll(today), today)), store.list(['calendar', 'state'])]);
  let files = read;

  const settings = withDefaults(data<Partial<Settings>>(files, paths.settings));
  const calendarsFile = data<CalendarsFile>(files, paths.calendars);
  const timezone = settings.timezone ?? calendarsFile?.timezone ?? guessTz;
  const actualToday = todayIn(timezone, now);
  if (actualToday !== today) {
    // TIMEZONE isn't the owner's zone and the date differs there: fetch the right days.
    today = actualToday;
    const missing = filesFor(resolveAll(today), today).filter((f) => !files.has(f));
    files = new Map([...files, ...(await store.read(missing))]);
  }

  const far = new Set(farDays(stored, today).flatMap((d) => dayFiles(d, today)));
  const unread = stored.filter((f) => far.has(f) && !files.has(f));
  if (unread.length) files = new Map([...files, ...(await store.read(unread))]);

  // The sync hasn't run yesterday or today: today's rollover starts further back.
  const carried = (d: ISODate) => Boolean(files.get(paths.carry(d))?.data);
  if (!carried(today) && !carried(addDays(today, -1))) {
    const missed = Array.from({ length: CATCH_UP_DAYS - 1 }, (_, i) => addDays(today, -2 - i));
    files = new Map([...files, ...(await store.read(missed.flatMap((d) => dayFiles(d, today))))]);
  }

  return {
    timezone,
    today,
    settings,
    calendars: calendarsFile?.calendars ?? [],
    laterSyncedOn: calendarsFile?.laterSyncedOn,
    stats: data<StatsFile>(files, paths.stats),
    files,
    now,
  };
}

/** The last day the sync ran: it writes the day's rollover on its first run. */
function syncedOn(ctx: Context): ISODate | undefined {
  for (let back = 0; back <= CATCH_UP_DAYS; back++) {
    const d = addDays(ctx.today, -back);
    if (data<CarryFile>(ctx.files, paths.carry(d))) return d;
  }
}

function inputs(ctx: Context, date: ISODate, carry: CarryFile | null) {
  const calendar = (d: ISODate) => data<CalendarSnapshot>(ctx.files, paths.calendar(d));
  const latest = syncedOn(ctx);
  // The days after that have files from a separate part of the sync, which can fail by itself.
  const lastDay = latest && addDays(latest, LOOKAHEAD_DAYS);
  const synced = lastDay && date > lastDay ? ctx.laterSyncedOn : latest;
  // Out of date, they could still hold an event that has moved.
  const upToDate = (d: ISODate) => !lastDay || d <= lastDay || ctx.laterSyncedOn === latest;
  return {
    date,
    timezone: ctx.timezone,
    calendar: calendar(date),
    elsewhere: eventsElsewhere([ctx.today, ...laterDays(ctx)].filter(upToDate).map(calendar), date),
    // Each run only refreshes the days from then on.
    syncedOn: synced && synced <= date ? synced : undefined,
    carry,
    state: data<DayState>(ctx.files, paths.state(date)),
    tasks: data<TasksFile>(ctx.files, paths.tasks),
    settings: ctx.settings,
    calendars: ctx.calendars,
    now: ctx.now,
  };
}

/** What rolled over into a day, worked out in memory for days the sync hasn't got to yet. */
function carryInto(ctx: Context, date: ISODate): CarryFile | null {
  const stored = data<CarryFile>(ctx.files, paths.carry(date));
  if (stored || date > ctx.today || date <= addDays(ctx.today, -CATCH_UP_DAYS)) return stored;
  const before = addDays(date, -1);
  return computeCarry(buildDayView(inputs(ctx, before, carryInto(ctx, before))), date);
}

/** A day's list. */
export function viewFor(ctx: Context, date: ISODate): DayView {
  return buildDayView(inputs(ctx, date, carryInto(ctx, date)));
}

/** Streak including yesterday (if the sync hasn't counted it yet) and today once it's finished. */
export function liveStreak(ctx: Context, today: DayView): { current: number; best: number } {
  const days = [...(ctx.stats?.days ?? [])];
  const y = addDays(ctx.today, -1);
  if (!days.some((d) => d.date === y) && ctx.files.has(paths.state(y))) {
    const yView = viewFor(ctx, y);
    if (yView.counts.total > 0) days.push(summarizeDay(yView));
  }
  if (today.allDone) days.push(summarizeDay(today));
  const s = computeStreaks(days);
  return { current: s.current, best: Math.max(s.best, ctx.stats?.bestStreak ?? 0) };
}

/** Named categories first, then colours in use, then the rest of Google's palette. */
export function categoryOptions(ctx: Context, views: DayView[] = []): CategoryOption[] {
  const out = new Map<string, CategoryOption>();
  const add = (colorKey: string, name?: string) => {
    if (out.has(colorKey)) return;
    const d = describeColorKey(colorKey, ctx.calendars);
    out.set(colorKey, { colorKey, name: name?.trim() || d.name, color: d.color });
  };
  for (const c of [...ctx.settings.categories].sort((a, b) => a.order - b.order)) add(c.colorKey, c.name);
  for (const v of views) for (const s of v.sections) add(s.colorKey, s.name);
  for (const id of Object.keys(EVENT_COLORS)) add(`event:${id}`);
  return [...out.values()];
}

/** Today and every later day the list covers. */
export function boardViews(ctx: Context): [today: DayView, ...later: DayView[]] {
  return [viewFor(ctx, ctx.today), ...laterDays(ctx).map((d) => viewFor(ctx, d))];
}

/** Everything the apps show. */
export function focusPayload(ctx: Context): FocusPayload {
  const views = boardViews(ctx);
  const [today, ...later] = views;
  return {
    focus: focusDay(today, later[0]!),
    board: buildBoard(today, later),
    reminders: remindersFor(views.slice(0, REMINDER_DAYS + 1)),
    streak: liveStreak(ctx, today),
    clock: ctx.settings.clock,
    timezone: ctx.timezone,
    categories: categoryOptions(ctx, views),
  };
}

/**
 * Rewrites one file, retrying when another write got there first. `mutate`
 * must have no side effects: it may run more than once. Returns a context
 * that includes the change (and those in `after`, from an earlier write in
 * the same request), ready for `focusPayload`.
 */
async function mutateFile<T>(
  date: ISODate,
  file: string,
  mutate: (current: T | null, ctx: Context) => T,
  message: string,
  after?: Context,
): Promise<Context> {
  const store = getStore();
  for (let attempt = 0; attempt < 4; attempt++) {
    const ctx = await loadContext([date]);
    ctx.written = after?.written ?? [];
    for (const f of ctx.written) ctx.files.set(f, after!.files.get(f)!);
    const stored = ctx.files.get(file);
    const next = mutate(stored?.data ? structuredClone(stored.data as T) : null, ctx);
    try {
      const sha = await store.write(file, next, stored?.sha ?? null, message);
      ctx.files.set(file, { data: next, sha });
      ctx.written = [...ctx.written, file];
      return ctx;
    } catch (err) {
      if (!(err instanceof ConflictError)) throw err;
    }
  }
  throw new HttpError(409, 'The list changed while saving. Try again.');
}

/** Applies a change to a day's state file. */
export function mutateDay(date: ISODate, mutate: (state: DayState, view: DayView) => void, message: string, after?: Context): Promise<Context> {
  return mutateFile<DayState>(
    date,
    paths.state(date),
    (current, ctx) => {
      const state = current ?? emptyState(date);
      mutate(state, viewFor(ctx, date));
      return state;
    },
    message,
    after,
  );
}

/** Applies a change to `tasks.json`: choices for a task, and ticks that aren't tied to one day. `date` is a day the task is on. */
export function mutateTasks(date: ISODate, mutate: (tasks: TasksFile | null) => TasksFile, message: string, after?: Context): Promise<Context> {
  return mutateFile<TasksFile>(date, paths.tasks, mutate, message, after);
}
