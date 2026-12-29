# Routes cron et backfill

Toutes les routes de cette liste sont présentes dans le code. Les méthodes sont maintenues comme contrat par les tests de cohérence associés à ce document.

La route manuelle `/api/admin/force-relogin` n'est PAS une tâche planifiée : elle exige un secret dédié, `FORCE_RELOGIN_SECRET` (jamais `CRON_SECRET`, 503 sans lui). Les routes `/api/cron/*` et `/api/backfill/*` exigent `CRON_SECRET` et répondent 503 lorsque ce secret n’est pas configuré. Envoyer l’en-tête `Authorization: Bearer <CRON_SECRET>`. Les interrupteurs fonctionnels des jobs restent indépendants de cette authentification. La sonde de santé `GET /api/health` n'est pas une tâche métier : elle exige un secret dédié, `HEALTH_CHECK_SECRET` (jamais `CRON_SECRET`, 503 sans lui, 401 si faux), en-tête `Authorization: Bearer <HEALTH_CHECK_SECRET>` ; un outil de supervision ne peut donc pas déclencher les routes cron.

Le dépôt ne définit aucun déclencheur cron dans vercel.json. Le défi d’équipe Tower est préparé dans le workflow GitHub Actions `.github/workflows/tower-team-daily.yml` de #396; le schedule n’est pris en compte qu’après fusion dans la branche par défaut. Les autres tâches sont configurées par l’opérateur selon leur procédure propre; leur état réel n’est pas vérifiable depuis le code seul. Ne déduire aucun horaire des anciens comptes rendus.

## Routes cron et backfill

| Route | Méthodes | Rôle |
| --- | --- | --- |
| `/api/cron/tower-steam-autovalidate` | GET, POST | Validation automatique des défis Tower mesurables Steam (temps de jeu, succès) ; aucune lecture pour un joueur qui ne partage pas son activité (repli preuve + vote) ; 202 + `after()` ; OFF si `TOWER_STEAM_AUTOVALIDATE_ENABLED` absent ; aucun déclencheur créé, cadence externe (10 min conseillées) |
| `/api/cron/tower-team-daily` | GET | Défi d'équipe quotidien ; workflow GitHub Actions #396, slots UTC 16:00/17:00 avec garde « heure de Paris ≥ 18 »; OFF si interrupteur absent; Preview bloquée |
| `/api/cron/close-sessions` | GET | Clôture des sessions échues |
| `/api/cron/community-guild-sync` | GET | Synchronisation de l’état des communautés Discord |
| `/api/cron/discord-thread-cleanup` | GET | Nettoyage des fils Discord |
| `/api/cron/free-game-discord` | GET | Préparation des annonces de jeux gratuits |
| `/api/cron/monthly-tasks` | GET | Tâches mensuelles ; **purge à 30 jours du journal d'erreurs serveur** (`ServerErrorLog`, lu sur `/admin/erreurs`) : ce cron quotidien tourne même interrupteurs éteints, il doit donc rester planifié 1 fois par jour ; purge à 30 jours des compteurs `SteamPlayDay` (XP Steam) ; purge à 30 jours de l'identifiant Discord gardé pour retirer les rôles d'un compte supprimé (E04) ; purge des archives du bilan expirées à 12 mois (A68), par lot de 1 000, indépendante du mode de rétention des soirées ; prochain passage quotidien (environ 24 h, hors retard/saturation ou lecture seule) |
| `/api/cron/notification-executor` | GET | Livraison de la file de notifications |
| `/api/cron/refresh-discord-profiles` | GET | Rafraîchissement des profils Discord |
| `/api/cron/reminders` | GET | Rappels de sessions ; balayages des espaces d'équipe (suppression des salons d'équipes dissoutes, reprise des équipes sans espace : 3 au plus par passage) |
| `/api/cron/retention-cleanup` | GET | Nettoyage de rétention |
| `/api/cron/steam-library-full-sync` | GET, POST | Synchronisation Steam complète ; ne parcourt que les joueurs qui partagent leur activité (réglage de confidentialité Steam unique `User.steamPlayXpEnabled`) |
| `/api/cron/steam-library-sync` | GET | Synchronisation Steam incrémentale (activité, « En jeu maintenant ») ; ne lit QUE les joueurs qui ont activé le réglage de confidentialité Steam unique (`User.steamPlayXpEnabled`, éteint par défaut) ; réutilise aussi son passage pour l'XP gagnée en jouant (`STEAM_PLAY_XP_ENABLED`, éteint par défaut, aucun nouveau cron, aucun appel Steam de plus pour « En jeu maintenant »). Cadence déclarée par Maxime : environ 15 min avec pause nocturne (2 h-8 h), à confirmer par ChatGPT |
| `/api/cron/game-rank-import` | GET | Import borné des rangs déclarés via Riot LoL/TFT, FACEIT et Hypixel, plus niveau Steam uniquement si « Partager mon activité Steam » est activé ; OFF si `GAME_RANK_IMPORT_ENABLED` absent ; aucun cron créé |
| `/api/cron/booster-sync` | GET | Lecture REST de `premium_since` (soutiens Nitro) et des `roles` du membre (grade Irregular synchronisé depuis Discord, C008, `TOWER_IRREGULAR_DISCORD_ROLE_ID`) ; OFF si `DISCORD_BOOSTERS_ENABLED` absent ; aucun cron créé |
| `/api/cron/rank-roles-sync` | GET | E04 : met en file les membres dont le rang de la Tour ou le grade a changé et revérifie quelques membres à tour de rôle (25 au plus par serveur et par passage) ; OFF sauf `DISCORD_RANK_ROLES_ENABLED=true` et `DISCORD_RANK_ROLES_MODE=execute` ; 202 + `after()` ; aucun cron créé, une fois par jour conseillée ([ROLES_DISCORD_E04.md](ROLES_DISCORD_E04.md)) |
| `/api/cron/hosting-usage` | GET | Alerte avant saturation de l'hébergement gratuit (taille de la base ; 200 sous 70 %, 503 au-delà, le moniteur externe prévient par e-mail) ; OFF si `HOSTING_ALERT_ENABLED` absent ; lecture seule ; aucun cron créé |
| `/api/cron/faction-war` | GET | Guerre des factions : clôt la guerre du mois passé (une heure après sa fin) et ouvre celle du mois ; rejouable, une fois par jour après 1 h conseillée ; OFF sans `FACTION_WAR_ENABLED` ; 503 sans `CRON_SECRET` ; 500 si une communauté a échoué ; aucun cron créé ([FACTIONS.md](FACTIONS.md)) |
| `/api/cron/team-captain-handover` | GET | Passation des capitaines d’équipe inactifs ; OFF et dry-run par défaut |
| `/api/cron/tournament-teams` | GET | Relance des confirmations de résultat (12 h) et lancement des tournois d’équipes à l’échéance d’inscription ; OFF sans `TOURNAMENT_TEAMS_ENABLED` ; 503 sans `CRON_SECRET` |
| `/api/cron/team-applications` | GET | Relance (48 h) et expiration (7 j) des candidatures d’équipe, retrait des accès Discord des membres non actifs ; OFF sans `TEAM_RECRUITERS_ENABLED` ; 503 sans `CRON_SECRET` |
| `/api/backfill/game-news` | POST | Backfill des nouvelles de jeux |
| `/api/backfill/igdb-coop` | GET, POST | Backfill des données coop IGDB |
| `/api/backfill/seed-reconcile` | GET, POST | Réconciliation des données seed ; le backfill d'XP ne traite que les soirées créées avant le 23/11/2026 (`XP_CAPS_START`), jamais un gain refusé par un plafond |
| `/api/backfill/steam-store` | POST | Backfill des données Steam Store |
| `/api/backfill/tournament-badges` | POST | Rattrapage des badges « tournois remportés » (victoires en équipe comprises, sans celles qui n’ont pas rapporté d’XP), à la demande, jamais planifié. **Essai par défaut** : répond `{execute, communities, missing, awarded}` sans rien écrire ; `?execute=true` attribue. Rejouable, sans notification ni message Discord. Membres partis et serveurs suspendus compris : leur badge est inscrit sans XP, versé au premier contrôle après leur retour. **Juste après le déploiement de #1043 : essai, puis exécution** ; sinon le prochain tournoi terminé annonce sur Discord les anciens badges de ses participants |

## Réponse 202 et `after()` (limite cron-job.org de 30 s)

cron-job.org coupe à 30 s. Les routes dont le travail peut les dépasser répondent `202` après l’authentification et les interrupteurs, puis travaillent dans `after()` (modèle : `steam-library-full-sync`). Le résultat est dans les logs Vercel (`début` / `fin`, erreurs en `logger.error` ; un `début` sans `fin` = coupure plateforme, sur Vercel seulement : hors Vercel `maxDuration` est ignoré et seuls les budgets internes arrêtent un passage). Éteint, une route répond toujours `{enabled:false…}` en 200, de façon synchrone.

Converties en 202 :

| Route | Raison | `maxDuration` |
| --- | --- | --- |
| `/api/cron/notification-executor` | lot d’appels Discord, budget interne 50 s ; règle aussi la clôture des défis Tower quand `TOWER_CHALLENGES_ENABLED=true` (échéance de 15 s, lots de 25 tentatives, dans le même budget de 50 s) et la fin de saison du pass quand `SEASON_PASS_ENABLED=true` (échéance de 30 s, même budget) | 60 |
| `/api/cron/retention-cleanup` | purges et programmations, budget interne 45 s | 60 |
| `/api/cron/refresh-discord-profiles` | un appel HTTP Discord par compte, sans budget propre | 300 |
| `/api/cron/tower-steam-autovalidate` | au plus 25 lectures de l’API Steam par passage, budget interne 50 s ; une tentative n’est pas relue avant 10 minutes | 60 |

Aussi en 202 : `/api/cron/booster-sync` (un appel REST Discord par membre, lots de 100, budget 40 s, `maxDuration` 60).

Déjà en 202 : `steam-library-full-sync` et les backfills (`igdb-coop`, `seed-reconcile`, `steam-store`, `game-news`).

Laissées synchrones (travail court ou budget interne) :

| Route | Raison | `maxDuration` |
| --- | --- | --- |
| `community-guild-sync` | budget Discord de 20 s | défaut plateforme |
| `steam-library-sync` | budget de 25 s | 45 |
| `discord-thread-cleanup` | au plus 25 actions et budget de 45 s par passage (#355), uniquement des écritures en base (file) ; arrêt signalé par `truncated: true` | 60 |
| `free-game-discord` | uniquement des écritures en base (file) | 60 |
| `monthly-tasks` | no-op hors de la date d’échéance | défaut plateforme |
| `close-sessions` | requêtes et écritures en base, les annonces sont mises en file ; budget de 45 s (#354), arrêt signalé par `budgetExhausted: true` | 60 |
| `reminders` | idem, avec verrou ; à surveiller si le volume de sessions grossit | 60 |
| `team-captain-handover` | au plus 25 équipes préfiltrées ; dry-run sauf `TEAM_CAPTAIN_HANDOVER_MODE=execute` | 60 |
| `tournament-teams` | au plus 100 relances et 25 lancements par communauté et par passage ; le reste est repris au passage suivant | 60 |
| `team-applications` | au plus 100 candidatures et 50 retraits d’accès par communauté et par passage ; le reste est repris au passage suivant | 60 |

Un budget atteint n’est pas une erreur : le travail restant est repris au passage suivant (étapes idempotentes). Au-delà de 30 s, cron-job.org coupe la connexion mais la fonction continue jusqu’à son budget.

Les durées maximales éventuellement déclarées sont visibles dans chaque route source. Ce document ne fixe pas de fréquence ni ne prétend qu’un job externe est configuré.

## Défi d'équipe de 18 h et expiration des défis (relevé du 29/11/2026)

**Attribution de 18 h et heure d'été.** Le code est insensible au changement d'heure : `assignDailyTowerTeamChallenges` (route `tower-team-daily` ET cron `notification-executor`) n'attribue qu'à partir de **18:00 Europe/Paris** (`isTowerTeamDailyDue`, heure lue en fuseau de Paris) et une seule fois par jour de Paris (clé `team-<jour>`). Le workflow GitHub `tower-team-daily.yml` pose deux créneaux UTC (16:00 et 17:00) avec la même garde. Seule une tâche **externe** (cron-job.org) peut dériver : si elle est réglée à **17:00 UTC fixe**, elle appelle à 18:00 Paris l'hiver mais à **19:00 Paris l'été** (attribution tardive d'une heure, sans échec). **Correctif (réglage externe, non vérifiable depuis le code)** : régler le fuseau de la tâche sur **Europe/Paris, 18:05** (valeur prévue par [ALLUMAGES.md](ALLUMAGES.md)) ; à défaut, deux tâches UTC à 16:05 et 17:05 (la seconde est sans effet le même jour). Le cron `notification-executor` attribue de toute façon dès son premier passage après 18:00 Paris.

**Expiration des défis : paresseuse, par conception.** L'énumération `TowerChallengeAttemptStatus` n'a pas d'état « expiré » (ASSIGNED, SUBMITTED, APPROVED, REJECTED) : une tentative dont `expiresAt` est dépassé reste `ASSIGNED` en base, et aucune tâche planifiée ne la change. Ce n'est pas un défaut : chaque lecture compare `expiresAt` à l'heure courante (preuve refusée « EXPIRED », mesure Steam et remplacement exigent `expiresAt > maintenant`, défi d'équipe non rejoignable), et une tentative expirée ne bloque aucune nouvelle attribution (seul le délai de 12 h depuis la dernière attribution s'applique). Un décompte SQL des lignes `ASSIGNED` avec `expiresAt` passé n'est donc pas une anomalie ; il ne sert à rien de les « nettoyer ».
