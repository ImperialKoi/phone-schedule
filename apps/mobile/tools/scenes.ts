/**
 * Looks at the animated wallpapers without a phone: runs the same shaders in
 * headless Chrome. From apps/mobile:
 *
 *   npx tsx tools/scenes.ts preview [out.html]          a page that plays every scene
 *   npx tsx tools/scenes.ts thumbs                      regenerates assets/scenes/*.webp
 *   npx tsx tools/scenes.ts headers                     regenerates assets/headers/*.webp, and the web app's
 *   npx tsx tools/scenes.ts check [--scene id]          compiles every scene, checks the list stays readable
 *   npx tsx tools/scenes.ts shots <dir> [--scene id] [--times 4,12] [--list x.webp --rect l,t,r,b] [--width 1080]
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { buildPackage, SCENES, type ScenePackage } from '../src/scenes';
import { colors } from '../src/theme';

const here = path.dirname(fileURLToPath(import.meta.url));
const CHROME = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

/** A headless Chrome page, driven over the DevTools protocol. */
async function openPage() {
  const profile = await mkdtemp(path.join(tmpdir(), 'scenes-'));
  const chrome = spawn(
    CHROME,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=metal', '--no-first-run', '--mute-audio', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  const browserUrl = await new Promise<string>((resolve, reject) => {
    let log = '';
    chrome.on('error', reject);
    chrome.on('exit', () => reject(new Error(`Chrome exited: ${log.slice(-400)}`)));
    chrome.stderr.on('data', (d: Buffer) => {
      log += String(d);
      const m = /DevTools listening on (ws:\S+)/.exec(log);
      if (m) resolve(m[1]!);
    });
  });
  const origin = browserUrl.replace('ws:', 'http:').split('/devtools')[0];
  const [tab] = (await (await fetch(`${origin}/json/list`)).json()) as { webSocketDebuggerUrl: string }[];
  const ws = new WebSocket(tab!.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  const waiting = new Map<number, (m: { result?: any; error?: { message: string } }) => void>();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(String(e.data));
    waiting.get(m.id)?.(m);
    waiting.delete(m.id);
  });
  let n = 0;
  const send = (method: string, params: object = {}) =>
    new Promise<any>((resolve, reject) => {
      n += 1;
      waiting.set(n, (m) => (m.error ? reject(new Error(m.error.message)) : resolve(m.result)));
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  return {
    async run<T>(expression: string): Promise<T> {
      const r = await send('Runtime.evaluate', { expression: `(async () => { ${expression} })()`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value as T;
    },
    async close() {
      ws.close();
      const gone = new Promise((r) => chrome.once('exit', r));
      chrome.kill();
      await gone;
      await rm(profile, { recursive: true, force: true, maxRetries: 5 });
    },
  };
}

const player = () => readFile(path.join(here, 'player.js'), 'utf8');

async function withPage<T>(width: number, height: number, fn: (page: Awaited<ReturnType<typeof openPage>>) => Promise<T>): Promise<T> {
  const page = await openPage();
  try {
    await page.run(await player());
    await page.run(`
      window.open_ = (pkg, w = ${width}, h = ${height}) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        return { c, p: createPlayer(c, pkg) };
      };`);
    return await fn(page);
  } finally {
    await page.close();
  }
}

const bytes = (dataUrl: string) => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

async function shots(dir: string, o: { scene?: string; times: number[]; list?: string; rect?: number[]; width: number }) {
  await mkdir(dir, { recursive: true });
  const list = o.list ? `data:image/webp;base64,${(await readFile(o.list)).toString('base64')}` : null;
  await withPage(o.width, Math.round((o.width * 20) / 9), async (page) => {
    for (const s of SCENES.filter((x) => !o.scene || x.id === o.scene)) {
      const urls = await page.run<string[]>(`
        const { c, p } = open_(${JSON.stringify(buildPackage(s))});
        ${list ? `const img = new Image(); img.src = ${JSON.stringify(list)}; await img.decode(); p.setList(img, ${JSON.stringify(o.rect)});` : ''}
        const out = [];
        for (const t of ${JSON.stringify(o.times)}) { p.draw(t, t); out.push(c.toDataURL('image/png')); }
        return out;`);
      for (const [i, u] of urls.entries()) await writeFile(path.join(dir, `${s.id}-${o.times[i]}.png`), bytes(u));
      console.log(`${s.id}: ${urls.length} frames`);
    }
  });
}

async function thumbs() {
  const dir = path.join(here, '../assets/scenes');
  await mkdir(dir, { recursive: true });
  const paper = `data:image/jpeg;base64,${(await readFile(path.join(here, '../../web/assets/paper.jpg'))).toString('base64')}`;
  await withPage(1080, 2400, async (page) => {
    for (const s of [null, ...SCENES]) {
      const url = await page.run<string>(`
        ${
          s
            ? `const { c, p } = open_(${JSON.stringify(buildPackage(s))}); p.draw(9, 9);`
            : `const c = new Image(); c.src = ${JSON.stringify(paper)}; await c.decode();`
        }
        const t = document.createElement('canvas');
        t.width = 216; t.height = 480;
        const x = t.getContext('2d');
        x.imageSmoothingQuality = 'high';
        x.drawImage(c, 0, 0, 216, 480);
        return t.toDataURL('image/webp', 0.8);`);
      const name = `${s?.id ?? 'paper'}.webp`;
      await writeFile(path.join(dir, name), bytes(url));
      console.log(`assets/scenes/${name}: ${(bytes(url).length / 1024).toFixed(1)} KB`);
    }
  });
}

interface Crop {
  tall: number;
  x: number;
  y: number;
  w: number;
  /** Darken a daytime scene. */
  dusk?: boolean;
}

/**
 * The part of each scene behind the app's title: how tall it's drawn (the
 * landscape follows the shape), then the crop's left, top and width.
 * All in widths of the scene.
 */
const HEADER_CROP: Record<string, Crop> = {
  aurora: { tall: 1.05, x: 0, y: 0, w: 1 },
  cabin: { tall: 2.22, x: 0, y: 1.85, w: 0.84 },
  forest: { tall: 2.22, x: 0.1, y: 1.82, w: 0.9, dusk: true },
  frost: { tall: 2.22, x: 0, y: 1.8, w: 1 },
  lake: { tall: 0.5, x: 0, y: 0.0, w: 1 },
};

/** Stills for the app's header. The fade into the app's background is part of the picture, so the phone has nothing to blend. */
async function headers() {
  const dir = path.join(here, '../assets/headers');
  await mkdir(dir, { recursive: true });
  const night = colors.desk;
  type Header = { file: string; scene: string; crop?: Crop; W: number; H: number };
  const wide: Header = { file: '../../web/assets/aurora.webp', scene: 'aurora', crop: { tall: 0.62, x: 0, y: 0, w: 1 }, W: 1600, H: 440 };
  const all: Header[] = [...SCENES.map((s) => ({ file: `../assets/headers/${s.id}.webp`, scene: s.id, crop: HEADER_CROP[s.id], W: 824, H: 320 })), wide];
  await withPage(1236, 2747, async (page) => {
    for (const { file, scene, crop, W, H } of all) {
      if (!crop) throw new Error(`Add ${scene} to HEADER_CROP`);
      const s = SCENES.find((x) => x.id === scene)!;
      const url = await page.run<string>(`
        const w = ${Math.max(1236, W)}, h = Math.round(w * ${crop.tall});
        const { c, p } = open_(${JSON.stringify(buildPackage(s))}, w, h);
        p.draw(9, 9);
        const t = document.createElement('canvas');
        t.width = ${W}; t.height = ${H};
        const x = t.getContext('2d');
        x.imageSmoothingQuality = 'high';
        const cw = w * ${crop.w};
        x.drawImage(c, w * ${crop.x}, w * ${crop.y}, cw, cw * ${H / W}, 0, 0, ${W}, ${H});
        const fill = (style, mode = 'source-over') => { x.globalCompositeOperation = mode; x.fillStyle = style; x.fillRect(0, 0, ${W}, ${H}); };
        // The app is dark: a daytime scene gets the light of the same place after sunset.
        ${crop.dusk ? `fill('#4a628f', 'multiply');` : ''}
        const fade = (x1, y1, stops) => { const g = x.createLinearGradient(0, 0, x1, y1); for (const [at, a] of stops) g.addColorStop(at, '${night}' + Math.round(a * 255).toString(16).padStart(2, '0')); fill(g); };
        // Quieter where the title is: on the left on the phone, anywhere on the web.
        fade(${W}, 0, ${W > 1000 ? '[[0, 0.42], [1, 0.42]]' : '[[0, 0.72], [0.35, 0.5], [0.75, 0]]'});
        fade(0, ${H}, [[0, 0.1], [0.45, 0.12], [0.8, 0.72], [0.97, 1], [1, 1]]);
        return t.toDataURL('image/webp', 0.8);`);
      await writeFile(path.join(here, file), bytes(url));
      console.log(`${file.slice(3)}: ${(bytes(url).length / 1024).toFixed(1)} KB`);
    }
  });
}

interface Check {
  brightest: number;
  darkest: number;
  mean: number;
  moved: number;
  ms: number;
  start: number;
}

/** WCAG relative luminance contrast. */
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
// Luminance of the list's inks (apps/web/lib/wallpaper/palette.ts) by the scene's tone: titles, then the small dates.
const INK = { dark: 0.93, light: 0.021 };
const SOFT_INK = { dark: 0.62, light: 0.122 };

/** Things this computer's GPU forgives and another may not. */
function portability(pkg: ScenePackage): string[] {
  const all = [pkg.base, pkg.glow, pkg.compose, ...pkg.particles.flatMap((p) => [p.vert, p.frag])].join('\n');
  const found = [...all.matchAll(/smoothstep\((-?[\d.]+),(-?[\d.]+),/g)].filter((m) => Number(m[1]) >= Number(m[2])).map((m) => `${m[0]}…)`);
  return [...new Set([...found, ...(all.match(/fract\(sin\([^;]*/g) ?? [])])];
}

async function check(scene?: string) {
  let failed = false;
  await withPage(540, 1200, async (page) => {
    for (const s of SCENES.filter((x) => !scene || x.id === scene)) {
      const pkg = buildPackage(s);
      const r = await page.run<Check>(`
        const { c, p } = open_(${JSON.stringify(pkg)});
        const gl = p.gl, W = c.width, H = c.height;
        const lin = Float32Array.from({ length: 256 }, (_, v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
        // Where the list goes: below the clock, above the shortcuts.
        const y0 = Math.round(H * 0.14), h = Math.round(H * 0.57), px = new Uint8Array(W * h * 4);
        const all = new Uint32Array(1001);
        let sum = 0, n = 0, prev = null, moved = 0;
        for (let t = 0; t < 60; t += 5) {
          p.draw(t, t, { withParticles: false });
          gl.readPixels(0, y0, W, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
          for (let i = 0; i < px.length; i += 16) {
            const l = 0.2126 * lin[px[i]] + 0.7152 * lin[px[i + 1]] + 0.0722 * lin[px[i + 2]];
            all[Math.round(l * 1000)]++; sum += l; n++;
          }
          const whole = new Uint8Array(W * H * 4);
          p.draw(t, t);
          gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, whole);
          if (prev) { let d = 0; for (let i = 0; i < whole.length; i += 16) d += Math.abs(whole[i + 1] - prev[i + 1]); moved += d / (whole.length / 16) / 11; }
          prev = whole;
        }
        const at = (q) => { let k = 0; for (let i = 0; i < all.length; i++) { k += all[i]; if (k >= n * q) return i / 1000; } return 1; };
        // GPU time for a frame at the phone's full resolution, without the one-off base pass.
        const before = performance.now();
        const big = open_(${JSON.stringify(pkg)}, 1440, 3200);
        const one = new Uint8Array(4), sync = () => big.p.gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, one);
        big.p.draw(0, 0); sync();
        const start = performance.now() - before;
        const t0 = performance.now();
        for (let i = 0; i < 60; i++) big.p.draw(i / 30, 5);
        sync();
        return { brightest: at(0.995), darkest: at(0.005), mean: sum / n, moved, ms: (performance.now() - t0) / 60, start };`);
      const behind = s.tone === 'dark' ? r.brightest : r.darkest;
      const worst = contrast(INK[s.tone], behind);
      const soft = contrast(SOFT_INK[s.tone], behind);
      const undefinedMath = portability(pkg);
      const ok = worst >= 4.5 && soft >= 3 && r.moved > 0.3 && !undefinedMath.length;
      failed ||= !ok;
      const kb = (JSON.stringify(pkg).length / 1024).toFixed(1);
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} ${s.id.padEnd(8)} contrast of titles ${worst.toFixed(1)}:1 (needs 4.5), dates ${soft.toFixed(1)}:1 (needs 3) · brightness ${(r.mean * 100).toFixed(1)}% · movement ${r.moved.toFixed(2)} · ${r.ms.toFixed(2)} ms/frame at 1440×3200 here, ${r.start.toFixed(0)} ms to start · ${kb} KB of shaders`,
      );
      for (const u of undefinedMath) console.log(`     ${u}: GLSL leaves this undefined, so phones may draw it differently`);
    }
  });
  if (failed) process.exit(1);
}

async function preview(out: string) {
  const page = `<!doctype html><meta charset="utf-8"><title>Animated wallpapers</title><meta name="viewport" content="width=device-width">
<style>body{margin:0;padding:24px;background:#12151d;color:#e8ecf5;font:15px system-ui;display:flex;flex-wrap:wrap;gap:24px;justify-content:center}
figure{margin:0;text-align:center}canvas{width:270px;height:600px;border-radius:28px;border:5px solid #000;display:block;margin-bottom:10px}small{color:#9aa5bd;display:block}</style>
<script>${await player()}</script><script>
const all = ${JSON.stringify(SCENES.map((s) => ({ name: s.name, blurb: s.blurb, pkg: buildPackage(s) }))).replace(/</g, '\\u003c')};
const players = all.map(({ name, blurb, pkg }) => {
  const f = document.createElement('figure'), c = document.createElement('canvas');
  c.width = 540; c.height = 1200;
  f.append(c, name, Object.assign(document.createElement('small'), { textContent: blurb }));
  document.body.append(f);
  return createPlayer(c, pkg);
});
let last = 0;
requestAnimationFrame(function tick(now) {
  requestAnimationFrame(tick);
  if (now - last < 32) return;
  last = now;
  for (const p of players) p.draw(now / 1000, now / 1000);
});
</script>`;
  await writeFile(out, page);
  console.log(`Open ${path.resolve(out)}`);
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { scene: { type: 'string' }, times: { type: 'string', default: '4,12' }, list: { type: 'string' }, rect: { type: 'string' }, width: { type: 'string', default: '1080' } },
});
const numbers = (s: string) => s.split(',').map(Number);

async function main() {
  const [command, arg] = positionals;
  if (command === 'preview') await preview(arg ?? 'scenes.html');
  else if (command === 'thumbs') await thumbs();
  else if (command === 'headers') await headers();
  else if (command === 'check') await check(values.scene);
  else if (command === 'shots' && arg) {
    await shots(arg, { scene: values.scene, times: numbers(values.times), list: values.list, rect: values.rect ? numbers(values.rect) : [0, 0, 1, 1], width: Number(values.width) });
  } else {
    console.error('Usage: npx tsx tools/scenes.ts preview | thumbs | headers | check | shots <dir>');
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
