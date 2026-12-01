# GameNight

Application privée de soirées jeux, en français. Lire [README.md](README.md) pour le produit et la stack, [docs/INDEX.md](docs/INDEX.md) pour les guides, et [docs/REPRISE_AUTONOME.md](docs/REPRISE_AUTONOME.md) comme unique point de reprise actif.

Les états de lots, rapports et CODEX-PROGRESS datés sont historiques : ils sont archivés sous docs/archive/ et ne décrivent pas le statut courant.

## RÈGLE COMMUNE À TOUS LES AGENTS (Claude Code, Codex, ChatGPT, IA locales)
Source de vérité de l'avancement : [docs/ETAT.md](docs/ETAT.md) (une ligne par élément, compteur vérifié par la CI : `npm run etat:compteur`).
1. Lire docs/ETAT.md avant toute action.
2. Ne jamais refaire une ligne ✅.
3. ✅ seulement si le résultat attendu de docs/PROCEDURES_PREUVES.md est observé en entier, avec date, compte et preuve.
4. Finir CHAQUE session par la mise à jour de docs/ETAT.md ; un agent sans accès en écriture termine par un « BLOC ETAT » (lignes prêtes à coller) que ChatGPT pousse tel quel.
5. Toute nouvelle découverte (bug, constat) = nouvelle ligne.

## Mode orchestrateur
Sous-agents dans `.claude/agents/` : `soirees` (soirées, tournois dont C043), `boosters-tower`, `securite`, `etat`. Répartition hors Claude : Codex = import des rangs (C102) et C099/C100 (branches `codex/*`) ; Freebuff = audit visuel A04, A07, A08, A13, A16, A17, A18, A19 et traduction C095 par le navigateur (branches `freebuff/*`).
- La session principale reste responsable de TOUTES les fusions, y compris les PR `codex/*` et `freebuff/*` : CI verte, aucun conflit, ETAT.md cohérent, dans l'ordre que Codex indique dans l'issue #679.
- La session principale ne code pas elle-même : elle délègue chaque sujet au sous-agent correspondant, en parallèle, **3 au maximum à la fois** (quota), chacun dans son propre worktree (isolation `worktree` : jamais deux agents dans le même clone).
- Elle relit chaque PR (diff, tests, lignes d'ETAT.md), vérifie la CI (`gh pr checks <n>`), puis fusionne par `gh pr ready` + `gh pr merge`, jamais par un push direct sur `main`. Cette fusion par la session principale, CI verte, remplace pour ce mode la règle « pas de merge sans demande ».
- Ordre de fusion : une PR à la fois, rebasée sur `main` si besoin ; les migrations une par une : après chaque fusion qui en porte une, attendre le run vert « Migrations Production » (`gh run list --workflow migrate-production.yml`) et une fumée en production (page concernée, `vercel logs`) avant la suivante.
- Après les fusions, lancer `etat` (report dans ETAT.md, compteur). Arrêt avant la limite d'usage : ETAT.md à jour et 3 lignes pour Maxime.

## Stack
Next.js 16 (App Router) · React 19 · TypeScript · Prisma 6 · PostgreSQL (adaptateur Neon sur le chemin de déploiement) · Auth.js v5 (Discord OAuth) · Vercel · Vitest.

## Commandes
- `npm run lint` · `npx tsc --noEmit` · `npx next build` (`npm run build` = `prisma generate` + `next build` : aucune migration au build)
- `npx vitest run <fichier>` : tests unitaires ciblés
- Tests d'intégration : Postgres Docker local, jamais Neon. En session cloud, le hook SessionStart (`.claude/hooks/session-start.mjs`) fait les étapes 1-2 sans Docker (Postgres 16, 127.0.0.1:55439) et exporte `TEST_DATABASE_URL` : lancer directement l'étape 3.
  1. `docker run -d --name gamenight-test-pg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=gamenight_test -p 127.0.0.1:55439:5432 postgres:16-alpine -c fsync=off -c synchronous_commit=off -c full_page_writes=off -c checkpoint_timeout=1h -c max_wal_size=8GB`
  2. `DATABASE_URL=<url ci-dessous> npx prisma migrate deploy`
  3. `TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/gamenight_test npm run test:postgres`
- Vérifier le port libre (`netstat -ano | grep :55439`) et utiliser `127.0.0.1`, pas `localhost`.
- Pas de `.env` dans le repo (seulement `.env.example`) ; pas de python (utiliser node).

## Règles
- Jamais la base Neon en test ni en local. Tests uniquement via `TEST_DATABASE_URL`.
- Jamais de vraie notification Discord depuis un test ou un essai.
- PR en Draft ; s'arrêter à « PR ouverte, build vert » (check Vercel). Pas de merge/déploiement sans demande.
- Exception décidée par le propriétaire (2026-10-15) : la boucle roadmap (`scripts/work-roadmap.ps1`, suivi `docs/ROADMAP.md`) fusionne elle-même les PR `claude/lot[1-7]-*` qu'elle a construites, après la porte `scripts/roadmap-gate.mjs` et les contrôles `verify` et `Vercel` verts, puis attend le déploiement de production. Toute nouvelle migration est exclue de cette auto-fusion et exige une revue explicite. Claude ne fusionne jamais dans cette boucle : `gh pr merge` / `gh pr ready` lui restent interdits. Arrêt propre : fichier `logs/STOP`.
- Test « skipped » = à signaler explicitement, jamais présenté comme passé.
- Aucune nouvelle dépendance sans demander.
- Migrations Prisma existantes immuables (hook) : toujours en créer une nouvelle, additive (appliquée automatiquement après fusion dans main par `.github/workflows/migrate-production.yml`, sans approbation manuelle (environnement sans relecteur) et jamais au build ; vérifier que le run est vert avant la fusion suivante ; voir docs/MIGRATIONS.md). Changement Prisma seulement si justifié.
- Pas de refactor large, pas de try/catch silencieux.
- Commits/PR en français, style `type(scope): …`.

## Pièges appris
- Un fichier `"use server"` ne peut exporter que des fonctions async (sinon 500 sur toutes ses actions, invisible de tsc/lint/build) : gardé par `src/lib/use-server-exports.test.ts`.
- Base de test Docker (jetable, `127.0.0.1` uniquement) : démarrée avec `fsync=off` (voir la commande ci-dessus). Ces réglages suppriment la durabilité : un arrêt brutal du conteneur peut corrompre ou perdre la base, ce qui est acceptable car elle se recrée par `prisma migrate deploy`. Jamais sur Neon, Production ni une base à conserver; aucun réglage de Production n'est concerné. Sans cela, chaque `TRUNCATE … CASCADE` recrée les fichiers de ~100 tables et les checkpoints synchronisent 70 000 à 190 000 fichiers : des `TRUNCATE` de 7 à 23 s font expirer les hooks à 10 s, de façon intermittente et sur des fichiers différents (3 suites complètes aux délais d'origine : 16, 29 puis 38 tests en échec). Avec `fsync=off` : 347/347 fichiers, 3261/3261 tests, 283 s au lieu de 930–1222 s, mêmes délais.
- Les tests d'intégration partagent une base (TRUNCATE) : `npm run test:postgres` (un fichier à la fois), jamais deux runs en parallèle.
- Modèles collectifs : accès via le client scopé `scopedDb` (`getScopedPrisma(userId)`, `src/lib/community-scoped-client.ts`), jamais `prisma.<modèle>` directement dans le nouveau code (garde `src/lib/community-scope.test.ts`). Création = `communityId` scalaire obligatoire.
- `GameWishlist`, `GroupAchievement`, `GroupSessionStats`, `GroupGameStat`, `GroupActiveWeek` : `communityId` OBLIGATOIRE et dans la clé (PR9), jamais `null` : communauté par défaut = `getDefaultCommunityId()`, aussi isolation éteinte. Trophées annoncés sur Discord pour `default` seulement.
- `auth()` appelé depuis un composant serveur ou une server action jette les `Set-Cookie` : rien n'y est persisté dans le JWT (`src/auth.ts`).
- `/api/backfill/igdb-coop` accepte GET et POST (`Authorization: Bearer <CRON_SECRET>`) et répond 202 ; le traitement tourne dans `after()`.
- Les routes longues répondent 202 et travaillent dans after() quand leur code l’exige. Les routes et méthodes sont répertoriées dans docs/CRONS.md ; les cadences relèvent de la configuration externe.
- Connexion fermée par défaut (S0) : un compte sans Membership ACTIVE dans une communauté ACTIVE (`discordGuildId` dans sa liste OAuth `guilds`, REMOVED compris) est refusé, `AUTH_REQUIRE_GUILD_MEMBER` est sans effet ; les `ADMIN_DISCORD_IDS` peuvent ouvrir une session même sans Membership, sauf base indisponible. Cette exception de connexion n'accorde pas l'accès aux données collectives, qui exigent toujours une Membership (`src/auth.ts`, `src/lib/community-isolation.ts`).
- XP de tournoi (`TOURNAMENT_RESULT`, audit 1.11) : deux gardes. (1) Plafond glissant dans `awardXp` (`xpWindowCap`, `src/lib/xp.ts`) : au plus `TOURNAMENT_XP_WEEKLY_CAP` (5) gains par joueur sur `TOURNAMENT_XP_WINDOW_MS` (7 jours), comptés dans le ledger comme `CREATE_SESSION` / `PARTICIPATE` (24 h) ; un joueur n'a qu'un gain par tournoi. (2) `announceTournamentFinalization` (`src/lib/tournaments.ts`) ne verse AUCUN XP si moins de `TOURNAMENT_XP_MIN_ESTABLISHED_PARTICIPANTS` (3) participants ont une Membership ACTIVE depuis `TOWER_VOTER_MIN_TENURE_MS` (3 jours, la constante des votants Tower, `src/lib/tournament-xp-eligibility.ts`) ; le tournoi et son annonce Discord sont inchangés. Tout test qui attend de l'XP de tournoi doit créer des Membership à `joinedAt` ancien (par défaut `now()` = non établi). Valeurs proposées par l'audit, à valider par Maxime ; tests : `tournament-xp-caps.integration.test.ts`.
- Historique des soirées (`/sessions?tab=history`, `isSessionVisibleInHistory`) : une soirée DONE reste listée `DONE_SESSION_HISTORY_WINDOW_DAYS` (365) jours, une annulée et la RÉTENTION gardent `HISTORY_VISIBILITY_WINDOW_DAYS` (7) ; ne jamais ré-unifier les deux (production du 24/11 : historique vide). Le total de l'accueil (`getGroupStats`) est le plus grand du compteur `GroupSessionStats` et des soirées DONE du serveur affiché ; l'historique n'affiche que les soirées dont on est créateur ou invité ACTIF, dans le serveur affiché.
- Ping du rôle de jeu (Q19) : événement `SESSION_GAME_PING` (genre `OPT_IN_ROLE_PING`, salon seulement, jamais de MP), seulement à la création d'une soirée PUBLIQUE ou SUR CANDIDATURE d'un seul jeu ; la mention vient exclusivement de `buildGameRolePing` (docs/CENTRE_NOTIFICATIONS.md).
- klipy : les liens de page (`klipy.com/…`) sont refusés, seuls les liens d'image (`static.klipy.com/…`) fonctionnent (`src/lib/banner-url.ts`).

- `/api/admin/force-relogin` (déconnexion de tous les membres) : secret DÉDIÉ `FORCE_RELOGIN_SECRET`, jamais `CRON_SECRET` (503 sans lui, échec fermé) ; le bouton de `/admin?tab=reglages` n'en dépend pas. Étapes de mise en place : docs/ALLUMAGES.md § « Pour ChatGPT ».
- Journal d'erreurs serveur (audit « Journaux », Vercel Hobby ne garde que 1 h) : `persistServerError` (`src/lib/error-log.ts`, tâche de fond qui ne lève jamais, message nettoyé et tronqué à 300 caractères, regroupé par empreinte, 30 écritures par minute et par instance, sans effet en test et sur Preview) est appelé depuis les CHEMINS CRITIQUES seulement (crons, routeur d'interactions Discord, échec terminal d'une livraison), jamais depuis tout `logger.error` ; table `ServerErrorLog` (migration `20261124120000_server_error_log`), purge à 30 jours par `/api/cron/monthly-tasks`, lecture sur `/admin/erreurs` (requireAdmin). Sans interrupteur.
- Limitation de débit : `checkRateLimit` (`src/lib/rate-limit.ts`) est en mémoire, propre à chaque instance Vercel ; pour une action sensible (suppression ou export de compte, reconnexion forcée, enregistrement des commandes Discord), utiliser `await checkSharedRateLimit` (`src/lib/shared-rate-limit.ts`, compteur atomique dans `RateLimitWindow`, migration `20261123140000_shared_rate_limit`), qui applique d'abord la limite en mémoire ; jamais sur une route non authentifiée (une écriture en base par appel).
- Plafonds d'XP « vote » (audit 1.10, #585, valeurs proposées à valider) : au plus `MAX_PROPOSALS_PER_SESSION` (10, `src/lib/session-proposal-limit.ts`) propositions par soirée, refus de la 11e dans `proposeGame` (qui renvoie `{ ok, error }` ; soirée verrouillée `FOR UPDATE` pendant le décompte) ; au plus `VOTE_XP_CAP_PER_SESSION` (10, `src/lib/xp.ts`) gains `VOTE` par membre et par soirée, vérifiés dans `awardXp` (option `voteSession`, sous le verrou de la ligne de stats) et comptés dans le ledger : `sourceId` = id de la proposition, donc on retire les gains dont la proposition est dans une AUTRE soirée et les propositions retirées comptent encore (sinon proposer/voter/retirer contourne le plafond). Le vote reste enregistré, seule l'XP manque. Seul `proposeGame` est plafonné (les propositions de création, Discord et roulette sont uniques). Test : `proposals-votes.caps.integration.test.ts`.
- Plafond de créations par personne et par jour (audit 1.14) : 10 soirées (`Session`) et 5 tournois (`Tournament`), `src/lib/creation-quota.ts` (`assertDailyCreationQuota` / `consumeDailyCreationQuota`, compteurs partagés `dailyCreateSession` et `dailyCreateTournament`, fenêtre de 24 h = jour UTC en base). Toute NOUVELLE voie qui écrit une `Session` ou un `Tournament` à la demande d'une personne l'appelle DANS la transaction de création avec le client `tx` (un rejeu de la même intention, un refus ou une transaction annulée ne consomme rien ; un refus n'écrit ni soirée ni notification) puis traduit `DailyCreationLimitError` en message français (`SESSION_QUOTA_MESSAGE`, `TOURNAMENT_QUOTA_MESSAGE`). Plafonnés : formulaire `/sessions` (une série récurrente = une soirée), `/soiree creer` (même compteur), roulette « mode instantané », choix d'un créneau de sondage, tournois individuels et par équipes. NON plafonnés, volontairement : « Jouer maintenant » (`InstantSession`, autre modèle, une session active par personne), roulette différée (la `Session` naît du cron, qui ne doit pas échouer après coup), aucun `/tournoi creer` n'existe. `checkSharedRateLimit` accepte un 5ᵉ argument `client` (client de transaction) ; sans migration.
- Journal des opérations sensibles (cahier 19.1) : toute action d'administration qui écrit (communautés, correction d'XP, reconnexion forcée, contestations et arbitres Tower, réessais de nettoyage, enregistrement des commandes Discord) appelle `recordSensitiveOperation` (`src/lib/sensitive-operation-log.ts`, liste fermée d'actions, codes courts seulement, jamais de texte saisi ni de secret), lu sur `/admin/journal` (requireAdmin) ; une nouvelle action d'administration doit s'y ajouter (garde : `src/app/admin/sensitive-operations-guard.test.ts` échoue si une action d'administration qui écrit n'appelle pas `recordSensitiveOperation` ; y figurent aussi la route `force-relogin`, les grades Irregular, la confirmation des participants d'équipe et les onglets badges, jeux gratuits, statistiques de jeux, messages et superlatifs) ; migration `20261123130000_sensitive_operation_log`.
- Validation automatique Steam (défis Tower `temps`) : le temps compté est plafonné à 2 h par jour (`TOWER_STEAM_DAILY_CAP_MINUTES = 120`, `playtimeCapDays` / `cappedPlaytimeMinutes` dans `src/lib/tower-steam-measure-rules.ts`), jamais le delta Steam brut : jours civils Europe/Paris depuis l'attribution, au moins 1, borné par `ceil(écoulé / 24 h)` (changement d'heure de printemps). Un défi `temps` dont l'objectif dépasse 240 min (2 jours) n'est jamais atteint automatiquement et retombe sur la preuve et le vote. Les défis `succes` ne sont pas plafonnés (docs/TOWER_STEAM_AUTOVALIDATE.md).

## Notifications Discord
Plafond de MP personnels reçus : 20 par destinataire et par jour à l'enfilement (`assertDmQuota`, `DM_RECEIVED_DAILY_LIMIT`, `notification-delivery.ts`, limite partagée sans migration) ; au-delà, la livraison est conservée en SKIPPED (motif `dm_quota`) et journalisée, jamais envoyée ni perdue en silence. Seuls les nouveaux envois comptent (ni éditions, ni rejeux idempotents, ni salons).

`enqueue` (`createNotificationEvent` + `enqueueDelivery`, `src/lib/notification-delivery.ts`) → lignes `NotificationEvent` / `NotificationDelivery` → executor (`src/lib/notification-executor.ts`, route cron `/api/cron/notification-executor`) qui réclame les livraisons (bail), résout le contenu puis appelle Discord (`discord-rest.ts`, `discord-dm.ts`). Les actions n'appellent pas Discord directement quand le chemin bot est actif. Avec `NOTIFICATION_EXECUTOR_ENABLED=true`, `enqueueDelivery` planifie l'executor via `after()` (`notification-executor-kick.ts`) ; le cron n'est que le filet (retries, éditions différées).

Politique de livraison (lot 5, Q17 à Q19) : chaque `eventType` a un genre dans `src/lib/notification-kinds.ts` (liste fermée, échec fermé) et l'executor refuse AVANT tout envoi un MP non personnel, un nouveau message public qui n'est pas un moment marquant et un type inconnu (`FAILED`, `policy:<motif>`) ; tout nouvel événement doit y être classé (test de garde `notification-kinds.test.ts`) ; `discord-rest.ts` retire toute mention de rôle qui ne vient pas de `buildGameRolePing` ; détail et décisions : docs/CENTRE_NOTIFICATIONS.md.

Règles de ping (#116) : le créateur reçoit les MP mais n'est jamais mentionné dans le fil.
- Soirée : création, changement de date, « Soirée validée », rappel = mention dans le fil ET MP. Modification/fin = annonce et MP d'invitation édités, jamais de nouveau MP. MP fermé : mention de secours pour le créateur seulement.
- Tournoi : création = mention dans le fil ET MP ; lancement/fin/annulation = MP d'invitation édité.
- Roulette : jamais de mention ; MP d'invitation édité à la fin, MP de rappel conservé.

## Switches d'environnement
Tous les interrupteurs (rôle exact, dépendances, migrations, valeur relevée en Production, lot d'allumage) sont
dans [docs/ALLUMAGES.md](docs/ALLUMAGES.md#inventaire-des-interrupteurs--référence-exhaustive) — tableau de vue
d'ensemble puis détail intégral, à lire **seulement** si la ligne d'ETAT concernée l'exige. Ils sont tous éteints
par défaut ; allumage dans Vercel par ChatGPT, jamais par un agent.

## Outils
- Superpowers : planifier une grosse fonctionnalité.
- Context7 : doc Next / Prisma / Auth.js (avant de se fier à la mémoire).
- Playwright : vérifier un parcours dans le navigateur.
- `/security-review` avant de merger du code sensible (auth, Discord, crons, secrets).
- Ponytail / Headroom / CodeBurn : économie et suivi des tokens.
- claude-code-setup : hooks et automatisations.
- claude-mem : mémoire persistante entre sessions, activée.
- Session cloud : un hook `SessionStart` (`.claude/hooks/session-start.mjs`) installe les dépendances si besoin, lance `prisma generate`, puis `prisma migrate deploy` sur un Postgres local (127.0.0.1 uniquement, jamais Neon).
- CI GitHub Actions (`.github/workflows/ci.yml`) : `test:postgres` (service Postgres du job, jamais Neon), `npm test`, `next typegen` + `tsc`, lint, build. Attendre le check vert (`verify`) avant de sortir une PR de Draft.
- Au début d'une tâche, annonce en une ligne quels outils tu vas utiliser et pourquoi.

## Style de réponse
Réponses courtes, en français. Pas de recap inutile ni de re-explication du diff.

## Garde-fous (`.claude/`)
Hooks : lecture/écriture `.env*` et commandes contenant `neon.tech` bloquées ; modification de migrations existantes bloquée ; `eslint --fix` auto sur le fichier édité.
