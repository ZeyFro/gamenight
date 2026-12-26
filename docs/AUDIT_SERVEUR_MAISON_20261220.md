# Audit serveur maison : H01, H02, H04 (20/12/2026)

Rapport de lecture du code à la date du 20/12/2026 (base : `main` au commit `dd2af72d`). **Aucune migration de l'hébergement n'est faite ici, aucun code applicatif n'est modifié, aucune variable ni aucun interrupteur n'est positionné.** Cible décrite dans [HEBERGEMENT_SERVEUR_MAISON.md](HEBERGEMENT_SERVEUR_MAISON.md) : serveur maison 24 h/24 (Docker, Cloudflare Tunnel, PostgreSQL local), Vercel + Neon en secours en lecture seule.

Méthode : lecture du code (`src/`, `scripts/`, `.github/workflows/`, `vercel.json`, `next.config.ts`, `docker/`, `packaging/`) et des documents `CRONS.md`, `ALLUMAGES.md`, `HEBERGEMENT*.md`. Rien n'a été exécuté contre Neon ni contre une base réelle. Quand un constat repose sur un comportement de bibliothèque que je n'ai pas essayé, il est marqué **à vérifier par un essai**.

> **Mise à jour du 24/12/2026** : l'état réel de chaque point est en [§ 8](#8-état-au-24122026-lot-h04). Les sections 1 à 7 restent le constat du 20/12.

## 1. Synthèse

Le dépôt a déjà des bases saines pour l'auto-hébergement : `scripts/gamenight-server.mjs` (arrêt propre), `packaging/systemd/gamenight.service`, `docker/voice-worker/Dockerfile` (qui construit en réalité toute l'application), `scripts/db-migrate.mjs` (migration hors build, cible vérifiée), aucune limitation par IP, aucun `@vercel/analytics`, `speed-insights`, `kv` ni `edge-config`, `proxy.ts` sur le runtime Node (pas Edge). La migration n'a **aucun verrou irréversible**, mais cinq points la bloquent ou la dégradent en silence si on les oublie :

| # | Constat | Gravité |
| --- | --- | --- |
| 1 | Le client Prisma utilise toujours l'adaptateur Neon (WebSocket) hors test : `src/lib/prisma.ts:2,25`. | **Bloquant** |
| 2 | Les liens Discord et `metadataBase` viennent de `VERCEL_*` : sur le serveur maison, les messages partent **sans lien** (pas d'erreur). `src/lib/app-url.ts:27-31`. | **Bloquant (silencieux)** |
| 3 | Les images (galerie, preuves Tower, bannières) sont dans Vercel Blob, sans équivalent local : `src/lib/session-gallery.ts:44`, `src/app/profil/actions.ts:230`. | **Bloquant** pour les médias |
| 4 | Les bails et budgets supposent que la plateforme tue la fonction à `maxDuration` ; hors Vercel, plus rien ne la tue. `src/lib/cron-lock.ts:20-45`. | À adapter |
| 5 | Le conteneur d'application écoute sur `127.0.0.1` seulement, et aucun compose complet (application + Postgres + `cloudflared`) n'existe. `scripts/gamenight-server.mjs:69`, `docker/voice-worker/Dockerfile`. | À adapter |

Autres points notables : le workflow `migrate-production.yml` vise Neon et déclenche un déploiement Vercel (§ 2.9), la sonde `/api/health` partage `CRON_SECRET` (§ 2.10), aucun interrupteur « lecture seule » n'existe encore (§ 2.11), et le nombre réel de crons est **19 routes** (§ 4).

## 2. H04 : audit rétroactif, ce qui suppose Vercel ou Neon

Gravité : **bloquant** = ne fonctionne pas ou dégrade en silence sans changement ; **à adapter** = fonctionne mais avec une hypothèse fausse hors Vercel ; **sans effet** = aucun impact.

### 2.1 Base de données et adaptateur Neon

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/lib/prisma.ts:2,25` ; `package.json` (`@neondatabase/serverless`, `@prisma/adapter-neon`) | Hors test, le client est créé avec `new PrismaNeon({ connectionString: DATABASE_URL })`. Aucun chemin « PostgreSQL ordinaire » en production ; l'autre branche (`datasourceUrl`) est réservée à `TEST_DATABASE_URL` en local ou à `RECETTE_E2E`. | Le pilote serverless de Neon parle à un proxy WebSocket propre à Neon. Face à un PostgreSQL ordinaire il ne se connecte pas, sauf proxy WebSocket dédié (**à vérifier par un essai**). Sans changement, l'application ne démarre pas sur la base locale. | **Bloquant** | Ajouter un choix explicite et fermé par défaut sur le comportement actuel : un interrupteur (ex. `DATABASE_DRIVER=neon` par défaut, `native` pour le serveur maison) qui bascule sur `new PrismaClient()` sans adaptateur (moteur natif Prisma, **sans nouvelle dépendance**). Garder l'adaptateur Neon pour la copie de secours Vercel. À décider (§ 7) : ce n'est pas un « petit fix », c'est un changement de comportement, donc non appliqué ici. |
| `prisma/schema.prisma:26-27` | `datasource db` avec `url = env("DATABASE_URL")` seulement, pas de `directUrl`. | Sans effet sur Neon aujourd'hui. Sur le serveur maison, une seule URL suffit (pas de pooler). | Sans effet | Rien. |
| `.github/workflows/migrate-production.yml:37-44` | Refuse toute URL contenant `-pooler` (convention Neon). | Spécifique Neon ; une URL locale ne contient jamais ce mot, donc la garde ne gêne pas. | Sans effet | Rien. |
| `scripts/db-migrate-lib.mjs:70` | `pooled: host.includes("-pooler")`. | Même remarque. | Sans effet | Rien. |
| `src/app/api/cron/hosting-usage/route.ts` ; `src/lib/hosting-usage.ts:7-18` | Alerte à 70 % d'un plafond de **1 Gio** (offre gratuite Neon). | Sur disque local, la limite n'a plus de sens ; le 503 « alerte » déclencherait de fausses alertes. | À adapter | Soit ne pas planifier cette route (interrupteur `HOSTING_ALERT_ENABLED` absent), soit régler `HOSTING_STORAGE_LIMIT_BYTES` (variable déjà prévue, `hosting-usage.test.ts:41`) sur la taille du disque dédié. |
| `src/lib/discord-autocomplete.ts:11`, `src/lib/tower-steam-measure.ts:58-60`, `src/lib/cron-lock.ts:22` | Commentaires et marges prévus pour le démarrage à froid de Neon. | Sans effet fonctionnel ; les marges deviennent simplement larges. | Sans effet | Rien. |
| `src/lib/prisma.ts` (pas de `connection_limit`) | Aucune limite de connexions réglée : Prisma ouvre par défaut `num_cpus*2+1` connexions par processus. | Sur Vercel, chaque instance serverless ouvre son pool contre le pooler Neon. Sur un seul processus, le pool est unique (voir § 3, points de charge). | À adapter | Régler `connection_limit` dans l'URL locale et le `max_connections` de PostgreSQL ; voir § 3. |

### 2.2 `after()`, `maxDuration` et routes en 202

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/app/api/discord/interactions/route.ts:4,28-38` | `maxDuration = 120`, et 11 `after(...)` : l'interaction répond dans les 3 s de Discord, le traitement continue après la réponse. | `after()` fonctionne en `next start` (processus Node persistant) ; il est même plus fiable que sur serverless. Mais plus rien ne coupe à 120 s. | À adapter (gain) | Garder tel quel ; prévoir des délais d'attente (`AbortSignal.timeout`) sur les appels externes, voir 2.2 suivant. |
| 24 routes (`grep "maxDuration = "` dans `src/app/api`) : de 15 s (`tower-onboarding-panel`) à 300 s (`steam-library-full-sync`, `refresh-discord-profiles`, `seed-reconcile`, `igdb-coop`) | `maxDuration` est lu par Vercel, **ignoré** par `next start`. | La documentation (`CRONS.md`, « un `début` sans `fin` = coupure plateforme ») et les budgets internes supposent une coupure dure. Hors Vercel, un appel bloqué dans `after()` n'est jamais interrompu : le travail reste en vie, sans plafond. | À adapter | Les budgets **internes** (25 à 50 s, 240 s) restent la vraie protection : vérifier qu'ils couvrent chaque boucle. `refresh-discord-profiles` n'a **pas** de budget propre (`route.ts:27-29`) : un appel Discord qui pend le fait durer sans limite. À corriger à part (recommandation R6). |
| `src/lib/cron-lock.ts:20-45` (`CRON_LOCK_LEASE_MS = 90_000`) | Bail de 90 s dérivé du « `maxDuration` 60 s + marge » : « une exécution plus vieille que le bail est forcément morte ». | Faux hors Vercel : une exécution lente survit au bail et une seconde peut démarrer en parallèle (doublon de rappels). Le commentaire reconnaît déjà la limite. | À adapter | Renouvellement du bail (battement) ou budget interne strictement < bail ; `reminders` a un budget de 45 s, donc le risque est faible mais plus garanti par la plateforme. |
| `src/lib/notification-executor-kick.ts:29-41` | Un passage de l'executor est planifié par `after()` à chaque écriture de livraison ; une seule demande en attente par **instance**. | Pour un processus unique c'est idéal (déduplication parfaite). Le bail par ligne (`FOR UPDATE SKIP LOCKED`) protège déjà plusieurs instances. | Sans effet (gain) | Rien. |
| `src/lib/error-log.ts:19,117`, `src/auth.ts:129`, `src/app/layout.tsx:82`, `src/app/tower/palmares/page.tsx:33` | `after()` pour des tâches courtes. | Fonctionne en `next start`. | Sans effet | Rien. |
| `docs/CRONS.md` (§ « Réponse 202 et `after()` ») | La raison d'être des 202 est la limite de 30 s de cron-job.org. | Avec un ordonnanceur local, on peut attendre la fin ; on garde néanmoins le 202 pour ne pas changer le contrat. | À adapter (doc) | Mettre à jour la doc quand le serveur maison est en service. |

### 2.3 Paquets et services `@vercel/*`

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `package.json:27` (`@vercel/blob`) ; `src/lib/session-gallery.ts:44`, `src/lib/account-deletion.ts:3`, `src/lib/banner-blob.ts:1`, `src/app/sessions/actions/gallery.ts:3`, `src/app/profil/actions.ts:3,230`, `src/lib/tower-proof-images.ts:1`, `src/app/api/sessions/[sessionId]/media/[mediaId]/route.ts:1`, `src/app/api/tower/proof-image/.../route.ts:1` | 8 fichiers utilisent Vercel Blob (jetons `SESSION_MEDIA_BLOB_TOKEN` et `BLOB_READ_WRITE_TOKEN`). | C'est un service **Vercel**, indépendant de l'hébergement du code : les appels `put/get/del/list` fonctionnent depuis n'importe quel serveur tant que le jeton est valide. Mais le stockage reste chez Vercel, hors de la sauvegarde du serveur maison, et il tombe avec Vercel. Aucune abstraction n'isole le stockage : les 8 fichiers appellent le SDK directement. | **Bloquant** pour une indépendance totale ; sans effet pour une migration partielle | Décision (§ 7). Option A : garder Blob (aucun changement, médias hors sauvegarde maison). Option B : couche de stockage (disque local servi par une route, ou stockage compatible S3) : travail réel, PR dédiée. Dans tous les cas : inclure les médias dans la stratégie de sauvegarde. |
| `package.json`, `src/` | Aucun `@vercel/analytics`, `@vercel/speed-insights`, `@vercel/kv`, `@vercel/edge-config` dans les dépendances ni dans le code. | Rien à retirer. | Sans effet | Rien. |
| `package.json` (`@vercel/cli-config` dans `overrides`) | Entrée de surcharge npm, pas une dépendance d'exécution. | Sans effet. | Sans effet | Rien. |

### 2.4 Variables `VERCEL_*` et origine publique

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/lib/app-url.ts:27-31`, `src/lib/discord-links.ts:7-25` | `resolveAppOrigin` ne lit que `VERCEL_ENV`, `VERCEL_PROJECT_PRODUCTION_URL` et `VERCEL_URL` ; sans elles elle renvoie `null` et `gameNightLine` renvoie `null` : le message part **sans** ligne « Ouvre GameNight ». | Sur le serveur maison ces variables n'existent pas. Aucune erreur, aucun test rouge : les liens des annonces de soirée, tournoi, roulette, rappels, onboarding disparaissent. Appelants : `roulette-dm.ts:80`, `instant-session-announce.ts:224,342`, `team-application-notify.ts:84`, `tournament-team-notify.ts:119`, `tower-challenge-announcements.ts:111`, `onboarding-reminder.ts:43`, `tournois/actions.ts:194`. | **Bloquant (silencieux)** | Repli explicite sur une variable d'origine publique (`AUTH_URL`, déjà obligatoire) quand `VERCEL_*` est absente. Comportement inchangé sur Vercel. À faire avant la bascule ; non appliqué ici car cela change le comportement hors Vercel (R2). |
| `src/app/layout.tsx:54-56` | `metadataBase` (aperçu des liens dans Discord) dérivée des mêmes variables. | Même cause : sans origine, Next retombe sur son comportement par défaut (aperçus sans URL absolue). | À adapter | Même correctif que ci-dessus. |
| `src/lib/tournament-announce.ts:639`, `session-announce.ts:1348`, `team-invite-link.ts:60`, `monthly-recap.ts:189`, `force-relogin.ts:33` | Ces cinq fichiers lisent `AUTH_URL ?? "http://localhost:3000"`. | Incohérence interne : deux mécanismes d'origine dans le même dépôt. Si `AUTH_URL` n'est pas posée, des liens `localhost` partent sur Discord. | À adapter | Un seul résolveur (R2). Vérifier que `AUTH_URL` vaut le domaine public du tunnel. |
| `src/lib/preview-safety.ts:7`, `src/lib/notifications.ts:27`, `src/lib/web-push-delivery.ts:9`, `src/lib/error-log.ts:107`, `src/lib/tower-onboarding-panel.ts:42`, `src/lib/notification-executor.ts:839`, routes cron `tournament-teams:14`, `team-applications:14`, `notification-executor:62`, `team-captain-handover:11` | La protection « aucune écriture Discord ni cron depuis une Preview » repose sur `VERCEL_ENV === "preview"`. | Sur le serveur maison la valeur est absente, donc **rien n'est bloqué**. C'est voulu en production, mais un environnement de recette lancé hors Vercel (même code, vrai jeton Discord) n'a plus cette sécurité. | À adapter | Ne jamais copier les variables de production sur une copie de test. Prévoir un interrupteur équivalent (ex. `GAMENIGHT_ENV=preview`) avant d'héberger une recette sur le serveur maison. |
| `src/instrumentation.ts:6` | Le worker de présence vocale ne démarre que si `!process.env.VERCEL`. | Correct pour le serveur maison : `VERCEL` absent, mode `standalone`. | Sans effet (gain) | Rien. |
| `scripts/assert-migrations-applied.mjs:12,85`, `scripts/build.mjs`, `scripts/vercel-ignore-build.mjs` | La garde « le schéma de la base correspond au code » ne s'exécute que si `VERCEL_ENV=production`. | Un build Docker sur le serveur maison n'a **aucune** garde de ce genre (et le `Dockerfile` appelle directement `next build`, `docker/voice-worker/Dockerfile`). | À adapter | Faire tourner `scripts/db-migrate.mjs` (dry-run) puis `--execute` dans la procédure de déploiement maison avant de démarrer le conteneur (§ 2.9). |

### 2.5 `vercel.json`, en-têtes, middleware, runtime

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `vercel.json` | `regions: ["fra1"]`, `ignoreCommand`, déploiement limité à `main`. **Aucun `crons`** (confirmé : le dépôt ne définit aucun déclencheur Vercel). | `regions` reste utile pour la copie de secours (Frankfurt, près d'une base européenne). Aucun cron Vercel à migrer. | Sans effet | Rien. |
| `next.config.ts:41-52` | En-têtes de sécurité (CSP, HSTS 2 ans, etc.) posés par Next, pas par Vercel. | Ils partent donc aussi du serveur maison. Cloudflare ne doit pas les écraser. HSTS : le domaine servi par le tunnel doit être en HTTPS de bout en bout côté navigateur (c'est le cas avec Cloudflare). | Sans effet | Vérifier une fois en ligne (`curl -I`). |
| `next.config.ts` (`images.remotePatterns`, `minimumCacheTTL` 30 jours) | L'optimiseur `next/image` s'exécute dans le processus et écrit dans `.next/cache`. | Sur Vercel il est facturé et mutualisé ; en local il consomme CPU/RAM (bibliothèque `sharp`) et disque. En conteneur en lecture seule, le cache doit être un volume inscriptible (déjà prévu par le compose du worker : tmpfs sur `/app/.next/cache`, donc cache perdu à chaque redémarrage). | À adapter | Volume persistant pour `.next/cache` ; surveiller la première rafale de couvertures de jeux. |
| `src/proxy.ts:15-17,54` | Équivalent « middleware » de Next 16, runtime **Node**, avec appel base (`hasAdminAccess`). | Aucun runtime Edge dans le dépôt (`grep runtime = "edge"` : aucun). Fonctionne en `next start`. | Sans effet | Rien. |
| `src/auth.ts:32-34` | `trustHost: true` (commentaire : « Vercel sert l'app derrière un proxy `x-forwarded-host` »). | Derrière Cloudflare Tunnel, l'hôte arrive aussi par `x-forwarded-host`/`Host`. Fonctionne. Les URL de rappel OAuth Discord doivent être mises à jour (déjà prévu, point 4 de `HEBERGEMENT_SERVEUR_MAISON.md`). | Sans effet | Corriger le commentaire plus tard (« derrière un proxy »). |

### 2.6 Détection d'adresse IP et en-têtes de proxy

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| Recherche de `x-forwarded-for`, `x-real-ip`, `x-vercel-*`, `cf-connecting-ip` dans `src/` | **Aucune occurrence** hors commentaire (`src/auth.ts:32`). Aucune limitation, journalisation ou autorisation par IP. | Les limiteurs sont tous par identifiant d'utilisateur (`checkRateLimit(userId, …)`, 187 appels ; seule exception : `csp-report`, clé globale `route.ts:27`). Cloudflare Tunnel n'a donc aucun effet sur l'identité des clients. | Sans effet | Rien. À noter : les journaux n'auront que l'IP de `cloudflared` (127.0.0.1) ; si besoin d'IP client, lire `cf-connecting-ip` plus tard. |

### 2.7 Limitation de débit et états en mémoire

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/lib/rate-limit.ts:26` | `Map` en mémoire, **jamais purgée** (les clés `action:userId` ne sont retirées nulle part ; seuls les horodatages d'une clé consultée sont filtrés). | Sur Vercel les instances sont recyclées en quelques minutes. Sur un processus qui tourne des semaines, la `Map` grossit lentement (utilisateurs × actions : quelques milliers d'entrées pour un petit groupe, donc négligeable aujourd'hui). | À adapter (faible) | Purge périodique des clés vides si la communauté grossit ; sinon rien. |
| Même fichier, côté sécurité | Processus unique = la limite est **exacte** (sur Vercel elle est par instance, donc contournable en parallèle). | Gain. Les actions sensibles gardent `checkSharedRateLimit` (base). | Sans effet (gain) | Rien. |
| 79 fichiers de `src/lib` (hors tests) portant des `Map`/`globalThis` (ex. `tonight-rules.ts`, `scoreboard.ts`, `game-library.ts`) | Caches et états en mémoire de processus. | Perdus à chaque redémarrage, et **divergents** si un jour deux instances tournent (par exemple le serveur maison et Vercel en même temps). Une bascule vers Vercel en lecture seule repart de caches vides : normal. | Sans effet | Ne jamais lancer deux instances d'écriture simultanément (déjà la règle). |

### 2.8 Cache, revalidation, ISR

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/lib/gamerpower-free-games.ts:131,150`, `src/lib/game-purchase.ts:6,10` | Deux `unstable_cache` (revalidation 1 h pour le prix Steam). | Le cache de données Next est écrit dans `.next/cache` : sur disque local en `next start` (perdu si le dossier est en tmpfs). Sur Vercel il est mutualisé. | À adapter (faible) | Volume pour `.next/cache`, ou accepter un cache froid après redémarrage. |
| 370 appels `revalidatePath`/`revalidateTag` (`grep` sur `src`), 32 `export const dynamic` | Invalidation de pages après chaque action. | Fonctionne sur un processus unique. Si un jour il y a deux instances (rolling), l'invalidation ne se propage pas d'une instance à l'autre (cache local). | Sans effet (processus unique) | Une seule instance d'écriture. |

### 2.9 Déploiement et workflows GitHub

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `.github/workflows/migrate-production.yml:13-14,21-76,86-91` | Après un push sur `main` touchant `prisma/`, applique `migrate deploy` sur la base visée par le secret `PRODUCTION_MIGRATION_DATABASE_URL` (Neon), puis appelle un Deploy Hook **Vercel**. | La base de référence est désormais celle du serveur maison. Appliquer les migrations sur Neon seulement ne met pas à jour la base qui fait foi, et un runner GitHub n'atteint pas le serveur (aucun port ouvert). Les deux seront désalignés si la réplication Neon est logique : une migration de schéma ne s'y propage **pas** automatiquement. | **Bloquant** pour le processus de migration | Décider d'une procédure unique (§ 7) : migration appliquée **d'abord** sur le serveur maison (`scripts/db-migrate.mjs`, hors build), puis sur la copie Neon, avant le déploiement Vercel. Garder le workflow pour la copie de secours seulement. |
| `.github/workflows/precheck-production.yml:58` | Précontrôle en lecture seule, avec `VERCEL_ENV: production` pour contourner la garde. | Cible Neon. | À adapter | Idem. |
| `.github/workflows/tower-team-daily.yml:12-40` | Planificateur GitHub (créneaux 16 h et 17 h UTC) qui appelle `GAMENIGHT_CRON_BASE_URL` avec `CRON_SECRET`. | Dépend d'une URL **publique** pour les routes cron et d'un planificateur GitHub réputé en retard (jusqu'à plus d'une heure, voir le commentaire du fichier). | À adapter | À remplacer par un minuteur local (§ 4, recommandation de cadence). Si la route est un jour bloquée au niveau Cloudflare, ce workflow cassera. |
| `.github/workflows/ci.yml`, `neon-test-*.yml` | CI sur Postgres du job ; les workflows `neon-test-*` appliquent des migrations sur une base de test Neon (arbitre). | Indépendants de l'hébergement de production. | Sans effet | Rien. |
| `docker/voice-worker/Dockerfile:11-14,20-35` | Image multi-étapes (`npx next build` sans migration), utilisateur `node`, `HEALTHCHECK` TCP sur `127.0.0.1:3000`. | C'est déjà une image d'application complète, mais nommée « voice-worker », sans `PORT`, sans mode `0.0.0.0`. | À adapter | Voir le constat suivant. |
| `scripts/gamenight-server.mjs:69,78` ; `packaging/systemd/gamenight.service` | Le serveur écoute **uniquement** sur `127.0.0.1:3000`. | Correct si `cloudflared` tourne sur la même machine (service systemd). Dans un **conteneur**, un autre conteneur (`cloudflared`) ou l'hôte ne peut pas joindre `127.0.0.1` du conteneur d'application. | À adapter | Soit `cloudflared` en systemd sur l'hôte avec réseau `host`, soit un réglage d'écoute (variable) pour que le conteneur écoute sur son interface interne, jamais publiée sur l'hôte. |
| (absent) | Aucun `compose.yaml` d'ensemble : application, PostgreSQL, `cloudflared`, sauvegarde. Le `compose.yaml` existant ne contient que le worker et un Postgres jetable de test. | Rien d'automatisé pour la mise en place (point H03). | À adapter | Hors périmètre de cet audit (H03). |

### 2.10 Secrets et sonde de santé

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| `src/app/api/health/route.ts:16-35` | `/api/health` exige `CRON_SECRET` et fait un `SELECT 1`. | Un contrôle d'état Cloudflare (bascule automatique) et un moniteur externe devraient pouvoir sonder sans détenir le secret des crons métier. Un `SELECT 1` ne prouve pas que `next` répond aux vraies pages. Le séparer du secret des crons est le point 1 de la demande de Maxime (traité dans une PR distincte). | À adapter | Après la séparation du secret : secret dédié à la sonde, et une sonde de « disponibilité » (processus) séparée d'une sonde « base ». |
| `src/app/api/cron/*`, `src/app/api/backfill/*` | Toutes exigent `CRON_SECRET` et répondent 503 sans lui. | Avec Cloudflare Tunnel, ces routes sont **publiquement joignables** (même nom de domaine que le site). Le secret reste la seule barrière. | À adapter | Défense en profondeur : règle Cloudflare (WAF) qui n'autorise `/api/cron/*` et `/api/backfill/*` qu'aux appelants internes, ou qui les refuse entièrement une fois les minuteurs locaux en place (appel direct sur `127.0.0.1`). |

### 2.11 Bascule vers Vercel en lecture seule

| Fichier:ligne | Constat | Pourquoi | Gravité | Recommandation |
| --- | --- | --- | --- | --- |
| Recherche de `READ_ONLY`, `MAINTENANCE`, `LECTURE_SEULE` dans `src/` | **Aucun interrupteur** n'existe. | Le point 8 de `HEBERGEMENT_SERVEUR_MAISON.md` (« à coder ») reste à faire. Sans lui, un Vercel de secours branché sur la copie Neon accepterait des écritures (actions serveur, interactions Discord, connexions qui créent des lignes) que le serveur maison n'aura jamais : divergence de données. | **Bloquant** pour la bascule | Interrupteur global lu côté serveur : refuse toute écriture (actions, API, `after()`, interactions Discord) et affiche « retour bientôt ». Dans la même idée, le worker vocal et tous les crons ne doivent **pas** tourner côté Vercel. |
| `src/auth.ts:129` (connexion) | La connexion écrit en base (profil, jetons, `after()`). | En lecture seule, une connexion échouerait en erreur. | À adapter | Prévoir l'écran de maintenance avant l'authentification. |

## 3. H01 : revue de charge pour le serveur maison

À vérifier **avant** chaque mise en production d'un gros morceau REATSU/TCG. Aucune mesure n'a été faite ici ; ce sont des points de contrôle tirés du code.

| Point | Où | Risque | Comment vérifier |
| --- | --- | --- | --- |
| Travaux longs dans `after()` | `steam-library-full-sync` (240 s), `seed-reconcile`/`igdb-coop` (240 s), `refresh-discord-profiles` (sans budget propre) | Sur Vercel la coupure bornait le pire cas. Hors Vercel, un travail long occupe le même processus Node que les pages (boucle d'événements partagée) : latence visible pendant les passages. | Lancer chaque route longue pendant que l'on charge les pages, mesurer le p95 de `/` ; envisager d'exécuter les travaux longs dans un second processus (même image, mode `worker`). |
| Un seul processus pour tout | `scripts/gamenight-server.mjs` | Pas de répartition : une fuite mémoire ou une boucle bloquante fait tomber le site, l'executor et le worker vocal ensemble. | Surveiller RSS et délai de boucle d'événements (`perf_hooks.monitorEventLoopDelay`) ; `Restart=on-failure` est déjà dans l'unité systemd. |
| Mémoire | `Map` et caches de processus (§ 2.7), cache d'images `next/image` | Croissance lente, jamais recyclée. | Relever `process.memoryUsage()` à intervalle sur 7 jours ; plafonner avec `MemoryMax=` dans l'unité systemd et `--max-old-space-size`. |
| Connexions PostgreSQL | `src/lib/prisma.ts` : pool Prisma par défaut `num_cpus*2+1` ; **s'ajoutent** `scripts/db-migrate.mjs`, le worker vocal (même `DATABASE_URL`), les sauvegardes et la réplication vers Neon | Le `max_connections` par défaut de PostgreSQL (100) est large, mais chaque transaction « interactive » de cron (`tower-steam-measure.ts:58-60`, 15 s) retient une connexion. | `SELECT count(*) FROM pg_stat_activity` en charge ; régler `connection_limit` explicitement dans l'URL ; rôle distinct du rôle de migration (déjà exigé par `db-migrate.mjs`). |
| Requêtes lourdes des crons | `retention-cleanup`, `seed-reconcile` (« boucles N+1 », `route.ts:19`), `steam-library-full-sync` (une boucle par utilisateur), `close-sessions`, `reminders` | Sur Neon la latence réseau dominait ; en local les N+1 deviennent rapides, mais ils tiennent la CPU. | `EXPLAIN (ANALYZE)` sur les requêtes des passages ; `pg_stat_statements` activé sur le serveur. |
| Réplication vers Neon | Décision d'architecture (hors code) | Un Postgres qui écrit et se réplique ajoute des écritures (WAL) ; le slot de réplication retient du disque si Neon est injoignable. | Surveiller la taille du slot ; alerte disque (H05). |
| Démarrage à froid et déploiement | `scripts/gamenight-server.mjs:30-69` | Pendant un redéploiement, le site est indisponible quelques secondes ; l'arrêt propre vide d'abord le worker (jusqu'à 40 s). | Tester un redémarrage planifié à une heure creuse ; vérifier que le HEALTHCHECK du conteneur ne redémarre pas pendant l'arrêt. |
| Bande passante montante | Images `next/image`, médias Blob servis via le tunnel | La box a un débit montant limité ; Vercel avait un CDN. | Mesurer une page de galerie avec 30 images ; envisager le cache Cloudflare pour `/_next/image` et `/_next/static`. |
| Mise à jour de l'hôte | Pas de code | Une mise à jour du noyau coupe tout (H03/H05). | Fenêtre de maintenance annoncée ; onduleur (point 7 de `HEBERGEMENT_SERVEUR_MAISON.md`). |

Avant REATSU/TCG en particulier : les nouvelles fonctions ne doivent pas ajouter de passages `after()` sans budget ni de requêtes non bornées dans les crons ; chaque nouveau cron doit entrer dans le tableau de la section 4.

## 4. H02 : inventaire exact des crons et recommandations de cadence

### 4.1 Le nombre exact

Maxime parle de **19 crons**. Ce que contient le dépôt (vérifié par `ls src/app/api/cron`, `ls src/app/api/backfill`, `docs/CRONS.md`, `docs/ALLUMAGES.md`, `vercel.json`, `.github/workflows`) :

- **19 routes** `/api/cron/*` (dossiers `route.ts`), égal à la table de `docs/CRONS.md` : booster-sync, close-sessions, community-guild-sync, discord-thread-cleanup, free-game-discord, game-rank-import, hosting-usage, monthly-tasks, notification-executor, refresh-discord-profiles, reminders, retention-cleanup, steam-library-full-sync, steam-library-sync, team-applications, team-captain-handover, tournament-teams, tower-steam-autovalidate, tower-team-daily.
- **4 routes** `/api/backfill/*` (game-news, igdb-coop, seed-reconcile, steam-store) : manuelles ou rares.
- **1 sonde** `/api/health` (pas un cron, mais planifiée toutes les 5 minutes).
- **0 cron Vercel** (`vercel.json` ne déclare pas de `crons`).
- **1 planificateur GitHub** : `.github/workflows/tower-team-daily.yml` (`0 16,17 * * *`). Les autres workflows n'ont pas de `schedule`.
- **1 processus permanent** (pas un cron) : le worker de présence vocale, démarré par `src/instrumentation.ts` hors Vercel.

**Écart de comptage.** Le tableau « Tâches à créer » de `docs/ALLUMAGES.md` compte **19 lignes**, mais ce n'est pas la même liste : il contient `/api/health` (ligne 4) et **omet** `game-rank-import` (cadence « une fois par jour » écrite à part, `ALLUMAGES.md:222`) ; il compte donc 18 routes cron + la sonde. Le total « 19 » est vrai pour les deux listes, mais pas pour les mêmes éléments. À corriger dans la documentation (R8).

### 4.2 Tableau d'inventaire et recommandations

« Cadence documentée » = celle écrite dans `docs/ALLUMAGES.md` (colonne « Source de la cadence »). **La cadence réelle relève de la configuration externe (cron-job.org) et n'est pas vérifiable depuis le code** : « Proposition » veut dire non confirmée. `maxDuration` = valeur déclarée dans la route (ignorée hors Vercel). Tous exigent `CRON_SECRET` (503 sans lui) et sont bloqués en Preview.

Légende de la dernière colonne : **L** = peut passer à un minuteur local (systemd timer ou cron système appelant `http://127.0.0.1:3000/...` avec l'en-tête `Authorization`) ; **S** = reste protégé par `CRON_SECRET` dans tous les cas (le secret ne vient jamais en ligne de commande visible : lire depuis un fichier root `0600`).

| Route | Méthode | Cadence documentée (ALLUMAGES) | `maxDuration` / budget interne | Effets externes | Verrou / idempotence | Cadence recommandée en 24/7 | Local / protégé |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/api/cron/notification-executor` | GET | toutes les minutes (proposition) | 60 / 50 s, 202 + `after()` | Discord (salons, MP, éditions) ; plafond 20 MP/jour/destinataire | Bail par ligne, `FOR UPDATE SKIP LOCKED` ; sûr en concurrence | Garder **1 min** (filet) ; le déclenchement par `after()` fait le gros du travail | L + S |
| `/api/cron/reminders` | GET | 5 min (proposition) | 60 / 45 s | File Discord (jamais d'appel direct), clôture de projets | `CronLock` (bail 90 s) ; échec fermé | **5 min** ; descendre à 2 min seulement après essai (la minute près n'est pas requise) | L + S |
| `/api/cron/close-sessions` | GET | 5 min (proposition) | 60 / 45 s | File Discord | Étapes idempotentes, reprise au passage suivant | **5 min** | L + S |
| `/api/health` (sonde) | GET | 5 min, e-mail si échec (proposition) | n/a | Aucun (`SELECT 1`) | Sans objet | **Ne plus passer par cron-job.org** : contrôle d'état Cloudflare + alerte H05 ; le « réveil de la base » (Neon) n'a plus de raison d'être | S (secret dédié, voir § 2.10) |
| `/api/cron/hosting-usage` | GET | 1 fois par jour 08:00 (proposition) | 30 | Aucun (SQL en lecture) | Lecture seule | **Désactiver** tant que le plafond est celui de Neon (1 Gio) ; sinon régler la limite sur le disque | L + S |
| `/api/cron/monthly-tasks` | GET | 1 fois par jour 03:00 (**documenté**) | défaut | Aucun appel externe ; purge `ServerErrorLog` (30 j) et `SteamPlayDay` | Sans effet hors échéance | **1 fois par jour** ; ne pas retirer (la purge doit tourner même interrupteurs éteints) | L + S |
| `/api/cron/refresh-discord-profiles` | GET | toutes les heures (**documenté**) | 300 / **aucun budget propre**, 202 + `after()` | Discord : 1 appel HTTP par compte + identité des serveurs (10 s) | Aucun verrou ; idempotent | **1 h**, mais **ajouter un budget** (R6) et exclure les comptes anonymisés (traité à part) | L + S |
| `/api/cron/steam-library-sync` | GET | 15 min (**documenté** `CAPACITE.md` : 10 à 15 min) ; pause nocturne 2 h-8 h déclarée par Maxime, à confirmer (`CRONS.md`) | 45 / 25 s | API Steam (quota ~100 000 appels/jour et par clé) ; réutilisé pour « En jeu maintenant » et l'XP de jeu | Rotation de la liste, idempotent | **15 min** avec pause nocturne ; raccourcir ne donne rien (le quota Steam, pas le serveur, est la limite) | L + S |
| `/api/cron/steam-library-full-sync` | GET, POST | 2 h (**documenté**) | 300 / 240 s, 202 + `after()` | API Steam (bibliothèque complète) | Idempotent ; reprise | **6 h** suffirait ; garder 2 h si Steam est utilisé activement ; hors heures de pointe | L + S |
| `/api/cron/community-guild-sync` | GET | 15 min (proposition) | défaut / 20 s | Discord (état des serveurs) | Éteint sans `COMMUNITY_AUTO_CREATE_ENABLED` | **15 min**, ou 1 h tant qu'il n'y a qu'une communauté | L + S |
| `/api/cron/discord-thread-cleanup` | GET | 15 min (proposition) | 60 / 45 s, 25 actions max | Discord (file) ; simulation sauf `…_MODE=execute` | Idempotent, `truncated` | **15 min** (ou 1 h) | L + S |
| `/api/cron/retention-cleanup` | GET | 1 fois par jour 04:00 (proposition) | 60 / 45 s, 202 + `after()` | Suppressions en base ; simulation par défaut | Idempotent | **1 fois par jour**, hors des heures de sauvegarde (§ 7) | L + S |
| `/api/cron/free-game-discord` | GET | 6 h (proposition) | 60 | Discord (file) ; source GamerPower (cache 1 h) | Idempotent | **6 h** (la source ne change pas plus vite) | L + S |
| `/api/cron/booster-sync` | GET | 30 min (**documenté** `BOOSTERS_NITRO.md`) ; une ligne de `ALLUMAGES.md` dit « une fois par heure » (incohérence documentaire) | 60 / 40 s, 202 + `after()` | Discord REST : 1 appel par membre, lots de 100 | Idempotent | **1 h** (Nitro/rôles évoluent lentement ; limite Discord : 50 requêtes/s globales) | L + S |
| `/api/cron/tower-steam-autovalidate` | GET, POST | 10 min (proposition) | 60 / 50 s, 25 lectures Steam max, 202 + `after()` | API Steam ; pas de relecture d'une tentative avant 10 min | Idempotent par tentative | **10 min** (le minimum utile est déjà fixé par la règle des 10 min) | L + S |
| `/api/cron/tournament-teams` | GET | 15 min (proposition) ; une autre ligne : « une fois par heure » (incohérence) | 60 | Discord (file) | Idempotent, bornes 100/25 | **15 min** | L + S |
| `/api/cron/team-applications` | GET | 1 h (proposition) | 60 | Discord (retrait d'accès, file) | Idempotent, bornes 100/50 | **1 h** | L + S |
| `/api/cron/team-captain-handover` | GET | 1 fois par jour 05:00 (proposition) ; simulation par défaut | 60 | Discord (file) | Idempotent | **1 fois par jour** | L + S |
| `/api/cron/tower-team-daily` | GET | 18:05 Europe/Paris (décision du 17/11/2026), **et** workflow GitHub 16 h/17 h UTC | 30 | Discord (file) | Une seule attribution par jour de Paris (clé `team-<jour>`) | **18:05 Europe/Paris**, par un minuteur systemd (`OnCalendar=*-*-* 18:05:00 Europe/Paris`) : gère l'heure d'été et supprime la dépendance au retard de GitHub ; **ne garder qu'une source** (workflow OU minuteur) | L + S |
| `/api/cron/game-rank-import` | GET | 1 fois par jour (`ALLUMAGES.md:222`, après validation) | 60 / 45 s | API Riot (LoL/TFT), FACEIT, Hypixel, Steam : quotas par clé | Bornée, éteinte sans `GAME_RANK_IMPORT_ENABLED` | **1 fois par jour** (clés de développement Riot très limitées) | L + S |
| `/api/backfill/game-news` | POST | 1 fois par jour 05:30 (décision 24/11) | 60, `after()` | 10 appels Steam publics | Verrou de backfill | **1 fois par jour** | L + S |
| `/api/backfill/steam-store` | POST | dimanche 04:30 | 60, `after()` | Steam Store | Verrou | **1 fois par semaine** | L + S |
| `/api/backfill/igdb-coop` | GET, POST | **supprimée** (décision du 24/11) ; manuel | 300 / 240 s, `after()` | IGDB/Twitch (4 requêtes/s) | Verrou | **Manuel** après un gros ajout de jeux | S (jamais planifié) |
| `/api/backfill/seed-reconcile` | GET, POST | voir `ALLUMAGES.md` (ligne « Backfill ») | 300 / 240 s, `after()` | Base seulement (+ XP avant le 23/11/2026) | Verrou | **Manuel** ou 1 fois par jour hors pointe | S |

### 4.3 Garde-fous communs pour un serveur 24/7

- **Quotas d'API tierces** : la limite vient des fournisseurs (Steam, IGDB, Riot, FACEIT, DeepL, Discord), pas du serveur. Passer d'un coût « par appel » à un coût fixe n'autorise **pas** à raccourcir les cadences ; ne raccourcir que ce qui n'appelle aucun service externe (`close-sessions`, `reminders`).
- **DeepL** : aucun cron n'appelle DeepL ; seul `src/lib/game-details.ts` le fait à la demande (plan gratuit : 500 000 caractères par mois). Rien à régler côté cron.
- **MP Discord** : plafond de 20 par destinataire et par jour à l'enfilement (`assertDmQuota`) : une cadence plus rapide de l'executor n'envoie pas plus de messages.
- **Chevauchement** : un minuteur systemd en `Type=oneshot` n'en relance pas un tant que le précédent n'a pas fini, mais les routes en 202 rendent la main aussitôt : le chevauchement réel est celui du travail en `after()`. Seul `reminders` (et les backfills) ont un verrou de base ; les autres reposent sur l'idempotence et des bails par ligne. Avec **une** instance d'écriture c'est suffisant.
- **Plusieurs instances** : si le serveur maison et Vercel tournent en même temps, les minuteurs ne doivent exister que sur le serveur maison (Vercel n'a aucun cron, `vercel.json`). Pendant une bascule vers Vercel, les crons s'arrêtent : l'executor ne livre plus les MP, aucune soirée n'est close, aucun rappel ne part. À accepter ou à traiter (§ 7).
- **Reprise après panne** : après une coupure, les crons reprennent au prochain passage ; les budgets internes reprennent le travail resté. Pas de rattrapage des rappels manqués après coup (déjà documenté dans `cron-lock.ts`).
- **Retries** : un minuteur local doit réessayer (`curl --retry 3 --retry-delay 5`) sans doublon, ce que l'idempotence le permet ; l'e-mail d'échec de cron-job.org disparaît, donc l'alerte devient celle de H05 (échec de minuteur → Telegram).
- **Secret** : un seul `CRON_SECRET` aujourd'hui (même secret que `/api/health`, voir § 2.10). Les minuteurs locaux l'utilisent via un fichier lisible par root seulement, jamais dans `ps`.
- **Appel local** : appeler `127.0.0.1:3000` évite Cloudflare et le délai de 30 s de cron-job.org ; aucun besoin de rendre `/api/cron/*` public. Prévoir le même en-tête `Authorization`.

## 5. Petits fixes évidents appliqués

**Aucun.** Les constats ci-dessus changent soit le comportement hors Vercel (origine publique, pilote Prisma), soit des interrupteurs ou des variables, soit des fichiers de suivi interdits dans cette PR. Rien de purement documentaire (faute, commentaire) n'a justifié un commit séparé. Les écarts de documentation relevés sont listés en R8 pour une PR ultérieure.

## 6. Recommandations priorisées

**P0, avant la bascule** (sans elles, l'application ne fonctionne pas ou dégrade en silence sur le serveur maison)

- **R1.** Pilote Prisma sélectionnable (`prisma.ts`), sans nouvelle dépendance, avec essai de bout en bout sur PostgreSQL local (tests d'intégration + parcours). *Bloquant.*
- **R2.** Un seul résolveur d'origine publique avec repli sur `AUTH_URL` quand `VERCEL_*` est absent (`app-url.ts`, `discord-links.ts`, `layout.tsx`, cinq fichiers à `AUTH_URL ?? localhost`). *Bloquant (silencieux).*
- **R3.** Décider du stockage des médias (§ 2.3). *Bloquant pour l'indépendance.*
- **R4.** Interrupteur de **lecture seule** pour l'instance Vercel de secours (§ 2.11), avec écran de maintenance avant la connexion.
- **R5.** Procédure de migration de schéma unique : serveur maison d'abord, copie Neon ensuite (§ 2.9) ; adapter ou désactiver `migrate-production.yml` et le Deploy Hook.

**P1, dans les deux semaines suivant la bascule**

- **R6.** Budget interne pour `refresh-discord-profiles` (aucun aujourd'hui) et délais d'attente (`AbortSignal.timeout`) sur les appels sortants des `after()` ; renouvellement du bail de `cron-lock.ts` ou budget strictement inférieur au bail (§ 2.2).
- **R7.** Écoute configurable (conteneur) et compose d'ensemble : application, PostgreSQL, `cloudflared`, minuteurs, sauvegarde (H03).
- **R9.** Minuteurs locaux pour les 19 routes (§ 4.2), abandon du workflow GitHub `tower-team-daily.yml` **ou** du minuteur, jamais les deux sans le savoir.
- **R10.** Règle Cloudflare : refuser `/api/cron/*` et `/api/backfill/*` depuis l'extérieur une fois les minuteurs locaux en place.
- **R11.** Sonde de santé : secret dédié (traité à part) et séparation « le processus répond » / « la base répond ».

**P2, à surveiller**

- **R8.** Corriger la documentation : décompte « 19 » de `ALLUMAGES.md` (sonde comptée, `game-rank-import` omis), cadences incohérentes de `booster-sync` (30 min / 1 h) et `tournament-teams` (15 min / 1 h) ; `CRONS.md` : `maxDuration` ignoré hors Vercel.
- **R12.** Purge des clés de `rate-limit.ts` ; volume persistant pour `.next/cache` ; `MemoryMax` dans l'unité systemd.
- **R13.** Interrupteur d'environnement équivalent à `VERCEL_ENV=preview` pour toute recette lancée hors Vercel (§ 2.4).
- **R14.** `hosting-usage` : désactiver ou régler `HOSTING_STORAGE_LIMIT_BYTES`.

## 7. Questions pour Maxime

1. **Médias** (galerie, preuves Tower, bannières) : garder Vercel Blob (simple, mais hors sauvegarde maison et en panne avec Vercel) ou les rapatrier sur le serveur (travail de code, mais tout est dans la sauvegarde) ?
2. **Pilote de base** : feu vert pour un interrupteur `DATABASE_DRIVER` (comportement actuel par défaut, moteur natif Prisma sur le serveur maison) ? Souhaites-tu qu'on garde l'adaptateur Neon pour la copie de secours ?
3. **Sauvegardes** : fréquence (nuit seule, ou aussi en journée avec journaux WAL pour restaurer à la minute près) ; destination hors du serveur (autre box, disque externe chez un proche, stockage objet chiffré) ; durée de conservation ; qui teste la restauration, et à quelle fréquence ? La sauvegarde doit-elle inclure les médias (question 1) ?
4. **Bascule vers Vercel** : qui la déclenche (automatique par Cloudflare, ou manuelle) ? Acceptes-tu que, pendant une coupure, **plus aucun cron ne tourne** (pas de rappels, pas de clôture, pas de MP) ? Veux-tu un message « retour bientôt » seulement, ou aussi la consultation des données ?
5. **Réplication vers Neon** : continue ou simple copie nocturne ? (La réplication continue ajoute des écritures et un slot à surveiller ; la copie nocturne donne un secours « en retard d'une nuit ».) Migrations de schéma : OK pour les appliquer d'abord sur le serveur maison, puis sur Neon ?
6. **Telegram (H05)** : quel bot et quel salon ? Quelles pannes alertent (serveur éteint, internet perdu, disque presque plein, minuteur en échec, sauvegarde en échec) ? L'alerte doit venir d'un autre endroit que le serveur (sonde extérieure) : acceptes-tu un petit service gratuit externe, ou un second appareil (ex. Raspberry Pi) ?
7. **Cadences** : valider le tableau § 4.2 (en particulier `steam-library-full-sync` à 6 h, `booster-sync` à 1 h, pause nocturne de `steam-library-sync` de 2 h à 8 h) et confirmer les cadences **réelles** actuellement configurées sur cron-job.org (le dépôt ne les connaît pas).
8. **`tower-team-daily`** : abandonner le workflow GitHub au profit d'un minuteur local à 18:05 Europe/Paris ?
9. **Calendrier** : à quelle date vise-t-on le « GO » ? Faut-il une période de double fonctionnement (serveur maison en essai pendant que Vercel reste le principal) ? Quelle fenêtre de coupure (la copie Neon → local prend quelques minutes) ?
10. **REATSU/TCG** : veux-tu que H01 devienne une **liste de contrôle obligatoire** dans les PR (mémoire, requêtes, `after()`) pour tout nouveau lot de cette série ?
11. **Matériel** : onduleur, disque (taille et type, RAID ou non), mises à jour automatiques de l'hôte, redémarrage planifié ? Besoin de connaître la capacité réelle pour dimensionner `connection_limit` et `MemoryMax`.

## 8. État au 24/12/2026 (lot H04)

Relecture de chaque point « bloquant » ou « à adapter » contre le code. **Fait** = dans le code avec un test ; **Serveur** = se règle ou se prouve seulement sur la vraie machine ; **Décision** = attend Maxime. Rien n'a été exécuté sur le serveur, Vercel ni Neon.

| § | Point | État | Fichier et preuve |
| --- | --- | --- | --- |
| 2.1 | Pilote Prisma Neon | Fait (déjà) | `src/lib/prisma.ts`, `DATABASE_DRIVER=native` |
| 2.1, 3 | `connection_limit` | **Fait** | 10 connexions en `native` si l'URL ne dit rien ; test `off-vercel.test.ts`. `max_connections` de PostgreSQL : Serveur |
| 2.1 | `hosting-usage`, plafond Neon | **Fait** | `src/lib/hosting-usage.ts` : en `native`, aucun plafond supposé donc aucune fausse alerte ; `HOSTING_STORAGE_LIMIT_BYTES` en pose un. Même test |
| 2.2 | Durée des interactions Discord et des `after()` | **Fait** | `src/lib/external-timeout.ts` : tout `fetch` serveur a un délai (20 s par défaut, 120 s pour l'envoi d'un fichier). Garde : « aucun fetch côté serveur sans signal » |
| 2.2 | `refresh-discord-profiles` sans budget | **Fait** | `PROFILE_REFRESH_BUDGET_MS` = 240 s, `src/lib/discord-profile.ts` |
| 2.2 | `reminders` | **Fait** | L'audit annonçait un budget de 45 s qui n'existait pas dans la route ; il existe maintenant |
| 2.2 | Bail de `cron-lock` | **Fait** | Hors Vercel, le bail est renouvelé tant que l'exécution vit (10 min au plus) ; `cron-lock.renewal.integration.test.ts`. Sur Vercel : inchangé |
| 2.2 | Verrou des backfills | Constat corrigé | Le tableau § 4.2 parle d'un « Verrou » : il n'y en a **aucun**. Ils sont idempotents et bornés ; ne pas lancer le même deux fois de suite |
| 2.3 | Médias dans Vercel Blob | Décision | Aucun équivalent local ; le serveur a besoin du jeton Blob |
| 2.4 | Origine publique des liens | **Fait** | Un seul résolveur, `publicAppOrigin` / `publicLink` (`src/lib/app-url.ts`). Sans origine HTTPS : « sur GameNight », jamais `http://localhost:3000`. Garde dans `off-vercel.test.ts` |
| 2.4 | `metadataBase` | Fait (déjà) | `src/app/layout.tsx`, repli sur `AUTH_URL` |
| 2.4 | Équivalent de Preview hors Vercel | Fait (déjà) | `GAMENIGHT_RUNTIME_MODE`, `runtime-mode.test.ts` |
| 2.4, 2.9 | Garde de migration hors Vercel | **Fait** | `GAMENIGHT_MIGRATION_GATE=strict` est aussi lue **au démarrage** de `scripts/gamenight-server.mjs` : base en retard ou illisible = le serveur ne démarre pas |
| 2.5, 2.8 | `.next/cache` persistant | Serveur | Volume à monter sur `/app/.next/cache`, sinon images et prix sont recalculés à chaque redémarrage |
| 2.7 | `Map` de `rate-limit.ts` | **Fait** | Compteurs expirés oubliés toutes les minutes ; test « mémoire bornée » |
| 2.9 | `migrate-production.yml`, `precheck-production.yml` | Inchangés exprès | Voir ci-dessous |
| 2.9 | `tower-team-daily.yml` | Inchangé exprès | Voir ci-dessous |
| 2.9 | Écoute sur 127.0.0.1 seulement | **Fait** | `GAMENIGHT_LISTEN_HOST` : `127.0.0.1` par défaut, `0.0.0.0` pour un conteneur, toute autre valeur refusée |
| 2.9 | Compose d'ensemble | Serveur | Vit dans `/opt/gn`, hors du dépôt |
| 2.10 | Secret de la sonde | Fait (déjà) | `HEALTH_CHECK_SECRET`, `src/app/api/health/route.ts` |
| 2.10 | Routes cron publiques | Serveur | Règle Cloudflare refusant `/api/cron/*` et `/api/backfill/*` |
| 2.11 | Lecture seule | Fait (lot H03) : `READ_ONLY_MODE`, éteint par défaut | `src/lib/read-only.ts`, `src/lib/read-only-prisma.ts` ; `read-only.integration.test.ts` appelle chaque action et chaque route sur une base en lecture seule |
| 3 | Arrêt propre | Fait | `gamenight-server.mjs` : plus de nouvelle connexion, collecte vocale vidée, `after()` en cours attendus par Next, sortie forcée à 40 s. Essai réel du 24/12 (build de production, PostgreSQL 16 local, `native`) : SIGTERM pendant un `after()` bloqué 6 s par un verrou SQL, travail terminé puis sortie 0 |
| 3 | Mémoire, p95, débit montant, RAID, coupure de courant | Serveur | À mesurer pendant l'essai `isolated` |

### Pour un conteneur
`GAMENIGHT_LISTEN_HOST=0.0.0.0` permet à `cloudflared` (autre conteneur, même réseau Docker) de joindre l'application. Ne jamais publier le port 3000 sur toutes les interfaces de la machine ; pour un test, `-p 127.0.0.1:3000:3000`.

### Workflows GitHub le jour de la bascule
Leur comportement n'est **pas** modifié : Vercel et Neon restent en service jusqu'au GO.
1. `migrate-production.yml` migre Neon, puis redéploie Vercel. Après la bascule, la base du serveur doit passer **d'abord** (`npx prisma migrate deploy`, puis démarrage avec `GAMENIGHT_MIGRATION_GATE=strict`), Neon ensuite. GitHub ne peut pas joindre le serveur. Une réplication logique ne copie pas les changements de structure.
2. `precheck-production.yml` lit Neon : utile pour la copie de secours seulement.
3. `tower-team-daily.yml` : mettre `TOWER_TEAM_DAILY_ENABLED` à autre chose que `true` **avant** d'activer le minuteur local de 18:05, jamais les deux.

### Trouvé au passage
- Le verrou des alertes de prix de la wishlist n'était jamais libéré (mauvais nom passé à `releaseCronLock`) : il attendait 90 s. Corrigé.
- Les quatre backfills lancent leur travail dans `after()` sans rendre la promesse. Next ne sait donc pas qu'il est en cours, et un arrêt du serveur ne l'attend pas. Sans danger (idempotents, reprise au passage suivant), non modifié car cela changerait la durée facturée sur Vercel.

*Ce rapport n'a pas été relu par Maxime. Les constats « à vérifier par un essai » doivent être confirmés avant toute décision.*
