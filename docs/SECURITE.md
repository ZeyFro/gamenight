# Sécurité — S05 à S12

> Relevé du 30/11/2026 (Freebuff), sur `main` au commit `1657ff65` + branches `freebuff/*` de la session.
> S01 à S04 sont traités par Codex. Ce document ne contient **aucun secret** : uniquement des noms de variables et des chemins.
> Gravités : **critique** > **élevée** > **moyenne** > **faible**. Un correctif n'est ouvert en PR séparée que pour critique ou élevée.

## S05 — Limites de débit des routes publiques et des commandes

**Constat.** Les server actions appellent `checkRateLimit(userId, action, …)` à **176 endroits** (`src/lib/rate-limit.ts`) : fenêtre glissante de 10 requêtes/minute par défaut, clé `action:userId`. Les routes publiques sensibles sont couvertes :
- `/api/igdb/search` : `checkRateLimit(session.user.discordId, "igdb-search", …)` **après** authentification ;
- `/api/push/subscription` : limite par utilisateur ;
- `/api/csp-report` : limite globale `csp-report` ;
- `/api/discord/interactions` et `/api/discord/webhook-events` : vérification de signature Ed25519 **avant** tout traitement, avec plafond de corps (A05) ;
- `/api/calendrier/feed/[token]` : jeton non devinable, lecture seule.

**Limite assumée (documentée dans le module) :** les compteurs vivent en mémoire du process. Sur Vercel serverless, chaque instance a son propre compteur, remis à zéro à chaque démarrage à froid ; il n'y a **pas** de limite pré-authentification sur les routes publiques hors celles listées ci-dessus.

**Gravité : moyenne.** Un attaquant multi-instances peut dépasser les fenêtres ou marteler une route publique non listée ; à l'échelle actuelle (~6 utilisateurs) l'impact est borné.

**Correctif.** Aucun correctif critique/élevé. Recommandation (hors périmètre de cette PR) : limite par IP en amont (Vercel Firewall / WAF) ou compteur partagé (Upstash) si l'audience augmente.

## S06 — CSP et en-têtes de sécurité

**Constat.** `next.config.ts` envoie sur `/:path*` : `Content-Security-Policy` (bloquante depuis le 23/11), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security: max-age=63072000; includeSubDomains`.

`src/lib/csp-policy.ts` : `script-src 'self' 'unsafe-inline'` et **`'unsafe-eval'` ajouté uniquement en développement** — vérifié par `src/lib/csp-policy.test.ts` (test : absent en production).

**Gravité : moyenne.** Pas d'`unsafe-eval` en production ; `'unsafe-inline'` sur `script-src` reste une faiblesse (Next injecte des scripts inline sans nonce), sans faille d'exécution directe identifiée.

**Correctif.** Aucun correctif critique/élevé. Recommandation : passer aux nonces CSP (`next.config` + middleware) pour retirer `'unsafe-inline'`.

## S07 — Secrets dans le dépôt et son historique (gitleaks)

**Constat.**
- Aucun `.env` réel n'est suivi : `git ls-files` ne renvoie que `.env.example`, `docker/voice-worker/voice-worker.env.example` (et le test `src/lib/env-example-no-secrets.test.ts` qui interdit des valeurs réelles dans l'exemple).
- Aucune clé en dur : recherche de motifs `sk-…`, `ghp_…`, URL de webhook Discord réelles → seules des valeurs **factices** dans des tests (`https://discord.com/api/webhooks/123/test-token`).
- Tous les secrets (jeton du bot, `CRON_SECRET`, clés VAPID, secret OAuth) sont lus depuis `process.env` / Vercel.

**Limite :** `gitleaks` n'est pas installé dans cet environnement et l'historique complet n'a pas pu être scanné ici. Le contrôle porte sur l'arbre courant et sur les motifs connus.

**Gravité : faible.**

**Correctif.** Aucun. Recommandation : exécuter `gitleaks detect --no-banner` en CI (ou activer GitHub Secret Scanning + Push Protection) pour couvrir l'historique.

## S08 — npm audit et Dependabot

**Constat.** `npm audit` et `npm audit --omit=dev` : **0 vulnérabilité** (30/11/2026). Quatre PR Dependabot sont ouvertes : #675 `actions/cache` 4 → 6, #676 `typescript` 5.9.3 → 7.0.2 (**majeure**, migration à planifier), #677 `recharts` 3.10.1 → 3.11.1, #678 (quatrième mise à jour du lot).

**Gravité : faible.** Aucun avis de sécurité ouvert ; #676 est un changement majeur fonctionnel, pas un correctif de sécurité.

**Correctif.** Aucun. Recommandation : fusionner #675/#677 après CI verte, ne pas fusionner #676 sans passe de migration TypeScript.

## S09 — Requêtes SQL brutes (injection)

**Constat.** 211 usages de `$queryRaw` / `$executeRaw` dans le code applicatif (hors tests) : **toutes des template strings étiquetées Prisma** (paramètres liés, jamais de concaténation de valeur utilisateur), plus `Prisma.join` pour les listes d'identifiants.

Une seule requête « unsafe » : `src/lib/xp-shop.ts:16` — `$executeRawUnsafe(\`SET LOCAL lock_timeout = ${SHOP_LOCK_TIMEOUT_MS}\`)`. La valeur est une **constante numérique du module** (pas d'entrée utilisateur) ; l'API `SET LOCAL` n'accepte pas de paramètre lié.

**Gravité : faible.**

**Correctif.** Aucun. Recommandation : garder l'interdiction de toute concaténation dans `$queryRawUnsafe` (revue de code / lint dédié).

## S10 — Suppression et export de compte : données réellement effacées

**Constat.** `src/lib/account-deletion.ts` (117+) supprime réellement : fichiers Blob (publics et privés) supprimés **avant** la transaction, livraisons de notifications adressées à la personne supprimées, défis Tower solo supprimés (partagés conservés avec preuve effacée), lignes liées supprimées via `nonFkEntries("DELETE")`, équipes vidées dissoutes, puis **anonymisation par pierre tombale** (`tombstoneDiscordId`, `isTombstoneDiscordId` → un second appel renvoie `already_deleted`). Refus explicite si la personne est **dernier OWNER** d'une communauté (verrou `FOR UPDATE`), jamais de blocage pour le reste. Journal `AccountDeletionLog` conservé sans données identifiantes.

`src/lib/account-export.ts` produit l'export complet (`buildAccountExport`).

**Gravité : faible.** Comportement conforme ; preuve automatisée (`account-deletion*.test.ts`, `account-export*`).

**Correctif.** Aucun.

## S11 — Contenus utilisateurs (XSS, liens, pseudos, noms de soirée)

**Constat.** Aucun `dangerouslySetInnerHTML` dans `src/`. Tous les contenus utilisateurs (pseudos, descriptions de projet, messages de candidature, noms de soirée/tournoi) sont rendus par React, donc échappés par défaut. Les liens externes (`target="_blank"`) portent `rel="noreferrer"`/`noopener`. Les pseudos injurieux sont masqués à l'affichage (A18, `src/lib/public-name.ts`) et les URL d'images passent par `next/image` avec des `remotePatterns` explicites.

**Gravité : faible.**

**Correctif.** Aucun. Recommandation : conserver l'interdiction de `dangerouslySetInnerHTML` pour tout contenu utilisateur (revue).

## S12 — Crons publics protégés par secret

**Constat.** **Toutes** les routes `src/app/api/cron/*` et `src/app/api/backfill/*` appellent `verifyCronRequest` (`src/lib/cron-auth.ts`), fail-closed :
- `CRON_SECRET` absente → **503** (route désactivée, jamais fail-open) ;
- en-tête `Authorization` absent ou faux → **401**, comparaison à temps constant (`timingSafeEqual` sur SHA-256, aucune fuite de longueur) ;
- prévisualisation Vercel → **503** dans tous les cas.

Aucune route cron ne manque cette garde (vérifié route par route : 0 route sans `verifyCronRequest`). Aucun cron n'est créé automatiquement dans `vercel.json` : la cadence relève du planificateur externe (voir `docs/CRONS.md`).

**Gravité : faible.**

**Correctif.** Aucun.

## Synthèse

| S | Sujet | Gravité | Correctif critique/élevé |
|---|---|---|---|
| S05 | Limites de débit | moyenne | non (limite en mémoire assumée) |
| S06 | CSP / en-têtes | moyenne | non (pas d'`unsafe-eval` en prod) |
| S07 | Secrets dépôt + historique | faible | non (gitleaks à brancher en CI) |
| S08 | npm audit + Dependabot | faible | non (0 vulnérabilité) |
| S09 | SQL brutes | faible | non (1 unsafe à constante interne) |
| S10 | Suppression / export de compte | faible | non (effacement réel vérifié) |
| S11 | Contenus utilisateurs | faible | non (aucun HTML injecté) |
| S12 | Crons protégés | faible | non (toutes fail-closed) |

Aucun constat critique ou élevé : aucune PR de correctif de sécurité séparée n'est ouverte par cette session. Les recommandations ci-dessus restent à planifier.
