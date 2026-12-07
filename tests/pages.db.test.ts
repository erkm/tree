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
    await expect(cms.createPage({ parentId: a.id, slug: "c", title: "dup" })).rejects.toThrow();
    await expect(cms.createPage({ slug: "a", title: "dup root" })).rejects.toThrow();
  });

  it("enforces the tree rules", async () => {
    const { a, c, link } = await twoTrees();
    await expect(cms.createPage({ parentId: link.id, slug: "z", title: "Z" })).rejects.toThrow(
      /redirect page cannot have children/,
    );
    await expect(
      cms.createPage({ slug: "r", title: "R", type: "redirect", redirectTargetId: link.id }),
    ).rejects.toThrow(/content page/);
    await expect(cms.createPage({ slug: "r", title: "R", type: "redirect" })).rejects.toThrow(/needs a target/);
    await expect(cms.movePage(a.id, c.id)).rejects.toThrow(/below itself/);
    await cms.movePage(c.id, null);
    expect(await cms.resolvePath(["c"])).toMatchObject({ kind: "content", path: "/c" });
  });

  it("rejects invalid block data without touching existing blocks", async () => {
    const { c } = await twoTrees();
    await cms.setBlocks(c.id, [{ type: "card-reel", data: { cards: [{ title: "One" }] } }]);
    await expect(cms.setBlocks(c.id, [{ type: "card-reel", data: { cards: [] } }])).rejects.toThrow();
    expect(await cms.loadBlocks(c.id)).toHaveLength(1);
  });
});
