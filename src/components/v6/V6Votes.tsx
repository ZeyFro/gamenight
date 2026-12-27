"use client";

import { useOptimistic, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { toast } from "sonner";
import { toggleVote } from "@/app/sessions/actions/proposals-votes";
import { haptics } from "@/lib/haptics";
import { RATE_LIMIT_ERROR_KEY, RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { Cover } from "./V6Cover";

export interface HomeProposal { id: string; game: string; cover: string | null; votes: number; mine: boolean; vetoed: boolean }

/** Propositions de la soirée. `open` : le vote est ouvert, chaque ligne vote ou retire mon vote ; plusieurs votes par personne sont permis. */
export function V6Votes({ proposals, open }: { proposals: HomeProposal[]; open: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [shown, flip] = useOptimistic(proposals, (list, id: string) => list.map((p) => (p.id === id ? { ...p, mine: !p.mine, votes: p.votes + (p.mine ? -1 : 1) } : p)));
  const best = Math.max(1, ...shown.map((p) => p.votes));

  function vote(id: string) {
    if (pending) return;
    haptics.medium();
    const voted = !shown.find((p) => p.id === id)?.mine;
    startTransition(async () => {
      flip(id);
      const form = new FormData();
      form.set("proposalId", id);
      form.set("voted", String(voted));
      try {
        const result = await toggleVote(form);
        if (!result.ok) toast.error(result.error === RATE_LIMIT_ERROR_KEY ? RATE_LIMIT_MESSAGE : "Ça n’a pas marché. Recharge la page puis réessaie.");
        // L'action refuse en silence un vote clos entre-temps : l'écran reprend l'état du serveur. Pas après une panne : hors ligne,
        // `refresh` recharge toute la page et la perd.
        startTransition(() => router.refresh());
      } catch (error) {
        unstable_rethrow(error);
        toast.error("Ton vote n’a pas été enregistré. Réessaie.");
      }
    });
  }

  return (
    <ul className="v6-votes" aria-busy={pending}>
      {shown.map((p) => {
        const line = <>
          <Cover name={p.game} src={p.cover} />
          <span className="v6-vote-text"><b>{p.game}</b><i><i style={{ width: `${(p.votes / best) * 100}%` }} /></i></span>
          <span className="v6-vote-count">{p.votes} <small>voix</small>{p.vetoed && <small className="v6-veto">veto</small>}</span>
        </>;
        return (
          <li key={p.id}>
            {open
              ? <button type="button" aria-pressed={p.mine} aria-disabled={pending} onClick={() => vote(p.id)}>{line}</button>
              : <div className="v6-vote-closed" data-mine={p.mine || undefined}>{line}{p.mine && <span className="sr-only">, ton vote</span>}</div>}
          </li>
        );
      })}
    </ul>
  );
}
