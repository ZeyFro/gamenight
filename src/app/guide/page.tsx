import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { Card } from "@/components/ui/Card";
import { Stagger, StaggerItem } from "@/components/motion";
import { guideSections, type GuideSection } from "@/lib/guide-sections";
import { pageMetadata } from "@/lib/page-title";
import { ButtonLink } from "@/components/ui/Button";
import { isCommunityQuickPollsEnabled } from "@/lib/community-quick-polls-input";
import { isCommunityGameGraveyardEnabled } from "@/lib/community-game-graveyard-input";
import { isCommunityExpressionsEnabled } from "@/lib/community-expressions-input";
import { writeCommunityIdForUser } from "@/lib/community-stats";
import { prisma } from "@/lib/prisma";

export const metadata = pageMetadata("Guide");

/** Rubriques toujours affichées, nommées d’après ce qu’on veut faire ; l’ordre vient de `guideSections`. */
const SECTIONS: GuideSection[] = [
  {
    icon: "🎯",
    title: "Organiser une soirée",
    lines: [
      "Propose une date : tes potes votent, le jeu le plus voté est retenu.",
      "La fiche du jeu donne les avertissements et les langues, quand un joueur les a renseignés.",
      "Les soirées passées sont dans l’onglet Historique.",
    ],
  },
  {
    icon: "🎮",
    title: "Trouver à quoi jouer",
    lines: [
      "Dans Bibliothèque du groupe, coche les joueurs : tu vois les jeux que chacun possède (d’après leurs bibliothèques, pas ce qui est installé).",
      "L’onglet Suggestions classe ces jeux selon les goûts et les refus de chacun.",
    ],
  },
  {
    icon: "📅",
    title: "Dire quand je suis dispo",
    lines: ["Dans le calendrier, tape un créneau. La vue Collectif montre les dispos de tout le monde."],
  },
  {
    icon: "🏆",
    title: "Gagner de l’XP et des badges",
    lines: [
      "Participer, voter ou créer une soirée rapporte de l’XP, et te fait monter de Bronze à Légende.",
      "Après une soirée, votez des récompenses entre potes. Les badges saluent tes exploits.",
    ],
  },
  {
    icon: "👤",
    title: "Soigner mon profil",
    lines: [
      "Choisis ta bannière et ta couleur, lie Steam pour importer tes jeux.",
      "Dans les paramètres : identifiants de tes consoles et lanceurs, matériel, micro, jeux et catégories aimés ou refusés.",
    ],
  },
  {
    icon: "🔔",
    title: "Être prévenu",
    lines: [
      "Les soirées sont annoncées sur Discord ; tu peux couper tes pings depuis ton profil.",
      "Pour interroger le bot, tape ses commandes dans le salon 🤖・commandes-bot.",
    ],
  },
];

/**
 * Page "Comment ça marche" (Sprint 2 PR-B, U2) — route statique, une
 * section par grand pan de l'app, accessible depuis le "?" flottant
 * (`GuideFab`, monté dans le layout racine). Aucune donnée dynamique :
 * `getCurrentUser` sert uniquement à garder la même garde d'accès que le
 * reste de l'app (redirection si non connecté), pas à personnaliser le
 * contenu.
 */
export default async function GuidePage() {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  const communityId = await writeCommunityIdForUser(user.id);
  const communityGuide = communityId
    ? await prisma.community.findUnique({
        where: { id: communityId },
        select: { name: true, guideRules: true, guideContacts: true },
      })
    : null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:max-w-4xl">
      <div>
        <h1 className="text-xl font-semibold text-foreground sm:text-2xl">
          Comment ça marche
        </h1>
        <p className="mt-1 text-sm text-muted">
          Qu’est-ce que tu veux faire ?
        </p>
      </div>

      <ButtonLink href="/bienvenue">Reprendre le guide pas à pas</ButtonLink>
      <Stagger className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {guideSections(SECTIONS).map((section) => (
          <StaggerItem key={section.title}>
            <Card className="flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="text-3xl" aria-hidden>
                  {section.icon}
                </span>
                <h2 className="font-semibold text-foreground">{section.title}</h2>
              </div>
              <ul className="flex flex-col gap-1.5">
                {section.lines.map((line) => (
                  <li key={line} className="text-sm text-muted">
                    {line}
                  </li>
                ))}
              </ul>
            </Card>
          </StaggerItem>
        ))}
      </Stagger>
      <Card><h2 id="pseudo-injurieux" className="scroll-mt-24 font-semibold">Un pseudo injurieux ?</h2><p className="mt-2 text-sm text-muted">Un pseudo grossier est remplacé par « Pseudo masqué » au classement et sur les pages publiques ; la liste des mots est configurable par l’équipe d’administration. Pour le signaler au staff : clic droit sur un message de la personne dans Discord, puis Applications → « Signaler ». Le staff reçoit un ticket privé ; aucune sanction n’est appliquée automatiquement.</p></Card>
      {isCommunityQuickPollsEnabled() && <Card><h2 className="font-semibold">Sondages éclair</h2><p className="mt-2 text-sm text-muted">Dans Profil → Lore → Sondages éclair, pose une question avec 2 à 6 réponses fixes et une durée allant d’une minute à sept jours. Chaque membre actif dispose d’un choix modifiable avant l’échéance. Les résultats agrégés sont visibles immédiatement, sans afficher les noms des votants. Aucun message Discord ni gain d’XP n’est envoyé.</p></Card>}
      {isCommunityGameGraveyardEnabled() && <Card><h2 className="font-semibold">Cimetière des jeux</h2><p className="mt-2 text-sm text-muted">Dans Profil → Lore → Cimetière, consulte les épitaphes des jeux possédés ou déjà joués par ton serveur. Une seule épitaphe existe par jeu et par serveur ; seuls les administrateurs et propriétaires de la communauté peuvent la créer, la modifier ou la retirer. Les jeux restent dans les bibliothèques.</p></Card>}
      {isCommunityExpressionsEnabled() && <Card><h2 className="font-semibold">Expressions du serveur</h2><p className="mt-2 text-sm text-muted">Dans Profil → Lore → Expressions et running gags, les membres actifs consultent les expressions de leur serveur et leur sens. Seuls les administrateurs et propriétaires de la communauté peuvent les créer, les modifier ou les supprimer. Le nom du serveur est affiché pour éviter de mélanger les histoires.</p></Card>}
      <ButtonLink href="/charte" variant="ghost">Lire la charte de fair-play du serveur</ButtonLink>
      {(communityGuide?.guideRules || communityGuide?.guideContacts) && (
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold text-foreground">{communityGuide.name} : informations du serveur</h2>
          {communityGuide.guideRules && <section><h3 className="text-sm font-medium">Règles</h3><p className="whitespace-pre-wrap text-sm text-muted">{communityGuide.guideRules}</p></section>}
          {communityGuide.guideContacts && <section><h3 className="text-sm font-medium">Contacts</h3><p className="whitespace-pre-wrap text-sm text-muted">{communityGuide.guideContacts}</p></section>}
        </Card>
      )}
    </div>
  );
}
