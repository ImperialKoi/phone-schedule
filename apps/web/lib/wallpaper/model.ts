import {
  formatTime,
  monthDay,
  nowNext,
  sinceLabel,
  untilLabel,
  weekdayOf,
  type Focus,
  type Settings,
  type UpcomingTask,
  type WallpaperSettings,
} from '@reminder/shared';

/** Bump when the layout or the paper texture changes, so phones re-download. */
export const RENDERER_VERSION = 7;

export type Mark = 'now' | 'next' | 'overdue';

export interface WallpaperTask {
  title: string;
  /** Time column: "6pm", or "↻ Thu" for carried tasks (`carried` set). */
  label?: string;
  carried?: boolean;
  done: boolean;
  mark?: Mark;
}

export interface WallpaperSection {
  name: string;
  color: string;
  done: number;
  total: number;
  tasks: WallpaperTask[];
  /** Tasks left out for lack of room. */
  more: number;
}

/** A task from a later day, under "Coming up". */
export interface WallpaperUpcoming {
  title: string;
  /** "Mon", or "Oct 29" when more than six days away. */
  label: string;
  color: string;
  /** From a priority category; listed first, in darker ink. */
  priority: boolean;
}

export interface WallpaperModel {
  width: number;
  height: number;
  /** Base text size in pixels after fitting. */
  font: number;
  padTop: number;
  padBottom: number;
  padSide: number;
  timeColumn: number;
  banner?: string;
  weekday: string;
  subline: string;
  sections: WallpaperSection[];
  /** As many later tasks as fit under the day's list. */
  upcoming: WallpaperUpcoming[];
  empty?: string;
  /** "paper", or the sha of the uploaded image (so a new upload changes the ETag). */
  background: string;
  /** Light panel behind the list. */
  panel: boolean;
}

// Layout metrics, in multiples of the base font size. Shared with layout.tsx.
export const M = {
  bannerLine: 1.35,
  weekday: 1.9,
  weekdayLine: 1.12,
  subline: 0.72,
  sublineLine: 1.5,
  headerGap: 0.55,
  sectionGap: 0.75,
  sectionTitle: 1.05,
  sectionTitleLine: 1.45,
  row: 1.42,
  more: 1.15,
  time: 0.68,
  panelPad: 0.75,
  panelRadius: 0.9,
};

interface Options {
  width: number;
  height: number;
  now: Date;
  streak: number;
  clock: Settings['clock'];
  wallpaper: WallpaperSettings;
  /** Later tasks, most important first. */
  upcoming?: UpcomingTask[];
}

function heightOf(m: Pick<WallpaperModel, 'banner' | 'sections' | 'upcoming' | 'empty' | 'panel'>, font: number): number {
  let h = font * (M.weekday * M.weekdayLine + M.subline * M.sublineLine + M.headerGap);
  if (m.panel) h += 2 * font * M.panelPad;
  if (m.banner) h += font * M.bannerLine;
  if (m.empty) h += font * (M.sectionGap + M.row);
  for (const s of m.sections) {
    h += font * (M.sectionGap + M.sectionTitle * M.sectionTitleLine + s.tasks.length * M.row);
    if (s.more) h += font * M.more;
  }
  if (m.upcoming.length) h += font * (M.sectionGap + M.sectionTitle * M.sectionTitleLine + m.upcoming.length * M.row);
  return h;
}

/** Turns the focused day into what the lock screen shows, shrinking or trimming it to fit. */
export function buildWallpaperModel(focus: Focus, opts: Options): WallpaperModel {
  const view = focus.view;
  const tz = view.timezone;
  const isToday = focus.mode === 'today';
  const marks = isToday ? nowNext(view, opts.now) : { now: [], next: undefined, overdue: [] };
  const markOf = (id: string): Mark | undefined =>
    marks.now.includes(id) ? 'now' : marks.next === id ? 'next' : marks.overdue.includes(id) ? 'overdue' : undefined;

  const sections: WallpaperSection[] = view.sections
    .filter((s) => s.onWallpaper)
    .map((s) => {
      const tasks = s.tasks
        .filter((t) => !(t.done && opts.wallpaper.completed === 'hide'))
        .map<WallpaperTask>((t) => ({
          title: t.title,
          done: t.done,
          mark: t.done ? undefined : markOf(t.id),
          ...(t.carriedFrom
            ? { label: sinceLabel(t.carriedFrom, view.date), carried: true }
            : t.start && !t.allDay
              ? { label: formatTime(t.start, tz, opts.clock) }
              : {}),
        }));
      return {
        name: s.name,
        color: s.color,
        done: s.tasks.filter((t) => t.done).length,
        total: s.tasks.length,
        tasks,
        more: 0,
      };
    })
    .filter((s) => s.tasks.length > 0);

  const counts = view.counts;
  const parts = [isToday ? monthDay(view.date) : `Tomorrow · ${monthDay(view.date)}`];
  if (counts.total) parts.push(isToday ? `${counts.done} of ${counts.total} done` : `${counts.total} to do`);
  if (opts.streak > 1) parts.push(`${opts.streak}-day streak`);

  const model: WallpaperModel = {
    width: opts.width,
    height: opts.height,
    font: 0,
    padTop: Math.round(opts.height * opts.wallpaper.safeTop),
    padBottom: Math.round(opts.height * opts.wallpaper.safeBottom),
    // With a panel, its own padding provides the margin.
    padSide: Math.round(opts.width * (opts.wallpaper.panel ? 0.055 : 0.085)),
    timeColumn: 0,
    banner: isToday ? undefined : focus.todayAllDone ? 'All done for today' : 'Nothing left today',
    weekday: weekdayOf(view.date),
    subline: parts.join('  ·  '),
    sections,
    upcoming: [],
    empty: sections.length ? undefined : 'Nothing planned. Enjoy it.',
    background: opts.wallpaper.background?.sha ?? 'paper',
    panel: Boolean(opts.wallpaper.panel),
  };

  // Fit: shrink the text first, then drop ticked-off tasks, then cap each section.
  const available = opts.height - model.padTop - model.padBottom;
  const base = opts.height * 0.0185 * opts.wallpaper.fontScale;
  const minFont = base * 0.66;
  let font = base;
  while (font > minFont && heightOf(model, font) > available) font *= 0.96;
  font = Math.max(font, minFont);

  if (heightOf(model, font) > available) {
    for (const s of model.sections) {
      const kept = s.tasks.filter((t) => !t.done);
      s.more += s.tasks.length - kept.length;
      s.tasks = kept;
    }
  }
  for (let cap = 12; cap >= 1 && heightOf(model, font) > available; cap--) {
    for (const s of model.sections) {
      if (s.tasks.length > cap) {
        s.more += s.tasks.length - cap;
        s.tasks = s.tasks.slice(0, cap);
      }
    }
  }
  model.sections = model.sections.filter((s) => s.tasks.length || s.more);

  model.font = Math.round(font);
  // Once the whole day fits, later tasks fill the room that's left, without shrinking the day.
  if (model.sections.every((s) => !s.more)) {
    for (const u of opts.upcoming ?? []) {
      model.upcoming.push({ title: u.task.title, label: untilLabel(u.date, focus.today.date), color: u.color, priority: u.priority });
      if (heightOf(model, model.font) > available) {
        model.upcoming.pop();
        break;
      }
    }
  }

  const longest = Math.max(
    0,
    ...model.sections.flatMap((s) => s.tasks.map((t) => (t.label ?? '').length + (t.carried ? 2 : 0))),
    ...model.upcoming.map((u) => u.label.length),
  );
  // Courier Prime is monospaced: each character is 0.6em wide.
  model.timeColumn = longest ? Math.round(model.font * (M.time * 0.6 * longest + 0.6)) : 0;
  return model;
}
