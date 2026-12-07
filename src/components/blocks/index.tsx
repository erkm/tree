import type { ComponentType } from "react";
import type { Block, BlockData, BlockType } from "@/cms/blocks";
import { CardReel } from "./card-reel";
import { TextImage } from "./text-image";

const components: { [T in BlockType]: ComponentType<{ data: BlockData<T> }> } = {
  "text-image": TextImage,
  "card-reel": CardReel,
};

export function BlockRenderer({ block }: { block: Block }) {
  const Component = components[block.type] as ComponentType<{ data: Block["data"] }>;
  return <Component data={block.data} />;
}
