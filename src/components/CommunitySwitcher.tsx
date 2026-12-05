"use client";

import Image from "next/image";
import { useId, useTransition, useState } from "react";
import { useRouter } from "next/navigation";
import { changeCommunityAction } from "@/app/serveurs/actions";
import type { PickableCommunity } from "@/lib/community-picker";

/**
 * Icône du serveur : soit l’image Discord, soit l’initiale du serveur, jamais les deux et jamais d’image cassée. Un
 * `iconHash` périmé (icône changée ou supprimée côté Discord) affichait l’icône cassée du navigateur (audit visuel du
 * 23/11/2026, A07) : à la moindre erreur de chargement, l’image est retirée du document et remplacée par l’initiale.
 * Aucun appel réseau supplémentaire côté serveur et aucune vérification d’URL au rendu.
 */
export function CommunityIcon({ src, name }: { src: string | null; name: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const initial = (name.trim().charAt(0) || "?").toUpperCase();
  const showImage = Boolean(src) && failedSrc !== src;
  // A07 : l’initiale reste dessinée sous l’image et celle-ci n’apparaît qu’une fois chargée ; sinon le navigateur
  // montrait son icône d’image cassée le temps du chargement (URL Discord périmée ou lente).
  const loaded = Boolean(src) && loadedSrc === src;
  return (
    <span className="gn-community-icon relative flex h-6 w-6 shrink-0 items-center justify-center" aria-hidden="true">
      <span data-testid="community-icon-fallback" className="absolute inset-0 flex items-center justify-center rounded-full bg-surface-hover text-xs font-bold text-foreground">{initial}</span>
      {showImage && src && (
        <Image
          src={src}
          alt=""
          width={24}
          height={24}
          unoptimized
          onLoad={() => setLoadedSrc(src)}
          onError={() => setFailedSrc(src)}
          className={`absolute inset-0 rounded-full transition-opacity ${loaded ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </span>
  );
}

export function CommunitySwitcher({ communities, currentId }: { communities: PickableCommunity[]; currentId: string | null }) {
  const id = useId();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  const current = communities.find((c) => c.id === currentId);
  const icon = current?.discordGuildId && current.iconHash
    ? `https://cdn.discordapp.com/icons/${current.discordGuildId}/${current.iconHash}.png?size=64` : null;
  return (
    <div className="gn-community-switcher">
      {current && <CommunityIcon src={icon} name={current.name} />}
      <label htmlFor={id} className="gn-eyebrow hidden xl:block">Serveur actuel</label>
      <select id={id} aria-label="Changer de serveur" title={current?.name}value={currentId ?? ""} disabled={pending || communities.length < 2}
        className="gn-server-select"
        onChange={(event) => {
          const communityId = event.target.value;
          setError("");
          startTransition(async () => {
            try {
              const accepted = await changeCommunityAction(communityId);
              if (!accepted) { setError("Ce serveur n’est plus accessible."); router.refresh(); return; }
              // Leave detail/form routes tied to the previous server; reload collective data.
              router.replace("/");
              router.refresh();
            } catch { setError("Le changement a échoué. Réessaie."); }
          });
        }}>
        {!currentId && <option value="">{communities.length ? "Choisir un serveur" : "Aucun serveur accessible"}</option>}
        {communities.map((c) => <option key={c.id} value={c.id} title={c.name}>{c.name}</option>)}
      </select>
      {pending && <span role="status" className="text-xs text-muted">Changement…</span>}
      {error && <span role="alert" className="text-xs text-danger">{error}</span>}
    </div>
  );
}
