import { plural } from "@/lib/plural";
import type { CSSProperties } from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/current-user";
import { isAdminUser } from "@/lib/admin-rules";
import { getEffectiveAdminDiscordIds } from "@/lib/admin-revocation";
import { steamPrivacySettingsUrl } from "@/lib/steam";
import { isSteamShareDefaultEnabled } from "@/lib/steam-share-prompt";
import { reimportSteamLibrary } from "@/app/actions";
import { resyncSteamFamilyAction } from "@/app/profil/family-import-actions";
import { toggleDiscordPlay, toggleSoundEnabled, toggleSteamPlayXp, updateNotificationPreferenceAction } from "@/app/profil/actions";
import { createTagAction, toggleUserTagAction } from "@/app/tags-actions";
import { prisma } from "@/lib/prisma";
import { isSteamPlayXpEnabled } from "@/lib/steam-play-xp-rules";
import { isDiscordPlayEnabled, isDiscordVoicePartyEnabled } from "@/lib/discord-play-rules";
import { DiscordPlayCard } from "@/components/DiscordPlayCard";
import { myVoiceEvenings } from "@/lib/discord-play";
import { tagColor } from "@/lib/tags";
import { formatDurationFr, nowMs } from "@/lib/wallclock";
import { Card } from "@/components/ui/Card";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Stagger, StaggerItem } from "@/components/motion";
import { BannerForm } from "@/components/BannerForm";
import { bannerUrlForDisplay } from "@/lib/banner-animation";
import { ColorPickerField } from "@/components/ColorPickerField";
import { FamilyImportForm } from "@/components/FamilyImportForm";
import { ApiErrorBanner } from "@/components/ApiErrorBanner";
import { CursorTrailToggle } from "@/components/CursorTrailToggle";
import { GamePreferencesForm } from "@/components/GamePreferencesForm";
import { visiblePreferenceGames } from "@/lib/game-suggestions";
import { PlayerEquipmentForm } from "@/components/PlayerEquipmentForm";
import { PcConfigForm } from "@/components/PcConfigForm";
import { PlayerMatchingForm } from "@/components/PlayerMatchingForm";
import { isPlayerMatchingEnabled } from "@/lib/player-matching-rules";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { GAMING_IDENTIFIER_FIELDS } from "@/lib/gaming-identifiers";
import { CONNECTION_LABELS, CONNECTION_TARGETS, isDiscordConnectionsScopeEnabled, prefillIdentifier, type ConnectionPlatform } from "@/lib/discord-connections";
import { clearConnectionSuggestionsAction, requestDiscordConnectionsAction } from "@/app/profil/discord-connections-actions";
import { updateGamingIdentifiersAction } from "@/app/profil/gaming-identifiers-actions";
import {
  AVAILABLE_NOTIFICATION_CATEGORIES,
  getUserNotificationPreferences,
  NOTIFICATION_CATEGORY_DETAILS,
} from "@/lib/notification-preferences";
import { resolveActiveCommunityId } from "@/lib/community-isolation";
import { saveGameStyleProfile } from "@/app/profil/game-style-actions";
import { WebPushSettings } from "@/components/WebPushSettings";
import { webPushConfig, webPushConfigIssue } from "@/lib/web-push-config";
import { leadingGameStyles } from "@/lib/game-style-quiz";
import { NotificationChannelPreferences } from "@/components/NotificationChannelPreferences";
import { GameLevelsSettings } from "@/components/GameLevelsSettings";
import { isGameLevelsEnabled } from "@/lib/game-levels-rules";
import { isAccountDeletionEnabled } from "@/lib/account-deletion-flag";
import { GAME_RANK_LABELS } from "@/lib/game-rank-import";

const GAME_STYLE_QUIZ_QUESTIONS = [
  { question: "Qu’est-ce qui te motive le plus pendant une partie ?", options: [["tryharder", "Atteindre l’objectif et gagner"], ["ambianceur", "Passer un bon moment ensemble"], ["stratege", "Trouver le meilleur plan"], ["chaos", "Tenter des choses inattendues"]] },
  { question: "Quand la famille est bloquée, tu as plutôt envie de…", options: [["tryharder", "Relancer l’effort pour avancer"], ["ambianceur", "Garder tout le monde de bonne humeur"], ["stratege", "Analyser les options et coordonner"], ["chaos", "Essayer une idée surprenante"]] },
  { question: "Dans un jeu que tu connais peu, tu préfères…", options: [["tryharder", "Apprendre vite les mécaniques pour progresser"], ["ambianceur", "Découvrir le jeu avec les autres"], ["stratege", "Comprendre les rôles et les possibilités"], ["chaos", "Explorer librement sans trop prévoir"]] },
  { question: "Ta soirée idéale ressemble plutôt à…", options: [["tryharder", "Des objectifs à relever"], ["ambianceur", "Des échanges et des rires"], ["stratege", "Des décisions à construire ensemble"], ["chaos", "Des rebondissements imprévisibles"]] },
] as const;
const GAME_STYLE_LABELS = { tryharder: "Tryharder", ambianceur: "Ambianceur", stratege: "Stratège", chaos: "Chaos" } as const;

/**
 * Onglet "Rappels perso" — en réalité tous les réglages de compte
 * (bannière, Steam, silence des rappels), pas seulement les rappels :
 * regroupés ici plutôt que dans une modal séparée pour le bouton
 * "Modifier" de l'en-tête, qui pointe directement vers cette route.
 */
const UPLOAD_FEEDBACK: Record<string, { text: string; className: string }> = {
  ok: { text: "Bannière mise à jour.", className: "bg-accent/10 text-accent" },
  erreur: { text: "Aucun fichier reçu, réessaie.", className: "bg-destructive/10 text-destructive" },
  "trop-lourd": {
    text: "Fichier trop lourd (5 Mo max).",
    className: "bg-destructive/10 text-destructive",
  },
  format: {
    text: "Format non supporté (jpg, png, webp ou gif uniquement).",
    className: "bg-destructive/10 text-destructive",
  },
  desactive: {
    text: "L’envoi de fichiers n’est pas disponible pour l’instant. Colle plutôt le lien d’une image, ou préviens un administrateur.",
    className: "bg-warning/10 text-warning",
  },
  echec: {
    text: "L’enregistrement n’a pas marché. Recharge la page puis réessaie.",
    className: "bg-destructive/10 text-destructive",
  },
};

/**
 * Fix bug remonté (Family re-sync) — messages du bouton "🔄
 * Resynchroniser Family". `resync_vide` ne veut PAS dire "erreur" : Steam
 * n'a simplement rien renvoyé de nouveau, cas attendu si le compte ne
 * partage pas ses jeux Family via l'API (limitation Steam, cf.
 * `resyncSteamFamilyAction`) — d'où le renvoi explicite vers le
 * copier-coller plutôt qu'un silence qui laisserait croire à une biblio
 * déjà à jour.
 */
const FAMILY_FEEDBACK: Record<string, { text: string; className: string }> = {
  resync_vide: {
    text: "Aucun nouveau jeu détecté — Steam ne partage pas les jeux Family via son API pour ce compte. Colle la liste depuis la page Steam Family ci-dessous.",
    className: "bg-warning/10 text-warning",
  },
  prive: {
    text: "Ton profil Steam est privé, impossible de vérifier les jeux Family.",
    className: "bg-warning/10 text-warning",
  },
  indisponible: {
    text: "Steam est temporairement indisponible, réessaie dans un instant.",
    className: "bg-destructive/10 text-destructive",
  },
  rate_limited: { text: RATE_LIMIT_MESSAGE, className: "bg-warning/10 text-warning" },
};

const CONNECTIONS_FEEDBACK: Record<string, string> = {
  ok: "Import terminé : consulte les suggestions dans tes identifiants de jeu.",
  consentement: "Coche la case d’accord pour lancer l’import.",
  effacees: "Suggestions effacées.",
  rate_limited: RATE_LIMIT_MESSAGE,
};

const IDENTIFIERS_FEEDBACK: Record<string, string> = {
  ok: "Tes identifiants de jeu ont été enregistrés.",
  invalide: "Utilise au maximum 100 caractères par identifiant, sur une seule ligne.",
  rate_limited: RATE_LIMIT_MESSAGE,
};

export type ParametresParams = {
  steam?: string;
  count?: string;
  upload?: string;
  family?: string;
  new?: string;
  notifications?: string;
  gouts?: string;
  materiel?: string;
  habitudes?: string;
  identifiants?: string;
  connexions?: string;
  niveaux?: string;
  q?: string;
  style?: string;
  pcConfig?: string;
};

/** Clés de retour (action serveur, Steam) qui concernent les blocs de l’onglet « Jeux et rôles ». */
export const JEUX_PARAM_KEYS = ["steam", "count", "family", "new", "gouts", "materiel", "habitudes", "identifiants", "connexions", "niveaux", "q", "style", "pcConfig"] as const;

/**
 * Corps partagé de `/profil/parametres` (onglet Réglages) et `/profil/jeux` (onglet Jeux et rôles) : les blocs existants
 * sont répartis entre les deux sans réécrire leur logique.
 */
export async function ParametresView({ params, group }: { params: ParametresParams; group: "jeux" | "reglages" }) {
  const user = await getCurrentUser();
  if (!user) redirect("/");
  // Même règle que `requireAdmin` : les pages /admin répondent 404 à tous les autres.
  const isAdmin = isAdminUser(user, await getEffectiveAdminDiscordIds());

  const { steam, count, upload, family, new: newCount, notifications, gouts, materiel, habitudes, identifiants, connexions, niveaux, q, style, pcConfig: pcConfigFeedback } = params;
  const connectionsEnabled = isDiscordConnectionsScopeEnabled();
  const suggestions = connectionsEnabled
    ? await prisma.platformConnectionSuggestion.findMany({ where: { userId: user.id }, select: { platform: true, value: true } })
    : [];
  const suggestionByField = new Map<string, string>();
  for (const suggestion of suggestions) {
    const field = CONNECTION_TARGETS[suggestion.platform as ConnectionPlatform];
    if (field) suggestionByField.set(field, suggestion.value);
  }
  const uploadFeedback = upload ? UPLOAD_FEEDBACK[upload] : undefined;
  const familyFeedback = family ? FAMILY_FEEDBACK[family] : undefined;

  // Sprint 3 (FEATURE 6) — tous les tags existants + ceux déjà attribués à
  // ce user, pour afficher les chips "actif"/"inactif".
  const [allTags, ownUserTags, storedNotificationPreferences, storedChannelPreferences, preferenceGames, gameRefusals, communityId, importedRanks] = await Promise.all([
    prisma.tag.findMany({ orderBy: { name: "asc" } }),
    prisma.userTag.findMany({ where: { userId: user.id }, select: { tagId: true } }),
    prisma.userNotificationPreference.findMany({ where: { userId: user.id } }),
    prisma.userNotificationChannelPreference.findMany({ where: { userId: user.id }, select: { category: true, channel: true, enabled: true } }),
    visiblePreferenceGames(user.id),
    prisma.userGameRefusal.findMany({ where: { userId: user.id }, select: { gameId: true, game: { select: { name: true } } }, orderBy: [{ createdAt: "desc" }, { gameId: "asc" }] }),
    resolveActiveCommunityId(user.id),
    prisma.userGameRank.findMany({ where: { userId: user.id }, orderBy: [{ gameCode: "asc" }, { provider: "asc" }] }),
  ]);
  const pcConfig = await prisma.userPcConfig.findUnique({ where: { userId: user.id } });
  const gameStyle = communityId ? await prisma.gameStyleProfile.findUnique({ where: { communityId_userId: { communityId, userId: user.id } } }) : null;
  const quizLeaders = gameStyle ? leadingGameStyles({ tryharder: gameStyle.tryharder, ambianceur: gameStyle.ambianceur, stratege: gameStyle.stratege, chaos: gameStyle.chaos }).map((axis) => GAME_STYLE_LABELS[axis]) : [];
  const notificationPreferences = await getUserNotificationPreferences({
    silenceReminders: user.silenceReminders,
    notificationPreferences: storedNotificationPreferences,
  });
  const ownTagIds = new Set(ownUserTags.map((t) => t.tagId));

  const jeuxBlocks = (
    <>
      <StaggerItem><Card className="flex flex-col gap-4">
        <h2 className="font-semibold">Mon style de jeu en famille</h2>
        <p className="text-sm text-muted">Évalue chaque tendance de 0 (pas du tout) à 5 (beaucoup). Ces préférences servent à équilibrer les familles de ta communauté.</p>
        {style === "ok" && <p role="status" className="text-sm text-accent">Profil enregistré.</p>}
        {style === "quiz_ok" && <p role="status" className="text-sm text-accent">Quiz enregistré : {quizLeaders.length > 0 ? quizLeaders.length === 1 ? `ton style dominant est ${quizLeaders[0]}` : `ton profil est mixte (${quizLeaders.join(" / ")})` : "profil prêt"}. Tu peux toujours ajuster les scores manuellement.</p>}
        {style === "invalide" && <p role="alert" className="text-sm text-destructive">Choisis une valeur entre 0 et 5 pour chaque tendance.</p>}
        {!communityId ? <p className="text-sm text-muted">Choisis une communauté active pour enregistrer ton profil.</p> : <>
          <form action={saveGameStyleProfile} className="flex flex-col gap-3">
            <p className="text-sm text-muted">Quiz rapide : choisis la réponse qui te ressemble le plus. Chaque réponse ajoute un point au style associé ; les égalités donnent un profil mixte. Les scores servent à équilibrer la roulette et restent modifiables ci-dessous.</p>
            <input type="hidden" name="quiz" value="true" />
            {GAME_STYLE_QUIZ_QUESTIONS.map(({ question, options }, index) => <label key={question} className="flex flex-col gap-1 text-sm"><span>{index + 1}. {question}</span><select name="quizAnswer" required defaultValue="" className="min-h-11 rounded-lg border border-border bg-background px-3 text-base text-foreground"><option value="" disabled>Choisir une réponse</option>{options.map(([axis, label]) => <option key={axis} value={axis}>{label}</option>)}</select></label>)}
            <Button type="submit" variant="primary">Calculer mon profil</Button>
          </form>
          <details className="border-t border-border pt-4">
            <summary className="cursor-pointer text-sm font-medium">Modifier mes scores manuellement</summary>
            <form action={saveGameStyleProfile} className="mt-3 flex flex-col gap-3">
              {([["tryharder", "Tryharder"], ["ambianceur", "Ambianceur"], ["stratege", "Stratège"], ["chaos", "Chaos"]] as const).map(([key, label]) => <label key={key} className="flex items-center justify-between gap-4 text-sm"><span>{label}</span><input aria-label={label} name={key} type="number" min="0" max="5" required defaultValue={gameStyle?.[key] ?? 0} className="w-20 rounded-lg border border-border bg-background px-3 py-2" /></label>)}
              <Button type="submit" variant="primary">Enregistrer mon style</Button>
            </form>
          </details>
        </>}
      </Card></StaggerItem>
      <StaggerItem><GamePreferencesForm user={user} games={preferenceGames} refusals={gameRefusals} feedback={gouts} /></StaggerItem>
      <StaggerItem><PlayerEquipmentForm user={user} feedback={materiel} /></StaggerItem>
      <StaggerItem><PcConfigForm config={pcConfig} feedback={pcConfigFeedback} /></StaggerItem>
      {isPlayerMatchingEnabled() && <StaggerItem><PlayerMatchingForm user={user} feedback={habitudes} /></StaggerItem>}
      {connectionsEnabled && <StaggerItem>
        <Card className="flex flex-col gap-3">
          <h2 className="font-semibold">Importer mes comptes de jeu depuis Discord</h2>
          {connexions && CONNECTIONS_FEEDBACK[connexions] && <p role="status" className="text-sm">{CONNECTIONS_FEEDBACK[connexions]}</p>}
          <p className="text-sm text-muted">Facultatif. Discord te redemandera ton accord pour partager la liste de tes comptes liés (Xbox, PlayStation, Epic Games, Battle.net, Riot Games, Steam). GameNight ne s’en sert que pour te proposer de préremplir tes identifiants ci-dessous : rien n’est enregistré sans ta validation, et le jeton Discord n’est pas conservé.</p>
          <form action={requestDiscordConnectionsAction} className="flex flex-col gap-3">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" className="mt-1" /><span>J’accepte que GameNight lise mes comptes liés sur Discord, une fois, pour me suggérer mes identifiants.</span></label>
            <Button type="submit" variant="secondary">Autoriser et importer</Button>
          </form>
          {suggestions.length > 0 && <div className="flex flex-col gap-2">
            <p className="text-sm">Comptes trouvés : {suggestions.map(suggestion => CONNECTION_LABELS[suggestion.platform as ConnectionPlatform] ?? suggestion.platform).join(", ")}. Les champs vides ci-dessous sont préremplis.</p>
            <form action={clearConnectionSuggestionsAction}><Button type="submit" variant="ghost" size="sm">Effacer ces suggestions</Button></form>
          </div>}
        </Card>
      </StaggerItem>}
      {isGameLevelsEnabled() && <StaggerItem><GameLevelsSettings userId={user.id} feedback={niveaux} query={q} /></StaggerItem>}
      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold">Mes identifiants de jeu</h2>
          <p className="text-sm text-muted">Ces identifiants facultatifs sont visibles par les membres autorisés à consulter ta fiche. Leur existence n’est pas vérifiée. Riot ID, FACEIT et Hypixel servent à importer un rang public quand l’interrupteur correspondant est actif. Laisse un champ vide pour l’effacer ; ton compte Steam se gère dans la section Steam.</p>
          {identifiants && IDENTIFIERS_FEEDBACK[identifiants] && <p role={identifiants === "ok" ? "status" : "alert"} className="text-sm">
            {IDENTIFIERS_FEEDBACK[identifiants]}
          </p>}
          <form action={updateGamingIdentifiersAction} className="flex flex-col gap-4">
            {GAMING_IDENTIFIER_FIELDS.map(({ key, label }) => <div key={key}>
              <label htmlFor={`gaming-${key}`} className="mb-1 block text-sm font-medium">{label}</label>
              <input id={`gaming-${key}`} name={key} type="text" maxLength={100} autoComplete="off" defaultValue={prefillIdentifier(user[key], suggestionByField.get(key)).value} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground focus-visible:outline-2 focus-visible:outline-accent" />
              {prefillIdentifier(user[key], suggestionByField.get(key)).suggested && <p className="mt-1 text-xs text-muted">Suggéré par ta connexion Discord : modifie-le si besoin, il n’est enregistré que si tu valides le formulaire.</p>}
            </div>)}
            <Button type="submit" variant="primary">Enregistrer mes identifiants</Button>
          </form>
          {importedRanks.length > 0 && <div className="border-t border-border pt-3"><h3 className="text-sm font-medium">Derniers rangs importés</h3><ul className="mt-2 grid gap-1 text-sm">{importedRanks.map(entry => <li key={`${entry.gameCode}:${entry.provider}`}>{GAME_RANK_LABELS[entry.gameCode] ?? entry.gameCode} · {entry.rank}{entry.division ? ` ${entry.division}` : ""} · {entry.provider} · {entry.fetchedAt.toLocaleDateString("fr-FR")}</li>)}</ul><p className="mt-2 text-xs text-muted">Le compte externe n’est pas vérifié. Le niveau de jeu déclaratif reste disponible.</p></div>}
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Compte Steam</h2>

          {steam === "erreur" && (
            <p className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              La vérification Steam a échoué. Réessaie.
            </p>
          )}
          {steam === "indisponible" && (
            <ApiErrorBanner
              message="Données Steam temporairement indisponibles."
              onRetry={user.steamId64 ? reimportSteamLibrary : undefined}
            />
          )}
          {steam === "rate_limited" && (
            <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
              {RATE_LIMIT_MESSAGE}
            </p>
          )}
          {steam === "importe" && (
            <p className="rounded-lg bg-accent/10 p-3 text-sm text-accent">
              Bibliothèque Steam importée
              {count ? ` (${count} ${plural(Number(count), "jeu", "jeux")})` : ""}.
            </p>
          )}
          {steam === "prive" && user.steamId64 && (
            <p className="rounded-lg bg-warning/10 p-3 text-sm text-warning">
              Ton profil Steam est privé, la bibliothèque ne peut pas être
              importée.{" "}
              <a
                href={steamPrivacySettingsUrl(user.steamId64)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-2"
              >
                Régler la confidentialité de mon profil Steam
              </a>
              , puis réimporte depuis cette page.
            </p>
          )}

          {user.steamId64 ? (
            <>
              <p className="text-sm text-muted">
                Compte Steam lié ({user.steamId64}) — bibliothèque{" "}
                {user.steamPublic ? "publique" : "privée ou inconnue"}.
              </p>
              {/* Fix bug remonté — indicateur de fraîcheur, posé par
                  `importSteamLibrary` à chaque sync (lien, réimport manuel,
                  cron quotidien, resync Family). */}
              <p className="text-xs text-faint">
                {user.steamLastSyncAt
                  ? `Dernière sync : il y a ${formatDurationFr(nowMs() - user.steamLastSyncAt.getTime())}`
                  : "Jamais synchronisée."}
              </p>
              <form action={reimportSteamLibrary}>
                <Button type="submit" fullWidthOnMobile>
                  Réimporter ma bibliothèque Steam
                </Button>
              </form>
            </>
          ) : (
            <>
              <p className="text-sm text-muted">
                Lie ton compte Steam pour importer automatiquement les jeux
                que tu possèdes.
                {isSteamShareDefaultEnabled() && " La liaison active aussi le partage de ton activité Steam (détail ci-dessous) : tu peux le couper en un clic."}
              </p>
              {/* `<a>` et pas un lien Next : il appellerait la route deux fois (préchargement puis clic), et chaque
                  appel remplace le cookie `state` (#1198). */}
              <a
                href="/api/steam/link"
                className="gn-button gn-button-secondary inline-flex w-full items-center justify-center rounded-lg border-2 border-border bg-[#1b2838] px-5 py-3 text-base font-semibold text-white transition-colors hover:bg-[#2a3f5a] sm:w-auto sm:py-2.5 sm:text-sm"
              >
                Lier mon compte Steam
              </a>
            </>
          )}

          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <h3 className="text-sm font-semibold text-foreground">Partager mon activité Steam</h3>
            <p className="text-sm text-muted">
              Ce réglage unique contrôle tout ce que GameNight lit sur ton activité Steam : « En jeu maintenant » et ta dernière activité sur la page des potes, l’XP de ton temps de jeu (tes 3 premières heures par jour comptent à 100 % et les 3 suivantes à 50 %, avec un bonus quand deux potes qui partagent aussi leur activité jouent au même jeu), la validation automatique des défis Tower mesurés par Steam, et la resynchronisation périodique de ta bibliothèque.
            </p>
            <p className="text-sm text-muted">
              {isSteamShareDefaultEnabled() ? "Actif par défaut quand Steam est lié : tu peux t’y opposer à tout moment. Sans ce partage," : "Désactivé par défaut : sans ce réglage,"} GameNight ne lit plus ton activité Steam en arrière-plan, ne l’affiche pas aux autres et ne s’en sert pas pour l’XP ; tes défis Tower passent alors par une preuve et un vote, et ta bibliothèque ne se met à jour que quand tu cliques sur « Réimporter ma bibliothèque Steam ». Tes détails de jeu Steam doivent être publics pour que GameNight les voie. Tu peux l’arrêter à tout moment ; l’XP déjà gagnée est conservée.
            </p>
            {!isSteamPlayXpEnabled() && (
              <p className="text-xs text-faint">L’XP Steam n’est pas encore ouverte : le réglage s’applique déjà à tout le reste, mais ne rapporte pas d’XP pour l’instant.</p>
            )}
            {!user.steamPlayXpEnabled && (!user.steamId64 || !user.steamPublic) ? (
              <>
                <Button type="button" variant="secondary" disabled fullWidthOnMobile>
                  Partager mon activité Steam
                </Button>
                <p className="text-xs text-faint">
                  Indisponible : lie ton compte Steam et rends les détails de tes jeux publics (puis réimporte ta bibliothèque) pour l’activer.
                </p>
              </>
            ) : (
              <form action={toggleSteamPlayXp}>
                <Button type="submit" variant="secondary" fullWidthOnMobile>
                  {user.steamPlayXpEnabled ? "Ne plus partager mon activité Steam" : "Partager mon activité Steam"}
                </Button>
              </form>
            )}
            {user.steamPlayXpEnabled && (
              <p className="text-xs text-faint">Activé : ton activité Steam est partagée ; l’XP éventuelle est créditée sur chacun des serveurs dont tu es membre.</p>
            )}
          </div>
        </Card>
      </StaggerItem>

      {/* Même interrupteur éteint, un accord déjà donné doit pouvoir être retiré. */}
      {(isDiscordPlayEnabled() || user.discordPlayEnabled) && (
        <StaggerItem>
          <DiscordPlayCard
            consented={user.discordPlayEnabled}
            open={isDiscordPlayEnabled()}
            voice={isDiscordVoicePartyEnabled()}
            evenings={user.discordPlayEnabled ? await myVoiceEvenings(user.id) : []}
            action={toggleDiscordPlay}
          />
        </StaggerItem>
      )}

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Bibliothèque Steam Family</h2>

          {familyFeedback && (
            <p className={`rounded-lg p-3 text-sm ${familyFeedback.className}`}>
              {familyFeedback.text}
            </p>
          )}
          {family === "resync_ok" && (
            <p className="rounded-lg bg-accent/10 p-3 text-sm text-accent">
              {newCount} {plural(Number(newCount), "nouveau", "nouveaux")} {plural(Number(newCount), "jeu", "jeux")} {plural(Number(newCount), "importé")}.
            </p>
          )}

          {user.steamId64 && (
            <form action={resyncSteamFamilyAction}>
              <Button type="submit" variant="secondary" fullWidthOnMobile>
                🔄 Resynchroniser Family
              </Button>
            </form>
          )}

          <FamilyImportForm />
        </Card>
      </StaggerItem>
    </>
  );
  const reglagesBlocks = (
    <>
      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Bannière de profil</h2>
          {uploadFeedback && (
            <p className={`rounded-lg p-3 text-sm ${uploadFeedback.className}`}>
              {uploadFeedback.text}
            </p>
          )}
          <BannerForm
            initialUrl={user.bannerUrl}
            initialPreviewUrl={bannerUrlForDisplay({ userId: user.id, bannerUrl: user.bannerUrl, xpLifetime: user.xpLifetime })}
            uploadEnabled={!!process.env.BLOB_READ_WRITE_TOKEN}
          />
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Notifications push</h2>
          <WebPushSettings publicKey={webPushConfig(process.env)?.publicKey ?? null} misconfigured={webPushConfigIssue(process.env)?.code === "invalid" || webPushConfigIssue(process.env)?.code === "incomplete"} />
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Ma couleur</h2>
          <p className="text-sm text-muted">
            Ta couleur perso, visible sur le calendrier, ta bannière (sans
            image), ta fiche pote, tes votes et le classement.
          </p>
          <ColorPickerField currentColor={user.color} />
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Mes tags</h2>
          <p className="text-sm text-muted">
            Utilisés à la création d&apos;une soirée pour cocher d&apos;un
            coup tous les potes d&apos;un même tag (ex. sélectionner
            &laquo;&nbsp;FPS&nbsp;&raquo; pour prévenir tous les joueurs
            FPS).
          </p>
          <div className="flex flex-wrap gap-2">
            {allTags.map((tag) => {
              const active = ownTagIds.has(tag.id);
              const color = tagColor(tag.name);
              return (
                <form key={tag.id} action={toggleUserTagAction}>
                  <input type="hidden" name="tagId" value={tag.id} />
                  <button
                    type="submit"
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${active ? "gn-tag" : ""}`}
                    style={
                      active
                        ? {
                            backgroundColor: `color-mix(in srgb, ${color} 20%, transparent)`,
                            borderColor: color,
                            "--tag": color,
                          } as CSSProperties
                        : { borderColor: "var(--border)", color: "var(--muted)" }
                    }
                  >
                    {tag.name}
                  </button>
                </form>
              );
            })}
          </div>
          <form action={createTagAction} className="flex gap-2">
            <input
              type="text"
              name="name"
              maxLength={24}
              aria-label="Nom du nouveau tag"
              placeholder="Nouveau tag (ex. Retro)"
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <Button type="submit" variant="secondary" size="sm">
              + Ajouter
            </Button>
          </form>
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Notifications personnelles</h2>
          <p className="text-sm text-muted">
            Désactiver une catégorie supprime ses mentions Discord, ses messages privés et ses
            notifications dans l&apos;application. Les publications collectives restent visibles dans
            les salons, sans te mentionner.
          </p>
          {notifications === "ok" && (
            <p role="status" className="rounded-lg bg-accent/10 p-3 text-sm text-accent">
              Préférences enregistrées.
            </p>
          )}
          {notifications && notifications !== "ok" && (
            <p role="alert" className="rounded-lg bg-destructive/10 p-3 text-sm text-destructive">
              {notifications === "rate_limited"
                ? RATE_LIMIT_MESSAGE
                : notifications === "invalide"
                  ? "Réglage invalide. Recharge la page puis réessaie."
                  : "Impossible d’enregistrer ce réglage. Réessaie dans un instant."}
            </p>
          )}
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border">
            {AVAILABLE_NOTIFICATION_CATEGORIES.map((category) => {
              const enabled = notificationPreferences[category];
              const details = NOTIFICATION_CATEGORY_DETAILS[category];
              return (
                <div key={category} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-medium text-foreground">{details.label}</p>
                    <p className="text-sm text-muted">{details.description}</p>
                    <p className="mt-1 text-xs text-faint">
                      État enregistré : {enabled ? "activées" : "désactivées"}
                    </p>
                  </div>
                  <form action={updateNotificationPreferenceAction}>
                    <input type="hidden" name="category" value={category} />
                    <input type="hidden" name="enabled" value={String(!enabled)} />
                    <Button type="submit" variant="secondary" size="sm" fullWidthOnMobile aria-label={`${enabled ? "Désactiver" : "Activer"} les notifications personnelles : ${details.label}`}>
                      {enabled ? "Désactiver" : "Activer"}
                    </Button>
                  </form>
                </div>
              );
            })}
          </div>
          <NotificationChannelPreferences preferences={storedChannelPreferences} />
          <p className="text-xs text-faint">
            D’autres notifications de récompense (comme les superlatifs) et récapitulatifs seront ajoutées lorsque
            tous leurs chemins d’envoi appliqueront réellement ces préférences.
          </p>
          {isAdmin && <>
            <ButtonLink href="/admin?tab=messages" variant="ghost" size="sm">
              Gérer les messages de rappel →
            </ButtonLink>
            <ButtonLink href="/admin?tab=superlatifs" variant="ghost" size="sm">
              Gérer les récompenses →
            </ButtonLink>
            <ButtonLink href="/admin?tab=badges" variant="ghost" size="sm">
              Gérer les badges →
            </ButtonLink>
          </>}
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Sons</h2>
          <p className="text-sm text-muted">
            {user.soundEnabled
              ? "Un son joue lors des célébrations (passage de niveau d’XP, badge débloqué, soirée validée)."
              : "Les célébrations restent visibles (confettis, notifications) mais sans son."}
          </p>
          <form action={toggleSoundEnabled}>
            <Button type="submit" variant="secondary" fullWidthOnMobile>
              {user.soundEnabled ? "🔇 Couper les sons" : "🔊 Activer les sons"}
            </Button>
          </form>
        </Card>
      </StaggerItem>

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Effets visuels</h2>
          <p className="text-sm text-muted">
            Une traînée de points violets suit ta souris sur desktop (design de
            fond). Purement cosmétique, réglage gardé sur cet appareil
            uniquement.
          </p>
          <CursorTrailToggle />
        </Card>
      </StaggerItem>

      {isAccountDeletionEnabled() && (
        <StaggerItem>
          <Card className="flex flex-col gap-4">
            <h2 className="font-semibold text-foreground">Mon compte et mes données</h2>
            <p className="text-sm text-muted">
              Télécharge une copie de tes données, ou supprime ton compte (définitif).
            </p>
            <ButtonLink href="/profil/compte" variant="secondary" fullWidthOnMobile>
              Gérer mon compte
            </ButtonLink>
          </Card>
        </StaggerItem>
      )}

      <StaggerItem>
        <Card className="flex flex-col gap-4">
          <h2 className="font-semibold text-foreground">Aide</h2>
          <p className="text-sm text-muted">
            Un rappel rapide de comment fonctionne chaque partie de
            l&apos;app.
          </p>
          <ButtonLink href="/guide" variant="secondary" fullWidthOnMobile>
            📖 Comment ça marche
          </ButtonLink>
        </Card>
      </StaggerItem>
    </>
  );

  return (
    <Stagger className="flex flex-col gap-6">
      {group === "jeux" ? jeuxBlocks : reglagesBlocks}
    </Stagger>
  );
}
