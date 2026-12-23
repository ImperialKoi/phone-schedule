import type { NextRequest } from 'next/server';
import { EVENT_COLORS, withDefaults, type Settings } from '@reminder/shared';
import { boardViews, categoryOptions, loadContext, paths } from '@/lib/data';
import { handle, readBody } from '@/lib/http';
import { updateJson } from '@/lib/store';
import * as v from '@/lib/validate';

async function payload() {
  const ctx = await loadContext();
  const views = boardViews(ctx);
  return {
    settings: ctx.settings,
    calendars: ctx.calendars,
    categories: categoryOptions(ctx, views),
    inUse: [...new Set(views.flatMap((v) => v.sections.map((s) => s.colorKey)))],
    timezone: ctx.timezone,
    palette: EVENT_COLORS,
  };
}

export async function GET(req: NextRequest) {
  return handle(req, payload);
}

export async function PUT(req: NextRequest) {
  return handle(
    req,
    async () => {
      const body = await readBody<unknown>(req);
      await updateJson<Partial<Settings>>(paths.settings, (current) => v.settings(body, withDefaults(current)), 'Update settings');
      return payload();
    },
    { write: true },
  );
}
