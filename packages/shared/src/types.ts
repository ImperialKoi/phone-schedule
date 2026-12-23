/** A calendar day, `YYYY-MM-DD`, always in the owner's time zone. */
export type ISODate = string;

// ---------------------------------------------------------------------------
// Files on the `data` branch. Each file has exactly one writer (see PLAN.md).
// ---------------------------------------------------------------------------

/** One Google Calendar event, normalised. Written by the sync Action. */
export interface CalendarEvent {
  /** Google event id. Recurring events use the per-instance id. */
  id: string;
  calendarId: string;
  recurringEventId?: string;
  title: string;
  allDay: boolean;
  /** RFC 3339 date-time for timed events, `YYYY-MM-DD` for all-day events. */
  start: string;
  /** Exclusive end, same format as `start`. */
  end: string;
  /** The event's own colour (`1`–`11`). Absent when it uses its calendar's colour. */
  colorId?: string;
  location?: string;
  htmlLink?: string;
}

/** `calendar/<date>.json` */
export interface CalendarSnapshot {
  date: ISODate;
  timezone: string;
  events: CalendarEvent[];
}

export type CalendarAccessRole = 'owner' | 'writer' | 'reader' | 'freeBusyReader';

export interface CalendarInfo {
  id: string;
  name: string;
  /** Hex colour as shown in the Google Calendar UI. */
  color: string;
  accessRole: CalendarAccessRole;
  primary: boolean;
  timeZone?: string;
  /** Shown in the Google Calendar UI. Only selected calendars are synced. */
  selected?: boolean;
}

/** `calendars.json` */
export interface CalendarsFile {
  timezone: string;
  calendars: CalendarInfo[];
  /** The last day the events more than a month ahead were synced. That can fail without the rest failing. */
  laterSyncedOn?: ISODate;
}

/** A task rolled over from an earlier day. */
export interface CarriedTask {
  /** `carry:<originalId>` */
  id: string;
  /** The id the task had on the day it first appeared (`gcal:…` or `local:…`). */
  originalId: string;
  title: string;
  colorKey: string;
  /** The day the task was originally due. */
  firstDate: ISODate;
  /** Original start time, for display only. */
  originalStart?: string;
  /** Google event id and series, used to avoid showing a task twice. */
  eventId?: string;
  recurringEventId?: string;
  htmlLink?: string;
}

/** `carry/<date>.json` — written once per day by the sync Action. */
export interface CarryFile {
  date: ISODate;
  from: ISODate;
  tasks: CarriedTask[];
}

/** A task added from the web or phone app. */
export interface AddedTask {
  /** `gcal:<eventId>` when written to Google Calendar, otherwise `local:<uuid>`. */
  id: string;
  title: string;
  allDay: boolean;
  /** RFC 3339 date-time, timed tasks only. */
  start?: string;
  end?: string;
  colorKey: string;
  /** Calendar holding the Google event, when written back. */
  calendarId?: string;
  createdAt: string;
  /** Last edit made in the app. */
  editedAt?: string;
  /** Last edit that changed when it is. */
  timeEditedAt?: string;
}

/** `state/<date>.json` — written only by the backend. */
export interface DayState {
  date: ISODate;
  /** task id → time it was ticked off */
  done: Record<string, string>;
  /** task id → time it was dismissed */
  dismissed: Record<string, string>;
  added: AddedTask[];
}

/** How much a task matters, whatever its deadline. */
export type Importance = 'high' | 'medium' | 'low';

/** Where a task goes on the list: its importance and the time left, combined. */
export type Priority = 'high' | 'medium' | 'low';

/** What the owner chose for one task, and how it's going. */
export interface TaskRecord {
  /** Absent: worked out from the category and title (see `classify`). */
  importance?: Importance;
  ongoing?: boolean;
  /** Ongoing tasks: each day it was ticked off for that day only → the time. */
  days?: Record<ISODate, string>;
  /** When it was ticked off, or dismissed, for good. */
  finishedAt?: string;
  dismissedAt?: string;
}

/**
 * `tasks.json` — written only by the backend. Holds what doesn't belong to a
 * single day. Keyed by the task's first id (`gcal:…`, `local:…`), or by
 * `series:<id>` for choices that cover every occurrence of a repeating event.
 */
export interface TasksFile {
  tasks: Record<string, TaskRecord>;
}

/**
 * How a category's repeats show on the list: `once` shows only the next task
 * of each name (for weekly things like clubs), `normal` shows them all.
 * Occurrences of one recurring event always show once.
 */
export type UpcomingMode = 'normal' | 'once';

export interface CategorySetting {
  colorKey: string;
  name: string;
  order: number;
  onWallpaper: boolean;
  /** Absent: worked out from the name (see `defaultUpcoming`). */
  upcoming?: UpcomingMode;
  /** For all of its tasks. Absent or null: worked out per task (see `classify`). */
  importance?: Importance | null;
  ongoing?: boolean | null;
}

export interface WallpaperSettings {
  /** Share of the screen height kept clear at the top (clock) and bottom (shortcuts), 0–1. */
  safeTop: number;
  safeBottom: number;
  /** Multiplier on the base text size. */
  fontScale: number;
  /** A light panel behind the list, for busy or dark backgrounds. */
  panel: boolean;
  /** Uploaded image (`background.jpg` on the data branch). Absent: the built-in paper. */
  background?: { sha: string; uploadedAt: string };
}

/** `settings.json` — written only by the backend. */
export interface Settings {
  /** Overrides the primary calendar's time zone. */
  timezone?: string;
  clock: '12h' | '24h';
  categories: CategorySetting[];
  calendars: {
    /** Calendar ids to leave out of the sync. */
    excluded: string[];
    /** Calendar that new tasks are written to. Defaults to the primary calendar. */
    writeTo?: string;
  };
  wallpaper: WallpaperSettings;
}

/** One summarised day in `stats.json`. */
export interface DaySummary {
  date: ISODate;
  total: number;
  done: number;
  dismissed: number;
  /** Unfinished tasks that rolled over to the next day. */
  carriedOut: number;
  perCategory: Record<string, { name: string; total: number; done: number }>;
}

/** `stats.json` — written only by the sync Action. */
export interface StatsFile {
  days: DaySummary[];
  currentStreak: number;
  bestStreak: number;
  /** original task id → how many times it rolled over */
  rollovers: Record<string, { title: string; count: number; colorKey: string }>;
}

// ---------------------------------------------------------------------------
// Computed views
// ---------------------------------------------------------------------------

export type TaskSource = 'calendar' | 'added' | 'carried';

export interface Task {
  id: string;
  title: string;
  source: TaskSource;
  colorKey: string;
  allDay: boolean;
  start?: string;
  end?: string;
  /** Finished, or for an ongoing task: ticked off for this day. */
  done: boolean;
  doneAt?: string;
  /** The day it has to be finished by: the last day of a multi-day event. */
  due: ISODate;
  importance: Importance;
  /** Worked on over several days: ticking it off only clears it for the day, until the day before it's due. */
  ongoing: boolean;
  /** The owner's own choices for this task, where they made one. */
  chosen?: { importance?: Importance; ongoing?: boolean };
  /** On the list of more than one day. */
  multiDay?: boolean;
  /** Days it was ticked off for that day only → the time. */
  progress?: Record<ISODate, string>;
  /** For carried tasks: the day it was first due. */
  carriedFrom?: ISODate;
  /** For carried tasks: the id it had on its first day. */
  originalId?: string;
  originalStart?: string;
  /** True when the task was added from the app, so it can be edited or deleted. */
  editable: boolean;
  /** True when the task lives in Google Calendar. */
  inCalendar: boolean;
  eventId?: string;
  calendarId?: string;
  recurringEventId?: string;
  location?: string;
  htmlLink?: string;
}

export interface Section {
  colorKey: string;
  name: string;
  color: string;
  order: number;
  onWallpaper: boolean;
  upcoming: UpcomingMode;
  tasks: Task[];
}

export interface DayView {
  date: ISODate;
  timezone: string;
  sections: Section[];
  /** Dismissed tasks, kept so they can be restored. */
  dismissed: Task[];
  counts: { total: number; done: number; remaining: number; dismissed: number };
  /** Every task is done or dismissed, and there was at least one. */
  allDone: boolean;
}

/** A task on the list of everything there is to do. */
export interface BoardTask extends Task {
  /** The day whose list it's on: the one to send with changes. */
  date: ISODate;
  /** Days until it's due; negative when it's overdue. */
  daysLeft: number;
  priority: Priority;
  /** Ticking it off now finishes it for good (rather than for today). */
  final: boolean;
  category: string;
  color: string;
  onWallpaper: boolean;
}

/** Everything there is to do, from overdue to however far ahead, by priority. */
export interface Board {
  today: ISODate;
  /** High, medium, low. Each is in deadline order. */
  groups: { priority: Priority; tasks: BoardTask[] }[];
  /** Ticked off today, so it can be undone. */
  done: BoardTask[];
  /** Kept so they can be restored. */
  dismissed: (Task & { date: ISODate })[];
}

/** A task with a start time, for the phone to notify about and ring for. */
export interface Reminder {
  id: string;
  date: ISODate;
  title: string;
  /** RFC 3339 date-time. */
  start: string;
}

export interface NowNext {
  now: string[];
  next?: string;
  overdue: string[];
}

export interface Focus {
  /** `mode` and `view` are for phone builds from before the priority list. */
  mode: 'today' | 'tomorrow';
  /** True when today had tasks and all of them are finished. */
  todayAllDone: boolean;
  today: DayView;
  /** The view to show: today, or tomorrow once today is finished. */
  view: DayView;
}
