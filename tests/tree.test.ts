import { describe, expect, it } from "vitest";
import {
  buildForest,
  canonicalPath,
  findBySegments,
  moveError,
  pagePath,
  redirectTargetError,
  type TreePage,
} from "@/cms/tree";

const page = (
  id: string,
  parentId: string | null,
  extra: Partial<TreePage> = {},
): TreePage => ({
  id,
  parentId,
  slug: id,
  position: 0,
  type: "content",
  redirectTargetId: null,
  ...extra,
});

// Two trees: a/b/c and x/y, where x/c-link redirects to a/b/c.
const pages: TreePage[] = [
  page("a", null),
  page("b", "a"),
  page("c", "b"),
  page("x", null, { position: 1 }),
  page("y", "x", { position: 2 }),
  page("c-link", "x", { position: 1, type: "redirect", redirectTargetId: "c" }),
];
const get = (id: string) => pages.find((p) => p.id === id)!;

describe("paths", () => {
  it("builds the path from the root down", () => {
    expect(pagePath(pages, "c")).toBe("/a/b/c");
    expect(pagePath(pages, "x")).toBe("/x");
  });

  it("finds pages by path segments in either tree", () => {
    expect(findBySegments(pages, ["a", "b", "c"])?.id).toBe("c");
    expect(findBySegments(pages, ["x", "c-link"])?.id).toBe("c-link");
    expect(findBySegments(pages, ["a", "y"])).toBeUndefined();
    expect(findBySegments(pages, [])).toBeUndefined();
  });

  it("detects a cyclic parent chain", () => {
    const cyclic = [page("p", "q"), page("q", "p")];
    expect(() => pagePath(cyclic, "p")).toThrow(/Cycle/);
  });
});

describe("redirect pages", () => {
  it("has the canonical path of its target", () => {
    expect(canonicalPath(pages, get("c-link"))).toBe("/a/b/c");
    expect(canonicalPath(pages, get("c"))).toBe("/a/b/c");
  });

  it("rejects redirect chains", () => {
    const chain = [...pages, page("c-link-2", "a", { type: "redirect", redirectTargetId: "c-link" })];
    expect(() => canonicalPath(chain, chain.at(-1)!)).toThrow(/another redirect/);
    expect(redirectTargetError(pages, "y", "c-link")).toMatch(/Inhaltsseite/);
  });

  it("validates redirect targets", () => {
    expect(redirectTargetError(pages, "y", "c")).toBeNull();
    expect(redirectTargetError(pages, "y", "y")).toMatch(/sich selbst/);
    expect(redirectTargetError(pages, "y", "missing")).toMatch(/existiert nicht/);
    expect(redirectTargetError(pages, "b", "y")).toMatch(/Unterseiten/);
  });
});

describe("forest", () => {
  it("returns every root with ordered children", () => {
    const forest = buildForest(pages);
    expect(forest.map((n) => n.id)).toEqual(["a", "x"]);
    expect(forest[1]!.children.map((n) => n.id)).toEqual(["c-link", "y"]);
    expect(forest[0]!.children[0]!.children[0]!.id).toBe("c");
  });

  it("allows moves between trees but not below itself or a redirect", () => {
    expect(moveError(pages, "b", "x")).toBeNull();
    expect(moveError(pages, "b", null)).toBeNull();
    expect(moveError(pages, "a", "c")).toMatch(/unter sich selbst/);
    expect(moveError(pages, "a", "a")).toMatch(/unter sich selbst/);
    expect(moveError(pages, "y", "c-link")).toMatch(/keine Unterseiten/);
    expect(moveError(pages, "y", "missing")).toMatch(/existiert nicht/);
  });
});
