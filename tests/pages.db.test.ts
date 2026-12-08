/**
 * Integration tests against PostgreSQL. They run when DATABASE_URL_TEST is set
 * and wipe the tables of that database, so never point it at real data.
 */
import { sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const url = process.env.DATABASE_URL_TEST;
if (url) process.env.DATABASE_URL = url;

describe.skipIf(!url)("pages (database)", () => {
  let cms: typeof import("@/cms/pages");
  let dbm: typeof import("@/db");

  beforeAll(async () => {
    dbm = await import("@/db");
    cms = await import("@/cms/pages");
    await migrate(dbm.db, { migrationsFolder: "drizzle" });
  });
  beforeEach(async () => {
    await dbm.db.execute(sql`truncate pages, blocks cascade`);
  });
  afterAll(async () => {
    await dbm.closeDb();
  });

  async function twoTrees() {
    const a = await cms.createPage({ slug: "a", title: "A", status: "published" });
    const x = await cms.createPage({ slug: "x", title: "X", status: "published" });
    const c = await cms.createPage({ parentId: a.id, slug: "c", title: "C", status: "published" });
    const link = await cms.createPage({
      parentId: x.id,
      slug: "c",
      title: "C",
      status: "published",
      type: "redirect",
      redirectTargetId: c.id,
    });
    return { a, x, c, link };
  }

  it("resolves a content page with its blocks in order", async () => {
    const { c } = await twoTrees();
    await cms.setBlocks(c.id, [
      { type: "card-reel", data: { cards: [{ title: "One" }] } },
      { type: "text-image", data: { text: "T", image: { src: "/i.jpg", alt: "" } } },
    ]);
    const resolved = await cms.resolvePath(["a", "c"]);
    expect(resolved?.kind).toBe("content");
    if (resolved?.kind !== "content") return;
    expect(resolved.path).toBe("/a/c");
    expect(resolved.blocks.map((b) => b.type)).toEqual(["card-reel", "text-image"]);
  });

  it("resolves a redirect page to the canonical path", async () => {
    await twoTrees();
    expect(await cms.resolvePath(["x", "c"])).toMatchObject({ kind: "redirect", to: "/a/c" });
  });

  it("hides drafts, everything below them and redirects to them", async () => {
    const { a, x } = await twoTrees();
    const draft = await cms.createPage({ parentId: a.id, slug: "d", title: "D" });
    await cms.createPage({ parentId: draft.id, slug: "e", title: "E", status: "published" });
    await cms.createPage({
      parentId: x.id,
      slug: "d",
      title: "D",
      status: "published",
      type: "redirect",
      redirectTargetId: draft.id,
    });
    expect(await cms.resolvePath(["a", "d"])).toBeNull();
    expect(await cms.resolvePath(["a", "d", "e"])).toBeNull();
    expect(await cms.resolvePath(["x", "d"])).toBeNull();
    expect(await cms.resolvePath(["nope"])).toBeNull();
  });

  it("allows the same slug in different trees but not among siblings or roots", async () => {
    const { a } = await twoTrees();
    await expect(cms.createPage({ parentId: a.id, slug: "c", title: "dup" })).rejects.toThrow(/schon vergeben/);
    await expect(cms.createPage({ slug: "a", title: "dup root" })).rejects.toThrow(/schon vergeben/);
  });

  it("validates slugs and titles", async () => {
    const { a } = await twoTrees();
    await expect(cms.createPage({ slug: "Not A Slug", title: "T" })).rejects.toThrow(/Slug/);
    await expect(cms.createPage({ slug: "ok", title: "  " })).rejects.toThrow(/Titel/);
    // "admin" would shadow the admin UI, but only at the root level.
    await expect(cms.createPage({ slug: "admin", title: "T" })).rejects.toThrow(/reserviert/);
    await cms.createPage({ parentId: a.id, slug: "admin", title: "T" });
  });

  it("enforces the tree rules", async () => {
    const { a, c, link } = await twoTrees();
    await expect(cms.createPage({ parentId: link.id, slug: "z", title: "Z" })).rejects.toThrow(
      /keine Unterseiten/,
    );
    await expect(
      cms.createPage({ slug: "r", title: "R", type: "redirect", redirectTargetId: link.id }),
    ).rejects.toThrow(/Inhaltsseite/);
    await expect(cms.createPage({ slug: "r", title: "R", type: "redirect" })).rejects.toThrow(/braucht ein Ziel/);
    const fields = { slug: a.slug, title: a.title, status: a.status };
    await expect(cms.updatePage(a.id, { ...fields, parentId: c.id })).rejects.toThrow(/unter sich selbst/);
  });

  it("updates and moves a page with its subtree", async () => {
    const { a, x, c } = await twoTrees();
    await cms.updatePage(a.id, {
      parentId: x.id,
      slug: "moved",
      title: "Moved",
      status: "published",
      meta: { description: "D" },
    });
    expect(await cms.resolvePath(["x", "moved", "c"])).toMatchObject({ kind: "content", path: "/x/moved/c" });
    expect(await cms.resolvePath(["x", "c"])).toMatchObject({ kind: "redirect", to: "/x/moved/c" });
    expect((await cms.getPage(a.id))?.meta).toEqual({ description: "D" });
    // Moving into a level where the slug is taken fails.
    await expect(
      cms.updatePage(c.id, { parentId: x.id, slug: "c", title: "C", status: "published" }),
    ).rejects.toThrow(/schon vergeben/);
    expect(await cms.getPage("not-a-uuid")).toBeNull();
  });

  it("deletes only pages without children and incoming redirects", async () => {
    const { a, c, link } = await twoTrees();
    await expect(cms.deletePage(a.id)).rejects.toThrow(/Unterseiten/);
    await expect(cms.deletePage(c.id)).rejects.toThrow(/Weiterleitungen: \/x\/c/);
    await cms.deletePage(link.id);
    await cms.setBlocks(c.id, [{ type: "card-reel", data: { cards: [{ title: "One" }] } }]);
    await cms.deletePage(c.id);
    expect(await cms.getPage(c.id)).toBeNull();
  });

  it("appends new pages and reorders siblings", async () => {
    const { a, c } = await twoTrees();
    const d = await cms.createPage({ parentId: a.id, slug: "d", title: "D" });
    const e = await cms.createPage({ parentId: a.id, slug: "e", title: "E" });
    const order = async () =>
      (await cms.listPages())
        .filter((p) => p.parentId === a.id)
        .sort((p, q) => p.position - q.position)
        .map((p) => p.slug);
    expect(await order()).toEqual(["c", "d", "e"]);
    await cms.reorderSiblings(a.id, [e.id, c.id, d.id]);
    expect(await order()).toEqual(["e", "c", "d"]);
    // The list must name exactly the children of that parent.
    await expect(cms.reorderSiblings(a.id, [e.id, c.id])).rejects.toThrow(/inzwischen geändert/);
    await expect(cms.reorderSiblings(a.id, [e.id, c.id, c.id])).rejects.toThrow(/inzwischen geändert/);
    await expect(cms.reorderSiblings(null, [e.id, c.id, d.id])).rejects.toThrow(/inzwischen geändert/);
  });

  it("serves a page and its subtree under a custom path", async () => {
    const { a, x, c } = await twoTrees();
    const fields = { parentId: null, slug: "a", title: "A", status: "published" as const };
    await cms.updatePage(a.id, { ...fields, pathOverride: "kurz/" });
    expect((await cms.getPage(a.id))?.pathOverride).toBe("/kurz");
    expect(await cms.resolvePath(["kurz", "c"])).toMatchObject({ kind: "content", path: "/kurz/c" });
    expect(await cms.resolvePath(["a", "c"])).toBeNull();
    expect(await cms.resolvePath(["x", "c"])).toMatchObject({ kind: "redirect", to: "/kurz/c" });

    // "/" is the home page; children then sit at the top level.
    await cms.updatePage(a.id, { ...fields, pathOverride: "/" });
    expect(await cms.resolvePath([])).toMatchObject({ kind: "content", path: "/" });
    expect(await cms.resolvePath(["c"])).toMatchObject({ kind: "content", path: "/c" });

    // Clearing it restores the path from the tree.
    await cms.updatePage(a.id, { ...fields, pathOverride: "" });
    expect(await cms.resolvePath(["a", "c"])).toMatchObject({ kind: "content" });
    void x;
    void c;
  });

  it("rejects custom paths that collide or are reserved", async () => {
    const { a, x, c } = await twoTrees();
    const of = (p: typeof a) => ({ parentId: p.parentId, slug: p.slug, title: p.title, status: p.status });
    await expect(cms.updatePage(x.id, { ...of(x), pathOverride: "/a/c" })).rejects.toThrow(/schon von „C“ verwendet/);
    await expect(cms.updatePage(x.id, { ...of(x), pathOverride: "/admin/x" })).rejects.toThrow(/reserviert/);
    await expect(cms.updatePage(x.id, { ...of(x), pathOverride: "/Not ok" })).rejects.toThrow(/eigene Adresse/);
    // A new page must not take a path that another page's override occupies …
    await cms.updatePage(c.id, { ...of(c), pathOverride: "/x/neu" });
    await expect(cms.createPage({ parentId: x.id, slug: "neu", title: "Neu" })).rejects.toThrow(/schon von „C“/);
    // … and an override must not push a child onto a reserved path.
    await cms.createPage({ parentId: a.id, slug: "admin", title: "Kind" });
    await expect(cms.updatePage(a.id, { ...of(a), pathOverride: "/" })).rejects.toThrow(/„Kind“ die reservierte Adresse/);
  });

  it("rejects invalid block data without touching existing blocks", async () => {
    const { c } = await twoTrees();
    await cms.setBlocks(c.id, [{ type: "card-reel", data: { cards: [{ title: "One" }] } }]);
    await expect(cms.setBlocks(c.id, [{ type: "card-reel", data: { cards: [] } }])).rejects.toThrow();
    expect(await cms.loadBlocks(c.id)).toHaveLength(1);
  });
});
