import NextAuth from "next-auth";
import { after } from "next/server";
import { syncMemberIrregularNow } from "@/lib/booster-support";
import Discord from "next-auth/providers/discord";
import { prisma } from "@/lib/prisma";
import { encryptToken, getEncryptionKey } from "@/lib/discord-token-crypto";
import { logger as appLogger } from "@/lib/logger";
import { safeAuthErrorType, safeAuthCauseType } from "@/lib/safe-auth-error-type";
import { getEffectiveAdminDiscordIds } from "@/lib/admin-revocation";
import { listOAuthUserGuildIds } from "@/lib/discord-user-guilds";
import { syncOAuthMemberships } from "@/lib/community-oauth";
import { ensureDefaultCommunityRecord } from "@/lib/default-community";
import { isReadOnlyMode } from "@/lib/read-only";
import { refuseActionWhilePaused } from "@/lib/read-only-action";
import { importConnectionSuggestionsAtLogin, scopeIncludesConnections } from "@/lib/discord-connections";
/** Refus normal (compte sans communauté ACTIVE) : annule la transaction sans pile ni erreur applicative. */
class NotAdmitted extends Error {
  constructor() {
    super("No authorized community");
  }
}

const nextAuth = NextAuth({
  providers: [
    Discord({
      issuer: "https://discord.com",
      checks: ["pkce", "state"],
      authorization: { params: { scope: "identify email guilds" } },
      clientId: process.env.DISCORD_CLIENT_ID,
      clientSecret: process.env.DISCORD_CLIENT_SECRET,
    }),
  ],
  session: { strategy: "jwt" },
  // Vercel sert l'app derrière un proxy (x-forwarded-host) : sans ça, Auth.js
  // peut rejeter certaines requêtes selon comment l'hôte est détecté.
  trustHost: true,
  callbacks: {
    async signIn({ user, profile, account }) {
      if (!profile?.id) return false;
      // Pause (H03) : la route refuse déjà la connexion ; ici, filet de sécurité avant la première écriture.
      if (isReadOnlyMode()) return false;

      const verifiedAt = new Date();
      // Liste de secours moins les admins révoqués en base (src/lib/admin-revocation.ts). Révocations illisibles
      // (base indisponible) : échec fermé, aucun compte n'est traité comme admin de secours.
      let isAdmin = false;
      try {
        isAdmin = (await getEffectiveAdminDiscordIds()).has(profile.id as string);
      } catch {
        appLogger.warn("auth", "Admin revocations unreadable; break-glass admin login disabled for this attempt.");
      }

      // Connexion fermée par défaut : un instantané Discord complet est TOUJOURS
      // demandé. Un compte sans communauté ACTIVE est refusé, quelle que soit la
      // valeur de AUTH_REQUIRE_GUILD_MEMBER (sans effet). Seuls les admins de
      // ADMIN_DISCORD_IDS passent si l'instantané est indisponible (filet
      // anti-verrouillage) : ils sont alors connectés sans synchronisation.
      let guildIds: string[] | null = null;
      try {
        if (!account?.access_token || !account.scope?.split(/\s+/).includes("guilds")) {
          throw new Error("OAuth guilds scope missing");
        }
        guildIds = await listOAuthUserGuildIds(account.access_token);
      } catch {
        // Never log API bodies, OAuth tokens or network error messages.
        if (!isAdmin) {
          appLogger.warn("auth", "OAuth guild snapshot unavailable; login denied, memberships unchanged.");
          return false;
        }
        appLogger.warn("auth", "OAuth guild snapshot unavailable; admin login allowed, memberships unchanged.");
      }
      if (guildIds !== null) {
        try {
          await ensureDefaultCommunityRecord();
        } catch {
          // Base indisponible : pas un problème d'API Discord, message distinct.
          if (!isAdmin) {
            appLogger.warn("auth", "Default community unavailable; login denied, memberships unchanged.");
            return false;
          }
          appLogger.warn("auth", "Default community unavailable; admin login allowed, memberships unchanged.");
          guildIds = null;
        }
      }

      try {
        const profileData = {
          discordName: user.name ?? (profile.username as string),
          discordAvatar: user.image ?? null,
        };
        const upsertUser = (db: Pick<typeof prisma, "user">) =>
          db.user.upsert({
            where: { discordId: profile.id as string },
            update: profileData,
            create: { discordId: profile.id as string, ...profileData },
            select: { id: true },
          });

        if (guildIds === null) {
          await upsertUser(prisma);
        } else {
          const snapshot = guildIds;
          const admitted = await prisma.$transaction(async (tx) => {
            // Compte déjà en base : l'instantané (départs → LEFT) est conservé même
            // si la connexion est refusée. Compte jamais vu : retour arrière complet.
            const existed = !isAdmin &&
              (await tx.user.findUnique({ where: { discordId: profile.id as string }, select: { id: true } })) !== null;
            const { id: userId } = await upsertUser(tx);
            const activeIds = await syncOAuthMemberships(tx, userId, snapshot, verifiedAt);
            if (isAdmin || activeIds.length > 0) return true;
            if (!existed) throw new NotAdmitted();
            return false;
          });
          if (!admitted) {
            appLogger.warn("auth", "OAuth login denied: no ACTIVE community.", { discordId: profile.id });
            return false;
          }
        }
      } catch (error) {
        if (error instanceof NotAdmitted) {
          appLogger.warn("auth", "OAuth login denied: no ACTIVE community.", { discordId: profile.id });
          return false;
        }
        // Sans ce catch, une erreur Prisma ici remonte comme une
        // `CallbackRouteError` non "client-safe" pour Auth.js, qui
        // l'affiche comme une page générique "Server error / problem with
        // the server configuration" sans donner d'indice à l'utilisateur.
        // On logue l'erreur réelle (visible dans les logs Vercel) et on
        // renvoie `false` pour obtenir un message "AccessDenied" clair.
        appLogger.error("auth", error, { discordId: profile.id });
        return false;
      }

      // Connexions Discord (sujet J) : lecture unique, seulement si le scope optionnel a été accordé,
      // APRÈS l'admission ci-dessus (aucune garde S0 modifiée) ; ne bloque jamais la connexion.
      await importConnectionSuggestionsAtLogin({ discordId: profile.id as string, accessToken: account?.access_token, scope: account?.scope });

      // Grade Irregular (C008) : relu depuis le rôle Discord en tâche de fond ; n'échoue ni ne retarde la connexion.
      try {
        after(() => syncMemberIrregularNow({ discordId: profile.id as string }));
      } catch {
        // Hors portée de requête (tests, scripts) : le cron booster-sync prend le relais.
      }

      return true;
    },
    async jwt({ token, profile, account }) {
      if (profile?.id) {
        token.discordId = profile.id as string;
      }

      // Connexion OAuth fraîche : `signIn` vient d'upserter des données à
      // jour, on peut repousser le prochain rafraîchissement. Le jeton
      // d'accès n'est volontairement PAS copié dans le JWT (cookie) : aucun
      // lecteur, et un secret de moins dans le cookie. Seule sa copie
      // chiffrée en base (ci-dessous) est utilisée, par le cron.
      if (account?.access_token) {
        token.discordSyncedAt = Date.now();

        // Feature "forcer la reconnexion globale" — posé une seule fois,
        // à cette connexion OAuth fraîche (jamais réécrit tant que la
        // session JWT vit, jusqu'à 30 jours). `getCurrentUser` compare
        // cette valeur à `User.forceReloginAt` pour décider si CE token
        // précède un déclenchement de reconnexion forcée.
        token.sessionCreatedAt = Date.now();

        // Fix bug remonté (cron avatars Discord silencieux) — persiste
        // aussi `refresh_token`/`expires_at` EN BASE (pas seulement dans
        // ce JWT) : c'est la seule façon pour le cron
        // `refresh-discord-profiles` (hors de toute session) de rappeler
        // l'API Discord au nom de cet utilisateur plus tard, y compris
        // après expiration de son jeton d'accès (~1h côté Discord — le
        // rafraîchir via `refresh_token` est le seul moyen d'y arriver
        // sans repasser par tout le flux OAuth). Best-effort : ne doit
        // jamais faire échouer la connexion.
        //
        // Chiffrement (PR "Chiffrement des jetons OAuth Discord") — les
        // deux valeurs sont chiffrées AVANT l'écriture, dans la même
        // transaction implicite qu'un seul `update` : soit les deux sont
        // persistées chiffrées, soit rien n'est écrit (`getEncryptionKey`
        // lève si la clé est absente/invalide — capturé par le catch
        // ci-dessous comme n'importe quelle autre erreur best-effort).
        // Un jeton portant le scope `connections` n'est jamais conservé : il a servi une lecture, à la connexion.
        if (profile?.id && account.refresh_token && !scopeIncludesConnections(account.scope)) {
          try {
            const key = getEncryptionKey();
            await prisma.user.update({
              where: { discordId: profile.id as string },
              data: {
                discordAccessToken: encryptToken(account.access_token, key),
                discordRefreshToken: encryptToken(account.refresh_token, key),
                discordTokenExpiresAt: account.expires_at
                  ? new Date(account.expires_at * 1000)
                  : null,
              },
            });
          } catch {
            appLogger.warn("auth", "Discord token persistence failed.");
          }
        }
      }

      // PAS de rafraîchissement périodique du profil ici : `auth()` appelé
      // depuis un composant serveur / une server action n'écrit pas le
      // cookie de session (Auth.js jette les `Set-Cookie`), donc un
      // `discordSyncedAt` posé dans ce callback ne serait jamais persisté
      // et le JWT resterait « périmé » : l'API Discord serait appelée à
      // CHAQUE requête authentifiée (voir `auth.jwt.test.ts`). Avatar et
      // pseudo sont rafraîchis (1) à la connexion (`signIn` ci-dessus) et
      // (2) toutes les heures pour tout le monde par le cron
      // `/api/cron/refresh-discord-profiles`.
      return token;
    },
    async session({ session, token }) {
      if (token.discordId) {
        session.user.discordId = token.discordId as string;
      }
      if (token.sessionCreatedAt) {
        session.user.sessionCreatedAt = token.sessionCreatedAt as number;
      }
      return session;
    },
  },
  pages: {
    signIn: "/",
    error: "/",
  },
  logger: {
    error(error) {
      // Auth.js causes can contain callback parameters: no code/token/body.
      appLogger.warn("auth", "Auth.js authentication failed.", { type: safeAuthErrorType(error), causeType: safeAuthCauseType(error) });
    },
  },
});

export const { handlers, signOut, auth } = nextAuth;

/** Les boutons « Se connecter » passent tous ici : pendant la pause, ils rouvrent la page avec le message. */
export const signIn: typeof nextAuth.signIn = async (...args) => {
  await refuseActionWhilePaused();
  return nextAuth.signIn(...args);
};
