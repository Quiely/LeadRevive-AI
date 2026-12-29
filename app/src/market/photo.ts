// Runs in the seller's browser, so the original never leaves their device. Redrawing the picture drops everything
// hidden inside the file, including where it was taken.
import type { PhotoFiles } from "../data/photoFiles.ts";
import { RepoError } from "../data/repo.ts";

export const names = (id: string) => [`${id}.jpg`, `${id}-s.jpg`];
type Crop = [x: number, y: number, width: number, height: number];

async function redraw(image: ImageBitmap, longest: number, most: number, [x, y, w, h]: Crop): Promise<Blob> {
  const scale = Math.min(1, longest / Math.max(w, h)), canvas = document.createElement("canvas");
  canvas.width = Math.round(w * scale); canvas.height = Math.round(h * scale);
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fff"; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height);
  for (const quality of [.82, .7, .55, .4]) {
    const file = await new Promise<Blob | null>(done => canvas.toBlob(done, "image/jpeg", quality));
    if (file && file.type === "image/jpeg" && file.size <= most) return file;
  }
  throw new RepoError("invalid", "That photo is too detailed to shrink. Try another one.");
}

export async function shrink(file: Blob, crop?: Crop): Promise<[full: Blob, small: Blob]> {
  if (file.size > 40_000_000) throw new RepoError("invalid", "That file is over 40 MB. Choose a smaller one.");
  const image = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => { throw new RepoError("invalid", "That file can't be opened as a photo. Use a JPEG or PNG."); });
  try {
    const area: Crop = crop ?? [0, 0, image.width, image.height];
    if (!crop && Math.max(image.width, image.height) < 600) throw new RepoError("invalid", "That photo is too small. Use one at least 600 pixels wide.");
    return [await redraw(image, 1600, 700_000, area), await redraw(image, 640, 120_000, area)];
  } finally { image.close(); }
}

export type PhotoUrl = (name: string) => Promise<string | null>;
/** Asks for a whole page of photos in one go, and reuses each address until shortly before it expires. */
export function photoUrls(files: PhotoFiles): PhotoUrl {
  const known = new Map<string, { until: number; url: Promise<string | null> }>();
  let waiting: { name: string; done: (url: string | null) => void }[] = [];
  const ask = () => {
    const batch = waiting; waiting = [];
    files.urls(batch.map(w => w.name)).then(found => batch.forEach(w => { if (!found[w.name]) known.delete(w.name); w.done(found[w.name] ?? null); }),
      () => batch.forEach(w => { known.delete(w.name); w.done(null); }));
  };
  return name => {
    const old = known.get(name);
    if (old && old.until > Date.now()) return old.url;
    const url = new Promise<string | null>(done => { if (!waiting.length) setTimeout(ask, 0); waiting.push({ name, done }); });
    known.set(name, { until: Date.now() + 50 * 60_000, url });
    return url;
  };
}
