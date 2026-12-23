"use client";

import { useEffect, useRef, useState } from "react";
import { clearAvatarCardAction, setAvatarCardAction, setShowcaseAction } from "@/app/cartes/actions";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import type { CardView } from "@/lib/tcg/card-view";
import { rarityLabel } from "@/lib/tcg/rarity-display";
import type { OwnedCard, ProfileCardsScreen } from "@/lib/tcg/screen-reads";
import { CardShowcase } from "./CardShowcase";
import { Modal } from "./Modal";
import { TcgCard } from "./TcgCard";
import { useCardAction } from "./use-card-action";
import styles from "./Workshop.module.css";

const sameOrder = (a: CardView[], b: CardView[]) => a.length === b.length && a.every((card, i) => card.cardId === b[i].cardId);

/** L'avatar s'enregistre au choix ; la vitrine se compose, puis s'enregistre d'un coup. */
export function ProfileCardsEditor({ screen, member }: { screen: ProfileCardsScreen; member: { name: string; discordAvatar: string | null } }) {
  const { eligible, showcaseMax } = screen;
  const [avatar, setAvatar] = useState(screen.avatar);
  const [saved, setSaved] = useState(screen.showcase);
  const [draft, setDraft] = useState(screen.showcase);
  const [picker, setPicker] = useState<"avatar" | "showcase" | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const { busy, error, run, clearError } = useCardAction();
  const title = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const moved = useRef<{ cardId: string; by: -1 | 1 } | null>(null);
  const changed = !sameOrder(draft, saved);
  const rest = eligible.filter((card) => draft.every((chosen) => chosen.cardId !== card.cardId));

  // Déplacer une ligne lui fait perdre le focus : il revient sur le même bouton, ou sur l'autre s'il est arrivé au bout.
  useEffect(() => {
    if (!moved.current) return;
    const { cardId, by } = moved.current;
    moved.current = null;
    const row = [...(list.current?.children ?? [])].find((node) => (node as HTMLElement).dataset.card === cardId);
    const buttons = [...(row?.querySelectorAll<HTMLButtonElement>("button[data-move]") ?? [])];
    const target = buttons.find((button) => button.dataset.move === String(by) && !button.disabled) ?? buttons.find((button) => !button.disabled);
    target?.focus();
  }, [draft]);

  function change(next: CardView[], message: string) {
    clearError();
    setDraft(next);
    setAnnouncement(message);
  }

  function move(index: number, by: -1 | 1) {
    const next = [...draft];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    moved.current = { cardId: draft[index].cardId, by };
    change(next, `${draft[index].name} : position ${index + by + 1} sur ${draft.length}.`);
  }

  async function chooseAvatar(card: CardView) {
    if (await run(() => setAvatarCardAction({ cardId: card.cardId }))) {
      setAvatar(card);
      setAnnouncement(`${card.name} est ta carte d'avatar.`);
      setPicker(null);
    }
  }

  async function clearAvatar() {
    if (await run(clearAvatarCardAction)) {
      setAvatar(null);
      setAnnouncement("Ton avatar Discord est de retour.");
      title.current?.focus({ preventScroll: true });
    }
  }

  async function saveShowcase() {
    if (!changed) return;
    if (await run(() => setShowcaseAction({ cardIds: draft.map((card) => card.cardId) }))) {
      setSaved(draft);
      setAnnouncement("Vitrine enregistrée.");
    }
  }

  return (
    <section id="profil" className={styles.section} aria-labelledby="titre-profil">
      <h2 id="titre-profil" ref={title} tabIndex={-1}>Avatar et vitrine</h2>
      <p className={styles.lead}>Les cartes que les autres membres voient sur ton profil.</p>
      <p role="status" className="sr-only">{announcement}</p>
      {eligible.length === 0 ? <p className={styles.empty}>Il te faut au moins une carte pour en mettre une en avant.</p> : (
        <div className={styles.profile}>
          <div className={styles.preview}>
            <h3>Aperçu</h3>
            {!avatar && (
              <div className={styles.discord}><Avatar src={member.discordAvatar} alt={member.name} size={72} /><span>Ton avatar Discord</span></div>
            )}
            <CardShowcase cards={{ avatar, showcase: draft }} />
            {draft.length === 0 && <p>Ta vitrine est vide.</p>}
          </div>
          <div className={styles.editor}>
            <h3>Carte d&apos;avatar</h3>
            <div className={styles.row}>
              <Button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => { clearError(); setPicker("avatar"); }}>{avatar ? "Changer de carte" : "Choisir une carte"}</Button>
              {avatar && <Button type="button" variant="ghost" aria-disabled={busy} onClick={() => void clearAvatar()}>Reprendre mon avatar Discord</Button>}
            </div>
            <h3>Vitrine, {draft.length} sur {showcaseMax}</h3>
            {draft.length > 0 && (
              <ol ref={list} className={styles.slots}>
                {draft.map((card, index) => (
                  <li key={card.cardId} data-card={card.cardId}>
                    <span><strong>{card.name}</strong><small>{rarityLabel(card.rarity)}</small></span>
                    <button type="button" data-move="-1" aria-label={`Avancer ${card.name}`} disabled={busy || index === 0} onClick={() => move(index, -1)}><Arrow up /></button>
                    <button type="button" data-move="1" aria-label={`Reculer ${card.name}`} disabled={busy || index === draft.length - 1} onClick={() => move(index, 1)}><Arrow /></button>
                    <button
                      type="button" aria-label={`Retirer ${card.name}`} disabled={busy}
                      onClick={() => { change(draft.filter((row) => row !== card), `${card.name} retirée.`); title.current?.focus({ preventScroll: true }); }}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <div className={styles.row}>
              {draft.length < showcaseMax && rest.length > 0 && (
                <Button type="button" aria-haspopup="dialog" disabled={busy} onClick={() => { clearError(); setPicker("showcase"); }}>Ajouter une carte</Button>
              )}
              <Button type="button" variant="primary" aria-disabled={busy || !changed} onClick={() => void saveShowcase()}>{busy ? "Enregistrement…" : "Enregistrer la vitrine"}</Button>
            </div>
            {changed && <p className={styles.note}>Modifications non enregistrées.</p>}
            {!picker && <p role="alert" className={styles.error}>{error}</p>}
          </div>
        </div>
      )}
      {picker && (
        <CardPicker
          title={picker === "avatar" ? "Choisis ta carte d'avatar" : "Ajoute une carte à ta vitrine"} cards={picker === "avatar" ? eligible : rest}
          busy={busy} error={error} fallback={title} onClose={() => { clearError(); setPicker(null); }}
          onPick={(card) => {
            if (picker === "avatar") return void chooseAvatar(card);
            change([...draft, card], `${card.name} ajoutée. Pense à enregistrer.`);
            setPicker(null);
          }}
        />
      )}
    </section>
  );
}

function CardPicker({ title, cards, busy, error, fallback, onPick, onClose }: {
  title: string;
  cards: OwnedCard[];
  busy: boolean;
  error: string | null;
  fallback: React.RefObject<HTMLElement | null>;
  onPick: (card: OwnedCard) => void;
  onClose: () => void;
}) {
  const [game, setGame] = useState("");
  const games = [...new Map(cards.map((card) => [card.setCode, card.game ?? "Autres cartes"]))];
  return (
    <Modal title={title} wide locked={busy} onClose={onClose} fallback={fallback}>
      {games.length > 1 && (
        <label className={styles.select}>
          <span>Jeu</span>
          <select value={game} onChange={(event) => setGame(event.target.value)}>
            <option value="">Tous les jeux</option>
            {games.map(([setCode, name]) => <option key={setCode} value={setCode}>{name}</option>)}
          </select>
        </label>
      )}
      <p role="alert" className={styles.error}>{error}</p>
      <ul className={styles.grid} aria-busy={busy}>
        {cards.filter((card) => !game || card.setCode === game).map((card) => (
          <li key={card.cardId}><button type="button" aria-disabled={busy} onClick={() => onPick(card)}><TcgCard card={card} size="fill" /></button></li>
        ))}
      </ul>
    </Modal>
  );
}

function Arrow({ up = false }: { up?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d={up ? "M6 14l6-6 6 6" : "M6 10l6 6 6-6"} />
    </svg>
  );
}
