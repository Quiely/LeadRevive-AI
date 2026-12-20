import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { getPlan, hasFeature } from "../../../src/shared/plans.ts";
import {
  fillTemplate, MAX_TEMPLATE_LENGTH, OPT_OUT_LINE, PLACEHOLDERS, templateProblem,
} from "../../../src/shared/templates.ts";
import type { ReplyTemplate } from "../../../src/shared/templates.ts";
import type { Repo } from "../data/repo.ts";
import type { WorkspaceSummary } from "../data/types.ts";
import { Back, ErrorBox, Loading, useAction, useLoad } from "./UI.tsx";
import "./Templates.css";

interface TemplatesProps {
  repo: Repo;
  ws: WorkspaceSummary;
  back: () => void;
  setDirty: (dirty: boolean) => void;
}

const blank: ReplyTemplate = {
  key: "", id: null, version: null, starterKey: null, name: "", when: null,
  body: "", original: null,
};

const samples = {
  drive: { interest: "the Demo GT Coupé", business: "Example Motor House" },
  estates: { interest: "12 Example Lane", business: "Example Estates" },
  partners: { interest: "a referral partnership", business: "Example Partners" },
};

export function Templates({ repo, ws, back, setDirty }: TemplatesProps) {
  return (
    <TemplateLibrary key={ws.id} repo={repo} ws={ws} back={back} setDirty={setDirty} />
  );
}

function TemplateLibrary({ repo, ws, back, setDirty }: TemplatesProps) {
  const plan = getPlan(ws.division, ws.tier);
  const included = hasFeature(plan, "custom_templates");
  const canEdit = included && ws.role !== "agent";
  const load = useCallback(() => repo.listTemplates(ws.id), [repo, ws.id]);
  const { data, loading, error: loadError, retry } = useLoad(load);
  const { busy, error, run, setError } = useAction();
  const [selected, setSelected] = useState<ReplyTemplate | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [status, setStatus] = useState("");
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const dirty = canEdit && selected !== null &&
    (name !== selected.name || body !== selected.body);
  const isNew = selected?.key === "";
  const preview = fillTemplate(body, { name: "Alex Morgan", ...samples[ws.division] });
  const remaining = MAX_TEMPLATE_LENGTH - body.length;

  useEffect(() => { setDirty(dirty); }, [dirty, setDirty]);
  useEffect(() => () => setDirty(false), [setDirty]);

  useEffect(() => {
    if (!selected) return;
    if (isNew) nameInput.current?.focus();
    else editorHeading.current?.focus();
  }, [selected, isNew]);

  function canLeave() {
    return !dirty || window.confirm("Discard your unsaved changes?");
  }

  function open(template: ReplyTemplate, button: HTMLButtonElement) {
    if (busy) return;
    if (selected?.key === template.key) {
      editorHeading.current?.focus();
      return;
    }
    if (!canLeave()) return;
    opener.current = button;
    setSelected(template);
    setName(template.name);
    setBody(template.body);
    setError("");
    setStatus("");
  }

  function close(message = "") {
    setDirty(false);
    setSelected(null);
    setName("");
    setBody("");
    setError("");
    setStatus(message);
    if (message) {
      retry();
      listHeading.current?.focus();
    } else if (opener.current?.isConnected) {
      opener.current.focus();
    } else {
      listHeading.current?.focus();
    }
  }

  function insert(token: string) {
    const field = textarea.current;
    if (!field || busy) return;
    const start = field.selectionStart;
    const end = field.selectionEnd;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    setError("");
    field.focus();
    requestAnimationFrame(() => {
      if (textarea.current === field) {
        field.setSelectionRange(start + token.length, start + token.length);
      }
    });
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !canEdit || busy) return;
    const problem = templateProblem(name, body);
    if (problem) {
      setError(problem);
      if (!name.trim() || name.trim().length > 120) nameInput.current?.focus();
      else textarea.current?.focus();
      return;
    }
    const input = {
      id: selected.id, version: selected.version, starterKey: selected.starterKey, name: name.trim(), body,
    };
    void run(async () => {
      await repo.saveTemplate(ws.id, input);
      close(`“${input.name}” saved.`);
    });
  }

  function remove() {
    if (!canEdit || busy || !selected?.id) return;
    const { id, starterKey, name: savedName } = selected;
    const question = starterKey
      ? `Remove your version of “${savedName}” and restore the original?`
      : `Delete “${savedName}”? This cannot be undone.`;
    if (!window.confirm(question + (dirty ? "\n\nUnsaved changes will be lost." : ""))) return;
    void run(async () => {
      await repo.deleteTemplate(ws.id, id);
      close(starterKey ? "Your version was removed. Original restored." : `“${savedName}” removed.`);
    });
  }

  return (
    <div className="templates stack">
      <Back onClick={() => {
        if (!busy && canLeave()) {
          setDirty(false);
          back();
        }
      }} />
      <div className="page-heading row">
        <div>
          <h1>Reply templates</h1>
          <p>Choose a starting point for your replies.</p>
        </div>
        {canEdit && (
          <button type="button" disabled={busy || loading || !!loadError}
            onClick={event => open(blank, event.currentTarget)}>
            New template
          </button>
        )}
      </div>

      {!included ? <p>Write your own on Growth and Pro.</p>
        : !canEdit ? <p>Ask an owner or admin to change these.</p>
        : <p>Changes apply to future drafts only. Existing drafts stay as they are.</p>}

      <div role="status" className={status ? "notice" : "sr-only"}>{status}</div>

      <div className="detail-grid template-grid">
        <section className="panel template-library" aria-labelledby="template-list-title">
          <h2 id="template-list-title" tabIndex={-1} ref={listHeading}>Templates</h2>
          {loading ? <Loading label="Loading templates…" />
            : loadError ? <ErrorBox message={loadError} retry={retry} />
            : (
              <ul className="template-list">
                {data?.map(template => (
                  <li key={template.key}>
                    <button type="button" className="ghost template-choice" disabled={busy}
                      aria-current={selected?.key === template.key ? "true" : undefined}
                      onClick={event => open(template, event.currentTarget)}>
                      <span className="template-label">
                        <strong>{template.name}</strong>
                        {template.starterKey && template.id &&
                          <span className="badge approved">Your version</span>}
                      </span>
                      <small>{template.when ?? "Custom template"}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
        </section>

        {!selected ? (
          <div className="empty template-empty">
            <h2>Preview a reply</h2>
            <p>Choose a template to see how it reads with example details.</p>
          </div>
        ) : (
          <section className="panel stack template-editor" aria-labelledby="template-title">
            <div className="row">
              <h2 id="template-title" ref={editorHeading} tabIndex={-1}>
                {isNew ? "New template" : selected.name}
              </h2>
              {dirty && <small className="template-unsaved">Unsaved changes</small>}
            </div>
            {selected.when && <p>{selected.when}</p>}

            {canEdit && (
              <form id="template-form" className="stack" onSubmit={save}>
                <fieldset className="stack" disabled={busy}>
                  <label>
                    Template name
                    <input ref={nameInput} value={name} onChange={event => {
                      setName(event.target.value);
                      setError("");
                    }} />
                  </label>
                  <div>
                    <label htmlFor="template-body">Reply</label>
                    <textarea id="template-body" ref={textarea} rows={10} value={body}
                      aria-describedby="template-hint template-count"
                      onChange={event => {
                        setBody(event.target.value);
                        setError("");
                      }} />
                    <div className="template-meta">
                      <small id="template-hint">
                        Use [square brackets] for notes to finish before approving a reply.
                      </small>
                      <small id="template-count" aria-live="polite"
                        className={remaining < 0 ? "danger" : "template-count"}>
                        {remaining <= 400 &&
                          `${body.length.toLocaleString("en-GB")} / ${MAX_TEMPLATE_LENGTH.toLocaleString("en-GB")} characters`}
                      </small>
                    </div>
                  </div>
                  <div>
                    <strong className="template-insert-label">Insert at cursor</strong>
                    <div className="actions template-tokens">
                      {PLACEHOLDERS.map(({ token, label }) => (
                        <button type="button" className="ghost" key={token}
                          onMouseDown={event => event.preventDefault()}
                          onClick={() => insert(token)}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                </fieldset>
              </form>
            )}

            <div className="stack divider template-preview">
              <div>
                <h3>Reply preview</h3>
                <small>Fictional example using Alex Morgan and {samples[ws.division].business}.</small>
              </div>
              <div className="message">
                <p className="message-body">
                  {preview.slice(0, -OPT_OUT_LINE.length - 2) ||
                    "Your reply will appear here."}
                </p>
                <div className="template-optout">
                  <small>Added to every draft automatically, so you don’t need to write it.</small>
                  <p className="message-body">{OPT_OUT_LINE}</p>
                </div>
              </div>
            </div>

            {error && <ErrorBox message={error} />}
            <div className="actions template-actions">
              {canEdit && (
                <button type="submit" form="template-form" disabled={busy || (!dirty && !isNew)}>
                  Save
                </button>
              )}
              <button type="button" className="ghost" disabled={busy} onClick={() => close()}>
                {canEdit ? "Cancel" : "Close"}
              </button>
              {canEdit && selected.id && (
                <button type="button" className={selected.starterKey ? "ghost" : "ghost danger"}
                  disabled={busy} onClick={remove}>
                  {selected.starterKey ? "Go back to the original" : "Delete"}
                </button>
              )}
            </div>
            {busy && <Loading label="Updating templates…" />}
          </section>
        )}
      </div>
    </div>
  );
}
