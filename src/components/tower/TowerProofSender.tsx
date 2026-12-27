"use client";

import { useActionState } from "react";
import Image from "next/image";
import { addTowerProofImageAction, removeTowerProofImageAction, sendTowerProofAction, type TowerProofFormState } from "@/app/tower/actions";
import { TOWER_PROOF_IMAGE_MAX_COUNT, TOWER_PROOF_TEXT_MAX_LENGTH } from "@/lib/tower-proof-limits";

const idle: TowerProofFormState = { status: "IDLE" };
const bigButton = "min-h-12 rounded-xl bg-accent px-5 text-base font-semibold text-accent-foreground disabled:opacity-60";

/** Étape 3 du parcours : « Envoyer ma preuve ». Jusqu'à 3 images (une par ajout), un texte court facultatif, un gros bouton. */
export function TowerProofSender({ communityId, attemptId, images }: { communityId: string; attemptId: string; images: { path: string }[] }) {
  const [addState, addAction, adding] = useActionState(addTowerProofImageAction, idle);
  const [sendState, sendAction, sending] = useActionState(sendTowerProofAction, idle);
  const full = images.length >= TOWER_PROOF_IMAGE_MAX_COUNT;
  return <div className="flex min-w-0 flex-col gap-3 rounded-xl border border-accent/30 p-4" data-step="envoyer-ma-preuve">
    <h3 className="text-lg font-semibold text-foreground">Étape 3 · Envoyer ma preuve</h3>
    <p className="text-sm text-muted">Ajoute jusqu’à {TOWER_PROOF_IMAGE_MAX_COUNT} images (3 Mo chacune), puis envoie. Le bot ouvre le vote sur Discord.</p>
    {images.length > 0 && <ul className="grid grid-cols-3 gap-2" aria-label="Images de ta preuve">
      {images.map((image, index) => <li key={image.path} className="flex min-w-0 flex-col gap-1">
        <Image src={`/api/tower/proof-image/${communityId}/${attemptId}/${index}`} alt={`Image ${index + 1} de ta preuve`} width={240} height={160} unoptimized
          className="h-24 w-full rounded-lg object-cover" />
        <form action={removeTowerProofImageAction}>
          <input type="hidden" name="attemptId" value={attemptId} />
          <input type="hidden" name="path" value={image.path} />
          <button type="submit" className="min-h-11 w-full rounded-lg border border-border text-xs font-medium text-foreground">Retirer</button>
        </form>
      </li>)}
    </ul>}
    <form action={addAction} className="flex min-w-0 flex-col gap-2">
      <input type="hidden" name="attemptId" value={attemptId} />
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-foreground">
        {full ? "3 images ajoutées : retire-en une pour en changer." : "Ajouter une image"}
        <input type="file" name="image" accept="image/jpeg,image/png,image/webp,image/gif" disabled={full || adding} required={!full}
          className="min-h-11 w-full min-w-0 text-sm text-muted file:mr-3 file:rounded-lg file:border-0 file:bg-surface-hover file:px-3 file:py-2" />
      </label>
      {!full && <button type="submit" disabled={adding} className="min-h-11 self-start rounded-xl border-2 border-border px-4 text-sm font-semibold text-foreground disabled:opacity-60">
        {adding ? "Envoi de l’image…" : "Ajouter l’image"}
      </button>}
      {addState.status === "ERROR" && addState.message && <p role="alert" className="text-sm text-destructive">{addState.message}</p>}
    </form>
    <form action={sendAction} className="flex min-w-0 flex-col gap-3">
      <input type="hidden" name="attemptId" value={attemptId} />
      <label className="flex min-w-0 flex-col gap-1 text-sm font-medium text-foreground">
        Un mot pour les votants (facultatif)
        <textarea name="proofText" maxLength={TOWER_PROOF_TEXT_MAX_LENGTH} rows={2} className="rounded-lg border border-border bg-surface p-2 text-sm" />
      </label>
      <label className="flex items-start gap-2 text-sm text-muted">
        <input type="checkbox" name="publicationConsent" className="mt-1 h-4 w-4" />
        <span>J’accepte que ma réussite soit annoncée publiquement sur Discord.</span>
      </label>
      <button type="submit" disabled={sending || images.length === 0} className={bigButton}>{sending ? "Envoi…" : "Envoyer ma preuve"}</button>
      {images.length === 0 && <p className="text-xs text-muted">Ajoute au moins une image pour pouvoir envoyer.</p>}
      {sendState.message && <p role={sendState.status === "ERROR" ? "alert" : "status"} className="text-sm text-foreground">{sendState.message}</p>}
    </form>
  </div>;
}
