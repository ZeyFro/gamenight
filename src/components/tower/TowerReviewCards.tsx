"use client";

import { useActionState } from "react";
import Image from "next/image";
import { voteTowerProofAction, type TowerVoteFormState } from "@/app/tower/actions";
import type { TowerReviewCard } from "@/lib/tower-proof-review";

const idle: TowerVoteFormState = { status: "IDLE" };

function timeLeft(endsAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((new Date(endsAt).getTime() - now) / 60_000));
  if (minutes >= 120) return `${Math.floor(minutes / 60)} h restantes`;
  if (minutes >= 60) return "1 h restante";
  return `${minutes} min restantes`;
}

function VoteButtons({ attemptId, myVote, disabled }: { attemptId: string; myVote: boolean | null; disabled: boolean }) {
  const [state, action, pending] = useActionState(voteTowerProofAction, idle);
  const voted = state.status === "OK" ? undefined : myVote;
  return <form action={action} className="flex min-w-0 flex-col gap-2">
    <input type="hidden" name="attemptId" value={attemptId} />
    <div className="grid grid-cols-2 gap-3">
      <button type="submit" name="approve" value="yes" disabled={disabled || pending}
        className="min-h-12 rounded-xl bg-green-600 px-4 text-base font-semibold text-white disabled:opacity-50" aria-pressed={voted === true}>✅ Valider</button>
      <button type="submit" name="approve" value="no" disabled={disabled || pending}
        className="min-h-12 rounded-xl bg-red-600 px-4 text-base font-semibold text-white disabled:opacity-50" aria-pressed={voted === false}>❌ Refuser</button>
    </div>
    {voted !== undefined && voted !== null && state.status === "IDLE" && <p className="text-xs text-muted">Ton vote : {voted ? "✅ valider" : "❌ refuser"} (le même sur le site et sur Discord).</p>}
    {state.message && <p role={state.status === "ERROR" ? "alert" : "status"} className="text-sm text-foreground">{state.message}</p>}
  </form>;
}

/** Cartes de l'onglet « À valider » : images, consigne, joueur, temps restant, boutons ✅ / ❌. */
export function TowerReviewCards({ communityId, cards, canVote, renderedAt }: { communityId: string; cards: TowerReviewCard[]; canVote: boolean; renderedAt: number }) {
  return <ul className="grid gap-4 md:grid-cols-2" aria-label="Défis à valider">
    {cards.map(card => <li key={card.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-surface p-4" data-review-card>
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p className="min-w-0 break-words text-sm font-medium text-accent">{card.playerName}</p>
        <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-xs text-muted">{timeLeft(card.endsAt, renderedAt)}</span>
      </div>
      <h3 className="min-w-0 break-words text-lg font-semibold text-foreground">{card.title}</h3>
      <p className="min-w-0 break-words text-sm text-foreground">{card.instructions}</p>
      {card.imageCount > 0 && <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: card.imageCount }, (_, index) => <a key={index} href={`/api/tower/proof-image/${communityId}/${card.id}/${index}`} target="_blank" rel="noreferrer">
          <Image src={`/api/tower/proof-image/${communityId}/${card.id}/${index}`} alt={`Preuve ${index + 1} de ${card.playerName}`} width={320} height={200} unoptimized
            className="h-28 w-full rounded-lg object-cover" />
        </a>)}
      </div>}
      {card.proofText && <p className="min-w-0 break-words rounded-lg bg-surface-hover p-2 text-sm text-muted">{card.proofText}</p>}
      {card.discordProofHref && <a href={card.discordProofHref} target="_blank" rel="noreferrer" className="text-sm font-medium text-accent underline-offset-4 hover:underline">Voir la preuve sur Discord ↗</a>}
      <VoteButtons attemptId={card.id} myVote={card.myVote} disabled={!canVote} />
    </li>)}
  </ul>;
}
