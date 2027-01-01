# Fenêtre « Les nouveautés » (V01)

Présente aux membres ce qui change dans l'app, dans le cadre V6. À ne pas confondre avec le bloc « Du nouveau dans la Tour » de l'accueil (`src/lib/home-whats-new.ts`), qui liste l'activité du serveur : seule sa mécanique est réutilisée, avec une clé séparée.

Interrupteur : `WHATS_NEW_WINDOW_ENABLED` (exactement `true`), en plus de `V6_ENABLED` et `NEW_DESIGN_ENABLED`. Éteint : même page qu'avant, aucune lecture. Aucune migration, aucun appel Discord.

## Ajouter une mise à jour
Dans `src/lib/app-updates.ts`, en tête de `APP_UPDATES` :
- `id` unique, jamais réutilisé ;
- `publishedAt` : instant de mise en ligne en UTC, plus récent que tous les autres (la mise à jour du lancement fait exception : voir « Date du lancement »). Il donne la date affichée (heure de Paris), rouvre la fenêtre une fois et dit qui est nouveau. **À régler sur le jour où les membres voient vraiment la nouveauté** ;
- titre court, une phrase d'introduction, puis des cartes : titre, une phrase, page, icône ;
- `requires` si la fonction a son interrupteur (la liste est `FEATURES` dans le même fichier ; en ajouter un = une ligne). Éteinte, sa carte n'est pas envoyée au navigateur. Sans carte visible, la mise à jour n'existe pas.

Les cartes des échanges, mini-jeux, factions, assistant, trophées, amitié et thèmes mènent à des pages livrées par leurs PR (#1042, #1055, #1047, #1046, #1061, #1062, #1060) : n’allume leur interrupteur qu’après ces fusions.

Les cartes « Le pass de saison » (`/pass`, `SEASON_PASS_ENABLED`) et « La boîte à idées » (`/idees`, `IDEA_BOX_ENABLED`) mènent aux pages de #1032 et #1034, à fusionner avant cette fenêtre : sans elles, ces liens donneraient une page introuvable une fois les interrupteurs allumés.

Corriger un texte ne rouvre rien : seul `publishedAt` compte.

## Date du lancement
La mise à jour du lancement n’a pas de date écrite dans le code : elle vient de la variable `WHATS_NEW_LAUNCH_DATE` (`AAAA-MM-JJ`, le jour où les membres voient vraiment la nouveauté, jour de Paris). Absente ou mal écrite : la mise à jour n’est publiée nulle part (ni fenêtre, ni « Plus », ni annonce). La changer rouvre la fenêtre si la nouvelle date est plus récente que la dernière consultation.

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

## Brouillon de l’annonce Discord (V01, non publié)

Relevé du 29/12/2026, production Vercel : `ASSISTANT_ENABLED`, `DISCORD_FAMILLE_COMMAND_ENABLED`, `FACTION_WAR_ENABLED`, `V6_ENABLED`, `NEW_DESIGN_ENABLED`, `PROFILE_HIGHLIGHTS_ENABLED`, `STEAM_PLAY_XP_ENABLED`, `STEAM_SHARE_PROMPT_ENABLED` et `WHATS_NEW_WINDOW_ENABLED` sont à true pour Production. L'assistant et la Vitrine ont été vus dans le navigateur connecté ; les commandes familles sont attestées dans ETAT.md (28/12), ainsi que le partage Steam. Le correctif Vitrine #1319 est fusionné. Les verrouillages par grade restent applicables. Aucune nouvelle activation ni annonce envoyée.

> **GameNight : les nouveautés de la Tour**
>
> • **Assistant** : écris ce que tu veux faire pour trouver un jeu ou préparer une soirée.
>
> • **Familles** : retrouve ton équipe et ses commandes sur GameNight et Discord, et participe à la guerre des familles.
>
> • **Vitrine** : accède directement à ta bannière, ton aura, tes couleurs, tes titres, tes polices et tes effets.
>
> • **Profil** : affiche ton statut du moment et tes trophées ; débloque des objets selon ton grade.
>
> • **XP Steam** : gagne automatiquement de l’XP en jouant aux jeux éligibles si ton compte Steam est lié et ton activité partagée.
>
> Le site reste accessible à l’adresse https://gamenight-zeyfro.vercel.app. La nouvelle adresse gamenight-tower.com est en préparation, **pas encore ouverte**.

Ne pas publier ce brouillon avant validation du propriétaire. La composition automatique de `/admin/nouveautes` dépend encore des cartes de `src/lib/app-updates.ts`, des interrupteurs et de la date effective du lancement ; aucun changement de code ni de date dans cette PR docs. V01 reste non clôturée.
