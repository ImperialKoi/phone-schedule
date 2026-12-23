import type { Scene } from './types';

// Where the moon hangs, and the line the lake runs out to.
const MOON = '0.79, 0.922';
const HORIZON = '0.146';

// Lengths are in screen widths.
const PLACE = `
const vec2 MOON = vec2(${MOON});
const float MOON_R = 0.108, HORIZON = ${HORIZON};
/** From the moon's middle, in screen widths. */
vec2 fromMoon(vec2 uv) { return vec2(uv.x - MOON.x, (uv.y - MOON.y) * u_res.y / u_res.x); }
/** The point on the ice behind a pixel: across, and away from us. */
vec2 onIce(vec2 uv) {
  float z = 0.33 / max((HORIZON - uv.y) * u_res.y / u_res.x, 0.006);
  return vec2((uv.x - 0.5) * z, z);
}
`;

/** A winter moon over black ice. */
export const lake: Scene = {
  id: 'lake',
  name: 'Frozen lake',
  blurb: 'A winter moon over black ice',
  tone: 'dark',
  colors: ['#0a1222', '#2a3f63', '#cfe0ff'],
  base: `${PLACE}
/** Height of the land at a point: worn peaks behind the far shore, lower under the moon. */
float land(vec2 p) {
  float dip = (p.x - 2.3) / 1.3;
  float tall = 0.10 * smoothstep(6.4, 7.6, p.y) + 1.22 * smoothstep(7.6, 13.0, p.y) * (1.0 - 0.55 * exp(-dip * dip));
  float h = 0.0, k = 1.0;
  vec2 slope = vec2(0.0);
  p = p * 0.46 + vec2(11.3, 4.1);
  for (int i = 0; i < 6; i++) {
    // Value noise with its slope: steep ground takes less of the next octave, as if worn away.
    vec2 c = floor(p), f = p - c, u = f * f * (3.0 - 2.0 * f);
    ivec2 g = ivec2(c);
    float a = hash2(g), b = hash2(g + ivec2(1, 0)) - a, d = hash2(g + ivec2(0, 1)) - a, e = hash2(g + 1) - a - b - d;
    slope += 6.0 * f * (1.0 - f) * (vec2(b, d) + e * u.yx);
    h += k * (a + b * u.x + d * u.y + e * u.x * u.y) / (1.0 + dot(slope, slope));
    k *= 0.47;
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
  }
  return h * tall - 0.025;
}
vec3 sky(float y) { return mix(vec3(0.056, 0.098, 0.180), vec3(0.011, 0.020, 0.054), smoothstep(-0.05, 1.15, y)); }
/** The far shore along one line of sight from this high: its colour, and how much of the pixel it covers. */
vec4 shore(vec2 p, float eye) {
  float z = 6.6, gap = 9.0, over = 1.0;
  for (int i = 0; i < 130; i++) {
    float y = eye + p.y * z / 1.7;
    if (y < 0.0 && eye > 0.0) return vec4(0.0);
    over = y - land(vec2(p.x * z / 1.7, z));
    gap = min(gap, over / z);
    if (over < 0.001 * z || z > 22.0) break;
    z += max(over * 0.38, 0.02);
  }
  float m = sat(1.0 - max(gap - 0.001, 0.0) * 1.7 * u_res.x);
  vec2 g = vec2(p.x * z / 1.7, z), e = vec2(0.014, 0.0);
  float h = land(g);
  vec3 n = normalize(vec3(h - land(g + e), e.x, h - land(g + e.yx)));
  float lit = smoothstep(0.25, 0.95, dot(n, vec3(0.834, 0.542, -0.104)));
  float snowy = smoothstep(0.46, 0.64, n.y + 0.25 * (noise(g * 9.0) - 0.5));
  vec3 c = mix(vec3(0.018, 0.030, 0.060), mix(vec3(0.040, 0.072, 0.142), vec3(0.320, 0.408, 0.565), lit), snowy);
  return vec4(mix(c, sky(0.0) * 1.1, sat(0.03 + 0.045 * (z - 8.0) + 0.70 * exp(-max(h, 0.0) * 11.0))), m);
}
/** Brightness of a net of cracks this wide. Ones thinner than a pixel fade instead of breaking up. */
float cracks(vec2 p, float wide) {
  ivec2 k = ivec2(floor(p));
  float a = 9.0, b = 9.0;
  for (int i = 0; i < 9; i++) {
    ivec2 g = ivec2(i % 3, i / 3) - 1;
    float d = length(vec2(g) + vec2(hash2(k + g), hash2(k + g + 77)) - fract(p));
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  float f = max(fwidth(b - a), 1e-4);
  return wide / (wide + f) * (1.0 - smoothstep(0.0, wide + f, b - a));
}
/** The moon's face at a point in the unit disc: the seas about where they really are, and Tycho's rays. */
vec3 face(vec2 s) {
  const vec3 SEAS[8] = vec3[8](vec3(-0.26, 0.50, 0.32), vec3(0.24, 0.44, 0.21), vec3(0.42, 0.14, 0.25), vec3(0.80, 0.30, 0.11),
    vec3(0.66, -0.12, 0.17), vec3(-0.62, 0.14, 0.34), vec3(-0.60, -0.40, 0.13), vec3(-0.24, -0.34, 0.22));
  vec2 q = s + 0.34 * (vec2(fbm(s * 3.0 + 4.0), fbm(s * 3.0 + 19.0)) - 0.5);
  float sea = 0.5 * (fbm(s * 4.0 + 8.0) - 0.5);
  for (int i = 0; i < 8; i++) sea += exp(-pow(length(q - SEAS[i].xy) / SEAS[i].z, 3.0));
  sea = smoothstep(0.10, 1.05, sea);
  q = s - vec2(-0.12, -0.66);
  float ray = noise(vec2(atan(q.y, q.x + 1e-4) * 3.0, 2.0)) * exp(-length(q) * 3.0) + 0.8 * exp(-length(q) * 20.0);
  float v = 0.98 - 0.42 * sea + 0.16 * ray + 0.32 * (fbm(s * 9.0 + 3.0) - 0.5);
  return v * (0.84 + 0.16 * sqrt(max(1.0 - dot(s, s), 0.0))) * mix(vec3(1.00, 0.97, 0.91), vec3(0.90, 0.95, 1.05), 0.7 * sea);
}
vec4 base(vec2 uv) {
  vec2 p = vec2(uv.x - 0.5, (uv.y - HORIZON) * u_res.y / u_res.x), m = fromMoon(uv);
  float r = length(m), rim = max(r - MOON_R, 0.0);
  // Night sky, with moonlight spreading through frosty air.
  vec3 c = sky(p.y) + vec3(0.022, 0.034, 0.050) * exp(-max(p.y, 0.0) * 7.0);
  c += vec3(0.8, 0.88, 1.0) * stars(uv) * 0.7 * smoothstep(0.25, 0.6, uv.y) * smoothstep(0.15, 0.7, r);
  c += vec3(0.24) * exp(-rim * 55.0) + vec3(0.13, 0.17, 0.25) * exp(-rim * 15.0) + vec3(0.034, 0.052, 0.098) * exp(-r * 2.4);
  float disc = cover(MOON_R - r);
  c = mix(c, face(m / MOON_R), disc);

  // The far shore, sampled twice to smooth its crags, with woods at either side.
  vec4 far = vec4(0.0);
  if (p.y > -0.03 && p.y < 0.21) {
    vec4 a = shore(p - 0.25 / u_res.x, 0.06), b = shore(p + 0.25 / u_res.x, 0.06);
    far = vec4((a.rgb * a.a + b.rgb * b.a) / max(a.a + b.a, 1e-3), 0.5 * (a.a + b.a));
  }
  float bank = HORIZON - 0.0058;
  float tall = 0.013 * (1.0 - smoothstep(0.05, 0.32, uv.x) + 0.8 * smoothstep(0.90, 1.0, uv.x)) + 0.0003;
  float woods = max(pines(uv, 85.0, 4.0, bank, tall), pines(uv, 130.0, 9.0, bank, tall * 0.8)) * step(bank, uv.y) * step(uv.y, bank + tall);
  float open = (1.0 - far.a) * (1.0 - woods);
  far.rgb = mix(far.rgb, vec3(0.029, 0.050, 0.092), woods);
  // No early return here: cracks() uses fwidth(), which GLSL leaves undefined after one that only some pixels take.
  vec4 above = vec4(mix(far.rgb, c, open), open * (1.0 - 0.45 * disc));

  // Black ice: a dull mirror far off, clear and deep at our feet.
  vec2 w = onIce(uv);
  float k = log(w.y);
  float blur = 0.012 * (noise(vec2(uv.x * 30.0, uv.y * 900.0)) - 0.5);
  vec4 s = p.y <= 0.0 && p.y > -0.21 ? shore(vec2(p.x, -p.y) + blur, -0.06) : vec4(0.0);
  c = mix(sky(-p.y), mix(vec3(0.030, 0.052, 0.098), s.rgb, 0.35), s.a);
  c = mix(vec3(0.006, 0.020, 0.036), c, 0.20 + 0.70 * smoothstep(0.8, 7.0, w.y));

  // Cracks run down into it, so each has a paler sheet hanging below.
  vec2 q = w * vec2(0.80, 0.46) + 0.22 * vec2(noise(w * 1.7), noise(w * 1.7 + 9.0)) + 0.030 * vec2(noise(w * 11.0), noise(w * 11.0 + 5.0));
  float worn = noise(w * 2.3 + 30.0), sheet = 0.0;
  float line = cracks(q, 0.006 + 0.016 * worn) * (0.5 + 0.7 * worn) + 0.8 * cracks(q * 2.3 + 5.0, 0.014) * smoothstep(0.22, 0.60, noise(w * 0.9 + 4.0));
  for (int i = 1; i < 6; i++) sheet += cracks(q + vec2(0.004, 0.016) * float(i), 0.05) * (0.2 - 0.03 * float(i));
  c += vec3(0.30, 0.37, 0.45) * line + vec3(0.034, 0.072, 0.098) * sheet;

  // Snow the wind has left in patches.
  float comb = noise(mat2(2.2, -9.0, 1.3, 15.0) * w) + 0.5 * noise(mat2(6.0, -21.0, 3.6, 35.0) * w + 7.0);
  float drift = fbm(w * vec2(0.9, 0.42) + 3.0) + 0.20 * (fbm(w * vec2(9.0, 6.0)) - 0.5) + 0.07 * (comb - 0.75) + 0.24 * exp(-4.0 * length(w - vec2(-0.55, 0.92)));
  float snowy = smoothstep(0.515, 0.528, drift);
  vec3 snow = mix(vec3(0.090, 0.140, 0.235), vec3(0.215, 0.280, 0.385), smoothstep(0.515, 0.66, drift));
  c = mix(c * (1.0 - 0.5 * smoothstep(0.48, 0.515, drift)), snow * (0.62 + 0.5 * comb), snowy);

  // Down here the alpha is a fine grain of frost, for the moon to glint on.
  float grain = 0.8 * noise(vec2(uv.x * 260.0, k * 120.0)) + 0.2 * noise(vec2(uv.x * 90.0 + 7.0, k * 50.0));
  grain = clamp(smoothstep(0.12, 0.95, grain) * (0.9 + 0.1 * snowy) + 0.25 * line, 0.1, 1.0);
  return p.y > 0.0 ? above : vec4(mix(far.rgb, c, open), grain * open);
}
`,
  glow: `${PLACE}
vec3 glow(vec2 uv) {
  float t = u_time;
  if (uv.y < HORIZON) {
    vec2 w = onIce(uv);
    float near = 1.0 - uv.y / HORIZON, x = (uv.x - MOON.x) / (0.045 + 0.13 * near), k = log(w.y) * 12.0;
    // Red: the moon's path, which reaches towards us as the screen comes on.
    float path = exp(-x * x), on = 0.3 + 0.7 * smoothstep(0.0, 1.0, u_wake * 0.6 - near * 0.7);
    // Green: snow streaming low over the ice, along the wind.
    vec2 q = mat2(0.86, 0.51, -0.51, 0.86) * w;
    float gust = noise(vec2(q.x * 0.8 - t * 0.20, q.y * 1.1));
    float wisp = mix(noise(vec2(q.x * 2.0 - t * 0.55, q.y * 11.0 + 4.0 * gust)), 0.6, smoothstep(1.6, 4.0, w.y));
    // Blue: how bright a grain of frost has to be to glint. Fewer do at the edges, and it wanders.
    float turn = noise(vec2(uv.x * 14.0 + t * 0.12, k - t * 0.18)) * noise(vec2(uv.x * 25.0 - t * 0.16, k * 1.7 + t * 0.25));
    return vec3(sqrt(path) * on, smoothstep(0.30, 0.80, gust) * smoothstep(0.30, 0.95, wisp) * (0.55 + 0.4 * path), 0.98 - 0.36 * path - 0.40 * smoothstep(0.05, 0.50, turn));
  }
  if (uv.y < 0.5) return vec3(0.0);
  vec2 m = fromMoon(uv);
  float r = length(m), d = r - 0.44;
  // Thin cloud combed out by high wind, brightest where the moon is behind it.
  vec2 q = mat2(2.2, -1.0, 0.6, 3.6) * m - vec2(t * 0.045, t * 0.004);
  float warp = noise(q * 1.1 + vec2(4.0, t * 0.02));
  float n = 0.40 * noise(q * 0.8 + warp) + 0.32 * noise(q * vec2(2.1, 2.9) + warp * 1.6 - t * 0.012) + 0.28 * noise(q * vec2(5.0, 7.5) + warp * 2.2 + t * 0.015);
  float near = 0.024 / (0.024 + r * r);
  vec3 c = mix(vec3(0.11, 0.16, 0.27), vec3(0.62, 0.63, 0.66), near) * smoothstep(0.34, 0.76, n) * (0.14 + near) * smoothstep(0.55, 0.80, uv.y);
  // The ring that ice crystals make around a winter moon.
  return c + vec3(0.080, 0.096, 0.135) * smoothstep(-0.045, 0.010, d) * exp(-max(d, 0.0) * 13.0) * (0.3 + 1.2 * n) * smoothstep(0.0, 2.2, u_wake);
}
`,
  compose: `
vec3 compose(vec2 uv, vec4 base, vec3 glow) {
  // Cloud also veils what's behind it, so it shows against the moon's face.
  if (uv.y > ${HORIZON}) return base.rgb * (1.0 - min(glow.b * base.a, 0.5)) + glow * base.a;
  // Glints are as fine as the base, though the light that picks them out is soft.
  float glint = glow.r * (0.12 * base.a * glow.r + smoothstep(glow.b, glow.b + 0.40, base.a));
  return base.rgb + mix(vec3(0.42, 0.56, 0.84), vec3(0.98, 0.95, 0.88), glint) * glint + vec3(0.21, 0.27, 0.38) * glow.g * min(base.a * 10.0, 1.0);
}
`,
  particles: [
    {
      count: 160,
      vert: `
out float v_alpha;
out float v_star;
void main() {
  int id = gl_VertexID;
  float a = hash1(id * 5 + 1), b = hash1(id * 5 + 2), c = hash1(id * 5 + 3), tall = u_res.y / u_res.x, size;
  vec2 at;
  v_star = 0.0;
  if (id < 34) {
    // Crystals lying on the ice. Each flashes once, then another does elsewhere.
    float life = u_time / mix(4.0, 8.0, a) + b;
    int lap = int(floor(life)) * 192 + id;
    float down = hash1(lap * 3 + 1000), side = hash1(lap * 3 + 1001) * 2.0 - 1.0, big = hash1(lap * 3 + 1002);
    at = vec2(id % 3 == 0 ? side * 0.5 + 0.5 : vec2(${MOON}).x + side * abs(side) * (0.10 + 0.22 * down), mix(0.128, 0.006, down));
    v_alpha = pow(max(sin(fract(life) * 3.14159), 0.0), 10.0) * mix(0.5, 1.0, big);
    v_star = 1.0;
    size = mix(12.0, 34.0, down * big);
  } else if (id < 104) {
    // Loose grains skating along the ice with the blown snow, past us.
    float life = u_time * mix(0.13, 0.22, a) + b, f = fract(life) - 0.5;
    int lap = int(floor(life)) * 192 + id;
    float z = 1.45 + 3.0 * c * c;
    float x = (hash1(lap * 3 + 5000) * 1.3 - 0.65) * z + f * 1.4;
    z -= f * 0.8;
    at = vec2(x / z + 0.5, ${HORIZON} - (0.33 - 0.012 * abs(sin(f * 20.0 + b * 6.0))) / (z * tall));
    v_alpha = (0.5 - 2.0 * f * f) * mix(0.6, 1.2, a);
    size = 9.0 / z + 1.5;
  } else {
    // Diamond dust: ice hanging in the air, glinting as it turns.
    float fall = b + u_time * mix(0.004, 0.011, a);
    at.y = 1.02 - fract(fall) * 0.90;
    at.x = fract(c + floor(fall) * 0.618034 + u_time * mix(0.002, 0.006, a)) * 1.04 - 0.02 + 0.01 * sin(u_time * 0.4 + a * 40.0);
    float turn = sin(u_time * mix(0.5, 1.1, c) + a * 50.0);
    float lit = 0.35 + 0.65 * exp(-3.0 * length((at - vec2(${MOON})) * vec2(1.0, tall)));
    v_alpha = (0.10 + 0.90 * pow(max(turn, 0.0), 12.0)) * lit * smoothstep(0.12, 0.2, at.y);
    size = mix(4.0, 11.0, a * a);
  }
  gl_Position = vec4(at * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = size * u_res.x / 1080.0;
}
`,
      frag: `
in float v_alpha;
in float v_star;
void main() {
  vec2 p = abs(gl_PointCoord - 0.5) * 2.0;
  float rays = max(1.0 - p.x - p.y * 9.0, 0.0) + max(1.0 - p.y - p.x * 9.0, 0.0);
  float a = (1.0 - smoothstep(0.0, 1.0 - 0.65 * v_star, length(p)) + 0.6 * rays * v_star) * v_alpha;
  o = vec4(vec3(0.85, 0.92, 1.0) * a, 0.0);
}
`,
    },
  ],
};
