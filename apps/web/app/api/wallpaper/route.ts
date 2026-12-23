import type { NextRequest } from 'next/server';
import { loadContext } from '@/lib/data';
import { handle } from '@/lib/http';
import { wallpaperModel } from '@/lib/wallpaper/current';
import { renderOverlay, renderWallpaper, wallpaperEtag } from '@/lib/wallpaper/render';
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
  const panel = q.get('panel');
  if (panel === '1' || panel === '0') out.panel = panel === '1';
  return out;
}

/**
 * The lock-screen image for whatever the phone should show now. The ETag
 * covers everything drawn, so a phone that already has it gets a 304.
 *
 * `overlay=dark` or `overlay=light` returns only the list, as a transparent
 * WebP for an animated wallpaper with a dark or light scene. It's cropped;
 * `x-overlay` says where it goes: left, top, width and height in pixels.
 */
export async function GET(req: NextRequest) {
  return handle(req, async () => {
    const q = req.nextUrl.searchParams;
    const width = int(q.get('w'), 1440, 360, 2160);
    const height = int(q.get('h'), 3200, 640, 4800);
    const ctx = await loadContext();
    const model = wallpaperModel(ctx, { width, height, overrides: previewOverrides(q) });

    const tone = q.get('overlay');
    const overlay = tone === 'dark' || tone === 'light' ? tone : undefined;

    const etag = wallpaperEtag(model, overlay);
    const headers = { etag, 'cache-control': 'private, no-cache' };
    if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
    if (overlay) {
      const { image, x, y, width: w, height: h } = await renderOverlay(model, overlay);
      return new Response(new Uint8Array(image), { headers: { ...headers, 'content-type': 'image/webp', 'x-overlay': [x, y, w, h].join(',') } });
    }
    const jpeg = await renderWallpaper(model);
    return new Response(new Uint8Array(jpeg), { headers: { ...headers, 'content-type': 'image/jpeg' } });
  });
}
