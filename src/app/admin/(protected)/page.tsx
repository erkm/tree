import Link from "next/link";
import { requireAdmin } from "@/admin/auth";
import { listPages } from "@/cms/pages";
import { buildForest, canonicalPath, pagePath, type TreeNode } from "@/cms/tree";
import { PageTree, type PageTreeNode } from "@/components/admin/page-tree";
import type { PageRow } from "@/db/schema";

export default async function AdminHome() {
  await requireAdmin();
  const pages = await listPages();

  const node = (page: TreeNode<PageRow>): PageTreeNode => ({
    id: page.id,
    title: page.title,
    path: pagePath(pages, page.id),
    customPath: page.pathOverride !== null,
    type: page.type,
    draft: page.status === "draft",
    redirectTo: page.type === "redirect" ? canonicalPath(pages, page) : null,
    children: page.children.map(node),
  });
  const forest = buildForest(pages).map(node);

  return (
    <main>
      <div className="admin-titlebar">
        <h1>Seiten</h1>
        <Link href="/admin/pages/new" className="button">+ Neuer Baum</Link>
      </div>
      {forest.length === 0 ? (
        <p>Noch keine Seiten vorhanden.</p>
      ) : (
        <>
          <p className="admin-hint">Reihenfolge ändern: Seite am Griff ⠿ ziehen.</p>
          <PageTree parentId={null} nodes={forest} />
        </>
      )}
    </main>
  );
}
