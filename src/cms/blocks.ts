import { z } from "zod";

const image = z.object({
  src: z.string().min(1),
  alt: z.string(),
});

const link = z.object({
  href: z.string().min(1),
  label: z.string().min(1),
});

/**
 * Registry of block types: one zod schema for the `data` of each type.
 * To add a block type, add its schema here and a component in
 * `src/components/blocks/index.tsx` (the compiler enforces the latter).
 */
export const blockSchemas = {
  "text-image": z.object({
    heading: z.string().optional(),
    text: z.string().min(1),
    image,
    imagePosition: z.enum(["left", "right"]).default("right"),
  }),
  "card-reel": z.object({
    heading: z.string().optional(),
    cards: z
      .array(
        z.object({
          title: z.string().min(1),
          text: z.string().optional(),
          image: image.optional(),
          link: link.optional(),
        }),
      )
      .min(1),
  }),
} as const;

export type BlockType = keyof typeof blockSchemas;

/** Names shown to editors. */
export const blockLabels: Record<BlockType, string> = {
  "text-image": "Text mit Bild",
  "card-reel": "Card Reel",
};

/** What an editor submits: like `BlockData`, but fields with defaults are optional. */
export type BlockInput<T extends BlockType> = z.input<(typeof blockSchemas)[T]>;
export type BlockData<T extends BlockType> = z.infer<(typeof blockSchemas)[T]>;

/** A validated block, discriminated by `type`. */
export type Block = {
  [T in BlockType]: { id: string; type: T; data: BlockData<T> };
}[BlockType];

export function isBlockType(type: string): type is BlockType {
  return Object.hasOwn(blockSchemas, type);
}

/** Validates the stored `data` of a block; throws on unknown types or invalid data. */
export function parseBlock(row: { id: string; type: string; data: unknown }): Block {
  if (!isBlockType(row.type)) {
    throw new Error(`Unknown block type "${row.type}" (block ${row.id})`);
  }
  const data = blockSchemas[row.type].parse(row.data);
  return { id: row.id, type: row.type, data } as Block;
}
