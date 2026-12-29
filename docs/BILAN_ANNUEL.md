# Bilan de l'année (S03)

Page `/bilan` (année proposée) et `/bilan/<année>` : le bilan du joueur connecté, et celui du serveur avec `?vue=serveur`. Il se parcourt carte par carte au doigt, au clavier (flèches, Début, Fin) ou aux boutons. Le récap du mois (`/recap/<année>/<mois>`) et les redirections de `/recap` ne changent pas.

## Interrupteur

`YEAR_RECAP_ENABLED=true` (valeur exacte), éteint par défaut, et `V6_ENABLED` avec `NEW_DESIGN_ENABLED`. Sinon l'écran « introuvable » s'affiche et aucun bilan n'est lu ; même écran pour une année hors de la liste ou mal écrite. Il est servi en **HTTP 200**, pas 404 : l'écran de chargement du site part avant la réponse de la page. Un contrôle automatique doit donc regarder le contenu, pas le code. **Aucune écriture ni envoi Discord lors de la lecture** : le bilan est calculé à l'ouverture ; l'archive A68 est alimentée uniquement par la purge réelle. Retour arrière : éteindre l'interrupteur.

## Ce qui est compté

Année civile à l'heure de Paris. L'année proposée est l'année en cours, sauf en janvier où c'est celle qui vient de finir. Les années vont de la première activité du serveur à aujourd'hui.

| Carte | Source |
|---|---|
| Soirées, jeux, compagnons | soirées terminées (`Session` `DONE`), joueurs = gain `PARTICIPATE`, corrigé par la présence saisie (`SessionAttendance`) |
| Tour | défis validés dans l'année, seul ou en équipe ; un défi d'équipe compte une fois pour le serveur, mais chacun gagne ses étages |
| Grade | année en cours : niveau actuel ; année passée : dernier passage de niveau connu (`LevelUpEvent`), carte absente s'il n'y en a aucun |
| Badges, cartes, boosters | date d'obtention (`UserBadge`, première entrée dans `CardInventory`, `BoosterOpening`) ; seulement des cartes possédées |
| Moments forts | première soirée, mois le plus rempli, plus grande tablée, victoires, tournois gagnés, superlatifs, podiums de saison |

Un superlatif va dans l'année de sa soirée, pas dans celle de la fin du vote (date du vote seulement si celle de la soirée est inconnue).

Une carte sans donnée n'est pas montrée ; un nouveau membre voit un écran d'accueil.

## Rétention — décision A68 du 29/12/2026

Maxime a validé une archive minimale (date, jeu, participants des seules soirées terminées), conservée 12 mois, et effacée pour la personne lors de la suppression de son compte. En cas de purge réelle, la transaction archive la présence calculée par les mêmes règles que la page avant de supprimer la soirée, puis exclut du calcul les résultats détachés de cette soirée pour éviter le doublon. L'identifiant opaque de la soirée distingue même deux soirées de même date et jeu. Aucun chat, média, invitation, classement, durée de jeu, pseudonyme ni information Discord brute n'est copiée. L'archive est limitée à la communauté et subit les mêmes filtres de visibilité/paliers que les soirées vivantes.

À 12 mois calendaires depuis la date de la soirée (29 février → 28 février à la même heure), le bilan n'utilise plus l'archive. Le cron quotidien `monthly-tasks` efface physiquement les lignes expirées par lots de 1 000, y compris pour les communautés suspendues, indépendamment du mode de purge des soirées. En fonctionnement normal, l'effacement physique a lieu au prochain passage (environ 24 heures au plus si le lot n'est pas saturé ; sinon les passages suivants). Si ce cron est indisponible ou que le site est en lecture seule, l'effacement physique attend sa reprise, mais l'archive n'est plus utilisée dans le bilan. Les lectures des soirées vivantes, archives et résultats détachés se font sur le même snapshot pour éviter un double compte en cas de purge concurrente. Les résultats historiques dénormalisés existants restent soumis à leur politique initiale : ils donnent un bilan partiel sans compagnons au-delà de l'archive. Les soirées déjà effacées avant la migration ne sont pas reconstituées. Le chat, les fils Discord et la rétention des lignes Session ne changent pas.

**PR brouillon :** la phrase visible dans « Comment c'est compté ? » décrivant l'ancienne limite doit encore être validée par Maxime sur capture avant modification, puis la recette et la décision d'allumage restent distinctes.

## Limites (dites dans la page, « Comment c'est compté ? »)

- **Temps de jeu Steam : absent.** `SteamPlayDay` est purgé au bout de 30 jours, une année ne peut pas en être tirée.
- **Soirée déjà effacée avant l'archive, ou archive expirée** : seule la trace historique `SessionResult` (résultats saisis) peut rester. Sans elle, aucune reconstitution. Les soirées archivées depuis moins de 12 mois conservent les chiffres et les compagnons autorisés, sans révéler de nouvelle information.
- Au-delà de 3 soirées en 24 h, `PARTICIPATE` n'est plus versé : les suivantes ne comptent que si la présence a été saisie.
- **« Jouer maintenant »** (`InstantSession`) n'est pas compté.
- Un tournoi gagné n'est compté que si son XP a été versée : au plus 5 gains en 7 jours, et au moins 3 participants membres depuis 3 jours.

## Confidentialité

- Un autre joueur n'apparaît, et ne compte dans les chiffres du serveur, que s'il est membre **actif** du serveur et n'a pas **masqué son profil** (`PROFILE_VISIBILITY_ENABLED`). Une soirée où il ne reste aucun joueur visible n'est pas comptée. Celui qui s'est masqué garde son propre bilan.
- Pseudo filtré : « Joueur masqué », sans avatar.
- Chacun ne voit que **son** bilan : il n'existe pas d'adresse pour lire celui d'un autre.
- **Soirées privées, bilan du serveur** : `SERVER_MIN_NIGHTS` (3, `src/lib/year-recap/rules.ts`, seule constante). Le total, un jeu, un joueur, un mois ou une taille de tablée ne sort qu'à partir de 3 soirées distinctes. Les soirées où le lecteur n'était pas ne s'ajoutent, pour chacun de ces chiffres, que si elles sont au moins 3 : sinon, présent à deux sur trois, il déduirait la troisième. Conséquences : deux membres peuvent, près d'un palier, ne pas lire la même chose, et zéro, une ou deux soirées donnent le même écran « Pas encore assez de soirées » (sauf si la Tour, un badge, un booster ou un trophée a déjà quelque chose à montrer).
- **Paliers, jamais de nombre exact** : ces chiffres sont dits « 3, 5, 10, 20, 50, 100, 200, 500 ou 1 000 soirées ou plus » (`BANDS`, même fichier), résumé copié compris. Le calcul est fait sur le serveur : aucun nombre exact ne part au navigateur. Sinon, comparer deux cartes (total 4, Portal 3) ou deux lecteurs (l'un lit 3, l'autre 4) désignerait la soirée en trop. À palier égal : ordre alphabétique, liste sans rang, et tous les mois à égalité. Le nombre de joueurs n'est pas affiché.
- **Limite qui reste : le franchissement d'un palier.** La 3e, la 5e ou la 10e soirée change l'écran. Qui le regarde juste avant et juste après, ou le compare avec un autre membre à ce moment-là, peut deviner qu'une soirée vient de s'ajouter à ce jeu, ce joueur, ce mois ou cette taille de tablée. Entre deux paliers, rien ne bouge.
- **Trophées de groupe** : certains parlent bien de soirées, et trois naissent d'une seule (« Première soirée », « Noctambules », « Full House »). Le bilan montre leur nom sans date, sans jeu ni joueur ; l'accueil les montre déjà à tous les membres, le bilan n'apprend donc rien de plus. Pas de seuil. La Tour, les badges et les boosters gardent leurs totaux exacts : ils ne comptent pas des soirées.
- « Partager mon activité Steam » ne concerne que Steam (texte du réglage) : aucune donnée Steam n'étant lue ici, il ne retire personne.
- L'application n'a ni blocage entre joueurs, ni réglage « mineur » : rien à appliquer aujourd'hui. Si l'un arrive, le filtre unique est `visibleMembers` (`src/lib/year-recap/service.ts`).
- « Copier le résumé » met un texte dans le presse-papiers de l'appareil, sans le nom d'un autre joueur.

## Animations

Bouton « Couper les animations », gardé sur l'appareil ; coupées d'office si l'appareil demande de réduire les mouvements.

## Code et tests

`src/lib/year-recap/` (`rules.ts` pur, `service.ts` lectures), `src/components/v6/V6YearRecap.tsx`, `V6RecapDeck.tsx`, `v6-bilan.css`. Tests : `rules.test.ts`, `year-recap.integration.test.ts` (dont nombre de requêtes constant).
