"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { deleteMyAccountAction } from "@/app/profil/compte/actions";
import { ACCOUNT_DELETION_CONFIRM_WORD, isAccountDeletionConfirmed } from "@/lib/account-deletion-flag";
import { isServerActionSkewError } from "@/lib/server-action-skew";
import { reloadPage } from "@/lib/page-reload";
import { Button } from "@/components/ui/Button";

function SubmitButton({ allowed }: { allowed: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="destructive" fullWidthOnMobile disabled={!allowed || pending}>
      {pending ? "Suppression en cours…" : "Supprimer définitivement mon compte"}
    </Button>
  );
}

/**
 * Confirmation forte : le pseudo exact ou « SUPPRIMER ». Le serveur revérifie, le bouton n'est qu'une aide.
 *
 * Bug S10 (04/12/2026) : un redeploy Vercel survenu pendant que ce formulaire était ouvert rend l'identifiant de
 * Server Action du bundle chargé obsolète ; l'appel échoue avec « Failed to find Server Action » AVANT d'atteindre
 * `deleteMyAccountAction` — aucune suppression n'a lieu. On intercepte ce cas précis pour l'expliquer et proposer
 * une actualisation, SANS jamais retenter la suppression automatiquement (action définitive et irréversible).
 */
export function DeleteAccountForm({ discordName }: { discordName: string }) {
  const [typed, setTyped] = useState("");
  const [skewError, setSkewError] = useState(false);
  const allowed = isAccountDeletionConfirmed(typed, discordName);

  async function submit(formData: FormData) {
    try {
      await deleteMyAccountAction(formData);
    } catch (cause) {
      // `redirect()`/`notFound()` fonctionnent en interne par exception : elles doivent être propagées.
      if (cause && typeof cause === "object" && "digest" in cause && typeof cause.digest === "string" &&
          (cause.digest.startsWith("NEXT_REDIRECT") || cause.digest === "NEXT_NOT_FOUND")) {
        throw cause;
      }
      if (isServerActionSkewError(cause)) {
        setSkewError(true);
        return;
      }
      throw cause;
    }
  }

  if (skewError) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground">
        <p>
          Le site a été mis à jour pendant que cette page était ouverte. Actualise la page puis réessaie — aucune
          suppression n’a eu lieu.
        </p>
        <Button type="button" variant="secondary" fullWidthOnMobile onClick={reloadPage}>
          Actualiser la page
        </Button>
      </div>
    );
  }

  return (
    <form action={submit} className="flex flex-col gap-3">
      <label className="grid gap-1 text-sm text-foreground">
        Pour confirmer, tape ton pseudo (<strong>{discordName}</strong>) ou le mot <strong>{ACCOUNT_DELETION_CONFIRM_WORD}</strong>
        <input
          name="confirmation"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          className="rounded-lg border border-border bg-background px-3 py-3 text-base"
        />
      </label>
      <SubmitButton allowed={allowed} />
    </form>
  );
}
