# Compléments des cartes : calendrier, jauge, garantie (T04 / T05)

Écrans V6 seulement. Aucune migration.

## Interrupteurs (éteints par défaut, exactement `true` pour allumer, avec `TCG_ENABLED`)

- `CARD_EXTRAS_ENABLED` : page `/cartes/calendrier` (onglet « À venir ») et jauge de recyclage dans l'atelier.
- `CARD_PITY_ENABLED` : compteur de garantie sous les boosters. Affichage seulement.

## Calendrier des sorties

Liste écrite à la main dans `src/lib/tcg/release-calendar.ts`, au départ les 26 jeux du cahier (T01). Sans date fixée par Maxime : « Bientôt ». Un jeu disparaît de la liste dès qu'il a des cartes au catalogue ; une date dépassée sans cartes redevient « Bientôt ».

## Jauge de recyclage

Elle remplace la ligne de fragments. Par rareté : fragments vers la prochaine fabrication, fabrications déjà prêtes, valeur des doublons libres (`craftProgress`).

## Garantie : règle PROPOSÉE, non codée dans le tirage

Le compteur (`readPity`) compte, depuis `BoosterOpening`, les boosters ouverts depuis la dernière Légendaire, Mythique ou Sommet. Le tirage ne le lit pas : les chances sont celles de `BOOSTER_RARITY_WEIGHTS`, allumé ou non.

**Règle à valider** : après 29 boosters de suite sans Légendaire ou mieux, si le 30e n'en contient pas non plus, sa dernière carte devient une Légendaire tirée au hasard. Jamais une Mythique ni une Sommet. Tout booster qui contient une Légendaire ou mieux remet le compteur à zéro. Compteur par joueur et par serveur, sans fin de validité, identique pour les boosters gratuits et achetés en XP.

Simulation : 1 000 000 de boosters, vrai `drawBooster`, une carte par rareté au catalogue, générateur à graine fixe.

| Garantie au | Cartes Légendaire ou mieux | Boosters qui en contiennent | Attente moyenne | Pire attente | Boosters forcés |
|---|---|---|---|---|---|
| aucune (aujourd'hui) | 2,29 % | 10,95 % | 9,1 | 105 | 0 % |
| 20e | 2,53 % | 12,15 % | 8,2 | 20 | 1,19 % |
| 25e | 2,42 % | 11,59 % | 8,6 | 25 | 0,64 % |
| **30e (proposé)** | **2,36 %** | **11,30 %** | **8,9** | **30** | **0,34 %** |
| 40e | 2,32 % | 11,06 % | 9,0 | 40 | 0,11 % |

Le 30e supprime les longues malchances (environ 3 attentes sur 100) presque sans changer l'économie. Si la règle est validée, elle s'applique dans `openBooster`, sous le verrou du membre, et le texte de l'écran doit alors changer.
