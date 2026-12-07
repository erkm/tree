/** Fills an empty database with two small trees that share one page via a redirect. */
import { createPage, listPages, setBlocks } from "@/cms/pages";
import { closeDb } from "@/db";

async function main() {
  if ((await listPages()).length > 0) {
    console.log("Database already has pages, nothing to seed.");
    return;
  }

  const products = await createPage({ slug: "produkte", title: "Produkte", status: "published" });
  const service = await createPage({ slug: "service", title: "Service", status: "published" });

  const maintenance = await createPage({
    parentId: service.id,
    slug: "wartung",
    title: "Wartung",
    status: "published",
    meta: { description: "Wartung und Instandhaltung Ihrer Anlage." },
  });
  // The same page also appears below "Produkte"; /service/wartung stays canonical.
  await createPage({
    parentId: products.id,
    slug: "wartung",
    title: "Wartung",
    status: "published",
    type: "redirect",
    redirectTargetId: maintenance.id,
  });

  await setBlocks(maintenance.id, [
    {
      type: "text-image",
      data: {
        heading: "Regelmäßige Wartung",
        text: "Eine gewartete Anlage läuft sparsamer und länger.\n\nWir kommen zu festen Terminen.",
        image: { src: "https://placehold.co/800x600", alt: "Technikerin bei der Wartung" },
      },
    },
    {
      type: "card-reel",
      data: {
        heading: "Unsere Pakete",
        cards: [
          { title: "Basis", text: "Jährliche Prüfung." },
          { title: "Komfort", text: "Prüfung und Filterwechsel." },
          { title: "Rundum", text: "Alles inklusive Notdienst.", link: { href: "/service", label: "Mehr" } },
        ],
      },
    },
  ]);
  console.log("Seeded: /produkte, /service, /service/wartung, /produkte/wartung (redirect)");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeDb);
