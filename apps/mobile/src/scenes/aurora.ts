import { snow } from './glsl';
import type { Scene } from './types';

/** Northern lights over snowy peaks and a line of pines. */
export const aurora: Scene = {
  id: 'aurora',
  name: 'Aurora',
  blurb: 'Northern lights over snowy peaks',
  tone: 'dark',
  colors: ['#0b1730', '#1d3b5c', '#58d6a4'],
  base: `
vec4 base(vec2 uv) {
  float asp = u_res.y / u_res.x;
  // Night sky: near-black at the top, a cold glow above the mountains.
  vec3 c = mix(vec3(0.034, 0.075, 0.150), vec3(0.010, 0.020, 0.055), smoothstep(0.16, 0.80, uv.y));
  float low = (uv.y - 0.19) / 0.10;
  c += vec3(0.02, 0.085, 0.09) * exp(-low * low);
  c += vec3(0.8, 0.9, 1.0) * stars(uv) * smoothstep(0.22, 0.55, uv.y);
  float sky = 1.0;

  // A far range in haze, then a near one that carries lit snow.
  float far = 0.150 + 0.085 * ridge(uv.x * 2.1, 3.1);
  float m = cover(far - uv.y);
  c = mix(c, mix(vec3(0.065, 0.150, 0.215), vec3(0.050, 0.115, 0.175), sat((far - uv.y) / 0.08)), m);
  sky *= 1.0 - m;

  float x = uv.x * 1.55 + 0.9;
  float near = 0.080 + 0.125 * ridge(x, 8.4);
  m = cover(near - uv.y);
  float h = (near - uv.y) / 0.11;
  // Which way the slope faces decides how much aurora light it catches.
  float e = 0.02 + 0.03 * sat(h);
  float slope = (ridge(x + e, 8.4) - ridge(x - e, 8.4)) / e;
  float crag = fbm(vec2(uv.x * 11.0 - h * 1.6, uv.y * asp * 7.0 + uv.x * 3.0));
  float lit = sat(0.42 + 0.22 * slope + 1.5 * (crag - 0.5));
  float snowy = smoothstep(0.34, 0.56, crag + 0.22 - 0.30 * h);
  vec3 rock = mix(vec3(0.026, 0.058, 0.100), vec3(0.045, 0.100, 0.145), lit);
  vec3 snow = mix(vec3(0.085, 0.180, 0.250), vec3(0.330, 0.560, 0.590), lit * lit);
  vec3 peak = mix(rock, snow, snowy);
  c = mix(c, mix(peak, vec3(0.050, 0.120, 0.165), sat(h * 0.8)), m);
  sky *= 1.0 - m;

  // Mist at the foot of the range, then three rows of pines, darker as they near.
  c = mix(c, vec3(0.070, 0.170, 0.205), 0.6 - 0.6 * smoothstep(0.065, 0.135, uv.y));
  m = pines(uv, 26.0, 4.0, 0.058 + 0.006 * sin(uv.x * 7.0), 0.055);
  c = mix(c, vec3(0.036, 0.092, 0.120), m); sky *= 1.0 - m;
  m = pines(uv, 15.0, 11.0, 0.036 + 0.006 * sin(uv.x * 5.0 + 2.0), 0.085);
  c = mix(c, vec3(0.016, 0.042, 0.064), m); sky *= 1.0 - m;
  m = pines(uv + vec2(0.04, 0.0), 6.0, 21.0, 0.014, 0.125) * smoothstep(0.20, 0.34, abs(uv.x - 0.52));
  c = mix(c, vec3(0.005, 0.013, 0.026), m); sky *= 1.0 - m;

  // Snow on the ground in front.
  float ground = 0.026 + 0.009 * sin(uv.x * 4.2 + 0.7) + 0.003 * noise(vec2(uv.x * 9.0, 1.0));
  m = cover(ground - uv.y);
  float k = sat((ground - uv.y) / 0.028);
  c = mix(c, mix(vec3(0.200, 0.400, 0.440), vec3(0.055, 0.125, 0.180), k) + 0.03 * (fbm(uv * vec2(9.0, 60.0)) - 0.5), m);
  sky *= 1.0 - m;
  return vec4(c, sky);
}
`,
  glow: `
/** One curtain: a wavering line with rays rising from it. */
vec3 curtain(vec2 uv, float at, float seed, float t, vec3 low, vec3 high) {
  float x = uv.x * 1.5 + seed;
  float line = at + 0.042 * sin(x * 2.1 + t * 0.21) + 0.022 * sin(x * 4.7 - t * 0.17 + seed) + 0.05 * (noise(vec2(x * 1.3 + t * 0.05, seed)) - 0.5);
  float h = uv.y - line;
  float fold = noise(vec2(x * 6.0 + 1.6 * sin(x * 2.0 + t * 0.13), t * 0.12 + seed));
  float rays = 0.45 + 0.55 * noise(vec2(x * 26.0 + fold * 5.0, t * 0.45));
  float tall = mix(0.10, 0.24, fold);
  float body = smoothstep(-0.012, 0.012, h) * exp(-max(h, 0.0) / tall);
  float power = smoothstep(0.18, 0.75, noise(vec2(x * 1.7 - t * 0.07, seed * 3.0 + t * 0.05)));
  return mix(low, high, sat(h / 0.26)) * body * rays * (0.25 + 0.95 * power);
}
vec3 glow(vec2 uv) {
  float t = u_time;
  vec3 c = curtain(uv, 0.765, 1.7, t, vec3(0.10, 0.62, 0.40), vec3(0.24, 0.16, 0.55));
  c += 0.6 * curtain(uv, 0.845, 5.2, t * 1.2, vec3(0.06, 0.46, 0.50), vec3(0.36, 0.12, 0.46));
  // Brightens as the screen comes on.
  return c * (0.62 + 0.38 * smoothstep(0.0, 1.8, u_wake)) * smoothstep(0.62, 0.74, uv.y);
}
`,
  particles: [snow({ count: 130, speed: 0.8, opacity: 0.8 })],
};
