"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { PAUSE_PARAM, READ_ONLY_MESSAGE } from "@/lib/read-only";

const REFUSED = "Ta dernière action n’a pas été enregistrée.";
const READING = "Tu peux lire le site, mais rien ne s’enregistre.";

/**
 * Après un refus, l'adresse porte `?pause=<heure>`, différente à chaque essai. La notification du bas annonce le refus même
 * quand une fenêtre plein écran (le chat sur téléphone) cache ce bandeau.
 */
function PauseDetail() {
  const refusedAt = useSearchParams().get(PAUSE_PARAM);
  useEffect(() => {
    if (refusedAt) toast.error(READ_ONLY_MESSAGE, { id: PAUSE_PARAM, description: REFUSED });
  }, [refusedAt]);
  return <span className={refusedAt ? "font-semibold" : undefined}>{refusedAt ? REFUSED : READING}</span>;
}

/** Bandeau du mode lecture seule (H03), en haut de toutes les pages, dans la V6 comme dans l'ancien affichage. */
export function ReadOnlyBanner() {
  return (
    <div
      role="region"
      aria-label="GameNight en pause"
      className="relative z-10 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 border-b border-border bg-surface px-4 py-2.5 text-center text-sm text-foreground"
    >
      <strong className="font-semibold">{READ_ONLY_MESSAGE}</strong>
      <Suspense fallback={<span>{READING}</span>}><PauseDetail /></Suspense>
    </div>
  );
}
