import type { Metadata } from "next";
import { requireAdmin } from "@/admin/auth";
import { MediaBrowser } from "@/components/admin/media-browser";

export const metadata: Metadata = { title: "Medien" };

export default async function MediaPage() {
  await requireAdmin();
  return (
    <main>
      <h1>Medien</h1>
      <MediaBrowser />
    </main>
  );
}
