# H04 — Sortir de Vercel et Neon

20 décembre 2026 · [main au 8f63801](https://github.com/ZeyFro/gamenight/tree/8f638018dadd3e51ee1471c03c15fdb515660b1c) · Audit en lecture seule

**Décision proposée — ne pas basculer la production en changeant seulement DATABASE_URL.** Le modèle PostgreSQL est réutilisable. Le démarrage de Prisma, les URL publiques, la protection des environnements et la destination des migrations doivent être traités avant la bascule. Les médias constituent un transfert distinct. Aucune réécriture du moteur de jeu n’a été identifiée comme nécessaire.

## Périmètre et historique

Recherches GitHub transversales sur le dépôt et lecture ciblée de la révision ci-dessus. Comparaison avec le [premier audit](AUDIT_SERVEUR_MAISON_20261220.md), les workflows, Prisma, les scripts, les dépendances, les routes planifiées et les configurations Next et Vercel. L’index GitHub peut être décalé. Les recherches historiques ont ramené 351 commits distincts, par mots-clés Neon, Vercel, pooler, Blob, serverless, cron, preview, migration et after, avec jusqu’à 100 résultats par recherche. Ce relevé remonte à F1 sans prétendre relire chaque diff ni chaque branche supprimée. Les titres ci-dessous donnent le contexte. Les fichiers actuels déterminent le diagnostic.

- [5620473](https://github.com/ZeyFro/gamenight/commit/5620473805965fc69d08617d66e3fc759ffd0261) — Add setup Next.js + Prisma/Neon + Auth.js Discord (F1)
- [bc67d1b](https://github.com/ZeyFro/gamenight/commit/bc67d1bf38137e5dd40f53a55fb96a5881e9cd58) — Run prisma migrate deploy as part of the Vercel build
- [0bb9920](https://github.com/ZeyFro/gamenight/commit/0bb9920917e285b77c6751f2f7b5a88a41085756) — docs: correct cause of Neon restore incident
- [e64a794](https://github.com/ZeyFro/gamenight/commit/e64a794697a337e47b654a545b7c43a51512e83f) — docs(neon): préparer la procédure de restauration sur branche jetable
- [9ef749f](https://github.com/ZeyFro/gamenight/commit/9ef749fb7282fcdbfb9d6bfb124efa8f8a2bc1d6) — Durcissement des bannières de profil : validation par signature + nettoyage anti-orphelins des blobs
- [19e7062](https://github.com/ZeyFro/gamenight/commit/19e70628ded900cf16fa9900e050ee60ec0b620f) — fix(crons): seed-reconcile et full-sync Steam répondent 202 et traitent dans after()
- [12eccdb](https://github.com/ZeyFro/gamenight/commit/12eccdbe766e76e4a7b063dcfe198206747d559c) — feat(notifications): executor déclenché par événement via after()

L’automatisation du déploiement des migrations dans le build appartient à l’historique. Aujourd’hui le build vérifie leur présence et un workflow séparé les applique. Le rétablissement d’une base ne démontre pas à lui seul que le processus web pointe dessus. Vérifier la révision, le schéma et un repère de données non sensible ensemble.

## Ce qui bloque ou dégrade le service

| Priorité et composant | Effet attendu sur Node et PostgreSQL standard | Action proposée et preuve avant ouverture |
|---|---|---|
| P0 · [Client Prisma](../src/lib/prisma.ts) | Hors tests, PrismaNeon est construit systématiquement. Son transport ne correspond pas à un serveur PostgreSQL TCP ordinaire. Le chemin datasourceUrl est réservé à la recette locale. | Ajouter un mode PostgreSQL standard explicite et conserver la possibilité de retour. Ne jamais utiliser RECETTE_E2E pour le site. Vérifier transaction, rollback, lectures concurrentes et redémarrage avec la même version Prisma. |
| P0 · [Schéma](../prisma/schema.prisma) et scripts de migration | Le fournisseur est postgresql. Le suffixe -pooler de Neon est une convention de nommage, pas un test de PgBouncer. Les URL alternatives des scripts ne configurent pas le client applicatif. | Rôle applicatif limité, connexion directe de migration distincte. Prévoir une limite de connexions par processus avec réserve pour sauvegarde, administration et jobs. Restaurer sur base jetable et vérifier extensions, séquences, contraintes, index et historique Prisma. |
| P0 · [Migration Production](../.github/workflows/migrate-production.yml) et [build](../scripts/build.mjs) | Le workflow rejette -pooler et peut déclencher VERCEL_DEPLOY_HOOK_URL. Un runner hébergé ne rejoint pas automatiquement le LAN. La garde de build dépend de l’environnement. Un push peut continuer à viser l’ancienne base. | Exécuter le contrôle des migrations sur la cible locale, sérialiser l’étape approuvée après sauvegarde. Tester le refus d’un schéma en retard. Écarter le hook et l’ancien chemin d’écriture au transfert, sans exposer PostgreSQL sur Internet. |
| P0 · [Origine](../src/lib/app-url.ts), [Discord](../src/lib/discord-links.ts) et [panneau](../src/lib/tower-onboarding-panel.ts) | En production le résolveur attend VERCEL_PROJECT_PRODUCTION_URL, ailleurs VERCEL_URL, sans ces valeurs il retourne null. Le panneau contient littéralement https://gamenight-zeyfro.vercel.app. Changer AUTH_URL seul laisse cette destination en place. | Centraliser une origine HTTPS explicite. Tester les boutons du panneau, annonces, MP, web push, metadataBase et liens existants. Mettre à jour OAuth Discord, interactions et Activity. Assurer la redirection des anciens liens publics si possible. |
| P0 · [Isolation](../src/lib/preview-safety.ts) et [instrumentation](../src/instrumentation.ts) | Sans VERCEL_ENV=preview les protections de Preview ne se déclenchent plus. Hors Vercel, le worker vocal peut démarrer dans Node si configuré, en plus du conteneur séparé. | Définir un mode explicite refusant les sorties par défaut en recette et secours. Isoler jetons et données. Vérifier zéro livraison, zéro cron métier et un seul worker vocal actif sur le primaire. |
| P0 si retrait complet · Vercel Blob | Le SDK peut continuer à fonctionner hors Vercel avec son jeton, mais les octets ne sont pas dans le dump SQL. Bannières, galeries, preuves, téléchargement privé et suppression de compte restent dépendants du stockage distant. | Conserver le service durant la première phase ou préparer un stockage privé compatible avec les contrôles d’accès. Inventorier objets, tailles et références, copier, comparer les sommes de contrôle puis tester lecture autorisée, refus, remplacement et suppression. Sauvegarder fichiers et base ensemble. |
| P1 · [Exécution Node](../scripts/gamenight-server.mjs) et [tâches](CRONS_SERVEUR_MAISON.md) | maxDuration ne tue pas une tâche sous Node. after est une fonction Next, pas une file durable. Une réponse 202 peut précéder une interruption. Le délai par défaut du serveur personnalisé est 40 s contre des budgets de 240 s. npm start lance next start, pas ce script. | Choisir le lanceur, arrêter la prise de nouveaux travaux avant redémarrage, attendre ou reprendre par lots persistants. Simuler une coupure après 202 et vérifier absence de perte ou doublon. Le bail reminders de 90 s n’est pas un verrou global de tous les jobs. |
| P1 · Proxy, cache et mémoire | vercel.json gère région fra1, sélection de branche et build ignoré. Ces paramètres n’installent ni TLS ni déploiement local. Les en-têtes Next et le proxy applicatif restent dans l’application. Les compteurs en mémoire ne sont pas partagés entre processus. | Proxy frontal contrôlé, hôte validé, en-têtes transférés réécrits, port Node privé. Tester cookies, CSP, HSTS, médias volumineux et adresses OAuth. Borner la mémoire et le cache disque, vérifier l’invalidation après changement de version et la limitation de débit après redémarrage. |
| P1 · Supervision et secours | hosting-usage suppose 1 Gio par défaut. La sonde de santé utilise HEALTH_CHECK_SECRET et SELECT 1. Elle ne prouve ni la livraison Discord ni l’écriture en base. Une ancienne production encore accessible peut déclencher des écritures. | Ajuster HOSTING_STORAGE_LIMIT_BYTES, surveiller disque, WAL, sauvegardes et dernier succès des tâches. Maintenir une sonde hors domicile. Tester le secours avec rôle SQL en lecture seule, sans cron ni bot, y compris connexion et journaux. |

## Ce qui peut rester

- Aucun point d’entrée Edge explicitement requis identifié dans les routes examinées. Garder Next.js sur Node avec son pipeline de build. Ne pas remplacer le serveur par un export statique. Le proxy Next et les API de cache ne nécessitent pas Vercel à eux seuls.
- Aucun appel métier identifié à l’API de gestion des branches Neon. Les répétitions, restaurations et environnements de test qui utilisaient les branches nécessitent une base temporaire isolée, un dump restaurable et un test de restauration chronométré. Prévoir archivage WAL si une restauration à un instant précis est requise.
- Les limites Discord, Steam et IGDB persistent. Garder les budgets internes, délais réseau, clés de déduplication et contrôles de confidentialité. Ne pas recopier toutes les variables Vercel pour simuler l’hébergeur.
- Les variables VERCEL_GIT_* pilotent notamment le choix du build. Produire localement un identifiant de version vérifiable et conserver l’artefact précédent. Les outils de recette et les noms POSTGRES_* dans les scripts ne sont pas tous des secrets à recréer en production.

## Ordre des PR proposées et critères de bascule

1. **Base et livraison** — mode PostgreSQL, contrôle indépendant de la plate-forme et répétition sur copie isolée. Interdire toute migration sur deux bases concurrentes.
2. **Origine et isolation** — un domaine, un environnement explicite et un seul propriétaire des effets externes. Valider aussi les anciennes invitations et le panneau.
3. **Médias** — copier et contrôler avant révocation de l’ancien accès. Conserver les originaux pendant la période de retour.
4. **Exploitation** — appliquer H02 sur copie sans sorties, provoquer un arrêt, restaurer et mesurer le temps de reprise. Décider du retard de données acceptable et du délai de reprise avant le transfert.
5. **Jour du transfert** — geler les écritures et les tâches, sauvegarder, restaurer le dernier état, comparer comptes et médias, tester puis ouvrir le nouveau primaire. Avant la première écriture locale, retour possible à l’ancien primaire gelé. Après, geler à nouveau et réconcilier les nouvelles données avant tout retour. Une simple inversion DNS risquerait de perdre des écritures.

## Relevé technique vérifiable

Occurrences dans les sources et scripts consultés, y compris les commentaires. Une occurrence indique un point de contrôle, pas nécessairement une dépendance active. Les noms de variables sont indiqués sans leurs valeurs.

| Fichier | Symboles |
|---|---|
| [`src/lib/banner-blob.ts`](../src/lib/banner-blob.ts) | `BLOB_READ_WRITE_TOKEN` |
| [`src/app/profil/actions.ts`](../src/app/profil/actions.ts) | `BLOB_READ_WRITE_TOKEN` |
| [`src/lib/prisma.ts`](../src/lib/prisma.ts) | `PrismaNeon` |
| [`src/app/layout.tsx`](../src/app/layout.tsx) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/app-url.ts`](../src/lib/app-url.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/roulette-dm.ts`](../src/lib/roulette-dm.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/discord-links.ts`](../src/lib/discord-links.ts) | `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL`, `VERCEL_ENV` |
| [`src/lib/preview-safety.ts`](../src/lib/preview-safety.ts) | `VERCEL_ENV` |
| [`src/lib/web-push-delivery.ts`](../src/lib/web-push-delivery.ts) | `VERCEL_ENV` |
| [`src/lib/onboarding-reminder.ts`](../src/lib/onboarding-reminder.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`scripts/vercel-ignore-build.mjs`](../scripts/vercel-ignore-build.mjs) | `VERCEL_GIT_COMMIT_REF`, `VERCEL_GIT_COMMIT_MESSAGE`, `VERCEL_ENV`, `VERCEL_GIT_COMMIT_SHA`, `VERCEL_GIT_PREVIOUS_SHA` |
| [`src/lib/tournament-team-notify.ts`](../src/lib/tournament-team-notify.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/team-application-notify.ts`](../src/lib/team-application-notify.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/instant-session-announce.ts`](../src/lib/instant-session-announce.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/app/api/cron/tournament-teams/route.ts`](../src/app/api/cron/tournament-teams/route.ts) | `maxDuration`, `VERCEL_ENV` |
| [`src/app/api/cron/team-applications/route.ts`](../src/app/api/cron/team-applications/route.ts) | `maxDuration`, `VERCEL_ENV` |
| [`src/app/api/cron/team-captain-handover/route.ts`](../src/app/api/cron/team-captain-handover/route.ts) | `maxDuration`, `VERCEL_ENV` |
| [`src/app/tournois/actions.ts`](../src/app/tournois/actions.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`scripts/assert-migrations-applied.mjs`](../scripts/assert-migrations-applied.mjs) | `VERCEL_ENV` |
| [`src/lib/error-log.ts`](../src/lib/error-log.ts) | `VERCEL_ENV` |
| [`src/lib/tower-onboarding-panel.ts`](../src/lib/tower-onboarding-panel.ts) | `VERCEL_ENV` |
| [`scripts/recette-medias.mjs`](../scripts/recette-medias.mjs) | `VERCEL`, `VERCEL_BLOB_API_URL` |
| [`src/lib/notifications.ts`](../src/lib/notifications.ts) | `VERCEL_ENV` |
| [`src/lib/tower-challenge-announcements.ts`](../src/lib/tower-challenge-announcements.ts) | `VERCEL_ENV`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL` |
| [`src/lib/notification-executor.ts`](../src/lib/notification-executor.ts) | `maxDuration`, `VERCEL_ENV` |
| [`src/app/api/cron/notification-executor/route.ts`](../src/app/api/cron/notification-executor/route.ts) | `maxDuration`, `VERCEL_ENV` |
| [`scripts/rehearse-xp-role-barrier.mjs`](../scripts/rehearse-xp-role-barrier.mjs) | `POSTGRES_PASSWORD`, `VERCEL_ENV` |
| [`.github/workflows/migrate-production.yml`](../.github/workflows/migrate-production.yml) | `VERCEL_DEPLOY_HOOK_URL` |
| [`.github/workflows/precheck-production.yml`](../.github/workflows/precheck-production.yml) | `VERCEL_ENV` |
| [`src/components/magicui/meteors.tsx`](../src/components/magicui/meteors.tsx) | `maxDuration` |
| [`src/lib/cron-lock.ts`](../src/lib/cron-lock.ts) | `maxDuration` |
| [`src/app/api/cron/booster-sync/route.ts`](../src/app/api/cron/booster-sync/route.ts) | `maxDuration` |
| [`src/app/api/backfill/igdb-coop/route.ts`](../src/app/api/backfill/igdb-coop/route.ts) | `maxDuration` |
| [`src/app/api/backfill/game-news/route.ts`](../src/app/api/backfill/game-news/route.ts) | `maxDuration` |
| [`src/app/api/discord/interactions/route.ts`](../src/app/api/discord/interactions/route.ts) | `maxDuration` |
| [`src/app/api/backfill/steam-store/route.ts`](../src/app/api/backfill/steam-store/route.ts) | `maxDuration` |
| [`src/app/api/cron/tower-team-daily/route.ts`](../src/app/api/cron/tower-team-daily/route.ts) | `maxDuration` |
| [`src/app/api/cron/game-rank-import/route.ts`](../src/app/api/cron/game-rank-import/route.ts) | `maxDuration` |
| [`src/app/api/cron/free-game-discord/route.ts`](../src/app/api/cron/free-game-discord/route.ts) | `maxDuration` |
| [`src/app/api/backfill/seed-reconcile/route.ts`](../src/app/api/backfill/seed-reconcile/route.ts) | `maxDuration` |
| [`src/app/api/cron/discord-thread-cleanup/route.ts`](../src/app/api/cron/discord-thread-cleanup/route.ts) | `maxDuration` |
| [`src/app/api/cron/tower-steam-autovalidate/route.ts`](../src/app/api/cron/tower-steam-autovalidate/route.ts) | `maxDuration` |
| [`src/app/api/cron/hosting-usage/route.ts`](../src/app/api/cron/hosting-usage/route.ts) | `maxDuration` |
| [`src/app/api/cron/steam-library-sync/route.ts`](../src/app/api/cron/steam-library-sync/route.ts) | `maxDuration` |
| [`src/components/app/MotionBackground.tsx`](../src/components/app/MotionBackground.tsx) | `maxDuration` |
| [`src/app/api/admin/tower-onboarding-panel/route.ts`](../src/app/api/admin/tower-onboarding-panel/route.ts) | `maxDuration` |
| [`src/lib/seed-reconciliation.ts`](../src/lib/seed-reconciliation.ts) | `maxDuration` |
| [`src/app/api/cron/steam-library-full-sync/route.ts`](../src/app/api/cron/steam-library-full-sync/route.ts) | `maxDuration` |
| [`src/lib/backfill-steam-coop.ts`](../src/lib/backfill-steam-coop.ts) | `maxDuration` |
| [`src/app/api/admin/discord-commands/route.ts`](../src/app/api/admin/discord-commands/route.ts) | `maxDuration` |
| [`src/lib/steam.ts`](../src/lib/steam.ts) | `maxDuration` |
| [`src/lib/community-setup.ts`](../src/lib/community-setup.ts) | `maxDuration` |
| [`src/lib/discord-command-registration.ts`](../src/lib/discord-command-registration.ts) | `maxDuration` |
| [`src/app/api/cron/retention-cleanup/route.ts`](../src/app/api/cron/retention-cleanup/route.ts) | `maxDuration` |
| [`src/app/api/cron/close-sessions/route.ts`](../src/app/api/cron/close-sessions/route.ts) | `maxDuration` |
| [`src/lib/backfill-igdb-coop.ts`](../src/lib/backfill-igdb-coop.ts) | `maxDuration` |
| [`src/lib/tower-steam-measure.ts`](../src/lib/tower-steam-measure.ts) | `maxDuration` |
| [`src/app/api/cron/refresh-discord-profiles/route.ts`](../src/app/api/cron/refresh-discord-profiles/route.ts) | `maxDuration` |
| [`src/app/api/cron/reminders/route.ts`](../src/app/api/cron/reminders/route.ts) | `maxDuration` |
| [`src/lib/notification-delivery.ts`](../src/lib/notification-delivery.ts) | `maxDuration` |
| [`scripts/db-migrate-lib.mjs`](../scripts/db-migrate-lib.mjs) | `DIRECT_URL`, `POSTGRES_URL`, `POSTGRES_PRISMA_URL`, `POSTGRES_URL_NON_POOLING`, `POSTGRES_URL_NO_SSL`, `POSTGRES_DATABASE_URL` |
| [`src/instrumentation.ts`](../src/instrumentation.ts) | `VERCEL` |
