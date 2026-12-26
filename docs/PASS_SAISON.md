# Pass de saison : thème et pièces à la main

## Thème automatique
`SEASON_THEME_ENABLED=true` (avec `SEASON_PASS_ENABLED` et la personnalisation du profil). Chaque saison a un nom et deux couleurs :
S1 « Givre », S2 « Floraison », Été « Solstice », S3 « Braise ». Les paliers 10, 20 et 30 donnent un titre, une bannière et un second
titre au nom du thème et de l'année. Aucun cadre, rien en vente. La saison 1 (2026-2027) garde les pièces déjà choisies.

## Ajouter 2 ou 3 pièces à la main
Dans `data/pass-saisons.json`, nom exact de la saison, puis le palier (10, 20 ou 30) et l'identifiant d'une pièce du catalogue
(`src/lib/profile-cosmetics.ts`) :

```json
{ "S2 · 2027": { "10": "banner-season" } }
```

La pièce choisie remplace celle du thème à ce palier. Prends une pièce faite pour le pass (jamais en vente, obtenue seulement au palier).
Pour une pièce neuve, demande-la : il faut l'ajouter au catalogue.
