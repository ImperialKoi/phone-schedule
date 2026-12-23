import { daysBetween, formatTime, localDateOf, sinceLabel, untilLabel } from './dates';
import { compareTasks } from './merge';
import { isFinal, PRIORITIES, priorityOf } from './priority';
import type { Board, BoardTask, DayView, ISODate, Reminder, Section, Settings, Task } from './types';

/** Days after today that the sync always writes a calendar file for. Later days only have one when there's something on them. */
export const LOOKAHEAD_DAYS = 30;

/** Days after today that the phone sets alarms for, in case it can't check for changes for a while. */
export const REMINDER_DAYS = 7;

const normalize = (title: string) => title.toLowerCase().replace(/\s+/g, ' ').trim();

/** The same for a repeating event before and after a change to "this and following events", which Google makes a new series of. */
export const seriesId = (recurringEventId: string) => recurringEventId.replace(/_R\d{8}(T\d{6}Z?)?$/, '');

/** Keys shared by tasks that are the same thing on different days. */
function sameAs(t: Task, s: Section): string[] {
  const title = normalize(t.title);
  // A multi-day event has the same id on every day it covers.
  const keys = [t.eventId ? `event:${t.eventId}` : `task:${t.id}`];
  // A renamed occurrence ("DECA regionals") still counts as its own thing.
  if (t.recurringEventId) keys.push(`series:${seriesId(t.recurringEventId)}:${title}`);
  if (s.upcoming === 'once') keys.push(`name:${s.colorKey}:${title}`);
  return keys;
}

/** The time it's due at on its last day: when it starts, or for something that began earlier, when it ends. */
export function dueAt(t: Pick<Task, 'due' | 'allDay' | 'start' | 'end'>, timezone: string): string | undefined {
  if (t.allDay) return undefined;
  return [t.start, t.end].find((at) => at && localDateOf(at, timezone) === t.due);
}

/** Deadline first. On the same day: all-day, then by time, then the more important. */
function compareOnBoard(a: BoardTask, b: BoardTask, timezone: string): number {
  const timed = (t: BoardTask) => Date.parse(dueAt(t, timezone) ?? '') || 0;
  return (
    a.due.localeCompare(b.due) ||
    timed(a) - timed(b) ||
    PRIORITIES.indexOf(a.importance) - PRIORITIES.indexOf(b.importance) ||
    a.title.localeCompare(b.title)
  );
}

/**
 * Everything there is to do, by priority: today's list (with what rolled over)
 * and the days after it. Something that repeats shows once, at its next date.
 * Ticked-off tasks leave the list; ongoing ones are back the next day.
 */
export function buildBoard(today: DayView, later: DayView[]): Board {
  const date = today.date;
  const open: BoardTask[] = [];
  const done: BoardTask[] = [];
  const seen = new Set<string>();

  const place = (t: Task, s: Section, day: ISODate): BoardTask => {
    const daysLeft = daysBetween(date, t.due);
    const clearedToday = t.progress?.[date];
    return {
      ...t,
      date: day,
      daysLeft,
      priority: priorityOf(t.importance, daysLeft),
      // Once ticked, it's what the tick did, even if its type or deadline changed since.
      final: t.done ? t.doneAt !== clearedToday : isFinal(t, date),
      category: s.name,
      color: s.color,
      onWallpaper: s.onWallpaper,
    };
  };
  /** When it was ticked off, if that was today: finished, or cleared for the day. */
  const tickedToday = (t: Task): string | undefined => {
    if (t.done && t.doneAt && localDateOf(t.doneAt, today.timezone) === date) return t.doneAt;
    return t.due > date ? t.progress?.[date] : undefined;
  };

  for (const s of today.sections) {
    for (const t of s.tasks) {
      // One that was missed, or ticked off on an earlier day, doesn't hide the next one.
      const past = t.source === 'carried' || (t.done && !tickedToday(t));
      for (const k of past ? sameAs(t, s).slice(0, 1) : sameAs(t, s)) seen.add(k);
      if (!t.done) open.push(place(t, s, date));
      // A multi-day task finished on an earlier day is over; don't list it again.
      else if (tickedToday(t) || !t.multiDay) done.push(place(t, s, date));
    }
  }

  const days = later.filter((v) => v.date > date).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) {
    const tasks = day.sections.flatMap((s) => s.tasks.map((t) => ({ s, t }))).sort((a, b) => compareTasks(a.t, b.t));
    for (const { s, t } of tasks) {
      const ticked = tickedToday(t);
      if (t.done && !ticked) continue;
      const keys = sameAs(t, s);
      const repeat = keys.some((k) => seen.has(k));
      // Ticking off a repeating task doesn't bring up its next date straight away.
      for (const k of keys) seen.add(k);
      if (repeat) continue;
      if (ticked) done.push(place({ ...t, done: true, doneAt: ticked }, s, day.date));
      else open.push(place(t, s, day.date));
    }
  }

  open.sort((a, b) => compareOnBoard(a, b, today.timezone));
  done.sort((a, b) => (a.doneAt ?? '').localeCompare(b.doneAt ?? ''));

  const dismissed = new Map<string, Board['dismissed'][number]>();
  for (const v of [today, ...days]) for (const t of v.dismissed) if (!dismissed.has(t.id)) dismissed.set(t.id, { ...t, date: v.date });

  return {
    today: date,
    groups: PRIORITIES.map((priority) => ({ priority, tasks: open.filter((t) => t.priority === priority) })),
    done,
    dismissed: [...dismissed.values()],
  };
}

export const boardTasks = (board: Board): BoardTask[] => board.groups.flatMap((g) => g.tasks);

/** "2 due today", "3 overdue": what's pressing on the list, for its header. */
export function boardSummary(tasks: BoardTask[]): string {
  const due = tasks.filter((t) => t.daysLeft === 0).length;
  const overdue = tasks.filter((t) => t.daysLeft < 0).length;
  return [due ? `${due} due today` : overdue ? '' : 'nothing due today', overdue ? `${overdue} overdue` : ''].filter(Boolean).join(', ');
}

/**
 * When a task is due, as short as possible: its time ("3pm") or "today", then
 * "Fri" or "Jan 9". For an overdue task, the day it was due. `withTime`
 * adds the time to later days too ("Fri 3pm").
 */
export function dueLabel(t: BoardTask, today: ISODate, timezone: string, clock: Settings['clock'], withTime = false): string {
  if (t.daysLeft < 0) return sinceLabel(t.due, today);
  const at = dueAt(t, timezone);
  const time = at && formatTime(at, timezone, clock);
  if (t.daysLeft === 0) return time ?? 'today';
  const day = untilLabel(t.due, today);
  return withTime && time ? `${day} ${time}` : day;
}

/**
 * Unfinished tasks with a start time, for the phone's notifications and alarms.
 * Today's stay in the list after they start, so their notification can still
 * tick them off.
 */
export function remindersFor(views: DayView[]): Reminder[] {
  return views
    .flatMap((v) =>
      v.sections.flatMap((s) =>
        s.tasks
          .filter((t) => !t.done && !t.allDay && t.start && localDateOf(t.start, v.timezone) === v.date)
          .map((t) => ({ id: t.id, date: v.date, title: t.title, start: t.start! })),
      ),
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id));
}
