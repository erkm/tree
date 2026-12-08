"use client";

import { useRef, useState, useTransition, type ComponentType } from "react";
import { saveBlocksAction, type FormState } from "@/app/admin/actions";
import { blockLabels, type BlockInput, type BlockType } from "@/cms/blocks";
import { ImageField } from "./image-field";
import { DragHandle, move, SortableList, useSortableItem } from "./sortable";

type EditorProps<T extends BlockType> = {
  data: BlockInput<T>;
  onChange: (data: BlockInput<T>) => void;
};

function Field(props: {
  label: string;
  value: string | undefined;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const common = {
    value: props.value ?? "",
    onChange: (e: { target: { value: string } }) => props.onChange(e.target.value),
  };
  return (
    <label>
      {props.label}
      {props.multiline ? <textarea rows={4} {...common} /> : <input {...common} />}
    </label>
  );
}

function TextImageEditor({ data, onChange }: EditorProps<"text-image">) {
  return (
    <>
      <Field label="Überschrift" value={data.heading} onChange={(heading) => onChange({ ...data, heading })} />
      <Field label="Text" multiline value={data.text} onChange={(text) => onChange({ ...data, text })} />
      <ImageField
        label="Bild"
        image={data.image}
        onChange={(image) => onChange({ ...data, image: image ?? { src: "", alt: "" } })}
      />
      <label>
        Bildposition
        <select
          value={data.imagePosition ?? "right"}
          onChange={(e) => onChange({ ...data, imagePosition: e.target.value === "left" ? "left" : "right" })}
        >
          <option value="right">rechts</option>
          <option value="left">links</option>
        </select>
      </label>
    </>
  );
}

type Card = BlockInput<"card-reel">["cards"][number];

function CardReelEditor({ data, onChange }: EditorProps<"card-reel">) {
  const setCards = (cards: Card[]) => onChange({ ...data, cards });
  const patch = (i: number, card: Card) => setCards(data.cards.map((c, j) => (j === i ? card : c)));
  return (
    <>
      <Field label="Überschrift" value={data.heading} onChange={(heading) => onChange({ ...data, heading })} />
      {data.cards.map((card, i) => (
        <fieldset key={i}>
          <legend>
            Karte {i + 1}{" "}
            <button type="button" disabled={i === 0} onClick={() => setCards(swap(data.cards, i, i - 1))} aria-label={`Karte ${i + 1} nach links`}>←</button>{" "}
            <button type="button" disabled={i === data.cards.length - 1} onClick={() => setCards(swap(data.cards, i, i + 1))} aria-label={`Karte ${i + 1} nach rechts`}>→</button>{" "}
            <button type="button" disabled={data.cards.length === 1} onClick={() => setCards(data.cards.filter((_, j) => j !== i))}>Entfernen</button>
          </legend>
          <Field label="Titel" value={card.title} onChange={(title) => patch(i, { ...card, title })} />
          <Field label="Text" value={card.text} onChange={(text) => patch(i, { ...card, text })} />
          {/* Image and link are optional: they are dropped when their fields are empty. */}
          <ImageField label="Bild" image={card.image} onChange={(image) => patch(i, { ...card, image })} />
          <Field
            label="Link (Adresse)"
            value={card.link?.href}
            onChange={(href) => patch(i, { ...card, link: href || card.link?.label ? { href, label: card.link?.label ?? "" } : undefined })}
          />
          <Field
            label="Link (Beschriftung)"
            value={card.link?.label}
            onChange={(label) => patch(i, { ...card, link: label || card.link?.href ? { href: card.link?.href ?? "", label } : undefined })}
          />
        </fieldset>
      ))}
      <p>
        <button type="button" onClick={() => setCards([...data.cards, { title: "" }])}>+ Karte</button>
      </p>
    </>
  );
}

// One editor and one empty value per block type; the compiler flags a missing one.
const editors: { [T in BlockType]: ComponentType<EditorProps<T>> } = {
  "text-image": TextImageEditor,
  "card-reel": CardReelEditor,
};

const empty: { [T in BlockType]: () => BlockInput<T> } = {
  "text-image": () => ({ text: "", image: { src: "", alt: "" }, imagePosition: "right" }),
  "card-reel": () => ({ cards: [{ title: "" }] }),
};

type Draft = { key: number; type: BlockType; data: BlockInput<BlockType> };

function swap<T>(list: readonly T[], i: number, j: number): T[] {
  const copy = [...list];
  [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  return copy;
}

function SortableBlock(props: {
  block: Draft;
  number: number;
  onChange: (data: BlockInput<BlockType>) => void;
  onRemove: () => void;
}) {
  const { block, number } = props;
  const { ref, style, handle } = useSortableItem(String(block.key));
  const Editor = editors[block.type] as ComponentType<EditorProps<BlockType>>;
  return (
    <fieldset ref={ref} style={style} className="admin-block">
      <legend>
        <DragHandle label={`Block ${number} verschieben`} {...handle} /> {number}. {blockLabels[block.type]}{" "}
        <button type="button" onClick={props.onRemove}>Entfernen</button>
      </legend>
      <Editor data={block.data} onChange={props.onChange} />
    </fieldset>
  );
}

export function BlockEditor(props: {
  pageId: string;
  initial: { type: BlockType; data: BlockInput<BlockType> }[];
}) {
  const nextKey = useRef(props.initial.length);
  const [blocks, setBlocks] = useState<Draft[]>(() => props.initial.map((b, key) => ({ key, ...b })));
  const [newType, setNewType] = useState<BlockType>("text-image");
  const [result, setResult] = useState<FormState & { dirty?: boolean }>({});
  const [pending, start] = useTransition();

  const change = (next: Draft[]) => {
    setBlocks(next);
    setResult({ dirty: true });
  };
  const save = () =>
    start(async () => {
      setResult(await saveBlocksAction(props.pageId, blocks.map(({ type, data }) => ({ type, data }))));
    });

  return (
    <div className="admin-form">
      {blocks.length === 0 ? (
        <p>Diese Seite hat noch keine Blöcke.</p>
      ) : (
        <p className="admin-hint">Reihenfolge ändern: Block am Griff ⠿ ziehen.</p>
      )}
      <SortableList ids={blocks.map((b) => String(b.key))} onMove={(from, to) => change(move(blocks, from, to))}>
        {blocks.map((block, i) => (
          <SortableBlock
            key={block.key}
            block={block}
            number={i + 1}
            onChange={(data) => change(blocks.map((b) => (b.key === block.key ? { ...b, data } : b)))}
            onRemove={() => change(blocks.filter((b) => b.key !== block.key))}
          />
        ))}
      </SortableList>

      <p className="admin-add-block">
        <select value={newType} onChange={(e) => setNewType(e.target.value as BlockType)} aria-label="Blocktyp">
          {(Object.keys(blockLabels) as BlockType[]).map((type) => (
            <option key={type} value={type}>{blockLabels[type]}</option>
          ))}
        </select>{" "}
        <button
          type="button"
          onClick={() => change([...blocks, { key: nextKey.current++, type: newType, data: empty[newType]() }])}
        >
          + Block hinzufügen
        </button>
      </p>

      {result.error && <p className="admin-error" role="alert">{result.error}</p>}
      <p>
        <button type="button" onClick={save} disabled={pending}>Blöcke speichern</button>
        {result.saved && <span className="admin-saved" role="status"> Gespeichert</span>}
        {result.dirty && <span className="admin-dirty"> Ungespeicherte Änderungen</span>}
      </p>
    </div>
  );
}
