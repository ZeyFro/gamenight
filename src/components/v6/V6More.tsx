"use client";

import { useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { ModeToggle } from "@/components/app/ModeToggle";
import { MotionToggle } from "@/components/app/MotionBackground";
import { MoreIcon } from "@/components/icons";
import type { Appearance } from "@/lib/appearance";
import { NewsIcon, useAppUpdates } from "./V6Updates";
import { v6More, type V6Features, type V6Link } from "./v6-nav";

/**
 * « Plus » garde atteignable tout ce que la navigation actuelle propose (sous-pages, Guide, réglages, apparence, serveur, animations) :
 * dernière entrée de la barre du téléphone, bas de la barre latérale sur ordinateur. `main` : entrées principales sans place dans la barre du téléphone.
 */
export function V6More({ features, appearance, className, active = false, main = [], current, missionsReady = false, switcher }: {
  features: V6Features; appearance: Appearance; className: string; active?: boolean; main?: V6Link[]; current?: string; missionsReady?: boolean; switcher?: ReactNode;
}) {
  const pathname = usePathname();
  const updates = useAppUpdates();
  const openUpdates = useRef(false);
  const chest = missionsReady && main.some(({ href }) => href === "/missions");
  // Un gros bouton reste allumé sur les onglets de sa page (`current`).
  const link = (href: string, children: ReactNode) => <Dialog.Close asChild key={href}><Link href={href} className="gn-nav-link" aria-current={pathname === href ? "page" : current === href ? "true" : undefined}>{children}</Link></Dialog.Close>;
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className={className} data-active={active || undefined}><MoreIcon className="h-5 w-5 shrink-0" /><span>Plus{active && <span className="sr-only">, section actuelle</span>}</span>{(chest || updates?.unseen) && <i className="v6-dot"><span className="sr-only">{[chest && "Un coffre à ouvrir", updates?.unseen && "Des nouveautés à lire"].filter(Boolean).join(", ")}</span></i>}</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        {/* « Les nouveautés » s'ouvre une fois « Plus » fermé et le focus rendu à son bouton : c'est là qu'il reviendra ensuite. */}
        <Dialog.Content className="v6-more" onCloseAutoFocus={() => { if (!openUpdates.current) return; openUpdates.current = false; updates?.show(); }}>
          <div className="v6-head"><Dialog.Title>Plus</Dialog.Title><Dialog.Close className="v6-icon" aria-label="Fermer">✕</Dialog.Close></div>
          <Dialog.Description className="sr-only">Autres pages et réglages d’affichage de GameNight.</Dialog.Description>
          {switcher}
          {main.length > 0 && <nav aria-label="Pages principales" className="v6-more-main">{main.map(({ href, label: name, icon: Icon }) => link(href, <><Icon className="h-5 w-5 shrink-0" /><span>{name}</span>{href === "/missions" && chest && <i className="v6-dot"><span className="sr-only">Un coffre à ouvrir</span></i>}</>))}</nav>}
          {updates && <Dialog.Close className="gn-nav-link v6-updates-entry" onClick={() => { openUpdates.current = true; }}><NewsIcon className="h-5 w-5 shrink-0" /><span>Les nouveautés</span>{updates.unseen && <i className="v6-dot"><span className="sr-only">À lire</span></i>}</Dialog.Close>}
          <nav aria-label="Plus de pages">
            {v6More(features).map((group) => <div key={group.label}><p className="gn-eyebrow">{group.label}</p>{group.links.map(({ href, label: name }) => link(href, name))}</div>)}
          </nav>
          <div className="v6-row"><ModeToggle initial={appearance} /><MotionToggle className="gn-chip-button" /></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
