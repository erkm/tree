import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { PageMeta } from "@/cms/meta";

export const pageType = pgEnum("page_type", ["content", "redirect"]);
export const pageStatus = pgEnum("page_status", ["draft", "published"]);

/**
 * Pages form a forest: a page without a parent is the root of its own tree.
 *
 * A `redirect` page is a placeholder that puts another page into a second
 * position (possibly in another tree). It has no meta data or blocks of its
 * own; `redirectTargetId` points at the canonical `content` page.
 */
export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    parentId: uuid("parent_id").references((): AnyPgColumn => pages.id, {
      onDelete: "restrict",
    }),
    slug: text("slug").notNull(),
    position: integer("position").notNull().default(0),
    type: pageType("type").notNull().default("content"),
    status: pageStatus("status").notNull().default("draft"),
    title: text("title").notNull(),
    meta: jsonb("meta").$type<PageMeta>().notNull().default({}),
    redirectTargetId: uuid("redirect_target_id").references(
      (): AnyPgColumn => pages.id,
      { onDelete: "restrict" },
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Slugs are unique among siblings; root pages count as siblings of each other.
    unique("pages_parent_slug_unique").on(t.parentId, t.slug).nullsNotDistinct(),
    index("pages_redirect_target_idx").on(t.redirectTargetId),
    check("pages_slug_format", sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`),
    check(
      "pages_redirect_has_target",
      sql`(${t.type} = 'redirect') = (${t.redirectTargetId} is not null)`,
    ),
    check("pages_no_self_parent", sql`${t.parentId} <> ${t.id}`),
    check("pages_no_self_redirect", sql`${t.redirectTargetId} <> ${t.id}`),
  ],
);

/** Content blocks of a page, ordered by `position`. `data` is validated per `type` in `@/cms/blocks`. */
export const blocks = pgTable(
  "blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    type: text("type").notNull(),
    data: jsonb("data").notNull(),
  },
  (t) => [index("blocks_page_position_idx").on(t.pageId, t.position)],
);

export type PageRow = typeof pages.$inferSelect;
export type NewPageRow = typeof pages.$inferInsert;
export type BlockRow = typeof blocks.$inferSelect;
