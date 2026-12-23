import { daysBetween } from './dates';
import type { CategorySetting, Importance, ISODate, Priority, Task, TaskRecord, TasksFile } from './types';

export const PRIORITIES: Priority[] = ['high', 'medium', 'low'];

/** Shown the same way on the web, the phone and the lock screen. */
export const PRIORITY_STYLE: Record<Priority, { name: string; color: string }> = {
  high: { name: 'High priority', color: '#D64541' },
  medium: { name: 'Medium priority', color: '#E8A317' },
  low: { name: 'Low priority', color: '#3E9B6E' },
};

/** The most days left at which a task of each importance counts as high, and as medium, priority. */
const WINDOWS: Record<Importance, { high: number; medium: number }> = {
  high: { high: 3, medium: 14 },
  medium: { high: 0, medium: 7 },
  // Never high: something that doesn't matter much doesn't become important by being late.
  low: { high: -Infinity, medium: 1 },
};

export function priorityOf(importance: Importance, daysLeft: number): Priority {
  const w = WINDOWS[importance];
  return daysLeft <= w.high ? 'high' : daysLeft <= w.medium ? 'medium' : 'low';
}

// --- Working out importance and kind ------------------------------------------

/** Over in one sitting, even when it's about a project ("Project meeting", "Email the report"). */
const ONE_OFF =
  /\b(meetings?|meet ?ups?|calls?|appointments?|appt|rehearsals?|practices?|lessons?|interviews?|dentist|doctor|gym|lunch|dinner|brunch|party|e-?mails?|reply|pick ?up|drop ?off|buy|pay)\b/i;

/** Work that has to be handed in, or prepared for. */
const COURSEWORK =
  /\b(assignments?|homework|hw|projects?|essays?|reports?|labs?|presentations?|proposals?|thesis|culminating|isu|exams?|midterms?|finals?|tests?|quiz(zes)?|due|deadline|submit|submission|applications?|apply)\b/i;

/** Other work that takes more than one sitting. */
const LONG_WORK = /\b(study|studying|revision|revise|research|portfolio|resume|cv|script|draft|prepare|prep)\b/i;

const SCHOOL = /\b(school|homework|assignments?|classes|courses?|coursework|university|college)\b/i;

const IMPORTANT_EVENT = /\binterviews?\b/i;

export interface Classifiable {
  title: string;
  recurring: boolean;
  multiDay: boolean;
  categoryName: string;
  category?: Pick<CategorySetting, 'importance' | 'ongoing'>;
  chosen?: Pick<TaskRecord, 'importance' | 'ongoing'>;
}

/**
 * How important a task is and whether it's ongoing. The owner's choice for the
 * task wins, then the one for its category. Otherwise it goes by the title,
 * whether it repeats, how long it lasts, and the category's name.
 */
export function classify(t: Classifiable): { importance: Importance; ongoing: boolean } {
  const school = SCHOOL.test(t.categoryName);
  const oneOff = ONE_OFF.test(t.title);
  const coursework = !oneOff && COURSEWORK.test(t.title);

  const importance: Importance =
    coursework || IMPORTANT_EVENT.test(t.title) ? 'high' : t.recurring ? 'low' : school ? 'high' : 'medium';
  const ongoing = t.recurring ? false : t.multiDay || (!oneOff && (coursework || school || LONG_WORK.test(t.title)));

  return {
    importance: t.chosen?.importance ?? t.category?.importance ?? importance,
    ongoing: t.chosen?.ongoing ?? t.category?.ongoing ?? ongoing,
  };
}

// --- Records in tasks.json ----------------------------------------------------

/** The id a task had on its first day, which its record is stored under. */
export const recordKey = (t: Pick<Task, 'id' | 'originalId'>): string => t.originalId ?? t.id.replace(/^carry:/, '');

/** Where the owner's choices for a task are stored: once for all occurrences of a repeating event. */
export const choiceKey = (t: Pick<Task, 'id' | 'originalId' | 'recurringEventId'>): string =>
  t.recurringEventId ? `series:${t.recurringEventId}` : recordKey(t);

/** The owner's choices for a task, or undefined when they made none. */
export function choicesFor(
  file: TasksFile | null | undefined,
  t: Pick<Task, 'id' | 'originalId' | 'recurringEventId'>,
): Task['chosen'] {
  const r = file?.tasks[choiceKey(t)];
  if (r?.importance === undefined && r?.ongoing === undefined) return undefined;
  return { importance: r.importance, ongoing: r.ongoing };
}

/** Ticking a task off finishes it for good, unless it's ongoing and due after tomorrow. */
export function isFinal(t: Pick<Task, 'ongoing' | 'due'>, today: ISODate): boolean {
  return !t.ongoing || daysBetween(today, t.due) <= 1;
}

/**
 * Whether ticks go in tasks.json rather than the state of the day (`date`) it's
 * on: when it's on more than one day's list, or could still be moved to
 * another day in Google Calendar.
 */
export function tracksAcrossDays(t: Pick<Task, 'source' | 'ongoing' | 'multiDay' | 'inCalendar'>, date: ISODate, today: ISODate): boolean {
  return t.source !== 'carried' && (t.ongoing || Boolean(t.multiDay) || (t.inCalendar && date > today));
}

/** Ticks off or dismisses a task in its record. An ongoing one is only cleared for today until it's final. */
export function updateRecord(
  record: TaskRecord,
  t: Pick<Task, 'ongoing' | 'due'>,
  change: { done?: boolean; dismissed?: boolean },
  today: ISODate,
  now: string,
): void {
  if (change.done === true) {
    if (isFinal(t, today)) record.finishedAt = now;
    else record.days = { ...record.days, [today]: now };
  }
  if (change.done === false) {
    delete record.finishedAt;
    if (record.days) delete record.days[today];
  }
  if (change.dismissed === true) record.dismissedAt = now;
  if (change.dismissed === false) delete record.dismissedAt;
}

/** After a task ticked off today changes type (`t` is the new one): makes that tick mean what it would have for that type. */
export function retick(record: TaskRecord, t: Pick<Task, 'ongoing' | 'due'>, today: ISODate, tickedAt: string): void {
  updateRecord(record, t, { done: false }, today, tickedAt);
  updateRecord(record, t, { done: true }, today, tickedAt);
}

const isEmpty = (r: TaskRecord) =>
  r.importance === undefined && r.ongoing === undefined && !r.finishedAt && !r.dismissedAt && !Object.keys(r.days ?? {}).length;

const MAX_RECORDS = 1000;

/** Changes one record in the file, dropping it if nothing is left in it. */
export function editRecord(file: TasksFile | null, key: string, change: (r: TaskRecord) => void): TasksFile {
  const { [key]: current, ...rest } = file?.tasks ?? {};
  const record: TaskRecord = structuredCloneJson(current ?? {});
  change(record);
  // The latest change goes last, so the ones dropped are the longest untouched.
  const entries = Object.entries(rest);
  if (!isEmpty(record)) entries.push([key, record]);
  return { tasks: Object.fromEntries(entries.slice(-MAX_RECORDS)) };
}

/** `structuredClone` isn't available in every JS engine this runs in (Hermes). */
const structuredCloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
