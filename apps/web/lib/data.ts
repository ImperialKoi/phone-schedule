import {
  DEFAULT_TIMEZONE,
  EVENT_COLORS,
  LOOKAHEAD_DAYS,
  addDays,
  buildDayView,
  computeCarry,
  computeStreaks,
  describeColorKey,
  emptyState,
  focusDay,
  isISODate,
  summarizeDay,
  todayIn,
  upcomingTasks,
  withDefaults,
  type CalendarInfo,
  type CalendarSnapshot,
  type CalendarsFile,
  type CarryFile,
  type DayState,
  type DayView,
  type Focus,
  type ISODate,
  type Settings,
  type StatsFile,
  type UpcomingTask,
} from '@reminder/shared';
import { HttpError } from './http';
import { ConflictError, getStore, type StoredFile } from './store';
import type { CategoryOption, FocusPayload } from './types';

export const paths = {
  settings: 'settings.json',
  calendars: 'calendars.json',
  stats: 'stats.json',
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
  stats: StatsFile | null;
  files: Map<string, StoredFile>;
  now: Date;
}

export function resolveDay(ref: DayRef, today: ISODate): ISODate | null {
  if (ref === 'today') return today;
  if (ref === 'tomorrow') return addDays(today, 1);
  return isISODate(ref) ? ref : null;
}

const dayFiles = (d: ISODate) => [paths.calendar(d), paths.carry(d), paths.state(d)];

/** The days after today that the lock screen's "Coming up" list covers. */
const laterDays = (today: ISODate) => Array.from({ length: LOOKAHEAD_DAYS }, (_, i) => addDays(today, i + 1));

/** Files needed to build these days, including yesterday's for today's in-memory rollover. */
function filesFor(dates: ISODate[], today: ISODate): string[] {
  const set = new Set([paths.settings, paths.calendars, paths.stats]);
  for (const d of dates) {
    for (const f of dayFiles(d)) set.add(f);
    if (d === today) for (const f of dayFiles(addDays(d, -1))) set.add(f);
  }
  return [...set];
}

function data<T>(files: Map<string, StoredFile>, p: string): T | null {
  return (files.get(p)?.data as T | null | undefined) ?? null;
}

/**
 * Reads everything the given days need, normally in a single round trip.
 * `upcoming` adds the days the lock screen's "Coming up" list covers.
 */
export async function loadContext(
  refs: DayRef[],
  { now = new Date(), upcoming = false }: { now?: Date; upcoming?: boolean } = {},
): Promise<Context> {
  const store = getStore();
  const resolveAll = (today: ISODate) => [
    ...refs.map((r) => resolveDay(r, today)).filter((d): d is ISODate => d !== null),
    ...(upcoming ? laterDays(today) : []),
  ];

  const guessTz = process.env.TIMEZONE || DEFAULT_TIMEZONE;
  let today = todayIn(guessTz, now);
  let files = await store.read(filesFor(resolveAll(today), today));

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

  return {
    timezone,
    today,
    settings,
    calendars: calendarsFile?.calendars ?? [],
    stats: data<StatsFile>(files, paths.stats),
    files,
    now,
  };
}

function inputs(ctx: Context, date: ISODate, carry: CarryFile | null) {
  return {
    date,
    timezone: ctx.timezone,
    calendar: data<CalendarSnapshot>(ctx.files, paths.calendar(date)),
    carry,
    state: data<DayState>(ctx.files, paths.state(date)),
    settings: ctx.settings,
    calendars: ctx.calendars,
    now: ctx.now,
  };
}

/** A day's list. Works out today's rollover in memory if the sync hasn't written it yet. */
export function viewFor(ctx: Context, date: ISODate): DayView {
  let carry = data<CarryFile>(ctx.files, paths.carry(date));
  if (!carry && date === ctx.today) {
    const y = addDays(date, -1);
    carry = computeCarry(buildDayView(inputs(ctx, y, data<CarryFile>(ctx.files, paths.carry(y)))), date);
  }
  return buildDayView(inputs(ctx, date, carry));
}

/** Streak including yesterday (if the sync hasn't counted it yet) and today once it's finished. */
export function liveStreak(ctx: Context, today: DayView): { current: number; best: number } {
  const days = [...(ctx.stats?.days ?? [])];
  const y = addDays(ctx.today, -1);
  if (!days.some((d) => d.date === y) && ctx.files.has(paths.state(y))) {
    const yView = buildDayView(inputs(ctx, y, data<CarryFile>(ctx.files, paths.carry(y))));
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

/** Unfinished tasks from the days after the one on the lock screen. Needs a context loaded with `upcoming`. */
export function upcomingFor(ctx: Context, focus: Focus): UpcomingTask[] {
  return upcomingTasks(focus.view, laterDays(ctx.today).map((d) => viewFor(ctx, d)));
}

export function focusPayload(ctx: Context): FocusPayload {
  const today = viewFor(ctx, ctx.today);
  const tomorrow = viewFor(ctx, addDays(ctx.today, 1));
  return {
    focus: focusDay(today, tomorrow),
    streak: liveStreak(ctx, today),
    clock: ctx.settings.clock,
    timezone: ctx.timezone,
    categories: categoryOptions(ctx, [today, tomorrow]),
  };
}

/**
 * Applies a change to a day's state file, retrying when another write got
 * there first. `mutate` must have no side effects: it may run more than once.
 */
export async function mutateDay(
  date: ISODate,
  mutate: (state: DayState, view: DayView, ctx: Context) => void,
  message: string,
): Promise<{ ctx: Context; view: DayView }> {
  const store = getStore();
  for (let attempt = 0; attempt < 4; attempt++) {
    const ctx = await loadContext([date, 'today', 'tomorrow']);
    const file = ctx.files.get(paths.state(date));
    const state: DayState = file?.data ? structuredClone(file.data as DayState) : emptyState(date);
    mutate(state, viewFor(ctx, date), ctx);
    try {
      const sha = await store.write(paths.state(date), state, file?.sha ?? null, message);
      ctx.files.set(paths.state(date), { data: state, sha });
      return { ctx, view: viewFor(ctx, date) };
    } catch (err) {
      if (!(err instanceof ConflictError)) throw err;
    }
  }
  throw new HttpError(409, 'The day changed while saving. Try again.');
}
