"use client";

import { useRef, useState } from "react";
import { activateXpBoostAction } from "@/app/cartes/actions";
import { RefreshAtReset, ResetCountdown } from "@/components/missions/ResetCountdown";
import { Button } from "@/components/ui/Button";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { XpBoostScreen } from "@/lib/tcg/screen-reads";
import { count } from "./album-format";
import { Modal } from "./Modal";
import { TcgCard } from "./TcgCard";
import { useCardAction } from "./use-card-action";
import styles from "./Workshop.module.css";

type Usable = XpBoostScreen["usable"][number];

const endFormat = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", hour: "2-digit", minute: "2-digit" });
const hours = (durationMs: number) => `${Math.round(durationMs / 3_600_000)} h`;

export function XpBoostPanel({ screen, renderedAt }: { screen: XpBoostScreen; renderedAt: Date }) {
  const [card, setCard] = useState<Usable | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const { active, blocker } = screen;
  return (
    <section id="boost" className={styles.section} aria-labelledby="titre-boost">
      <h2 id="titre-boost" ref={title} tabIndex={-1}>Boost d&apos;XP</h2>
      <p className={styles.lead}>Sacrifie un doublon pour gagner plus d&apos;XP pendant un moment. {count(screen.dailyCap, "boost")} par jour au plus, un seul à la fois.</p>
      <RefreshAtReset resetsAt={(active?.expiresAt ?? screen.resetsAt).getTime()} />
      {active ? (
        <div className={styles.active} style={rarityStyle(active.rarity)}>
          <strong>+{active.percent} % d&apos;XP</strong>
          <span>Actif jusqu&apos;à {endFormat.format(active.expiresAt)}, encore <ResetCountdown resetsAt={active.expiresAt.getTime()} renderedAt={renderedAt.getTime()} />.</span>
        </div>
      ) : (
        <dl className={styles.scale}>
          {screen.scale.map(({ rarity, percent, durationMs }) => (
            <div key={rarity} style={rarityStyle(rarity)}><dt>{rarityLabel(rarity)}</dt><dd>+{percent} % pendant {hours(durationMs)}</dd></div>
          ))}
        </dl>
      )}
      <p className={styles.note}>Aujourd&apos;hui : {screen.usedToday} sur {screen.dailyCap} {screen.usedToday > 1 ? "utilisés" : "utilisé"}. Avec un autre bonus d&apos;XP, seul le plus grand compte.</p>
      {blocker ? <p className={styles.empty}>{blocker.message}</p> : (
        <ul className={styles.grid}>
          {screen.usable.map((row) => (
            <li key={row.cardId}>
              <button type="button" aria-haspopup="dialog" onClick={() => setCard(row)}>
                <TcgCard card={row} size="fill" quantity={row.quantity} />
                <span className={styles.caption}><strong>+{row.percent} %</strong>pendant {hours(row.durationMs)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {card && <BoostDialog card={card} remaining={screen.remainingToday} fallback={title} onClose={() => setCard(null)} />}
    </section>
  );
}

function BoostDialog({ card, remaining, fallback, onClose }: { card: Usable; remaining: number; fallback: React.RefObject<HTMLElement | null>; onClose: () => void }) {
  const { busy, error, run } = useCardAction();
  // Figé à l'ouverture : après l'activation, la page derrière affiche déjà le nouveau compte.
  const [left] = useState(remaining - 1);
  const [done, setDone] = useState<{ percent: number; expiresAt: Date; copiesLeft: number } | null>(null);

  async function activate() {
    const result = await run(() => activateXpBoostAction({ cardId: card.cardId }));
    if (result) setDone(result);
  }

  return (
    <Modal title={done ? "Boost activé" : "Utiliser ce doublon\u00a0?"} locked={busy} onClose={onClose} fallback={fallback}>
      <div className={styles.withCard}>
        <TcgCard card={card} size="small" quantity={done ? done.copiesLeft : card.quantity} />
        {done ? (
          <div>
            <p role="status" className={styles.gain}>+{done.percent} % d&apos;XP</p>
            <p>Jusqu&apos;à {endFormat.format(done.expiresAt)}. Il te reste {count(done.copiesLeft, "exemplaire")} de cette carte.</p>
          </div>
        ) : (
          <div>
            <p className={styles.gain}>+{card.percent} % d&apos;XP pendant {hours(card.durationMs)}</p>
            <p><strong>Un doublon de {card.name} sera détruit</strong>, sans retour possible. Il te restera {count(card.quantity - 1, "exemplaire")}.</p>
            <p>{left === 0 ? "C'est ton dernier boost du jour." : `Il te restera ${count(left, "boost")} aujourd'hui.`}</p>
          </div>
        )}
      </div>
      {!done && <p role="alert" className={styles.error}>{error}</p>}
      <div className={styles.actions}>
        {done ? <Button type="button" variant="primary" autoFocus onClick={onClose}>Terminé</Button> : (
          <>
            <Button type="button" disabled={busy} onClick={onClose}>Annuler</Button>
            <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void activate()}>{busy ? "Activation…" : "Activer le boost"}</Button>
          </>
        )}
      </div>
    </Modal>
  );
}
