# Podium de la dernière saison Tower

Première tranche indépendante de P4-02 : `/tower/palmares`, accessible depuis l'onglet « Palmarès Tower » du profil. Lecture seule, sans migration ni activation de configuration.

Le podium concerne la dernière saison terminée, selon le calendrier Europe/Paris validé dans `TOWER_DECISIONS_26_20261104.md`. Il n'y a plus d'intersaison depuis la décision du 17/11/2026 : la saison en cours est toujours active et le podium présente la saison précédente ; une saison en cours n'est jamais présentée comme terminée. L'été est une saison à part entière.

Seules les récompenses effectivement créditées comptent : `rewardedAt` du défi solo approuvé, ou `rewardedAt` individuel du participant d'équipe approuvée. L'auteur d'un défi d'équipe n'obtient pas un crédit supplémentaire. Le barème est celui conservé dans la tentative, indépendamment des modifications du catalogue. Départage : étages gagnés, nombre de défis à trois étages, heure d'arrivée au total final, puis identifiant interne pour stabiliser une égalité exacte.

L'accès exige une session, une communauté sélectionnée, son adhésion active et une communauté active avec les défis Tower activés, même lorsque l'isolation est OFF. Le flag global `TOWER_CHALLENGES_ENABLED` reste requis. Le podium affiche seulement les membres encore actifs de ce serveur et ne publie ni identifiants Discord ni preuves privées.

Ce podium est calculé à la lecture : ce n'est pas une archive immuable ni une attribution de titre, badge ou droit du gagnant. Un départ de communauté retire le joueur de cet affichage. Les distinctions persistantes, le Hall of Fame historique et le droit du premier à proposer un défi restent à traiter dans la suite de P4-02, avec leur schéma et règles dédiés. Aucun rôle ni permission Discord n'est attribué.

## Co-lauréats et progression personnelle (décisions du propriétaire du 9 novembre 2026, issue #400)

- **Co-lauréats (Q7).** Le départage reste : étages remportés, puis défis à 3 étages, puis heure d'arrivée au total. Des joueurs strictement égaux sur ces trois critères partagent la même place et sont affichés « ex æquo » ; l'identifiant ne sert plus qu'à un ordre d'affichage stable. Les places suivent l'ordre du classement (deux premiers ex æquo, puis une 3e place) et aucun ex æquo d'une place du podium n'est écarté : le podium peut donc afficher plus de trois joueurs (`src/lib/tower-standings.ts`, `groupCoWinners`).
- **Progression personnelle (Q1, Q2).** La page affiche « Ta progression » : étages gagnés avec les défis (`TowerChallengeProgress.floorsClimbed`, jamais l'XP), nombre de saisons terminées et rang (`src/lib/tower-ranks.ts` : Irregular, Ranker à 30 étages gagnés, High Ranker à 100 étages gagnés et au moins une saison terminée). Une saison est terminée pour un joueur quand sa date de fin est passée et qu'au moins un étage lui a été crédité pendant cette saison ; un crédit appartient à la saison de son `rewardedAt`, tout crédit appartient à une saison, le calendrier couvrant toute l'année (`src/lib/tower-personal-progress-rules.ts`).
- **Fiche d'un pote.** `/potes/[id]` affiche le rang Tower du membre dans la communauté active du lecteur (`src/lib/tower-personal-progress.ts`). Les deux doivent y être membres actifs ; aucune requête n'est faite tant que `TOWER_CHALLENGES_ENABLED` est éteint. Le rang est cosmétique : aucun rôle Discord, aucune permission.
- **Limites.** Tout reste calculé à la lecture, sans migration : ni palmarès publié et validé par un administrateur, ni titre ou badge de champion, ni historique figé (décisions Q4, Q5 et Q8, qui exigent une persistance). La page `/tower` affiche encore l'ascension issue de l'XP. Les teintes de la pastille pour Irregular (bleu) et High Ranker (or) sont provisoires : seule la valeur du violet du Ranker est décidée.

Tests ajoutés : `src/lib/tower-personal-progress-rules.test.ts`, `src/lib/tower-personal-progress.test.ts`, `src/lib/tower-personal-progress.integration.test.ts`, `src/lib/tower-season-podium.bounds.integration.test.ts`, `src/components/TowerRankBadge.test.tsx`, `src/app/potes/[id]/tower-rank.test.tsx`.

## Proposition de palmarès pour les administrateurs (décision Q4)

`/admin/tower-palmares` calcule, pour une saison FINIE, la proposition de palmarès que l'administrateur relit avant toute annonce (`src/lib/tower-season-proposal.ts`). C'est la première moitié de la décision Q4 (« le système calcule et propose ») ; la seconde (publication validée, historique figé, titre et badge) exige une persistance et reste à faire.

- **Accès.** Membre ACTIF de rôle `ADMIN` ou `OWNER` dans la communauté ACTIVE sélectionnée, défis Tower activés, drapeau `TOWER_CHALLENGES_ENABLED`. Un simple membre reçoit une page introuvable. Le lien n'apparaît sur `/tower/palmares` que pour ces rôles.
- **Lecture seule.** Aucune écriture, aucune publication, aucune attribution, aucun appel Discord.
- **Saisons.** Toutes les saisons finies depuis le premier étage crédité, douze au plus, la plus récente par défaut ; `?saison=<début ISO>` en ouvre une autre. Un étage compte pour la saison de son `rewardedAt` (fin exclusive, été compris).
- **Saison sans activité (Q2).** Sans étage crédité, la saison ne compte pas comme terminée et n'a pas de palmarès.
- **Classement.** Membres actifs seulement, dix premières places, même départage que le podium ; les joueurs strictement à égalité partagent la même place et aucun ex æquo n'est écarté (Q7).
- **Anciens membres.** Les joueurs crédités pendant la saison mais qui ne sont plus membres actifs sont listés à part, sans être classés : leur présence au palmarès n'est pas tranchée et doit être décidée par l'administrateur.
- **Limites.** Les contestations ouvertes ne sont pas encore signalées (elles n'existent pas sur `main`) ; le cas d'un classement de plus de mille joueurs crédités est affiché comme incomplet plutôt que tronqué en silence.

Tests : `src/lib/tower-season-proposal.integration.test.ts` (PostgreSQL réel), `src/app/admin/tower-palmares/page.test.tsx`, `src/lib/tower-season-podium-rules.test.ts`.

## Hall of Fame permanent et badges de saison (C050, PR 1 du 29/11/2026)

Derrière `TOWER_SEASON_AWARDS_ENABLED` (éteint par défaut), en plus des titres et cadres de `src/lib/tower-season-awards.ts` :

- **Podium figé.** À la première attribution d'une saison dans une communauté, la ligne `TowerSeasonAward` garde le classement (`floors`, `difficultWins`, `reachedAt`) ; aucun lauréat n'est ajouté ensuite, même si le classement change (départ d'un lauréat, crédit tardif). Migration additive `20261129100000_tower_season_award_snapshot` (quatre colonnes facultatives, dont `announcedAt` réservée à l'annonce Discord de la PR suivante), retour arrière `prisma/rollbacks/20261129100000_tower_season_award_snapshot.sql`.
- **Garde de lancement.** Première saison récompensée : S1 · 2026-2027 (1er décembre 2026 au 31 mars 2027, heure de Paris). S3 · 2026 ne l'est jamais (`isRewardableTowerSeason`).
- **Contestation ouverte.** Elle retarde l'attribution 7 jours au plus après la fin de la saison ; passé ce délai, le podium est attribué tel qu'il est.
- **Règles inchangées.** Tous les ex æquo d'une place du podium sont récompensés ; un étage compte pour la saison de son `rewardedAt` (une preuve validée après le 31/03 compte pour la saison suivante) ; les membres partis sont exclus au moment de l'attribution ; titre et cadre valables jusqu'à la fin de la saison suivante.
- **À vie.** Le badge de saison (🥇 Champion, 🥈 Vice-champion, 🥉 Podium) et l'entrée au **Hall of Fame** (`/tower/hall-of-fame`, lien depuis `/tower/palmares`) ne s'expirent jamais ; un membre parti après l'attribution y reste. Page introuvable tant que `TOWER_CHALLENGES_ENABLED` et `TOWER_SEASON_AWARDS_ENABLED` ne valent pas exactement `true` ; lecture réservée aux membres actifs de la communauté.
- **Affichage.** Fiche d'un pote, **son propre `/profil`** et `/profil/personnalisation` (section « Distinctions de saison The Tower », jamais achetable).
- **Hors de cette PR.** Annonce Discord, rôle « Champion de saison », droit du premier à proposer un défi.

Tests : `src/lib/tower-season-hall-of-fame.integration.test.ts` (six comptes, fin de S1 simulée au 1er avril 2027 à minuit heure de Paris), `src/lib/tower-season-awards.integration.test.ts`, `src/lib/tower-season-awards-rules.test.ts`, `src/app/tower/hall-of-fame/page.test.tsx`, `src/app/profil/tower-season-honours.test.tsx`, `src/app/potes/[id]/tower-rank.test.tsx`.

## Annonce du podium et rôle « Champion de saison » (C050, PR 2)

Derrière `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` (éteint par défaut ; exige aussi `TOWER_SEASON_AWARDS_ENABLED` et `TOWER_CHALLENGES_ENABLED`), sans migration (colonne `announcedAt` de la PR 1) :

1. **Proposition.** Après l'attribution d'un podium (cron `notification-executor`), si `announcedAt` est nul et qu'aucun refus n'est enregistré, UN MP part à l'approbateur `TOWER_SEASON_AWARDS_APPROVER_DISCORD_ID` par la file : « Publier l'annonce du podium de {saison} dans ⭐・hall-of-fame ? », avec « Approuver » et « Refuser » (`gn:hof:*`). Sans réponse, rien n'est publié. Fenêtre : podiums attribués depuis moins de 30 jours, jamais avant S1 · 2026-2027.
2. **Décision.** Seul l'approbateur peut cliquer ; la décision est sérialisée par un verrou sur les lignes du podium et inscrite au journal des opérations sensibles (`tower.season_announce_approve` / `tower.season_announce_refuse`). Refus : rien n'est publié, aucun rôle, une approbation ultérieure est refusée. Approbation : `announcedAt` est posé une seule fois, dans la même transaction que la mise en file ; un second clic ne met rien en file. Le MP est remplacé par le résultat, sans boutons.
3. **Annonce.** Par la file, dans le salon `TOWER_DISCORD_HALL_OF_FAME_CHANNEL_ID` (appartenance au serveur vérifiée avant l'envoi), lauréats mentionnés (`allowed_mentions.users` seulement, jamais @everyone ni rôle), aucun MP aux lauréats. Un événement à occurrence fixe : jamais deux annonces.
4. **Rôle « Champion de saison ».** Créé **à la main** par Maxime, sans permission, désigné par `TOWER_SEASON_CHAMPION_ROLE_ID` ; jamais créé à l'exécution, jamais attribué s'il est absent ou sensible. Donné aux champions (rang 1, ex æquo compris) par la file après l'approbation ; retiré à l'expiration du titre (fin de la saison suivante, rattrapé 30 jours), sauf si le membre garde un autre titre de champion valable. Le nombre de rôles du serveur est relu à chaque attribution : alerte staff dès 200 rôles sur 250.

Tests : `src/lib/tower-season-announce.integration.test.ts` (PostgreSQL, Discord simulé), `src/lib/tower-season-announce-rules.test.ts`, `src/lib/tower-season-announce-interaction.test.ts`.

## Droit du premier : proposer un défi (C050, PR 3)

Derrière `TOWER_CHALLENGE_PROPOSALS_ENABLED` (flux existant de C021) et `TOWER_SEASON_AWARDS_ENABLED`, sans migration : le ou les champions d'une saison (rang 1, ex æquo compris) proposent **un** défi pendant la saison suivante, tant que leur titre est valable. Hors quotas (2 par 24 h, 5 en attente) et sans condition de grade ; la proposition reste en attente et le staff la valide comme toute autre sur `/admin/tower-propositions`, où elle est signalée « droit du champion ». Un usage par titre, journalisé `tower.champion_proposal` (cible : la distinction) dans la même transaction que la proposition. Refusé aux non-champions qui ne sont pas Ranker (`not_champion`), après l'expiration du titre et quand le droit a servi (`champion_used`).

Tests : `src/lib/tower-champion-proposal.integration.test.ts`, `src/lib/tower-challenge-proposal-rules.test.ts`.

## Validation locale

Sur un PostgreSQL jetable lié à `127.0.0.1`, déjà migré selon `CLAUDE.md` :

```sh
TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55439/gamenight_test npx vitest run --maxWorkers=1 src/lib/tower-season-podium-rules.test.ts src/lib/tower-season-podium.integration.test.ts src/components/ProfilTabs.podium.test.tsx src/app/tower/palmares/page.test.tsx src/lib/community-scope.test.ts src/lib/no-hosted-db-url.test.ts
```

Les tests sans `TEST_DATABASE_URL` ignorent explicitement l'intégration PostgreSQL ; ils ne suffisent pas à valider la requête. Les données de test utilisent des identifiants aléatoires propres au fichier et sont nettoyées uniquement dans cette base locale. Aucun réseau Discord, Neon, Vercel ou API OpenAI n'est utilisé par cette fonctionnalité.
