"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Bouton de soumission destructif avec confirmation (C083) : « Clôturer » et
 * « Supprimer » demandent une confirmation avant d'envoyer le formulaire.
 *
 * La confirmation est affichée DANS la page (deux clics : action → « Confirmer »
 * ou « Annuler ») plutôt que par `window.confirm` : la boîte native n'était pas
 * visible chez le testeur (extension/navigateur intégré) et bloquait le fil.
 * Aucun dialogue natif, donc aucun blocage possible ; l'action serveur reste la
 * seule à décider des droits.
 */
export function ConfirmSubmitButton({
  message,
  children,
  confirmLabel = "Confirmer",
  cancelLabel = "Annuler",
  variant = "destructive",
  size = "sm",
}: {
  message: string;
  children: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md";
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <Button type="button" variant={variant} size={size} onClick={() => setAsking(true)}>
        {children}
      </Button>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-sm text-foreground">
      <span role="alert">{message}</span>
      <Button type="submit" variant={variant} size={size}>
        {confirmLabel}
      </Button>
      <Button type="button" variant="ghost" size={size} onClick={() => setAsking(false)}>
        {cancelLabel}
      </Button>
    </span>
  );
}
