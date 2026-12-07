import { asc, eq } from "drizzle-orm";
import { db, type Db } from "@/db";
import { z } from "zod";
import { blocks, pages, type PageRow } from "@/db/schema";
import { parseBlock, type Block } from "./blocks";
import { pageMetaSchema, type PageMeta } from "./meta";
import { canonicalPath, findBySegments, moveError, pagePath, redirectTargetError } from "./tree";

export type ResolvedPage =
  | { kind: "content"; page: PageRow; path: string; blocks: Block[] }
  | { kind: "redirect"; page: PageRow; to: string };

/**
 * All pages. The tree is resolved in memory, which is fine for the size of a
 * typical site; switch to recursive SQL if the page count grows large.
 */
export async function listPages(database: Db = db): Promise<PageRow[]> {
  return database.select().from(pages);
}

export async function loadBlocks(pageId: string, database: Db = db): Promise<Block[]> {
  const rows = await database
    .select()
    .from(blocks)
    .where(eq(blocks.pageId, pageId))
    .orderBy(asc(blocks.position));
  return rows.map(parseBlock);
}

/**
 * Resolves URL path segments to a published page. A redirect page resolves to
 * the canonical path of its target, as long as the target is published too.
 */
export async function resolvePath(
  segments: readonly string[],
  database: Db = db,
): Promise<ResolvedPage | null> {
  const all = await listPages(database);
  const published = all.filter((p) => p.status === "published");
  // Look up among published pages only, so nothing below a draft is reachable.
  const page = findBySegments(published, segments);
  if (!page) return null;

  if (page.type === "redirect") {
    const target = published.find((p) => p.id === page.redirectTargetId);
    if (!target) return null;
    const to = canonicalPath(all, page);
    // The target's own path must be reachable, too.
    if (findBySegments(published, to.split("/").filter(Boolean))?.id !== target.id) return null;
    return { kind: "redirect", page, to };
  }

  return {
    kind: "content",
    page,
    path: pagePath(all, page.id),
    blocks: await loadBlocks(page.id, database),
  };
}

/** A rule violation with a message that can be shown to editors. */
export class PageValidationError extends Error {}

/** Root slugs that would collide with application routes. */
const RESERVED_ROOT_SLUGS = new Set(["admin"]);
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export type PageInput = {
  parentId: string | null;
  slug: string;
  title: string;
  status: PageRow["status"];
  /** Content pages only. */
  meta?: unknown;
  /** Redirect pages only. */
  redirectTargetId?: string | null;
};

function pgErrorCode(error: unknown): string | undefined {
  for (let e = error as { code?: unknown; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (typeof e.code === "string") return e.code;
  }
  return undefined;
}

/** Checks the rules the database cannot express (or would report unreadably). */
function validate(
  all: readonly PageRow[],
  id: string,
  type: PageRow["type"],
  input: PageInput,
): void {
  const error =
    (input.title.trim() === "" ? "Der Titel darf nicht leer sein." : null) ??
    (SLUG.test(input.slug)
      ? null
      : "Der Slug darf nur Kleinbuchstaben, Ziffern und einzelne Bindestriche enthalten.") ??
    (input.parentId === null && RESERVED_ROOT_SLUGS.has(input.slug)
      ? `Der Slug „${input.slug}“ ist auf oberster Ebene reserviert.`
      : null) ??
    (all.some((p) => p.id !== id && p.parentId === input.parentId && p.slug === input.slug)
      ? `Der Slug „${input.slug}“ ist auf dieser Ebene schon vergeben.`
      : null) ??
    moveError(all, id, input.parentId) ??
    (type === "redirect"
      ? input.redirectTargetId
        ? redirectTargetError(all, id, input.redirectTargetId)
        : "Eine Weiterleitung braucht ein Ziel."
      : input.redirectTargetId
        ? "Nur Weiterleitungen haben ein Ziel."
        : null);
  if (error) throw new PageValidationError(error);
}

function parseMeta(type: PageRow["type"], meta: unknown): PageMeta {
  if (type === "redirect") return {};
  const parsed = pageMetaSchema.safeParse(meta ?? {});
  if (!parsed.success) {
    throw new PageValidationError("Die Meta-Daten sind ungültig (Beschreibung höchstens 300 Zeichen).");
  }
  return parsed.data;
}

/** Runs a write and turns a lost race for a slug into a readable error. */
async function write<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (pgErrorCode(error) === "23505") {
      throw new PageValidationError("Der Slug ist auf dieser Ebene schon vergeben.");
    }
    throw error;
  }
}

export async function getPage(id: string, database: Db = db): Promise<PageRow | null> {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await database.select().from(pages).where(eq(pages.id, id));
  return row ?? null;
}

/** Creates a page as the last child of its parent. The type cannot be changed later. */
export async function createPage(
  values: Omit<PageInput, "parentId" | "status"> &
    Partial<Pick<PageInput, "parentId" | "status">> & { type?: PageRow["type"] },
  database: Db = db,
): Promise<PageRow> {
  const input: PageInput = { parentId: null, status: "draft", ...values };
  const all = await listPages(database);
  const id = crypto.randomUUID();
  const type = values.type ?? "content";
  validate(all, id, type, input);

  const siblings = all.filter((p) => p.parentId === input.parentId);
  const [row] = await write(() =>
    database
      .insert(pages)
      .values({
        id,
        type,
        parentId: input.parentId,
        slug: input.slug,
        title: input.title.trim(),
        status: input.status,
        position: Math.max(-1, ...siblings.map((p) => p.position)) + 1,
        meta: parseMeta(type, input.meta),
        redirectTargetId: type === "redirect" ? input.redirectTargetId : null,
      })
      .returning(),
  );
  return row!;
}

/** Updates a page; a changed `parentId` moves it together with its subtree. */
export async function updatePage(id: string, input: PageInput, database: Db = db): Promise<PageRow> {
  const all = await listPages(database);
  const page = all.find((p) => p.id === id);
  if (!page) throw new PageValidationError("Die Seite existiert nicht mehr.");
  validate(all, id, page.type, input);

  const moved = page.parentId !== input.parentId;
  const siblings = all.filter((p) => p.parentId === input.parentId);
  const [row] = await write(() =>
    database
      .update(pages)
      .set({
        parentId: input.parentId,
        slug: input.slug,
        title: input.title.trim(),
        status: input.status,
        // A moved page goes to the end of its new siblings.
        position: moved ? Math.max(-1, ...siblings.map((p) => p.position)) + 1 : page.position,
        meta: parseMeta(page.type, input.meta),
        redirectTargetId: page.type === "redirect" ? input.redirectTargetId : null,
      })
      .where(eq(pages.id, id))
      .returning(),
  );
  return row!;
}

/** Deletes a page with its blocks. Pages with children or redirects pointing at them stay. */
export async function deletePage(id: string, database: Db = db): Promise<void> {
  const all = await listPages(database);
  if (all.some((p) => p.parentId === id)) {
    throw new PageValidationError("Die Seite hat Unterseiten. Lösche oder verschiebe diese zuerst.");
  }
  const redirects = all.filter((p) => p.redirectTargetId === id);
  if (redirects.length > 0) {
    const paths = redirects.map((p) => pagePath(all, p.id)).join(", ");
    throw new PageValidationError(`Auf die Seite zeigen noch Weiterleitungen: ${paths}`);
  }
  await database.delete(pages).where(eq(pages.id, id));
}

/** Moves a page one step up (-1) or down (+1) among its siblings. */
export async function moveSibling(id: string, delta: -1 | 1, database: Db = db): Promise<void> {
  const all = await listPages(database);
  const page = all.find((p) => p.id === id);
  if (!page) return;
  const siblings = all
    .filter((p) => p.parentId === page.parentId)
    .sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug));
  const from = siblings.indexOf(page);
  const to = from + delta;
  if (to < 0 || to >= siblings.length) return;
  siblings.splice(to, 0, ...siblings.splice(from, 1));
  await database.transaction(async (tx) => {
    for (const [position, sibling] of siblings.entries()) {
      if (sibling.position !== position) {
        await tx.update(pages).set({ position }).where(eq(pages.id, sibling.id));
      }
    }
  });
}

/** Replaces the blocks of a page, validating each against its type's schema. */
export async function setBlocks(
  pageId: string,
  input: readonly { type: string; data: unknown }[],
  database: Db = db,
): Promise<void> {
  const rows = input.map((block, position) => {
    const parsed = parseBlock({ id: `#${position}`, ...block });
    return { pageId, position, type: parsed.type, data: parsed.data };
  });
  await database.transaction(async (tx) => {
    await tx.delete(blocks).where(eq(blocks.pageId, pageId));
    if (rows.length > 0) await tx.insert(blocks).values(rows);
  });
}
