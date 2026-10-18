/**
 * Generates the lock-screen background: white paper that was crumpled and
 * smoothed flat again.
 *
 * Crumpled paper is a network of sharp, nearly straight creases: a few long
 * ones across the sheet, shorter ones branching off them, finer ones off
 * those, each fading out towards its end. Between creases the sheet is only
 * gently bent. Each crease is a ridge or valley with a sharp peak whose slope
 * dies away over its reach; their sum is a height field, lit from the top left
 * in floating point (an 8-bit SVG lighting filter bands). Valleys get a little
 * occlusion so creases still show where they run parallel to the light, and
 * fibre mottling and grain go on top.
 *
 * Run once (or after tweaking) and commit the output:
 *   npm run texture -w @reminder/web [-- --seed 7 --strength 1]
 */
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '7' },
    strength: { type: 'string', default: '1' },
    out: { type: 'string', default: 'assets/paper.jpg' },
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '3200' },
  },
});

const W = Number(values.width);
const H = Number(values.height);
const STRENGTH = Number(values.strength);
const SEED = Number(values.seed);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Classic 2D Perlin gradient noise, roughly in [-1, 1]. */
function perlin(seed: number) {
  const rand = rng(seed);
  const perm = new Uint8Array(512);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [p[i], p[j]] = [p[j]!, p[i]!];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]!;
  const grad = (h: number, x: number, y: number) => {
    switch (h & 7) {
      case 0: return x + y;
      case 1: return -x + y;
      case 2: return x - y;
      case 3: return -x - y;
      case 4: return x;
      case 5: return -x;
      case 6: return y;
      default: return -y;
    }
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const u = fade(xf);
    const v = fade(yf);
    const aa = perm[perm[X]! + Y]!;
    const ab = perm[perm[X]! + Y + 1]!;
    const ba = perm[perm[X + 1]! + Y]!;
    const bb = perm[perm[X + 1]! + Y + 1]!;
    const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
    const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
    return x1 + v * (x2 - x1);
  };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

interface Crease {
  x: number;
  y: number;
  /** Unit direction from the start. */
  ux: number;
  uy: number;
  len: number;
  /** Steepness at the peak: positive for a ridge, negative for a valley. */
  slope: number;
  /** How far either side the sheet is bent by it. */
  reach: number;
  /** Strength along the crease, t in [0, 1]; zero at both ends so it emerges and fades smoothly. */
  taper: (t: number) => number;
}

/** Long creases fade in and out; branches come off their parent at full strength and fade towards the tip. */
const rootTaper = (t: number) => smoothstep(0, 0.3, t) * smoothstep(0, 0.3, 1 - t);
const branchTaper = (t: number) => smoothstep(0, 0.05, t) * (1 - t ** 1.6);

/** Branches per crease at each depth, and how each generation shrinks. */
const BRANCHES = [
  [6, 9],
  [3, 5],
  [2, 3],
];

function creaseNetwork(): Crease[] {
  const rand = rng(SEED * 7919 + 1);
  const sign = () => (rand() < 0.5 ? -1 : 1);
  const out: Crease[] = [];

  const branch = (parent: Crease, depth: number) => {
    const range = BRANCHES[depth];
    if (!range) return;
    const n = range[0]! + Math.floor(rand() * (range[1]! - range[0]! + 1));
    for (let i = 0; i < n; i++) {
      const t = 0.06 + rand() * 0.82;
      const strength = parent.taper(t);
      if (strength < 0.15) continue;
      // Turn 35–145° off the parent, either side.
      const angle = Math.atan2(parent.uy, parent.ux) + sign() * (0.2 + rand() * 0.6) * Math.PI;
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const len = parent.len * (0.3 + rand() * 0.3);
      // Start just behind the parent so the crease is at full strength where it leaves it.
      const back = len * 0.03;
      const child: Crease = {
        x: parent.x + parent.ux * parent.len * t - ux * back,
        y: parent.y + parent.uy * parent.len * t - uy * back,
        ux,
        uy,
        len,
        slope: sign() * Math.abs(parent.slope) * strength * (0.6 + rand() * 0.3),
        reach: parent.reach * (0.55 + rand() * 0.2),
        taper: branchTaper,
      };
      out.push(child);
      branch(child, depth + 1);
    }
  };

  // Long creases across the sheet, centred on it but free to run off the edges.
  const ROOTS = 8;
  for (let i = 0; i < ROOTS; i++) {
    const angle = rand() * Math.PI;
    const len = (0.3 + rand() * 0.3) * H;
    const cx = rand() * W;
    const cy = ((i + rand()) / ROOTS) * H;
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const root: Crease = {
      x: cx - (ux * len) / 2,
      y: cy - (uy * len) / 2,
      ux,
      uy,
      len,
      slope: sign() * (0.035 + rand() * 0.025),
      reach: 90 + rand() * 60,
      taper: rootTaper,
    };
    out.push(root);
    branch(root, 0);
  }

  // Stray small creases that don't join the network.
  for (let i = 0; i < 260; i++) {
    const angle = rand() * Math.PI * 2;
    out.push({
      x: rand() * W,
      y: rand() * H,
      ux: Math.cos(angle),
      uy: Math.sin(angle),
      len: 50 + rand() * 220,
      slope: sign() * (0.008 + rand() * 0.014),
      reach: 18 + rand() * 30,
      taper: rootTaper,
    });
  }
  return out;
}

/** Separable box blur, in place. */
function boxBlur(a: Float32Array, r: number) {
  const tmp = new Float32Array(a.length);
  const norm = 1 / (2 * r + 1);
  for (let y = 0; y < H; y++) {
    const row = y * W;
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[row + Math.min(W - 1, Math.max(0, x + k))]!;
      tmp[row + x] = s * norm;
    }
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += tmp[Math.min(H - 1, Math.max(0, y + k)) * W + x]!;
      a[y * W + x] = s * norm;
    }
  }
}

async function main() {
  const t0 = Date.now();

  // Creases are nearly straight: bend them gently over long distances, and roughen them a little.
  const warpA = [perlin(SEED + 1), perlin(SEED + 2)];
  const warpB = [perlin(SEED + 3), perlin(SEED + 4)];
  const WARP_MAX = 12;
  const wx = new Float32Array(W * H);
  const wy = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      wx[i] = x + warpA[0]!(x / 650, y / 650) * 10 + warpB[0]!(x / 30, y / 30) * 1.2;
      wy[i] = y + warpA[1]!(x / 650, y / 650) * 10 + warpB[1]!(x / 30, y / 30) * 1.2;
    }
  }

  // Broad, gentle bending of the whole sheet.
  const bend = perlin(SEED + 5);
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) h[y * W + x] = (bend(x / 1000, y / 1000) + 0.4 * bend(x / 420 + 50, y / 420)) * 8;
  }

  // Each crease: height slope·reach/3·(1 − d/reach)³ at distance d, so the slope is `slope` at the
  // peak and falls smoothly to nothing at `reach`.
  const creases = creaseNetwork();
  for (const c of creases) {
    const pad = c.reach + WARP_MAX;
    const ex = c.x + c.ux * c.len;
    const ey = c.y + c.uy * c.len;
    const x0 = Math.max(0, Math.floor(Math.min(c.x, ex) - pad));
    const x1 = Math.min(W - 1, Math.ceil(Math.max(c.x, ex) + pad));
    const y0 = Math.max(0, Math.floor(Math.min(c.y, ey) - pad));
    const y1 = Math.min(H - 1, Math.ceil(Math.max(c.y, ey) + pad));
    const amp = (c.slope * c.reach) / 3;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * W + x;
        const px = wx[i]! - c.x;
        const py = wy[i]! - c.y;
        const t = Math.min(1, Math.max(0, (px * c.ux + py * c.uy) / c.len));
        const d = Math.hypot(px - c.ux * c.len * t, py - c.uy * c.len * t);
        if (d >= c.reach) continue;
        const w = c.taper(t);
        if (w === 0) continue;
        const f = 1 - d / c.reach;
        h[i]! += amp * w * f * f * f;
      }
    }
  }
  if (STRENGTH !== 1) for (let i = 0; i < h.length; i++) h[i]! *= STRENGTH;

  // Curvature, softened to a few pixels: positive along valleys, negative along ridges.
  const curv = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      curv[i] = h[i - 1]! + h[i + 1]! + h[i - W]! + h[i + W]! - 4 * h[i]!;
    }
  }
  boxBlur(curv, 2);

  // Light from the top left, fairly low so shallow creases show.
  const L = [-0.45, -0.65, 0.6];
  const len = Math.hypot(L[0]!, L[1]!, L[2]!);
  const [lx, ly, lz] = L.map((v) => v / len) as [number, number, number];
  const base = [249, 248, 244];
  const mottle = perlin(SEED + 6);
  const grainRand = rng(SEED * 31);
  const pixels = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = x > 0 && x < W - 1 ? (h[i + 1]! - h[i - 1]!) * 0.5 : 0;
      const gy = y > 0 && y < H - 1 ? (h[i + W]! - h[i - W]!) * 0.5 : 0;
      const lit = (-gx * lx - gy * ly + lz) / Math.hypot(gx, gy, 1) / lz;
      let shade = 1 + (lit - 1) * 0.75;
      // Valleys catch a little shadow whatever the light; ridges a touch of light.
      const k = curv[i]!;
      shade *= k > 0 ? 1 - Math.min(0.06, k * 1.4) : 1 + Math.min(0.01, -k * 0.4);
      // The sheet is a little brighter towards the light.
      shade *= 1 + 0.012 * (1 - x / W - y / H);
      // Uneven fibre density, and grain.
      shade *= 1 + 0.006 * (mottle(x / 55, y / 55) + 0.6 * mottle(x / 16 + 100, y / 16));
      shade = Math.min(1.03, Math.max(0.86, shade));
      const grain = (grainRand() + grainRand() - 1) * 2.6;
      for (let c = 0; c < 3; c++) pixels[i * 3 + c] = Math.max(0, Math.min(255, Math.round(base[c]! * shade + grain)));
    }
  }

  const out = path.resolve(process.cwd(), values.out!);
  await sharp(pixels, { raw: { width: W, height: H, channels: 3 } })
    .blur(0.4)
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(out);
  const stats = await sharp(out).stats();
  console.log(
    `Wrote ${out} (${creases.length} creases) in ${((Date.now() - t0) / 1000).toFixed(1)}s (mean ${stats.channels.map((c) => c.mean.toFixed(0)).join('/')}, min ${stats.channels.map((c) => c.min).join('/')})`,
  );
}

main();
