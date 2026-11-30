"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Bouton de soumission destructif avec confirmation (C083) : « Clôturer » et
 * « Supprimer » demandent une confirmation avant d'envoyer le formulaire.
 * Client uniquement (`window.confirm`) ; l'action serveur reste la seule à
 * décider des droits.
 */
export function ConfirmSubmitButton({
  message,
  children,
  variant = "destructive",
  size = "sm",
}: {
  message: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "ghost" | "destructive";
  size?: "sm" | "md";
}) {
  return (
    <Button
      type="submit"
      variant={variant}
      size={size}
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </Button>
  );
}
