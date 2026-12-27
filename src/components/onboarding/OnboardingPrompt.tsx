"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { OnboardingProgress } from "@/lib/onboarding";
import { isOnboardingSnoozed, onboardingSnoozeKey, snoozeValue } from "@/lib/onboarding-snooze";

export function OnboardingPrompt({ userId, progress }: { userId: string; progress: OnboardingProgress }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const needsSteam = !progress.steamLinked && !progress.steamSkipped;
  const incomplete = needsSteam || !progress.planningReady || !progress.guideCompleted;
  const workingOnSetup = path === "/bienvenue" || path === "/disponibilites" || path === "/serveurs" || path?.startsWith("/profil/parametres");
  // A15 (audit visuel du 23/11/2026) : plus de bouton flottant « Découvrir GameNight » sur l'accueil,
  // où il se superposait au contenu. L'écran de bienvenue automatique reste, et le bouton existe ailleurs.
  const onHome = path === "/" || path === "/accueil-v2";
  const key = onboardingSnoozeKey(userId);
  useEffect(() => {
    if (!incomplete || workingOnSetup) return;
    // Fermer ne valide jamais le profil : « Plus tard » masque l'écran 3 jours (stockage du navigateur, aucune donnée serveur) ; il revient ensuite tant que le profil est incomplet.
    let dismissed = false;
    try { dismissed = isOnboardingSnoozed(localStorage.getItem(key), Date.now()); } catch { /* stockage privé indisponible : garder le guide accessible */ }
    if (dismissed) return;
    const timer = setTimeout(() => setOpen(true), 0);
    return () => clearTimeout(timer);
  }, [key, incomplete, workingOnSetup]);
  function close() {
    try { localStorage.setItem(key, snoozeValue(Date.now())); } catch { /* aucun état serveur modifié */ }
    setOpen(false);
  }
  if (!incomplete || workingOnSetup) return null;
  return <>
    {/* Posé sur le contenu : fond PLEIN (le fond du bouton secondaire V6 est translucide, #1196). */}
    {!onHome && <Button size="sm" onClick={() => setOpen(true)} className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 z-40 min-h-11 bg-surface! max-w-[calc(100%-6rem)] shadow-lg lg:bottom-5 lg:left-[17rem] lg:min-h-0 lg:max-w-none">{needsSteam || !progress.planningReady ? "Compléter mon profil" : "Découvrir GameNight"}</Button>}
    <Dialog.Root open={open} onOpenChange={value => value ? setOpen(true) : close()}>
      <Dialog.Portal><Dialog.Overlay className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[111] max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border-2 border-accent/40 bg-surface p-6 shadow-2xl">
          <span className="text-4xl" aria-hidden>🎮</span><Dialog.Title className="mt-4 text-2xl font-bold">Bienvenue dans la partie !</Dialog.Title>
          <Dialog.Description className="mt-3 text-sm text-muted">Trouve une première partie avec le groupe. Tu pourras régler Steam et tes disponibilités ensuite.</Dialog.Description>
          <ul className="my-5 space-y-2 text-sm"><li>🎮 Lance une partie maintenant ou organise une soirée.</li><li>{needsSteam ? "○ Steam peut être lié après ta première partie." : "✓ Steam : réglage terminé."}</li><li>{progress.planningReady ? "✓ Tes disponibilités sont renseignées." : "○ Ton planning peut être renseigné après ta première partie."}</li><li>✨ Le guide pas à pas reste accessible depuis les autres pages.</li></ul>
          <div className="flex flex-col gap-3"><ButtonLink variant="primary" href="/jouer-maintenant" onClick={close}>Trouver une partie maintenant</ButtonLink><ButtonLink href="/sessions" onClick={close}>Organiser une soirée</ButtonLink><ButtonLink variant="secondary" href="/bienvenue" onClick={close}>Configurer mon profil plus tard</ButtonLink>{needsSteam && <a onClick={close} href="/api/steam/link" className="rounded-lg border border-border px-4 py-3 text-center text-sm font-semibold">Lier Steam après ma première partie</a>}{!progress.planningReady && <ButtonLink href="/disponibilites" onClick={close}>Renseigner mes disponibilités plus tard</ButtonLink>}<Link href="/bien-demarrer" onClick={close} className="text-center text-sm text-muted underline">Voir le guide « Bien démarrer »</Link><Button variant="ghost" onClick={close}>Plus tard — garder mes étapes à terminer</Button></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  </>;
}
