# Boosters sans aucune carte tirable

Cas couvert : `TCG_ENABLED` est allumé, mais le catalogue n'a encore aucune carte **tirable** (active et non exclusive). Un booster ne peut pas s'ouvrir, donc il ne se vend pas. Aucun interrupteur, aucune migration.

**Règle unique** : `src/lib/tcg/drawable-cards.ts`. `listDrawableCards` sert au tirage de `openBooster`, `hasDrawableCard` répond à « peut-on ouvrir ? » sans charger le catalogue. Un test vérifie qu'elles donnent la même réponse.

| Endroit | Sans carte tirable |
|---|---|
| Achat permanent (`purchaseBooster`) | refus dans la transaction, avant tout débit |
| Boutique de la semaine (`purchaseShopOffer`) | statut `no_cards`, avant tout débit ; l'offre reste affichée, bouton désactivé |
| Écrans Boosters et Boutique (ancien et V6) | bouton désactivé, « Les cartes arrivent bientôt » |
| Accueil (V5.2 et V6), lien des coffres, album | n'invitent plus à ouvrir un booster (album d'un jeu : selon les cartes tirables de ce jeu) |
| Mission `BOOSTER_OPENED` | jamais tirée |
| Mission `CARD_RECYCLED` | tirée seulement si elle est faisable : cible plafonnée aux doublons recyclables du joueur |
| Boosters gratuits (jour joué, soirée validée, coffres, pass) | toujours gagnés et conservés |

La carte de la semaine n'est pas concernée : son éligibilité exige déjà une carte active et non exclusive. Fabrication, échange et boost d'XP dépendent des cartes possédées ou manquantes, vérifiées au tirage des missions.

**Mission déjà tirée avant** : elle est mise de côté, ni effacée ni remplacée. Tant qu'aucune carte n'est tirable, elle n'est pas affichée et ne compte pas pour les coffres (elle serait impossible à finir). Seule du jour ou de la semaine : pas de coffre. Déjà terminée : elle compte toujours. Elle réapparaît dès qu'une carte est tirable ; un coffre déjà ouvert ne se rouvre pas.

Une mission de recyclage tirée AVANT la disparition des cartes garde sa cible.

**Page périmée** : un achat refusé sur l'écran Boosters recharge ses données, le bouton se grise avec la raison.

**Retour à la normale** : la règle est relue à chaque page et à chaque achat. Les missions déjà tirées ne changent pas ; « Ouvrir un booster » redevient possible au tirage suivant.

Tests : `src/lib/tcg/no-cards.integration.test.ts`.
