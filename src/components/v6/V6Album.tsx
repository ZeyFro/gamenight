"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Modal } from "@/components/cartes/Modal";
import { TcgCard } from "@/components/cartes/TcgCard";
import type { AlbumGame } from "@/lib/tcg/album-game-rules";
import { plural } from "@/lib/plural";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { OwnedCard } from "@/lib/tcg/screen-reads";
import { type AlbumChoice, V6GamePicker } from "./V6GamePicker";

/** Une seule grille dense. Ce qui manque reste un NOMBRE : ni nom, ni image, ni emplacement vide. */
export function V6Album({ game, choices, cards, cardsAvailable, won }: { game: AlbumGame; choices: AlbumChoice[]; cards: OwnedCard[]; cardsAvailable: boolean; won: boolean }) {
  const [rarity, setRarity] = useState<OwnedCard["rarity"] | null>(null);
  const [doubles, setDoubles] = useState(false);
  const [open, setOpen] = useState<OwnedCard | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const { owned, total, missing } = game.completion;
  const shown = cards.filter((c) => (!rarity || c.rarity === rarity) && (!doubles || c.spare > 0));
  const current = shown.filter((c) => !c.retired);
  const retired = shown.filter((c) => c.retired);
  const percent = total ? Math.floor((owned * 100) / total) : 0;
  return (
    <div className="v6-album" ref={root} tabIndex={-1} style={{ outline: "none" }}>
      <section className="gn-card v6-card v6-album-head" aria-label={`Progression de ${game.name}`}>
        <div className="v6-album-count">
          <V6GamePicker current={game} choices={choices} />
          <h2><b>{owned}</b> / {total} cartes</h2>
          <i className="v6-bar"><i style={{ width: `${percent}%` }} /></i>
          <small>{remaining(missing, total, game.missingExclusive)}{won && <> <a href="#album-recompenses" className="text-accent underline underline-offset-4">Voir ma récompense</a></>}</small>
        </div>
        <div className="v6-rarities" role="group" aria-label="Filtrer par rareté">
          {[...game.byRarity].reverse().map((r) => <button key={r.rarity} type="button" style={rarityStyle(r.rarity)} aria-pressed={rarity === r.rarity} onClick={() => setRarity(rarity === r.rarity ? null : r.rarity)}><i /><b>{r.owned}/{r.total}</b><small>{rarityLabel(r.rarity)}</small></button>)}
        </div>
      </section>
      <div className="v6-filters"><button type="button" aria-pressed={!doubles} onClick={() => setDoubles(false)}>Toutes</button><button type="button" aria-pressed={doubles} onClick={() => setDoubles(true)}>Mes doublons</button><span role="status">{shown.length} {plural(shown.length, "carte affichée", "cartes affichées")}</span></div>
      {shown.length === 0 && <p className="v6-empty">Aucune carte ici pour l’instant.{cardsAvailable && <> <Link href="/cartes">Ouvrir un booster</Link></>}</p>}
      {current.length > 0 && <CardGrid cards={current} onOpen={setOpen} />}
      {retired.length > 0 && (
        <section aria-labelledby="cartes-retirees" className="v6-stack">
          <div><h2 id="cartes-retirees" className="text-lg font-bold">Hors catalogue</h2><p className="v6-muted">Ces cartes ne sont plus distribuées. Tu les gardes, elles ne comptent pas dans la progression.</p></div>
          <CardGrid cards={retired} onOpen={setOpen} />
        </section>
      )}
      {open && (
        <Modal title={open.name} onClose={() => setOpen(null)} fallback={root}>
          <div className="v6-detail"><TcgCard card={open} size="large" /><p>{rarityLabel(open.rarity)} · {open.quantity} {plural(open.quantity, "exemplaire")}</p>
            {open.exclusive && <p className="v6-muted text-center">Carte exclusive : elle se gagne par des exploits ou dans la Tour, jamais dans un booster.</p>}
            {open.retired && <p className="v6-muted text-center">Carte hors catalogue : tu la gardes, mais elle ne compte plus dans la progression.</p>}
            {open.spare > 0 && <Link className="v6-link" href="/cartes/atelier?outil=recycler" onClick={() => setOpen(null)}>Utiliser {open.spare === 1 ? "mon doublon" : `mes ${open.spare} doublons`}</Link>}
          </div>
        </Modal>
      )}
    </div>
  );
}

function CardGrid({ cards, onOpen }: { cards: OwnedCard[]; onOpen: (card: OwnedCard) => void }) {
  return <ul className="v6-cards">{cards.map((card) => <li key={card.cardId}><button type="button" aria-haspopup="dialog" aria-label={`${card.name}, ${rarityLabel(card.rarity)}, ${card.quantity} ${plural(card.quantity, "exemplaire")}`} onClick={() => onOpen(card)}><TcgCard card={card} size="fill" quantity={card.quantity} /></button></li>)}</ul>;
}

function remaining(missing: number, total: number, exclusive: number): string {
  if (total === 0) return "Ce jeu n’est plus au catalogue.";
  if (missing === 0) return "Album complet !";
  return `Encore ${missing} à trouver${exclusive > 0 ? `, dont ${exclusive} ${plural(exclusive, "exclusive")}` : ""}`;
}
