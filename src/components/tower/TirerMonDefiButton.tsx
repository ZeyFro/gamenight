"use client";

import { useActionState, useRef } from "react";
import { tirerMonDefiAction, type TirerMonDefiState } from "@/app/tower/actions";

const initialState: TirerMonDefiState = { status: "IDLE" };

/**
 * Bouton réutilisable « Tirer mon défi » (page Tower, bloc « Mon défi Tower » de l'accueil). La clé de requête est
 * créée au premier clic et conservée : un double clic ou un rejeu ne tire jamais deux défis.
 */
export function TirerMonDefiButton({ label = "Tirer mon défi" }: { label?: string }) {
  const [state, action, pending] = useActionState(tirerMonDefiAction, initialState);
  const requestKey = useRef<string | null>(null);
  const challenge = state.challenge;
  return <form
    action={formData => {
      requestKey.current ??= crypto.randomUUID();
      formData.set("requestKey", requestKey.current);
      action(formData);
    }}
    className="flex min-w-0 flex-col gap-3">
    {!challenge && <button type="submit" disabled={pending}
      className="min-h-11 self-start rounded-xl bg-accent px-4 text-sm font-semibold text-accent-foreground disabled:opacity-60">
      {pending ? "Tirage…" : label}
    </button>}
    {state.status === "ERROR" && state.message && <p role="alert" className="text-sm text-muted">{state.message}</p>}
    {challenge && <div role="status" className="flex min-w-0 flex-col gap-1 rounded-xl bg-surface-hover p-3">
      <p className="text-xs font-medium text-accent">{state.status === "IN_PROGRESS" ? "Défi déjà en cours" : "Ton défi"}</p>
      <p className="min-w-0 break-words font-semibold text-foreground">{challenge.title}</p>
      <p className="min-w-0 break-words text-sm text-foreground">{challenge.instructions}</p>
      <p className="min-w-0 break-words text-sm font-medium text-foreground" data-prove>{challenge.prove}</p>
    </div>}
  </form>;
}
