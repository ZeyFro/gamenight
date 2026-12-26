# Cosmétiques gagnés : Tour (V07) et pass de la saison 1 (S01)

Rien ici ne se vend : ni boutique permanente, ni boutique de la semaine, et le serveur refuse un achat ou un équipement forcé. Aucun cadre, aucune bannière, aucun avantage de jeu.

Raretés choisies par Maxime (25/12) : **Comète** et **Dernière marche** sont Mythiques, **Confettis** est Légendaire. Elles ne changent que la couleur et le libellé affichés : rien ne devient achetable.

## La Tour, un objet tous les 10 étages

| Étage | Objet | Type | État |
|---|---|---|---|
| 10 | Étages de la Tour (et le titre Grimpeur) | thème de carte | existait |
| 20 | Lucioles | aura | existait |
| 30 | Flammes de Ranker | effet | existait |
| 40 | **Pierre gravée** (`name-engraved`) | couleur du pseudo | nouveau |
| 50 | Étincelles | couleur du pseudo | existait |
| 60 | **Salle des coffres** (`card-vault`) | thème de carte | nouveau |
| 70 | **Ascenseur** (`entrance-lift`) | effet d'entrée | nouveau |
| 80 | **Vent d'altitude** (`fx-wind`) | effet | nouveau |
| 90 | **Dernière marche** (`aura-derniere-marche`) | aura | nouveau |
| 100 | Violet Irrégulier (par le rang Irrégulier) | couleur du pseudo | existait |

**Étages qui comptent** : le total gagné depuis toujours sur CE serveur (`TowerChallengeProgress.floorsClimbed`). Une nouvelle saison ne le remet pas à zéro. Un objet gagné reste acquis.

**Attribution** (`src/lib/tower-cosmetics.ts`) : à chaque passage du cron `notification-executor`, donc sans action du joueur, étages déjà atteints compris ; et à l'ouverture de la boutique ou de la personnalisation. Une seule fois par joueur, serveur et objet (clé unique de `ProfileEntitlement`). Ni message Discord, ni notification, ni XP. Un droit révoqué par un administrateur n'est pas rendu. Un membre parti ne reçoit rien.

Le premier passage donne aussi les anciens objets d'étage et de rang à ceux qui n'avaient jamais ouvert la personnalisation.

## Le pass, saison 1

Palier 10 : Compagnon de saison (aura). Palier 20 : Confettis (effet). Palier 30 : Comète (aura). Ces trois objets n'existaient pas : ils ont été créés ici, donc jamais vendus.

- Liste par saison : `SEASON_PASS_COSMETICS` (`src/lib/season-pass/rules.ts`). Les autres saisons gardent une place « Bientôt ». Ajouter une saison = une ligne, plus les objets au catalogue.
- Après la saison 1, ils ne sont plus annoncés à qui ne les a pas ; les paliers atteints et oubliés sont donnés automatiquement.

## Interrupteurs

| Variable | Effet éteint |
|---|---|
| `TOWER_COSMETICS_ENABLED` (nouveau, éteint par défaut) | les cinq nouvelles pièces ne sont ni données ni annoncées ; celles déjà gagnées restent portables |
| `SEASON_PASS_ENABLED` | les trois objets du pass ne sont ni donnés ni annoncés |
| `PROFILE_CUSTOMIZATION_ENABLED` | rien n'est donné ; les paliers 10, 20 et 30 affichent « Bientôt » |

`PROFILE_CUSTOMIZATION_ENABLED` et la V6 sont déjà allumés en Production : ils ne suffisaient pas à garantir « éteint = comme avant », d'où le nouvel interrupteur. L'attribution automatique demande aussi `TOWER_CHALLENGES_ENABLED` et `NOTIFICATION_EXECUTOR_ENABLED`.

## Dessin

SVG et CSS seuls, sans image. « Réduire les animations » ou la préférence du spectateur : le dessin reste, immobile ; l'ascenseur ne joue pas ses portes.
