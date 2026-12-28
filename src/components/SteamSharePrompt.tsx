"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { claimSteamSharePrompt, recheckSteamPublic, refuseSteamShare } from "@/app/profil/steam-share-actions";
import { pathMatches } from "@/components/nav-links";
import { Button } from "@/components/ui/Button";

/** Après l'accueil d'un nouveau membre et la fenêtre des nouveautés : une seule fenêtre à la fois. */
const OPEN_DELAY_MS = 1200;
/** Seulement sur l'accueil et le profil (où mène la liaison Steam) : jamais au milieu d'une action. */
const isPromptRoute = (pathname: string) => pathname === "/" || pathMatches(pathname, "/profil");
const RECHECK_MESSAGES = {
  private: "Toujours privé. Steam peut mettre quelques minutes à appliquer le changement.",
  unavailable: "Steam ne répond pas pour le moment. Réessaie plus tard, ou depuis ton profil.",
  limited: "Trop d’essais d’affilée : attends une minute.",
};

type Offer = NonNullable<Awaited<ReturnType<typeof claimSteamSharePrompt>>>;

/** R06. `pending` : partage pas encore annoncé (souvent déjà allumé d'office par la tâche Steam). Fermer la fenêtre le laisse actif. */
export function SteamSharePrompt({ pending }: { pending: boolean }) {
  const pathname = usePathname();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();
  const content = useRef<HTMLDivElement>(null);
  const claimed = useRef(false);

  useEffect(() => {
    if (!pending) { claimed.current = false; return; }
    if (claimed.current || !isPromptRoute(pathname)) return;
    const timer = setInterval(() => {
      // Onglet caché : le message ne serait pas vu, rien ne doit s'allumer.
      if (document.visibilityState !== "visible") return;
      // Une autre fenêtre ou une saisie en cours : on attend qu'elle se libère, sans rien consommer.
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') || document.activeElement?.matches("input, textarea, select")) return;
      clearInterval(timer);
      claimed.current = true;
      claimSteamSharePrompt().then(setOffer, (error) => console.error(error));
    }, OPEN_DELAY_MS);
    return () => clearInterval(timer);
  }, [pending, pathname]);

  if (!offer) return null;

  const refuse = () => startTransition(async () => {
    if (!(await refuseSteamShare())) { setMessage("Ça n’a pas marché. Tu peux le faire depuis ton profil, onglet Jeux et rôles."); return; }
    toast.success("Ton activité Steam n’est plus partagée.");
    setOffer(null);
  });
  const recheck = () => startTransition(async () => {
    setMessage("");
    const result = await recheckSteamPublic();
    if (result === "public") setOffer({ ...offer, isPublic: true });
    else setMessage(RECHECK_MESSAGES[result]);
  });

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) setOffer(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm" />
        {/* Le focus va à la fenêtre : le titre est lu, et la touche Entrée n'active rien. */}
        <Dialog.Content
          ref={content}
          onOpenAutoFocus={(event) => { event.preventDefault(); content.current?.focus(); }}
          className="fixed top-1/2 left-1/2 z-[111] max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border-2 border-accent/40 bg-surface p-6 text-foreground shadow-2xl focus:outline-none!"
        >
          <Dialog.Close aria-label="Fermer" className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full text-muted hover:text-foreground">✕</Dialog.Close>
          <Dialog.Title className="pr-10 text-xl font-bold">Ton activité Steam est partagée</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted">C’est activé d’office avec Steam. Tu ne veux pas ? Un clic sur « Ne pas partager » suffit, maintenant ou plus tard dans ton profil, onglet Jeux et rôles.</Dialog.Description>
          {(offer.xp || offer.tower) && (
            <>
              <h3 className="mt-4 text-sm font-semibold">Ce que ça te rapporte</h3>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
                {offer.xp && <li>De l’XP quand tu joues.</li>}
                {offer.tower && <li>Certains défis Tower validés tout seuls.</li>}
              </ul>
            </>
          )}
          <h3 className="mt-4 text-sm font-semibold">Ce que les autres voient</h3>
          <p className="mt-1 text-sm text-muted">
            À quoi tu joues, sur la page Potes : {offer.nowPlaying ? "ton jeu en cours et ton dernier jeu lancé" : "ton dernier jeu lancé"}.
          </p>
          {!offer.isPublic && (
            <div className="mt-4 rounded-lg bg-warning/10 p-3 text-sm">
              <p className="font-semibold">Ton profil Steam est privé, ou pas encore vérifié.</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                <li><a href={offer.privacyUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Ouvre tes réglages de confidentialité Steam</a>.</li>
                <li>Mets « Mon profil » et « Détails des jeux » sur « Public ».</li>
                <li>Reviens ici et vérifie.</li>
              </ol>
            </div>
          )}
          <p role="status" className="mt-3 text-sm text-warning empty:mt-0">{message}</p>
          <div className="mt-4 flex flex-col gap-2">
            {offer.isPublic
              ? <Button variant="primary" className="min-h-11" disabled={busy} onClick={() => setOffer(null)}>D’accord</Button>
              : <Button variant="primary" className="min-h-11" disabled={busy} onClick={recheck}>C’est fait, vérifier</Button>}
            <Button variant="secondary" className="min-h-11" disabled={busy} onClick={refuse}>Ne pas partager</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
