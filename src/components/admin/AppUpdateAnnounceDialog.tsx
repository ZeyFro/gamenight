"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useActionState, useState, type ReactNode } from "react";
import { announceAppUpdateAction, retryAppUpdateAction } from "@/app/admin/nouveautes/actions";
import { DiscordEmbedPreview } from "@/components/admin/DiscordEmbedPreview";
import { Button } from "@/components/ui/Button";
import type { AppUpdateAnnounceCode, AppUpdateMessage } from "@/lib/app-update-announce";

const REFUSALS: Partial<Record<AppUpdateAnnounceCode, string>> = {
  already: "Cette mise à jour est déjà annoncée sur ce serveur.",
  not_failed: "Cette annonce n’est plus en échec.",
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

interface ConfirmProps {
  action: (previous: AppUpdateAnnounceCode | null, formData: FormData) => Promise<AppUpdateAnnounceCode>;
  fields: Record<string, string>;
  confirmLabel: string;
}

/** Monté à l'ouverture, démonté à la fermeture : les champs restent ceux que l'admin a relus, même si la page se rafraîchit derrière. */
function ConfirmForm({ action, fields, confirmLabel }: ConfirmProps) {
  const [frozen] = useState(fields);
  const [code, submit, pending] = useActionState(action, null);
  const refusal = code && REFUSALS[code];
  const closeOnly = code === "changed";
  return <>
    {refusal && !pending ? <p role="alert" className="mt-3 text-sm font-medium text-destructive">{refusal}</p> : null}
    <form action={submit} className="mt-4 flex gap-3">
      {Object.entries(frozen).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      <Dialog.Close asChild><Button type="button" variant="secondary" className="min-h-11 flex-1">{closeOnly ? "Fermer" : "Annuler"}</Button></Dialog.Close>
      {closeOnly ? null : <Button type="submit" variant="primary" className="min-h-11 flex-1" disabled={pending}>{pending ? "Envoi…" : confirmLabel}</Button>}
    </form>
  </>;
}

/** Bouton puis confirmation. Une fois la livraison enfilée, la page relue remplace le bouton par son statut. */
function ConfirmDialog({ trigger, title, description, children, ...form }: ConfirmProps & { trigger: ReactNode; title: string; description: string; children?: ReactNode }) {
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/70" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 max-h-[90dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-surface p-4 sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-md sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl sm:border sm:p-6">
          <Dialog.Title className="text-lg font-semibold text-foreground">{title}</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted">{description}</Dialog.Description>
          {children}
          <ConfirmForm {...form} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function AppUpdateAnnounceDialog({ communityId, serverName, fingerprint }: { communityId: string; serverName: string; fingerprint: string }) {
  return <ConfirmDialog
    trigger={<Button type="button" variant="primary" className="min-h-11" aria-label={`Annoncer sur ${serverName}`}>Annoncer</Button>}
    title={`Annoncer sur ${serverName} ?`}
    description="Le message de l’aperçu part dans le salon des soirées, sans mentionner personne. Une seule annonce est possible pour cette mise à jour."
    action={announceAppUpdateAction} fields={{ communityId, fingerprint }} confirmLabel="Oui, annoncer"
  />;
}

/** Relance d'un envoi en échec : le message d'origine, relu ici, pas l'aperçu du jour. */
export function AppUpdateRetryDialog({ communityId, serverName, deliveryId, message }: { communityId: string; serverName: string; deliveryId: string; message: AppUpdateMessage }) {
  return <ConfirmDialog
    trigger={<Button type="button" variant="secondary" className="min-h-11" aria-label={`Réessayer sur ${serverName}`}>Réessayer</Button>}
    title={`Réessayer sur ${serverName} ?`}
    description="Vérifie d’abord que ce message n’est pas déjà dans le salon des soirées. Il repart tel quel, sans mentionner personne."
    action={retryAppUpdateAction} fields={{ communityId, deliveryId }} confirmLabel="Oui, réessayer"
  ><div className="mt-4"><DiscordEmbedPreview embed={message} /></div></ConfirmDialog>;
}
