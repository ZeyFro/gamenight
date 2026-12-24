# Bilan de l'année (S03)

Page `/bilan` (année proposée) et `/bilan/<année>` : le bilan du joueur connecté, et celui du serveur avec `?vue=serveur`. Il se parcourt carte par carte au doigt, au clavier (flèches, Début, Fin) ou aux boutons. Le récap du mois (`/recap/<année>/<mois>`) et les redirections de `/recap` ne changent pas.

## Interrupteur

`YEAR_RECAP_ENABLED=true` (valeur exacte), éteint par défaut, et `V6_ENABLED` avec `NEW_DESIGN_ENABLED`. Sinon la page répond « introuvable » et aucune requête n'est faite. **Aucune migration, aucune écriture, aucun envoi Discord** : tout est calculé à l'ouverture. Retour arrière : éteindre l'interrupteur.

## Ce qui est compté

Année civile à l'heure de Paris. L'année proposée est l'année en cours, sauf en janvier où c'est celle qui vient de finir. Les années vont de la première activité du serveur à aujourd'hui.

| Carte | Source |
|---|---|
| Soirées, jeux, compagnons | soirées terminées (`Session` `DONE`), joueurs = gain `PARTICIPATE`, corrigé par la présence saisie (`SessionAttendance`) |
| Tour | défis validés dans l'année, seul ou en équipe ; un défi d'équipe compte une fois pour le serveur, mais chacun gagne ses étages |
| Grade | année en cours : niveau actuel ; année passée : dernier passage de niveau connu (`LevelUpEvent`), carte absente s'il n'y en a aucun |
| Badges, cartes, boosters | date d'obtention (`UserBadge`, première entrée dans `CardInventory`, `BoosterOpening`) ; seulement des cartes possédées |
| Moments forts | première soirée, mois le plus rempli, plus grande tablée, victoires, tournois gagnés, superlatifs, podiums de saison |

Une carte sans donnée n'est pas montrée ; un nouveau membre voit un écran d'accueil.

## Limites (dites dans la page, « Comment c'est compté ? »)

- **Temps de jeu Steam : absent.** `SteamPlayDay` est purgé au bout de 30 jours, une année ne peut pas en être tirée.
- **Soirée effacée par la rétention** : seule reste sa trace `SessionResult` (résultats saisis). Elle compte pour les soirées et les jeux, jamais pour les compagnons ni la plus grande tablée. Sans résultat saisi, elle est perdue.
- Au-delà de 3 soirées en 24 h, `PARTICIPATE` n'est plus versé : la soirée ne compte que si la présence a été saisie.
- Un tournoi gagné n'est compté que si son XP a été versée (règle des participants établis).

## Confidentialité

- Un autre joueur n'apparaît, et ne compte dans les chiffres du serveur, que s'il est membre **actif** du serveur et n'a pas **masqué son profil** (`PROFILE_VISIBILITY_ENABLED`). Une soirée où il ne reste aucun joueur visible n'est pas comptée. Celui qui s'est masqué garde son propre bilan.
- Pseudo filtré : « Joueur masqué », sans avatar.
- Chacun ne voit que **son** bilan : il n'existe pas d'adresse pour lire celui d'un autre.
- Côté serveur, ni la date ni le jeu d'une soirée précise : elle peut être privée.
- « Partager mon activité Steam » ne concerne que Steam (texte du réglage) : aucune donnée Steam n'étant lue ici, il ne retire personne.
- L'application n'a ni blocage entre joueurs, ni réglage « mineur » : rien à appliquer aujourd'hui. Si l'un arrive, le filtre unique est `visibleMembers` (`src/lib/year-recap/service.ts`).
- « Copier le résumé » met un texte dans le presse-papiers de l'appareil, sans le nom d'un autre joueur.

## Animations

Bouton « Couper les animations », gardé sur l'appareil ; coupées d'office si l'appareil demande de réduire les mouvements.

## Code et tests

`src/lib/year-recap/` (`rules.ts` pur, `service.ts` lectures), `src/components/v6/V6YearRecap.tsx`, `V6RecapDeck.tsx`, `v6-bilan.css`. Tests : `rules.test.ts`, `year-recap.integration.test.ts` (dont nombre de requêtes constant).
