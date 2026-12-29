import type { FactField } from "./api.ts";
import { edge } from "./helper.ts";
import { Field } from "./Market.tsx";

export function FactInputs({ fields, values, set, searching }: { fields: FactField[]; values: Record<string, string>; set: (key: string, value: string) => void; searching?: boolean }) {
  return <div className="facts">{fields.map(f => {
    const value = values[f.key] ?? "";
    if (f.kind === "yesno") return searching ? <label className="tick" key={f.key}><input type="checkbox" checked={value === "true"} onChange={e => set(f.key, e.target.checked ? "true" : "")} />{f.label}</label>
      : <Field key={f.key} label={f.label}><select value={value} onChange={e => set(f.key, e.target.value)}><option value="">Not stated</option><option value="true">Yes</option><option value="false">No</option></select></Field>;
    if (f.kind === "choice") return <Field key={f.key} label={f.label}><select value={value} onChange={e => set(f.key, e.target.value)}><option value="">{searching ? "Any" : "Not stated"}</option>{f.options.map(o => <option key={o}>{o}</option>)}</select></Field>;
    return <Field key={f.key} label={f.label + (searching && f.kind === "number" ? edge(f.key) === "max" ? ", at most" : ", from" : "")}><input inputMode={f.kind === "number" ? "numeric" : undefined} maxLength={f.kind === "number" ? 9 : 60} value={value}
      onChange={e => set(f.key, f.kind === "number" ? e.target.value.replace(/[^\d-]/g, "") : e.target.value)} /></Field>;
  })}</div>;
}
