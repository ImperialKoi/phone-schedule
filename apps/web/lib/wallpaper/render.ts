import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import { createElement } from 'react';
import satori, { type SatoriOptions } from 'satori';
import sharp from 'sharp';
import { loadBackground } from '../background';
import { WallpaperLayout } from './layout';
import { RENDERER_VERSION, type WallpaperModel } from './model';
import { DAY, NIGHT, PAPER, type Palette } from './palette';

const ASSETS = path.join(process.cwd(), 'assets');

let fonts: Promise<SatoriOptions['fonts']> | undefined;
function loadFonts() {
  fonts ??= Promise.all(
    (
      [
        ['Kalam', 'Kalam-Regular.ttf', 400],
        ['Kalam', 'Kalam-Bold.ttf', 700],
        ['Inter', 'Inter-Regular.woff', 400],
        ['Inter', 'Inter-Bold.woff', 700],
        // Last, because its box is the one drawn for characters that none of them have.
        ['Courier Prime', 'CourierPrime-Regular.ttf', 400],
        ['Courier Prime', 'CourierPrime-Bold.ttf', 700],
      ] as const
    ).map(async ([name, file, weight]) => ({
      name,
      weight,
      style: 'normal' as const,
      data: await readFile(path.join(ASSETS, 'fonts', file)),
    })),
  );
  return fonts;
}

const backgrounds = new Map<string, Promise<Buffer>>();

/**
 * The background at the requested size, cropped rather than stretched: the
 * uploaded image if there is one (and it can still be read), else the paper.
 */
function background(source: string, width: number, height: number): Promise<Buffer> {
  const key = `${source}:${width}x${height}`;
  let p = backgrounds.get(key);
  if (!p) {
    p = (async () => {
      const uploaded = source === 'paper' ? null : await loadBackground(source);
      return sharp(uploaded ?? path.join(ASSETS, 'paper.jpg'))
        .resize(width, height, { fit: 'cover' })
        .toBuffer();
    })();
    p.catch(() => backgrounds.delete(key));
    backgrounds.set(key, p);
  }
  return p;
}

/** Which scene the list is drawn over: a dark one needs light ink. */
export type OverlayTone = 'dark' | 'light';

/** Bump when only the overlay's look changes. */
const OVERLAY_VERSION = 2;

export function wallpaperEtag(model: WallpaperModel, overlay?: OverlayTone): string {
  // An overlay has no background of its own, so a new upload doesn't change it.
  const drawn = overlay ? `overlay:${OVERLAY_VERSION}:${overlay}\n${JSON.stringify({ ...model, background: '' })}` : JSON.stringify(model);
  const hash = createHash('sha256').update(`${RENDERER_VERSION}\n${drawn}`).digest('base64url');
  return `"${hash.slice(0, 32)}"`;
}

/** The list alone, as a PNG with a transparent background. */
async function renderList(model: WallpaperModel, p: Palette): Promise<Buffer> {
  const svg = await satori(createElement(WallpaperLayout, { m: model, p }), {
    width: model.width,
    height: model.height,
    fonts: await loadFonts(),
  });
  return new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng();
}

/** Renders the lock-screen image as a JPEG. */
export async function renderWallpaper(model: WallpaperModel): Promise<Buffer> {
  return sharp(await background(model.background, model.width, model.height))
    .composite([{ input: await renderList(model, PAPER) }])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}

export interface Overlay {
  /** Lossless WebP with alpha, cropped to what's drawn. */
  image: Buffer;
  /** Where the crop sits on the screen, in pixels from the top left. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Renders the list for an animated wallpaper, which draws it over a moving
 * scene. Cropped, because the phone keeps it in memory uncompressed.
 */
export async function renderOverlay(model: WallpaperModel, tone: OverlayTone): Promise<Overlay> {
  const list = await renderList(model, tone === 'dark' ? NIGHT : DAY);
  const { data, info } = await sharp(list)
    .trim({ background: '#00000000', threshold: 1 })
    .webp({ lossless: true, effort: 4 })
    .toBuffer({ resolveWithObject: true });
  return { image: data, x: -(info.trimOffsetLeft ?? 0), y: -(info.trimOffsetTop ?? 0), width: info.width, height: info.height };
}
