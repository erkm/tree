"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  createFolderAction,
  deleteFileAction,
  deleteFolderAction,
  listMediaAction,
  presignUploadAction,
  registerUploadAction,
  renameFolderAction,
  updateFileAction,
  type MediaResult,
} from "@/app/admin/actions";
import type { MediaFile, MediaListing } from "@/cms/media";
import { MAX_UPLOAD_BYTES, UPLOAD_TYPES } from "@/cms/media-types";

type Listing = MediaListing & { configured: boolean };

const isImage = (file: MediaFile) => file.contentType.startsWith("image/");

function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function imageSize(file: File): Promise<{ width?: number; height?: number }> {
  if (!file.type.startsWith("image/")) return {};
  try {
    const bitmap = await createImageBitmap(file);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return {};
  }
}

/**
 * Browses the media library: folders, upload, and either file management or,
 * with `onPick`, choosing an image.
 */
export function MediaBrowser({ onPick }: { onPick?: (file: MediaFile) => void }) {
  const [folderId, setFolderId] = useState<string | null>(null);
  const [listing, setListing] = useState<Listing>();
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async (id: string | null) => {
    const result = await listMediaAction(id);
    if (result.ok) {
      setListing(result.data);
    } else {
      // The folder is gone: fall back to the top level.
      setErrors([result.error]);
      if (id !== null) setFolderId(null);
    }
  }, []);
  useEffect(() => {
    setSelectedId(undefined);
    void load(folderId);
  }, [folderId, load]);

  const open = (id: string | null) => {
    setErrors([]);
    setFolderId(id);
  };

  /** Runs an action, shows its error, and reloads the folder. */
  const run = async (action: () => Promise<MediaResult<unknown>>) => {
    setErrors([]);
    const result = await action();
    if (!result.ok) setErrors([result.error]);
    await load(folderId);
    return result.ok;
  };

  const upload = async (files: File[]) => {
    const failed: string[] = [];
    setErrors([]);
    for (const [i, file] of files.entries()) {
      setBusy(`Lade ${i + 1} von ${files.length} hoch: ${file.name}`);
      if (!UPLOAD_TYPES.includes(file.type)) {
        failed.push(`„${file.name}“: Dieser Dateityp kann nicht hochgeladen werden (erlaubt sind Bilder und PDF).`);
        continue;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        failed.push(`„${file.name}“ ist größer als ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.`);
        continue;
      }
      const signed = await presignUploadAction({ name: file.name, contentType: file.type, size: file.size });
      if (!signed.ok) {
        failed.push(signed.error);
        continue;
      }
      // The file goes straight from the browser to the bucket.
      const stored = await fetch(signed.data.url, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      }).catch(() => null);
      if (!stored?.ok) {
        failed.push(
          stored
            ? `„${file.name}“: Der Speicher hat den Upload abgelehnt (Status ${stored.status}).`
            : `„${file.name}“: Der Speicher ist nicht erreichbar. Erlaubt die CORS-Einstellung des Buckets Uploads von dieser Seite?`,
        );
        continue;
      }
      const registered = await registerUploadAction({
        folderId,
        key: signed.data.key,
        name: file.name,
        ...(await imageSize(file)),
      });
      if (!registered.ok) failed.push(registered.error);
    }
    setBusy(undefined);
    setErrors(failed);
    await load(folderId);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files.length > 0) void upload([...event.dataTransfer.files]);
  };

  if (!listing) return <p>{errors[0] ?? "Lade Medien …"}</p>;
  if (!listing.configured) {
    return (
      <p className="admin-error">
        Der Medienspeicher ist nicht konfiguriert. Setze <code>S3_BUCKET</code>, <code>S3_ACCESS_KEY_ID</code>,{" "}
        <code>S3_SECRET_ACCESS_KEY</code> und <code>S3_PUBLIC_URL</code> (siehe <code>.env.example</code>).
      </p>
    );
  }

  const current = listing.breadcrumb.at(-1);
  const selected = listing.files.find((f) => f.id === selectedId);

  return (
    <div
      className={`media${dragOver ? " media--drop" : ""}`}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) {
          event.preventDefault();
          setDragOver(true);
        }
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
    >
      <nav className="media__breadcrumb" aria-label="Ordnerpfad">
        <button type="button" className="link" onClick={() => open(null)}>Medien</button>
        {listing.breadcrumb.map((folder) => (
          <span key={folder.id}>
            {" / "}
            <button type="button" className="link" onClick={() => open(folder.id)}>{folder.name}</button>
          </span>
        ))}
      </nav>

      <div className="media__toolbar">
        <button type="button" disabled={busy !== undefined} onClick={() => fileInput.current?.click()}>
          Hochladen
        </button>
        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={UPLOAD_TYPES.join(",")}
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            event.target.value = "";
            if (files.length > 0) void upload(files);
          }}
        />
        <button
          type="button"
          onClick={() => {
            const name = prompt("Name des neuen Ordners");
            if (name) void run(() => createFolderAction(folderId, name));
          }}
        >
          Neuer Ordner
        </button>
        {current && !onPick && (
          <>
            <button
              type="button"
              onClick={() => {
                const name = prompt("Neuer Name des Ordners", current.name);
                if (name) void run(() => renameFolderAction(current.id, name));
              }}
            >
              Ordner umbenennen
            </button>
            <button
              type="button"
              className="danger"
              onClick={async () => {
                const parent = listing.breadcrumb.at(-2)?.id ?? null;
                setErrors([]);
                const result = await deleteFolderAction(current.id);
                if (result.ok) open(parent);
                else setErrors([result.error]);
              }}
            >
              Ordner löschen
            </button>
          </>
        )}
        <span className="admin-hint">Dateien lassen sich auch hierher ziehen.</span>
      </div>

      {busy && <p role="status">{busy}</p>}
      {errors.map((error, i) => (
        <p key={i} className="admin-error" role="alert">{error}</p>
      ))}

      {listing.folders.length > 0 && (
        <ul className="media__folders">
          {listing.folders.map((folder) => (
            <li key={folder.id}>
              <button type="button" onClick={() => open(folder.id)}>📁 {folder.name}</button>
            </li>
          ))}
        </ul>
      )}

      {listing.files.length === 0 ? (
        <p className="admin-hint">{listing.folders.length === 0 ? "Dieser Ordner ist leer." : "Keine Dateien in diesem Ordner."}</p>
      ) : (
        <ul className="media__files">
          {listing.files.map((file) => (
            <li key={file.id}>
              <button
                type="button"
                className={`media__file${file.id === selectedId ? " media__file--selected" : ""}`}
                disabled={onPick !== undefined && !isImage(file)}
                onClick={() => (onPick ? onPick(file) : setSelectedId(file.id))}
              >
                {isImage(file) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={file.url} alt={file.alt} loading="lazy" />
                ) : (
                  <span className="media__icon">{file.name.split(".").pop()?.toUpperCase()}</span>
                )}
                <span className="media__name">{file.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && !onPick && (
        <FileDetails
          key={selected.id}
          file={selected}
          folders={listing.allFolders}
          onSave={(input) => run(() => updateFileAction(selected.id, input))}
          onDelete={() => run(() => deleteFileAction(selected.id))}
        />
      )}
    </div>
  );
}

function FileDetails(props: {
  file: MediaFile;
  folders: { id: string; label: string }[];
  onSave: (input: { name: string; alt: string; folderId: string | null }) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
}) {
  const { file } = props;
  const [name, setName] = useState(file.name);
  const [alt, setAlt] = useState(file.alt);
  const [folderId, setFolderId] = useState(file.folderId ?? "");
  const [saved, setSaved] = useState(false);
  return (
    <section className="admin-form media__details" aria-label="Ausgewählte Datei">
      <h2>{file.name}</h2>
      <p className="admin-hint">
        {file.contentType} · {formatSize(file.size)}
        {file.width && file.height ? ` · ${file.width} × ${file.height} px` : ""}
      </p>
      <label>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Bildbeschreibung (Alternativtext)
        <input value={alt} onChange={(e) => setAlt(e.target.value)} />
      </label>
      <label>
        Ordner
        <select value={folderId} onChange={(e) => setFolderId(e.target.value)}>
          <option value="">Medien (oberste Ebene)</option>
          {props.folders.map((folder) => (
            <option key={folder.id} value={folder.id}>{folder.label}</option>
          ))}
        </select>
      </label>
      <label>
        Adresse
        <input value={file.url} readOnly onFocus={(e) => e.target.select()} />
      </label>
      <p>
        <button type="button" onClick={async () => setSaved(await props.onSave({ name, alt, folderId: folderId || null }))}>
          Speichern
        </button>{" "}
        <button
          type="button"
          className="danger"
          onClick={() => {
            if (confirm(`„${file.name}“ wirklich löschen?`)) void props.onDelete();
          }}
        >
          Löschen
        </button>
        {saved && <span className="admin-saved" role="status"> Gespeichert</span>}
      </p>
    </section>
  );
}
