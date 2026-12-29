/** Images resized in the browser before they're uploaded (profile photos, a deal room's customer logo). */

async function decode(file: File): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch {
    throw new Error('Could not read that image');
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

const blobOf = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Could not read that image'))), type, q));

/** A square JPEG (the middle of the image), for a person's photo. */
export async function squareJpeg(file: File, size = 480): Promise<Blob> {
  const img = await decode(file);
  const w = img.naturalWidth || size;
  const h = img.naturalHeight || size;
  const s = Math.min(w, h);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  c.getContext('2d')!.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, size, size);
  return blobOf(c, 'image/jpeg', 0.86);
}

/** The whole image within `max` pixels a side, as a PNG (transparency kept; an SVG is drawn into one). */
export async function fitPng(file: File, max = 320): Promise<Blob> {
  const img = await decode(file);
  const w = img.naturalWidth || max;
  const h = img.naturalHeight || max;
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return blobOf(c, 'image/png');
}
