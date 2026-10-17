import { Asset } from 'expo-asset';
import { fetch } from 'expo/fetch';
import { LockscreenWallpaper, type WallpaperTarget } from '../modules/lockscreen-wallpaper';
import { isConfigured, loadConfig } from './config';
import { readState, record, wallpaperFile, type RefreshResult, type RefreshSource } from './storage';

let running: Promise<RefreshResult> | null = null;

/**
 * Fetches the lock-screen image from the server and sets it. Unless `force`
 * is set, sends the last ETag so an unchanged list costs a tiny 304.
 * Concurrent calls share one run.
 */
export function refreshWallpaper(source: RefreshSource, force = false): Promise<RefreshResult> {
  running ??= run(source, force).finally(() => {
    running = null;
  });
  return running;
}

async function run(source: RefreshSource, force: boolean): Promise<RefreshResult> {
  const config = await loadConfig();
  if (!isConfigured(config)) return 'skipped';
  if (source === 'background' && !config.autoUpdate) return 'skipped';

  const at = new Date().toISOString();
  try {
    const state = await readState();
    const file = wallpaperFile();
    const { width, height } = LockscreenWallpaper.getScreenSize();
    const headers: Record<string, string> = { authorization: `Bearer ${config.token}` };
    if (!force && state.etag && file.exists) headers['if-none-match'] = state.etag;

    const res = await fetch(`${config.serverUrl}/api/wallpaper?w=${width}&h=${height}`, { headers });
    if (res.status === 304) {
      await record({ at, source, result: 'unchanged' });
      return 'unchanged';
    }
    if (res.status === 401) throw new Error('The server rejected the device token');
    if (!res.ok) throw new Error(`The server returned ${res.status}`);

    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!file.exists) file.create();
    await file.write(bytes);
    if (!(await LockscreenWallpaper.setWallpaper(file.uri, config.target))) {
      throw new Error('Android refused the new wallpaper');
    }
    await record({ at, source, result: 'updated' }, { etag: res.headers.get('etag') ?? undefined, updatedAt: at });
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
  if (!(await LockscreenWallpaper.setWallpaper(asset.localUri, target))) throw new Error('Android refused the image');
  await record({ at: new Date().toISOString(), source: 'test', result: 'updated', detail: `test image (${target})` }, { etag: undefined });
}
