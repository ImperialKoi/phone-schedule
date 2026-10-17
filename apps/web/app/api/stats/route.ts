import type { NextRequest } from 'next/server';
import { describeColorKey, summarizeDay } from '@reminder/shared';
import { liveStreak, loadContext, viewFor } from '@/lib/data';
import { handle } from '@/lib/http';

export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const ctx = await loadContext(['today']);
    const today = viewFor(ctx, ctx.today);
    const days = (ctx.stats?.days ?? []).slice(-60);

    // Completion by category over the last 30 finished days.
    const byCategory = new Map<string, { colorKey: string; name: string; color: string; total: number; done: number }>();
    for (const d of days.slice(-30)) {
      for (const [colorKey, c] of Object.entries(d.perCategory)) {
        const named = ctx.settings.categories.find((x) => x.colorKey === colorKey)?.name;
        const entry = byCategory.get(colorKey) ?? {
          colorKey,
          name: named || c.name,
          color: describeColorKey(colorKey, ctx.calendars).color,
          total: 0,
          done: 0,
        };
        entry.total += c.total;
        entry.done += c.done;
        byCategory.set(colorKey, entry);
      }
    }

    const rollovers = Object.entries(ctx.stats?.rollovers ?? {})
      .map(([id, r]) => ({ id, ...r, color: describeColorKey(r.colorKey, ctx.calendars).color }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    return {
      today: summarizeDay(today),
      days,
      streak: liveStreak(ctx, today),
      categories: [...byCategory.values()].sort((a, b) => b.total - a.total),
      rollovers,
    };
  });
}
