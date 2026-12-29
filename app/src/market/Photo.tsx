import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { PhotoUrl } from "./photo.ts";

export const PhotoSource = createContext<PhotoUrl>(() => Promise.resolve(null));

/** A listing photo. If it can't be shown, whatever is inside is shown instead. */
export function Photo({ id, small, alt, children }: { id: string; small?: boolean; alt: string; children?: ReactNode }) {
  const source = useContext(PhotoSource), name = `${id}${small ? "-s" : ""}.jpg`;
  const [shown, setShown] = useState<{ name: string; url: string | null }>();
  useEffect(() => { let active = true; void source(name).then(url => { if (active) setShown({ name, url }); }); return () => { active = false; }; }, [source, name]);
  if (shown?.name !== name) return <div className="photo" />;
  return shown.url ? <img className="photo" src={shown.url} alt={alt} loading={small ? "lazy" : undefined} onError={() => setShown({ name, url: null })} /> : children ?? <p className="photo photo-gone">This photo can't be shown</p>;
}
