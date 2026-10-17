/**
 * Generates the lock-screen background: white paper, slightly wrinkled.
 *
 * The sheet is a height field: broad, gentle bending plus a network of
 * wrinkles from ridged Perlin noise (1 − |noise|), with domain warping so the
 * ridges meander like creases in paper that was crumpled and smoothed flat.
 * It's lit from the top left and computed in floating point, which avoids the
 * banding an 8-bit SVG lighting filter produces.
 *
 * Run once (or after tweaking) and commit the output:
 *   npm run texture -w @reminder/web [-- --seed 11 --strength 1]
 */
import path from 'node:path';
import { parseArgs } from 'node:util';
import sharp from 'sharp';

const { values } = parseArgs({
  options: {
    seed: { type: 'string', default: '11' },
    strength: { type: 'string', default: '1' },
    out: { type: 'string', default: 'assets/paper.jpg' },
    width: { type: 'string', default: '1440' },
    height: { type: 'string', default: '3200' },
  },
});

const W = Number(values.width);
const H = Number(values.height);
const STRENGTH = Number(values.strength);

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

const seed = Number(values.seed);
const bendNoise = perlin(seed);
const warpX = perlin(seed + 1);
const warpY = perlin(seed + 2);
const ridgeNoise = [perlin(seed + 3), perlin(seed + 4), perlin(seed + 5)];

/**
 * Wrinkle layers: scale in pixels, relative depth, and the direction the
 * creases run (each layer is stretched along it, so creases cross like folds).
 */
const WRINKLES = [
  { scale: 480, depth: 1, angle: 0.5, stretch: 2.2 },
  { scale: 260, depth: 0.45, angle: 2.1, stretch: 2.6 },
  { scale: 130, depth: 0.14, angle: 1.2, stretch: 1.8 },
];

function height(x: number, y: number): number {
  // Broad bending.
  let h = (bendNoise(x / 1100, y / 1100) + 0.5 * bendNoise(x / 480, y / 480)) * 11;
  // Meandering ridges.
  const wx = x + warpX(x / 700, y / 700) * 120;
  const wy = y + warpY(x / 700, y / 700) * 120;
  for (let o = 0; o < WRINKLES.length; o++) {
    const { scale, depth, angle, stretch } = WRINKLES[o]!;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const u = (wx * c + wy * s) / (scale * stretch);
    const v = (-wx * s + wy * c) / scale;
    const n = 1 - Math.abs(ridgeNoise[o]!(u, v));
    h += n * n * n * depth * 6;
  }
  return h * STRENGTH;
}

async function main() {
  const t0 = Date.now();
  const h = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) h[y * W + x] = height(x, y);

  // Light from the top left, fairly low so shallow wrinkles show.
  const L = [-0.5, -0.62, 0.6];
  const len = Math.hypot(L[0]!, L[1]!, L[2]!);
  const [lx, ly, lz] = L.map((v) => v / len) as [number, number, number];
  const base = [252, 251, 248];
  const grainRand = rng(seed * 31);
  const pixels = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const gx = x > 0 && x < W - 1 ? (h[i + 1]! - h[i - 1]!) * 0.5 : 0;
      const gy = y > 0 && y < H - 1 ? (h[i + W]! - h[i - W]!) * 0.5 : 0;
      const n = Math.hypot(gx, gy, 1);
      const lit = (-gx * lx - gy * ly + lz) / n;
      // Flat paper stays white; slopes facing away darken, slopes facing the light brighten a touch.
      const shade = Math.min(1.012, Math.max(0.84, 1 + (lit - lz) * 1.1));
      // Grain added directly: blend modes like soft-light leave white untouched.
      const grain = (grainRand() + grainRand() - 1) * 3.2;
      for (let c = 0; c < 3; c++) pixels[i * 3 + c] = Math.max(0, Math.min(255, Math.round(base[c]! * shade + grain)));
    }
  }

  const out = path.resolve(process.cwd(), values.out!);
  await sharp(pixels, { raw: { width: W, height: H, channels: 3 } })
    .blur(0.5)
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(out);
  const stats = await sharp(out).stats();
  console.log(
    `Wrote ${out} in ${((Date.now() - t0) / 1000).toFixed(1)}s (mean ${stats.channels.map((c) => c.mean.toFixed(0)).join('/')}, min ${stats.channels.map((c) => c.min).join('/')})`,
  );
}

main();
