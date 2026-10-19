import { compareTasks } from './merge';
import type { DayView, ISODate, Section, Task } from './types';

/** Days after today that the sync fetches and the lock screen's "Coming up" list covers. */
export const LOOKAHEAD_DAYS = 14;

export interface UpcomingTask {
  task: Task;
  date: ISODate;
  color: string;
  /** From a `priority` category. */
  priority: boolean;
}

const normalize = (title: string) => title.toLowerCase().replace(/\s+/g, ' ').trim();

/** Keys shared by tasks that are the same thing on different days. */
function sameAs(t: Task, s: Section): string[] {
  const title = normalize(t.title);
  // A multi-day event has the same id on every day it covers.
  const keys = [t.eventId ? `event:${t.eventId}` : `task:${t.id}`];
  // A renamed occurrence ("DECA regionals") still counts as its own thing.
  if (t.recurringEventId) keys.push(`series:${t.recurringEventId}:${title}`);
  if (s.upcoming === 'once') keys.push(`name:${s.colorKey}:${title}`);
  return keys;
}

/**
 * Unfinished tasks from the days after `current`, for the lock screen's
 * "Coming up" list: priority categories first, then the rest, each by date.
 * Something that repeats (a multi-day event, a recurring series, or in a
 * `once` category a task with the same name) shows once, at its next date,
 * and not at all if it's already on `current`'s list.
 */
export function upcomingTasks(current: DayView, later: DayView[]): UpcomingTask[] {
  const seen = new Set<string>();
  for (const s of current.sections) for (const t of s.tasks) for (const k of sameAs(t, s)) seen.add(k);

  const out: UpcomingTask[] = [];
  const days = later.filter((v) => v.date > current.date).sort((a, b) => a.date.localeCompare(b.date));
  for (const day of days) {
    const tasks = day.sections
      .filter((s) => s.onWallpaper)
      .flatMap((s) => s.tasks.filter((t) => !t.done).map((t) => ({ s, t })))
      .sort((a, b) => compareTasks(a.t, b.t));
    for (const { s, t } of tasks) {
      const keys = sameAs(t, s);
      const repeat = keys.some((k) => seen.has(k));
      for (const k of keys) seen.add(k);
      if (!repeat) out.push({ task: t, date: day.date, color: s.color, priority: s.upcoming === 'priority' });
    }
  }
  return [...out.filter((u) => u.priority), ...out.filter((u) => !u.priority)];
}
