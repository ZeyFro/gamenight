# Suivi : tout vert dans les cahiers

Commencé le 24/12/2026. Tenu par la session principale, sur `claude/tout-reuni` (jamais fusionnée dans `main`). Cible : chaque ligne « prête à passer au vert ». Le vert se donne après l'essai en production par Maxime.

États : `sur main` (codé, essai en production attendu) · `PR` · `en cours` · `à faire` · `hors périmètre`.

## Lots

| Lot | Sujet | État | PR | SHA | Reste à faire |
|---|---|---|---|---|---|
| 1 | Réunion des PR | en cours | #1031 #1030 #1014 #1019 #1032 #1034 #1033 #1035 | voir PR | suite complète, essai navigateur, ajout de chaque lot |
| — | Import des 30 cartes Minecraft | PR | #1036 | 27fd5c30 | à part, en tout dernier |
| 2 | Achat sans carte | en cours | | | branche `claude/boosters-sans-carte` |
| 3 | Cosmétiques gagnés (S01, V07) | à faire | | | après le lot 2 |
| 4 | Rayons par grade (V08) | à faire | | | après le lot 3 |
| 5 | Compléments des cartes (T04, T05) | en cours | | | branche `claude/cartes-complements`, migration 20261224100000 |
| 6 | Ouverture, thèmes, victoires (T07, V06) | à faire | | | après le lot 4 |
| 7 | Bilan annuel (S03) | en cours | | | branche `claude/bilan-annuel` |
| 8 | Guerre des factions (S02) | à faire | | | migration 20261224110000 |
| 9 | Onglet Jeux (J01) | à faire | | | migration 20261224120000 |
| 10 | Assistant (R10) | à faire | | | |
| 11 | Rang et grade sur Discord (E04) | à faire | | | |
| 12 | Partie détectée en vocal (R03) | à faire | | | migration 20261224130000 si besoin |
| 13 | Annonce Discord des nouveautés (V01) | à faire | | | |
| 14 | Hors Vercel et Neon (H04) | en cours | | | branche `claude/h04-hors-vercel` |
| 15 | Lecture seule (H03) | en cours | | | branche `claude/h03-lecture-seule` |
| 16 | Tâches planifiées du serveur (H02) | à faire | | | |
| 17 | app.env, copie, charge, sonde (H01, H03, H05) | à faire | | | |
| 18 | Guide du jour J | à faire | | | |
| 21 | Oubli : salle des trophées et statut du moment (V05) | à faire | | | migration 20261224140000 si besoin |
| 22 | Oubli : carte d'amitié et cosmétiques en duo (R09) | à faire | | | |
| 23 | Menu et documentation communs aux lots | à faire | | | en dernier |
| 19 | Tests complets | à faire | | | |
| 20 | Bilan final | à faire | | | |

## Cahier REATSU et cartes : état constaté dans le code

| Lignes | Constat le 24/12/2026 |
|---|---|
| E01, E02, E03, E05, V09 | sur main |
| R01, R02, R04, R05, R06, R07, R08, R11 | sur main |
| R09 | partiel : pourcentage et jeux communs seulement (lot 22) |
| E04, R03, R10 | absents (lots 11, 12, 10) |
| T02, T06 | sur main |
| T04, T05 | partiels (lots 2 et 5) |
| T07 | sur main, à enrichir (lot 6) |
| T08 | #1019 |
| T01, T03, T09, cartes Sommet, J02 | hors périmètre |
| V01 | #1033, annonce au lot 13 |
| V02 | sur main, écran #1034 |
| V03, V04 | sur main |
| V05 | partiel : effets, polices et couleurs faits ; ni salle des trophées ni statut du moment (lot 21). Cadres et bannières animées écartés par décision |
| V06 | partiel : couleur d'accent et clair/sombre faits (lot 6) |
| V07, V08 | absents (lots 3 et 4) |
| S01 | sur main, écran #1032, cosmétiques au lot 3 |
| S02, S03, J01 | absents (lots 8, 7, 9) |
| H01 à H05 | lots 14 à 18 |
