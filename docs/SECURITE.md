# Sécurité avant l'ouverture : S01 à S12

> Audit du 30/11/2026 (agent `securite`, lecture du code et de l'historique git, `npm audit`). Décision de Maxime du 30/11 : à traiter avant l'ouverture.
> Aucun secret, jeton, adresse de base ni identifiant de serveur n'est cité ici : seulement la classe du problème et son emplacement.
> Complète [CONTROLE_SECURITE.md](CONTROLE_SECURITE.md) (contrôle passif du 22/11, mis à jour le 25/11).

**Gravité** : critique (exploitable maintenant, données ou comptes exposés) · élevée (à corriger avant l'ouverture) · moyenne (à prévoir rapidement) · faible (défense en profondeur) · OK (rien à corriger).

**Statut** : un constat « OK » ou « corrigé » reste ⬜/🟡 dans [ETAT.md](ETAT.md) tant que la preuve réelle (requête sur la Production avec un compte non admin, etc.) n'est pas consignée.

## Synthèse

| ID | Sujet | Gravité | Statut |
| --- | --- | --- | --- |
| S01 | Autorisation des routes API et pages admin | OK | Code livré (gardes + 404 non-admin) ; preuve réelle attendue |
| S02 | IDOR (soirées, équipes, profils masqués, exports) | OK | Code livré (contrôles présents) ; preuve réelle attendue |
| S03 | Signature des interactions Discord | Faible | Corrigé (fraîcheur centralisée), preuve attendue |
| S04 | OAuth : state, scopes, refus | OK | Code livré (state, scopes, refus) ; preuve réelle attendue |
| S05 | Limites de débit | Moyenne | Accepté pour l'ouverture, à revoir |
| S06 | CSP et en-têtes | Moyenne | Correctif proposé après l'ouverture |
| S07 | Secrets dans le dépôt et l'historique | Faible | Aucun secret trouvé ; garde CI proposée |
| S08 | npm audit + Dependabot | Faible | 0 vulnérabilité ; audit en CI ajouté |
| S09 | SQL brut (injection) | OK | — |
| S10 | Suppression et export de compte | OK | Preuve réelle attendue |
| S11 | Contenus utilisateurs : XSS, liens, pseudos | Faible | Corrigé (liens d’actualités Steam en https), preuve attendue |
| S12 | Crons protégés par secret | OK | Preuve réelle attendue |

**Aucun constat critique ni élevé dans le code.** Le seul constat élevé connu reste hors S01-S12 : le bot Discord garde le droit Administrateur (T1 de CONTROLE_SECURITE.md), action humaine sur Discord.

## Détail

### S01 : autorisation de chaque route API et page admin — OK
- **Constat** : les 42 routes `src/app/api/**/route.ts` sont couvertes par deux gardes automatiques : `src/lib/api-routes-auth.test.ts` (session, `requireAdmin`, secret cron ou jeton iCal ; exceptions publiques listées avec leur raison : Auth.js, rapport CSP, `force-relogin` à secret dédié, deux webhooks Discord signés) et `src/lib/cron-routes-auth.test.ts`. Les 9 fichiers d'actions `src/app/admin/*/actions.ts` appellent `requireAdmin` avant toute lecture (`src/app/admin/admin-guards.test.ts:23-41`). Les pages `/admin/*` appellent `requireAdmin` (ex. `src/app/admin/page.tsx:39`) ou, pour Tower, un contrôle de rôle communautaire avec `notFound()` (`src/app/admin/tower-irregular/page.tsx:27-30`, `src/lib/tower-irregular.ts:80`) ; trois pages ne sont que des redirections vers `/admin` (`src/app/admin/messages/page.tsx:7`). Les 81 fichiers `"use server"` (228 actions) appellent tous `getCurrentUser`, `requireAdmin` ou un assistant local qui le fait (relevé par script).
- **Écart mineur réduit** : la page `/admin` renvoie désormais un 404 (`notFound()`) à un non-admin, sans confirmer son existence (PR #731, test `src/app/admin/admin-guards.test.ts`) ; les sous-pages existantes (`/admin/journal`, `/admin/erreurs`) conservent la redirection vers `/` et ne rendent aucune donnée.
- **Correctif** : aucun autre.
- **Preuve réelle à consigner** : avec Melah<3 (non admin), ouvrir `/admin`, `/admin/journal`, `/admin/erreurs` (retour à l'accueil) et appeler `GET /api/admin/tower-preflight` (401/404).

### S02 : IDOR — OK
- **Constat** : soirées lues avec `getSessionAccessRole` / `accessibleSessionWhereFor` et le client scopé (`src/app/api/sessions/[sessionId]/media/[mediaId]/route.ts:17-27`, `src/app/api/calendrier/export/route.ts:13-19`) ; fiches de profil et sous-pages derrière `canViewPote` (`src/app/potes/[id]/page.tsx:40`, `src/lib/community-isolation.ts:116`) ; « Jouer maintenant » refuse un identifiant hors communauté avant tout effet (`src/lib/instant-sessions.ts:583-585`) ; actions d'équipe, rivalités, projets et tournois par équipes : assistant `authorized*` puis contrôle du rôle dans `src/lib` ; export de compte : la personne seule (`src/lib/account-export.ts`).
- **Livré dans le code** : contrôles ci-dessus présents aux emplacements cités (client scopé, `getSessionAccessRole`, `canViewPote`, assistants `authorized*`) ; aucun correctif nécessaire.
- **Preuve réelle à consigner** : Melah<3 ouvre l'adresse d'une soirée privée dont elle n'est pas invitée (404) et la fiche d'un profil masqué (404).

### S03 : signature des interactions Discord — faible
- **Constat** : signature Ed25519 vérifiée sur le corps brut avant toute lecture, clé absente = 503 (`src/lib/discord-signature.ts:26-37`, `src/lib/discord-interactions.ts:88-104`). La fraîcheur de l'horodatage (anti-rejeu, ±300 s) est contrôlée chemin par chemin (`src/lib/discord-interactions.ts:166`, `:185`, `:242-243`, `:266-267`) mais pas dans le vérificateur commun : le webhook d'événements (`src/lib/discord-webhook-events.ts:45`) accepte un corps signé ancien, et tout nouveau chemin oublierait le contrôle. Effet d'un rejeu aujourd'hui : création idempotente d'une communauté PENDING.
- **Correctif proposé** : contrôle de fraîcheur dans `verifyDiscordSignature` (un seul endroit), test unitaire.
- **Livré dans le code** : `MAX_SIGNATURE_AGE_SECONDS = 300` est appliqué dans `verifyDiscordSignature` (`src/lib/discord-signature.ts:18,34`) ; test `src/lib/discord-signature.test.ts` (bornes ±300 s).

### S04 : OAuth — OK
- **Constat** : Auth.js v5 (state/PKCE gérés par la bibliothèque), scopes minimaux `identify email guilds` (`src/auth.ts:23`), refus sans le scope `guilds` (`src/auth.ts:46-47`), refus ou erreur = retour à l'accueil sans détail (`src/auth.ts:204-205`, `src/lib/safe-auth-error-type.ts`). Scope `connections` seulement après consentement et jeton non conservé (`src/auth.ts:162-163`). Liaison Steam : `state` à usage unique en cookie HttpOnly vérifié au retour (`src/app/api/steam/callback/route.ts:32-33`).
- **Livré dans le code** : state/PKCE Auth.js, scopes minimaux et refus sans `guilds` (`src/auth.ts`), `state` Steam à usage unique en cookie HttpOnly (`src/app/api/steam/callback/route.ts`) ; aucun correctif nécessaire.
- **Preuve réelle à consigner** : annuler la connexion Discord (retour à l'accueil, aucune session) ; rejouer une adresse de retour Steam déjà utilisée (refus).

### S05 : limites de débit — moyenne
- **Constat** : `checkRateLimit` est en mémoire, propre à chaque instance (`src/lib/rate-limit.ts:26`, `:46`) ; les actions sensibles (suppression/export de compte, reconnexion forcée, enregistrement des commandes) passent par le compteur partagé `checkSharedRateLimit` (`src/lib/shared-rate-limit.ts:25`). Plafonds métier partagés en base : créations quotidiennes, MP reçus, propositions. 30 actions sur 228 n'ont pas de limite propre : actions admin, lectures (`src/app/chat/actions.ts:27`) et quelques écritures peu coûteuses (ex. `src/app/tower/actions.ts:13`). Pas de limite sur la connexion : déléguée à Discord.
- **Correctif proposé** : aucun avant l'ouverture (volume faible, actions authentifiées) ; à revoir si un abus est observé.

### S06 : CSP et en-têtes — moyenne
- **Constat** : CSP bloquante, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`, `form-action` limité, HSTS, `nosniff`, `X-Frame-Options: DENY`, COOP, `Permissions-Policy` (`next.config.ts:13-23`, `src/lib/csp-policy.ts`). Reste `script-src 'unsafe-inline'` (`src/lib/csp-policy.ts:25`), nécessaire aux scripts injectés par Next.js : un XSS injecté ne serait pas bloqué par la CSP (React échappe déjà les textes, voir S11).
- **Correctif proposé** : CSP à nonce via `proxy`, ce qui impose le rendu dynamique de toutes les pages : chantier à planifier après l'ouverture, pas un correctif rapide.
- **Preuve réelle à consigner** : en-têtes réellement servis par la Production (outil public de lecture d'en-têtes).

### S07 : secrets dans le dépôt et l'historique — faible
- **Constat** : gitleaks n'est pas installé (aucune dépendance ajoutée). Recherche équivalente par expressions (URL de base avec mot de passe, jeton de bot, jetons GitHub/AWS/OpenAI/Anthropic/Neon/Blob, webhook Discord, clé privée) sur `HEAD` et sur les 2 825 commits : aucun secret réel. Correspondances : URL de bases locales de test (127.0.0.1), un webhook factice dans un test, et une URL de test à hôte d'apparence fournisseur avec un mot de passe factice dans l'historique (commit `9952f525`, `src/lib/db-migrate-lib.test.ts`, remplacée depuis). Aucun `.env` versionné ; garde existante `src/lib/env-example-no-secrets.test.ts`.
- **Correctif proposé** : à Maxime de confirmer que l'hôte de l'URL historique n'est pas celui de la base réelle (sinon : rotation du mot de passe, déjà prévue par docs/NEON_OWNER_PASSWORD_ROTATION.md). Garde CI facultative : gitleaks en action GitHub (dépendance externe, à décider).

### S08 : npm audit + Dependabot — faible
- **Constat** : `npm audit` le 30/11 : 0 vulnérabilité (production et développement). Dependabot npm hebdomadaire configuré (`.github/dependabot.yml`), montées majeures de Next et Prisma ignorées volontairement. La CI ne lance pas `npm audit` : une vulnérabilité publiée entre deux passages de Dependabot passerait inaperçue.
- **Correctif** : étape `npm audit --omit=dev --audit-level=high` dans le job `lint` de la CI (aucune dépendance), gardée par `src/lib/ci-npm-audit.test.ts`.
- **À vérifier par Maxime** : alertes et mises à jour de sécurité Dependabot activées dans GitHub (Settings → Code security).

### S09 : SQL brut — OK
- **Constat** : plus aucun `$queryRawUnsafe` / `$executeRawUnsafe` dans `src/` (le dernier, `src/lib/xp-shop.ts`, est remplacé par un gabarit paramétré `SELECT set_config('lock_timeout', $1, true)`). Les requêtes brutes passent par les gabarits paramétrés de Prisma ; `Prisma.raw` n'est utilisé qu'avec des noms de tables et colonnes tirés de listes constantes (`src/lib/account-deletion.ts`). Les `…Unsafe` restants sont dans des scripts d'exploitation et des tests.
- **Correctif** : garde automatique `src/lib/sql-safety.test.ts` — échoue si un `$queryRawUnsafe`/`$executeRawUnsafe` réapparaît dans `src/` ou si `Prisma.raw` sort du plan de suppression. Test de la boutique mis à jour (`src/lib/xp-shop.test.ts` : la valeur part en paramètre lié).

### S10 : suppression et export de compte — OK
- **Constat** : chaque relation vers `User` est classée (supprimer, anonymiser, conserver) dans `src/lib/account-deletion-plan.ts`, et `src/lib/account-deletion-plan.test.ts:85-175` échoue si une relation ou un identifiant sans clé étrangère n'est pas classé ; pseudo neutralisé dans les textes d'autres lignes (`src/lib/account-deletion.ts:217-240`) ; fichiers Blob supprimés avant la transaction ; tests d'intégration `account-deletion.integration.test.ts`. Interrupteur `ACCOUNT_DELETION_ENABLED` (404 éteint).
- **Limite connue** : les messages déjà publiés sur Discord ne sont pas retirés (docs/SUPPRESSION_COMPTE.md).
- **Preuve réelle à consigner** : suppression d'un compte de test, puis contrôle SQL de lecture seule.

### S11 : contenus utilisateurs — faible
- **Constat** : aucun `dangerouslySetInnerHTML` ni `innerHTML` ; React échappe les textes et React 19 bloque les liens `javascript:`. Liens saisis par les membres limités à `https:` (`src/lib/community-highlights-input.ts:9-15`, `src/lib/banner-url.ts`). Messages Discord envoyés avec `allowed_mentions: { parse: [] }` ou mentions filtrées (`src/lib/discord-rest.ts:559`, `:810`) : un pseudo ou un titre ne peut pas mentionner @everyone. Seul lien externe non filtré : l'adresse des actualités Steam, reprise telle quelle de l'API (`src/lib/steam-news.ts:48`, rendue `src/app/page.tsx:584`). Pseudos insultants : ligne A18 (hors S11).
- **Correctif** : seules les adresses `https:` des actualités Steam sont gardées à la lecture de l’API (`src/lib/steam-news.ts`, test `src/lib/steam-news.test.ts`) ; les actualités déjà en cache ne sont pas retouchées (`createMany` sans mise à jour) ; React 19 bloque de toute façon un lien `javascript:`.

### S12 : crons protégés par secret — OK
- **Constat** : toutes les routes `/api/cron/*`, `/api/backfill/*` et `/api/health` appellent `verifyCronRequest` avant tout traitement : 503 sans secret, 401 si faux, comparaison à temps constant, toujours refusé sur Preview (`src/lib/cron-auth.ts:21-35`) ; garde automatique `src/lib/cron-routes-auth.test.ts` (appel présent, avant tout `await`, secret jamais lu à la main).
- **Correctif** : aucun.
- **Preuve réelle à consigner** : `GET /api/cron/notification-executor` sans en-tête : 401.
