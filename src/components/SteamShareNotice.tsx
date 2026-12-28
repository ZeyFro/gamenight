"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { confirmSteamShareNotice, getSteamShareNotice, refuseSteamShare } from "@/app/profil/steam-share-actions";
import { pathMatches } from "@/components/nav-links";
import { Button } from "@/components/ui/Button";

/** Après l'accueil d'un nouveau membre et la fenêtre des nouveautés : une seule fenêtre à la fois. */
const OPEN_DELAY_MS = 1200;

type Notice = NonNullable<Awaited<ReturnType<typeof getSteamShareNotice>>>;

/**
 * R06 : information montrée une fois, sur l'accueil et le profil seulement. `pending` : pas encore montrée. Le partage commence
 * quand la fenêtre est réellement à l'écran (onglet visible), jamais avant ; fermer ne le coupe pas, « Ne pas partager » oui.
 */
export function SteamShareNotice({ pending }: { pending: boolean }) {
  const pathname = usePathname();
  const allowed = pathname === "/" || pathMatches(pathname, "/profil");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();
  const content = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  const confirmed = useRef(false);

  useEffect(() => {
    if (!pending) { asked.current = false; return; }
    if (asked.current || !allowed) return;
    const timer = setInterval(() => {
      // Onglet caché, autre fenêtre ou saisie en cours : on attend, sans rien activer.
      if (document.visibilityState !== "visible") return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') || document.activeElement?.matches("input, textarea, select")) return;
      clearInterval(timer);
      asked.current = true;
      getSteamShareNotice().then(setNotice, (error) => console.error(error));
    }, OPEN_DELAY_MS);
    return () => clearInterval(timer);
  }, [pending, allowed]);

  const shown = Boolean(notice) && allowed;
  useEffect(() => {
    if (!shown) return;
    const confirm = () => {
      if (confirmed.current || document.visibilityState !== "visible") return;
      confirmed.current = true;
      // Échec : rien n'est partagé, on ne laisse pas à l'écran un message qui dirait le contraire.
      confirmSteamShareNotice().then((ok) => { if (!ok) setNotice(null); }, (error) => { console.error(error); setNotice(null); });
    };
    confirm();
    document.addEventListener("visibilitychange", confirm);
    return () => document.removeEventListener("visibilitychange", confirm);
  }, [shown]);

  if (!notice || !allowed) return null;

  const refuse = () => startTransition(async () => {
    if (!(await refuseSteamShare())) { setMessage("Ça n’a pas marché. Tu peux le faire depuis ton profil, onglet Jeux et rôles."); return; }
    toast.success("Ton activité Steam n’est pas partagée.");
    setNotice(null);
  });

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) setNotice(null); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm" />
        {/* Le focus va à la fenêtre : le titre est lu, et la touche Entrée n'active rien. */}
        <Dialog.Content
          ref={content}
          onOpenAutoFocus={(event) => { event.preventDefault(); content.current?.focus(); }}
          onInteractOutside={(event) => event.preventDefault()}
          className="fixed top-1/2 left-1/2 z-[111] max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border-2 border-accent/40 bg-surface p-6 text-foreground shadow-2xl focus:outline-none!"
        >
          <Dialog.Close aria-label="Fermer" className="absolute top-3 right-3 flex h-11 w-11 items-center justify-center rounded-full text-muted hover:text-foreground">✕</Dialog.Close>
          <Dialog.Title className="pr-10 text-xl font-bold">Ton activité Steam est partagée</Dialog.Title>
          <Dialog.Description className="mt-2 text-sm text-muted">C’est le réglage par défaut quand Steam est lié. Tu peux le refuser ici, ou le couper à tout moment dans ton profil, onglet Jeux et rôles.</Dialog.Description>
          <h3 className="mt-4 text-sm font-semibold">Ce qui est partagé</h3>
          <p className="mt-1 text-sm text-muted">
            GameNight lit chez Steam à quoi tu joues, ton temps de jeu, tes succès et ta bibliothèque. Les autres voient, sur la page Potes, {notice.nowPlaying ? "ton jeu en cours et ton dernier jeu lancé" : "ton dernier jeu lancé"}.
          </p>
          <h3 className="mt-4 text-sm font-semibold">À quoi ça sert</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-muted">
            <li>Savoir qui joue à quoi, avec une bibliothèque commune à jour.</li>
            {notice.xp && <li>Gagner de l’XP quand tu joues. Le temps joué avant ce partage ne compte pas.</li>}
            {notice.tower && <li>Valider certains défis Tower tout seuls.</li>}
          </ul>
          {!notice.isPublic && (
            <p className="mt-4 rounded-lg bg-warning/10 p-3 text-sm">
              Ton profil Steam est privé, ou pas encore vérifié : GameNight ne voit pas ton activité tant qu’il le reste.{" "}
              <a href={notice.privacyUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">Réglages de confidentialité Steam</a>.
            </p>
          )}
          <p role="status" className="mt-3 text-sm text-warning empty:mt-0">{message}</p>
          <div className="mt-4 flex flex-col gap-2">
            <Button variant="primary" className="min-h-11" disabled={busy} onClick={() => setNotice(null)}>J’ai compris</Button>
            <Button variant="secondary" className="min-h-11" disabled={busy} onClick={refuse}>Ne pas partager</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
