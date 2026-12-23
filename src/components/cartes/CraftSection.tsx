"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { craftCardAction } from "@/app/cartes/actions";
import { Button } from "@/components/ui/Button";
import type { CardView } from "@/lib/tcg/card-view";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { CraftGame, CraftOption } from "@/lib/tcg/screen-reads";
import { albumGameHref, count, formatNumber } from "./album-format";
import { ProgressBar } from "./AlbumProgress";
import { Modal } from "./Modal";
import { TcgCard } from "./TcgCard";
import { useCardAction } from "./use-card-action";
import styles from "./Workshop.module.css";

type Request = { key: string; name: string; option: CraftOption };

/** On choisit un jeu et une rareté ; le serveur choisit la carte. Rien ne dit d'avance laquelle. */
export function CraftSection({ games, albumOpen }: { games: CraftGame[]; albumOpen: boolean }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const game = games.find((row) => row.key === chosen) ?? games.find((row) => row.rarities.some((option) => !option.blocker)) ?? games[0];

  return (
    <section id="fabriquer" className={styles.section} aria-labelledby="titre-fabriquer">
      <h2 id="titre-fabriquer" ref={title} tabIndex={-1}>Fabriquer une carte</h2>
      <p className={styles.lead}>Choisis un jeu et une rareté : tu reçois une carte au hasard parmi celles qui te manquent, jamais un doublon.</p>
      {!game ? <p className={styles.empty}>Aucune carte à fabriquer pour l&apos;instant.</p> : (
        <>
          <label className={styles.select}>
            <span>Jeu</span>
            <select value={game.key} onChange={(event) => setChosen(event.target.value)}>
              {games.map(({ key, name }) => <option key={key} value={key}>{name}</option>)}
            </select>
          </label>
          <ul className={styles.options}>
            {game.rarities.map((option) => (
              <li key={option.rarity} style={rarityStyle(option.rarity)}>
                <h3>{rarityLabel(option.rarity)}</h3>
                <p>{option.missing === 0 ? "Rien à fabriquer" : `${count(option.missing, "carte")} à trouver`}</p>
                <p className={styles.cost}><strong>{formatNumber(option.fragments)}</strong> sur {count(option.cost, "fragment")}</p>
                <ProgressBar percent={Math.min(100, (option.fragments * 100) / option.cost)} />
                <button
                  type="button" aria-haspopup="dialog" aria-label={`Fabriquer une carte ${rarityLabel(option.rarity)}`}
                  disabled={option.blocker !== null} onClick={() => setRequest({ key: game.key, name: game.name, option })}
                >
                  Fabriquer
                </button>
                {option.blocker && <p className={styles.blocked}>{option.blocker.message}</p>}
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            Les cartes exclusives ne se fabriquent pas{game.missingExclusive > 0 && ` : il t'en manque ${formatNumber(game.missingExclusive)} dans ce jeu, à gagner par des exploits ou dans la Tour`}.
          </p>
        </>
      )}
      {request && <CraftDialog request={request} albumOpen={albumOpen} fallback={title} onClose={() => setRequest(null)} />}
    </section>
  );
}

function CraftDialog({ request: { key, name, option }, albumOpen, fallback, onClose }: {
  request: Request;
  albumOpen: boolean;
  fallback: React.RefObject<HTMLElement | null>;
  onClose: () => void;
}) {
  const { busy, error, run } = useCardAction();
  const [made, setMade] = useState<{ card: CardView; fragments: number } | null>(null);
  const rarity = rarityLabel(option.rarity);

  async function craft() {
    const result = await run(() => craftCardAction({ gameKey: key, rarity: option.rarity }));
    if (result) setMade(result);
  }

  return (
    <Modal title={made ? "Nouvelle carte\u00a0!" : `Fabriquer une carte ${rarity}\u00a0?`} locked={busy} onClose={onClose} fallback={fallback}>
      <div className={`${styles.reveal} ${busy ? styles.forging : ""}`}>
        {made ? (
          <span className={styles.flip}>
            <span><TcgCard card={made.card} size="fill" isNew eager /></span>
            <span aria-hidden="true"><TcgCard side="back" size="fill" /></span>
          </span>
        ) : <TcgCard side="back" size="fill" />}
      </div>
      <p role="status" className={made ? styles.result : "sr-only"}>{made ? `Tu obtiens ${made.card.name}, ${rarity}.` : busy ? "Fabrication en cours…" : ""}</p>
      {made ? (
        <>
          <p className={styles.center}>Il te reste {count(made.fragments, "fragment")} de rareté {rarity}.</p>
          <div className={styles.actions}>
            {albumOpen && <Link href={albumGameHref(key)} className={styles.textLink}>Voir dans l&apos;album</Link>}
            <Button type="button" variant="primary" autoFocus onClick={onClose}>Terminé</Button>
          </div>
        </>
      ) : (
        <>
          <dl className={styles.summary}>
            <div><dt>Jeu</dt><dd>{name}</dd></div>
            <div><dt>Coût</dt><dd>{count(option.cost, "fragment")} de rareté {rarity}</dd></div>
            <div><dt>Après fabrication</dt><dd>{count(option.fragments - option.cost, "fragment")}</dd></div>
          </dl>
          <p>{option.missing === 1 ? "Tu recevras la dernière carte qu'il te reste à fabriquer dans cette rareté." : `Carte tirée au hasard parmi les ${formatNumber(option.missing)} à trouver dans cette rareté.`}</p>
          <p role="alert" className={styles.error}>{error}</p>
          <div className={styles.actions}>
            <Button type="button" disabled={busy} onClick={onClose}>Annuler</Button>
            <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void craft()}>{busy ? "Fabrication…" : `Fabriquer pour ${formatNumber(option.cost)}`}</Button>
          </div>
        </>
      )}
    </Modal>
  );
}
