import { aurora } from './aurora';
import { cabin } from './cabin';
import { forest } from './forest';
import { frost } from './frost';
import { baseFrag, composeFrag, FULLSCREEN_VERT, glowFrag, OVERLAY_FRAG, OVERLAY_VERT, particleFrag, particleVert, slim } from './glsl';
import { lake } from './lake';
import type { Scene, ScenePackage } from './types';

export type { Scene, ScenePackage } from './types';

export const SCENES: Scene[] = [aurora, cabin, forest, frost, lake];

export const sceneById = (id: string): Scene | undefined => SCENES.find((s) => s.id === id);

export function buildPackage(s: Scene): ScenePackage {
  return {
    format: 1,
    id: s.id,
    tone: s.tone,
    colors: s.colors,
    fps: 30,
    settleAfter: 20,
    baseWidth: 720,
    glowWidth: 240,
    vert: FULLSCREEN_VERT,
    base: slim(baseFrag(s.base)),
    glow: slim(glowFrag(s.glow)),
    compose: slim(composeFrag(s.compose)),
    particles: (s.particles ?? []).map((p) => ({ count: p.count, vert: slim(particleVert(p.vert)), frag: slim(particleFrag(p.frag)) })),
    overlay: { vert: OVERLAY_VERT, frag: OVERLAY_FRAG },
  };
}
