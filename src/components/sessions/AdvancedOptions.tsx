"use client";

import { useState, type ReactNode } from "react";

/**
 * Section « Options avancées » du formulaire de création de soirée : élément natif
 * <details> (clavier et lecteurs d'écran gérés par le navigateur), repliée par défaut.
 * Les champs restent dans le DOM même repliés : ils sont postés avec leurs valeurs par défaut.
 * S'ouvre d'elle-même si `openOnError` (erreur serveur sur une option) ou si le navigateur
 * refuse un champ qu'elle contient (événement `invalid`, sinon le champ caché bloquerait
 * l'envoi sans rien montrer).
 */
export function AdvancedOptions({ openOnError = false, children }: { openOnError?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(openOnError);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onInvalidCapture={() => setOpen(true)}
      className="rounded-lg border border-border p-3"
      data-testid="advanced-options"
    >
      <summary className="cursor-pointer select-none py-1 text-sm font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        Options avancées
        <span className="ml-2 text-xs font-normal text-muted">nom, visibilité, répétition, fin des votes, rappels…</span>
      </summary>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
    </details>
  );
}
