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
import { TOWER_FLOORS_RESET_NOTICE, isLaunchTextsEnabled } from "@/lib/launch-texts";

export const metadata = pageMetadata("Guide");

const SECTIONS: GuideSection[] = [
  {
    icon: "🎮",
    title: "Jeux communs",
    lines: [
      "Dans Bibliothèque du groupe, choisis les personnes qui joueront pour voir les jeux possédés par chacune d’elles.",
      "Inclus-toi si tu participes. Les autres filtres restent disponibles ; efface la sélection pour retrouver tout le groupe.",
      "Les bibliothèques déclarées doivent être à jour : ce filtre ne vérifie ni l’installation ni la présence en ligne.",
      "Sur la fiche d’un jeu, consulte le prix Steam en France et les informations de téléchargement déclarées avec leur source. Le volume varie selon la plateforme et la version ; une valeur absente reste inconnue.",
      "Dans l’onglet Suggestions, choisis les participants : leurs jeux communs sont classés selon leurs préférences, en excluant les jeux et catégories refusés.",
    ],
  },
  {
    icon: "📅",
    title: "Calendrier",
    lines: [
      "Regarde les dispos de tout le monde en un coup d'œil.",
      "Bascule entre vue Collectif (le groupe) et Individuel (un pote).",
      "Tape un créneau pour indiquer ta dispo directement.",
    ],
  },
  {
    icon: "🎯",
    title: "Soirées",
    lines: [
      "Propose une date, tes potes votent pour le jeu.",
      "Le jeu le plus voté est retenu à la fin des votes.",
      "Retrouve les soirées passées dans l'onglet Historique.",
      "Avant de participer, consulte les avertissements et les langues du jeu. Les joueurs qui possèdent le jeu peuvent les renseigner sur sa fiche ; une information non renseignée reste inconnue.",
    ],
  },
  {
    icon: "🏆",
    title: "XP, rangs et badges",
    lines: [
      "Chaque participation, vote ou soirée créée rapporte de l'XP.",
      "Progresse à travers les rangs, de Bronze à Légende.",
      "Débloque des badges pour tes exploits (séries de jours, ancienneté...).",
    ],
  },
  {
    icon: "🥇",
    title: "Récompenses",
    lines: [
      "Après chaque soirée, votez des récompenses entre potes (meilleur joueur, etc.).",
      "Les gagnants s'affichent sur leur profil.",
    ],
  },
  {
    icon: "🔔",
    title: "Notifications",
    lines: [
      "GameNight poste dans Discord à chaque étape (création, rappels, clôture).",
      "Choisis qui est mentionné à la création d'une soirée.",
      "Coupe les pings perso depuis ton profil, les messages restent postés.",
      "Pour interroger le bot (jeux, soirées, profil…), utilise les commandes dans le salon Discord 🤖・commandes-bot.",
    ],
  },
  {
    icon: "👤",
    title: "Profil",
    lines: [
      "Personnalise ta bannière et ta couleur perso.",
      "Consulte tes stats, ton historique et tes récompenses gagnées.",
      "Lie ton compte Steam pour importer ta bibliothèque de jeux.",
      "Dans les paramètres, renseigne tes identifiants PSN, Xbox, Nintendo Switch, Epic Games et Battle.net : les membres qui peuvent voir ta fiche les retrouveront sur ton profil.",
      "Déclare aussi tes commandes, plateformes disponibles et ton micro dans les paramètres : les membres autorisés à consulter ta fiche verront ton matériel, sans filtrage automatique des jeux.",
      "Renseigne tes catégories préférées ou refusées et les jeux que tu refuses dans les paramètres : ces choix servent aux suggestions, sans modifier les votes ou les roulettes.",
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
          Un tour rapide des grandes fonctions de GameNight.
        </p>
      </div>

      {isLaunchTextsEnabled() && (
        <Card className="flex flex-col gap-2">
          <h2 className="font-semibold text-foreground">The Tower : ce qui repart de zéro</h2>
          <p className="text-sm text-muted">{TOWER_FLOORS_RESET_NOTICE}</p>
        </Card>
      )}

      <ButtonLink href="/bienvenue">Reprendre le guide pas à pas</ButtonLink>
      <Card><h2 id="pseudo-injurieux" className="scroll-mt-24 font-semibold">Un pseudo injurieux ?</h2><p className="mt-2 text-sm text-muted">Un pseudo grossier est remplacé par « Joueur masqué » au classement et sur les pages publiques ; la liste des mots est configurable par l’équipe d’administration. Pour le signaler au staff : clic droit sur un message de la personne dans Discord, puis Applications → « Signaler ». Le staff reçoit un ticket privé ; aucune sanction n’est appliquée automatiquement.</p></Card>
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
    </div>
  );
}
