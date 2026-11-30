"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/Button";

/** Bouton de formulaire qui demande une confirmation avant d'envoyer (B03 : annulation d'une soirée sans jeu). */
export function ConfirmSubmitButton({
  message,
  children,
  variant = "destructive",
}: {
  message: string;
  children: ReactNode;
  variant?: "primary" | "secondary" | "destructive";
}) {
  return (
    <Button
      type="submit"
      variant={variant}
      size="sm"
      onClick={(event) => {
        if (!window.confirm(message)) event.preventDefault();
      }}
    >
      {children}
    </Button>
  );
}
