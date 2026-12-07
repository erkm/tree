import Link from "next/link";
import { requireAdmin } from "@/admin/auth";
import { listPages } from "@/cms/pages";
import { buildForest, canonicalPath, pagePath, type TreeNode } from "@/cms/tree";
import { SiblingButtons } from "@/components/admin/sibling-buttons";
import type { PageRow } from "@/db/schema";

export default async function AdminHome() {
  await requireAdmin();
  const pages = await listPages();
  const forest = buildForest(pages);

  const list = (nodes: TreeNode<PageRow>[]) => (
    <ul className="admin-tree">
      {nodes.map((node, i) => (
        <li key={node.id}>
          <div className="admin-tree__row">
            <SiblingButtons id={node.id} first={i === 0} last={i === nodes.length - 1} />
            <Link href={`/admin/pages/${node.id}`} className="admin-tree__title">
              {node.title}
            </Link>
            <code>{pagePath(pages, node.id)}</code>
            {node.type === "redirect" && (
              <span className="badge">Weiterleitung → {canonicalPath(pages, node)}</span>
            )}
            {node.status === "draft" && <span className="badge badge--draft">Entwurf</span>}
            {node.type === "content" && (
              <Link href={`/admin/pages/new?parent=${node.id}`} className="admin-tree__add">
                + Unterseite
              </Link>
            )}
          </div>
          {node.children.length > 0 && list(node.children)}
        </li>
      ))}
    </ul>
  );

  return (
    <main>
      <div className="admin-titlebar">
        <h1>Seiten</h1>
        <Link href="/admin/pages/new" className="button">+ Neuer Baum</Link>
      </div>
      {forest.length === 0 ? <p>Noch keine Seiten vorhanden.</p> : list(forest)}
    </main>
  );
}
