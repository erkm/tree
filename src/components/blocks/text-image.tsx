import type { BlockData } from "@/cms/blocks";

export function TextImage({ data }: { data: BlockData<"text-image"> }) {
  return (
    <section className={`block text-image image-${data.imagePosition}`}>
      <div className="text-image__text">
        {data.heading && <h2>{data.heading}</h2>}
        {data.text.split(/\n{2,}/).map((paragraph, i) => (
          <p key={i}>{paragraph}</p>
        ))}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="text-image__image" src={data.image.src} alt={data.image.alt} />
    </section>
  );
}
