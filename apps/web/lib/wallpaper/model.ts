import {
  PRIORITY_STYLE,
  boardSummary,
  boardTasks,
  dueLabel,
  monthDay,
  nowNext,
  weekdayOf,
  type Board,
  type DayView,
  type Priority,
  type Settings,
  type WallpaperSettings,
} from '@reminder/shared';

/** Bump when the layout or the paper texture changes, so phones re-download. */
export const RENDERER_VERSION = 8;

export type Mark = 'now' | 'next' | 'overdue';

export interface WallpaperTask {
  title: string;
  /** When it's due: "6pm", "today", "Fri", or "Thu" for one that rolled over (`carried` set). */
  label: string;
  carried?: boolean;
  /** Its category's colour. */
  color: string;
  mark?: Mark;
}

export interface WallpaperGroup {
  name: string;
  color: string;
  tasks: WallpaperTask[];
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
  /** Tasks by priority, high first. */
  groups: WallpaperGroup[];
  /** Tasks left out for lack of room: the lowest priority, latest deadlines. */
  more: number;
  /** Which colour is which category, when there's room for it. */
  legend: { name: string; color: string }[];
  empty?: string;
  /** "paper", or the sha of the uploaded image (so a new upload changes the ETag). */
  background: string;
  /** Light panel behind the list. */
  panel: boolean;
}

// Layout metrics, in multiples of the base font size. Shared with layout.tsx and list.tsx.
export const M = {
  bannerLine: 1.35,
  weekday: 1.9,
  weekdayLine: 1.12,
  subline: 0.66,
  sublineLine: 1.6,
  headerGap: 0.3,
  groupGap: 0.55,
  groupTitle: 0.92,
  groupTitleLine: 1.45,
  row: 1.42,
  more: 1.15,
  legend: 0.56,
  legendGap: 0.5,
  legendLine: 0.95,
  time: 0.68,
  panelPad: 0.75,
  panelRadius: 0.9,
};

/** Around a name in the legend, in multiples of its text size. */
export const LEGEND_GAPS = { dotSize: 0.8, dot: 0.35, item: 1.1 };

/** Courier Prime is monospaced: each character is this wide, in ems. */
const TYPE_WIDTH = 0.6;

interface Options {
  width: number;
  height: number;
  now: Date;
  streak: number;
  clock: Settings['clock'];
  wallpaper: WallpaperSettings;
}

/** The lock screen's fonts have none, and would draw empty boxes. */
const withoutEmoji = (title: string) =>
  title.replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim() || title;

interface Row extends WallpaperTask {
  priority: Priority;
}

/** Consecutive tasks of one priority, under its heading. */
function grouped(rows: Row[]): WallpaperGroup[] {
  const groups = new Map<Priority, WallpaperGroup>();
  for (const { priority, ...task } of rows) {
    let g = groups.get(priority);
    if (!g) groups.set(priority, (g = { ...PRIORITY_STYLE[priority], tasks: [] }));
    g.tasks.push(task);
  }
  return [...groups.values()];
}

function heightOf(m: Pick<WallpaperModel, 'banner' | 'groups' | 'more' | 'legend' | 'empty' | 'panel'>, font: number): number {
  let h = M.weekday * M.weekdayLine + M.subline * M.sublineLine + M.headerGap;
  if (m.panel) h += 2 * M.panelPad;
  if (m.banner) h += M.bannerLine;
  if (m.empty) h += M.groupGap + M.row;
  for (const g of m.groups) h += M.groupGap + M.groupTitle * M.groupTitleLine + g.tasks.length * M.row;
  if (m.more) h += M.more;
  if (m.legend.length) h += M.legendGap + M.legendLine;
  return h * font;
}

/** As many categories as fit on one line. */
function legendFor(categories: WallpaperModel['legend'], font: number, width: number): WallpaperModel['legend'] {
  const gaps = LEGEND_GAPS.dotSize + LEGEND_GAPS.dot + LEGEND_GAPS.item;
  let left = width;
  return categories.filter((c) => {
    left -= (c.name.length * TYPE_WIDTH + gaps) * M.legend * font;
    return left >= 0;
  });
}

/** Turns the list into what the lock screen shows: everything, in smaller text if need be, or as much as fits. */
export function buildWallpaperModel(board: Board, today: DayView, opts: Options): WallpaperModel {
  const tz = today.timezone;
  const marks = nowNext(today, opts.now);
  const tasks = boardTasks(board).filter((t) => t.onWallpaper);
  const rows: Row[] = tasks.map((t) => ({
    priority: t.priority,
    title: withoutEmoji(t.title),
    label: dueLabel(t, board.today, tz, opts.clock),
    color: t.color,
    ...(t.carriedFrom ? { carried: true } : {}),
    mark: marks.now.includes(t.id)
      ? 'now'
      : marks.next === t.id
        ? 'next'
        : t.daysLeft < 0 || marks.overdue.includes(t.id)
          ? 'overdue'
          : undefined,
  }));

  const model: WallpaperModel = {
    width: opts.width,
    height: opts.height,
    font: 0,
    padTop: Math.round(opts.height * opts.wallpaper.safeTop),
    padBottom: Math.round(opts.height * opts.wallpaper.safeBottom),
    // With a panel, its own padding provides the margin.
    padSide: Math.round(opts.width * (opts.wallpaper.panel ? 0.055 : 0.085)),
    timeColumn: 0,
    banner: today.allDone ? 'All done for today' : undefined,
    weekday: weekdayOf(board.today),
    subline: '',
    groups: grouped(rows),
    more: 0,
    legend: [],
    empty: rows.length ? undefined : 'Nothing planned. Enjoy it.',
    background: opts.wallpaper.background?.sha ?? 'paper',
    panel: Boolean(opts.wallpaper.panel),
  };

  // Fit: shrink the text first, then leave out tasks from the end of the list.
  const available = opts.height - model.padTop - model.padBottom;
  const base = opts.height * 0.0185 * opts.wallpaper.fontScale;
  const minFont = base * 0.66;
  let font = base;
  while (font > minFont && heightOf(model, font) > available) font *= 0.96;
  model.font = Math.floor(Math.max(font, minFont));
  for (let shown = rows.length - 1; shown > 0 && heightOf(model, model.font) > available; shown--) {
    model.groups = grouped(rows.slice(0, shown));
    model.more = rows.length - shown;
  }

  const inner = opts.width - 2 * model.padSide - (model.panel ? 2 * M.panelPad * model.font : 0);

  // One line: the streak goes first when there's no room for it.
  const parts = [monthDay(board.today), ...(tasks.length ? [boardSummary(tasks)] : []), ...(opts.streak > 1 ? [`${opts.streak}-day streak`] : [])];
  const fits = () => parts.join(' · ').length * TYPE_WIDTH * M.subline * model.font <= inner;
  while (parts.length > 1 && !fits()) parts.pop();
  model.subline = parts.join(' · ');

  // The legend only takes room that's left over.
  const categories = [...new Map(tasks.map((t) => [t.color, { name: t.category, color: t.color }])).values()];
  if (categories.length > 1) {
    model.legend = legendFor(categories, model.font, inner);
    if (heightOf(model, model.font) > available) model.legend = [];
  }

  const longest = Math.max(0, ...model.groups.flatMap((g) => g.tasks.map((t) => t.label.length + (t.carried ? 2 : 0))));
  model.timeColumn = longest ? Math.round(model.font * (M.time * TYPE_WIDTH * longest + 0.6)) : 0;
  return model;
}
