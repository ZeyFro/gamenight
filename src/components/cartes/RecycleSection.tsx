"use client";

import { useRef, useState } from "react";
import { recycleCardAction } from "@/app/cartes/actions";
import { Button } from "@/components/ui/Button";
import { rarityLabel } from "@/lib/tcg/rarity-display";
import type { WorkshopScreen } from "@/lib/tcg/screen-reads";
import { count, formatNumber } from "./album-format";
import { Modal } from "./Modal";
import { TcgCard } from "./TcgCard";
import { useCardAction } from "./use-card-action";
import styles from "./Workshop.module.css";

type Recyclable = WorkshopScreen["recyclable"][number];

export function RecycleSection({ cards, withoutScale }: { cards: Recyclable[]; withoutScale: string[] }) {
  const [card, setCard] = useState<Recyclable | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <section id="recycler" className={styles.section} aria-labelledby="titre-recycler">
      <h2 id="titre-recycler" ref={title} tabIndex={-1}>Recycler tes doublons</h2>
      <p className={styles.lead}>Tu gardes toujours au moins un exemplaire. Les doublons {withoutScale.join(" et ")} ne se recyclent pas.</p>
      {cards.length === 0 ? <p className={styles.empty}>Aucun doublon à recycler pour l&apos;instant.</p> : (
        <ul className={styles.grid}>
          {cards.map((row) => (
            <li key={row.cardId}>
              <button type="button" aria-haspopup="dialog" onClick={() => setCard(row)}>
                <TcgCard card={row} size="fill" quantity={row.quantity} />
                <span className={styles.caption}>{count(row.spare, "doublon")}<strong>+{count(row.fragmentsPerCopy, "fragment")}{row.spare > 1 && " chacun"}</strong></span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {card && <RecycleDialog card={card} fallback={title} onClose={() => setCard(null)} />}
    </section>
  );
}

function RecycleDialog({ card, fallback, onClose }: { card: Recyclable; fallback: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const { busy, error, run } = useCardAction();
  const [copies, setCopies] = useState(1);
  const [done, setDone] = useState<{ fragmentsGained: number; fragments: number; copiesLeft: number } | null>(null);
  const rarity = rarityLabel(card.rarity);

  async function recycle() {
    const result = await run(() => recycleCardAction({ cardId: card.cardId, count: copies }));
    if (result) setDone(result);
  }

  return (
    <Modal title={done ? "Doublons recyclés" : `Recycler ${card.name}\u00a0?`} locked={busy} onClose={onClose} fallback={fallback}>
      <div className={styles.withCard}>
        <TcgCard card={card} size="small" quantity={done ? done.copiesLeft : card.quantity} />
        {done ? (
          <div>
            <p role="status" className={styles.gain}>+{count(done.fragmentsGained, "fragment")}</p>
            <p>Tu as maintenant {count(done.fragments, "fragment")} de rareté {rarity}. Il te reste {count(done.copiesLeft, "exemplaire")} de cette carte.</p>
          </div>
        ) : (
          <div>
            {card.spare > 1 && (
              <div className={styles.stepper} role="group" aria-label="Nombre de doublons à recycler">
                <button type="button" aria-label="Un de moins" disabled={busy || copies === 1} onClick={() => setCopies(copies - 1)}>−</button>
                <output aria-live="polite">{formatNumber(copies)}</output>
                <button type="button" aria-label="Un de plus" disabled={busy || copies === card.spare} onClick={() => setCopies(copies + 1)}>+</button>
                <button type="button" disabled={busy || copies === card.spare} onClick={() => setCopies(card.spare)}>Tous ({formatNumber(card.spare)})</button>
              </div>
            )}
            <p className={styles.gain}>+{count(copies * card.fragmentsPerCopy, "fragment")}</p>
            <p>Rareté {rarity}. Il te restera {count(card.quantity - copies, "exemplaire")} de cette carte.</p>
          </div>
        )}
      </div>
      {!done && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        {done ? <Button type="button" variant="primary" autoFocus onClick={onClose}>Terminé</Button> : (
          <>
            <Button type="button" disabled={busy} onClick={onClose}>Annuler</Button>
            <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void recycle()}>{busy ? "Recyclage…" : `Recycler ${count(copies, "doublon")}`}</Button>
          </>
        )}
      </div>
    </Modal>
  );
}
