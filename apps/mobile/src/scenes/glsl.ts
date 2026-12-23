// Shared by every scene. GLSL ES 3.00. Positions are `uv`: 0–1 across and up
// the screen, with (0, 0) at the bottom left. Uniforms:
//   u_res   size of what's being drawn, in pixels
//   u_time  seconds of animation; stands still while nobody is looking
//   u_wake  seconds since the screen came on, for an entrance
//   u_lsb   one step of the screen's colour depth, for dithering
export const HEADER = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec2 u_res;
uniform float u_time;
uniform float u_wake;
uniform vec3 u_lsb;
`;

// Integer hashes, because sin()-based ones differ between GPUs.
export const NOISE = `
uint pcg(uint v) {
  uint s = v * 747796405u + 2891336453u;
  uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
float hash1(int n) { return float(pcg(uint(n)) >> 8u) / 16777216.0; }
float hash2(ivec2 p) { return float(pcg(uint(p.x) + pcg(uint(p.y))) >> 8u) / 16777216.0; }
/** Smooth value noise, 0–1. */
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 c = ivec2(i);
  return mix(mix(hash2(c), hash2(c + ivec2(1, 0)), f.x), mix(hash2(c + ivec2(0, 1)), hash2(c + ivec2(1, 1)), f.x), f.y);
}
/** Six octaves of it: for the base pass only. */
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + 17.3;
    a *= 0.5;
  }
  return v;
}
float sat(float x) { return clamp(x, 0.0, 1.0); }
`;

/** Landscape shapes, for the base pass. */
export const SHAPES = `
/** Smooth-edged coverage from a distance that's positive inside. */
float cover(float d) { return sat(d / max(fwidth(d), 1e-6) + 0.5); }
/** Mountain skyline: layered folds, roughly 0–1. */
float ridge(float x, float seed) {
  float h = 0.0, a = 0.5;
  for (int i = 0; i < 7; i++) {
    h += a * (1.0 - abs(noise(vec2(x + seed, seed * 1.7)) * 2.0 - 1.0));
    x = x * 2.07 + 5.1; a *= 0.47;
  }
  return h;
}
/** One conifer, 1 tall and standing on (0, 0). Positive inside. */
float pine(vec2 p, float seed) {
  if (p.y < 0.0 || p.y > 1.0) return -1e4;
  float v = 1.0 - p.y;
  float side = p.x < 0.0 ? 0.0 : 0.37;
  float tiers = v * (9.0 + 4.0 * hash1(int(seed) + 5)) + side + 0.5 * noise(vec2(v * 9.0, seed + side));
  // Each tier of branches droops outwards, then steps back in.
  float w = 0.018 * smoothstep(0.0, 0.05, v) + 0.21 * pow(v, 0.92) * (0.58 + 0.42 * fract(tiers)) + 0.02 * (noise(vec2(v * 60.0, seed * 3.1 + side)) - 0.5);
  if (p.y < 0.05) w = 0.022;
  return w - abs(p.x);
}
/** Coverage of a row of about n conifers at uv, standing on ground, up to tall high. */
float pines(vec2 uv, float n, float seed, float ground, float tall) {
  float asp = u_res.y / u_res.x, a = 0.0;
  float cell = floor(uv.x * n);
  for (int k = -2; k <= 2; k++) {
    ivec2 id = ivec2(int(cell) + k, int(seed));
    float r = hash2(id), h = tall * mix(0.5, 1.0, hash2(id + ivec2(0, 40)));
    float at = (cell + float(k) + 0.5 + (r - 0.5) * 0.9) / n;
    // Edge width from the tree's size: fwidth() breaks where a tier steps back.
    a = max(a, sat(pine(vec2((uv.x - at) / asp, uv.y - ground) / h, floor(r * 900.0)) * h * u_res.y + 0.5));
  }
  return max(a, cover(ground - uv.y));
}
/** Stars for a sky, dim ones between a few bright ones. */
float stars(vec2 uv) {
  vec2 p = vec2(uv.x, uv.y * u_res.y / u_res.x);
  float s = 0.0;
  for (int k = 0; k < 2; k++) {
    float n = k == 0 ? 22.0 : 47.0;
    vec2 g = p * n; ivec2 id = ivec2(floor(g));
    float r = hash2(id + k * 91);
    vec2 at = vec2(hash2(id + 31), hash2(id + 57)) * 0.7 + 0.15;
    float d = length(fract(g) - at) / n;
    s += step(0.86, r) * (r - 0.8) * 5.0 * (1.0 - smoothstep(0.0003, 0.0019, d)) * (k == 0 ? 1.0 : 0.45);
  }
  return s;
}
`;

/** One triangle that covers the screen, without a vertex buffer. */
export const FULLSCREEN_VERT = `#version 300 es
out vec2 v_uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  v_uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const FRAG_IO = `
in vec2 v_uv;
out vec4 o;
`;

export const baseFrag = (scene: string) => `${HEADER}${NOISE}${SHAPES}${FRAG_IO}
${scene}
void main() {
  vec4 c = base(v_uv);
  // Dithered, so long gradients don't show steps at 8 bits.
  float n = hash2(ivec2(gl_FragCoord.xy)) - 0.5;
  o = vec4(c.rgb + n / 255.0, c.a);
}
`;

export const glowFrag = (scene: string) => `${HEADER}${NOISE}${FRAG_IO}
uniform sampler2D u_base;
${scene}
void main() { o = vec4(sqrt(max(glow(v_uv), 0.0)), 1.0); }
`;

/** The glow is stored as its square root, which keeps dim light smooth at 8 bits. */
export const composeFrag = (scene = 'vec3 compose(vec2 uv, vec4 base, vec3 glow) { return base.rgb + glow * base.a; }') => `${HEADER}${FRAG_IO}
uniform sampler2D u_base;
uniform sampler2D u_glow;
${scene}
void main() {
  vec3 g = texture(u_glow, v_uv).rgb;
  vec3 c = compose(v_uv, texture(u_base, v_uv), g * g);
  // Interleaved gradient noise hides banding on a 16-bit screen surface.
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(c + n * u_lsb, 1.0);
}
`;

export const particleVert = (body: string) => `${HEADER}${NOISE}
${body}
`;

export const particleFrag = (body: string) => `${HEADER}
out vec4 o;
${body}
`;

/** The to-do list: a texture over part of the screen, `u_rect` = left, top, right, bottom from 0 to 1. */
export const OVERLAY_VERT = `#version 300 es
uniform vec4 u_rect;
out vec2 v_uv;
void main() {
  vec2 p = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  v_uv = p;
  vec2 at = mix(u_rect.xy, u_rect.zw, p);
  gl_Position = vec4(at.x * 2.0 - 1.0, 1.0 - at.y * 2.0, 0.0, 1.0);
}
`;

export const OVERLAY_FRAG = `#version 300 es
precision mediump float;
uniform sampler2D u_list;
uniform float u_alpha;
in highp vec2 v_uv;
out vec4 o;
void main() { o = texture(u_list, v_uv) * u_alpha; }
`;

/**
 * Falling snow in three depths: far flakes small, slow and faint, near ones
 * large, soft and quick. `gust` leans the fall; every flake also sways.
 */
export const snow = (o: { count: number; size?: number; speed?: number; opacity?: number; gust?: number; tint?: string }) => ({
  count: o.count,
  vert: `
out float v_alpha;
out float v_soft;
void main() {
  int id = gl_VertexID;
  float depth = hash1(id * 7 + 1);
  depth *= depth;
  float seed = hash1(id * 7 + 2);
  float speed = mix(0.028, 0.105, depth) * mix(0.85, 1.15, hash1(id * 7 + 3)) * float(${o.speed ?? 1});
  float fall = seed + u_time * speed;
  float lap = floor(fall);
  float y = 1.06 - fract(fall) * 1.12;
  float x = fract(hash1(id * 7 + 4) + lap * 0.618034 + float(${o.gust ?? 0.12}) * fract(fall) * mix(0.6, 1.4, depth));
  float sway = u_time * mix(0.5, 1.1, hash1(id * 7 + 5)) + seed * 6.2832;
  x += (sin(sway) + 0.4 * sin(sway * 2.3)) * mix(0.006, 0.02, depth);
  float px = u_res.x / 1080.0;
  gl_Position = vec4(x * 2.12 - 1.06, y * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = mix(4.0, 30.0, depth) * px * float(${o.size ?? 1});
  v_soft = mix(0.35, 0.95, depth);
  v_alpha = mix(0.8, 0.42, depth) * float(${o.opacity ?? 1});
}
`,
  frag: `
in float v_alpha;
in float v_soft;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(1.0 - v_soft, 1.0, d)) * v_alpha;
  o = vec4(vec3(${o.tint ?? '0.95, 0.97, 1.0'}) * a, a);
}
`,
});

/** Drops comments and spare spaces, and the zero in 0.5. Lines starting with # stay as they are. */
export const slim = (glsl: string) =>
  glsl
    .split(/^(#.*\n)/m)
    .map((part) =>
      part.startsWith('#')
        ? part
        : part
            .replace(/\/\*[^]*?\*\/|\/\/.*/g, '')
            .replace(/\s+/g, ' ')
            .replace(/ ?([,;(){}=*/<>?:&|]) ?/g, '$1')
            .replace(/ ([+-]) (?![+-])/g, '$1')
            .replace(/(?<![\w.])0\.(?=\d)/g, '.')
            .replace(/(\.\d*[1-9])0+\b/g, '$1'),
    )
    .join('');
