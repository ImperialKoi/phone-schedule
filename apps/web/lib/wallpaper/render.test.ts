import { describe, expect, it } from 'vitest';
import type { WallpaperModel } from './model';
import { DAY, NIGHT, PAPER } from './palette';
import { wallpaperEtag } from './render';

const model = { width: 1080, height: 2400, weekday: 'Saturday', background: 'paper', panel: false } as WallpaperModel;

describe('wallpaperEtag', () => {
  it('tells the full image, the dark overlay and the light overlay apart', () => {
    const tags = [wallpaperEtag(model), wallpaperEtag(model, 'dark'), wallpaperEtag(model, 'light')];
    expect(new Set(tags).size).toBe(3);
  });

  it('ignores the background for overlays, which are drawn without it', () => {
    const uploaded = { ...model, background: 'abc123' };
    expect(wallpaperEtag(uploaded, 'dark')).toBe(wallpaperEtag(model, 'dark'));
    expect(wallpaperEtag(uploaded)).not.toBe(wallpaperEtag(model));
  });

  it('changes with the list', () => {
    expect(wallpaperEtag({ ...model, weekday: 'Sunday' }, 'dark')).not.toBe(wallpaperEtag(model, 'dark'));
  });
});

describe('palettes', () => {
  it('keep colours as #rrggbb, because the list appends an opacity to them', () => {
    for (const hex of ['#3f51b5', '#8E24AA', '#000000', '#ffffff']) {
      expect(NIGHT.tint(hex)).toMatch(/^#[0-9a-f]{6}$/i);
      expect(PAPER.tint(hex)).toBe(hex);
      expect(DAY.heading!(hex)).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });
});
