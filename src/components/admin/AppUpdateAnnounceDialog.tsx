"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useActionState } from "react";
import { announceAppUpdateAction } from "@/app/admin/nouveautes/actions";
import { Button } from "@/components/ui/Button";
import type { AppUpdateAnnounceCode } from "@/lib/app-update-announce";

const REFUSALS: Partial<Record<AppUpdateAnnounceCode, string>> = {
  already: "Cette mise à jour est déjà annoncée sur ce serveur.",
  disabled: "L’annonce est éteinte.",
  bot_off: "Le bot Discord est éteint.",
  no_origin: "L’adresse de l’app est inconnue : rien n’a été envoyé.",
  nothing: "Il n’y a plus rien à annoncer.",
  invalid: "Demande invalide.",
  changed: "Le message a changé depuis l’aperçu. Ferme, relis-le, puis recommence.",
  unavailable: "Ce serveur n’est plus actif.",
  no_channel: "Le salon des soirées n’est pas réglé.",
  rate: "Trop de demandes, réessaie dans une minute.",
};

/** Bouton puis confirmation. Une fois l'annonce enfilée, la page relue remplace ce bouton par son statut. */
export function AppUpdateAnnounceDialog({ communityId, serverName, fingerprint }: { communityId: string; serverName: string; fingerprint: string }) {
  const [code, action, pending] = useActionState(announceAppUpdateAction, null);
  const refusal = code && REFUSALS[code];
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button type="button" variant="primary" className="min-h-11" aria-label={`Annoncer sur ${serverName}`}>Annoncer</Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border-t border-border bg-surface p-4 sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:p-6">
          <Dialog.Title className="text-lg font-semibold text-foreground">Annoncer sur {serverName} ?</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted">
            Le message de l’aperçu part dans le salon des soirées, sans mentionner personne. Une seule annonce est possible pour cette mise à jour.
          </Dialog.Description>
          {refusal && !pending ? <p role="alert" className="mt-3 text-sm font-medium text-destructive">{refusal}</p> : null}
          <form action={action} className="mt-4 flex gap-3">
            <input type="hidden" name="communityId" value={communityId} />
            <input type="hidden" name="fingerprint" value={fingerprint} />
            <Dialog.Close asChild><Button type="button" variant="secondary" className="min-h-11 flex-1">Annuler</Button></Dialog.Close>
            <Button type="submit" variant="primary" className="min-h-11 flex-1" disabled={pending}>{pending ? "Envoi…" : "Oui, annoncer"}</Button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
