"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { PLUS_ICON, featureLinks, isNavLinkActive, pathMatches, plusLinks, visibleNavLinks, type NavFeatures } from "@/components/nav-links";
import { LinkPending } from "@/components/ui/LinkPending";
import { WhatsNewBadge } from "@/components/app/WhatsNewBadge";

/**
 * Barre de navigation mobile : cinq entrées (quatre sans l'interrupteur Tower)
 * et un bouton « Plus » qui ouvre une feuille. L'état actif est signalé par
 * trois signaux (barre d'accent en haut, couleur, `aria-current`) : la couleur
 * seule ne suffit pas à distinguer la page courante (WCAG 1.4.1).
 */
export function BottomNav({ towerLink = false, features = {}, whatsNewLatestAt = null }: { towerLink?: boolean; features?: NavFeatures; whatsNewLatestAt?: string | null }) {
  const pathname = usePathname();
  const links = visibleNavLinks(towerLink);
  const moreLinks = [...featureLinks(features), ...plusLinks(features.boosters)];
  const sectionActive = links.some((link) => isNavLinkActive(pathname, link));
  // « Plus » n'est actif que sur ses propres pages (Guide, Soutiens, Classement des jeux), jamais sur celles d'une section.
  const plusActive = !sectionActive && moreLinks.some(({ href }) => pathMatches(pathname, href));
  const cell = "relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] leading-tight font-medium transition-colors";
  const bar = <span aria-hidden="true" className="absolute inset-x-3 top-0 h-0.5 rounded-full bg-accent" />;
  const PlusIcon = PLUS_ICON;

  return (
    <nav
      aria-label="Navigation principale"
      className="gn-bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 backdrop-blur-sm lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className={towerLink ? "grid grid-cols-6" : "grid grid-cols-5"}>
        {links.map((link) => {
          const { href, label, shortLabel, icon: Icon } = link;
          const active = isNavLinkActive(pathname, link);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`${cell} ${active ? "text-accent" : "text-muted"}`}
            >
              {active && bar}
              <LinkPending />
              {href === "/" && <WhatsNewBadge latestAt={whatsNewLatestAt} />}
              <Icon className="h-5 w-5 shrink-0" />
              <span data-nav-label className="max-w-full text-center">
                {shortLabel}
                {/* Le nom accessible annonce le libellé complet, sans jamais
                    remplacer le texte visible (WCAG 2.5.3). */}
                {shortLabel !== label && <span className="sr-only">{`, ${label}`}</span>}
              </span>
            </Link>
          );
        })}
        <Dialog.Root>
          <Dialog.Trigger asChild>
            <button type="button" aria-haspopup="dialog" className={`${cell} ${plusActive ? "text-accent" : "text-muted"}`}>
              {plusActive && bar}
              <PlusIcon className="h-5 w-5 shrink-0" />
              <span data-nav-label className="max-w-full text-center">Plus</span>
            </button>
          </Dialog.Trigger>
          <Dialog.Portal>
            <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
            <Dialog.Content
              className="fixed inset-x-0 bottom-0 z-50 max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-border bg-background p-4 shadow-2xl"
              style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
            >
              <Dialog.Title className="mb-2 text-sm font-semibold">Plus</Dialog.Title>
              <Dialog.Description className="sr-only">Autres pages de GameNight.</Dialog.Description>
              <nav aria-label="Plus de pages">
                {moreLinks.map(({ href, label, icon: Icon }) => (
                  <Dialog.Close asChild key={href}>
                    <Link
                      href={href}
                      aria-current={pathMatches(pathname, href) && !sectionActive ? "page" : undefined}
                      className="gn-nav-link min-h-[48px]"
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      <span>{label}</span>
                    </Link>
                  </Dialog.Close>
                ))}
              </nav>
            </Dialog.Content>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </nav>
  );
}
