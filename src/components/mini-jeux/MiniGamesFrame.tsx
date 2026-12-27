import Link from "next/link";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/PageHeader";
import { isV6Enabled } from "@/lib/v6";

/** Cadre commun des pages de mini-jeux, en V6 comme sans. `back` : retour vers la liste des jeux. */
export function MiniGamesFrame({ title, back, children }: { title: string; back?: boolean; children: ReactNode }) {
  const link = back && (
    <Link href="/mini-jeux" className="inline-flex min-h-11 items-center gap-2 self-start text-sm font-medium text-accent hover:underline"><span aria-hidden="true">←</span> Tous les mini-jeux</Link>
  );
  if (isV6Enabled()) {
    return <div className="v6-page"><header className="v6-title"><h1>{title}</h1></header>{link}{children}</div>;
  }
  return <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10"><PageHeader title={title} />{link}{children}</div>;
}
