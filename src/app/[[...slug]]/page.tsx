import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";
import { BlockRenderer } from "@/components/blocks";
import { resolvePath } from "@/cms/pages";

// Pages come from the database at request time.
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug?: string[] }> };

const resolve = cache((path: string) => resolvePath(path.split("/").filter(Boolean)));

async function load({ params }: Props) {
  const { slug = [] } = await params;
  const resolved = await resolve(slug.join("/"));
  if (!resolved) notFound();
  // A redirect page is not a page of its own: send visitors to the canonical one.
  if (resolved.kind === "redirect") permanentRedirect(resolved.to);
  return resolved;
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { page, path } = await load(props);
  return {
    title: page.title,
    description: page.meta.description,
    alternates: { canonical: path },
    openGraph: page.meta.ogImage ? { images: [page.meta.ogImage] } : undefined,
    robots: page.meta.noindex ? { index: false } : undefined,
  };
}

export default async function Page(props: Props) {
  const { page, blocks } = await load(props);
  return (
    <main>
      <h1>{page.title}</h1>
      {blocks.map((block) => (
        <BlockRenderer key={block.id} block={block} />
      ))}
    </main>
  );
}
