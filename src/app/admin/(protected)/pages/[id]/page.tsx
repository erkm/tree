import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/admin/auth";
import { parentOptions, targetOptions } from "@/admin/options";
import { listPages, loadBlocks } from "@/cms/pages";
import { canonicalPath, findBySegments, pagePath } from "@/cms/tree";
import { BlockEditor } from "@/components/admin/block-editor";
import { DeleteButton } from "@/components/admin/delete-button";
import { PageForm } from "@/components/admin/page-form";
import { deletePageAction, updatePageAction } from "../../../actions";

export const metadata: Metadata = { title: "Seite bearbeiten" };

export default async function EditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const pages = await listPages();
  const page = pages.find((p) => p.id === id);
  if (!page) notFound();

  const path = pagePath(pages, page.id);
  const published = pages.filter((p) => p.status === "published");
  const live = findBySegments(published, path.split("/").filter(Boolean))?.id === page.id;
  const blocks = page.type === "content" ? await loadBlocks(page.id) : [];

  return (
    <main>
      <p><Link href="/admin">← Alle Seiten</Link></p>
      <h1>{page.title}</h1>
      <p>
        <code>{path}</code>{" "}
        {page.type === "redirect" && <span className="badge">Weiterleitung → {canonicalPath(pages, page)}</span>}{" "}
        {live ? (
          <a href={path} target="_blank" rel="noreferrer">Ansehen ↗</a>
        ) : (
          <span className="badge badge--draft">nicht öffentlich</span>
        )}
      </p>

      <PageForm
        action={updatePageAction.bind(null, page.id)}
        mode={page.type}
        parents={parentOptions(pages, page.id)}
        targets={targetOptions(pages, page.id)}
        initial={{
          parentId: page.parentId ?? "",
          slug: page.slug,
          title: page.title,
          status: page.status,
          description: page.meta.description ?? "",
          ogImage: page.meta.ogImage ?? "",
          noindex: page.meta.noindex ? "on" : "",
          redirectTargetId: page.redirectTargetId ?? "",
        }}
      />

      {page.type === "content" && (
        <section>
          <h2>Inhaltsblöcke</h2>
          <BlockEditor
            pageId={page.id}
            initial={blocks.map((block) => ({ type: block.type, data: block.data }))}
          />
        </section>
      )}

      <section className="admin-danger">
        <h2>Seite löschen</h2>
        <DeleteButton action={deletePageAction.bind(null, page.id)} />
      </section>
    </main>
  );
}
