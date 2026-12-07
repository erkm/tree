import type { Metadata } from "next";
import { requireAdmin } from "@/admin/auth";
import { parentOptions, targetOptions } from "@/admin/options";
import { listPages } from "@/cms/pages";
import { PageForm } from "@/components/admin/page-form";
import { createPageAction } from "../../../actions";

export const metadata: Metadata = { title: "Neue Seite" };

export default async function NewPage({
  searchParams,
}: {
  searchParams: Promise<{ parent?: string }>;
}) {
  await requireAdmin();
  const { parent = "" } = await searchParams;
  const pages = await listPages();
  const parents = parentOptions(pages, null);
  return (
    <main>
      <h1>Neue Seite</h1>
      <PageForm
        action={createPageAction}
        mode="create"
        parents={parents}
        targets={targetOptions(pages, null)}
        initial={{ parentId: parents.some((p) => p.id === parent) ? parent : "", status: "draft" }}
      />
    </main>
  );
}
