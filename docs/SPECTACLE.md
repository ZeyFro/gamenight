# Le spectacle (cahier T07 et V06)

Deux interrupteurs, **éteints par défaut** (valeur exacte `true`). Éteints, le site est identique à avant. Aucune migration.

## `BOOSTER_SPECTACLE_ENABLED` (T07)

L'ouverture existante ne change pas : une seule animation par booster, plus longue quand la meilleure carte est rare, toujours passable
(bouton « Passer », touche Échap), directe si les animations sont réduites. L'interrupteur ajoute :

- un acte réservé à la carte Sommet (5,6 s), entre le suspense et la révélation, sans aucune carte dans la page : nuit sur une montagne en relief
  calculée dans le navigateur (aucune image), aurore, aube qui descend sur la neige, neige qui tombe, cime qui s'embrase, éclair ;
  la montagne reste ensuite derrière les cartes. Relief calculé à la première ouverture puis gardé, quelle que soit la rareté pour que l'attente ne trahisse rien (`opening/terrain.ts`), décor dans `opening/summit.ts` ;
- une case « Animation » à côté de « Sons » et « Secousses » : décochée, l'éventail est posé directement, sans son. Gardée sur l'appareil.

Les chances de tirage ne changent pas : l'animation ne fait que montrer des cartes déjà acquises.

## `APP_THEMES_ENABLED` (V06, exige `NEW_DESIGN_ENABLED`)

Une carte « Thèmes et célébrations » sur `/apparence`. Tout est gratuit, gardé sur l'appareil (cookie `gn_style`), jamais en base. Un pack apporte sa couleur ; revenir à « Classique » rend celle d’avant.

- Packs : Océan, Grenat, Sapin (fonds, bordures, textes, couleur proposée), en clair et en sombre. La couleur libre reste modifiable.
- Barre d'XP : Zénith, Rayures, Paliers. Visible seulement avec la V6 (barre de niveau du profil) ; l'ancienne jauge ronde ne prend que la teinte Zénith.
- Victoire : Confettis, Feux d'artifice, Pluie d'étoiles, Aucune, avec « Essayer ». Animations réduites : rien ne bouge. Sons : réglage existant.
  « Feux d'artifice » (`src/lib/fireworks.ts`) : fusées qui montent avec leur traînée, gerbes qui retombent, sur un voile de nuit de 6 s au plus qui laisse passer les clics.
  Le choix vaut aussi pour la pluie du podium de `/classement` (« Confettis » garde la pluie d'origine).

Contrastes mesurés par `src/lib/app-style.test.ts` à partir de `src/app/app-themes.css` : texte à 4,5:1 au moins sur les trois fonds.

## Ligne à ajouter par Maxime dans `.env.example`

```
BOOSTER_SPECTACLE_ENABLED=""
APP_THEMES_ENABLED=""
```
