import type { Scene } from './types';

/** smoothstep() that may also run downhill, which the real one leaves undefined. */
const RAMP = `float ramp(float a, float b, float x) { x = sat((x - a) / (b - a)); return x * x * (3.0 - 2.0 * x); }`;

/** A log cabin in a snowy clearing: moonlight from behind on the right, firelight from inside. */
export const cabin: Scene = {
  id: 'cabin',
  name: 'Cabin',
  blurb: 'Warm windows on a snowy night',
  tone: 'dark',
  colors: ['#0d1428', '#22304f', '#ffb454'],
  base: `${RAMP}
float asp;
vec4 c;
/** Paints over what's there. air: how much of the glow shows on it. */
void put(float m, vec3 k, float air) { c = mix(c, vec4(k, air), m); }
/** Snow, from blue shade (0) to full moonlight (1). */
vec3 snow(float k) { return mix(vec3(0.062, 0.108, 0.230), vec3(0.460, 0.580, 0.770), k); }
/** Coverage from a distance in cabin units, where fwidth() can't be trusted. */
float edge(float d) { return sat(d * 0.36 * u_res.x + 0.5); }

/** A snow-laden conifer standing on p = (0, 0). near: 0 behind the cabin, 1 in front. */
void fir(vec2 p, float tall, float seed, float near) {
  p = vec2(p.x / asp, p.y) / tall;
  float v = 1.0 - p.y, x = abs(p.x);
  if (v < 0.0 || v > 1.0) return;
  // Boughs droop outwards; each tier starts under the one above.
  float t = (v - 0.45 * x) * (9.0 + 4.0 * hash1(int(seed))) + 0.8 * noise(vec2(p.x * 7.0 + seed, v * 7.0)), f = fract(t);
  float w = 0.23 * pow(v, 0.9) * (0.55 + 0.45 * f) + 0.035 * (noise(vec2(v * 55.0, seed + step(0.0, p.x) * 9.0)) - 0.5) * sat(v * 5.0);
  // Snow lies along the top of each tier and hangs over it in rounded clumps.
  float n = noise(vec2(p.x * 21.0 + seed, floor(t) * 7.0)), k = fract(p.x * 24.0 + 2.5 * n);
  float hang = 0.15 + (0.35 + 0.5 * n) * sqrt(4.0 * k * (1.0 - k));
  float s = ramp(0.02, 0.25, f) * ramp(hang + 0.06, hang - 0.14, f) * (0.08 + 0.32 * ramp(-0.7, 0.9, p.x / max(w, 0.01)));
  vec3 dark = mix(vec3(0.021, 0.042, 0.092), vec3(0.009, 0.019, 0.047), near) * (0.7 + 0.6 * noise(p * vec2(70.0, 110.0)));
  put(sat((w - x) * tall * u_res.y + 0.5), mix(dark, snow(s), sat(s * 6.0)), 0.9 - 0.5 * near);
}

/** A log wall from a to b, with a lit window. */
vec4 wall(vec2 p, vec2 a, vec2 b, float at, vec3 wood) {
  float len = b.x - a.x, u = (p.x - a.x) / len;
  float y = p.y - mix(a.y, b.y, u), row = y / 0.036, r = fract(row);
  vec3 k = wood * (0.30 + 0.85 * sqrt(max(1.0 - (2.0 * r - 1.1) * (2.0 * r - 1.1), 0.0))) * (0.7 + 0.6 * noise(vec2(p.x * 40.0, floor(row) * 7.0 + r * 3.0)));
  vec4 w = vec4(k, 0.55 * r);
  vec2 q = vec2((u - at) * len, y - 0.135), d = abs(q);
  float box = min(0.056 - d.x, 0.060 - d.y);
  w = mix(w, vec4(0.050, 0.040, 0.050, 0.25), cover(box + 0.014));
  // Panes: brightest low down, where the fire is.
  k = mix(vec3(0.60, 0.26, 0.06), vec3(0.76, 0.54, 0.24), ramp(0.075, 0.0, length(q + vec2(0.0, 0.02))));
  w = mix(w, vec4(k, 1.0), cover(box) * cover(d.x - 0.0045) * cover(abs(q.y - 0.012) - 0.0045));
  // Snow on the sill.
  return mix(w, vec4(snow(0.6), 0.5), cover(min(0.072 - d.x, 0.010 - abs(q.y + 0.073))));
}

vec4 view(vec2 uv) {
  asp = u_res.y / u_res.x;
  // Night sky, lighter around the moon and down at the trees.
  vec3 k = mix(vec3(0.056, 0.100, 0.200), vec3(0.013, 0.026, 0.068), ramp(0.08, 0.60, uv.y));
  vec2 q = vec2(uv.x - 0.835, (uv.y - 0.945) * asp);
  float d = length(q), m;
  k += vec3(0.050, 0.080, 0.140) * exp(-d * 3.2) + vec3(0.18, 0.21, 0.27) * exp(-d * 12.0) + vec3(0.022, 0.027, 0.034) * ramp(0.080, 0.124, d) * ramp(0.190, 0.124, d);
  k += vec3(0.8, 0.88, 1.0) * stars(uv) * ramp(0.30, 0.75, uv.y) * ramp(0.08, 0.35, d) * ramp(0.35, 0.65, noise(uv * vec2(5.0, 11.0)));
  c = vec4(k, 1.0);
  // A gibbous moon with its seas.
  q /= 0.052;
  float z = sqrt(max(1.0 - dot(q, q), 0.0));
  k = mix(vec3(1.0, 0.98, 0.91), vec3(0.73, 0.76, 0.81), ramp(0.42, 0.66, fbm(q * 1.5 + 4.0))) * (0.78 + 0.22 * z);
  put(ramp(-0.10, 0.45, dot(vec3(q, z), vec3(0.72, 0.34, 0.60))) * sat((0.052 - d) * u_res.x + 0.5), k, 0.0);

  // Moonlit hills far off, then the forest at the back of the clearing, clearer as it nears.
  d = 0.112 + 0.075 * ridge(uv.x * 1.3 + 0.35, 6.3) - uv.y;
  put(sat(d * u_res.y * 0.5 + 0.5), mix(vec3(0.084, 0.142, 0.256), vec3(0.066, 0.115, 0.220), sat(d / 0.05)), 1.0);
  put(pines(uv, 27.0, 4.0, 0.080, 0.062), vec3(0.054, 0.097, 0.190), 1.0);
  put(0.8 * ramp(0.128, 0.074, uv.y), vec3(0.088, 0.146, 0.262), 1.0);
  put(pines(uv, 20.0, 13.0, 0.073, 0.105), vec3(0.034, 0.064, 0.134), 1.0);
  put(0.6 * ramp(0.108, 0.068, uv.y), vec3(0.088, 0.146, 0.262), 1.0);
  fir(uv - vec2(0.10, 0.064), 0.146, 3.0, 0.0);
  fir(uv - vec2(0.29, 0.067), 0.128, 8.0, 0.0);
  fir(uv - vec2(0.735, 0.065), 0.158, 5.0, 0.0);
  fir(uv - vec2(0.86, 0.063), 0.124, 12.0, 0.0);

  // Snow in the clearing: moonlit swells, blue in the hollows and in the cabin's shadow.
  d = 0.070 + 0.005 * sin(uv.x * 5.0 + 1.0) + 0.002 * noise(vec2(uv.x * 14.0, 2.0)) - uv.y;
  float swell = fbm(vec2(uv.x * 2.6 + d * 17.0, d * 70.0)), lit = ramp(0.32, 0.66, swell);
  lit = (0.12 + 0.50 * lit) * (1.0 - 0.4 * ramp(0.24, 0.10, length(vec2(uv.x - 0.42, uv.y * 3.0 - 0.10))));
  put(cover(d), snow(lit), 0.6 + 0.6 * swell);

  // The cabin, in units of its own width.
  vec2 p = vec2(uv.x - 0.46, (uv.y - 0.044) * asp) / 0.36;
  // Chimney.
  float x = abs(p.x - 0.20), row = p.y * 34.0;
  k = vec3(0.080, 0.095, 0.145) * (p.x < 0.18 ? 0.65 : 1.25) * (0.75 + 0.5 * hash2(ivec2(p.x * 45.0 + 90.0 + 0.5 * mod(floor(row), 2.0), row))) * (0.7 + 0.3 * ramp(0.0, 0.3, fract(row)));
  put(edge(min(0.052 - x, 0.680 - p.y)) * step(0.3, p.y), k, 0.3);
  put(edge(min(0.028 - length(vec2(max(x - 0.034, 0.0), p.y - 0.678)), p.y - 0.678)), snow((p.y - 0.67) / 0.034), 0.3);

  // Long wall, with the door.
  vec2 a = vec2(-0.10, -0.03), b = vec2(0.49, 0.02);
  vec4 w = wall(p, a, b, 0.66, vec3(0.115, 0.107, 0.137));
  q = vec2(p.x - 0.045, p.y + 0.012 - 0.085 * p.x);
  w = mix(w, vec4(vec3(0.105, 0.054, 0.046) * (0.7 + 0.5 * step(0.25, fract(q.x * 42.0))), 0.4), edge(min(0.048 - abs(q.x), 0.170 - q.y)));
  w = mix(w, vec4(0.76, 0.42, 0.14, 0.9), edge(0.020 - max(abs(q.x), abs(q.y - 0.125))));
  w.rgb *= 0.35 + 0.65 * ramp(0.215, 0.10, p.y - 0.06 * p.x);
  put(edge(min(min(p.x - a.x, b.x - p.x), min(0.26 - p.y, p.y + 0.06))), w.rgb, w.a);

  // Roof: deep snow that catches the moon and rolls over the eaves.
  float eave = 0.170 + 0.060 * p.x - 0.010 * noise(vec2(p.x * 16.0, 3.0)), up = (p.y - eave) / 0.375;
  q = vec2(0.568 - 0.055 * p.x - 0.010 * noise(vec2(p.x * 9.0, 7.0)) - p.y, 0.460 - 0.16 * up - 0.8 * p.x);
  m = edge(min(min(p.y - eave, p.x + 0.09 + 0.228 * up), 0.05 - length(max(0.05 - q, 0.0))));
  d = fbm(vec2(p.x * 4.0 + up * 2.5, up * 2.2 + 2.0));
  put(m, snow(ramp(-0.05, 0.40, up) * (0.40 + 0.95 * d) + 0.35 * ramp(0.035, 0.0, q.x)), 0.3);
  // Icicles.
  d = p.x * 52.0;
  z = hash1(int(floor(d)) + 200);
  m = sat((1.0 - (eave - p.y) / (0.012 + 0.045 * z * z) - abs(fract(d) * 2.0 - 1.0)) * 3.0) * step(p.y, eave) * step(abs(p.x - 0.24), 0.32);
  put(m * 0.8, snow(0.65), 0.8);

  // Gable end, under its own edge of snow.
  d = p.y - (p.x < -0.345 ? 0.530 + 1.354 * (p.x + 0.345) : 0.530 - 1.404 * (p.x + 0.345));
  w = wall(p, vec2(-0.50, 0.015), a, 0.48, vec3(0.088, 0.083, 0.115));
  put(edge(min(min(p.x + 0.50, -0.10 - p.x), min(-d, p.y + 0.06))), w.rgb * (0.30 + 0.70 * ramp(0.0, -0.12, d)), w.a);
  row = fract((p.y + 0.03) / 0.036);
  put(edge(0.020 - length(vec2(p.x + 0.10, (row - 0.5) * 0.036))) * step(d, -0.01) * step(-0.03, p.y), vec3(0.130, 0.115, 0.130) * (0.5 + 0.7 * row), 0.5);
  x = min(p.x + 0.590, -0.075 - p.x);
  put(edge(min(x, 0.022 - abs(d + 0.010))), vec3(0.040, 0.038, 0.058), 0.2);
  z = d / 0.062;
  put(edge(min(x - 0.02 * (2.0 * z - 1.0) * (2.0 * z - 1.0), min(d, 0.062 - d) * 0.8)), snow(0.15 + 0.8 * ramp(0.1, 1.0, z)), 0.35);

  // Snow banked against the walls.
  d = -0.012 + 0.030 * noise(vec2(p.x * 7.0, 5.0)) + 0.03 * ramp(0.25, 0.6, abs(p.x)) - 0.02 * ramp(0.1, 0.0, abs(p.x - 0.045)) - p.y;
  put(edge(d) * ramp(0.20, 0.10, d) * ramp(0.75, 0.50, abs(p.x)), snow(max(lit, 0.38)), 0.9);

  // Footprints to the door, further apart as they near.
  d = max(0.038 - uv.y, 0.0) + 0.010;
  row = log(d * 100.0) * 7.0;
  q = vec2((uv.x - 0.477 - 0.030 * sin(d * 60.0 - 0.6)) / d - 0.55 * (mod(floor(row), 2.0) - 0.5), (fract(row) - 0.5) * 2.6);
  q.x *= 4.2;
  put(ramp(1.0, 0.5, dot(q, q)) * step(uv.y, 0.038), c.rgb * 0.45, 0.35);

  // Pines in front frame it, standing in a drift.
  fir(uv - vec2(0.955, 0.024), 0.245, 21.0, 1.0);
  fir(uv - vec2(0.025, 0.030), 0.200, 17.0, 1.0);
  d = 0.012 + 0.034 * ramp(0.50, -0.05, uv.x) + 0.024 * ramp(0.55, 0.95, uv.x) + 0.004 * noise(vec2(uv.x * 6.0, 6.0)) - uv.y;
  put(cover(d), snow(0.52 * ramp(1.0, -0.1, d / 0.030 + 0.8 * (fbm(uv * vec2(5.0, 40.0)) - 0.5))), 0.8);
  return c;
}
// It's only drawn once, so take four samples a pixel: boughs and logs stay crisp.
vec4 base(vec2 uv) {
  vec2 e = 0.25 / u_res, f = vec2(e.x, -e.y);
  return 0.25 * (view(uv + e) + view(uv - e) + view(uv + f) + view(uv - f));
}
`,
  glow: `${RAMP}
/** One window: the pane, the air around it, and its light on the snow, which spreads and slides away from the wall. */
float window_(vec2 p, vec2 at, float lean) {
  vec2 a = p - at;
  float d = 0.094 - p.y, e = max(d, 0.0), x = (a.x - lean * e) / (0.034 + 0.55 * e);
  return 0.50 * exp(-dot(a, a) * 900.0) + 0.14 * exp(-length(a) * 12.0) + 0.17 * exp(-length(vec2(a.x, d * 2.0)) * 8.0) + 0.50 * exp(-x * x - e * 11.0) * ramp(-0.012, 0.006, d);
}
vec3 glow(vec2 uv) {
  float asp = u_res.y / u_res.x, t = u_time;
  vec2 p = vec2(uv.x, uv.y * asp);
  vec3 c = vec3(0.0);
  if (uv.y < 0.20) {
    // Firelight: slow breathing with a little unrest. Turned up as the screen comes on.
    vec2 f = 0.80 + 0.26 * vec2(noise(vec2(t * 1.1, 3.0)), noise(vec2(t * 0.9, 13.0))) + 0.12 * vec2(noise(vec2(t * 2.7, 8.0)), noise(vec2(t * 2.3, 18.0)));
    f *= 0.35 + 0.65 * ramp(0.0, 2.5, u_wake);
    float l = f.x * window_(p, vec2(0.349, 0.144), -0.50) + f.y * window_(p, vec2(0.564, 0.148), 0.45);
    // Yellow where it's strong, deep orange where it fades.
    c = l * vec3(1.0, 0.42 + 0.14 * l, 0.13 + 0.08 * l);
  }
  // Smoke: a ribbon that wavers and frays as it climbs.
  float h = p.y - 0.348;
  if (h > 0.0 && h < 0.34 && abs(uv.x - 0.54) < 0.25) {
    float x = uv.x - 0.532 - 0.22 * h * h - 0.05 * h * sin(t * 0.11);
    x -= h * (0.26 * (noise(vec2(h * 10.0 - t * 0.26, 1.0)) - 0.5) + 0.22 * (noise(vec2(h * 23.0 - t * 0.45, uv.x * 9.0)) - 0.5));
    x /= 0.012 + 0.090 * h;
    float wisp = noise(vec2(x * 1.3 + 7.0, h * 17.0 - t * 0.38)) * noise(vec2(x * 1.9, h * 30.0 - t * 0.55));
    c += vec3(0.27, 0.315, 0.40) * exp(-x * x) * (0.22 + 1.5 * wisp) * ramp(0.0, 0.012, h) * ramp(0.33, 0.02, h);
  }
  // Thin cloud crossing the moonlight.
  if (uv.y > 0.70) {
    vec2 q = vec2(uv.x * 2.2 - t * 0.022, uv.y * 12.0 + uv.x * 1.6);
    float veil = 0.55 * noise(q) + 0.30 * noise(q * 2.2 - t * 0.012) + 0.15 * noise(q * vec2(5.1, 4.3) + 3.0);
    c += vec3(0.13, 0.165, 0.24) * ramp(0.32, 0.85, veil) * (exp(-3.0 * length(p - vec2(0.835, 0.945 * asp))) + 0.12) * ramp(0.70, 0.80, uv.y);
  }
  return c;
}
`,
  // Firelight turns blue snow amber; only adding it would turn it pink.
  compose: `
vec3 compose(vec2 uv, vec4 base, vec3 glow) {
  glow *= base.a;
  float w = min(2.0 * max(glow.r - glow.b, 0.0), 1.0);
  return base.rgb * (1.0 - vec3(0.0, 0.1, 0.5) * w * w) + glow;
}
`,
  particles: [
    {
      // Snow in depth: far ones fine and slow, near ones large, soft and quick. Firelight warms those that pass the cabin.
      // The last 30 are glints that come and go on the snow in front.
      count: 220,
      vert: `
out vec4 v_col;
out float v_soft;
void main() {
  int id = gl_VertexID * 7;
  float z = hash1(id + 1), seed = hash1(id + 2);
  z *= z;
  float fall = seed + u_time * mix(0.018, 0.075, z) * mix(0.85, 1.15, hash1(id + 3)), lap = fract(fall);
  float x = fract(hash1(id + 4) + floor(fall) * 0.618034 - 0.10 * lap * (0.5 + z)), y = 1.04 - lap * 1.08;
  float sway = u_time * mix(0.4, 0.9, hash1(id + 5)) + seed * 6.2832;
  x += (sin(sway) + 0.4 * sin(sway * 2.3)) * mix(0.004, 0.016, z);
  bool glint = gl_VertexID > 189;
  if (glint) x = hash1(id + 4), y = 0.034 * seed, z = 0.0;
  gl_Position = vec4(x * 2.12 - 1.06, y * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = mix(3.4, 23.0, z) * u_res.x / 1080.0;
  vec2 g = vec2(x - 0.46, (y - 0.07) * u_res.y / u_res.x);
  float warm = exp(-dot(g, g) * 22.0), a = mix(0.60, 0.42, z) * (1.0 + 0.5 * warm);
  if (glint) a = 0.9 * pow(max(sin(sway * 0.8), 0.0), 5.0);
  v_col = vec4(mix(vec3(0.82, 0.89, 1.0), vec3(1.0, 0.74, 0.44), 0.8 * warm), 1.0) * a;
  v_soft = 0.35 + 0.6 * z;
}
`,
      frag: `
in vec4 v_col;
in float v_soft;
void main() { o = v_col * (1.0 - smoothstep(1.0 - v_soft, 1.0, length(gl_PointCoord - 0.5) * 2.0)); }
`,
    },
  ],
};
