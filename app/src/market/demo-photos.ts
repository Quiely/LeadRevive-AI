// One fictional listing starts with photos, made from the marketplace's own picture of a car that doesn't exist.
import type { PGlite } from "@electric-sql/pglite";
import picture from "../../../site/drive.webp";
import { shrink } from "./photo.ts";

export const dataUrl = (file: Blob) => new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.onerror = () => fail(r.error); r.readAsDataURL(file); });

export async function seedPhotos(db: PGlite): Promise<void> {
  if ((await db.query("select 1 from storage.objects limit 1")).rows.length) return;
  const { rows: [car] } = await db.query<{ id: string; seller: string }>("select id, seller from private.market_listings where title = 'Demo V12 Berlinetta'");
  if (!car) return;
  const file = await (await fetch(picture)).blob(), image = await createImageBitmap(file), { width: w, height: h } = image;
  image.close();
  const crops: [number, number, number, number][] = [[0, 0, w, h], [w * .05, h * .3, w * .45, h * .55], [w * .5, h * .3, w * .45, h * .55]];
  for (const [i, crop] of crops.entries()) {
    const [full, small] = await shrink(file, crop);
    const { rows: [made] } = await db.query<{ id: string }>("insert into private.market_photos (listing_id, state, position) values ($1, 'shown', $2) returning id", [car.id, i + 1]);
    for (const [name, blob] of [[`${made!.id}.jpg`, full], [`${made!.id}-s.jpg`, small]] as const)
      await db.query("insert into storage.objects (bucket_id, name, owner_id, metadata, data) values ('listing-photos', $1, $2, $3, $4)", [name, car.seller, JSON.stringify({ mimetype: "image/jpeg", size: blob.size }), await dataUrl(blob)]);
  }
}
