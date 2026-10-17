import type { NextRequest } from 'next/server';
import { loadContext, resolveDay, viewFor } from '@/lib/data';
import { handle, HttpError } from '@/lib/http';

export async function GET(req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  return handle(req, async () => {
    const { date: ref } = await params;
    const ctx = await loadContext([ref]);
    const date = resolveDay(ref, ctx.today);
    if (!date) throw new HttpError(400, 'Use today, tomorrow or YYYY-MM-DD');
    const view = viewFor(ctx, date);
    return { view, allDone: view.allDone, today: ctx.today, clock: ctx.settings.clock };
  });
}
