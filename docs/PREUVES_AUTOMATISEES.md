# Preuves automatisées multi-utilisateurs

> **Décision de Maxime du 27 novembre 2026** : pour les lignes du cahier qui exigent trois comptes ou plus, ou un état de temps, de cron ou d'API impossible à réunir en réel, un scénario automatisé en CI sur PostgreSQL avec Discord simulé est accepté comme preuve, à condition qu'il couvre l'exigence de bout en bout avec plusieurs utilisateurs simulés. Les éléments Discord (messages, salons, permissions, arrivée) restent testés en réel.
>
> **Amendement 3 (Maxime, 28 novembre 2026)** : les scénarios multi-utilisateurs demandés pour **C037, C038, C040, C087 et C128** sont ajoutés à la même règle (PostgreSQL jetable, Discord simulé, plusieurs comptes distincts). Ils ne passent aucune ligne au vert : le test réel d'un compte non-admin reste requis.
>
> **Aucune ligne du cahier n'est passée au vert par ce document.** Les statuts de [`CAHIER_FINAL.md`](CAHIER_FINAL.md) sont inchangés : une preuve automatisée ne remplace ni le test réel d'un compte non-admin, ni un envoi Discord réel, ni un cron réellement déclenché.

## Périmètre

Lignes traitées : **C008, C017, C021, C029, C050, C078, C079**, puis, par l'amendement 3 du 28/11, **C037, C038, C040, C087, C128**. C081 et D6 (tournoi, poule à 5 équipes) sont volontairement absents : ils attendent la fusion de #641 sur `main`.

Méthode commune :

- PostgreSQL 16 jetable en local (`127.0.0.1:55439`, même image que la CI `postgres:16-alpine`), migrations Prisma appliquées par `prisma migrate deploy` ;
- plusieurs `User` et `Membership` distincts, avec des rôles différents (OWNER, ADMIN, MEMBER) et des dates d'arrivée différentes ;
- les fonctions de service de l'application sont appelées directement (`voteTowerChallenge`, `settleTowerChallenge`, `getTowerPersonalProgress`, `getTeamDailyTowerChallenge`, `proposeTowerChallenge`, `awardTowerSeasonTitles`, `runTowerSteamAutovalidation`, etc.) ; la logique testée n'est jamais mockée ;
- seuls les bords sont simulés : HTTP Discord (`fetch`), API Steam (`getGamePlaytimeMinutes`) et horloge (`Date.now`) ;
- chaque fichier est ignoré sans `TEST_DATABASE_URL` (`describe.skipIf`) : pas de faux vert en local sans base.

Commande type (un fichier à la fois, base locale) :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-ranks.integration.test.ts --maxWorkers=1
```

En CI, les fichiers sont répartis par `npm run test:postgres -- --shard=N/4` avec une base PostgreSQL par tranche : les nouveaux tests sont inclus automatiquement par le motif `src/**/*.test.ts`.

## Synthèse

| Ligne | Verdict | Preuve principale | Ce qui reste hors preuve automatisée |
| --- | --- | --- | --- |
| C008 | Couvert de bout en bout | `tower-ranks.integration.test.ts` (nouveau, 2 tests, 5 utilisateurs) | Attribution et affichage réels des grades dans Discord |
| C017 | Couvert de bout en bout | `tower-challenges.integration.test.ts`, `tower-team-daily.regression.integration.test.ts`, `tower-team-daily.test.ts` | Déclenchement réel du cron (cron-job.org / GitHub Actions), messages Discord réels |
| C021 | Couvert de bout en bout | `tower-challenge-proposals.integration.test.ts` (8 tests, 6 utilisateurs) | Commande et formulaire Discord réels ; interrupteur éteint en Production |
| C029 | Couvert de bout en bout, par plusieurs scénarios | `community-highlights.integration.test.ts`, `tower-weekly-recap.integration.test.ts`, `superlative-voting.integration.test.ts`, `tournament-announce.integration.test.ts`, `notification-kinds.test.ts` | Envois Discord réels ; aucune donnée de Production ; aucune preuve unique couvrant les sept sous-exigences ensemble |
| C050 | Couvert en partie (scénario de fin de saison accepté, Discord réel restant) | `tower-season-hall-of-fame.integration.test.ts` (6 comptes, [#658](https://github.com/ZeyFro/gamenight/pull/658)), `tower-season-awards.integration.test.ts`, `profile-customization.integration.test.ts`, `community-progression.integration.test.ts`, `superlative-voting.integration.test.ts` | Annonce du podium sur approbation et rôle Champion de saison à vérifier en réel dans Discord ; premier palmarès réel = S1, clôture le 31 mars 2027 |
| C078 | Couvert de bout en bout | `tower-discord-votes.integration.test.ts` (2 tests C078 ajoutés), `tower-challenges.integration.test.ts` | Clics réels sur les boutons ✅/❌, fils Discord réels |
| C079 | Couvert de bout en bout | `tower-steam-measure.integration.test.ts` (5 tests, 3 utilisateurs, API simulée) | API Steam réelle, cron réel, profil Steam réellement privé ; interrupteur éteint en Production |
| C037 | Couvert en partie | `tonight.integration.test.ts` (test C037, 3 utilisateurs) | Profils publics et recrutement restent couverts par C030/C031/C038 ; rendu réel de `/ce-soir` |
| C038 | Couvert de bout en bout | `player-matching.integration.test.ts` (test C038, 3 utilisateurs) | Rendu réel de la liste de partenaires ; aucun clic sur l'interface |
| C040 | Couvert de bout en bout côté données | `profile-c040.integration.test.ts` (nouveau, 4 utilisateurs) | Rendu visuel des onglets `/potes/[id]` ; aucun navigateur ouvert |
| C087 | Couvert de bout en bout | `game-levels-matchmaking.integration.test.ts` (test C087, 4 utilisateurs) + appariement de tournoi | Formulaire réel d'annonce, sélecteur de niveau dans l'interface |
| C128 | Couvert de bout en bout | `friends.integration.test.ts` (test C128, 4 utilisateurs), `friends-actions.limits.integration.test.ts` | Clics réels sur `/potes` ; aucune notification envoyée par conception |

---

## C008 — Grades Régulars / Irregular / Ranker / High Ranker

**Exigence** (cahier §6.1) : conserver et clarifier les quatre grades, avec des conditions d'obtention et un prestige cohérents.

**Verdict : couvert de bout en bout** par `src/lib/tower-ranks.integration.test.ts` (nouveau) :

- `C008 — quatre membres distincts obtiennent Régulars, Irregular, Ranker et High Ranker depuis leur progression réelle` : cinq membres (lecteur OWNER, Régulars à 5 étages, Irregular à 0 étage attribué par le service, Ranker à 30 étages, High Ranker à 100 étages et 5 défis validés dans la saison). Aucun grade n'est écrit à la main : les étages viennent de `TowerChallengeProgress`, les défis validés de tentatives `APPROVED` réellement créditées, et l'Irregular de `grantTowerIrregular`.
- `C008 — un grade gagné prime sur l'Irregular, et la révocation rend le grade calculé` : un Irregular à 30 étages est Ranker ; après révocation, il reste Ranker à 30 étages puis redevient Régulars à 5 étages.

**Compléments** : `src/lib/tower-ranks.test.ts` (seuils 30/100/5, couleurs, comparaison, refus des valeurs invalides) et `src/lib/tower-irregular.integration.test.ts` (attribution/révocation par OWNER/ADMIN, journal, isolation, lecture dans la progression).

**Ce que la preuve établit** : les quatre grades sont calculés depuis des données réelles et plusieurs comptes distincts, l'Irregular reste manuel, et un grade gagné l'emporte.

**Limites** : aucun rôle Discord n'est créé, attribué ou affiché dans ces tests ; le rendu Discord (couleur, rôle de prestige) reste à contrôler en réel. Les dates sont figées à une saison connue (S3 · 2026).

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-ranks.integration.test.ts src/lib/tower-irregular.integration.test.ts --maxWorkers=1
```

---

## C017 — Défi d'équipe quotidien automatique, éligibilité et anti-abus

**Exigence** (cahier §8.3, §8.4) : chaque équipe reçoit automatiquement un défi quotidien ; les participants éligibles sont définis et un même accomplissement ne doit pas rémunérer abusivement plusieurs comptes.

**Verdict : couvert de bout en bout** par :

- `src/lib/tower-challenges.integration.test.ts` :
  - `l'executor n'attribue le défi d'équipe qu'à partir de 18:00 Paris, une seule fois par jour de Paris` (heure d'été/hiver, rejeu tardif sans second défi) ;
  - `attribue un seul défi quotidien par équipe et crédite ses participants sous le quota solo/équipe partagé` (deux membres voient le même défi, votes d'équipe, confirmation du capitaine, participants non confirmés non rémunérés) ;
  - `défi d'équipe : participants confirmés par le capitaine` et `le 4ᵉ gain d'équipe du jour n'est pas versé, sans erreur bloquante pour l'équipe` (plafonds).
- `src/lib/tower-team-daily.regression.integration.test.ts` : la route `GET /api/cron/tower-team-daily` réelle sur PostgreSQL — lot interrompu par le budget (HTTP 503, une seule équipe attribuée), 101 équipes atteintes en trois reprises sans doublon, budget absolu sous verrou, seconde attente tardive bornée.
- `src/lib/tower-team-daily.test.ts` : rien avant 18:00 Europe/Paris (CET et CEST), budget expiré, échec d'une équipe isolé, page suivante au-delà de 100 équipes, absence de défi non comptée comme réussite.
- `src/app/api/cron/tower-team-daily/route.test.ts` : refus sans `CRON_SECRET`, refus en Preview, interrupteur OFF par défaut.

**Ce que la preuve établit** : une attribution par équipe et par jour de Paris, idempotente sous reprises et verrous, avec budget, confirmation des participants et plafonds de récompense ; la route cron elle-même est exercée avec des dizaines d'équipes.

**Limites** : le cron réel (cron-job.org ou workflow GitHub) n'est pas déclenché depuis la CI ; `TOWER_TEAM_DAILY_ENABLED` est éteint en Production ; aucun message Discord réel n'est envoyé (la file est vérifiée en base).

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-challenges.integration.test.ts src/lib/tower-team-daily.regression.integration.test.ts --maxWorkers=1
```

---

## C021 — Propositions de défis par les grades élevés (≥ Ranker)

**Exigence** (cahier §8.7) : les membres de grades élevés peuvent proposer de nouveaux défis ; l'accès à partir de Ranker a été proposé, sans seuil définitivement validé.

**Verdict : couvert de bout en bout** par `src/lib/tower-challenge-proposals.integration.test.ts` (9 tests, six utilisateurs distincts : Ranker, High Ranker, Régulars, ADMIN, OWNER, admin d'une autre communauté) :

- refus sans interrupteur, refus pour un Régulars, un membre du staff non Ranker et un membre d'une autre communauté ;
- proposition acceptée pour Ranker et High Ranker, sans ajout au catalogue avant la décision du staff ;
- barème hors 1–3, titre trop long et doublon refusés ;
- deux propositions par 24 h et par joueur, sans course entre demandes simultanées (quatre demandes en parallèle) ;
- plafond de propositions en attente ;
- file réservée au staff, décision unique, approbation créant un défi solo actif, rejet sans création, deux approbations simultanées donnant un seul défi ;
- aperçu du joueur limité à ses propres propositions.

**Complément** : `src/app/tower/propositions/actions.test.ts` et `src/app/tower/propositions/page.tsx` pour le parcours web (seuil de 30 étages, affichage du formulaire).

**Ce que la preuve établit** : le parcours complet — proposition par un Ranker/High Ranker, validation par le staff, création d'un défi unique — avec les refus d'autorisation et l'anti-abus.

**Limites** : la commande Discord et le formulaire réel ne sont pas cliqués ; `TOWER_CHALLENGE_PROPOSALS_ENABLED` est éteint en Production ; la pertinence éditoriale d'une proposition n'est pas évaluée par un test.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-challenge-proposals.integration.test.ts --maxWorkers=1
```

---

## C029 — Animation : réussites, exploits insolites, distinctions, récapitulatifs

**Exigence** (cahier §10.3) : réussites marquantes, exploits insolites, défis amusants, distinctions humoristiques, récapitulatifs hebdomadaires, résultats de compétitions, mise en avant des joueurs actifs ; les annonces ne saturent pas le général et aucune fausse réussite n'est produite.

**Verdict : couvert de bout en bout, par plusieurs scénarios** (aucun test unique ne couvre les sept sous-exigences) :

- **Exploits insolites** : `src/lib/community-highlights.integration.test.ts` — musée FAME/SHAME multi-utilisateurs (création par ADMIN, lecture par membre, édition/suppression réservées, double soumission idempotente, isolation de communauté, membre retiré/communauté suspendue, URL `javascript:` refusée).
- **Récapitulatif hebdomadaire et joueurs actifs** : `src/lib/tower-weekly-recap.integration.test.ts` — sept derniers jours, membres actifs, défis validés seulement, classement par réussites puis étages, plafond de 5 joueurs, lecteur d'une autre communauté refusé, flag éteint sans lecture.
- **Distinctions humoristiques** : `src/lib/superlative-voting.integration.test.ts` — quatre participants, deux catégories, clôture forcée ou à l'échéance, un award et un crédit XP par catégorie, ex æquo départagé, clôture concurrente unique, aucune fuite vers la communauté par défaut.
- **Résultats de compétitions** : `src/lib/tournament-announce.integration.test.ts` — annonce, fil, lancement, clôture avec champion/finaliste et résultat d'équipes, HTTP Discord simulé, contrôle de destination, reprise sans doublon.
- **Réussites marquantes et saturation** : `src/lib/notification-kinds.test.ts`, `src/lib/notification-policy.test.ts` et `src/lib/tower-challenge-announcements.test.ts` — listes fermées d'événements publics, tout le reste refusé, aucune mention `@everyone`, annonces de réussite Tower.
- **Page publique** : `src/app/tower/palmares/page.test.tsx` pour la carte « La semaine à The Tower ».

**Ce que la preuve établit** : chaque sous-exigence a un scénario automatisé avec de vrais utilisateurs et de vraies écritures ; les annonces publiques sont limitées à une liste fermée.

**Limites** : aucun message Discord réel n'est reçu (HTTP simulé), aucune donnée de Production n'est utilisée, et la cohérence d'ensemble (un même joueur mis en avant par plusieurs canaux) n'est pas testée dans un scénario unique.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/community-highlights.integration.test.ts src/lib/tower-weekly-recap.integration.test.ts \
  src/lib/superlative-voting.integration.test.ts src/lib/tournament-announce.integration.test.ts --maxWorkers=1
```

---

## C050 — Récompenses : badges, titres, grades cosmétiques, distinctions, Hall of Fame, proposer des défis

**Exigence** (cahier §15.1) : badges GameNight, titres honorifiques, grades cosmétiques, distinctions de saison, mise en avant dans le Hall of Fame, possibilité de proposer des défis, de choisir certains événements, distinctions humoristiques, reconnaissance des exploits collectifs.

**Verdict : couvert en partie, preuve acceptée par scénario automatisé de fin de saison (décision de Maxime du 29/11) plus Discord réel.** Le premier palmarès réel sera celui de **S1 2026-2027 (clôture le 31 mars 2027)** ; il n'y a rien à attribuer pour S3 · 2026. La ligne reste « Codé, éteint », non verte : l'annonce du podium (sur approbation de Maxime) et le rôle Champion de saison se vérifient en réel dans Discord.

Scénario de fin de saison ([#658](https://github.com/ZeyFro/gamenight/pull/658)) : `src/lib/tower-season-hall-of-fame.integration.test.ts`, 6 comptes, fin de S1 simulée au 1er avril 2027 à 00:00 (Paris) : podium figé avec son classement, ex æquo, membre parti et preuves validées après le 31/03 écartés, rejeu et exécutions simultanées sans doublon, garde de lancement, contestation qui retarde jusqu'à fin + 7 jours, titre sur son propre profil et badge à vie, Hall of Fame lisible par un membre actif. Annonce sur approbation et rôle Champion : [#660](https://github.com/ZeyFro/gamenight/pull/660) ; droit du premier : [#661](https://github.com/ZeyFro/gamenight/pull/661).

Preuves existantes :

- **Titres et distinctions de saison** : `src/lib/tower-season-awards.integration.test.ts` — podium de la dernière saison terminée pour trois joueurs distincts, titre et cadre, ex æquo stricts, idempotence, deux exécutions simultanées, retard tant qu'une contestation est ouverte, expiration à la fin de la saison suivante, visibilité par un autre membre et jamais depuis une autre communauté.
- **Grades cosmétiques et personnalisation** : `src/lib/profile-customization.integration.test.ts` — achat avec le solde seul, éléments gagnés non achetables, équipement et affichage pour un autre membre, vitrine de badges par identifiant, attribution unique d'un élément gagné même en concurrence, exclusifs boosters, aucun paiement (`PREMIUM` refusé), profil masqué ou autre communauté sans fuite.
- **Badges GameNight** : `src/lib/community-progression.integration.test.ts` — déblocage, crédit XP, réparation, isolation par communauté, réessais simultanés.
- **Distinctions humoristiques** : `src/lib/superlative-voting.integration.test.ts` (voir C029).
- **Proposer des défis** : voir C021.
- **Exploits collectifs** : `src/lib/community-highlights.integration.test.ts` et les annonces de défis d'équipe (`tower-challenges.integration.test.ts`).

**Ce qui reste à prouver en réel (Discord)** :

1. **Annonce du podium** : publiée seulement après l'approbation de Maxime (jamais automatique) ; à vérifier dans le salon du Hall of Fame.
2. **Rôle « Champion de saison »** : rôle cosmétique sans permission, attribué au champion ; à vérifier dans Discord.
3. **Premier palmarès réel** : S1 2026-2027, clôture le 31 mars 2027 ; aucun palmarès pour S3 · 2026. « Choisir certains événements » est retiré du périmètre (décision du 29/11).

**Limites** : pas de test réel d'un badge affiché dans Discord, pas de preuve d'un achat ou d'un équipement cosmétique réel en Production.

---

## C078 — Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours

**Exigence** (cahier §27 B, ligne C078) : message public à boutons ✅/❌ mis à jour, un fil par preuve, votants actifs depuis au moins trois jours, ni auto-vote ni double vote, vote modifiable jusqu'à l'échéance, quorum d’un votant distinct de l’auteur (décision du 03/12/2026), majorité stricte, égalité = refus.

**Verdict : couvert de bout en bout** par :

- `src/lib/tower-discord-votes.integration.test.ts`, deux tests ajoutés :
  - `C078 — un votant distinct de l'auteur valide la preuve et ne crédite l'étage qu'une fois` : un votant distinct (✅), clôture à 24 h, `settleTowerChallenge` → `APPROVED`, un seul étage crédité, second règlement en rejeu sans double crédit.
  - `C078 — quatre votants à égalité : preuve refusée, aucun étage crédité` : 2 ✅ / 2 ❌, quorum atteint, `REJECTED`, aucun étage.
  - Tests existants du même fichier : votant de moins de 3 jours refusé (même interrupteur éteint), auto-vote refusé, vote modifiable jusqu'à l'échéance, vote fermé après 24 h, un seul fil par preuve à la soumission (rejeu sans doublon).
- `src/lib/tower-challenges.integration.test.ts` : quorum d’un vote distinct de l’auteur, majorité, égalité après quorum (4 votants, 2/2 → refus), prolongation unique de 24 h sans votant, resoumission, votes tardifs et doublons.
- `src/lib/tower-challenge-vote-messages.test.ts` : message public avec boutons `✅ Valider` / `❌ Refuser`, nombre de votants sans détail du sens, ni auteur ni participants d'équipe dans le compteur, `allowedMentions: { parse: [] }`.
- `src/lib/tower-vote-eligibility.test.ts` : seuil exact de trois jours, compte inactif refusé, interrupteur strictement `true`.

**Ce que la preuve établit** : le parcours complet dépôt → fil → votes de plusieurs comptes → clôture → crédit (ou refus) est exécuté sur PostgreSQL avec des utilisateurs distincts ; les boutons et le compteur sont vérifiés sur le message produit.

**Limites** : aucun clic réel sur les boutons Discord, aucun fil Discord réel ; le vote et le message sont simulés côté transport. `TOWER_DISCORD_VOTES_ENABLED` est allumé en Production depuis le 25/11, mais l'essai réel reste à consigner.

**Écart de documentation constaté (non corrigé)** : le cahier §27.1 B demande des votants « présents depuis 7 jours au moins », alors que la ligne C078 de `CAHIER_FINAL.md` et le code appliquent **3 jours** (audit du 23/11/2026, constat 1.3). Le test fige les 3 jours du code et de la ligne C078. Gravité : faible (contradiction documentaire), mais elle doit être tranchée avant de déclarer C078 vérifiée en réel.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-discord-votes.integration.test.ts src/lib/tower-challenges.integration.test.ts --maxWorkers=1
```

---

## C079 — Validation automatique Steam, repli sur le vote, « Signaler un doute »

**Exigence** (cahier §27 C, ligne C079) : défis mesurables Steam validés automatiquement par un cron protégé ; profil privé = repli sur le vote ; bouton « Signaler un doute » pour les membres éligibles ; MP au joueur à la validation ; aucune IA.

**Verdict : couvert de bout en bout** par `src/lib/tower-steam-measure.integration.test.ts` (cinq tests, trois utilisateurs distincts, API Steam simulée par `getGamePlaytimeMinutes`) :

- pas de validation sans objectif atteint, puis objectif atteint → fenêtre de doute, message public mis en file ;
- plafond de 2 h de temps de jeu compté par jour : un jeu laissé ouvert n'atteint pas un objectif de 5 h ;
- profil Steam privé → `PRIVATE`, repli sur le vote, plus aucune lecture Steam ensuite ;
- crédit des étages et MP en file seulement après la fenêtre de doute ; aucun crédit avant ;
- « Signaler un doute » : auto-signalement refusé, votant de moins de 3 jours refusé, message inconnu refusé, signalement unique, bascule en vote sans crédit, aucun crédit après la bascule.

**Compléments** : `src/lib/tower-steam-measure-rules.test.ts` (plafond, jours civils Europe/Paris, objectif > 240 min jamais validé automatiquement) et `src/app/api/cron/tower-steam-autovalidate/route.test.ts` (503 sans secret, 401 avec un mauvais secret, blocage Preview, OFF par défaut, 202 avec échéance bornée).

**Ce que la preuve établit** : le parcours complet mesure → doute → crédit ou repli vote, avec plusieurs comptes et un cron protégé, sans IA.

**Limites** : l'API Steam est simulée (aucun appel réseau réel), le cron n'est pas déclenché réellement, un vrai profil Steam privé n'est pas testé, et `TOWER_STEAM_AUTOVALIDATE_ENABLED` est éteint en Production.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tower-steam-measure.integration.test.ts src/app/api/cron/tower-steam-autovalidate/route.test.ts --maxWorkers=1
```

---

## C030 — Créer, découvrir, rejoindre et recruter dans une équipe

**Exigence** (ligne C030) : un membre crée une équipe, les autres la découvrent, postulent ou la rejoignent, et un recruteur peut accepter une candidature sans contourner la capacité ni l'isolation des communautés.

**Verdict : couvert de bout en bout**, en complément du parcours capitaine/candidat déjà fusionné par #623 :

- `src/lib/team-applications.integration.test.ts`, test `C030 — un recruteur accepte la candidature, un autre joueur rejoint et un étranger est refusé` (cinq utilisateurs distincts : capitaine, recruteur, candidate, joueur direct, membre d'une autre communauté) :
  - le capitaine nomme un recruteur, qui voit la candidature et l'accepte ;
  - un autre membre actif rejoint directement l'équipe ;
  - un membre d'une autre communauté ne peut pas rejoindre cette équipe ;
  - la fiche relue par le joueur qui a rejoint liste les quatre membres actifs et le bon compte.

**Ce que la preuve établit** : les deux chemins d'entrée (candidature acceptée par un recruteur, rejoindre directement) et le refus d'un membre hors communauté sont exécutés sur PostgreSQL avec des comptes distincts.

**Limites** : aucun clic sur l'interface web, aucun message Discord réel ; la capacité est portée à 5 dans le scénario pour loger les cinq rôles, sans modifier le code produit.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/team-applications.integration.test.ts --maxWorkers=1
```

---

## C031 — Fiche d'équipe complète

**Exigence** (ligne C031) : la fiche d'une équipe expose son nom, sa description, son capitaine, ses membres, son jeu, ses critères de recrutement, son identité visuelle et ses rendez-vous, y compris pour un autre membre que le capitaine.

**Verdict : couvert de bout en bout**, en complément de #623 :

- `src/lib/team-applications.integration.test.ts`, test `C031 — la fiche complète expose identité, critères, membres actifs et rendez-vous à un autre membre` :
  - identité (couleur et emblème) et critères enregistrés par le capitaine, puis relus par une membre ;
  - membres actifs uniquement : un joueur qui a quitté l'équipe disparaît de la fiche ;
  - jeu, capitaine et description présents ;
  - une soirée à venir liée à l'équipe et visible par la membre invitée apparaît comme rendez-vous.

**Ce que la preuve établit** : la fiche lue par un autre membre contient toutes les rubriques attendues et n'expose pas un ancien membre ; la lecture passe par le vrai service et les vraies relations PostgreSQL.

**Limites** : la carte n'est pas ouverte dans un navigateur ; le rendu visuel exact (mise en page, responsive) n'est pas vérifié ici.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/team-applications.integration.test.ts --maxWorkers=1
```

---

## C077 — Recruteurs, relances, expiration, plafond et invités de tournoi

**Exigence** (ligne C077) : au plus deux recruteurs par équipe, décision des candidatures par le capitaine ou un recruteur, relance à 48 h, expiration à 7 jours, plafond de huit membres et invités de tournoi sans quitter leur équipe.

**Verdict : couvert de bout en bout** par `src/lib/team-recruiters.integration.test.ts`, test `C077 — parcours complet : 2 recruteurs, relance 48 h, expiration 7 j, plafond 8 et invité de tournoi` :

- deux recruteurs nommés, le troisième refusé ;
- une candidate acceptée par un recruteur ;
- un joueur d'une autre équipe invité au tournoi, qui accepte sans changer d'équipe ;
- l'équipe remplie à huit membres, puis une candidature restée en attente que l'acceptation refuse pour capacité (`full`) ;
- relance unique à 48 h envoyée au capitaine et aux deux recruteurs, puis expiration à 7 jours.

**Ce que la preuve établit** : le cycle complet des rôles de recrutement, des délais et du plafond est enchaîné dans un même scénario multi-utilisateurs, avec les notifications en file.

**Limites** : le cron réel n'est pas déclenché (le cycle est appelé directement avec des dates avancées), les MP Discord ne partent pas réellement et le tournoi n'est pas joué.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/team-recruiters.integration.test.ts --maxWorkers=1
```

---

## C083 — Projets à organisateur : date de fin, candidatures, clôture et archivage

**Exigence** (ligne C083) : un organisateur crée un projet avec une date de fin, reçoit des candidatures, accepte ou refuse chaque candidat, puis clôture le projet ; l'archivage intervient sept jours après la clôture et les autres communautés n'y ont pas accès.

**Verdict : couvert de bout en bout** par `src/lib/projects.integration.test.ts`, test `C083 — projet daté : deux candidats, décision de l'organisateur, isolation, clôture puis archivage` :

- date de fin future et deux candidatures distinctes ;
- une acceptation et un refus par l'organisateur ;
- le participant accepté voit le projet, le refusé garde une trace `DECLINED`, un membre d'une autre communauté ne voit ni ne rejoint le projet ;
- clôture par l'organisateur, puis plus aucune candidature ;
- archivage par le cycle de vie après le délai de sept jours, avec `archivedAt` renseigné.

**Ce que la preuve établit** : le parcours complet organisateur/candidats et le cycle de vie sont exécutés sur PostgreSQL, avec l'isolation de communauté et l'archivage.

**Limites** : le cycle est avancé par des dates injectées, pas par un cron réel ; aucun fil Discord de projet n'est créé ni archivé dans ce scénario.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/projects.integration.test.ts --maxWorkers=1
```

---

## C084 — Défis entre équipes et « Intéressé » sur une session immédiate

**Exigence** (ligne C084) : deux capitaines s'envoient un défi, l'adversaire l'accepte, le résultat n'est compté qu'après confirmation par les deux côtés, l'historique est lisible ; « Intéressé » permet à plusieurs joueurs de se signaler et disparaît quand l'un rejoint.

**Verdict : couvert de bout en bout** par `src/lib/team-rivalries.integration.test.ts`, test `C084 — défi confirmé par les deux capitaines, puis trois intéressés dont un rejoint` :

- proposition d'un capitaine, acceptation par le capitaine adverse ;
- résultat déclaré par A puis confirmé par B, statut `COMPLETED`, bilan identique des deux côtés (une victoire / une défaite) et historique consultable par l'adversaire ;
- trois joueurs marquent leur intérêt sur une session immédiate, la liste en montre trois ;
- l'un rejoint la session, son intérêt est effacé et les deux autres restent intéressés.

**Ce que la preuve établit** : la double confirmation et le compteur de bilan, puis le parcours multi-utilisateurs de l'intérêt, sont exécutés avec de vraies écritures.

**Limites** : « rejoindre » est appelé au niveau service, sans bouton Discord ni navigateur ; le défi n'est pas joué réellement.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/team-rivalries.integration.test.ts --maxWorkers=1
```

---

## C057 — Confidentialité des preuves, tickets et journaux de modération

**Exigence** (ligne C057) : une preuve déposée n'est visible que par son auteur et le staff ; un ticket de signalement part uniquement vers la file staff ; les journaux de modération ne sont pas exposés aux membres ordinaires.

**Verdict : couvert de bout en bout pour le périmètre automatisable** par `src/lib/moderation-confidentiality.integration.test.ts` (auteur, témoin, staff ADMIN, membre d'une autre communauté) :

- l'auteur retrouve sa tentative, un autre membre ne voit aucune tentative et la file staff lui est refusée ;
- le staff reçoit la file avec le texte de la preuve, un membre d'une autre communauté n'obtient jamais la file staff ;
- un signalement est enregistré, puis son ticket est enfilé vers le seul emplacement `ADMIN` et résolu vers le salon staff, sans contenu du message dans la charge utile.

**Ce que la preuve établit** : les deux lectures sensibles (preuve, ticket) sont filtrées par le service réel et par la portée de communauté ; la destination staff est vérifiée sur la livraison et sur la résolution.

**Limites** : les salons Discord sont simulés, aucun message réel n'est lu ni publié ; la politique de publication volontaire des preuves reste couverte par les tests unitaires d'annonces, pas par un consentement réel.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/moderation-confidentiality.integration.test.ts --maxWorkers=1
```

---

## C088 — Signalement par plusieurs membres, ticket privé, aucune sanction

**Exigence** (ligne C088) : plusieurs membres peuvent signaler un même message ; chaque signalement produit un ticket privé pour le staff, sans publication publique ni sanction automatique.

**Verdict : couvert de bout en bout** par `src/lib/discord-report-command.integration.test.ts`, test `C088 — deux membres signalent le même message : deux tickets staff privés, aucune sanction` :

- deux reporters distincts signalent le même message et obtiennent deux enregistrements ;
- deux tickets sont enfilés, chacun vers un emplacement `ADMIN` et résolus vers le salon staff ;
- la charge utile ne contient pas le texte du message ;
- aucun signalement n'est clôturé ni sanctionné automatiquement.

**Ce que la preuve établit** : la multiplicité des témoins ne crée ni doublon par membre ni fuite publique, et la destination staff est vérifiée bout en bout.

**Limites** : aucun clic sur la commande Discord, aucun message Discord réel ; la sanction humaine reste hors du périmètre automatisé.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/discord-report-command.integration.test.ts --maxWorkers=1
```

---

## D14 — Journalisation d'un signalement sans action de modération

**Exigence** (ligne D14) : un signalement est journalisé avec son contexte (salon, message, auteur, signaleur, extrait) et ne déclenche aucune action de sanction ; la table ne porte pas de colonne d'action.

**Verdict : couvert de bout en bout** par `src/lib/discord-report-command.integration.test.ts`, test `D14 — le signalement est journalisé avec son contexte, sans action de sanction` :

- la ligne conserve le salon, le message, l'auteur, le signaleur, l'extrait et le nombre de pièces jointes ;
- le ticket est enfilé vers la file `ADMIN` avec seulement l'identifiant du signalement ;
- aucune colonne `action`, `sanction`, `ban`, `mute` ou `kick` n'existe dans `ModerationReport`.

**Ce que la preuve établit** : le journal est complet pour le staff et le schéma interdit structurellement une sanction automatique dans cette table.

**Limites** : la décision humaine et son éventuelle sanction ne sont pas simulées ; le test vérifie l'absence de mécanisme, pas l'absence d'usage d'un autre outil externe.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/discord-report-command.integration.test.ts --maxWorkers=1
```

---

## C037 — « Qui joue ce soir ? », recherche par jeu et profils publics

**Exigence** (ligne C037) : un membre voit qui joue ce soir par jeu, peut chercher une partie par jeu, et un autre membre ne découvre que ce à quoi il a accès.

**Verdict : couvert en partie** par `src/lib/tonight.integration.test.ts`, test `C037 — trois membres : disponibilités par jeu, recherche par jeu, et soirée d'un autre invisible sans invitation` :

- trois membres (alice, bob, carol) déclarent leur disponibilité ; le tableau relu par alice regroupe Valheim (alice, bob) et Among Us (bob, carol), et `myGames` ne contient que ses propres jeux ;
- `listPlayerClassifieds` avec `gameId` ne renvoie que les annonces de ce jeu, avec leur auteur ;
- la soirée créée par carol n'apparaît pas chez alice tant qu'aucune invitation `ACTIVE` n'existe, puis apparaît une fois l'invitation posée ; aucune soirée d'un autre n'est exposée.

**Compléments** : `player-matching.integration.test.ts` (C038, profils publics compatibles) et `team-applications.integration.test.ts` (C030/C031, découverte d'équipe et recrutement).

**Limites** : le rendu réel de `/ce-soir` et les clics ne sont pas exécutés ; l'interrupteur `WHO_PLAYS_TONIGHT_ENABLED` est simulé par le test et reste éteint en Production.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/tonight.integration.test.ts --maxWorkers=1
```

---

## C038 — Proposition de partenaires compatibles

**Exigence** (ligne C038) : l'application propose des partenaires compatibles à partir des jeux, langues, plateformes et habitudes déclarés.

**Verdict : couvert de bout en bout** par `src/lib/player-matching.integration.test.ts`, test `C038 — deux membres compatibles se proposent mutuellement, un troisième sans point commun n'apparaît jamais` :

- deux membres aux profils proches se proposent mutuellement, avec les mêmes raisons des deux côtés ;
- un troisième membre sans point commun et un membre d'une autre communauté ne sont jamais proposés ;
- un identifiant transmis par erreur (soi-même) est écarté.

**Limites** : la liste n'est pas rendue dans un navigateur ; l'interrupteur `PLAYER_MATCHING_ENABLED` reste éteint en Production.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/player-matching.integration.test.ts --maxWorkers=1
```

---

## C040 — Profil complet relu par un autre membre

**Exigence** (ligne C040) : le profil expose jeux, plateformes, niveaux par jeu, disponibilités, préférences, tier list et historique.

**Verdict : couvert de bout en bout côté données** par `src/lib/profile-c040.integration.test.ts` (nouveau), test `C040 — bibliothèque, plateformes, niveaux, dispos, préférences, tier list et historique sont relus par un autre membre` :

- bibliothèque : seuls les jeux possédés apparaissent, triés par nom ;
- plateformes et équipement (Windows/Switch, manette, micro) et préférences (langue, habitudes, ambiance) relus sur le compte ;
- niveaux par jeu lus par un membre de la même communauté, jamais par un membre d'une autre ;
- deux créneaux hebdomadaires, une tier list S/D et une présence à une soirée passée sont retrouvés ;
- profil masqué : la fiche et les niveaux disparaissent, sans distinguer « masqué » d'« inconnu ».

**Limites** : les onglets `/potes/[id]` ne sont pas ouverts dans un navigateur ; l'interrupteur `GAME_PLATFORMS_ENABLED` reste éteint en Production.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/profile-c040.integration.test.ts --maxWorkers=1
```

---

## C087 — Niveau par jeu et matchmaking

**Exigence** (ligne C087) : le niveau déclaré par jeu sert le matchmaking (annonces, équilibrage) sans exposer un profil masqué.

**Verdict : couvert de bout en bout** par `src/lib/game-levels-matchmaking.integration.test.ts` :

- test existant : un tournoi à 4 joueurs est apparié plus fort/plus faible selon le niveau du jeu du tournoi ;
- test `C087 — annonces de plusieurs joueurs : niveau exposé, filtre minimum appliqué, profil masqué jamais compté` : trois annonces distinctes portent leur niveau déclaré (ou `null`), le filtre minimum écarte un joueur sans niveau, et un profil masqué n'expose plus son niveau tout en gardant son annonce.

**Limites** : formulaire réel d'annonce et sélecteur de niveau non exercés ; `GAME_LEVELS_ENABLED` et `GAME_LEVELS_MATCHMAKING_ENABLED` restent éteints en Production.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/game-levels-matchmaking.integration.test.ts --maxWorkers=1
```

---

## C128 — Potes : demande d'ami, fiche complète et soirées d'un non-ami

**Exigence** (ligne C128) : demande d'ami à accepter, recherche par pseudo, et pour un non-ami seulement l'information « soirée publique (rejoindre) » ou « privée (sur invitation) ».

**Verdict : couvert de bout en bout** par `src/lib/friends.integration.test.ts`, test `C128 — parcours complet entre trois membres : recherche, demande, acceptation, fiche complète, et non-ami limité aux soirées publiques` :

- la recherche par pseudo renvoie le membre avec la relation `none`, puis la demande part de ce résultat ;
- le destinataire accepte ; la relation devient `friend` des deux côtés et la fiche est complète pour l'ami ;
- un troisième membre non ami voit la soirée publique (identifiant et type) et seulement le nombre de soirées privées, sans aucun détail ; il reste `stranger`.

**Compléments** : `friends-actions.limits.integration.test.ts` (limites et refus) et `friends.integration.test.ts` (refus silencieux, annulation, retrait, profils masqués).

**Limites** : clics réels sur `/potes` non exécutés ; `POTES_FRIENDS_ENABLED` reste éteint en Production ; aucune notification n'est envoyée par conception.

**Commande** :

```bash
TEST_DATABASE_URL='postgresql://postgres@127.0.0.1:55439/gamenight_test' \
  npx vitest run src/lib/friends.integration.test.ts src/lib/friends-actions.limits.integration.test.ts --maxWorkers=1
```

---

## Écarts et limites signalés (aucun correctif produit dans cette PR)

1. **C078 — 3 jours contre 7 jours** : contradiction entre `CAHIER_DES_CHARGES.md` §27.1 B (« 7 jours ») et `CAHIER_FINAL.md` / le code (« 3 jours »). Gravité **faible** (documentation), à trancher par Maxime.
2. **C050 — « choisir certains événements »** : retiré du périmètre de la ligne (décision du 29/11), plus aucune mention exigée.
3. **C050 — Hall of Fame et badge de podium** : désormais couverts par le scénario de fin de saison à 6 comptes de [#658](https://github.com/ZeyFro/gamenight/pull/658) ; reste la vérification Discord réelle de l'annonce et du rôle Champion ([#660](https://github.com/ZeyFro/gamenight/pull/660)).
4. **C008 — prestige Discord** : les grades sont calculés et lus, mais aucun test ne prouve l'attribution ou l'affichage réel des rôles de prestige dans Discord. Relève du test réel.

## Hors périmètre

- **C081 et D6** : non traités, conformément à la consigne, tant que #641 n'est pas fusionnée sur `main`.
- Aucune ligne du cahier n'est passée au vert, aucun interrupteur n'est modifié, aucune migration n'est ajoutée, aucune donnée de Production n'est utilisée.
- Les cinq lignes de l'amendement 3 (C037, C038, C040, C087, C128) restent « Codé, éteint » ou « Codé, allumé, non vérifié en réel » dans `CAHIER_FINAL.md` : une preuve automatisée ne remplace pas le test réel.
