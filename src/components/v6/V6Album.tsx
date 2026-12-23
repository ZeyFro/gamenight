"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Modal } from "@/components/cartes/Modal";
import { TcgCard } from "@/components/cartes/TcgCard";
import type { AlbumRarityCount } from "@/lib/tcg/album-game-rules";
import { plural } from "@/lib/plural";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { OwnedCard } from "@/lib/tcg/screen-reads";

/** Une seule grille dense. Ce qui manque reste un NOMBRE : ni nom, ni image, ni emplacement vide. */
export function V6Album({ game, owned, total, rarities, cards }: { game: string; owned: number; total: number; rarities: AlbumRarityCount[]; cards: OwnedCard[] }) {
  const [rarity, setRarity] = useState<OwnedCard["rarity"] | null>(null);
  const [doubles, setDoubles] = useState(false);
  const [open, setOpen] = useState<OwnedCard | null>(null);
  const grid = useRef<HTMLUListElement>(null);
  const shown = cards.filter((c) => (!rarity || c.rarity === rarity) && (!doubles || c.spare > 0));
  const percent = total ? Math.floor((owned * 100) / total) : 0;
  return (
    <div className="v6-album">
      <section className="gn-card v6-card v6-album-head">
        <div className="v6-album-count"><p>{game}</p><h2><b>{owned}</b> / {total} cartes</h2><i className="v6-bar"><i style={{ width: `${percent}%` }} /></i><small>{total - owned === 0 ? "Album complet !" : `Encore ${total - owned} à trouver`}</small></div>
        <div className="v6-rarities" role="group" aria-label="Filtrer par rareté">
          {[...rarities].reverse().map((r) => <button key={r.rarity} type="button" style={rarityStyle(r.rarity)} aria-pressed={rarity === r.rarity} onClick={() => setRarity(rarity === r.rarity ? null : r.rarity)}><i /><b>{r.owned}/{r.total}</b><small>{rarityLabel(r.rarity)}</small></button>)}
        </div>
      </section>
      <div className="v6-filters"><button type="button" aria-pressed={!doubles} onClick={() => setDoubles(false)}>Toutes</button><button type="button" aria-pressed={doubles} onClick={() => setDoubles(true)}>Mes doublons</button><span>{shown.length} {plural(shown.length, "carte affichée", "cartes affichées")}</span></div>
      {shown.length === 0 ? <p className="v6-empty">Aucune carte ici pour l’instant. <Link href="/cartes">Ouvrir un booster</Link></p> : (
        <ul className="v6-cards" ref={grid} tabIndex={-1}>{shown.map((card) => <li key={card.cardId}><button type="button" aria-haspopup="dialog" aria-label={`${card.name}, ${rarityLabel(card.rarity)}, ${card.quantity} ${plural(card.quantity, "exemplaire")}`} onClick={() => setOpen(card)}><TcgCard card={card} size="fill" quantity={card.quantity} /></button></li>)}</ul>
      )}
      {open && (
        <Modal title={open.name} onClose={() => setOpen(null)} fallback={grid}>
          <div className="v6-detail"><TcgCard card={open} size="large" /><p>{rarityLabel(open.rarity)} · {open.quantity} {plural(open.quantity, "exemplaire")}</p>
            {open.spare > 0 && <Link className="v6-link" href="/cartes/atelier" onClick={() => setOpen(null)}>Utiliser {open.spare === 1 ? "mon doublon" : `mes ${open.spare} doublons`}</Link>}
          </div>
        </Modal>
      )}
    </div>
  );
}
