import Link from "next/link";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { getPoteAccess } from "@/lib/community-isolation";
import { StrangerPoteCard } from "@/components/potes/StrangerPoteCard";
import { prisma } from "@/lib/prisma";
import { getMemberStatsForViewer, projectUserProgress } from "@/lib/member-stats";
import { Badge } from "@/components/ui/Badge";
import { PoteTabs } from "@/components/PoteTabs";
import { PoteHero } from "@/components/PoteHero";
import { RankAvatar } from "@/components/RankAvatar";
import { isAuraId } from "@/lib/auras";
import { ColorDot } from "@/components/ColorDot";
import { levelForXp, levelProgress, rankForLevel } from "@/lib/xp";
import { PlayerEquipment } from "@/components/PlayerEquipment";
import { PcConfig } from "@/components/PcConfig";
import { PlayerMatchingProfile } from "@/components/PlayerMatchingProfile";
import { isPlayerMatchingEnabled } from "@/lib/player-matching-rules";
import { GamingIdentifiers } from "@/components/GamingIdentifiers";
import { getEquippedShopItems } from "@/lib/xp-shop";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { getTowerProgressForProfile } from "@/lib/tower-personal-progress";
import { TowerRankBadge } from "@/components/TowerRankBadge";
import { loadProfilePresentation } from "@/lib/profile-customization";
import { BadgeShowcase, ProfileBanner, ProfileCosmeticsRoot, ProfileTitle, StyledName } from "@/components/ProfileCosmetics";
import { getTowerSeasonHonoursForProfile } from "@/lib/tower-season-awards";
import { TowerSeasonBadges, TowerSeasonTitles } from "@/components/TowerSeasonHonours";
import { V6StatusLine } from "@/components/v6/V6Highlights";
import { readProfileStatus } from "@/lib/profile-highlights";
import { BoosterBadge, boosterRingClass } from "@/components/BoosterBadge";
import { loadMemberBoosterState } from "@/lib/booster-profile";
import { isPoteAffinityEnabled, loadPoteAffinity } from "@/lib/pote-affinity";
import { PoteAffinityCard } from "@/components/potes/PoteAffinityCard";
import { loadFriendCard } from "@/lib/friend-card";
import { FriendCard } from "@/components/potes/FriendCard";
import { isTcgUsagesActive } from "@/lib/tcg/config";
import { readProfileCards } from "@/lib/tcg/screen-reads";
import { CardShowcase } from "@/components/cartes/CardShowcase";

/**
 * En-tête + onglets partagés par les 5 sous-routes de `/potes/[id]`
 * (Dispos/Bibliothèque/Tierlist/Badges/Superlatifs — FIX UX préliminaire
 * PR 7/9, 5e onglet ajouté en PR 8/9) — sur l'ancienne page unique, tout
 * était empilé verticalement (scroll interminable pour voir la tierlist
 * en bas de page).
 *
 * Avatar à anneau coloré + pastille de niveau (`RankAvatar`, PR 8/9) —
 * même composant que `/profil`, pas de bannière ici (pas demandé pour la
 * fiche d'un pote, seulement pour son propre profil).
 */
export default async function PoteLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const user = await getCurrentUser();
  // Fix UX (PR 9/9) : ce lien mène forcément d'abord à la connexion (app
  // privée) — `?redirect=/potes/[id]` permet à `/` d'annoncer "Tu vas voir
  // le profil de X" et de renvoyer vers cette page une fois connecté,
  // plutôt que de lâcher l'invité sur l'accueil générique sans contexte.
  if (!user) redirect(`/?redirect=/potes/${id}`);
  // Sa propre carte n'apparaît pas dans /potes, mais on couvre quand même
  // le cas (lien direct, avatar cliqué depuis la biblio de groupe) plutôt
  // que d'afficher une biblio "en lecture seule" de soi-même.
  if (id === user.id) redirect("/bibliotheque");

  // Multi-communautés (PR4) : fiche d'un membre d'une autre communauté =
  // indistinct d'un pote inexistant (contrôle aussi répété dans chaque page).
  // Potes = amis : un membre visible mais pas ami (POTES_FRIENDS_ENABLED) n’a droit qu’à une fiche réduite.
  const access = await getPoteAccess(user.id, id);
  if (access === "none") notFound();
  if (access === "stranger") return <StrangerPoteCard viewerId={user.id} poteId={id} />;
  const rawPote = await prisma.user.findUnique({ where: { id } });
  if (!rawPote) notFound();
  const pote = projectUserProgress(rawPote, await getMemberStatsForViewer(id, user.id));
  const communityId = await writeCommunityIdForUser(user.id);
  const cosmetics = communityId
    ? await getEquippedShopItems(id, communityId)
    : { TITLE: null, FRAME: null, COLOR: null };

  // Personnalisation (PROFILE_CUSTOMIZATION_ENABLED) : lue seulement après le contrôle d'accès ci-dessus ; `null` si éteinte.
  const presentation = await loadProfilePresentation(user.id, id);

  // Statut du moment (PROFILE_HIGHLIGHTS_ENABLED) : relit lui-même le droit de voir ce profil.
  const status = await readProfileStatus(user.id, id);

  const level = levelForXp(pote.xpLifetime);
  const rank = rankForLevel(level);
  // Rang The Tower : étages gagnés avec les défis (jamais l'XP) ; `null` tant que la Tour est éteinte.
  const tower = await getTowerProgressForProfile(user.id, id);
  // Titres et cadres saisonniers Tower (cosmétiques, limités dans le temps) et badges à vie ; vides tant que leur drapeau est éteint.
  const towerHonours = await getTowerSeasonHonoursForProfile(user.id, id);
  // Distinction et halo Booster (C089/D15) : lus après le contrôle d'accès ci-dessus, dans BoosterSupport seulement.
  const booster = communityId
    ? await loadMemberBoosterState({ userId: id, communityId })
    : ({ kind: "DISABLED" } as const);
  // Affinité entre potes (R09, POTE_AFFINITY_ENABLED) : lue seulement après le contrôle d'accès ci-dessus.
  const affinity = isPoteAffinityEnabled() ? await loadPoteAffinity(user.id, id) : null;
  // Carte d'amitié (R09, FRIEND_CARD_ENABLED) : `null` si éteinte ; l'amitié est revérifiée dans le chargeur.
  const friendCard = await loadFriendCard(user.id, id);
  // Config PC facultative (point 8) : lue seulement après le contrôle d'accès ci-dessus (`getPoteAccess`
  // applique déjà `profileVisibilityWhere`), donc jamais pour un profil masqué.
  const pcConfig = await prisma.userPcConfig.findUnique({ where: { userId: id } });

  // Avatar et vitrine de cartes (docs/CARTES_MISSIONS_ECRANS.md) : après le contrôle d'accès ; rien tant que c'est éteint.
  const cards = isTcgUsagesActive() && communityId ? await readProfileCards({ userId: user.id, communityId }, id) : null;

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <PoteHero
        poteId={id}
        compact={
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/potes" className="gn-touch-target relative text-sm text-muted hover:text-foreground hover:underline">← Potes</Link>
            <Link href={`/potes/${id}`} className="gn-touch-target relative text-sm text-accent hover:underline">Aperçu de {pote.discordName}</Link>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${rank.colorClass}`}>{rank.name}</span>
          </div>
        }
      >
      <ProfileCosmeticsRoot view={presentation}>
        <Link
          href="/potes"
          className="gn-touch-target relative text-sm text-muted hover:text-foreground hover:underline"
        >
          ← Potes
        </Link>
        <ProfileBanner view={presentation} />
        <div className="mt-2 flex items-center gap-3">
          <div className={`${boosterRingClass(booster)}${isAuraId(presentation?.frameFx?.id) ? " m-5" : ""}`}>
            <RankAvatar src={pote.discordAvatar} alt={pote.discordName} level={level} rank={rank} frameColor={cosmetics.FRAME?.value} frameFxId={presentation?.frameFx?.id} xpProgress={levelProgress(pote.xpLifetime).fraction} size={48} />
          </div>
          <div>
            <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground sm:text-2xl">
              <StyledName name={pote.discordName} view={presentation} />
              <ColorDot color={cosmetics.COLOR?.value ?? pote.color} title={`Couleur de ${pote.discordName}`} />
              <BoosterBadge state={booster} />
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rank-badge-shimmer rounded-full px-2.5 py-1 text-xs font-medium ${rank.colorClass}`}
              >
                {rank.name}
              </span>
              {tower && <TowerRankBadge rank={tower.rank} />}
              <TowerSeasonTitles honours={towerHonours} />
              <Badge tone={pote.steamId64 ? "accent" : "neutral"}>
                {pote.steamId64 ? "Steam lié" : "Steam non lié"}
              </Badge>
              {presentation?.title ? <ProfileTitle view={presentation} /> : cosmetics.TITLE && <span className="text-xs text-muted">{cosmetics.TITLE.value}</span>}
            </div>
          </div>
        </div>
        <V6StatusLine status={status} />
        <TowerSeasonBadges honours={towerHonours} />
        <BadgeShowcase view={presentation} />
        {cards && <CardShowcase cards={cards} className="mt-3" />}
      </ProfileCosmeticsRoot>

      <PlayerEquipment user={pote} />
      <PcConfig config={pcConfig} />
      {isPlayerMatchingEnabled() && <PlayerMatchingProfile user={pote} />}
      {affinity && <PoteAffinityCard affinity={affinity} />}
      {friendCard && <FriendCard card={friendCard} friendName={pote.discordName} />}
      <GamingIdentifiers user={pote} />
      </PoteHero>

      <PoteTabs poteId={id} />

      {children}
    </div>
  );
}
