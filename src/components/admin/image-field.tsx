"use client";

import { useRef, useState } from "react";
import type { MediaFile } from "@/cms/media";
import { MediaBrowser } from "./media-browser";

type Image = { src: string; alt: string };

/** Fields for an image of a block: pick from the media library or type a URL. */
export function ImageField(props: {
  label: string;
  image: Image | undefined;
  /** Called with undefined when the URL is cleared. */
  onChange: (image: Image | undefined) => void;
}) {
  const { image, onChange } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  // The browser is mounted only while the dialog is open, so it loads on demand.
  const [open, setOpen] = useState(false);

  const pick = (file: MediaFile) => {
    onChange({ src: file.url, alt: file.alt || image?.alt || "" });
    dialog.current?.close();
  };

  return (
    <div className="image-field">
      {image?.src && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="image-field__preview" src={image.src} alt="" />
      )}
      <div className="image-field__inputs">
        <label>
          {props.label} (Adresse)
          <input
            value={image?.src ?? ""}
            onChange={(e) => onChange(e.target.value ? { src: e.target.value, alt: image?.alt ?? "" } : undefined)}
          />
        </label>
        <p>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
              dialog.current?.showModal();
            }}
          >
            Aus Mediathek wählen
          </button>
        </p>
        {image && (
          <label>
            Bildbeschreibung
            <input value={image.alt} onChange={(e) => onChange({ ...image, alt: e.target.value })} />
          </label>
        )}
      </div>
      <dialog ref={dialog} className="media-dialog" onClose={() => setOpen(false)}>
        <div className="admin-titlebar">
          <strong>Bild aus der Mediathek wählen</strong>
          <button type="button" onClick={() => dialog.current?.close()}>Schließen</button>
        </div>
        {open && <MediaBrowser onPick={pick} />}
      </dialog>
    </div>
  );
}
