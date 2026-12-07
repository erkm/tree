import type { BlockData } from "@/cms/blocks";

export function CardReel({ data }: { data: BlockData<"card-reel"> }) {
  return (
    <section className="block card-reel">
      {data.heading && <h2>{data.heading}</h2>}
      <ul className="card-reel__track">
        {data.cards.map((card, i) => (
          <li key={i} className="card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {card.image && <img src={card.image.src} alt={card.image.alt} />}
            <h3>{card.title}</h3>
            {card.text && <p>{card.text}</p>}
            {card.link && <a href={card.link.href}>{card.link.label}</a>}
          </li>
        ))}
      </ul>
    </section>
  );
}
