"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ActionResult } from "@/lib/session-member";

/**
 * Une action à la fois. Le verrou est SYNCHRONE : un état React ne bloque pas le second clic d'un double clic.
 * `run` rend le résultat si l'action a réussi, sinon `null` et `error` contient la phrase à afficher.
 */
export function useCardAction() {
  const router = useRouter();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run<T extends object>(action: () => Promise<ActionResult<T>>): Promise<T | null> {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      if (result.ok) return result;
      setError(result.error);
      // Refus d'une règle du jeu : l'écran était en retard sur le serveur.
      if (result.reason === "refused") router.refresh();
    } catch (cause) {
      console.error("[cartes] réponse perdue", cause);
      setError("La réponse n'est pas arrivée. Ferme et vérifie avant de réessayer.");
      router.refresh();
    } finally {
      pending.current = false;
      setBusy(false);
    }
    return null;
  }

  return { busy, error, run, clearError: () => setError(null) };
}
