"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";

/**
 * Bouton « Copier le lien d'invitation » : un seul lien à donner à tout le groupe. Si la copie est refusée par le navigateur
 * (contexte non sécurisé, permission), le lien reste sélectionnable dans le champ et le message le dit : jamais un échec silencieux.
 */
export function CopyInviteLink({ url }: { url: string }) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch (error) {
      console.warn("Copie du lien d'invitation impossible", error instanceof Error ? error.name : "unknown");
      setStatus("failed");
    }
  }
  return (
    <div className="grid min-w-0 gap-2">
      <input readOnly value={url} aria-label="Lien d’invitation de la famille" onFocus={(event) => event.currentTarget.select()}
        className="min-w-0 w-full rounded-lg border border-border bg-background px-3 py-3 text-base" />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={copy}>Copier le lien d’invitation</Button>
        <span role="status" className="text-xs text-muted">
          {status === "copied" ? "Lien copié." : status === "failed" ? "Copie impossible : sélectionne le lien ci-dessus et copie-le à la main." : ""}
        </span>
      </div>
    </div>
  );
}
