/** A particle layer: GL points placed by the vertex shader alone, from `gl_VertexID` and the time. */
export interface Particles {
  count: number;
  /** Vertex shader body. Sets `gl_Position`, `gl_PointSize` and any `out` varyings. */
  vert: string;
  /** Fragment shader body. Writes premultiplied colour to `o`; alpha 0 makes it additive. */
  frag: string;
}

/**
 * An animated wallpaper. Everything is drawn by shaders from a few KB of text,
 * so a scene has no images or video, and new ones reach the phone as an
 * ordinary app update: the native side runs whatever it's given.
 *
 * Each frame costs one full-screen pass, one small pass and a few points:
 *   base     the landscape. Drawn once into a texture, so it can be expensive.
 *   glow     what moves softly (aurora, smoke, light), at a fraction of the
 *            screen's resolution every frame.
 *   compose  puts the two together at full resolution. Keep it tiny.
 */
export interface Scene {
  id: string;
  name: string;
  /** One line for the picker. */
  blurb: string;
  /** Dark scenes get light ink. Also tells Android which clock colour to use. */
  tone: 'dark' | 'light';
  /** Main, secondary and accent colour, for the system's theming. */
  colors: [string, string, string];
  /** `vec4 base(vec2 uv)`: rgb, and in alpha how much of the glow shows there (1 = open sky, 0 = in front of it). */
  base: string;
  /** `vec3 glow(vec2 uv)`: light to add. Can read `u_base`. */
  glow: string;
  /** Replaces the default `vec3 compose(vec2 uv, vec4 base, vec3 glow)`, which is `base.rgb + glow * base.a`. */
  compose?: string;
  particles?: Particles[];
}

/** What the native side runs: complete shader sources, nothing left to assemble. */
export interface ScenePackage {
  /** Bump when an older APK couldn't run the package. */
  format: 1;
  id: string;
  tone: 'dark' | 'light';
  colors: [string, string, string];
  fps: number;
  /** Seconds of movement after waking before the scene comes to rest. */
  settleAfter: number;
  /** Width of each pass's texture in pixels; the height follows the screen's shape. */
  baseWidth: number;
  glowWidth: number;
  vert: string;
  base: string;
  glow: string;
  compose: string;
  particles: Particles[];
  overlay: { vert: string; frag: string };
}
