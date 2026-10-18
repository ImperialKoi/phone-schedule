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

const ASSETS = path.join(process.cwd(), 'assets');

let fonts: Promise<SatoriOptions['fonts']> | undefined;
function loadFonts() {
  fonts ??= Promise.all(
    (
      [
        ['Kalam', 'Kalam-Regular.ttf', 400],
        ['Kalam', 'Kalam-Bold.ttf', 700],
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

export function wallpaperEtag(model: WallpaperModel): string {
  const hash = createHash('sha256').update(`${RENDERER_VERSION}\n${JSON.stringify(model)}`).digest('base64url');
  return `"${hash.slice(0, 32)}"`;
}

/** Renders the lock-screen image as a JPEG. */
export async function renderWallpaper(model: WallpaperModel): Promise<Buffer> {
  const svg = await satori(createElement(WallpaperLayout, { m: model }), {
    width: model.width,
    height: model.height,
    fonts: await loadFonts(),
  });
  const overlay = new Resvg(svg, { fitTo: { mode: 'original' } }).render().asPng();
  return sharp(await background(model.background, model.width, model.height))
    .composite([{ input: overlay }])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
