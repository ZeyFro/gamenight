"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import "./v6-nouveautes.css";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { BagIcon, CardsIcon, DiceIcon, SlidersIcon, TargetIcon, TrophyIcon, UserIcon, UsersIcon } from "@/components/icons";
import { pathMatches } from "@/components/nav-links";
import { Button } from "@/components/ui/Button";
import { canRememberAppUpdate, isAppUpdateUnseen, markAppUpdateSeen, subscribeAppUpdateSeen } from "@/lib/app-updates-seen";
import type { AppUpdateCard, AppUpdatesProps, AppUpdateView } from "@/lib/app-updates";

const Hammer = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d="m13 9-8.3 8.3a1.8 1.8 0 0 0 2.5 2.5L15.5 11.5M10.5 6.5 14 3l7 7-3.5 3.5Z" /></svg>;
const Bulb = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d="M9 17c0-2-3-3.6-3-7.5a6 6 0 0 1 12 0c0 3.9-3 5.5-3 7.5ZM9.5 21h5" /></svg>;
export const NewsIcon = ({ className }: { className?: string }) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}><path d="M11 4c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7ZM19 16v5M16.5 18.5h5" /></svg>;
const ICONS = { apparence: SlidersIcon, cartes: CardsIcon, atelier: Hammer, missions: TargetIcon, boutique: BagIcon, profil: UserIcon, pass: TrophyIcon, idees: Bulb, jeux: DiceIcon, potes: UsersIcon };

/** Laisse la page s'installer, et l'accueil d'un nouveau membre s'ouvrir d'abord. */
const OPEN_DELAY_MS = 700;
/** Mise en route du compte et Activity Discord : la fenêtre attend la page suivante. */
const QUIET_ROUTES = ["/bienvenue", "/bien-demarrer", "/serveurs", "/disponibilites", "/profil/parametres", "/discord"];

/** Une autre fenêtre est ouverte (accueil, ouverture de booster, confirmation…) ou une saisie est en cours. */
function isBusy(): boolean {
  return document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') !== null
    || Boolean(document.activeElement?.matches("input, textarea, select, [contenteditable]"));
}

/** `null` : interrupteur éteint, aucune entrée ne s'affiche. */
const UpdatesContext = createContext<{ unseen: boolean; show: () => void } | null>(null);
export const useAppUpdates = () => useContext(UpdatesContext);

/** Fenêtre « Les nouveautés » (V01), autour du cadre : elle s'ouvre seule une fois par mise à jour, puis depuis « Plus » et l'accueil. */
export function V6Updates({ updates, newcomer, children }: AppUpdatesProps & { children: ReactNode }) {
  const pathname = usePathname();
  const { publishedAt } = updates[0];
  const [opened, setOpened] = useState<"auto" | "asked" | null>(null);
  const unseen = useSyncExternalStore(subscribeAppUpdateSeen, () => !newcomer && isAppUpdateUnseen(publishedAt), () => false);
  useEffect(() => {
    if (!unseen || QUIET_ROUTES.some((route) => pathMatches(pathname, route))) return;
    const timer = setTimeout(() => { if (!isBusy() && canRememberAppUpdate()) setOpened("auto"); }, OPEN_DELAY_MS);
    return () => clearTimeout(timer);
  }, [unseen, pathname, publishedAt]);
  const show = useCallback(() => setOpened("asked"), []);
  const context = useMemo(() => ({ unseen, show }), [unseen, show]);
  // Fermée dans un autre onglet, la fenêtre ouverte toute seule se ferme ici aussi.
  const open = opened === "asked" || (opened === "auto" && unseen);
  return (
    <UpdatesContext.Provider value={context}>
      {children}
      <Dialog.Root open={open} onOpenChange={(next) => { if (next) return; markAppUpdateSeen(publishedAt); setOpened(null); }}>
        <Window updates={updates} />
      </Dialog.Root>
    </UpdatesContext.Provider>
  );
}

function Window({ updates: [latest, ...earlier] }: { updates: AppUpdateView[] }) {
  const content = useRef<HTMLDivElement>(null);
  const origin = useRef<Element | null>(null);
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="v6-updates-veil fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
      {/* Le focus va à la fenêtre, pas à la croix : le titre est lu, et rien n'est entouré à l'ouverture. Sans bouton d'ouverture propre, Radix ne sait pas où le rendre. */}
      <Dialog.Content
        ref={content}
        className="v6-updates"
        onOpenAutoFocus={(event) => { event.preventDefault(); origin.current = document.activeElement; content.current?.focus(); }}
        onCloseAutoFocus={(event) => { event.preventDefault(); if (origin.current instanceof HTMLElement) origin.current.focus(); }}
      >
        <header className="v6-updates-head">
          <Dialog.Title className="gn-kicker">Les nouveautés</Dialog.Title>
          <h3>{latest.title}</h3>
          <Dialog.Description>{latest.intro}</Dialog.Description>
          <UpdateDate update={latest} />
          <Dialog.Close className="v6-icon" aria-label="Fermer">✕</Dialog.Close>
        </header>
        <div className="v6-updates-body">
          <Cards cards={latest.cards} />
          {earlier.map((update) => (
            <section key={update.id} aria-labelledby={`maj-${update.id}`}>
              <div className="v6-updates-earlier"><h3 id={`maj-${update.id}`}>{update.title}</h3><UpdateDate update={update} /></div>
              <Cards cards={update.cards} />
            </section>
          ))}
        </div>
        <footer className="v6-updates-foot"><p>À retrouver quand tu veux dans « Plus ».</p><Dialog.Close asChild><Button variant="primary">C’est noté</Button></Dialog.Close></footer>
      </Dialog.Content>
    </Dialog.Portal>
  );
}

const UpdateDate = ({ update }: { update: AppUpdateView }) => <time className="v6-updates-date" dateTime={update.day}>{update.dateLabel}</time>;

function Cards({ cards }: { cards: AppUpdateCard[] }) {
  return (
    <ul className="v6-updates-cards">
      {cards.map(({ title, text, href, icon }) => {
        const Icon = ICONS[icon];
        return (
          <li key={href}>
            <Dialog.Close asChild>
              <Link href={href} prefetch={false}><span className="v6-updates-icon"><Icon className="h-6 w-6" /></span><span><b>{title}</b><small>{text}</small></span><span className="v6-go" aria-hidden="true">→</span></Link>
            </Dialog.Close>
          </li>
        );
      })}
    </ul>
  );
}

/** Entrée du bloc d'activité de l'accueil. Éteint : rien. */
export function V6UpdatesLink() {
  const updates = useAppUpdates();
  return updates && <button type="button" className="v6-link v6-updates-link" onClick={updates.show}>Nouveautés de l’app</button>;
}
