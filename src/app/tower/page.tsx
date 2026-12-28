import { getEffectiveAdminDiscordIds } from "@/lib/admin-revocation";
import { SubmitButton } from "@/components/ui/Button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui/Card";
import { getCurrentUser } from "@/lib/current-user";
import { getMemberStats } from "@/lib/member-stats";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { getTowerChallengeAppealableAttempts, getTowerChallengeOwnAppeals, getTowerChallengeStaffQueue, getTowerChallengeState, getTowerSeasonLeaderboard, getTowerTeamDailyStates } from "@/lib/tower-challenges";
import { getTowerSchoolSeason } from "@/lib/tower-challenge-seasons";
import { levelProgress, rankForLevel } from "@/lib/xp";
import { levelTierLabel } from "@/lib/level-tier-label";
import { prisma } from "@/lib/prisma";
import { isAdminUser } from "@/lib/admin-rules";
import { pageMetadata } from "@/lib/page-title";
import { getTowerReplacementOffer } from "@/lib/tower-challenge-replacement";
import { replaceTowerChallengeAction } from "./actions";
import { TowerChallengeAppealForm } from "@/components/tower/TowerChallengeAppealForm";
import { isTowerChallengeAppealWindowOpen } from "@/lib/tower-challenge-appeal-rules";
import { TOWER_FLOORS_RESET_NOTICE, isLaunchTextsEnabled } from "@/lib/launch-texts";
import { towerChallengeCategoryLabel, towerProofRuleNotice } from "@/lib/tower-challenge-categories";
import { plural } from "@/lib/plural";
import { expiredSoloChallengeMessage, isChallengeExpired } from "@/lib/tower-challenge-expiry";
import { getTowerPersonalProgress } from "@/lib/tower-personal-progress";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { publicPlayerName } from "@/lib/public-name";
import { isMiniGamesEnabled } from "@/lib/mini-games/config";
import { TowerChallengeCard } from "@/components/tower/TowerChallengeCard";
import { TirerMonDefiButton } from "@/components/tower/TirerMonDefiButton";
import { towerProveSentence } from "@/lib/tower-proof-expectation";
import { TowerProofSender } from "@/components/tower/TowerProofSender";
import { TowerReviewCards } from "@/components/tower/TowerReviewCards";
import { getTowerReviewState } from "@/lib/tower-proof-review";
import { parseTowerProofImages } from "@/lib/tower-proof-images-shared";

export const metadata = pageMetadata("The Tower");

const challengeStatus: Record<string, string> = {
  ASSIGNED: "À réaliser", SUBMITTED: "En vote", APPROVED: "Réussi", REJECTED: "Refusé",
};

const replacementResult: Record<string, string> = {
  REPLACED: "Défi remplacé par un défi équivalent. Ton quota et ton échéance ne changent pas.",
  NO_EQUIVALENT: "Aucun défi équivalent n’est disponible pour le moment.",
  BLOCKED: "Ce défi ne peut pas être remplacé (déjà remplacé, plus à réaliser ou jeu possédé).",
  NOT_FOUND: "Défi introuvable.", RATE: "Trop de demandes, réessaie dans une minute.",
};

export default async function TowerPage({ searchParams }: { searchParams: Promise<{ remplacement?: string; onglet?: string }> }) {
  const { remplacement, onglet } = await searchParams;
  const reviewTab = onglet === "a-valider";
  const user = await getCurrentUser({ recordActivity: false });
  if (!user) redirect("/");

  const communityId = await resolveActiveCommunityId(user.id);
  if (!communityId) {
    return <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl font-semibold text-foreground">The Tower</h1>
      <Card><p className="text-muted">Choisis une communauté active pour voir tes défis et ton classement.</p></Card>
    </div>;
  }

  const [community, membership, stats, challenges, leaderboard, teamStates, appealable, ownAppeals, replacementOffer, towerProgress] = await Promise.all([
    prisma.community.findUnique({ where: { id: communityId }, select: {
      name: true, towerLevelsPerFloor: true, towerChallengesEnabled: true, communityTeamsEnabled: true, discordGuildId: true,
    } }),
    prisma.membership.findUnique({ where: { communityId_userId: { communityId, userId: user.id } }, select: { status: true, role: true } }),
    getMemberStats(user.id, communityId),
    getTowerChallengeState({ communityId, userId: user.id }),
    getTowerSeasonLeaderboard({ communityId, userId: user.id }),
    getTowerTeamDailyStates({ communityId, userId: user.id }),
    getTowerChallengeAppealableAttempts({ communityId, userId: user.id }),
    getTowerChallengeOwnAppeals({ communityId, userId: user.id }),
    getTowerReplacementOffer({ communityId, userId: user.id }),
    // C008 : le grade Tower (Irregular compris) doit être visible ici, comme
    // dans le palmarès, et pas seulement déduit des étages.
    getTowerPersonalProgress({ viewerId: user.id, memberId: user.id, communityId }),
  ]);
  const review = await getTowerReviewState({ communityId, userId: user.id });
  const waiting = review.status === "REVIEW" && review.eligibility === "ELIGIBLE" ? review.cards.filter(card => card.myVote === null).length : 0;
  // #1216 : le staff du serveur, ou l'arbitre désigné sur un dossier, simple membre.
  const serverStaff = membership?.status === "ACTIVE" && (membership.role === "ADMIN" || membership.role === "OWNER");
  const canModerate = serverStaff || (await getTowerChallengeStaffQueue({ communityId, userId: user.id })).status === "STAFF_QUEUE";
  const ascension = levelProgress(stats?.xpLifetime ?? 0);
  // `challenges.floor` est le PROCHAIN étage (gagnés + 1). La carte annonce les
  // étages réellement remportés, jamais « Étage 1 » quand le compteur est à zéro.
  const floorsWon = challenges.status === "STATE"
    ? Math.max(0, Number.parseInt(challenges.floor, 10) - 1)
    : 0;
  const season = leaderboard.status === "LEADERBOARD" ? leaderboard.season : getTowerSchoolSeason();
  const currentChallenge = challenges.status === "STATE"
    ? challenges.attempts.find(attempt => attempt.status === "ASSIGNED" || attempt.status === "SUBMITTED")
    : null;
  // Expiration paresseuse : la tentative reste ASSIGNED en base, l'écran compare l'échéance à l'heure courante.
  const renderedAt = new Date();
  const soloExpired = currentChallenge ? isChallengeExpired(currentChallenge, renderedAt) : false;
  const appealableAttempts = appealable.status === "APPEALABLE_ATTEMPTS"
    ? appealable.attempts.filter(attempt => isTowerChallengeAppealWindowOpen(attempt.announcedAt, new Date()))
    : [];
  const names = leaderboard.status === "LEADERBOARD" && leaderboard.entries.length
    ? await prisma.user.findMany({ where: { discordId: { in: leaderboard.entries.map(entry => entry.discordId) } }, select: { discordId: true, discordName: true } })
    : [];
  // A18 : le classement Tower est public — le pseudo passe par le même filtre que /classement.
  const nameByDiscordId = new Map(names.map(member => [member.discordId, publicPlayerName(member.discordName)]));
  const discordChannel = community?.discordGuildId && process.env.TOWER_DISCORD_CHANNEL_ID
    ? `https://discord.com/channels/${community.discordGuildId}/${process.env.TOWER_DISCORD_CHANNEL_ID}` : null;

  return <div className="mx-auto flex w-full max-w-5xl flex-col gap-7 px-4 py-8 sm:px-6 sm:py-12">
    <header className="rounded-3xl border border-accent/30 bg-gradient-to-br from-accent/15 via-surface to-surface p-6 sm:p-9">
      <p className="text-sm font-medium uppercase tracking-[0.18em] text-accent">GameNight · {community?.name ?? "Communauté"}</p>
      <h1 className="mt-2 text-4xl font-bold text-foreground">The Tower</h1>
      <p className="mt-3 max-w-2xl text-muted">Défis solo et de famille, étages personnels, saisons et classement réunis au même endroit.</p>
      {towerProgress.status === "PROGRESS" ? <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-muted">
        <span>Ton grade Tower :</span>
        <TowerRankBadge rank={towerProgress.rank} />
      </div> : null}
      {discordChannel && <Link href={discordChannel} target="_blank" rel="noreferrer" className="mt-5 inline-flex rounded-xl bg-accent px-4 py-2 font-semibold text-accent-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
        Ouvrir les défis sur Discord ↗
      </Link>}
      {canModerate && <Link href="/admin/tower-appeals" className="mt-3 inline-flex rounded-xl border border-border px-4 py-2 text-sm font-semibold text-foreground hover:bg-surface-hover">Ouvrir la file de modération</Link>}
      <div className="mt-3 flex flex-wrap gap-3 text-sm">
        <Link href="/tower/forums" className="font-medium text-accent underline-offset-4 hover:underline">Trouver des joueurs</Link>
        {isMiniGamesEnabled() && <Link href="/mini-jeux" className="font-medium text-accent underline-offset-4 hover:underline">Mini-jeux : quiz et duel de cartes</Link>}
      </div>
      {process.env.TOWER_CHALLENGE_PROPOSALS_ENABLED === "true" && <div className="mt-3 flex flex-wrap gap-3 text-sm">
        <Link href="/tower/propositions" className="font-medium text-accent underline-offset-4 hover:underline">Proposer un défi (Ranker et plus)</Link>
        {membership?.status === "ACTIVE" && (membership.role === "ADMIN" || membership.role === "OWNER" || isAdminUser(user, await getEffectiveAdminDiscordIds()))
          && <Link href="/admin/tower-propositions" className="font-medium text-accent underline-offset-4 hover:underline">Valider les propositions</Link>}
      </div>}
    </header>

    <nav aria-label="Sections de The Tower" className="flex flex-wrap gap-2">
      <Link href="/tower" aria-current={reviewTab ? undefined : "page"} className={`min-h-11 rounded-xl px-4 py-2.5 text-sm font-semibold ${reviewTab ? "border border-border text-foreground hover:bg-surface-hover" : "bg-accent text-accent-foreground"}`}>Mes défis</Link>
      <Link href="/tower?onglet=a-valider" aria-current={reviewTab ? "page" : undefined} className={`min-h-11 rounded-xl px-4 py-2.5 text-sm font-semibold ${reviewTab ? "bg-accent text-accent-foreground" : "border border-border text-foreground hover:bg-surface-hover"}`}>
        À valider{waiting > 0 ? ` (${waiting})` : ""}
      </Link>
    </nav>

    {reviewTab && <section className="flex flex-col gap-4" aria-label="Défis à valider">
      {review.status !== "REVIEW" ? <Card><p className="text-sm text-muted">Les défis ne sont pas accessibles pour ton compte sur cette communauté.</p></Card> : <>
        {review.eligibility !== "ELIGIBLE" && <Card><p className="text-sm text-muted">
          {review.eligibility === "TOO_RECENT" ? `Tu pourras voter après 3 jours dans la communauté (à partir du ${new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" }).format(new Date(review.eligibleFrom ?? renderedAt))}). En attendant, tu peux regarder les preuves.` : "Il faut être membre actif de la communauté pour voter."}
        </p></Card>}
        {review.cards.length ? <TowerReviewCards communityId={communityId} cards={review.cards} canVote={review.eligibility === "ELIGIBLE"} renderedAt={renderedAt.getTime()} />
          : <Card><p className="text-sm text-muted">Aucune preuve n’attend de vote pour le moment.</p></Card>}
        {review.results.length > 0 && <Card className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-foreground">Résultats récents</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {review.results.map(result => <li key={result.id} className="min-w-0 break-words text-foreground">
              {result.outcome === "APPROVED" ? "✅ Validé" : "❌ Refusé"} · {result.playerName} · {result.title}
            </li>)}
          </ul>
        </Card>}
      </>}
    </section>}

    {!reviewTab && <>
    <section className="grid gap-4 md:grid-cols-2" aria-label="Progression personnelle">
      <Card className="flex flex-col gap-3">
        <p className="text-sm font-medium text-accent">Ascension · XP GameNight</p>
        <h2 className="text-2xl font-semibold text-foreground">{levelTierLabel(ascension.level)}</h2>
        <p className="text-sm text-muted">Rang {rankForLevel(ascension.level).name} · {Math.floor(ascension.fraction * 100)} % vers le niveau d’XP {ascension.level + 1} ({ascension.earned.toLocaleString("fr-FR")} / {ascension.needed.toLocaleString("fr-FR")} XP)</p>
        <Link href="/ascension" className="text-sm font-medium text-accent underline-offset-4 hover:underline">Voir le détail de l’ascension →</Link>
      </Card>
      <Card className="flex flex-col gap-3">
        <p className="text-sm font-medium text-accent">Étages remportés par les défis</p>
        <h2 className="text-2xl font-semibold text-foreground">{floorsWon} {plural(floorsWon, "étage gagné", "étages gagnés")}</h2>
        <p className="text-sm text-muted">Ce compteur alimente le classement Tower. Il reste distinct de l’ascension XP afin de ne pas compter deux fois une réussite.</p>
      </Card>
      {isLaunchTextsEnabled() && <p className="text-xs text-muted md:col-span-2">{TOWER_FLOORS_RESET_NOTICE}</p>}
    </section>

    {remplacement && replacementResult[remplacement] ? <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-foreground">{replacementResult[remplacement]}</p> : null}

    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-label="Défis en cours">
      <Card className="flex min-w-0 flex-col gap-3">
        <p className="text-sm font-medium text-accent">Défi solo</p>
        {currentChallenge ? <TowerChallengeCard
          title={currentChallenge.title}
          instructions={currentChallenge.instructions}
          rewardFloors={currentChallenge.rewardFloors}
          expiresAt={currentChallenge.expiresAt}
          statusLabel={soloExpired ? "Expiré" : challengeStatus[currentChallenge.status] ?? currentChallenge.status}
          expired={soloExpired}
          measureKind={currentChallenge.measureKind}
          proofCode={currentChallenge.allowsPastProof ? null : currentChallenge.proofCode}
          proofChannelHref={discordChannel}
          extra={<>
            {!soloExpired && currentChallenge.status === "ASSIGNED" && <h3 className="text-lg font-semibold text-foreground" data-step="ce-que-tu-dois-faire">Étape 2 · Ce que tu dois faire</h3>}
            {!soloExpired && currentChallenge.status === "ASSIGNED" && <p className="min-w-0 break-words text-sm font-medium text-foreground" data-prove>{towerProveSentence({ allowsPastProof: currentChallenge.allowsPastProof ?? false, proofCode: currentChallenge.proofCode ?? null, measureKind: currentChallenge.measureKind })}</p>}
            {!soloExpired && <p className="min-w-0 break-words text-xs font-medium text-foreground" data-proof-rule={currentChallenge.allowsPastProof ? "ancienne" : "posterieure"}>
              {towerChallengeCategoryLabel(currentChallenge.category) ? `${towerChallengeCategoryLabel(currentChallenge.category)} · ` : ""}{towerProofRuleNotice(currentChallenge.allowsPastProof)}
            </p>}
            {soloExpired && <p role="status" className="min-w-0 break-words rounded-lg bg-surface-hover p-3 text-sm text-foreground">Ce défi a expiré : plus aucune preuve ne peut être déposée. {expiredSoloChallengeMessage(currentChallenge.assignedAt, renderedAt)}</p>}
            {!soloExpired && currentChallenge.status === "ASSIGNED" && !currentChallenge.measureKind
              && community?.towerChallengesEnabled && process.env.TOWER_CHALLENGES_ENABLED === "true"
              && <TowerProofSender communityId={communityId} attemptId={currentChallenge.id} images={parseTowerProofImages(currentChallenge.proofImages)} />}
            {!soloExpired && currentChallenge.status === "SUBMITTED" && <p role="status" className="min-w-0 break-words rounded-lg bg-surface-hover p-3 text-sm text-foreground">
              Preuve envoyée : la communauté vote sur le site (onglet « À valider ») et sur Discord. Le résultat s’affichera ici et sur Discord.
            </p>}
            {!soloExpired && replacementOffer.status === "OFFER" && replacementOffer.attemptId === currentChallenge.id && <form action={replaceTowerChallengeAction} className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface-hover p-3">
              <p className="min-w-0 break-words text-sm text-foreground">Ce défi demande {replacementOffer.gameName ? `« ${replacementOffer.gameName} »` : "un jeu"}, absent de ta bibliothèque. Aucun achat n’est obligatoire : tu peux le remplacer une fois par un défi équivalent, sans perdre ton quota.</p>
              <input type="hidden" name="attemptId" value={currentChallenge.id} />
              <SubmitButton className="min-h-11 self-start rounded-xl border border-border px-4 text-sm font-semibold text-foreground hover:bg-surface">Remplacer ce défi</SubmitButton>
            </form>}
          </>}
        /> : community?.towerChallengesEnabled && process.env.TOWER_CHALLENGES_ENABLED === "true" && membership?.status === "ACTIVE"
          ? <div className="flex flex-col gap-2">
            <h3 className="text-lg font-semibold text-foreground" data-step="tirer-mon-defi">Étape 1 · Tirer mon défi</h3>
            <p className="text-sm text-muted">Aucun défi solo en cours. Tire-en un ici, ou avec /tower defi sur Discord : le tirage est le même. Puis tu verras ce que tu dois faire, et tu enverras ta preuve ici.</p>
            <TirerMonDefiButton />
          </div>
          : <p className="text-sm text-muted">{community?.towerChallengesEnabled ? "Aucun défi solo en cours. Choisis-en un avec /tower defi sur Discord." : "Les défis ne sont pas encore activés pour cette communauté."}</p>}
      </Card>
      {appealableAttempts.length > 0 && <Card className="flex flex-col gap-3 lg:col-span-2">
        <h2 className="text-lg font-semibold text-foreground">Contester un refus</h2>
        {appealableAttempts.map(attempt => <div key={attempt.id} className="border-t border-border pt-3 first:border-0 first:pt-0">
          <p className="font-medium text-foreground">{attempt.title}{attempt.teamName ? ` · ${attempt.teamName}` : ""}</p>
          <p className="text-sm text-muted">Une contestation motivée est possible dans les 48 heures qui suivent l’annonce du résultat du vote.</p>
          <TowerChallengeAppealForm attemptId={attempt.id} />
        </div>)}
      </Card>}
      {ownAppeals.status === "OWN_APPEALS" && ownAppeals.appeals.length > 0 && <Card className="flex flex-col gap-3 lg:col-span-2">
        <h2 className="text-lg font-semibold text-foreground">Mes contestations</h2>
        {ownAppeals.appeals.map(appeal => <div key={appeal.id} role="status" className="min-w-0 break-words border-t border-border pt-3 first:border-0 first:pt-0">
          <p className="font-medium text-foreground">{appeal.attempt.title}</p>
          <p className="text-sm text-muted">{appeal.status === "OPEN" ? "Ta contestation est transmise à la modération. La décision s’affichera ici."
            : appeal.status === "OVERTURNED" ? "Refus renversé : ton défi est validé." : "Refus confirmé."}</p>
          {appeal.status !== "OPEN" && appeal.decisionReason && <p className="whitespace-pre-wrap text-sm text-foreground">Motif : {appeal.decisionReason}</p>}
        </div>)}
      </Card>}
      <Card className="flex min-w-0 flex-col gap-3">
        <p className="text-sm font-medium text-accent">Défis de famille · aujourd’hui</p>
        {teamStates.status === "TEAM_STATES" && teamStates.teams.length ? teamStates.teams.map(team => <div key={team.id} className="min-w-0 border-t border-border pt-3 first:border-0 first:pt-0">
          <h2 className="min-w-0 break-words font-semibold text-foreground">{team.name}</h2>
          {team.attempt ? <TowerChallengeCard
            title={team.attempt.title}
            instructions={team.attempt.instructions}
            rewardFloors={team.attempt.rewardFloors}
            expiresAt={team.attempt.expiresAt}
            statusLabel={isChallengeExpired(team.attempt, renderedAt) ? "Expiré" : challengeStatus[team.attempt.status] ?? team.attempt.status}
            expired={isChallengeExpired(team.attempt, renderedAt)}
            proofCode={team.attempt.allowsPastProof ? null : team.attempt.proofCode}
            proofChannelHref={discordChannel}
            extra={<>
              <p className="min-w-0 break-words text-xs font-medium text-foreground">{towerProofRuleNotice(team.attempt.allowsPastProof)}</p>
              <p className="text-xs text-muted">{team.attempt.participantCount} participant(s) confirmé(s)</p>
              <p className="min-w-0 break-words text-xs text-muted">{team.attempt.joined
                ? team.attempt.pendingReward ? "Ta récompense attend la remise à zéro du plafond quotidien."
                  : team.attempt.status === "APPROVED" && team.attempt.userRewarded ? "Tes étages personnels sont crédités."
                    : "Tu participes à ce défi de famille."
                : "Tu n’as pas encore rejoint ce défi de famille."}</p>
            </>}
          /> : <p className="mt-1 text-sm text-muted">Défi du jour à ouvrir dans Discord avec /tower famille.</p>}
        </div>) : <p className="text-sm text-muted">{community?.communityTeamsEnabled ? "Aucune famille active pour ton compte." : "Les familles ne sont pas activées pour cette communauté."}</p>}
        <p className="text-xs text-muted">Une réussite confirmée ajoute des étages personnels aux participants inscrits ; aucun score ni étage de famille supplémentaire n’est créé.</p>
      </Card>
    </section>

    <section className="grid gap-4 lg:grid-cols-[0.8fr_1.2fr]" aria-label="Saison et classement">
      <Card className="flex flex-col gap-3">
        <p className="text-sm font-medium text-accent">Saison communautaire</p>
        <h2 className="text-xl font-semibold text-foreground">{season.name}</h2>
        <p className="text-sm text-muted">{season.active ? "Saison en cours" : "Saison terminée · dernier classement"}</p>
        <p className="text-sm text-muted">Du {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Europe/Paris" }).format(season.startAt)} au {new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Europe/Paris" }).format(season.endAt)} · fuseau Europe/Paris.</p>
        <p className="text-xs text-muted">Calendrier Tower commun : S1 de décembre à mars, S2 d’avril à juin, Été en juillet-août, S3 de septembre à novembre. Chaque saison se termine à minuit (Paris) le premier jour de la suivante ; il n’y a pas d’intersaison.</p>
      </Card>
      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div><p className="text-sm font-medium text-accent">Classement des défis</p><h2 className="text-xl font-semibold text-foreground">Top saisonnier</h2></div>
          <Link href="/saisons" className="text-sm font-medium text-accent underline-offset-4 hover:underline">Toutes les saisons →</Link>
        </div>
        {leaderboard.status === "LEADERBOARD" && leaderboard.entries.length ? <ol className="flex flex-col gap-2">
          {leaderboard.entries.map((entry, index) => <li key={entry.discordId} className="flex items-center justify-between gap-3 rounded-xl bg-surface-hover px-3 py-2">
            <span className="text-foreground">{index + 1}. {nameByDiscordId.get(entry.discordId) ?? "Membre"}</span>
            <span className="whitespace-nowrap text-sm text-muted">+{entry.rewardFloors} étage(s)</span>
          </li>)}
        </ol> : <p className="text-sm text-muted">{leaderboard.status === "LEADERBOARD" ? "Aucune réussite récompensée pour cette saison." : "Le classement apparaîtra quand les défis seront activés."}</p>}
        <p className="text-xs text-muted">Chaque participant reçoit ses propres étages. Le score de famille XP GameNight et le détail par membre sont visibles dans <Link href="/equipes" className="text-accent underline-offset-4 hover:underline">Familles</Link>.</p>
      </Card>
    </section>
    </>}
  </div>;
}
