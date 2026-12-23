import type { Scene } from './types';

/** A pale winter morning: snow-laden spruces standing in drifting mist, under a veiled sun. */
export const forest: Scene = {
  id: 'forest',
  name: 'First snow',
  blurb: 'A misty morning in the pines',
  tone: 'light',
  colors: ['#dfe8f1', '#b9c9da', '#5f7f9c'],
  // Alpha is the distance here: 0 for the nearest trees, 1 for the sky. The
  // mist uses it to drift in front of some rows and behind others.
  //   mist     its colour: cool, and peach where it holds the sun
  //   spruce   one tree, 1 tall on (0, 0), at px per pixel: coverage, snow, light
  //   hill     lie of the land under a row
  //   row      about n spruces and their ground, over c. valley: how much the
  //            row opens in the middle; far: how much air is between it and us
  //   peaks    skyline of the mountains
  base: `
const vec2 SUN = vec2(0.7, 0.335);
float sunDist(vec2 uv) { return length((uv - SUN) * vec2(1.0, u_res.y / u_res.x)); }
vec3 mist(vec2 uv) { return mix(vec3(0.88, 0.91, 0.95), vec3(1.0, 0.915, 0.85), sat(1.25 * exp(-sunDist(uv) / 0.55))); }
vec3 spruce(vec2 p, int id, float px) {
  float v = 1.0 - p.y;
  vec3 r = vec3(0.0);
  if (v < 0.0 || v > 1.1 || abs(p.x) > 0.35) return r;
  r = vec3(sat((0.001 + 0.014 * v - abs(p.x)) / px + 0.5), 0.0, 0.2);
  float n = 14.0 + 7.0 * hash2(ivec2(id, 1)), slim = mix(0.175, 0.255, hash2(ivec2(id, 2)));
  int side = p.x < 0.0 ? 0 : 1, last = int(floor(v * n));
  float clump = noise(vec2(p.x * 42.0, v * 30.0) + float(id % 97)), needle = noise(vec2(p.x * 130.0, v * 34.0));
  // Whorls of boughs, each hanging over the one below it.
  for (int j = 0; j < 4; j++) {
    int k = last - j;
    if (k < 0 || float(k) > n - 1.8) continue;
    float vk = (float(k) + 0.35 * hash2(ivec2(k, id))) / n;
    float w = (0.006 + slim * pow(vk, 0.9)) * mix(0.66, 1.1, hash2(ivec2(k * 2 + side, id + 7)));
    float a = abs(p.x) / w;
    float frond = noise(vec2(p.x * 26.0 / (0.3 + vk) + float(k) * 7.3, float(id % 89)));
    float up = vk + w * a * (mix(2.4, 0.05, sat(vk * 5.0)) + 0.5 * a);
    float len = (1.9 - 1.1 * a) * (1.0 - 0.85 * a * a * a) / n * (0.22 + 0.8 * frond + 0.35 * needle);
    float below = v - up - len;
    // Shade under the boughs above.
    r.z *= 1.0 - 0.6 * sat(1.0 - below * n / 1.2) * step(0.0, below) * sat((1.1 - a) * 4.0);
    float d = min(min(v - up, -below), (1.0 - a) * w);
    float t = (v - up) / max(len, 1e-4);
    float snow = smoothstep(-0.1, 0.1, 0.07 + 0.7 * clump + 0.12 * a - t);
    float light = sat(0.52 + 0.4 * p.x / (slim * (vk + 0.15)) - 0.3 * t + 0.2 * frond);
    r = mix(r, vec3(1.0, snow, light), sat(d / px + 0.5));
  }
  return r;
}
float hill(float x, float seed) { return noise(vec2(x * 2.6 + seed, seed)) - 0.5; }
vec4 row(vec4 c, vec2 uv, float n, float seed, float ground, float roll, float tall, float valley, float far) {
  float asp = u_res.y / u_res.x, cell = floor(uv.x * n);
  vec3 fog = mist(uv), air = mix(vec3(0.745, 0.825, 0.91), fog, 0.35 * far);
  float drift = 0.0, shade = 0.0;
  for (int k = -3; k <= 3; k++) {
    ivec2 id = ivec2(int(cell) + k, int(seed));
    float r = hash2(id), at = (cell + float(k) + 0.5 + (r - 0.5) * 0.95) / n;
    float open = mix(1.0, smoothstep(0.02, 0.46, abs(at - 0.54)), valley);
    if (open < 0.22) continue;
    float h = tall * mix(0.45, 1.0, hash2(id + ivec2(0, 40))) * open;
    float foot = ground + roll * hill(at, seed), dx = (uv.x - at) / (asp * h), below = (foot - uv.y) / h;
    vec3 s = spruce(vec2(dx, -below), int(r * 9000.0), 1.0 / (h * u_res.y));
    vec3 needles = mix(vec3(0.07, 0.15, 0.22), vec3(0.23, 0.34, 0.38), s.z);
    vec3 snow = mix(vec3(0.6, 0.715, 0.855), vec3(1.0, 0.97, 0.94), s.z);
    vec3 tree = mix(mix(needles, snow, s.y), air, far);
    c = mix(c, vec4(mix(tree, fog, (0.06 + 0.8 * far) * smoothstep(-0.55, 0.0, below)), far), s.x);
    // Snow banked at its foot, a shadow away from the sun.
    drift = max(drift, 0.035 * h * exp(-dx * dx * 40.0));
    float len = sat(1.0 - below / 0.75), off = abs(dx - (at - SUN.x) * below * 1.3);
    shade = max(shade, len * (1.0 - smoothstep(0.0, 0.17 * len + 0.03, off)) * step(-0.05, below));
  }
  float g = ground + roll * hill(uv.x, seed) - uv.y + drift;
  vec3 snow = mix(vec3(0.99, 0.97, 0.96), vec3(0.77, 0.845, 0.93), smoothstep(0.0, 0.055, g));
  snow = mix(snow, vec3(0.64, 0.75, 0.88), 0.75 * shade);
  return mix(c, vec4(mix(snow, fog, 0.25 + 0.75 * far), far), cover(g));
}
float peaks(float x) {
  float r = ridge(x * 2.6, 9.2);
  return 0.575 + 0.07 * r + (0.075 + 0.07 * r) * exp(-pow(abs(x - 0.66) / 0.2, 1.5)) + 0.03 * exp(-pow(abs(x - 0.1) / 0.12, 2.0));
}
vec4 base(vec2 uv) {
  float asp = u_res.y / u_res.x;
  // Cold blue overhead, paling into the mist.
  vec3 c = mix(vec3(0.75, 0.83, 0.91), vec3(0.56, 0.69, 0.835), smoothstep(0.62, 1.0, uv.y));
  c = mix(c, vec3(0.93, 0.93, 0.95), 0.3 * smoothstep(0.46, 0.8, fbm(vec2(uv.x * 1.6 + uv.y * 2.0, uv.y * 16.0 - uv.x * 1.5))));

  // Two peaks float above it, sunlit on the right.
  float h = peaks(uv.x) - uv.y, jag = noise(vec2(uv.y * 42.0, 3.0)), grain = 0.012 * noise(vec2(uv.y * 150.0, 8.0));
  bool near = uv.x > 0.27 - 1.2 * (0.62 - uv.y) + 0.02 * jag + grain;
  float down = max((near ? 0.725 : 0.652) - uv.y, 0.0);
  float side = uv.x - (near ? 0.662 : 0.085) + min(down, 0.05) * (2.2 * jag - 0.8) + grain;
  float veins = fbm(vec2((uv.x + sign(side) * uv.y * asp * 0.55) * 24.0, uv.y * asp * 9.0));
  float lit = smoothstep(-0.006, 0.012, side) * (1.0 - 0.8 * smoothstep(0.47, 0.62, veins)) + 0.35 * smoothstep(0.5, 0.66, veins) * step(side, 0.0);
  vec3 peak = mix(vec3(0.6, 0.71, 0.845), vec3(1.0, 0.94, 0.905), lit);
  c = mix(c, mix(peak, vec3(0.8, 0.86, 0.925), 0.22 + 0.78 * smoothstep(0.0, 0.15, h)), cover(h));

  c = mix(mist(uv), c, smoothstep(0.34, 0.7, uv.y));
  // The sun, veiled.
  float d = sunDist(uv);
  c = mix(c, vec3(1.0, 0.975, 0.93), 0.75 * exp(-d * 5.0));
  c = mix(c, vec3(1.0, 0.995, 0.97), 0.9 - 0.9 * smoothstep(0.04, 0.054, d));
  vec4 o = vec4(c, 1.0);
  o = row(o, uv, 44.0, 3.0, 0.282, 0.045, 0.045, 0.0, 0.94);
  o = row(o, uv, 27.0, 5.0, 0.232, 0.045, 0.08, 0.3, 0.89);
  o = row(o, uv, 15.0, 9.0, 0.165, 0.035, 0.19, 0.8, 0.83);
  o.rgb = mix(o.rgb, vec3(1.0, 0.96, 0.9), 0.5 * exp(-d / 0.16));
  o = row(o, uv, 19.0, 14.0, 0.1, 0.028, 0.072, 0.5, 0.56);
  o = row(o, uv, 12.0, 31.0, 0.064, 0.024, 0.105, 0.85, 0.22);
  o = row(o, uv, 5.0, 22.0, 0.02, 0.016, 0.19, 1.0, 0.0);
  return o;
}
`,
  // Three banks of mist, one per channel, from the far trees to the near ones.
  // The first also has clouds passing the peaks. It's all thicker as the screen comes
  // on, then parts.
  glow: `
float bank(vec2 uv, float at, float tall, float high, float seed, float t) {
  vec2 p = vec2(uv.x * 1.3 - t, uv.y * 9.0 + seed);
  float w = noise(p * vec2(1.4, 0.8) + vec2(t * 0.4, seed));
  float n = mix(noise(p + w), noise(p * 2.5 - t), 0.35);
  float y = (uv.y - at - 0.05 * (w - 0.5)) / tall;
  float z = (uv.y - 0.665) / 0.05, cloud = high * exp(-z * z);
  return smoothstep(0.24, 0.74, n + 0.12 * cloud) * (exp(-y * y) + cloud);
}
vec3 glow(vec2 uv) {
  float t = u_time * 0.032;
  vec3 f = vec3(bank(uv, 0.265, 0.06, 1.0, 2.0, t * 0.7), bank(uv, 0.185, 0.05, 0.0, 7.0, -t), bank(uv, 0.105, 0.03, 0.0, 13.0, t * 1.5));
  return min(f * (1.0 + 0.5 * exp(-u_wake * 1.2)), 1.0) * 0.94;
}
`,
  compose: `
vec3 compose(vec2 uv, vec4 base, vec3 glow) {
  vec3 m = 1.0 - glow * smoothstep(vec3(0.84, 0.62, 0.3), vec3(0.88, 0.76, 0.48), vec3(base.a));
  vec3 fog = mix(vec3(0.93, 0.93, 0.95), vec3(0.99, 0.94, 0.905), uv.x);
  return mix(fog, base.rgb, m.r * m.g * m.b);
}
`,
  // Snow in every depth. The whole air leans one way and back; each flake also flutters.
  particles: [
    {
      count: 190,
      vert: `
out vec4 v_color;
out float v_soft;
void main() {
  int id = gl_VertexID;
  float depth = hash1(id * 7 + 1);
  depth *= depth;
  float seed = hash1(id * 7 + 2);
  float fall = seed + u_time * mix(0.024, 0.085, depth) * mix(0.85, 1.15, hash1(id * 7 + 3));
  float y = fract(fall);
  float x = hash1(id * 7 + 4) + floor(fall) * 0.618034 + 0.1 * y;
  x += 0.035 * sin(u_time * 0.27 + y * 3.0) * mix(0.5, 1.5, depth);
  float sway = u_time * mix(0.6, 1.2, hash1(id * 7 + 5)) + seed * 6.2832;
  x += (sin(sway) + 0.4 * sin(sway * 2.3)) * mix(0.004, 0.014, depth);
  // White against the sky and the trees, a soft blue shadow against the bright mist.
  float mid = smoothstep(0.34, 0.5, y) * (1.0 - smoothstep(0.78, 0.96, y));
  v_color = vec4(mix(vec3(1.0), vec3(0.8, 0.85, 0.92), mid), mix(0.95, 0.6, depth) * (1.0 - 0.3 * mid));
  v_soft = mix(0.45, 0.95, depth);
  gl_Position = vec4(fract(x) * 2.12 - 1.06, 1.06 - y * 2.12, 0.0, 1.0);
  gl_PointSize = mix(5.0, 40.0, depth) * u_res.x / 1080.0;
}
`,
      frag: `
in vec4 v_color;
in float v_soft;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = (1.0 - smoothstep(1.0 - v_soft, 1.0, d)) * v_color.a;
  o = vec4(v_color.rgb * a, a);
}
`,
    },
  ],
};
