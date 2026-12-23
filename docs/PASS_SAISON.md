# Pass de saison gratuit (S01)

Un seul pass, gratuit, sans série ni pénalité. Interrupteur `SEASON_PASS_ENABLED`, éteint par défaut. Code : `src/lib/season-pass/`.

## Dates

Celles des saisons Tower (`src/lib/tower-challenge-seasons.ts`, minuit de Paris, fin exclue). **La saison 1 va du 1er décembre 2026 au 31 mars 2027**, pas à partir du 4 janvier (ancienne décision, remplacée le 17/11/2026).

| Saison | Durée |
|---|---|
| S1 · 1er décembre → 31 mars | 121 jours |
| S2 · 1er avril → 30 juin | 91 jours |
| Été · 1er juillet → 31 août | 62 jours |
| S3 · 1er septembre → 30 novembre | 91 jours |

## D'où viennent les points

Rien n'est stocké en double : les points se recalculent, donc ce qui a été enregistré depuis le début de la saison compte, même si le pass est allumé plus tard.

| Action | Points | Donnée existante |
|---|---|---|
| Mission du jour terminée | 10 | `MissionAssignment` DAILY, `completedAt` |
| Mission de la semaine terminée | 30 | `MissionAssignment` WEEKLY, `completedAt` |
| Soirée validée | 40 | `XpEvent` `SESSION_VALIDATED_BONUS` (joueurs confirmés, 2 au moins, 3 par 24 h au plus) |
| Étage gagné | 20 | `TowerChallengeAttempt` (solo) et `TowerChallengeAttemptParticipant` (équipe), `rewardedAt` |

Trois limites :
- **Missions** : aucune mission n'existe tant que `MISSIONS_ENABLED` est éteint. Les jours passés avec les missions éteintes ne donnent aucun point de mission.
- **Soirées du 1er au 20 décembre 2026** : `SESSION_VALIDATED_BONUS` date du 20/12. Avant, la soirée est retrouvée par le gain `PARTICIPATE`, versé au même moment, avec la même règle de 2 joueurs. Une soirée supprimée depuis n'est pas retrouvée.
- **Inscrits tardifs** : un joueur qui rejoint une soirée après sa validation n'a pas ce bonus, donc pas les 40 points.

## Récompenses

10 boosters, 10 fragments, 7 XP, 3 cosmétiques. Quantités **proposées, à valider par Maxime** : 600 XP au total (4 boosters au prix de la boutique) et 30 fragments communs, 150 rares, 200 épiques, soit 3 communes, 3 rares et 1 épique à fabriquer. Liste : `SEASON_PASS_REWARDS`.

Les paliers 10, 20 et 30 sont **réservés et bloqués** tant que les cosmétiques ne sont pas validés. Boosters et fragments sont bloqués tant que `TCG_ENABLED` est éteint.

## Équilibrage

Hypothèses par semaine :

| Joueur | Missions du jour | Missions de la semaine | Soirées | Étages | Points |
|---|---|---|---|---|---|
| Occasionnel (2 jours de jeu) | 3 | 1 | 0,5 | 1 | **100** |
| Régulier (4 jours) | 8 | 2 | 1 | 3 | **240** |
| Très actif (tous les jours) | 21 | 3 | 2 | 14 | **660** |

Avec les règles codées (60 points par palier, 1 800 points) :

| Joueur | Jours pour finir | S1 | S2 et S3 | Été | S1 si les missions s'allument le 4 janvier |
|---|---|---|---|---|---|
| Occasionnel | 126 | palier 28 | palier 21 | palier 14 | palier 23 |
| Régulier | 53 | fini | fini | fini | fini |
| Très actif | 20 | fini | fini | fini | fini |

**Déséquilibre** : l'occasionnel ne finit jamais, et l'été il s'arrête à la moitié, parce que l'objectif est le même pour 62 et 121 jours.

**Proposition, non codée** : environ 10 points par jour de saison, soit **40 points par palier en S1, 30 en S2 et S3, 20 l'été** (1 200, 900 et 600 points).

| Joueur | S1 (121 j) | S2 et S3 (91 j) | Été (62 j) |
|---|---|---|---|
| Occasionnel | 84 jours | 63 jours | 42 jours |
| Régulier | 35 jours | 27 jours | 18 jours |
| Très actif | 13 jours | 10 jours | 7 jours |

L'occasionnel finit alors aux deux tiers de chaque saison. En S1 avec les missions allumées le 4 janvier, il lui faut 71 des 87 jours restants.

**En option** : 300 points comptés par semaine au plus. Le très actif passe à 28, 21 et 14 jours, l'occasionnel et le régulier ne changent pas. Ce plafond limite aussi les soirées validées en série : 3 par jour rapportent 120 points par jour, soit un pass complet en 15 jours.

## Récupération et fin de saison

- `readSeasonPass` et `claimSeasonPassTier` (`service.ts`) : aucun écran ni action serveur ne les appelle encore. On ne récupère que les paliers de la saison en cours.
- Une seule fois : clé unique de `SeasonPassClaim` (serveur, membre, saison, palier), et une clé unique de plus pour l'XP.
- L'XP n'a ni bonus de série ni boost de carte ; le bonus de booster Discord (+10 %) s'applique comme partout.
- `settleSeasonPasses` (`settlement.ts`) tourne dans le cron `notification-executor`, une heure après la fin de la saison. Il donne les paliers atteints et non récupérés, sans message Discord, et reprend au passage suivant s'il manque de temps.
- Un palier bloqué à la fin (cosmétique non validé, cartes fermées) sera donné plus tard, dès qu'il sera débloqué.
- **Le pass doit avoir été allumé pendant la saison** : une saison finie avant l'allumage ne distribue rien. Un membre parti du serveur ne reçoit rien.
