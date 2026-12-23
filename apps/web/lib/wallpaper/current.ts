import type { WallpaperSettings } from '@reminder/shared';
import { focusPayload, type Context } from '../data';
import { buildWallpaperModel, type WallpaperModel } from './model';

/** What the lock screen should show right now. */
export function wallpaperModel(
  ctx: Context,
  { width, height, overrides }: { width: number; height: number; overrides?: Partial<WallpaperSettings> },
): WallpaperModel {
  const { board, focus, streak } = focusPayload(ctx);
  return buildWallpaperModel(board, focus.today, {
    width,
    height,
    now: ctx.now,
    streak: streak.current,
    clock: ctx.settings.clock,
    wallpaper: { ...ctx.settings.wallpaper, ...overrides },
  });
}
