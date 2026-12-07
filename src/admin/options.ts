import type { PageRow } from "@/db/schema";
import { moveError, pagePath } from "@/cms/tree";

export type PageOption = { id: string; label: string };

function options(all: readonly PageRow[], pages: readonly PageRow[]): PageOption[] {
  return pages
    .map((p) => ({ id: p.id, label: pagePath(all, p.id) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** Pages that `pageId` (or a new page, if null) may be placed under. */
export function parentOptions(all: readonly PageRow[], pageId: string | null): PageOption[] {
  return options(
    all,
    all.filter((p) => p.type === "content" && (pageId === null || moveError(all, pageId, p.id) === null)),
  );
}

/** Pages a redirect page may point at. */
export function targetOptions(all: readonly PageRow[], pageId: string | null): PageOption[] {
  return options(
    all,
    all.filter((p) => p.type === "content" && p.id !== pageId),
  );
}
