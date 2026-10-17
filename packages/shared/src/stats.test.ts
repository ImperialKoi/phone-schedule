import { describe, expect, it } from 'vitest';
import { addDayToStats, computeStreaks, emptyStats } from './stats';
import type { CarryFile, DaySummary } from './types';

const day = (date: string, total: number, carriedOut: number): DaySummary => ({
  date,
  total,
  done: total - carriedOut,
  dismissed: 0,
  carriedOut,
  perCategory: {},
});

describe('stats', () => {
  it('counts consecutive perfect days, skipping empty days', () => {
    const days = [day('2026-10-10', 3, 1), day('2026-10-11', 2, 0), day('2026-10-12', 0, 0), day('2026-10-13', 4, 0)];
    expect(computeStreaks(days)).toEqual({ current: 2, best: 2 });
  });

  it('resets the current streak but keeps the best', () => {
    const days = [day('2026-10-10', 1, 0), day('2026-10-11', 1, 0), day('2026-10-12', 1, 0), day('2026-10-13', 2, 1)];
    expect(computeStreaks(days)).toEqual({ current: 0, best: 3 });
  });

  it('counts rollovers once per day even if the day is added twice', () => {
    const carry: CarryFile = {
      date: '2026-10-14',
      from: '2026-10-13',
      tasks: [{ id: 'carry:local:a', originalId: 'local:a', title: 'A', colorKey: 'event:1', firstDate: '2026-10-13' }],
    };
    let stats = addDayToStats(emptyStats(), day('2026-10-13', 2, 1), carry);
    stats = addDayToStats(stats, day('2026-10-13', 2, 1), carry);
    expect(stats.days).toHaveLength(1);
    expect(stats.rollovers['local:a']).toEqual({ title: 'A', colorKey: 'event:1', count: 1 });
  });
});
