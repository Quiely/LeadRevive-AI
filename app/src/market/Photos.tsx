import { useCallback, useState } from "react";
import { useAction, useLoad } from "../components/UI.tsx";
import type { MyListing, MyPhoto } from "./api.ts";
import { Problem, type Session } from "./Market.tsx";
import { Photo } from "./Photo.tsx";
import { names, shrink } from "./photo.ts";

const STATE = { waiting: "Being checked", shown: "Buyers can see this", refused: "Not accepted. Remove it and try another" };
const MOST = 15;

/** Photos for one listing. The first is the one buyers see in search. */
export function Photos({ session, listing, close }: { session: Session; listing: Pick<MyListing, "id" | "title" | "division">; close: () => void }) {
  const load = useCallback(async () => (await session.call<MyPhoto[]>("market_my_photos")).filter(p => p.listing === listing.id), [session.call, listing.id]);
  const { data, error, retry } = useLoad(load), act = useAction();
  const [said, setSaid] = useState(""), [failed, setFailed] = useState<string[]>([]);
  const add = (files: File[]) => void act.run(async () => {
    const problems: string[] = [], room = MOST - (data?.length ?? 0);
    let added = 0;
    setFailed([]);
    for (const [i, file] of files.slice(0, room).entries()) {
      setSaid(`Adding photo ${i + 1} of ${Math.min(files.length, room)}…`);
      let id = "";
      try {
        const [full, small] = await shrink(file);
        id = await session.call<string>("market_photo_add", { p_listing: listing.id });
        await session.photos.upload(names(id)[0]!, full);
        await session.photos.upload(names(id)[1]!, small);
        await session.call("market_photo_done", { p_id: id });
        added++;
      } catch (e) {
        problems.push(`${file.name}: ${e instanceof Error ? e.message : "It couldn't be added."}`);
        if (id) await session.call("market_photo_remove", { p_id: id }).then(() => session.photos.remove(names(id))).catch(() => {});
      }
    }
    if (files.length > room) problems.push(`Only ${room} more ${room === 1 ? "photo fits" : "photos fit"}. A listing can have ${MOST}.`);
    setFailed(problems); setSaid(added ? `Added ${added} ${added === 1 ? "photo" : "photos"}. We'll check them before buyers see them.` : ""); retry();
  });
  const order = (ids: string[], message: string) => void act.run(async () => { await session.call("market_photo_order", { p_listing: listing.id, p_ids: ids }); setSaid(message); retry(); });
  const remove = (id: string) => void act.run(async () => { await session.call("market_photo_remove", { p_id: id }); setSaid("Photo removed"); retry(); await session.photos.remove(names(id)); });
  const ids = data?.map(p => p.id) ?? [];
  return <section className="stack photos-page"><div className="between"><h2>Photos of {listing.title}</h2><button type="button" className="quiet" onClick={close}>Done</button></div>
    <div className="photo-add"><label className="photo-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!act.busy) add([...e.dataTransfer.files]); }}>
        <span>{act.busy ? "Working…" : "Add photos"}</span><small>Up to {MOST}. JPEG, PNG or WebP. You can drop them here.</small>
        <input type="file" multiple accept="image/jpeg,image/png,image/webp" disabled={act.busy || !data || data.length >= MOST} onChange={e => { const files = [...e.target.files ?? []]; e.target.value = ""; if (files.length) add(files); }} /></label>
      <ul>{listing.division === "drive" ? <><li>Start with the front corner, then the back, sides, wheels, seats and dashboard.</li><li>Photograph any marks or damage. It saves wasted visits.</li></> : <li>Start with the photo that says most about it.</li>}<li>Only use photos you took or have permission to use.</li><li>Keep people, house numbers and paperwork out of shot.</li><li>We remove the hidden location data from every photo.</li></ul></div>
    <p role="status">{said}</p>{failed.map(f => <Problem key={f}>{f}</Problem>)}{(error || act.error) && <Problem retry={error ? retry : undefined}>{error || act.error}</Problem>}
    {data && !data.length && <p>No photos yet. Buyers see a drawing until you add one.</p>}
    <ol className="photo-grid">{data?.map((p, i) => <li key={p.id}><div className="photo-frame"><Photo id={p.id} small alt={`Photo ${i + 1} of ${data.length}`} /></div><p className={`status status-${p.state === "shown" ? "live" : p.state}`}>{i === 0 && "Main photo. "}{STATE[p.state]}</p>
      <div className="buttons">{i > 0 && <><button type="button" className="quiet" disabled={act.busy} aria-label={`Make photo ${i + 1} the main photo`} onClick={() => order([p.id, ...ids.filter(x => x !== p.id)], "Main photo changed")}>Make main</button>
        <button type="button" className="quiet" disabled={act.busy} aria-label={`Move photo ${i + 1} earlier`} onClick={() => order([...ids.slice(0, i - 1), p.id, ids[i - 1]!, ...ids.slice(i + 1)], "Moved")}>Earlier</button></>}
        <button type="button" className="quiet" disabled={act.busy} aria-label={`Remove photo ${i + 1}`} onClick={() => remove(p.id)}>Remove</button></div></li>)}</ol></section>;
}
