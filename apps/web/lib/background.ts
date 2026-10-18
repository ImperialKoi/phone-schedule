import sharp from 'sharp';
import { HttpError } from './http';
import { getStore } from './store';

/** The uploaded lock-screen background, on the data branch. */
export const BACKGROUND_PATH = 'background.jpg';

/** Vercel refuses request bodies over 4.5 MB; the browser shrinks images well below this first. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** The phone's screen (Redmi K50 Pro, WQHD+). Other sizes are cropped from this at render time. */
const TARGET = { width: 1440, height: 3200 };

/**
 * Normalises an upload: applies the camera's rotation, crops it to the phone's
 * shape around the centre, strips metadata (location!) and saves a JPEG.
 */
export async function prepareBackground(input: Buffer): Promise<Buffer> {
  try {
    return await sharp(input, { failOn: 'error' })
      .rotate()
      .resize(TARGET.width, TARGET.height, { fit: 'cover', position: 'centre' })
      .jpeg({ quality: 86, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new HttpError(400, "That file isn't an image this can read. Use a JPEG, PNG or WebP.");
  }
}

const loaded = new Map<string, Promise<Buffer | null>>();

/** The uploaded image's bytes, cached by its sha so a new upload is fetched once. */
export function loadBackground(sha: string): Promise<Buffer | null> {
  let p = loaded.get(sha);
  if (!p) {
    p = getStore().readBinary(BACKGROUND_PATH);
    p.catch(() => loaded.delete(sha));
    loaded.set(sha, p);
  }
  return p;
}
