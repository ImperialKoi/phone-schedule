import { Asset } from 'expo-asset';
import type { File } from 'expo-file-system';
import { fetch } from 'expo/fetch';
import { LockscreenWallpaper, type WallpaperTarget } from '../modules/lockscreen-wallpaper';
import { isConfigured, loadConfig, type AppConfig } from './config';
import { buildPackage, sceneById, SCENES } from './scenes';
import { listFile, readState, record, wallpaperFile, type RefreshResult, type RefreshSource, type RefreshState } from './storage';

const TIMEOUT_MS = 60_000;

let running: Promise<RefreshResult> | null = null;
let queued: Promise<RefreshResult> | null = null;
let queuedForce = false;
let uncover = false;

/** Takes the picture off the lock screen at the start of the next refresh, so one already under way can't put it back. */
export function uncoverLockScreen(): void {
  uncover = true;
}

/**
 * Fetches the list from the server and puts it on the lock screen: as a
 * finished image, or into the animated wallpaper when a scene is chosen.
 * Unless `force` is set, sends the last ETag so an unchanged list costs a tiny
 * 304. Concurrent calls share one run, except after a change (to the list or
 * the settings), which a run already under way may have missed: that gets
 * another run right after it.
 */
export function refreshWallpaper(source: RefreshSource, force = false): Promise<RefreshResult> {
  if (running && (force || source === 'change')) {
    queuedForce ||= force;
    queued ??= running
      .catch(() => {})
      .then(() => {
        const forced = queuedForce;
        queued = null;
        queuedForce = false;
        return refreshWallpaper(source, forced);
      });
    return queued;
  }
  running ??= run(source, force).finally(() => {
    running = null;
  });
  return running;
}

/** What the list is drawn on, and how it gets there. */
interface Look {
  /** Changes with anything that means setting it again, even if the list is the same. */
  key: string;
  query: string;
  /** What the last refresh left behind. Without it, an unchanged list has to be downloaded again. */
  saved: () => File;
  /** Shows the downloaded list. Returns what to remember about it. */
  show: (body: Uint8Array, headers: Headers) => Promise<Partial<RefreshState>>;
}

async function save(file: File, bytes: Uint8Array): Promise<File> {
  if (!file.exists) file.create();
  await file.write(bytes);
  return file;
}

async function setPicture(file: File, target: WallpaperTarget): Promise<void> {
  if (!(await LockscreenWallpaper.setWallpaper(file.uri, target))) throw new Error('Android refused the new wallpaper');
}

/** The server's finished image, on paper or the uploaded background. */
function paperLook(config: AppConfig, last?: string): Look {
  const { width, height } = LockscreenWallpaper.getScreenSize();
  return {
    key: `paper:${config.target}`,
    query: `w=${width}&h=${height}`,
    saved: wallpaperFile,
    show: async (body) => {
      await setPicture(await save(wallpaperFile(), body), config.target);
      // The home screen keeps its animation until the person picks another
      // wallpaper there, but the list on it would go out of date.
      if (last?.startsWith('scene:') && LockscreenWallpaper.getLiveStatus().home) {
        const scene = sceneById(last.split(':')[1]!) ?? SCENES[0]!;
        await LockscreenWallpaper.saveLive(JSON.stringify({ scene: buildPackage(scene) }));
      }
      return {};
    },
  };
}

/** The animated wallpaper draws at most this wide; the display scales it up. */
const MAX_SCENE_WIDTH = 1080;

function sceneLook(config: AppConfig): Look | null {
  const scene = config.scene ? sceneById(config.scene) : undefined;
  if (!scene) return null;
  const screen = LockscreenWallpaper.getScreenSize();
  const width = Math.min(screen.width, MAX_SCENE_WIDTH);
  const height = Math.round((screen.height * width) / screen.width);
  const pack = buildPackage(scene);
  // The lock screen needs its own picture while the animation isn't on there,
  // whether that's the phone's doing or it just hasn't been turned on yet.
  const { home, lock } = LockscreenWallpaper.getLiveStatus();
  const still = config.lockStill || !lock;
  const target = home ? 'lock' : config.target;
  return {
    key: `scene:${scene.id}:${hash(JSON.stringify(pack))}:${still ? `still on ${target}` : 'live'}:${config.listOnHome}`,
    query: `w=${width}&h=${height}&overlay=${scene.tone}`,
    saved: listFile,
    show: async (body, headers) => {
      const at = headers.get('x-overlay')?.split(',').map(Number);
      if (at?.length !== 4 || !at.every(Number.isFinite)) {
        throw new Error("The web app can't draw the list for animated wallpapers yet. Deploy its latest version.");
      }
      const [x, y, w, h] = at as [number, number, number, number];
      const rect = [x / width, y / height, (x + w) / width, (y + h) / height];
      const image = await (await save(listFile(), body)).base64();
      await LockscreenWallpaper.saveLive(JSON.stringify({ scene: pack, list: { image, rect }, listOnHome: config.listOnHome }));
      if (still) {
        const picture = wallpaperFile();
        await LockscreenWallpaper.renderStill(picture.uri, width, height);
        await setPicture(picture, target);
      }
      return { listRect: rect };
    },
  };
}

/** expo/fetch hands over what had arrived when a connection drops half way, without an error. */
const complete = (b: Uint8Array) =>
  b[0] === 0xff
    ? b[b.length - 2] === 0xff && b[b.length - 1] === 0xd9 // JPEG: ends with its end marker
    : b.length > 12 && new DataView(b.buffer, b.byteOffset).getUint32(4, true) + 8 === b.length; // WebP: says its length

/** Short fingerprint (FNV-1a), so an app update that improves a scene replaces the one in use. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

async function run(source: RefreshSource, force: boolean): Promise<RefreshResult> {
  const config = await loadConfig();
  if (!isConfigured(config)) return 'skipped';
  if (source === 'background' && !config.autoUpdate) return 'skipped';

  const at = new Date().toISOString();
  try {
    const state = await readState();
    if ((uncover || state.testOverAnimation) && config.scene && !config.lockStill) {
      uncover = false;
      await LockscreenWallpaper.clearLockPicture();
    }
    const look = sceneLook(config) ?? paperLook(config, state.look);
    const headers: Record<string, string> = { authorization: `Bearer ${config.token}` };
    if (!force && state.etag && state.look === look.key && look.saved().exists) headers['if-none-match'] = state.etag;

    // Android's networking never gives up by itself, and every later refresh waits for this one.
    const signal = AbortSignal.timeout(TIMEOUT_MS);
    const res = await fetch(`${config.serverUrl}/api/wallpaper?${look.query}`, { headers, signal }).catch((e) => {
      throw signal.aborted ? new Error('The server took too long to answer') : e;
    });
    if (res.status === 304) {
      await record({ at, source, result: 'unchanged' });
      return 'unchanged';
    }
    if (res.status === 401) throw new Error('The server rejected the device token');
    if (!res.ok) throw new Error(`The server returned ${res.status}`);

    const body = new Uint8Array(await res.arrayBuffer());
    if (signal.aborted) throw new Error('The server took too long to answer');
    if (!complete(body)) throw new Error('The download was cut off');
    const shown = await look.show(body, res.headers);
    const etag = res.headers.get('etag') ?? undefined;
    await record({ at, source, result: 'updated' }, { ...shown, etag, look: look.key, updatedAt: at, testOverAnimation: undefined });
    return 'updated';
  } catch (err) {
    await record({ at, source, result: 'error', detail: err instanceof Error ? err.message : String(err) });
    if (source === 'background') return 'error';
    throw err;
  }
}

/**
 * Step 0 of the plan: set a bundled sample image, to check that this phone
 * lets an app change the lock screen at all.
 */
export async function setTestWallpaper(target: WallpaperTarget): Promise<void> {
  const [asset] = await Asset.loadAsync(require('../assets/test-wallpaper.jpg'));
  if (!asset?.localUri) throw new Error('Could not load the test image');
  const covers = target === 'lock' && (LockscreenWallpaper.getLiveStatus().lock || (await readState()).testOverAnimation === true);
  if (!(await LockscreenWallpaper.setWallpaper(asset.localUri, target))) throw new Error('Android refused the image');
  await record(
    { at: new Date().toISOString(), source: 'test', result: 'updated', detail: `test image (${target})` },
    { etag: undefined, testOverAnimation: covers },
  );
}
