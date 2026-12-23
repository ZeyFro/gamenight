"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import type { AlbumRarityCount } from "@/lib/tcg/album-game-rules";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { OwnedCard } from "@/lib/tcg/screen-reads";
import { count } from "./album-format";
import { ProgressBar } from "./AlbumProgress";
import { Modal } from "./Modal";
import { TcgCard } from "./TcgCard";
import styles from "./Album.module.css";

/** Cartes POSSÉDÉES d'un jeu, par rareté. Ce qui manque n'est qu'un nombre : aucun emplacement vide. */
export function AlbumCards({ rarities, cards }: { rarities: AlbumRarityCount[]; cards: OwnedCard[] }) {
  const [open, setOpen] = useState<OwnedCard | null>(null);
  const section = useRef<HTMLDivElement>(null);
  const retired = cards.filter((card) => card.retired);

  return (
    <div ref={section} tabIndex={-1} className={styles.sections}>
      {[...rarities].reverse().map((row) => {
        const owned = cards.filter((card) => card.rarity === row.rarity && !card.retired);
        return (
          <section key={row.rarity} aria-labelledby={`rarete-${row.rarity}`}>
            <header className={styles.rarityHead} style={rarityStyle(row.rarity)}>
              <h2 id={`rarete-${row.rarity}`}>{rarityLabel(row.rarity)}</h2>
              <p>{row.owned} sur {row.total}{row.missing > 0 && <span> · {count(row.missing, "manquante")}</span>}</p>
              <ProgressBar percent={row.percent} />
            </header>
            {owned.length > 0 && <CardGrid cards={owned} onOpen={setOpen} />}
          </section>
        );
      })}
      {retired.length > 0 && (
        <section aria-labelledby="cartes-retirees">
          <header className={styles.retiredHead}>
            <h2 id="cartes-retirees">Hors catalogue</h2>
            <p>Ces cartes ne sont plus distribuées. Tu les gardes, elles ne comptent pas dans la progression.</p>
          </header>
          <CardGrid cards={retired} onOpen={setOpen} />
        </section>
      )}
      {open && <CardDetail card={open} fallback={section} onClose={() => setOpen(null)} />}
    </div>
  );
}

function CardGrid({ cards, onOpen }: { cards: OwnedCard[]; onOpen: (card: OwnedCard) => void }) {
  return (
    <ul className={styles.grid}>
      {cards.map((card) => (
        <li key={card.cardId}>
          <button type="button" aria-haspopup="dialog" onClick={() => onOpen(card)}>
            <TcgCard card={card} size="fill" quantity={card.quantity > 1 ? card.quantity : undefined} />
          </button>
        </li>
      ))}
    </ul>
  );
}

function CardDetail({ card, fallback, onClose }: { card: OwnedCard; fallback: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  return (
    <Modal title={card.name} wide onClose={onClose} fallback={fallback}>
      <div className={styles.detail}>
        <TcgCard card={card} size="large" eager />
        <div>
          {card.quote && <blockquote>« {card.quote} »</blockquote>}
          <dl>
            <Row label="Rareté">{rarityLabel(card.rarity)}</Row>
            {card.game && <Row label="Jeu">{card.game}</Row>}
            {card.number !== null && <Row label="Numéro">{card.number}</Row>}
            <Row label="Possédée">{count(card.quantity, "exemplaire")}</Row>
          </dl>
          {card.exclusive && <p>Carte exclusive : elle se gagne par des exploits ou dans la Tour, jamais dans un booster.</p>}
          {card.retired && <p>Carte hors catalogue : tu la gardes, mais elle ne compte plus dans la progression.</p>}
          {card.recyclable && <Link href="/cartes/atelier#recycler" className={styles.detailLink}>Recycler un doublon <span aria-hidden="true">→</span></Link>}
        </div>
      </div>
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}
