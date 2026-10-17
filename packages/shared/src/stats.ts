import type { CarryFile, DaySummary, DayView, StatsFile } from './types';

export function emptyStats(): StatsFile {
  return { days: [], currentStreak: 0, bestStreak: 0, rollovers: {} };
}

export function summarizeDay(view: DayView): DaySummary {
  const perCategory: DaySummary['perCategory'] = {};
  for (const s of view.sections) {
    perCategory[s.colorKey] = {
      name: s.name,
      total: s.tasks.length,
      done: s.tasks.filter((t) => t.done).length,
    };
  }
  return {
    date: view.date,
    total: view.counts.total,
    done: view.counts.done,
    dismissed: view.counts.dismissed,
    carriedOut: view.counts.remaining,
    perCategory,
  };
}

/**
 * A streak counts consecutive perfect days (nothing rolled over). Days with no
 * tasks neither extend nor break it.
 */
export function computeStreaks(days: DaySummary[]): { current: number; best: number } {
  let current = 0;
  let best = 0;
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    if (d.total === 0) continue;
    if (d.carriedOut === 0) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return { current, best };
}

const MAX_DAYS = 400;
const MAX_ROLLOVERS = 100;

/** Adds (or replaces) a finished day. Rollovers are only counted the first time a day is added. */
export function addDayToStats(stats: StatsFile, summary: DaySummary, carry?: CarryFile): StatsFile {
  const isNew = !stats.days.some((d) => d.date === summary.date);
  const days = stats.days
    .filter((d) => d.date !== summary.date)
    .concat(summary)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-MAX_DAYS);

  const rollovers = { ...stats.rollovers };
  if (carry && isNew) {
    for (const c of carry.tasks) {
      rollovers[c.originalId] = {
        title: c.title,
        colorKey: c.colorKey,
        count: (rollovers[c.originalId]?.count ?? 0) + 1,
      };
    }
  }
  const topRollovers = Object.fromEntries(
    Object.entries(rollovers)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, MAX_ROLLOVERS),
  );

  const { current, best } = computeStreaks(days);
  return {
    days,
    currentStreak: current,
    bestStreak: Math.max(best, stats.bestStreak),
    rollovers: topRollovers,
  };
}
