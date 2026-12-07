import { describe, expect, it } from "vitest";
import { parseBlock } from "@/cms/blocks";

describe("parseBlock", () => {
  it("validates data and applies defaults", () => {
    const block = parseBlock({
      id: "1",
      type: "text-image",
      data: { text: "Hello", image: { src: "/a.jpg", alt: "" } },
    });
    expect(block.type === "text-image" && block.data.imagePosition).toBe("right");
  });

  it("rejects invalid data", () => {
    expect(() => parseBlock({ id: "1", type: "card-reel", data: { cards: [] } })).toThrow();
  });

  it("rejects unknown block types", () => {
    expect(() => parseBlock({ id: "1", type: "nope", data: {} })).toThrow(/Unknown block type/);
  });
});
