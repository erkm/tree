import { asc, eq } from "drizzle-orm";
import { db, type Db } from "@/db";
import { blocks, pages, type NewPageRow, type PageRow } from "@/db/schema";
import { parseBlock, type Block } from "./blocks";
import { pageMetaSchema } from "./meta";
import {
  canonicalPath,
  findBySegments,
  moveError,
  pagePath,
  redirectTargetError,
} from "./tree";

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

export class PageValidationError extends Error {}

/** Creates a page after checking the tree rules the database cannot express. */
export async function createPage(input: NewPageRow, database: Db = db): Promise<PageRow> {
  const all = await listPages(database);
  const id = input.id ?? crypto.randomUUID();
  const error =
    moveError(all, id, input.parentId ?? null) ??
    (input.type === "redirect"
      ? input.redirectTargetId
        ? redirectTargetError(all, id, input.redirectTargetId)
        : "A redirect page needs a target"
      : input.redirectTargetId
        ? "Only redirect pages have a target"
        : null);
  if (error) throw new PageValidationError(error);

  const meta = input.type === "redirect" ? {} : pageMetaSchema.parse(input.meta ?? {});
  const [row] = await database
    .insert(pages)
    .values({ ...input, id, meta })
    .returning();
  return row!;
}

/** Moves a page (with its subtree) below another parent, or to the root level. */
export async function movePage(
  pageId: string,
  newParentId: string | null,
  database: Db = db,
): Promise<void> {
  const error = moveError(await listPages(database), pageId, newParentId);
  if (error) throw new PageValidationError(error);
  await database.update(pages).set({ parentId: newParentId }).where(eq(pages.id, pageId));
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
