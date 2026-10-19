import type { NextRequest } from 'next/server';
import { focusPayload, loadContext, upcomingFor } from '@/lib/data';
import { handle } from '@/lib/http';
import { buildWallpaperModel } from '@/lib/wallpaper/model';
import { renderWallpaper, wallpaperEtag } from '@/lib/wallpaper/render';
import type { WallpaperSettings } from '@reminder/shared';

export const runtime = 'nodejs';
export const maxDuration = 30;

function int(value: string | null, fallback: number, min: number, max: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(Math.min(max, Math.max(min, n))) : fallback;
}

/** Unsaved settings from the settings page's live preview. */
function previewOverrides(q: URLSearchParams): Partial<WallpaperSettings> {
  const out: Partial<WallpaperSettings> = {};
  const num = (k: string, min: number, max: number) => {
    const v = q.get(k);
    if (v === null) return undefined;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : undefined;
  };
  const safeTop = num('safeTop', 0, 0.6);
  const safeBottom = num('safeBottom', 0, 0.4);
  const fontScale = num('fontScale', 0.6, 1.6);
  if (safeTop !== undefined) out.safeTop = safeTop;
  if (safeBottom !== undefined) out.safeBottom = safeBottom;
  if (fontScale !== undefined) out.fontScale = fontScale;
  const completed = q.get('completed');
  if (completed === 'strike' || completed === 'hide') out.completed = completed;
  const panel = q.get('panel');
  if (panel === '1' || panel === '0') out.panel = panel === '1';
  return out;
}

/**
 * The lock-screen image for whatever the phone should show now. The ETag
 * covers everything drawn, so a phone that already has it gets a 304.
 */
export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const q = req.nextUrl.searchParams;
    const width = int(q.get('w'), 1440, 360, 2160);
    const height = int(q.get('h'), 3200, 640, 4800);
    const ctx = await loadContext(['today', 'tomorrow'], { upcoming: true });
    const { focus, streak } = focusPayload(ctx);
    const model = buildWallpaperModel(focus, {
      width,
      height,
      now: ctx.now,
      streak: streak.current,
      clock: ctx.settings.clock,
      wallpaper: { ...ctx.settings.wallpaper, ...previewOverrides(q) },
      upcoming: upcomingFor(ctx, focus),
    });

    const etag = wallpaperEtag(model);
    const headers = { etag, 'cache-control': 'private, no-cache' };
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    const jpeg = await renderWallpaper(model);
    return new Response(new Uint8Array(jpeg), { headers: { ...headers, 'content-type': 'image/jpeg' } });
  });
}
