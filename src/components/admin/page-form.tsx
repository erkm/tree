"use client";

import { useState, useTransition, type FormEvent } from "react";
import type { PageOption } from "@/admin/options";
import type { FormState } from "@/app/admin/actions";

type Props = {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  /** `create` lets the editor choose the type; afterwards it is fixed. */
  mode: "create" | "content" | "redirect";
  parents: PageOption[];
  targets: PageOption[];
  initial: Record<string, string>;
};

export function PageForm({ action, mode, parents, targets, initial }: Props) {
  const [state, setState] = useState<FormState>({});
  const [pending, start] = useTransition();
  // Controlled fields, submitted by hand: with <form action> React resets the
  // form after every submission, which discards the editor's input when the
  // server rejects it (and leaves a controlled <select> showing the wrong option).
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(async () => setState(await action({}, form)));
  };
  const [fields, setFields] = useState(initial);
  const field = (name: string) => ({
    name,
    value: fields[name] ?? "",
    onChange: (event: { target: { value: string } }) =>
      setFields((current) => ({ ...current, [name]: event.target.value })),
  });
  const [chosenType, setChosenType] = useState("content");
  const type = mode === "create" ? chosenType : mode;

  return (
    <form onSubmit={submit} className="admin-form">
      {mode === "create" && (
        <fieldset>
          <legend>Seitentyp</legend>
          <label className="inline">
            <input type="radio" name="type" value="content" checked={type === "content"} onChange={() => setChosenType("content")} />
            Inhaltsseite
          </label>
          <label className="inline">
            <input type="radio" name="type" value="redirect" checked={type === "redirect"} onChange={() => setChosenType("redirect")} />
            Weiterleitung auf eine bestehende Seite
          </label>
        </fieldset>
      )}

      <label>
        Titel
        <input {...field("title")} required />
      </label>
      <label>
        Slug
        <input {...field("slug")} required pattern="[a-z0-9]+(-[a-z0-9]+)*" />
        <small>Teil der Adresse: Kleinbuchstaben, Ziffern, Bindestriche.</small>
      </label>
      <label>
        Übergeordnete Seite
        <select {...field("parentId")}>
          <option value="">– keine (eigener Baum) –</option>
          {parents.map((p) => (
            <option key={p.id} value={p.id}>{p.label}</option>
          ))}
        </select>
      </label>
      <label>
        Eigene Adresse (optional)
        <input {...field("pathOverride")} placeholder="/kontakt" />
        <small>
          Ersetzt die Adresse, die sich aus dem Baum ergibt; Unterseiten hängen darunter. „/“ macht die Seite
          zur Startseite.
        </small>
      </label>
      <label>
        Status
        <select {...field("status")}>
          <option value="draft">Entwurf</option>
          <option value="published">Veröffentlicht</option>
        </select>
      </label>

      {type === "redirect" ? (
        <label>
          Ziel (kanonische Seite)
          <select {...field("redirectTargetId")} required>
            <option value="">– bitte wählen –</option>
            {targets.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </label>
      ) : (
        <fieldset>
          <legend>Meta-Daten</legend>
          <label>
            Beschreibung
            <textarea {...field("description")} maxLength={300} rows={3} />
          </label>
          <label>
            Vorschaubild (URL)
            <input {...field("ogImage")} />
          </label>
          <label className="inline">
            <input
              type="checkbox"
              name="noindex"
              checked={fields.noindex === "on"}
              onChange={(event) => setFields((current) => ({ ...current, noindex: event.target.checked ? "on" : "" }))}
            />
            Von Suchmaschinen ausschließen
          </label>
        </fieldset>
      )}

      {state.error && <p className="admin-error" role="alert">{state.error}</p>}
      <p>
        <button type="submit" disabled={pending}>{mode === "create" ? "Anlegen" : "Speichern"}</button>
        {state.saved && <span className="admin-saved" role="status"> Gespeichert</span>}
      </p>
    </form>
  );
}
