# Rétention : préparer la bascule de la simulation vers l'effacement réel (Q5)

> Document de préparation. Il ne change aucun interrupteur et aucune valeur par défaut ; la bascule reste une décision de Maxime, exécutée par ChatGPT dans Vercel (jamais par un agent de code). Décision d'origine : Q5 de [REPONSES_MAXIME.md](REPONSES_MAXIME.md) (« une semaine en simulation, puis effacement réel »). Les interrupteurs sont décrits dans [ALLUMAGES.md](ALLUMAGES.md) (lot H, cron n° 12).
>
> **Statut au 04/12/2026 : bascule NON recommandée tant que les points de la section 6 ne sont pas tranchés.** Le point 1 (soirées jouées effacées au bout de 7 jours) contredit l'historique de 365 jours et le récap mensuel.

## 0. Ce qui a été relu, et ce qui manque

- **Aucun rapport de simulation n'existe dans le dépôt.** Ni `docs/`, ni `docs/journal/`, ni `docs/archive/` ne contiennent le résultat d'un passage `dry_run`. Le seul fait documenté est le relevé du 30/11 (`docs/journal/2026-11-30-operateur.md`) : `RETENTION_CLEANUP_MODE` posé explicitement à `dry_run` en Production, fenêtre contrôlée ouverte le 29/11 vers 23 h 52 (Paris), « aucun execute avant le 06/12 à 23 h 52 et sept jours de journaux propres vérifiés ».
- **Les passages de simulation déjà faits n'ont laissé aucun compteur lisible.** Avant la PR qui porte ce document, la route ne journalisait que `stoppedReason`, `durationMs` et `errorCount` ; le rapport (soirées candidates, messages, notifications...) était calculé puis jeté. La relecture exigée par ALLUMAGES (« relire avant de passer en `execute` ») était donc impossible. Cette PR ajoute les compteurs au journal `Passage terminé.` (champ `counts`, nombres seulement, aucun identifiant).
- **L'existence du cron externe n° 12 n'est pas prouvée.** Le relevé du 25/11 liste les passages de Steam, boosters, rappels, notifications et `discord-thread-cleanup`, pas celui de `retention-cleanup`. À vérifier dans cron-job.org (tâche « 1 fois par jour à 04:00 », ALLUMAGES § cron n° 12).
- **Les journaux Vercel ne gardent qu'1 heure** (offre Hobby). Un rapport de simulation doit être lu dans l'heure qui suit le passage, puis copié dans `docs/journal/` (comptes seulement).
- L'analyse ci-dessous repose donc sur le code des critères (`src/lib/retention.ts`, `src/lib/retention-runner.ts`, `src/lib/voice-presence-retention.ts`), les tests d'intégration existants (`src/lib/retention.integration.test.ts`) et les deux gardes ajoutés avec ce document (section 2).

## 1. Périmètre exact de l'effacement

Un passage réel (`RETENTION_CLEANUP_MODE=execute`) exécute `runRetentionCleanup` (`src/lib/retention-runner.ts`) : verrou `CronLock` « retention-cleanup » (bail 90 s), puis huit volets dans cet ordre, budget de 45 s, **un lot de 50 par volet et par passage** (`RETENTION_BATCH_SIZE`, `retention.ts:116` ; la route ne passe aucun autre plafond et il n'y a pas de variable pour le changer). Avec un cron par jour, c'est le plafond de la première semaine : au plus 50 soirées, 50 tournois, 50 soirées instantanées, 50 notifications et 50 livraisons par jour.

Âge « soirée » = `Session.date` en **heure murale de Paris** ; âge « technique » = instant réel. La fenêtre de 7 jours est `HISTORY_VISIBILITY_WINDOW_DAYS` (`history-visibility.ts`).

| # | Volet (fonction, ligne) | Modèle effacé | Critère | Cascades Prisma (effacé avec la ligne) | Survit (lien passé à NULL) |
|---|---|---|---|---|---|
| 1 | Chat (`purgeEligibleChatMessagesBatch`, `retention.ts:221`) | `ChatMessage` | soirée `DONE` ou `CANCELLED`, `date` > 7 jours, au moins un message | `ChatReaction` | tout le reste de la soirée |
| 2 | Vocal (`purgeExpiredVoicePresenceBatch`, `voice-presence-retention.ts`, 500 par catégorie) | `SessionVoicePresenceInterval`, `...Consent`, `...Gap`, `...Control` | échéance `expiresAt` dépassée ; contrôle `FINALIZED` depuis 30 jours ; soirée `SCHEDULED` restée sans clôture 12 h + 30 jours ; contrôle `PURGED` | aucune | durées déjà agrégées |
| 3 | Discord (`scheduleDiscordCleanupForEligibleEvents`, `retention.ts:284`) | rien en base : **enfile** la suppression du fil (soirée, tournoi) et de l'annonce (tournoi) | soirée ou tournoi terminé/annulé, `announceViaBot`, > 7 jours, jamais enfilé | `NotificationEvent`/`Delivery` créés | n/a |
| 4 | Soirées (`purgeEligibleSessionsBatch`, `retention.ts:409`) | `Session` | statut `DONE` ou `CANCELLED`, `date` > 7 jours, **et** `superlativeVotingClosed = true`, **et** `chronicle` vide, **et** aucune `Debt` impayée (revérifié sous `FOR UPDATE`) | `Proposal` (donc `Vote`), `SessionInvite`, `SessionApplication`, `SessionSeat`, `SessionVeto`, `SessionRating`, `SessionPreparation`, `SessionDiscordSpace`, `SessionGalleryMedia` (**fichiers Blob supprimés ensuite**), `SuperlativeVote`, `Debt` soldées, `ChatMessage`, quatre tables vocales | `SessionResult`, `SuperlativeAward`, `Pronostic`, `XpBet`, `SessionAttendance`, `SessionAvailabilityPoll` (`onDelete: SetNull`) |
| 5 | Tournois (`purgeEligibleTournamentsBatch`, `retention.ts:508`) | `Tournament` | `CANCELLED` : `cancelledAt` > 7 jours ; `DONE` : dernier `completedAt` de match > 7 jours (sans date fiable : jamais) | `TournamentParticipant`, `TournamentMatch`, `TournamentMatchReport`, `TournamentPrediction`, `TournamentTeam`, `TournamentTeamMember`, `TournamentTeamEntry`, `TournamentTeamSettings`, `TeamTournamentGuest` | XP, badges, `UserLifetimeStats` (sans clé étrangère) |
| 6 | Soirées instantanées (`purgeEligibleInstantSessionsBatch`, `retention.ts:751`) | `InstantSession` | `ENDED` et `endedAt` > 7 jours (jamais `ACTIVE`) | `InstantSessionPresenceInterval`, `InstantSessionInterest` | XP réglé à la fin (sans clé étrangère) |
| 7 | Notifications (`purgeClosedSeasonNotificationsBatch`, `retention.ts:604`) | `Notification` | **lue** (`read = true`) et créée avant le début de la saison active de sa communauté ; aucune saison active : rien | aucune | notifications non lues, notifications de la saison active |
| 8 | Livraisons (`purgeTechnicalDeliveriesBatch`, `retention.ts:671`) | `NotificationDelivery` | `SENT` ou `SKIPPED`, `createdAt` > 30 jours, `NotificationEvent.occurrence` non vide | aucune | `FAILED`, `PENDING`, `RESERVED`, occurrences fixes (garantie d'idempotence), `NotificationEvent` |

Effets hors base, **irrécupérables** (une restauration Neon ne les rend pas) :

- fils et annonces Discord supprimés par l'exécuteur de notifications (`NOTIFICATION_EXECUTOR_ENABLED`) après l'enfilement des volets 3, 4 et 5 ;
- fichiers du Blob privé de la galerie (`SessionGalleryMedia.pathname`, jeton `SESSION_MEDIA_BLOB_TOKEN`) supprimés juste après la suppression des lignes ; si le jeton manque, le journal le signale et les fichiers restent orphelins.

Portée communautaire : le passage ne traite que les communautés `ACTIVE` (`cronCommunityScope`) et relit le statut sous `FOR SHARE` avant chaque suppression ; une communauté suspendue n'est pas touchée.

Bornes connues sans danger : la sélection des candidats prend `limit × 4` lignes `DONE`/`CANCELLED` sans tri puis filtre en mémoire ; avec plus de 200 soirées récentes, des soirées anciennes peuvent attendre plusieurs passages (la purge est en retard, jamais excessive).

## 2. Ce qui est conservé, et la preuve

Preuve exécutable : `src/lib/retention-conservation.integration.test.ts` (un passage **réel** sur des données anciennes, dates relatives, compte de chaque table avant/après) et `src/lib/retention-cascade-inventory.test.ts` (lit `prisma/schema.prisma` : tout nouveau modèle relié en `Cascade` à `Session`, `Tournament` ou `InstantSession` fait échouer la CI tant que cette section n'est pas relue).

| À conserver | Pourquoi c'est sûr | Preuve |
|---|---|---|
| XP et ledger (`XpEvent`), badges (`UserBadge`), `UserLifetimeStats` | aucune clé étrangère vers `Session`/`Tournament`/`InstantSession` ; aucun volet ne les touche | conservation (comptes identiques) ; `retention.integration.test.ts` (tournois, badges de création) |
| Résultats, superlatifs, pronostics, paris, présences | `onDelete: SetNull` + colonnes dénormalisées (`gameName`, `sessionDate`) | conservation (`SessionResult` et `SessionAttendance` gardés, `sessionId` nul) ; tests existants des quatre autres |
| Statistiques de groupe (`GroupSessionStats`, `GroupGameStat`, `GroupActiveWeek`), trophées (`GroupAchievement`) | tables sans lien vers `Session` ; compteurs incrémentés à la clôture | conservation (compteur 42 inchangé, trophée gardé) ; `retention.integration.test.ts` « Stats du groupe » et « Trophées de groupe » |
| Palmarès de saison (`Season`, `SeasonSnapshot`), récompenses Tower (`TowerSeasonAward`) et tout l'historique Tower | le volet 7 ne touche que `Notification` ; aucun volet ne lit les tables Tower | conservation (`SeasonSnapshot`, `TowerSeasonAward`) |
| Journaux : `SensitiveOperationLog`, `ServerErrorLog` (sa purge à 30 jours relève de `monthly-tasks`), `AccountDeletionLog` | hors périmètre des huit volets | conservation |
| Signalements ouverts (`ModerationReport.closedAt` nul) | hors périmètre | conservation |
| Soirées bloquées : vote de superlatifs non clos, dette impayée, chronique | `sessionPurgeBlockReason` + revérification sous verrou | conservation (trois raisons remontées) ; tests existants de course |
| Soirées actives anciennes (`VOTING`, `SCHEDULED`), soirée jouée récente, soirée instantanée active ou récente | statut et âge | conservation |
| Notifications non lues ; livraisons `FAILED` et à occurrence fixe | critères des volets 7 et 8 | conservation ; tests existants |
| Données exportables d'un compte (`src/lib/account-export.ts`) | l'export lit les lignes **vivantes** : ce qui est effacé (messages de chat, invitations, notes, médias de galerie, dettes soldées, participations à un tournoi) ne sera plus exporté ; XP, résultats, badges, trophées le restent | cascade (inventaire) ; à annoncer dans la page de confidentialité si Maxime l'exige |

## 3. Procédure de sauvegarde avant la bascule

Repères : projet Neon `gamenight`, branche `production` ([RUNBOOK.md](RUNBOOK.md) § D et [MIGRATIONS.md](MIGRATIONS.md) « Garanties de restauration Neon »). L'offre gratuite ne garde que 6 h d'historique (ALLUMAGES, règles pour chaque lot, point 5) : **la sauvegarde par branche est obligatoire, la restauration « dans le temps » ne suffit pas**.

Les opérations Neon sont faites par ChatGPT ou Maxime ; aucune n'est faite par un agent de code. Jamais de commande contenant l'hôte ou les identifiants dans un document ou une PR.

1. **Libérer une place de branche.** Le relevé du 25/11 comptait 10 branches sur 10 (limite de l'offre). Décision de Maxime : quelle branche supprimer pour en créer une. Ne jamais supprimer `backup-avant-tower-migrations-20261030` ni `avant-R5-20261125` (cette dernière ne contient pas les données postérieures au 25/11 : elle ne sert pas de point de retour pour cette bascule).
2. **Créer la branche de sauvegarde** depuis `production` : console Neon, Branches, Create branch, nom `avant-retention-AAAAMMJJ`, instant « maintenant » ; noter l'heure UTC `T0`. Jamais « Reset from parent » ni « Restore » sur `production` ([MIGRATIONS.md](MIGRATIONS.md)).
3. **Vérifier qu'elle est lisible** : dans l'éditeur SQL de la branche, coller `scripts/restore-fingerprint.sql` (lecture seule : compteurs `User`, `Session`, `XpEvent`...). Consigner dans le journal du jour : nom de la branche, `T0`, les compteurs. Attendus : `Session` et `XpEvent` égaux à ceux de `production` au même instant (à l'activité près).
4. **Export ciblé des tables concernées** (copie hors Neon, lisible sans console ; à lancer depuis un poste de confiance avec l'URL **directe** de la branche de sauvegarde, jamais de `production`, stockée dans une variable d'environnement locale, jamais dans la commande ni dans l'historique du shell partagé) :

   ```
   pg_dump "$BACKUP_BRANCH_DIRECT_URL" --format=custom --data-only --file=retention-avant-AAAAMMJJ.dump \
     --table='"Session"' --table='"ChatMessage"' --table='"ChatReaction"' --table='"Proposal"' --table='"Vote"' \
     --table='"SessionInvite"' --table='"SessionApplication"' --table='"SessionSeat"' --table='"SessionVeto"' \
     --table='"SessionRating"' --table='"SessionPreparation"' --table='"SessionDiscordSpace"' --table='"SessionGalleryMedia"' \
     --table='"SuperlativeVote"' --table='"Debt"' --table='"SessionVoicePresenceInterval"' --table='"SessionVoicePresenceConsent"' \
     --table='"SessionVoicePresenceGap"' --table='"SessionVoicePresenceControl"' \
     --table='"Tournament"' --table='"TournamentParticipant"' --table='"TournamentMatch"' --table='"TournamentMatchReport"' \
     --table='"TournamentPrediction"' --table='"TournamentTeam"' --table='"TournamentTeamMember"' --table='"TournamentTeamEntry"' \
     --table='"TournamentTeamSettings"' --table='"TeamTournamentGuest"' \
     --table='"InstantSession"' --table='"InstantSessionPresenceInterval"' --table='"InstantSessionInterest"' \
     --table='"Notification"' --table='"NotificationDelivery"'
   ```

5. **Vérifier que la sauvegarde est lisible** : `pg_restore --list retention-avant-AAAAMMJJ.dump | grep -c "TABLE DATA"` doit afficher **33** (une entrée par table listée) ; puis, pour trois tables (`Session`, `ChatMessage`, `Notification`), comparer `pg_restore --data-only --table=<nom> -f - retention-avant-AAAAMMJJ.dump | grep -c .` (ordre de grandeur) au `SELECT count(*)` de la branche. Le fichier contient des données personnelles : le garder hors du dépôt, chiffré, et le supprimer après la période d'observation.
6. **Médias de galerie** : le dump contient les chemins (`SessionGalleryMedia.pathname`), pas les fichiers. Compter ce qui sera perdu avant la bascule : `SELECT count(*), coalesce(sum("sizeBytes"),0) FROM "SessionGalleryMedia"` restreint aux soirées candidates (section 5, requête 4). Si Maxime veut les garder, c'est une décision à prendre **avant** (aucune copie automatique n'existe).

## 4. Retour arrière

**Arrêter d'abord** : remettre l'interrupteur à l'état simulation (section 7). Cela stoppe toute nouvelle suppression dès le prochain passage ; rien de ce qui a été effacé ne revient pour autant.

| Ce qui s'est passé | Récupérable ? | Comment |
|---|---|---|
| Lignes supprimées en base (tables de la section 1) | Oui, depuis la sauvegarde | Restaurer **dans une base ou branche séparée** puis recopier les lignes voulues : `pg_restore --data-only --table=<nom> --dbname=<base de rattrapage> retention-avant-AAAAMMJJ.dump`, ou, depuis la branche `avant-retention-AAAAMMJJ`, `INSERT ... SELECT` par table. Ordre : parents avant enfants (`Session`, puis `Proposal`, puis `Vote`...). Puis rattacher les résumés détachés : `UPDATE "SessionResult" SET "sessionId" = ... WHERE "sessionId" IS NULL` pour les identifiants restaurés (la liste des identifiants vient de la sauvegarde). Ne jamais restaurer la branche `production` entière sans décision écrite de Maxime : cela efface aussi tout ce que les joueurs ont écrit depuis `T0` (RUNBOOK § D). |
| Fils et annonces Discord supprimés | **Non** | Aucune restauration. Seules les lignes de base (soirée, invitations) peuvent revenir ; le fil Discord ne revient pas. |
| Fichiers du Blob privé de la galerie | **Non** | Les lignes `SessionGalleryMedia` reviennent avec leur chemin, mais le fichier est supprimé : prévoir de retirer les lignes sans fichier. |
| Messages de chat | Oui (table `ChatMessage` du dump) | Comme ci-dessus ; les réactions (`ChatReaction`) aussi. |
| Notifications lues, livraisons techniques | Oui, mais sans intérêt fonctionnel | Ne les restaurer que si une enquête l'exige. |

À vérifier ensuite, dans l'ordre : (1) `/sessions?tab=history` et l'accueil (total de soirées) avec un compte de test ; (2) `/profil/historique` et `/profil` (XP, badges, taux de pronostics) pour deux membres ; (3) palmarès de saison et trophées de groupe ; (4) comptes `SELECT count(*)` des tables restaurées comparés au dump ; (5) journaux Vercel : aucune erreur 500 pendant 30 minutes ; (6) `SELECT count(*) FROM "SessionResult" WHERE "sessionId" IS NULL` cohérent avec le nombre de soirées effacées.

## 5. Checklist de bascule

Interrupteurs (noms exacts, vérifiés dans ALLUMAGES.md, lot H) :

- `RETENTION_CLEANUP_ENABLED` : doit rester `true` (valeur exacte). Ne pas y toucher.
- `RETENTION_CLEANUP_MODE` : valeur actuelle en Production `dry_run` (relevé du 30/11). **Seule valeur qui déclenche l'effacement : `execute`** (exactement ce mot, `src/app/api/cron/retention-cleanup/route.ts`). Toute autre valeur, ou son absence, reste en simulation.
- Un seul Redeploy après le changement (règle 4 d'ALLUMAGES), puis 30 minutes de surveillance.

Avant de changer la valeur, tout doit être coché, avec la date et le compte relevés :

- [ ] Les points de la section 6 sont tranchés par Maxime (au minimum le point 1), et le code corrigé si besoin.
- [ ] La PR qui journalise les compteurs est fusionnée et déployée en Production (sans elle, aucun rapport lisible).
- [ ] La tâche cron-job.org n° 12 existe et son dernier appel est en succès (cron-job.org, historique d'exécution).
- [ ] **Dernier passage de simulation lu** : lancer (ou attendre) un passage, ouvrir Vercel, Logs, filtre `cron:retention-cleanup`, lire dans l'heure la ligne `Passage terminé.` : `dryRun: true`, `stoppedReason: "completed"`, `errorCount: 0`, et le bloc `counts`. Consigner la date et les compteurs dans `docs/journal/` (comptes seulement).
- [ ] Les compteurs recoupent les requêtes SQL de lecture seule ci-dessous, lancées sur `production` (écart attendu : quelques lignes de frontière d'âge, et le plafond de 50 par volet) :

  1. Soirées candidates et blocages :
     ```sql
     SELECT CASE WHEN NOT s."superlativeVotingClosed" THEN 'vote_en_attente'
                 WHEN s.chronicle IS NOT NULL THEN 'chronique'
                 WHEN EXISTS (SELECT 1 FROM "Debt" d WHERE d."sessionId" = s.id AND d."paidAt" IS NULL) THEN 'dette'
                 ELSE 'effacee' END AS sort, s.status, count(*)
     FROM "Session" s
     WHERE s.status IN ('DONE','CANCELLED') AND s."date" < (now() AT TIME ZONE 'Europe/Paris') - interval '7 days'
     GROUP BY 1, 2 ORDER BY 1, 2;
     ```
  2. Messages de chat : `SELECT count(*) FROM "ChatMessage" m JOIN "Session" s ON s.id = m."sessionId" WHERE s.status IN ('DONE','CANCELLED') AND s."date" < (now() AT TIME ZONE 'Europe/Paris') - interval '7 days';`
  3. Soirées instantanées : `SELECT count(*) FROM "InstantSession" WHERE status = 'ENDED' AND "endedAt" < now() - interval '7 days';`
  4. Médias de galerie concernés : même filtre que la requête 1 (`sort = 'effacee'`), `SELECT count(*), coalesce(sum(g."sizeBytes"),0) FROM "SessionGalleryMedia" g JOIN "Session" s ON s.id = g."sessionId" WHERE ...`.
  5. Notifications : `SELECT n."communityId", count(*) FROM "Notification" n JOIN "Season" se ON se."communityId" = n."communityId" AND se."isActive" WHERE n.read AND n."createdAt" < se."startDate" GROUP BY 1;`
  6. Livraisons : `SELECT count(*) FROM "NotificationDelivery" d JOIN "NotificationEvent" e ON e.id = d."eventId" WHERE d.status IN ('SENT','SKIPPED') AND d."createdAt" < now() - interval '30 days' AND e.occurrence <> '';`
  7. Tournois : `SELECT t.status, count(*) FROM "Tournament" t WHERE (t.status = 'CANCELLED' AND t."cancelledAt" < (now() AT TIME ZONE 'Europe/Paris') - interval '7 days') OR (t.status = 'DONE' AND (SELECT max(m."completedAt") FROM "TournamentMatch" m WHERE m."tournamentId" = t.id) < (now() AT TIME ZONE 'Europe/Paris') - interval '7 days') GROUP BY 1;`
- [ ] Sept jours de journaux propres vérifiés, **pas avant le 06/12/2026 à 23 h 52** (relevé du 30/11).
- [ ] La ligne de verrou existe en Production : `SELECT name FROM "CronLock" WHERE name = 'retention-cleanup';` doit renvoyer une ligne (la simulation n'acquiert jamais le verrou et ne peut donc pas révéler son absence ; sans elle, un passage réel s'arrête en `lock_not_acquired`).
- [ ] Sauvegarde faite et vérifiée (section 3), `T0` noté, moins de 24 h avant la bascule.
- [ ] Heure choisie : juste après un passage de simulation, **avant** le prochain passage de 04:00, jamais pendant une soirée en cours.
- [ ] Premier passage réel : 50 par volet au maximum (plafond du code). Après le premier passage réel, relire `counts` (`dryRun: false`), refaire les comptes SQL 1 à 7 (ils doivent avoir baissé d'au plus 50 par volet), ouvrir les pages de la section 4 « À vérifier ensuite », et ne laisser le passage suivant avoir lieu qu'après cette relecture (sinon couper l'interrupteur le soir même). Un passage par jour permet cette relecture quotidienne pendant la montée en charge.
- [ ] Compteurs et date consignés dans `docs/journal/`, ligne d'ETAT mise à jour par l'agent `etat` après l'accord de Maxime.

## 6. Constats à trancher par Maxime avant la bascule

1. **Les soirées jouées sont effacées au bout de 7 jours alors que l'historique les affiche 365 jours.** `sessionPurgeEligibility` (`retention.ts:143`) fait expirer la ligne `Session` d'une soirée `DONE` après `HISTORY_VISIBILITY_WINDOW_DAYS` (7), mais `isSessionVisibleInHistory` (`sessions.ts:172`) la garde listée `DONE_SESSION_HISTORY_WINDOW_DAYS` (365, correctif du 24/11). En `execute`, `/sessions?tab=history` se vide à nouveau au-delà d'une semaine et l'accueil perd les soirées récentes qu'il liste. Conséquences vérifiées en lisant le code : (a) `getRecentActivity` (`home.ts:57`) ne retrouve plus les dernières soirées d'une semaine calme ; (b) **le récap mensuel** est calculé le 1er du mois suivant depuis les lignes `Session` vivantes (`monthly-recap.ts:68`, `generateMonthlyRecapIfDue`) : après purge il ne compterait que les 7 derniers jours du mois (« soirées jouées » et « jeu le plus joué » faux, ou aucun récap si zéro). Le total de l'accueil (`getGroupStats`) et les trophées, eux, sont protégés par leurs compteurs. **Correctif proposé (non fait ici : changement de comportement de la rétention, donc décision produit)** : séparer l'âge d'effacement de la ligne d'une soirée `DONE` (`DONE_SESSION_HISTORY_WINDOW_DAYS`, ou au moins 35 jours pour le récap) de celui du chat et du fil Discord (7 jours, inchangé), sans ré-unifier les deux constantes. Le test `[DÉFAUT CONNU]` de `retention-conservation.integration.test.ts` (`it.fails`) devient rouge le jour où c'est corrigé : retirer alors `.fails`.
2. **Médias de galerie** : effacés avec la soirée, fichiers compris, sans restauration possible (section 4). À accepter explicitement, ou à exclure du périmètre (même décision que le point 1 si la ligne reste 365 jours).
3. **Fils Discord** : l'enfilement réel (volets 3 à 5) supprime des fils sans retour. Décider si le fil d'une soirée jouée doit durer autant que son historique.
4. **Rapport de simulation non conservé** : les compteurs sont journalisés (cette PR) mais Vercel ne garde qu'1 heure ; une table de rapports demanderait une migration (hors périmètre, à décider). En attendant, le relevé manuel de la checklist est obligatoire.
5. **Export de compte** : les données effacées ne seront plus exportables (section 2) ; mettre à jour la page de confidentialité si besoin.
6. **Place de branche Neon** (section 3, étape 1).

## 7. Critères d'arrêt immédiat

Remettre `RETENTION_CLEANUP_MODE` à `dry_run` (ou supprimer la variable), Redeploy, puis suivre la section 4, dès que l'un de ces signes apparaît :

- une ligne `Passage terminé.` avec `errorCount` supérieur à 0, ou `stoppedReason` autre que `completed` ou `budget_exhausted` ;
- des compteurs `sessionsPurged`, `tournamentsPurged`, `instantSessionsPurged` ou `notifications` supérieurs à 50, ou nettement supérieurs à ceux de la simulation relue ;
- un membre signale une soirée, un historique, un résultat, un badge ou un XP manquant ; `/sessions?tab=history` ou l'accueil vides alors qu'ils ne devraient pas l'être ;
- une erreur 500 sur `/sessions`, `/profil`, `/profil/historique`, `/recap/...` ou l'accueil après un passage ;
- un fil Discord supprimé alors que la soirée n'était pas terminée, ou une soirée avec dette impayée ou vote ouvert disparue ;
- le récap mensuel du 1er du mois manquant ou incohérent (point 1 de la section 6) ;
- un doute sur la sauvegarde (illisible, périmée, plus de 24 h).

Une fonction éteinte garde ses données en base ; couper l'interrupteur n'efface ni ne restaure rien.
