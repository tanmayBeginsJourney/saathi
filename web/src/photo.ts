// Her photo, made small enough to send: a JPEG with its longest side at 1024.
import type { Pending } from './store';

const LONGEST = 1024;
const QUALITY = 0.85;

/** Null when the file is not a picture the browser can read. */
export async function shrink(file: Blob): Promise<Pending | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bmp.width * scale));
    canvas.height = Math.max(1, Math.round(bmp.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // JPEG has no transparency; a cut-out product sits on white.
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY));
    if (!blob) return null;
    const data = canvas.toDataURL('image/jpeg', QUALITY).split(',')[1] ?? '';
    return data ? { blob, photo: { mime: 'image/jpeg', data } } : null;
  } catch {
    return null;
  }
}

/** The first picture in a paste or a drop, if there is one. */
export function imageIn(data: DataTransfer | null): File | null {
  for (const f of Array.from(data?.files ?? [])) if (f.type.startsWith('image/')) return f;
  return null;
}

const urls = new WeakMap<Blob, string>();
/** One address per picture for the whole session, so an image never flickers between renders. */
export function urlOf(blob: Blob): string {
  let url = urls.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    urls.set(blob, url);
  }
  return url;
}
