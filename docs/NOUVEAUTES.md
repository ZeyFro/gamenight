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

## Brouillon de l’annonce Discord (lancement)

Rien n’est publié. Avec `APP_UPDATE_ANNOUNCE_ENABLED`, la page `/admin/nouveautes` compose elle-même ce message à partir des cartes ci-dessus : seules les lignes des fonctions **allumées** y sont. Voici la version où tout est allumé, à relire et corriger dans `src/lib/app-updates.ts` avant d’annoncer.

> **GameNight fait peau neuve**
>
> Mise à jour du *(date du lancement, ajoutée par le site)*
>
> • **Ton ambiance** : Passe en clair ou en sombre et choisis ta couleur.
>
> • **Cartes et boosters** : Participe aux soirées, ouvre tes boosters et remplis ton album.
>
> • **L’atelier** : Recycle tes doublons pour fabriquer une carte qui te manque.
>
> • **Les missions** : Relève tes objectifs du jour et de la semaine.
>
> • **La boutique de la semaine** : Essaie les objets du moment sur ton profil avant de les acheter.
>
> • **Ton nouveau profil** : Ton grade, tes récompenses et tes soirées au même endroit.
>
> • **Le pass de saison** : Gagne des points et récupère tes récompenses palier par palier.
>
> • **La boîte à idées** : Propose tes idées et soutiens celles des autres.
>
> • **Les échanges de cartes** : Échange un doublon avec un pote, rareté contre rareté.
>
> • **Les mini-jeux** : Réponds au quiz du jour et défie un pote aux cartes.
>
> • **La guerre des factions** : Chaque mois, les familles s’affrontent. Tout ce que tu fais compte.
>
> • **L’assistant** : Écris ce que tu veux faire en une phrase, il prépare tout.
>
> • **La salle des trophées** : Mets tes plus beaux badges en avant et affiche ton statut du moment.
>
> • **Les cartes d’amitié** : Ouvre la fiche d’un ami pour voir votre carte évoluer.
>
> • **Les thèmes** : Change de thème, de barre d’XP et d’animation de victoire.
>
> • **Ton bilan de l’année** : Revois tes soirées et tes jeux de l’année.
>
> Ouvre GameNight : *(adresse ajoutée par le site)*

Version courte, si tu préfères écrire toi-même dans le salon (sans mention) :

> **GameNight fait peau neuve** ✨ Nouveau design, clair ou sombre, à ta couleur. Cartes à collectionner, missions, pass de saison et boutique de la semaine t’attendent. Ouvre l’app et regarde « Les nouveautés » dans « Plus ».
