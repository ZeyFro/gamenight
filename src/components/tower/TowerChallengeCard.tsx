import type { ReactNode } from "react";
import Image from "next/image";
import {
  splitTowerChallengeGameTitle,
  towerChallengeDeadlineLabel,
  towerChallengeProofCodeLabel,
  towerChallengeProofMethodLabel,
  towerChallengeRewardLabel,
} from "@/lib/tower-challenge-presentation";

export type TowerChallengeCardGame = { name: string; coverUrl?: string | null };

export type TowerChallengeCardProps = {
  title: string;
  instructions: string;
  rewardFloors: number;
  expiresAt: Date;
  statusLabel: string;
  expired: boolean;
  /** `measureKind` de la tentative : présent = validation Steam automatique, jamais de dépôt manuel. */
  measureKind?: string | null;
  proofCode?: string | null;
  /** Jeu lié au défi (§ moteur d'attribution, PR séparée). `null`/absent = défi sans jeu (ancien catalogue) : icône générique, pas de crash. */
  game?: TowerChallengeCardGame | null;
  /** Contenu additionnel déjà géré ailleurs (règle « preuve antérieure acceptée », remplacement, etc.), affiché sans dupliquer la mécanique. */
  extra?: ReactNode;
  /** Lien vers le salon des preuves Discord, pour le bouton d'action principal des défis manuels. */
  proofChannelHref?: string | null;
};

/** Icône générique : jamais de case vide quand le jeu, ou sa jaquette, est inconnu. */
function GameCover({ game }: { game?: TowerChallengeCardGame | null }) {
  if (game?.coverUrl) {
    return <Image src={game.coverUrl} alt="" width={56} height={56} unoptimized className="h-14 w-14 shrink-0 rounded-lg object-cover" />;
  }
  return (
    <div aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-surface-hover text-2xl">
      🎮
    </div>
  );
}

/**
 * Carte de présentation d'un défi The Tower (solo ou d'équipe), déjà attribué.
 * Ordre fixe demandé par Maxime : jaquette/icône, jeu, titre, objectif, preuve,
 * récompense, échéance, un seul bouton d'action — sans aucun identifiant technique.
 */
export function TowerChallengeCard({
  title, instructions, rewardFloors, expiresAt, statusLabel, expired,
  measureKind, proofCode, game, extra, proofChannelHref,
}: TowerChallengeCardProps) {
  const parsed = splitTowerChallengeGameTitle(title);
  const gameName = game?.name ?? parsed.gameName;
  const displayTitle = parsed.gameName ? parsed.title : title;
  const proofCodeLabel = towerChallengeProofCodeLabel(proofCode);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="flex min-w-0 items-start gap-3">
        <GameCover game={game ?? (gameName ? { name: gameName } : null)} />
        <div className="min-w-0 flex-1">
          {gameName && <p className="truncate text-sm font-medium text-accent">🎮 Lance : {gameName}</p>}
          <h2 className="min-w-0 break-words text-xl font-semibold text-foreground">{displayTitle}</h2>
          <p className="text-sm text-muted">{statusLabel}</p>
        </div>
      </div>
      <p className="min-w-0 break-words text-sm text-foreground">Objectif : {instructions}</p>
      {!expired && <p className="min-w-0 break-words text-sm text-muted">
        Comment le prouver : {towerChallengeProofMethodLabel(measureKind)}
      </p>}
      {!expired && proofCodeLabel && <p className="min-w-0 break-words text-xs text-muted">{proofCodeLabel}</p>}
      {extra}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium text-foreground">{towerChallengeRewardLabel(rewardFloors)}</p>
        <p className="text-xs text-muted">{expired
          ? "Expiré le " + new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" }).format(expiresAt)
          : "Échéance : " + towerChallengeDeadlineLabel(expiresAt)}</p>
      </div>
      {!expired && (measureKind
        ? <p className="min-w-0 self-start rounded-xl border border-border px-4 py-2 text-sm font-semibold text-muted">Vérifié automatiquement par Steam</p>
        : proofChannelHref && <a href={proofChannelHref} target="_blank" rel="noreferrer"
            className="min-h-11 self-start truncate rounded-xl bg-accent px-4 py-2 text-sm font-semibold text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            Je l’ai fait : envoyer ma preuve
          </a>)}
    </div>
  );
}
