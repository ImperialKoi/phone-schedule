import type { NextRequest } from 'next/server';
import { withDefaults, type Settings } from '@reminder/shared';
import { BACKGROUND_PATH, MAX_UPLOAD_BYTES, prepareBackground } from '@/lib/background';
import { paths } from '@/lib/data';
import { handle, HttpError } from '@/lib/http';
import { getStore, updateJson } from '@/lib/store';

export const runtime = 'nodejs';
export const maxDuration = 30;

/** Uploads a lock-screen background. The body is the image itself. */
export async function POST(req: NextRequest) {
  return handle(
    req,
    async () => {
      if (!req.headers.get('content-type')?.startsWith('image/')) throw new HttpError(400, 'Upload an image file');
      const body = Buffer.from(await req.arrayBuffer());
      if (!body.length) throw new HttpError(400, 'The upload was empty');
      if (body.length > MAX_UPLOAD_BYTES) throw new HttpError(413, 'That image is too large. Use one under 4 MB.');

      const jpeg = await prepareBackground(body);
      const sha = await getStore().writeBinary(BACKGROUND_PATH, jpeg, 'Upload lock-screen background');
      const background = { sha, uploadedAt: new Date().toISOString() };
      await updateJson<Partial<Settings>>(
        paths.settings,
        (current) => {
          const s = withDefaults(current);
          s.wallpaper.background = background;
          return s;
        },
        'Use the uploaded background',
      );
      return { background };
    },
    { write: true },
  );
}

/** Goes back to the built-in paper. */
export async function DELETE(req: NextRequest) {
  return handle(
    req,
    async () => {
      await updateJson<Partial<Settings>>(
        paths.settings,
        (current) => {
          const s = withDefaults(current);
          delete s.wallpaper.background;
          return s;
        },
        'Use the paper background',
      );
      return { ok: true };
    },
    { write: true },
  );
}
