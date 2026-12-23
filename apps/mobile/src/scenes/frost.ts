import type { Scene } from './types';

/**
 * Fern frost on a night window, with blurred lights and snow outside. Unlike
 * the other scenes, base holds the ice alone and glow is the whole view
 * outside, so that compose can grow the one and bend the other through it.
 */
export const frost: Scene = {
  id: 'frost',
  name: 'Frosted window',
  blurb: 'Ice on the glass, lights outside',
  tone: 'dark',
  colors: ['#0c1626', '#27435f', '#ffb27a'],
  // Returns r: bright edges, g: body, b: which way a facet leans (0.5 = flat),
  // a: when it freezes. FERN lists where each fern starts (1 = the screen's
  // width), its heading and its length.
  //
  // fern() bends its stem into an arc (q.x runs along it, q.y is how far to its
  // left), then goes three deep: branches on the stem, branches on those, and
  // once more, each a small copy of the last, closer together and shorter
  // towards the tip. It returns 9 where there's no fern.
  //
  // base() lays fainter, later growths behind the first: the same upside down,
  // and small ones in each corner. Where two meet, the one that got there first
  // lies on top. Then rime whitens it in patches, it's thinned behind the list,
  // and haze gathers at the rim.
  base: `
const int FERNS = 20;
const vec4 FERN[FERNS] = vec4[FERNS](
  vec4(-.03, .16, 1.15, .96), vec4(-.03, .02, .8, .82), vec4(.06, -.03, .42, .76), vec4(.22, -.03, .2, .5), vec4(.42, -.03, 1.1, .26),
  vec4(1.03, .06, 2.15, .56), vec4(.98, -.03, 2.5, .48), vec4(.82, -.03, 2.75, .3), vec4(.62, -.03, 2.1, .2), vec4(1.03, .42, 2.4, .24),
  vec4(1.03, 2.12, -2.05, .98), vec4(1.02, 2.24, -2.3, .74), vec4(.93, 2.25, -2.75, .46), vec4(.76, 2.25, -2.6, .24), vec4(1.03, .74, 2.3, .16),
  vec4(-.03, 2.16, -1., .46), vec4(.04, 2.25, -.6, .38), vec4(.26, 2.25, -1.1, .2), vec4(-.03, 1.78, -.8, .22), vec4(-.03, 1.24, .7, .14));

vec4 fern(vec2 p, vec4 stem, int seed) {
  float turn = (.7 + .3 * hash1(seed + 30)) * ((stem.x < .5) == (stem.y < 1.5) ? 1. : -1.);
  float bow = stem.w / turn, s = sign(turn), wide = .045 + .17 * stem.w, px = 1. / u_res.x;
  vec2 n = vec2(-sin(stem.z), cos(stem.z)), q = p - stem.xy - n * bow, e = -n * s;
  q = vec2(bow * atan(e.x * q.y - e.y * q.x, dot(e, q) + 1e-5), s * (abs(bow) - length(q)));
  float x = q.x / stem.w, d = abs(q.y);
  if (x < -.05 || x > 1. || d > wide) return vec4(9.);
  float when = .1 * (1. - stem.w) + .75 * q.x + 1.2 * d;
  float w = mix(.0019, .0007, x), edge = 1. - smoothstep(w - px * .7, w + px, d) + .35 * exp(-d / .007);
  float heading = stem.z + turn * x, body = 0., lean = .5, fade = 1., fine = 1.;
  float reach = stem.w, spread = wide * 1.25, pace = .03 + .04 * hash1(seed + 70);
  for (int k = 0; k < 3; k++) {
    bool first = k == 0;
    float side = q.y < 0. ? -1. : 1., y = abs(q.y);
    float v = 1. - (q.x - .75 * y - (first ? 1.1 * y * y : 0.)) / reach;
    if (v <= 0. || v > 1.1) { if (first) return vec4(9.); break; }
    float u = -log((v + .12) / 1.12) / pace;
    u += .35 * sin(u * 1.7 + float(seed) + side);
    float cell = floor(u), gap = pace * (v + .12) * reach;
    ivec2 id = ivec2(int(cell) + k * 57, seed * 9 + k * 3 + int(side));
    float len = spread * pow(v, .75) * (first ? (.45 + .55 * hash2(id)) * (1. - smoothstep(.8, 1.1, v)) : .9);
    float across = (.5 - u + cell) * gap * .8, left = len - y * 1.25;
    if (first && (left < 0. || abs(across) > left * .7 + px)) return vec4(9.);
    float taper = sat(left / max(len, 1e-4)), thick = .0017 * fine * (.3 + .7 * taper);
    fade *= .45 + .55 * hash2(id + ivec2(9, 400));
    float line = (1. - smoothstep(thick - px * .7, thick + px * .9, abs(across))) * smoothstep(0., px * 3., left);
    edge = max(edge, line * fade * (.35 + .65 * fine) * (.4 + .6 * taper));
    heading -= side * .92;
    lean -= .5 * fine * fine * sin(heading) * clamp(1.8 * sin((cell - u + .5) * 6.2832), -1., 1.) * smoothstep(2., 9., gap / px);
    if (first) body = (.25 + .75 * taper) * fade;
    q = vec2(y * 1.25, across);
    reach = max(len, 1e-3); spread = gap * .62; pace = first ? .052 : .14; fine *= .65;
  }
  return vec4(sat(edge), body, sat(lean), when);
}

vec4 base(vec2 uv) {
  vec2 at = vec2(uv.x, uv.y * u_res.y / u_res.x), all = vec2(1., 2.222), rim = min(at, all - at);
  vec2 bend = .09 * (vec2(noise(at * 2.3), noise(at * 2.3 + 40.)) - .5) + .008 * (vec2(noise(at * 14.), noise(at * 14. + 40.)) - .5);
  vec4 ice = vec4(0., 0., .5, 9.);
  for (int i = 0; i < FERNS * 2 + 5; i++) {
    int layer = i / FERNS;
    vec4 f = fern(layer == 0 ? at + bend : layer == 1 ? all - at - bend : (rim + bend) * 1.9, FERN[i % FERNS], i);
    if (f.w > 8.) continue;
    if (layer > 0) f = vec4(f.xy * .6, 1. - f.z, f.w * .8 + .12);
    float under = .55 * min(f.x, 1.);
    if (f.w < ice.w) { under = .55 * ice.x; ice = f; }
    ice.x = max(ice.x, under);
  }
  ice.x += .55 * ice.y * smoothstep(.62, .9, noise(at * 230.));
  float list = smoothstep(.14, .36, at.y) * (1. - smoothstep(1.5, 1.74, at.y));
  ice.xy *= (.3 + 1.35 * smoothstep(.25, .75, fbm(at * 4. + 7.))) * (1. - list * (.6 + .22 * smoothstep(0., .15, rim.x)));
  float near = min(min(rim.x * 1.7, rim.y), length(rim) * .75);
  float haze = 1. - smoothstep(0., .38, near + .22 * (fbm(at * 6.) - .5));
  ice.y = ice.y * .8 + haze * haze * (1. - .6 * list) * (.3 + 1.1 * fbm(at * 80.));
  return vec4(sat(ice.x), sat(ice.y), ice.z, sat(min(ice.w, .05 + near * 1.3 + .15 * noise(at * 20.))));
}
`,
  // LIGHT lists where each light is, how large, and how bright; cool ones are
  // negative. Out of focus they're discs, a little brighter at the rim. They
  // come up as the screen comes on, and light the snow falling past them:
  // flakes() has at most one to a cell, each column falling at its own pace.
  glow: `
const int LIGHTS = 17;
const vec4 LIGHT[LIGHTS] = vec4[LIGHTS](
  vec4(.12, 1.95, .1, .5), vec4(.27, 2.1, .062, .75), vec4(.38, 1.86, .046, -.4), vec4(.57, 2.13, .085, .5), vec4(.7, 1.86, .058, .7),
  vec4(.86, 1.98, .115, .7), vec4(.95, 1.72, .055, -.45), vec4(.07, 1.68, .05, .34),
  vec4(.08, .235, .08, .55), vec4(.26, .19, .054, .75), vec4(.36, .27, .03, -.5), vec4(.47, .15, .042, .6), vec4(.56, .25, .026, .7),
  vec4(.65, .13, .034, .5), vec4(.79, .22, .066, .95), vec4(.93, .11, .072, -.4), vec4(.96, .32, .056, .42));

float flakes(vec2 p, float n, float speed, int seed) {
  p.x += .02 * sin(u_time * .23 + p.y * 3.);
  p *= n;
  int col = int(floor(p.x)) + seed;
  p.y = p.y * .6 + u_time * speed * (.75 + .5 * hash1(col)) + 40. * hash1(col + 500);
  float r = hash2(ivec2(col, int(floor(p.y))));
  p = fract(p) - .3 - .4 * vec2(r, fract(r * 57.));
  r = fract(r * 913.);
  return (1. - smoothstep(.5, 1., length(p / vec2(1., .6)) / (.1 + .18 * r))) * step(.35, r) * (1.3 - r);
}
vec3 glow(vec2 uv) {
  vec2 p = vec2(uv.x, uv.y * u_res.y / u_res.x);
  float t = u_time, low = uv.y * 10. - .8;
  vec3 c = mix(vec3(.02, .04, .082), vec3(.008, .017, .043), smoothstep(.12, .75, uv.y));
  c += vec3(.095, .05, .02) * exp(-low * low) + .02 * smoothstep(.68, .95, uv.y);
  vec3 discs = vec3(0.), air = vec3(0.);
  for (int i = 0; i < LIGHTS; i++) {
    vec4 l = LIGHT[i];
    float k = float(i) * 2.4, soft = max(.09, .006 / l.z);
    float d = length(p - l.xy - .018 * vec2(sin(t * .061 + k), sin(t * .047 + k * 1.7))) / l.z;
    vec3 tint = l.w < 0. ? vec3(.24, .52, .8) : mix(vec3(1., .6, .23), vec3(1., .76, .42), fract(k * .37));
    tint *= abs(l.w) * (.8 + .2 * sin(t * (.15 + .05 * sin(k)) + k * 3.));
    discs += tint * (1. - smoothstep(1. - soft, 1. + soft, d)) * (.5 + .5 * d * d * d);
    air += tint * exp(-d * .9);
  }
  float snow = 1.1 * flakes(p, 7., .2, 11) + 1.2 * flakes(p + .37, 13., .25, 97);
  return c + (.5 + .5 * smoothstep(0., 1.8, u_wake)) * (discs + .2 * air) + snow * (vec3(.02, .032, .052) + .35 * air);
}
`,
  // The frost creeps in from the edges as the screen comes on, and each facet
  // catches the lights from the side it leans to.
  compose: `
vec3 compose(vec2 uv, vec4 ice, vec3 glow) {
  float w = 1. - clamp(u_wake / 2.8, 0., 1.);
  ice.rg *= clamp((mix(1.1, .1, w * (.6 + .4 * w)) - ice.a) * 12., 0., 1.);
  vec3 caught = texture(u_glow, uv + vec2((ice.b - .5) * .22, .02)).rgb;
  caught *= caught;
  return glow * (1. - .55 * ice.g) + ice.g * (vec3(.085, .14, .205) * (.4 + 1.2 * ice.b) + .6 * caught)
    + ice.r * (vec3(.36, .52, .68) + 1.2 * caught);
}
`,
  particles: [
    {
      // Glints, a small core with four thin rays: each flares for a second or
      // two on the brightest of a few bits of ice, then moves on.
      count: 140,
      vert: `
uniform sampler2D u_base;
out vec3 v_tint;
void main() {
  int id = gl_VertexID;
  float every = mix(6., 13., hash1(id + 900)), turn = u_time / every + hash1(id + 300);
  int seed = id * 31 + int(floor(turn)) * 977;
  vec2 at = vec2(0.);
  vec4 ice = vec4(0.);
  for (int k = 0; k < 12; k++) {
    vec2 q = vec2(hash1(seed + k), hash1(seed + k + 5000));
    vec4 b = textureLod(u_base, q, 0.);
    if (b.r > ice.r) { ice = b; at = q; }
  }
  float flare = smoothstep(0., 1., 1. - abs(fract(turn) - .5) * every / 1.1);
  flare *= smoothstep(.2, .5, ice.r) * smoothstep(0., .6, u_wake - 2.2 * ice.a);
  v_tint = flare * (hash1(seed + 77) < .65 ? vec3(.75, .9, 1.) : vec3(1., .84, .62));
  gl_Position = vec4(flare > .01 ? at * 2. - 1. : vec2(-3.), 0., 1.);
  gl_PointSize = u_res.x / 1080. * mix(16., 36. + 100. * hash1(seed + 88) * hash1(seed + 99), flare);
}
`,
      frag: `
in vec3 v_tint;
void main() {
  vec2 p = abs(gl_PointCoord * 2. - 1.);
  float d = length(p), a = 1.3 * exp(-d * d * 60.) + (.9 * exp(-min(p.x, p.y) * 30.) + .12) * exp(-d * 4.);
  o = vec4(v_tint * a * (1. - smoothstep(.7, 1., d)), 0.);
}
`,
    },
  ],
};
