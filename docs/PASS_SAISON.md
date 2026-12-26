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

10 boosters, 10 fragments, 7 XP, 3 cosmétiques. Quantités validées le 23/12/2026 : 600 XP au total (4 boosters au prix de la boutique) et 30 fragments communs, 150 rares, 200 épiques, soit 3 communes, 3 rares et 1 épique à fabriquer. Liste : `SEASON_PASS_REWARDS`.

Paliers 10, 20 et 30, saison 1 : Compagnon de saison, Confettis, Comète ([COSMETIQUES_GAGNES.md](COSMETIQUES_GAGNES.md)). Aux autres saisons, ces paliers restent **réservés et bloqués** tant que Maxime n'a pas choisi les objets. Boosters et fragments sont bloqués tant que `TCG_ENABLED` est éteint.

## Équilibrage

Hypothèses par semaine :

| Joueur | Missions du jour | Missions de la semaine | Soirées | Étages | Points |
|---|---|---|---|---|---|
| Occasionnel (2 jours de jeu) | 3 | 1 | 0,5 | 1 | **100** |
| Régulier (4 jours) | 8 | 2 | 1 | 3 | **240** |
| Très actif (tous les jours) | 21 | 3 | 2 | 14 | **660** |

**30 points par palier en S1, S2 et S3 (900 au total), 20 l'été (600)** : décision du 23/12/2026. Ce nombre tient compte des missions, qui ne rapportent des points qu'à partir de leur allumage.

| Joueur | Jours pour finir en S1, S2 et S3 | Jours pour finir l'été |
|---|---|---|
| Occasionnel | 63 sur 91 ou 121 | 42 sur 62 |
| Régulier | 27 | 18 |
| Très actif | 10 | 7 |

En S1 avec les missions allumées le 4 janvier, l'occasionnel a déjà environ 190 points de soirées et d'étages : il finit en 50 jours, sur les 87 qui restent.

## Récupération et fin de saison

- Écran : `/pass` (V6), donc ouvert seulement si `SEASON_PASS_ENABLED`, `V6_ENABLED` et `NEW_DESIGN_ENABLED` valent `true`. On récupère un palier ou tous ceux déjà atteints d’un coup. On ne récupère que les paliers de la saison en cours.
- Une seule fois : clé unique de `SeasonPassClaim` (serveur, membre, saison, palier), et une clé unique de plus pour l'XP.
- L'XP n'a ni bonus de série ni boost de carte ; le bonus de booster Discord (+10 %) s'applique comme partout.
- `settleSeasonPasses` (`settlement.ts`) tourne dans le cron `notification-executor`, une heure après la fin de la saison. Il donne les paliers atteints et non récupérés, sans message Discord, et reprend au passage suivant s'il manque de temps.
- Un palier bloqué à la fin (cosmétique non validé, cartes fermées) sera donné plus tard, dès qu'il sera débloqué.
- **Le pass doit avoir été allumé pendant la saison** : une saison finie avant l'allumage ne distribue rien. Un membre parti du serveur ne reçoit rien.

## Thème et pièces à la main

### Thème automatique
`SEASON_THEME_ENABLED=true` (avec `SEASON_PASS_ENABLED` et la personnalisation du profil). Chaque saison a un nom et deux couleurs :
S1 « Givre », S2 « Floraison », Été « Solstice », S3 « Braise ». Les paliers 10, 20 et 30 donnent un titre, une bannière et un second
titre au nom du thème et de l'année. Aucun cadre, rien en vente. La saison 1 (2026-2027) garde les pièces déjà choisies.

### Ajouter 2 ou 3 pièces à la main
Dans `data/pass-saisons.json`, nom exact de la saison, puis le palier (10, 20 ou 30) et l'identifiant d'une pièce du catalogue
(`src/lib/profile-cosmetics.ts`) :

```json
{ "S2 · 2027": { "10": "identifiant-de-ta-piece" } }
```

La pièce choisie remplace celle du thème à ce palier. Prends une pièce faite pour le pass (jamais en vente, obtenue seulement au palier).
Une pièce qui se gagne aussi ailleurs (par exemple en terminant une saison de la Tour) ne donnerait rien à qui l’a déjà.
`identifiant-de-ta-piece` est à remplacer : pour une pièce neuve, demande-la, il faut l’ajouter au catalogue.
