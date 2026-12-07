/**
 * Pure functions over the page forest. They take the minimal page shape so
 * they work on database rows and on plain test data alike.
 */
export type TreePage = {
  id: string;
  parentId: string | null;
  slug: string;
  position: number;
  type: "content" | "redirect";
  redirectTargetId: string | null;
};

export type TreeNode<P extends TreePage> = P & { children: TreeNode<P>[] };

function byId<P extends TreePage>(pages: readonly P[]): Map<string, P> {
  return new Map(pages.map((p) => [p.id, p]));
}

/** Slugs from the root down to the page. Throws on a broken or cyclic parent chain. */
export function pathSegments(pages: readonly TreePage[], pageId: string): string[] {
  const index = byId(pages);
  const segments: string[] = [];
  const seen = new Set<string>();
  let current = index.get(pageId);
  if (!current) throw new Error(`Page ${pageId} not found`);
  for (;;) {
    if (seen.has(current.id)) throw new Error(`Cycle in parent chain of page ${pageId}`);
    seen.add(current.id);
    segments.unshift(current.slug);
    if (current.parentId === null) return segments;
    const parent = index.get(current.parentId);
    if (!parent) throw new Error(`Parent ${current.parentId} of page ${current.id} not found`);
    current = parent;
  }
}

export function pagePath(pages: readonly TreePage[], pageId: string): string {
  return "/" + pathSegments(pages, pageId).join("/");
}

/** The page at the given position in the forest, whatever its type. */
export function findBySegments<P extends TreePage>(
  pages: readonly P[],
  segments: readonly string[],
): P | undefined {
  let parentId: string | null = null;
  let found: P | undefined;
  for (const slug of segments) {
    found = pages.find((p) => p.parentId === parentId && p.slug === slug);
    if (!found) return undefined;
    parentId = found.id;
  }
  return found;
}

/** The canonical content page for a page: itself, or the target of a redirect page. */
export function canonicalPage<P extends TreePage>(pages: readonly P[], page: P): P {
  if (page.type === "content") return page;
  const target = pages.find((p) => p.id === page.redirectTargetId);
  if (!target) throw new Error(`Redirect page ${page.id} has no target`);
  if (target.type !== "content") {
    throw new Error(`Redirect page ${page.id} points at another redirect page`);
  }
  return target;
}

/** Canonical URL path of a page; for a redirect page, the path of its target. */
export function canonicalPath(pages: readonly TreePage[], page: TreePage): string {
  return pagePath(pages, canonicalPage(pages, page).id);
}

/** All trees, children ordered by position, then slug. */
export function buildForest<P extends TreePage>(pages: readonly P[]): TreeNode<P>[] {
  const nodes = new Map<string, TreeNode<P>>(
    pages.map((p) => [p.id, { ...p, children: [] }]),
  );
  const roots: TreeNode<P>[] = [];
  for (const node of nodes.values()) {
    const parent = node.parentId === null ? undefined : nodes.get(node.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const sort = (list: TreeNode<P>[]) => {
    list.sort((a, b) => a.position - b.position || a.slug.localeCompare(b.slug));
    list.forEach((n) => sort(n.children));
  };
  sort(roots);
  return roots;
}

/**
 * Checks whether a page may be moved under `newParentId`. Returns a reason
 * (shown to editors, hence German) if not: the new parent must exist, must not be a redirect page, and must not be
 * the page itself or one of its descendants.
 */
export function moveError(
  pages: readonly TreePage[],
  pageId: string,
  newParentId: string | null,
): string | null {
  if (newParentId === null) return null;
  const index = byId(pages);
  const parent = index.get(newParentId);
  if (!parent) return "Die übergeordnete Seite existiert nicht.";
  if (parent.type === "redirect") return "Eine Weiterleitung kann keine Unterseiten haben.";
  for (let p: TreePage | undefined = parent; p; ) {
    if (p.id === pageId) return "Eine Seite kann nicht unter sich selbst verschoben werden.";
    p = p.parentId === null ? undefined : index.get(p.parentId);
  }
  return null;
}

/** Checks whether `targetId` is a valid redirect target for `pageId`. */
export function redirectTargetError(
  pages: readonly TreePage[],
  pageId: string,
  targetId: string,
): string | null {
  if (targetId === pageId) return "Eine Seite kann nicht auf sich selbst weiterleiten.";
  const target = pages.find((p) => p.id === targetId);
  if (!target) return "Das Ziel der Weiterleitung existiert nicht.";
  if (target.type !== "content") return "Das Ziel einer Weiterleitung muss eine Inhaltsseite sein.";
  if (pages.some((p) => p.parentId === pageId)) return "Eine Seite mit Unterseiten kann keine Weiterleitung sein.";
  return null;
}
