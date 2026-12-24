import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import { isTombstoneDiscordId, TOMBSTONE_DISCORD_ID_PREFIX } from "@/lib/account-deletion-plan";
import {
  DiscordTokenEncryptionKeyError,
  encryptToken,
  getEncryptionKey,
  isLegacyToken,
  resolveStoredToken,
} from "@/lib/discord-token-crypto";

/**
 * Réplique exactement le mapping avatar/nom du provider Discord next-auth
 * (`@auth/core/providers/discord.ts`, fonction `profile()`) — utilisé ici
 * pour rafraîchir `discordAvatar`/`discordName` en dehors du flux OAuth
 * initial (callback `signIn`), qui ne se redéclenche pas tant que le JWT
 * de session reste valide (jusqu'à 30 jours par défaut chez Auth.js).
 * Sans ce rafraîchissement périodique, un changement d'avatar/pseudo côté
 * Discord ne serait répercuté qu'à la prochaine reconnexion OAuth
 * complète — potentiellement des semaines plus tard. Toute divergence
 * avec le mapping du provider casserait la cohérence entre l'avatar posé
 * à la connexion et celui posé ici.
 */
function discordAvatarUrl(id: string, avatar: string | null, discriminator: string): string {
  if (avatar === null) {
    const defaultAvatarNumber =
      discriminator === "0" ? Number(BigInt(id) >> BigInt(22)) % 6 : parseInt(discriminator) % 5;
    return `https://cdn.discordapp.com/embed/avatars/${defaultAvatarNumber}.png`;
  }
  const format = avatar.startsWith("a_") ? "gif" : "png";
  return `https://cdn.discordapp.com/avatars/${id}/${avatar}.${format}`;
}

/**
 * Délai maximal d'un appel HTTP Discord de ce cron. Sans lui, un appel
 * bloqué figeait tout le lot jusqu'à la coupure de la fonction ; un
 * dépassement lève une erreur, comptée en échec pour CE compte seulement
 * (try/catch par utilisateur), et le lot continue.
 */
const DISCORD_HTTP_TIMEOUT_MS = 10_000;
/** Budget d'un passage complet, sous le `maxDuration` de 300 s de la route : hors Vercel, seul ce budget l'arrête. */
export const PROFILE_REFRESH_BUDGET_MS = 240_000;

interface DiscordSelfResponse {
  id: string;
  username: string;
  global_name: string | null;
  discriminator: string;
  avatar: string | null;
}

interface DiscordTokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

/**
 * Rafraîchit un jeton d'accès Discord expiré (~1h de durée de vie côté
 * Discord) via son `refresh_token` — `POST /oauth2/token`,
 * `grant_type=refresh_token`, authentifié avec les identifiants de
 * l'appli (`DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET`, déjà utilisés par
 * le provider next-auth). Discord fait tourner le `refresh_token` à
 * chaque utilisation (l'ancien devient invalide) — l'appelant DOIT
 * toujours persister la nouvelle paire retournée, jamais réutiliser
 * l'ancienne. `null` en cas d'échec (refresh_token révoqué/expiré côté
 * Discord — l'utilisateur devra se reconnecter normalement pour en
 * obtenir un nouveau, ce cron ne peut rien faire de plus pour lui).
 */
async function refreshDiscordAccessToken(
  refreshToken: string
): Promise<DiscordTokenResponse | "rate_limited" | "revoked" | null> {
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const res = await fetch("https://discord.com/api/v10/oauth2/token", {
    method: "POST",
    signal: AbortSignal.timeout(DISCORD_HTTP_TIMEOUT_MS),
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });
  if (res.status === 429) return "rate_limited";
  if (res.status === 400) {
    // Échec définitif propre à CE jeton (révoqué, expiré ou rotation
    // perdue) : Discord répond 400 `{"error":"invalid_grant"}`. Le
    // réessayer à chaque passage ne réussira jamais.
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    if (body?.error === "invalid_grant") return "revoked";
  }
  if (!res.ok) return null;

  return (await res.json()) as DiscordTokenResponse;
}

// Marge de sécurité avant `discordTokenExpiresAt` : rafraîchit un peu en
// avance plutôt que d'attendre l'expiration exacte, pour ne jamais tenter
// `/users/@me` avec un jeton qui vient tout juste d'expirer entre la
// lecture en base et l'appel réseau.
const TOKEN_REFRESH_SAFETY_MARGIN_MS = 5 * 60 * 1000;

interface OAuthProfileUser {
  discordId: string;
  discordName: string;
  discordAvatar: string | null;
}

/**
 * Fix bug remonté (cron avatars Discord silencieux) — approche
 * privilégiée : réutilise le VRAI jeton OAuth de chaque utilisateur
 * (`User.discordAccessToken`/`discordRefreshToken`, persistés par
 * `auth.ts` à chaque vraie reconnexion, cf. schema.prisma) au lieu du
 * jeton du bot de l'appli (`refreshAllDiscordProfilesViaBotFor` plus bas,
 * gardée en repli ciblé — voir `refreshAllDiscordProfiles`). Rafraîchit le
 * jeton d'accès si besoin (`refreshDiscordAccessToken`) avant d'appeler
 * `/users/@me`, et persiste la nouvelle paire de jetons à chaque
 * rotation (Discord invalide l'ancien `refresh_token` à chaque usage).
 * Ignore silencieusement les users sans `discordRefreshToken` en base
 * (pas encore reconnectés depuis ce déploiement) — comptés à part
 * (`skipped`) plutôt que mélangés aux échecs réels.
 *
 * Chiffrement (PR "Chiffrement des jetons OAuth Discord") :
 * - La clé (`getEncryptionKey`) est validée UNE SEULE FOIS avant la boucle
 *   — jamais par utilisateur — et TOUJOURS avant le premier appel réseau
 *   vers Discord. Si elle est absente/invalide, aucun appel `/users/@me`
 *   ni `/oauth2/token` n'est tenté : tous les jetons stockés sont traités
 *   comme illisibles cette exécution (voir `unreadableUsers` ci-dessous),
 *   un seul log clair au lieu d'un par utilisateur.
 * - Un jeton stocké illisible (enveloppe invalide, mauvaise clé) pour UN
 *   utilisateur ne bloque jamais le traitement des autres — même
 *   `try/catch` par utilisateur qu'avant, `resolveStoredToken` ne lève de
 *   toute façon jamais d'exception pour un problème de donnée.
 * - Lors d'une rotation, Discord répond avec la nouvelle paire complète :
 *   les DEUX valeurs sont chiffrées, puis persistées en un seul `update`
 *   Prisma — jamais l'une sans l'autre.
 * - `unreadableUsers` (jeton présent en base mais illisible cette
 *   exécution, quelle qu'en soit la cause) est distinct de `skipped`
 *   (jeton absent) : `refreshAllDiscordProfiles` bascule CES deux
 *   catégories vers le repli bot, pas seulement la seconde — une colonne
 *   non nulle mais illisible ne doit jamais empêcher le repli.
 */
export async function refreshAllDiscordProfilesViaOAuth(deadlineMs = Date.now() + PROFILE_REFRESH_BUDGET_MS): Promise<{
  checked: number;
  updated: number;
  failed: number;
  skipped: number;
  unreadable: number;
  /** Jetons `invalid_grant` effacés ce passage (compte basculé vers le repli bot). */
  revoked: number;
  unreadableUsers: OAuthProfileUser[];
  /** Discord a répondu 429 : le lot s'est arrêté, le reste est repris au passage horaire suivant. */
  rateLimited: boolean;
}> {
  // Comptes anonymisés (`discordId` = `deleted:…`, docs/SUPPRESSION_COMPTE.md) exclus de la sélection :
  // ce ne sont plus des identifiants Discord, tout appel OAuth/bot finirait en 400.
  const users = (
    await prisma.user.findMany({
      where: {
        discordRefreshToken: { not: null },
        NOT: { discordId: { startsWith: TOMBSTONE_DISCORD_ID_PREFIX } },
      },
      select: {
        discordId: true,
        discordName: true,
        discordAvatar: true,
        discordAccessToken: true,
        discordRefreshToken: true,
        discordTokenExpiresAt: true,
      },
    })
  ).filter((u) => !isTombstoneDiscordId(u.discordId));
  logger.info("discord-profile", `Cron OAuth : ${users.length} utilisateur(s) avec jeton stocké.`);

  let encryptionKey;
  try {
    encryptionKey = getEncryptionKey();
  } catch (error) {
    // Erreur de configuration globale (pas par ligne) — un seul log,
    // aucun appel Discord tenté, tout le monde bascule vers le repli bot
    // (voir `refreshAllDiscordProfiles`) plutôt que de tenter puis
    // échouer N fois de suite pour la même raison.
    const reason = error instanceof DiscordTokenEncryptionKeyError ? "configuration absente/invalide" : "inconnue";
    logger.error(
      "discord-profile",
      `Clé de chiffrement des jetons Discord indisponible (${reason}) — bascule repli bot pour tous les jetons stockés.`
    );
    return {
      checked: users.length,
      updated: 0,
      failed: 0,
      skipped: 0,
      unreadable: users.length,
      revoked: 0,
      unreadableUsers: users.map((u) => ({
        discordId: u.discordId,
        discordName: u.discordName,
        discordAvatar: u.discordAvatar,
      })),
      rateLimited: false,
    };
  }

  let updated = 0;
  let failed = 0;
  let skipped = 0;
  let unreadable = 0;
  let revoked = 0;
  let rateLimited = false;
  const unreadableUsers: OAuthProfileUser[] = [];

  for (const user of users) {
    if (Date.now() >= deadlineMs) {
      logger.warn("discord-profile", "Budget de temps atteint (OAuth) : profils restants au prochain passage.");
      break;
    }
    // Défense en profondeur : jamais de renouvellement ni d'appel `/users/@me` pour un identifiant anonymisé.
    if (isTombstoneDiscordId(user.discordId)) continue;
    try {
      const storedRefresh = resolveStoredToken(user.discordRefreshToken, encryptionKey);
      if (!storedRefresh.ok) {
        // Enveloppe invalide ou mauvaise clé pour CE jeton précis (pas un
        // problème de configuration globale, déjà écarté ci-dessus) —
        // candidat au repli bot, jamais compté "skipped" (réservé à
        // l'absence pure et simple de jeton en base).
        unreadable += 1;
        unreadableUsers.push({
          discordId: user.discordId,
          discordName: user.discordName,
          discordAvatar: user.discordAvatar,
        });
        logger.warn(
          "discord-profile",
          `Jeton de renouvellement illisible pour ${user.discordId} (enveloppe invalide ou déchiffrement impossible) — repli bot si disponible.`,
          { discordId: user.discordId }
        );
        continue;
      }

      const storedAccess = user.discordAccessToken
        ? resolveStoredToken(user.discordAccessToken, encryptionKey)
        : { ok: false as const };
      let accessToken = storedAccess.ok ? storedAccess.value : null;

      const isExpiredOrSoon =
        !accessToken ||
        !user.discordTokenExpiresAt ||
        user.discordTokenExpiresAt.getTime() - Date.now() < TOKEN_REFRESH_SAFETY_MARGIN_MS;

      if (isExpiredOrSoon) {
        const refreshed = await refreshDiscordAccessToken(storedRefresh.value);
        if (refreshed === "rate_limited") {
          // 429 : continuer ne ferait qu'aggraver la limite (et allonger le
          // blocage) — on arrête le lot, le prochain passage horaire reprend.
          rateLimited = true;
          logger.warn("discord-profile", "Discord a répondu 429 (renouvellement de jeton) — lot OAuth interrompu.");
          break;
        }
        if (refreshed === "revoked") {
          // `invalid_grant` : jeton définitivement inutilisable. On efface
          // la paire stockée (compare-and-set sur la valeur lue, pour ne
          // jamais écraser un jeton neuf posé par une reconnexion entre-
          // temps) : le compte sort du lot OAuth, passe au repli bot dès ce
          // passage (`discordRefreshToken: null`) et retrouve un jeton à sa
          // prochaine vraie connexion (`auth.ts`). Un seul log par compte.
          await prisma.user.updateMany({
            where: { discordId: user.discordId, discordRefreshToken: user.discordRefreshToken },
            data: { discordAccessToken: null, discordRefreshToken: null, discordTokenExpiresAt: null },
          });
          revoked += 1;
          logger.warn(
            "discord-profile",
            `Jeton OAuth Discord révoqué pour ${user.discordId} (invalid_grant) — jetons effacés, repli bot jusqu'à la prochaine connexion.`,
            { discordId: user.discordId }
          );
          continue;
        }
        if (!refreshed) {
          // Échec transitoire ou de configuration (5xx, 401 client…) — rien à faire
          // ici, l'utilisateur redonnera un jeton valide à sa prochaine
          // vraie reconnexion (callback `jwt` dans auth.ts).
          failed += 1;
          logger.error(
            "discord-profile",
            `Rafraîchissement du jeton OAuth échoué pour ${user.discordId} — profil ignoré.`,
            { discordId: user.discordId }
          );
          continue;
        }
        accessToken = refreshed.access_token;
        // Chiffre les DEUX valeurs avant d'écrire — un seul `update`
        // Prisma pour la paire complète, jamais l'une sans l'autre.
        try {
          await prisma.user.update({
            where: { discordId: user.discordId },
            data: {
              discordAccessToken: encryptToken(refreshed.access_token, encryptionKey),
              discordRefreshToken: encryptToken(refreshed.refresh_token, encryptionKey),
              discordTokenExpiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
            },
          });
        } catch (error) {
          // Discord a déjà invalidé l'ancien refresh_token : la nouvelle paire
          // est perdue et le prochain passage obtiendra invalid_grant. Log
          // distinct pour reconnaître ce cas, puis l'erreur suit son cours.
          logger.error(
            "discord-profile",
            `Rotation du jeton OAuth perdue pour ${user.discordId} : écriture en base échouée après un renouvellement réussi.`,
            { discordId: user.discordId }
          );
          throw error;
        }
      } else {
        await encryptLegacyTokens(user, accessToken, storedRefresh.value, encryptionKey);
      }

      if (!accessToken) {
        skipped += 1;
        continue;
      }

      const res = await fetch("https://discord.com/api/v10/users/@me", {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(DISCORD_HTTP_TIMEOUT_MS),
      });
      if (res.status === 429) {
        rateLimited = true;
        logger.warn("discord-profile", "Discord a répondu 429 (GET /users/@me) — lot OAuth interrompu.", {
          retryAfter: res.headers.get("retry-after"),
        });
        break;
      }
      if (!res.ok) {
        failed += 1;
        const body = await res.text().catch(() => "");
        logger.error(
          "discord-profile",
          `GET /users/@me a répondu ${res.status} pour ${user.discordId} — profil ignoré.`,
          { discordId: user.discordId, status: res.status, body: body.slice(0, 300) }
        );
        continue;
      }

      const profile = (await res.json()) as DiscordSelfResponse;
      const freshName = profile.global_name ?? profile.username;
      const freshAvatar = discordAvatarUrl(profile.id, profile.avatar, profile.discriminator);
      if (freshName === user.discordName && freshAvatar === user.discordAvatar) continue;

      await prisma.user.update({
        where: { discordId: user.discordId },
        data: { discordName: freshName, discordAvatar: freshAvatar },
      });
      updated += 1;
      logger.info("discord-profile", `Profil mis à jour (OAuth) : ${user.discordId}.`, {
        discordId: user.discordId,
        oldAvatar: user.discordAvatar,
        newAvatar: freshAvatar,
        oldName: user.discordName,
        newName: freshName,
      });
    } catch (error) {
      failed += 1;
      logger.error("discord-profile", error, { discordId: user.discordId });
    }
  }

  logger.info(
    "discord-profile",
    `Cron OAuth terminé${rateLimited ? " (INTERROMPU : 429)" : ""} : ${updated} mis à jour, ${failed} échec(s), ${skipped} ignoré(s), ${unreadable} illisible(s), ${revoked} révoqué(s) sur ${users.length}.`
  );

  return { checked: users.length, updated, failed, skipped, unreadable, revoked, unreadableUsers, rateLimited };
}

/**
 * Point d'entrée unique du cron `refresh-discord-profiles` — combine les
 * deux approches sans faire deux fois le travail sur un même user :
 * OAuth (ci-dessus) pour tout user ayant déjà un `discordRefreshToken` en
 * base (le cas normal une fois le rollout de ce fix propagé — se peuple
 * à chaque vraie reconnexion), et le jeton du bot en repli pour les users
 * qui n'en ont pas encore (comptes pas reconnectés depuis ce déploiement)
 * — couverture progressive sans rien casser pour ceux déjà couverts par
 * l'approche OAuth.
 *
 * Chiffrement (PR "Chiffrement des jetons OAuth Discord") — le repli bot
 * couvre maintenant DEUX catégories, pas une seule : les users sans
 * `discordRefreshToken` en base (comme avant) ET ceux dont la colonne
 * n'est PAS nulle mais dont le jeton s'est révélé illisible cette
 * exécution (`oauth.unreadableUsers` — clé de chiffrement absente/
 * invalide, ou enveloppe corrompue). Un jeton présent mais illisible ne
 * doit jamais être traité comme "couvert par l'OAuth" au seul motif que
 * la colonne n'est pas nulle.
 */
export async function refreshAllDiscordProfiles(deadlineMs = Date.now() + PROFILE_REFRESH_BUDGET_MS): Promise<{
  oauth: {
    checked: number;
    updated: number;
    failed: number;
    skipped: number;
    unreadable: number;
    revoked: number;
    unreadableUsers: OAuthProfileUser[];
    rateLimited: boolean;
  };
  bot: {
    checked: number;
    updated: number;
    failed: number;
    botTokenConfigured: boolean;
    rateLimited: boolean;
    error?: string;
  };
}> {
  const oauth = await refreshAllDiscordProfilesViaOAuth(deadlineMs);

  // Discord limite aussi par IP : après un 429 OAuth, enchaîner le repli bot
  // depuis la même fonction serverless ne ferait qu'insister. Reprise au
  // prochain passage horaire.
  if (oauth.rateLimited) {
    return { oauth, bot: { checked: 0, updated: 0, failed: 0, botTokenConfigured: true, rateLimited: false } };
  }

  // Comptes anonymisés exclus aussi du repli bot : leur `discordId` (`deleted:…`) n'est plus un identifiant Discord.
  const usersWithoutTokenInDb = (
    await prisma.user.findMany({
      where: {
        discordRefreshToken: null,
        NOT: { discordId: { startsWith: TOMBSTONE_DISCORD_ID_PREFIX } },
      },
      select: { discordId: true, discordName: true, discordAvatar: true },
    })
  ).filter((u) => !isTombstoneDiscordId(u.discordId));

  // Dédoublonne par discordId — un user ne peut apparaître dans les deux
  // listes (`unreadableUsers` exige un `discordRefreshToken` non nul par
  // construction de la requête dans `refreshAllDiscordProfilesViaOAuth`),
  // mais on fusionne proprement plutôt que de supposer l'exclusivité.
  const botCandidates = new Map<string, OAuthProfileUser>();
  for (const user of usersWithoutTokenInDb) botCandidates.set(user.discordId, user);
  for (const user of oauth.unreadableUsers) {
    if (!isTombstoneDiscordId(user.discordId)) botCandidates.set(user.discordId, user);
  }
  const usersToCheckViaBot = [...botCandidates.values()];

  if (usersToCheckViaBot.length === 0) {
    logger.info(
      "discord-profile",
      "Aucun user à rafraîchir via le bot (tous couverts par l'OAuth, comptes anonymisés exclus) — bot Discord non nécessaire cette fois."
    );
    return {
      oauth,
      bot: { checked: 0, updated: 0, failed: 0, botTokenConfigured: true, rateLimited: false },
    };
  }

  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!botToken) {
    return {
      oauth,
      bot: {
        checked: 0,
        updated: 0,
        failed: 0,
        botTokenConfigured: false,
        rateLimited: false,
        error: `DISCORD_BOT_TOKEN non configurée — ${usersToCheckViaBot.length} user(s) sans jeton OAuth stocké/lisible resteront non rafraîchis jusqu'à leur prochaine vraie reconnexion.`,
      },
    };
  }

  const bot = await refreshAllDiscordProfilesViaBotFor(usersToCheckViaBot, botToken, deadlineMs);
  return { oauth, bot };
}

/**
 * Migration paresseuse : un jeton stocké en clair (avant le chiffrement au
 * repos) est LU tel quel puis réécrit chiffré ici, au passage du cron — un
 * seul `update`, uniquement les champs encore en clair. Best-effort :
 * l'échec est journalisé (jamais silencieux) et ne bloque pas le lot.
 */
async function encryptLegacyTokens(
  user: { discordId: string; discordAccessToken: string | null; discordRefreshToken: string | null },
  accessToken: string | null,
  refreshToken: string,
  key: Buffer
): Promise<void> {
  const data: { discordAccessToken?: string; discordRefreshToken?: string } = {};
  if (user.discordAccessToken && accessToken && isLegacyToken(user.discordAccessToken)) {
    data.discordAccessToken = encryptToken(accessToken, key);
  }
  if (user.discordRefreshToken && isLegacyToken(user.discordRefreshToken)) {
    data.discordRefreshToken = encryptToken(refreshToken, key);
  }
  if (!data.discordAccessToken && !data.discordRefreshToken) return;
  try {
    await prisma.user.update({ where: { discordId: user.discordId }, data });
  } catch (error) {
    logger.error("discord-profile", error, { discordId: user.discordId, step: "encrypt-legacy-tokens" });
  }
}

/**
 * Rafraîchit `discordName`/`discordAvatar` d'une liste de users donnée
 * via le jeton du BOT de l'application (Developer Portal → Bot, ne périme
 * jamais) — `GET /users/{id}`, endpoint public de l'API Discord qui ne
 * nécessite PAS que le bot partage un serveur avec l'utilisateur
 * (contrairement à un endpoint membre de guilde). Repli ciblé pour
 * `refreshAllDiscordProfiles`, uniquement sur les users sans jeton OAuth
 * stocké (pas encore reconnectés depuis le fix ci-dessus) — jamais tous
 * les users d'un coup, l'approche OAuth prime dès qu'un jeton est
 * disponible.
 */
async function refreshAllDiscordProfilesViaBotFor(
  users: { discordId: string; discordName: string; discordAvatar: string | null }[],
  botToken: string,
  deadlineMs: number
): Promise<{
  checked: number;
  updated: number;
  failed: number;
  botTokenConfigured: boolean;
  rateLimited: boolean;
}> {
  let updated = 0;
  let failed = 0;
  let rateLimited = false;
  for (const user of users) {
    if (Date.now() >= deadlineMs) {
      logger.warn("discord-profile", "Budget de temps atteint (bot) : profils restants au prochain passage.");
      break;
    }
    // Compte anonymisé : identifiant qui n'est plus Discord, aucun appel réseau (même si la liste en contenait un).
    if (isTombstoneDiscordId(user.discordId)) continue;
    try {
      const res = await fetch(`https://discord.com/api/users/${user.discordId}`, {
        headers: { Authorization: `Bot ${botToken}` },
        signal: AbortSignal.timeout(DISCORD_HTTP_TIMEOUT_MS),
      });
      if (res.status === 429) {
        rateLimited = true;
        logger.warn("discord-profile", "Discord a répondu 429 (GET /users/{id}, bot) — lot interrompu.", {
          retryAfter: res.headers.get("retry-after"),
        });
        break;
      }
      if (!res.ok) {
        failed += 1;
        const body = await res.text().catch(() => "");
        logger.error(
          "discord-profile",
          `GET /users/${user.discordId} a répondu ${res.status} — profil ignoré.`,
          { discordId: user.discordId, status: res.status, body: body.slice(0, 300) }
        );
        continue;
      }

      const profile = (await res.json()) as DiscordSelfResponse;
      const freshName = profile.global_name ?? profile.username;
      const freshAvatar = discordAvatarUrl(profile.id, profile.avatar, profile.discriminator);
      if (freshName === user.discordName && freshAvatar === user.discordAvatar) continue;

      await prisma.user.update({
        where: { discordId: user.discordId },
        data: { discordName: freshName, discordAvatar: freshAvatar },
      });
      updated += 1;
      logger.info("discord-profile", `Profil mis à jour (bot, repli) : ${user.discordId}.`, {
        discordId: user.discordId,
        oldAvatar: user.discordAvatar,
        newAvatar: freshAvatar,
        oldName: user.discordName,
        newName: freshName,
      });
    } catch (error) {
      failed += 1;
      logger.error("discord-profile", error, { discordId: user.discordId });
    }
  }

  return { checked: users.length, updated, failed, botTokenConfigured: true, rateLimited };
}
