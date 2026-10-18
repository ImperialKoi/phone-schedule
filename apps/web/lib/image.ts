'use client';

/** The phone's screen (Redmi K50 Pro, WQHD+). */
const TARGET = { width: 1440, height: 3200 };

/**
 * Crops a photo to the phone's shape around the centre and shrinks it to the
 * screen's size, so the upload stays around 1 MB (Vercel caps request bodies
 * at 4.5 MB). Applies the camera's rotation. Small images aren't enlarged.
 */
export async function fitToPhone(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.max(TARGET.width / bitmap.width, TARGET.height / bitmap.height);
  // The part of the image that, scaled, exactly covers the screen.
  const sw = TARGET.width / scale;
  const sh = TARGET.height / scale;
  const out = scale > 1 ? { width: Math.round(sw), height: Math.round(sh) } : TARGET;

  const canvas = document.createElement('canvas');
  canvas.width = out.width;
  canvas.height = out.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('This browser cannot process images');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - sw) / 2, (bitmap.height - sh) / 2, sw, sh, 0, 0, out.width, out.height);
  bitmap.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not read that image'))), 'image/jpeg', 0.9),
  );
}
