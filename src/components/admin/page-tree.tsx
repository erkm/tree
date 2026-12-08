"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { reorderSiblingsAction } from "@/app/admin/actions";
import { DragHandle, move, SortableList, useSortableItem } from "./sortable";

export type PageTreeNode = {
  id: string;
  title: string;
  path: string;
  customPath: boolean;
  type: "content" | "redirect";
  draft: boolean;
  redirectTo: string | null;
  children: PageTreeNode[];
};

/** One level of the page tree; siblings can be reordered by drag and drop. */
export function PageTree({ parentId, nodes }: { parentId: string | null; nodes: PageTreeNode[] }) {
  // Shown order: follows the server, but changes at once when an item is dropped.
  const [items, setItems] = useState(nodes);
  useEffect(() => setItems(nodes), [nodes]);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();

  const onMove = (from: number, to: number) => {
    const next = move(items, from, to);
    setItems(next);
    setError(undefined);
    start(async () => {
      const result = await reorderSiblingsAction(parentId, next.map((n) => n.id));
      if (result.error) {
        setError(result.error);
        setItems(nodes);
      }
    });
  };

  return (
    <>
      {error && <p className="admin-error" role="alert">{error}</p>}
      <ul className="admin-tree">
        <SortableList ids={items.map((n) => n.id)} onMove={onMove}>
          {items.map((node) => (
            <PageTreeItem key={node.id} node={node} />
          ))}
        </SortableList>
      </ul>
    </>
  );
}

function PageTreeItem({ node }: { node: PageTreeNode }) {
  const { ref, style, handle } = useSortableItem(node.id);
  return (
    <li ref={ref} style={style}>
      <div className="admin-tree__row">
        <DragHandle label={`„${node.title}“ verschieben`} {...handle} />
        <Link href={`/admin/pages/${node.id}`} className="admin-tree__title">
          {node.title}
        </Link>
        <code>{node.path}</code>
        {node.customPath && <span className="badge">eigene Adresse</span>}
        {node.redirectTo !== null && <span className="badge">Weiterleitung → {node.redirectTo}</span>}
        {node.draft && <span className="badge badge--draft">Entwurf</span>}
        {node.type === "content" && (
          <Link href={`/admin/pages/new?parent=${node.id}`} className="admin-tree__add">
            + Unterseite
          </Link>
        )}
      </div>
      {node.children.length > 0 && <PageTree parentId={node.id} nodes={node.children} />}
    </li>
  );
}
