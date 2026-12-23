import { colorKeyFor, describeColorKey } from './colors';
import { addDays, dayBounds, localDateOf } from './dates';
import { choicesFor, classify, recordKey } from './priority';
import { defaultUpcoming } from './settings';
import type {
  AddedTask,
  CalendarInfo,
  CalendarSnapshot,
  CarriedTask,
  CarryFile,
  DayState,
  DayView,
  Focus,
  ISODate,
  NowNext,
  Section,
  Settings,
  Task,
  TasksFile,
} from './types';

export interface DayInputs {
  date: ISODate;
  timezone: string;
  calendar: CalendarSnapshot | null;
  carry: CarryFile | null;
  state: DayState | null;
  tasks?: TasksFile | null;
  settings: Settings;
  calendars?: CalendarInfo[];
  /** Events on the other days from today on (see `eventsElsewhere`): what's there was moved away from this day. */
  elsewhere?: Set<string>;
  /** The last day the calendar was synced. Tasks added before then would be in `calendar` if they were still on this day. */
  syncedOn?: ISODate;
  now?: Date;
}

/** The ids of every event on a day other than `date`. `snapshots` are today's and the later days'. */
export function eventsElsewhere(snapshots: (CalendarSnapshot | null)[], date: ISODate): Set<string> {
  return new Set(snapshots.flatMap((s) => (s && s.date !== date ? s.events.map((e) => e.id) : [])));
}

/**
 * After a task is edited in the app, its edit wins over the synced calendar copy
 * for this long, so the list doesn't flip back before the next sync catches up.
 */
const EDIT_WINS_FOR_MS = 2 * 60 * 60 * 1000;

export function emptyState(date: ISODate): DayState {
  return { date, done: {}, dismissed: {}, added: [] };
}

/** How far back to fill in rollovers after the sync hasn't run for a while. */
export const CATCH_UP_DAYS = 7;

const GCAL = 'gcal:';
const CARRY = 'carry:';

function rank(t: Task): number {
  if (t.source === 'carried') return 0;
  if (t.allDay) return 1;
  if (t.start) return 2;
  return 3;
}

/** List order within a day: carried, all-day, timed by start, then untimed. */
export function compareTasks(a: Task, b: Task): number {
  return (
    rank(a) - rank(b) ||
    (a.carriedFrom ?? '').localeCompare(b.carriedFrom ?? '') ||
    (a.start ? Date.parse(a.start) : 0) - (b.start ? Date.parse(b.start) : 0) ||
    a.title.localeCompare(b.title)
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The day an event has to be finished by, whether it's on several days'
 * lists, and whether it's longer than a day. Something that runs past midnight
 * ("23:00–00:30") is on two lists but due the day it starts; anything longer
 * than a day is due on its last day.
 */
function eventSpan(e: { allDay: boolean; start: string; end: string }, timezone: string): { due: ISODate; multiDay: boolean; long: boolean } {
  if (e.allDay) {
    const last = e.end > e.start ? addDays(e.end, -1) : e.start;
    return { due: last, multiDay: last > e.start, long: last > e.start };
  }
  const start = Date.parse(e.start);
  const end = Date.parse(e.end);
  const first = localDateOf(e.start, timezone);
  // The end is exclusive: 23:00–00:00 is only on the first day.
  const last = end > start ? localDateOf(new Date(end - 1), timezone) : first;
  const long = end - start > DAY_MS;
  return { due: long ? last : first, multiDay: last > first, long };
}

/** Whether tasks written to this calendar come back with the sync. */
function isSynced(calendarId: string | undefined, { calendars = [], settings }: DayInputs): boolean {
  const cal = calendars.find((c) => c.id === calendarId || (calendarId === 'primary' && c.primary));
  return Boolean(cal?.selected) && !settings.calendars.excluded.includes(cal!.id);
}

/** A task before its importance and kind are worked out, which needs its category. */
type Draft = Omit<Task, 'importance' | 'ongoing'> & { long?: boolean };

/** Combines a day's calendar snapshot, carried tasks and state into the list the apps show. */
export function buildDayView(input: DayInputs): DayView {
  const { date, settings } = input;
  const state = input.state ?? emptyState(date);
  const addedById = new Map(state.added.map((a) => [a.id, a]));
  const tasks: Draft[] = [];
  const seen = new Set<string>();
  const eventIds = new Set<string>();
  const seriesIds = new Set<string>();
  const now = (input.now ?? new Date()).getTime();

  for (const e of input.calendar?.events ?? []) {
    const id = GCAL + e.id;
    if (seen.has(id)) continue;
    seen.add(id);
    eventIds.add(e.id);
    if (e.recurringEventId) seriesIds.add(e.recurringEventId);
    const own = addedById.get(id);
    const wins = (editedAt?: string) => (editedAt && now - Date.parse(editedAt) < EDIT_WINS_FOR_MS ? own : undefined);
    const edited = wins(own?.editedAt);
    const moved = wins(own?.timeEditedAt);
    const allDay = moved ? moved.allDay : e.allDay;
    const span = moved ? { due: date, multiDay: false, long: false } : eventSpan(e, input.timezone);
    tasks.push({
      id,
      title: edited?.title ?? e.title,
      source: 'calendar',
      colorKey: edited?.colorKey ?? colorKeyFor(e),
      allDay,
      start: allDay ? undefined : (moved?.start ?? e.start),
      end: allDay ? undefined : (moved?.end ?? e.end),
      done: false,
      due: span.due,
      ...(span.multiDay ? { multiDay: true, long: span.long } : {}),
      // Tasks added from the app stay editable once the sync brings them in.
      editable: Boolean(own),
      inCalendar: true,
      eventId: e.id,
      calendarId: e.calendarId,
      recurringEventId: e.recurringEventId,
      location: e.location,
      htmlLink: e.htmlLink,
    });
  }

  // Moved to another day, or deleted, in Google Calendar since it was added here.
  const leftCalendar = (a: AddedTask): boolean => {
    if (input.elsewhere?.has(a.id.slice(GCAL.length))) return true;
    if (!input.calendar || !input.syncedOn || !isSynced(a.calendarId, input)) return false;
    return Date.parse(a.editedAt ?? a.createdAt) < dayBounds(input.syncedOn, input.timezone).start.getTime();
  };
  for (const a of state.added) {
    if (seen.has(a.id)) continue;
    const inCalendar = a.id.startsWith(GCAL);
    if (inCalendar && leftCalendar(a)) continue;
    seen.add(a.id);
    tasks.push({
      id: a.id,
      title: a.title,
      source: 'added',
      colorKey: a.colorKey,
      allDay: a.allDay,
      start: a.allDay ? undefined : a.start,
      end: a.allDay ? undefined : a.end,
      done: false,
      due: date,
      editable: true,
      inCalendar,
      eventId: inCalendar ? a.id.slice(GCAL.length) : undefined,
      calendarId: a.calendarId,
    });
  }

  for (const c of input.carry?.tasks ?? []) {
    if (seen.has(c.id)) continue;
    // A multi-day event or a recurring series that is also on today's calendar
    // would otherwise show up twice.
    if (c.eventId && eventIds.has(c.eventId)) continue;
    // Moved to a later day in Google Calendar: it's no longer overdue.
    if (c.eventId && input.elsewhere?.has(c.eventId)) continue;
    if (c.recurringEventId && seriesIds.has(c.recurringEventId)) continue;
    seen.add(c.id);
    tasks.push({
      id: c.id,
      title: c.title,
      source: 'carried',
      colorKey: c.colorKey,
      allDay: false,
      done: false,
      due: c.firstDate,
      carriedFrom: c.firstDate,
      originalId: c.originalId,
      originalStart: c.originalStart,
      editable: false,
      inCalendar: Boolean(c.eventId),
      eventId: c.eventId,
      recurringEventId: c.recurringEventId,
      htmlLink: c.htmlLink,
    });
  }

  const categories = new Map(settings.categories.map((c) => [c.colorKey, c]));
  const unknownOrder = settings.categories.reduce((max, c) => Math.max(max, c.order), 0) + 1;
  const visible: Task[] = [];
  const dismissed: Task[] = [];
  const sections = new Map<string, Section>();
  for (const { long, ...draft } of tasks) {
    const cat = categories.get(draft.colorKey);
    const d = describeColorKey(draft.colorKey, input.calendars);
    const name = cat?.name.trim() || d.name;
    const chosen = choicesFor(input.tasks, draft);
    const t: Task = {
      ...draft,
      ...classify({
        title: draft.title,
        recurring: Boolean(draft.recurringEventId),
        multiDay: Boolean(long),
        categoryName: name,
        category: cat,
        chosen,
      }),
      ...(chosen ? { chosen } : {}),
    };

    const record = input.tasks?.tasks[recordKey(t)];
    if (record?.days) t.progress = record.days;
    // Finishing something today doesn't change how earlier days went.
    const byThen = (at?: string) => (at && localDateOf(at, input.timezone) <= date ? at : undefined);
    // On the last day only finishing it counts, or a deadline moved forward to a
    // day it was worked on would drop the task.
    const doneAt = state.done[t.id] ?? byThen(record?.finishedAt) ?? (date < t.due ? record?.days?.[date] : undefined);
    if (doneAt) {
      t.done = true;
      t.doneAt = doneAt;
    }
    if (state.dismissed[t.id] || byThen(record?.dismissedAt)) {
      dismissed.push(t);
      continue;
    }

    visible.push(t);
    let s = sections.get(t.colorKey);
    if (!s) {
      s = {
        colorKey: t.colorKey,
        name,
        color: d.color,
        order: cat?.order ?? unknownOrder,
        onWallpaper: cat?.onWallpaper ?? true,
        upcoming: cat?.upcoming ?? defaultUpcoming(name),
        tasks: [],
      };
      sections.set(t.colorKey, s);
    }
    s.tasks.push(t);
  }

  const ordered = [...sections.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  for (const s of ordered) s.tasks.sort(compareTasks);

  const total = visible.length;
  const done = visible.filter((t) => t.done).length;
  return {
    date,
    timezone: input.timezone,
    sections: ordered,
    dismissed,
    counts: { total, done, remaining: total - done, dismissed: dismissed.length },
    allDone: total + dismissed.length > 0 && total === done,
  };
}

export function allTasks(view: DayView): Task[] {
  return view.sections.flatMap((s) => s.tasks);
}

/** Every unfinished task on `prev` rolls over to `nextDate`, whatever its source. */
export function computeCarry(prev: DayView, nextDate: ISODate): CarryFile {
  const tasks: CarriedTask[] = [];
  for (const t of allTasks(prev)) {
    if (t.done) continue;
    const originalId = t.originalId ?? t.id;
    tasks.push({
      id: CARRY + originalId,
      originalId,
      title: t.title,
      colorKey: t.colorKey,
      // Something that ran past midnight was due the day before.
      firstDate: t.carriedFrom ?? (t.due < prev.date ? t.due : prev.date),
      originalStart: t.originalStart ?? t.start,
      eventId: t.eventId,
      recurringEventId: t.recurringEventId,
      htmlLink: t.htmlLink,
    });
  }
  return { date: nextDate, from: prev.date, tasks };
}

/**
 * The id a task has once it has rolled over to a later day. Used when a client
 * ticks a task on a day that has already ended.
 */
export function carriedIdFor(taskId: string): string {
  return taskId.startsWith(CARRY) ? taskId : CARRY + taskId;
}

/** Today's list, or tomorrow's once nothing is left today. */
export function focusDay(today: DayView, tomorrow: DayView | null): Focus {
  const moveOn = today.counts.remaining === 0 && tomorrow !== null;
  return {
    mode: moveOn ? 'tomorrow' : 'today',
    todayAllDone: today.allDone,
    today,
    view: moveOn ? tomorrow : today,
  };
}

/** Marks the task in progress, the next one, and timed tasks whose time has passed. */
export function nowNext(view: DayView, now: Date): NowNext {
  const t = now.getTime();
  const timed = allTasks(view)
    .filter((x) => !x.done && !x.allDay && x.start)
    .map((x) => {
      const start = Date.parse(x.start!);
      const end = x.end ? Date.parse(x.end) : start;
      return { id: x.id, start, end };
    });
  const inProgress = timed.filter((o) => o.start <= t && t < o.end);
  const upcoming = timed.filter((o) => o.start > t).sort((a, b) => a.start - b.start);
  const overdue = timed.filter((o) => o.end <= t && !(o.start <= t && t < o.end));
  return {
    now: inProgress.map((o) => o.id),
    next: upcoming[0]?.id,
    overdue: overdue.map((o) => o.id),
  };
}
