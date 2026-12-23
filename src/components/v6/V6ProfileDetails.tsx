import type { ReactNode } from "react";
import type { Session, SuperlativeAward, SuperlativeCategory, XpBet, XpEvent } from "@prisma/client";
import Link from "next/link";
import { BoosterBadge } from "@/components/BoosterBadge";
import { CopyProfileLinkButton } from "@/components/CopyProfileLinkButton";
import { BadgeShowcase } from "@/components/ProfileCosmetics";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { TowerSeasonBadges, TowerSeasonTitles } from "@/components/TowerSeasonHonours";
import { XpEvolutionChart, type XpEvolutionPoint } from "@/components/XpEvolutionChart";
import { ButtonLink } from "@/components/ui/Button";
import { isAccountDeletionEnabled } from "@/lib/account-deletion-flag";
import { plural } from "@/lib/plural";
import { PROFIL_ONGLETS } from "@/lib/profil-onglets";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import type { ProfileMember, ProfileV6 } from "@/lib/profile-v6";
import { SESSION_STATUS_LABELS } from "@/lib/session-status";
import { formatSteamActivityLabel } from "@/lib/steam";
import { formatDateTimeFr, formatInstantFr, nowMs } from "@/lib/wallclock";
import { XP_REASON_LABELS } from "@/lib/xp-reason-labels";
import { Panel } from "./V6Home";

/** Ce que le profil actuel montre et que la maquette V6 n'a pas : rien ne disparaît, tout est rangé sous l'aperçu et sous les récompenses. */

const MONTH = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });

interface OverviewProps {
  user: ProfileMember;
  data: Pick<ProfileV6, "identity" | "booster" | "honours" | "tower" | "globalRank">;
  nextSession: (Pick<Session, "id" | "date" | "status"> & { decidedGame: { name: string } | null }) | null;
  lastActivity: Pick<XpEvent, "reason" | "createdAt" | "amount"> | null;
  figures: { label: string; value: string }[];
  xpEvolution: XpEvolutionPoint[];
  bets: (Pick<XpBet, "id" | "amount" | "gameName" | "won"> & { target: { discordName: string } })[];
  memberSinceDays: number;
  signOutForm: ReactNode;
}

export function V6ProfileOverview({ user, data, nextSession, lastActivity, figures, xpEvolution, bets, memberSinceDays, signOutForm }: OverviewProps) {
  const { identity: { presentation }, booster, honours, tower, globalRank } = data;
  const steam = user.steamId64 ? formatSteamActivityLabel(user.lastPlayedGame, user.lastPlayedAt, nowMs()) : null;
  const distinguished = booster.kind === "ACTIVE" || tower || honours.active.length > 0 || honours.badges.length > 0 || (presentation?.showcase.length ?? 0) > 0;
  const open = { customization: isProfileCustomizationEnabled(), account: isAccountDeletionEnabled() };
  return <>
    {distinguished && <Panel title="Mes distinctions">
      <div className="v6-profil-honours">
        <BoosterBadge state={booster} />
        {tower && <TowerRankBadge rank={tower.rank} />}
        <TowerSeasonTitles honours={honours} />
        <TowerSeasonBadges honours={honours} />
      </div>
      <BadgeShowcase view={presentation} />
    </Panel>}

    <div className="v6-duo">
      <Panel title="En ce moment">
        <dl className="v6-profil-now">
          <div><dt>Prochaine soirée</dt><dd>{nextSession ? <>
            <Link className="v6-link" href={`/sessions/${nextSession.id}`}>{nextSession.decidedGame?.name ?? "Jeu pas encore décidé"}</Link>
            <span>{formatDateTimeFr(nextSession.date)} · {SESSION_STATUS_LABELS[nextSession.status].label}</span>
          </> : "Aucune soirée prévue pour l’instant."}</dd></div>
          <div><dt>Dernière activité</dt><dd>{lastActivity
            ? `${XP_REASON_LABELS[lastActivity.reason]} · ${formatInstantFr(lastActivity.createdAt)} (${lastActivity.amount > 0 ? "+" : ""}${lastActivity.amount} XP)`
            : "Aucune activité pour l’instant."}</dd></div>
          {steam && <div><dt>Steam</dt><dd>{steam}</dd></div>}
          <div><dt>Classement</dt><dd><Link className="v6-link" href="/classement">Rang global #{globalRank.position} sur {globalRank.total}</Link></dd></div>
          <div><dt>Membre depuis</dt><dd>{MONTH.format(user.createdAt)} ({memberSinceDays} {plural(memberSinceDays, "jour")})</dd></div>
        </dl>
      </Panel>
      <Panel title="Mes chiffres">
        <dl className="v6-stats v6-profil-figures">{figures.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      </Panel>
    </div>

    <div className={bets.length > 0 ? "v6-duo" : "v6-stack"}>
      <Panel title="Évolution XP" aside={<span className="gn-pill">30 derniers jours</span>}><div className="v6-profil-chart"><XpEvolutionChart data={xpEvolution} /></div></Panel>
      {bets.length > 0 && <Panel title="Paris récents">
        <ul className="v6-history">{bets.map((bet) => <li key={bet.id}><span className="v6-profil-grow"><b>{bet.amount} XP sur {bet.target.discordName}</b>{bet.gameName && <small>{bet.gameName}</small>}</span><b className="v6-gain" data-lost={!bet.won}>{bet.won ? `+${bet.amount * 2}` : `-${bet.amount}`}</b></li>)}</ul>
      </Panel>}
    </div>

    <Panel title="Mes pages">
      <nav aria-label="Pages du profil" className="v6-profil-pages">{PROFIL_ONGLETS.map(({ id, label, sousPages }) => (
        <div key={id}>
          <h3>{label}</h3>
          <ul>{sousPages.filter(({ href, flag }) => href !== "/profil" && (!flag || open[flag])).map((page) => <li key={page.href}><Link className="v6-link" href={page.href}>{page.label}</Link></li>)}</ul>
        </div>
      ))}</nav>
    </Panel>

    <Panel title="Partager et gérer">
      <div className="v6-profil-actions">
        <CopyProfileLinkButton userId={user.id} />
        <ButtonLink href="/profil/parametres" size="sm" className="gn-touch-target relative">⚙️ Modifier mon profil</ButtonLink>
        {/* Le formulaire est sur « Jeux et rôles » : le lien de l'ancien profil vise encore /profil/parametres, où il n'est plus. */}
        <ButtonLink href="/profil/jeux#pc-config" size="sm" className="gn-touch-target relative">🖥️ Ma config PC</ButtonLink>
        {signOutForm}
      </div>
    </Panel>
  </>;
}

export function V6ProfileAwards({ awards }: { awards: (Pick<SuperlativeAward, "id" | "gameName"> & { category: Pick<SuperlativeCategory, "name" | "icon"> })[] }) {
  return (
    <Panel title="Gagnées en soirée" aside={<Link className="v6-link" href="/profil/superlatifs">Tout voir</Link>}>
      {awards.length > 0
        ? <ul className="v6-history">{awards.map((award) => <li key={award.id}><span className="v6-profil-icon" aria-hidden="true">{award.category.icon}</span><span className="v6-profil-grow"><b>{award.category.name}</b>{award.gameName && <small>{award.gameName}</small>}</span></li>)}</ul>
        : <p className="v6-empty">Aucune récompense gagnée pour l’instant.</p>}
      <p className="v6-row"><Link className="v6-link" href="/profil/badges">Badges : raretés, catégories et dates</Link></p>
    </Panel>
  );
}
