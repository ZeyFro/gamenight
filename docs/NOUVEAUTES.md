# Fenêtre « Les nouveautés » (V01)

Présente aux membres ce qui change dans l'app, dans le cadre V6. À ne pas confondre avec le bloc « Du nouveau dans la Tour » de l'accueil (`src/lib/home-whats-new.ts`), qui liste l'activité du serveur : seule sa mécanique est réutilisée, avec une clé séparée.

Interrupteur : `WHATS_NEW_WINDOW_ENABLED` (exactement `true`), en plus de `V6_ENABLED` et `NEW_DESIGN_ENABLED`. Éteint : même page qu'avant, aucune lecture. Aucune migration, aucun appel Discord.

## Ajouter une mise à jour
Dans `src/lib/app-updates.ts`, en tête de `APP_UPDATES` :
- `id` unique, jamais réutilisé ;
- `publishedAt` : instant de mise en ligne en UTC, plus récent que tous les autres. Il donne la date affichée (heure de Paris), rouvre la fenêtre une fois et dit qui est nouveau. **À régler sur le jour où les membres voient vraiment la nouveauté** ;
- titre court, une phrase d'introduction, puis des cartes : titre, une phrase, page, icône ;
- `requires` si la fonction a son interrupteur (`cards`, `missions`, `weeklyShop`, `seasonPass`, `ideaBox` ; en ajouter un = une ligne dans `FEATURES`). Éteinte, sa carte n'est pas envoyée au navigateur. Sans carte visible, la mise à jour n'existe pas.

Les cartes « Le pass de saison » (`/pass`, `SEASON_PASS_ENABLED`) et « La boîte à idées » (`/idees`, `IDEA_BOX_ENABLED`) mènent aux pages de #1032 et #1034, à fusionner avant cette fenêtre : sans elles, ces liens donneraient une page introuvable une fois les interrupteurs allumés.

Corriger un texte ne rouvre rien : seul `publishedAt` compte.

## Quand elle s'ouvre
- Seule, une fois par mise à jour, peu après l'arrivée sur une page. Plusieurs mises à jour manquées : une seule ouverture, la plus récente en tête, les autres dessous.
- Jamais pour un compte créé le jour de la mise à jour ou après.
- Jamais par-dessus une autre fenêtre (accueil d'un nouveau membre, ouverture de booster), pendant une saisie, ni sur les pages de mise en route : elle attend la page suivante.
- Croix, Échap, fond, « C'est noté » ou lien d'une carte : elle est marquée vue. Recharger la page sans l'avoir fermée la montre de nouveau.
- À la demande : « Plus » → « Les nouveautés » (pastille tant qu'elle n'est pas lue) et le bloc « Du nouveau dans la Tour » de l'accueil.

## Limites
- « Vue » est gardé dans le navigateur (`gn:app-update-seen-at`), pas dans le compte : elle s'ouvre une fois par appareil, et de nouveau si les données du navigateur sont effacées.
- Navigateur qui refuse le stockage : elle ne s'ouvre jamais seule, « Plus » y mène toujours.
- Une fonction allumée après la lecture apparaît dans la fenêtre sans la rouvrir. Pour l'annoncer, ajouter une mise à jour.
