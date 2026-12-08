import { describe, expect, it } from "vitest";
import {
  buildForest,
  canonicalPath,
  duplicatePath,
  findByPath,
  isReachable,
  parsePathOverride,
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
  status: "published",
  redirectTargetId: null,
  pathOverride: null,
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

  it("finds pages by path in either tree", () => {
    expect(findByPath(pages, "/a/b/c")?.id).toBe("c");
    expect(findByPath(pages, "/x/c-link")?.id).toBe("c-link");
    expect(findByPath(pages, "/a/y")).toBeUndefined();
    expect(findByPath(pages, "/")).toBeUndefined();
  });

  it("detects a cyclic parent chain", () => {
    const cyclic = [page("p", "q"), page("q", "p")];
    expect(() => pagePath(cyclic, "p")).toThrow(/Cycle/);
  });
});

describe("path overrides", () => {
  // b gets a custom path; its child c follows, its parent a does not.
  const custom = pages.map((p) => (p.id === "b" ? { ...p, pathOverride: "/short" } : p));

  it("replaces the derived path for the page and its descendants", () => {
    expect(pagePath(custom, "b")).toBe("/short");
    expect(pagePath(custom, "c")).toBe("/short/c");
    expect(pagePath(custom, "a")).toBe("/a");
    expect(findByPath(custom, "/a/b")).toBeUndefined();
    expect(canonicalPath(custom, custom.find((p) => p.id === "c-link")!)).toBe("/short/c");
  });

  it("can make a page the home page", () => {
    const home = pages.map((p) => (p.id === "a" ? { ...p, pathOverride: "/" } : p));
    expect(pagePath(home, "a")).toBe("/");
    expect(pagePath(home, "c")).toBe("/b/c");
    expect(findByPath(home, "/")?.id).toBe("a");
  });

  it("detects pages that end up with the same path", () => {
    expect(duplicatePath(custom)).toBeNull();
    const clash = pages.map((p) => (p.id === "y" ? { ...p, pathOverride: "/a/b" } : p));
    expect(duplicatePath(clash)).toMatchObject({ path: "/a/b" });
  });

  it("normalises what editors type", () => {
    expect(parsePathOverride("  ")).toEqual({ value: null });
    expect(parsePathOverride("ueber-uns/team/")).toEqual({ value: "/ueber-uns/team" });
    expect(parsePathOverride("/")).toEqual({ value: "/" });
    expect(parsePathOverride("/Über uns")).toHaveProperty("error");
    expect(parsePathOverride("/a//b")).toHaveProperty("error");
  });
});

describe("reachability", () => {
  it("needs the page and all ancestors to be published", () => {
    const draft = pages.map((p) => (p.id === "b" ? { ...p, status: "draft" as const, pathOverride: "/short" } : p));
    const get = (id: string) => draft.find((p) => p.id === id)!;
    expect(isReachable(draft, get("a"))).toBe(true);
    expect(isReachable(draft, get("b"))).toBe(false);
    expect(isReachable(draft, get("c"))).toBe(false);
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
