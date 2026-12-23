"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { ModeToggle } from "@/components/app/ModeToggle";
import { MotionToggle } from "@/components/app/MotionBackground";
import { MoreIcon } from "@/components/icons";
import type { Appearance } from "@/lib/appearance";
import { v6More, type V6Features, type V6Link } from "./v6-nav";

/**
 * « Plus » : absent de la maquette, mais il garde atteignable tout ce que la navigation actuelle propose (sous-pages, Guide, réglages,
 * mode clair ou sombre, animations). Dans l'en-tête sur téléphone, où la barre du bas n'a que cinq entrées ; au bas de la barre
 * latérale sur ordinateur. `main` : entrées principales sans place dans la barre du téléphone.
 */
export function V6More({ features, appearance, className, label = false, main = [], missionsReady = false, switcher }: {
  features: V6Features; appearance: Appearance; className: string; label?: boolean; main?: V6Link[]; missionsReady?: boolean; switcher?: ReactNode;
}) {
  const pathname = usePathname();
  const chest = missionsReady && main.some(({ href }) => href === "/missions");
  const link = (href: string, children: ReactNode) => <Dialog.Close asChild key={href}><Link href={href} className="gn-nav-link" aria-current={pathname === href ? "page" : undefined}>{children}</Link></Dialog.Close>;
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <button type="button" className={className} aria-label={label ? undefined : chest ? "Plus, un coffre à ouvrir" : "Plus"}><MoreIcon className="h-5 w-5 shrink-0" />{label && <span>Plus</span>}{chest && <i className="v6-dot" />}</button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm" />
        <Dialog.Content className="v6-more">
          <div className="v6-head"><Dialog.Title>Plus</Dialog.Title><Dialog.Close className="v6-icon" aria-label="Fermer">✕</Dialog.Close></div>
          <Dialog.Description className="sr-only">Autres pages et réglages d’affichage de GameNight.</Dialog.Description>
          {switcher}
          <nav aria-label="Plus de pages">
            {main.length > 0 && <div>{main.map(({ href, label: name, icon: Icon }) => link(href, <><Icon className="h-5 w-5 shrink-0" /><span>{name}</span>{href === "/missions" && chest && <i className="v6-dot"><span className="sr-only">Un coffre à ouvrir</span></i>}</>))}</div>}
            {v6More(features).map((group) => <div key={group.label}><p className="gn-eyebrow">{group.label}</p>{group.links.map(({ href, label: name }) => link(href, name))}</div>)}
          </nav>
          <div className="v6-row"><ModeToggle initial={appearance} /><MotionToggle className="gn-chip-button" /></div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
