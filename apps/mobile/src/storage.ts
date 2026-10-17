import { File, Paths } from 'expo-file-system';

export type RefreshSource = 'background' | 'app' | 'manual' | 'change' | 'test';
export type RefreshResult = 'updated' | 'unchanged' | 'skipped' | 'error';

export interface LogEntry {
  at: string;
  source: RefreshSource;
  result: RefreshResult;
  detail?: string;
}

/** What the last refreshes did, kept on the device for the Lock screen tab. */
export interface RefreshState {
  /** ETag of the image currently set, so unchanged lists aren't downloaded again. */
  etag?: string;
  /** When the lock screen last changed. */
  updatedAt?: string;
  log: LogEntry[];
}

const stateFile = () => new File(Paths.document, 'refresh-state.json');

/** Where the current lock-screen image is kept. */
export const wallpaperFile = () => new File(Paths.document, 'wallpaper.jpg');

export async function readState(): Promise<RefreshState> {
  const f = stateFile();
  if (!f.exists) return { log: [] };
  try {
    return { log: [], ...(JSON.parse(await f.text()) as Partial<RefreshState>) };
  } catch {
    return { log: [] };
  }
}

async function writeState(state: RefreshState): Promise<void> {
  const f = stateFile();
  if (!f.exists) f.create();
  await f.write(JSON.stringify(state));
}

export async function record(entry: LogEntry, change: Partial<RefreshState> = {}): Promise<RefreshState> {
  const current = await readState();
  const next: RefreshState = { ...current, ...change, log: [entry, ...current.log].slice(0, 40) };
  await writeState(next);
  return next;
}

/** Forget the cached ETag, so the next refresh downloads and sets the image again. */
export async function forgetEtag(): Promise<void> {
  const current = await readState();
  await writeState({ ...current, etag: undefined });
}
