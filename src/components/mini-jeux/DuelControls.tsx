"use client";

import { useState } from "react";
import { cancelDuelAction, createDuelAction, playDuelAction } from "@/app/mini-jeux/actions";
import { TcgCard } from "@/components/cartes/TcgCard";
import { useCardAction } from "@/components/cartes/use-card-action";
import { useDuelAnnouncer } from "@/components/mini-jeux/DuelAnnouncer";
import { rarityLabel } from "@/lib/tcg/rarity-display";
import type { CardView } from "@/lib/tcg/card-view";

const focus = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const primary = `min-h-11 rounded-xl bg-accent px-5 py-2.5 text-sm font-semibold text-accent-foreground hover:bg-accent-hover disabled:opacity-50 ${focus}`;
const secondary = `min-h-11 rounded-xl border-2 border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-hover disabled:opacity-50 ${focus}`;

function Failure({ error }: { error: string | null }) {
  return error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null;
}

export function NewDuelForm({ opponents }: { opponents: { id: string; name: string }[] }) {
  const { busy, error, run } = useCardAction();
  const [opponentId, setOpponentId] = useState("");
  const { say } = useDuelAnnouncer();
  async function launch() {
    if (await run(() => createDuelAction(opponentId))) say("Duel lancé. Choisis l'ordre de tes cartes.", "duels-en-cours");
  }
  return (
    <form className="flex flex-col gap-3" onSubmit={(event) => { event.preventDefault(); if (opponentId) void launch(); }}>
      <label htmlFor="duel-pote" className="text-sm font-medium text-foreground">Ton adversaire</label>
      <div className="flex flex-col gap-3 sm:flex-row">
        <select id="duel-pote" required value={opponentId} onChange={(event) => setOpponentId(event.target.value)} className={`min-h-11 min-w-0 flex-1 rounded-xl border-2 border-border bg-surface px-3 text-sm text-foreground ${focus}`}>
          <option value="">Choisis un pote…</option>
          {opponents.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        <button type="submit" disabled={busy} className={primary}>{busy ? "Tirage…" : "Lancer le duel"}</button>
      </div>
      <Failure error={error} />
    </form>
  );
}

/** Touche les cartes dans l'ordre où tu veux les jouer, puis valide. Sans `played`, rien n'est envoyé avant la validation. */
export function DuelHand({ duelId, hand, played, cancelLabel }: { duelId: string; hand: CardView[]; played: boolean; cancelLabel: string }) {
  const { busy, error, run } = useCardAction();
  const [order, setOrder] = useState<number[]>([]);
  const { watch } = useDuelAnnouncer();
  async function send(action: Parameters<typeof run>[0]) {
    watch(duelId);
    if (!(await run(action))) document.getElementById(`duel-${duelId}`)?.focus();
  }
  const toggle = (slot: number) => setOrder((current) => (current.includes(slot) ? current.filter((s) => s !== slot) : [...current, slot]));
  return (
    <div className="flex flex-col gap-3">
      <ul className="grid grid-cols-3 gap-2 sm:max-w-md">
        {hand.map((card, slot) => {
          const place = order.indexOf(slot) + 1;
          return (
            <li key={card.cardId}>
              {played ? (
                <TcgCard card={card} size="fill" />
              ) : (
                <button type="button" disabled={busy} aria-pressed={place > 0} onClick={() => toggle(slot)} className={`flex w-full flex-col items-center gap-1 rounded-xl p-1 ${focus} ${place > 0 ? "bg-accent/20" : ""}`}>
                  <TcgCard card={card} size="fill" />
                  <span className="text-xs font-semibold text-foreground">{place > 0 ? `Manche ${place}` : "Choisir"}</span>
                  <span className="sr-only">{card.name}, {rarityLabel(card.rarity)}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap gap-3">
        {!played && <button type="button" disabled={busy || order.length !== hand.length} onClick={() => send(() => playDuelAction(duelId, order))} className={primary}>Valider mon ordre</button>}
        <button type="button" disabled={busy} onClick={() => send(() => cancelDuelAction(duelId))} className={secondary}>{cancelLabel}</button>
      </div>
      <Failure error={error} />
    </div>
  );
}
