import { colorKeyFor, describeColorKey } from './colors';
import { defaultUpcoming } from './settings';
import type {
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
} from './types';

export interface DayInputs {
  date: ISODate;
  timezone: string;
  calendar: CalendarSnapshot | null;
  carry: CarryFile | null;
  state: DayState | null;
  settings: Settings;
  calendars?: CalendarInfo[];
  now?: Date;
}

/**
 * After a task is edited in the app, its edit wins over the synced calendar copy
 * for this long, so the list doesn't flip back before the next sync catches up.
 */
const EDIT_WINS_FOR_MS = 2 * 60 * 60 * 1000;

export function emptyState(date: ISODate): DayState {
  return { date, done: {}, dismissed: {}, added: [] };
}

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

/** Combines a day's calendar snapshot, carried tasks and state into the list the apps show. */
export function buildDayView(input: DayInputs): DayView {
  const { date, settings } = input;
  const state = input.state ?? emptyState(date);
  const addedById = new Map(state.added.map((a) => [a.id, a]));
  const tasks: Task[] = [];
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
    const edited = own?.editedAt && now - Date.parse(own.editedAt) < EDIT_WINS_FOR_MS ? own : undefined;
    const allDay = edited ? edited.allDay : e.allDay;
    tasks.push({
      id,
      title: edited?.title ?? e.title,
      source: 'calendar',
      colorKey: edited?.colorKey ?? colorKeyFor(e),
      allDay,
      start: allDay ? undefined : (edited?.start ?? e.start),
      end: allDay ? undefined : (edited?.end ?? e.end),
      done: false,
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

  for (const a of state.added) {
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    const inCalendar = a.id.startsWith(GCAL);
    tasks.push({
      id: a.id,
      title: a.title,
      source: 'added',
      colorKey: a.colorKey,
      allDay: a.allDay,
      start: a.allDay ? undefined : a.start,
      end: a.allDay ? undefined : a.end,
      done: false,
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
    if (c.recurringEventId && seriesIds.has(c.recurringEventId)) continue;
    seen.add(c.id);
    tasks.push({
      id: c.id,
      title: c.title,
      source: 'carried',
      colorKey: c.colorKey,
      allDay: false,
      done: false,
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

  const visible: Task[] = [];
  const dismissed: Task[] = [];
  for (const t of tasks) {
    const doneAt = state.done[t.id];
    if (doneAt) {
      t.done = true;
      t.doneAt = doneAt;
    }
    (state.dismissed[t.id] ? dismissed : visible).push(t);
  }

  const categories = new Map(settings.categories.map((c) => [c.colorKey, c]));
  const unknownOrder = settings.categories.reduce((max, c) => Math.max(max, c.order), 0) + 1;
  const sections = new Map<string, Section>();
  for (const t of visible) {
    let s = sections.get(t.colorKey);
    if (!s) {
      const cat = categories.get(t.colorKey);
      const d = describeColorKey(t.colorKey, input.calendars);
      const name = cat?.name.trim() || d.name;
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
      firstDate: t.carriedFrom ?? prev.date,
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
