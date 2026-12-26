# Carte d'amitié et titres en duo (R09)

Sur la fiche d'un ami (`/potes/[id]`), une carte évolue avec le nombre de soirées jouées ensemble.

## Interrupteur
`FRIEND_CARD_ENABLED`, **éteint par défaut** (valeur exacte `true`). Exige `POTES_FRIENDS_ENABLED=true` : sans la notion
d'ami, la carte reste éteinte. Les titres demandent aussi `PROFILE_CUSTOMIZATION_ENABLED=true` (sinon la carte évolue
sans les annoncer). Indépendant de `POTE_AFFINITY_ENABLED`. Sans migration.

## Ce qui est compté
Les jours (heure de Paris) où les deux ont un résultat confirmé (`SessionResult`, saisi par l'organisateur) à la même
soirée, dans la communauté affichée. Une soirée effacée par le nettoyage reste reconnue par sa date, son jeu et l'enregistrement des deux
résultats à 5 minutes près (deux soirées séparées à la même heure ne se confondent pas, sauf si elles sont saisies dans
ces 5 minutes). Une
soirée sans résultats saisis, annulée, ou d'un autre serveur ne compte pas. Plusieurs soirées le même jour : une seule.

Contre la fabrication de soirées (choix prudent, à valider par Maxime), dates comparées à l'heure de Paris :
- un résultat saisi plus de 2 h avant l'heure prévue ne compte jamais (une soirée jouée un peu en avance compte) ;
- une saisie faite dans les 24 h après l'heure prévue (le soir même, après minuit, le lendemain) compte normalement ;
- au-delà de 24 h, au plus un jour compté par jour de saisie : qui saisit dix vieilles soirées d'un coup n'en gagne qu'une.

Restent exclus, sans rattrapage : les résultats saisis plus de 2 h avant l'heure prévue ; les soirées saisies plus de
24 h après et regroupées le même jour (une seule comptée) ; une deuxième soirée le même jour.

## Paliers (valeurs proposées, à valider)

| Soirées | Palier | Titre gagné par les deux |
|---|---|---|
| 0 | Nouvelle rencontre | aucun |
| 3 | Compagnons de jeu | Bon compagnon |
| 10 | Binôme | Binôme de choc |
| 25 | Inséparables | Inséparable |

## Titres en duo
Titres sous le pseudo, jamais en vente, à équiper depuis la personnalisation. Attribués aux deux membres à la première
ouverture de la carte par l'un d'eux ; la clé primaire de `ProfileEntitlement` rend l'attribution unique. Ils restent
acquis si l'amitié s'arrête. Ils ne nomment pas le partenaire. Ils entrent déjà dans l'export et l'effacement du compte.

## Confidentialité
Rien n'est lu ni affiché sans amitié acceptée, pour un profil masqué, ou hors de la communauté affichée.
