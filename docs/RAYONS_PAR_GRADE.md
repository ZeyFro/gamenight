# Rayons par grade (V08)

Chaque grade d'XP ouvre un rayon de boutique de plus. Interrupteur `GRADE_SHELVES_ENABLED`, **éteint par défaut** (`"true"` exactement l'allume). Éteint : boutique inchangée. Aucune migration.

| Grade | Niveau | XP à vie | Rayon ouvert (achat) |
|---|---|---|---|
| Bronze | 1 | 0 | Titres |
| Argent | 4 | 450 | Couleurs du pseudo |
| Or | 10 | 4 050 | Auras |
| Platine | 20 | 18 050 | Polices |
| Diamant | 35 | 57 800 | Effets et effets d'entrée |
| Légende | 60 | 174 050 | Thèmes de carte |

- La table est dans `src/lib/shop/grade-shelves.ts` (`SHELF_GRADES`) : la changer suffit, sans migration.
- Le grade est celui affiché partout : niveau à vie **sur ce serveur** (`CommunityMemberStats.xpLifetime`), qui ne baisse jamais.
- Seul l'**achat** est fermé, côté serveur, avant tout débit : boutique permanente (`buyShopItem`) et boutique de la semaine (`purchaseShopOffer`).
- Ce qui est déjà acheté, gagné ou attribué reste à soi et se porte. Les pièces à gagner (Tour, pass, tournois…) ne dépendent pas du grade.
- Booster et carte de la semaine : hors rayons.
- Écran V6 : cadenas sur l'onglet fermé, grade requis sur les vignettes, l'essayage reste libre. L'ancienne boutique (V5) refuse l'achat avec un message, sans cadenas.

## Interrupteur

```
GRADE_SHELVES_ENABLED=""
```
