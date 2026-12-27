# Échanges de cartes entre amis (T04 / T05)

Page `/cartes/echanges` (V6 seulement), modération sur `/admin/echanges`. Code : `src/lib/tcg/trade-service.ts` (offres, blocage, signalement), `trade-rules.ts` (règles pures), `trade-engagement.ts` (doublons promis, annulations) ; l'échange lui-même reste `executeCardTrade` (`duplicate-service.ts`).

## Interrupteur

`CARD_TRADES_ENABLED` : exactement `true`, éteint par défaut. Ouvert seulement si `TCG_ENABLED` et `POTES_FRIENDS_ENABLED` le sont aussi, et l'écran exige la V6 (`V6_ENABLED`, `NEW_DESIGN_ENABLED`). Éteint : pas de page, pas d'onglet, aucune lecture ni écriture, aucun doublon engagé, et la mission « Réaliser un échange » n'est plus tirée. Les offres restent en base et reprennent à la réouverture si elles n'ont pas expiré.

## Règles

- Carte contre carte de **même rareté**, entre **amis** membres actifs du même serveur, **3 échanges acceptés par jour et par joueur** (jour civil de Paris), comptés pour les deux. Mythique et Sommet compris ; jamais une exclusive ni une carte retirée.
- **Rien n'est dévoilé** : une carte que je n'ai pas apparaît de dos, avec son jeu et sa rareté. Ni nom, ni image, ni identifiant ne sont envoyés au navigateur. Je demande donc « une Rare de Minecraft » et le serveur tire au hasard parmi les doublons de l'ami qui me manquent. L'ami voit quelle carte il donne.
- **« Ça colle »** : l'ami a un doublon qui me manque ET il lui manque un de mes doublons, dans la même rareté.
- Offres (valeurs proposées, à valider) : 7 jours, une à la fois par ami, 5 en attente, 20 envoyées par jour.

## Carte engagée

Une seule règle, `spareCopies(quantité, engagés)`, pour le recyclage, le boost d'XP et l'échange :

`doublons libres = quantité - 1 (dernier exemplaire) - doublons promis dans mes offres en attente`

Le dernier exemplaire tient l'avatar et la vitrine : une carte affichée ne peut jamais disparaître du profil. Recevoir une offre n'engage rien : si le doublon demandé est parti entre-temps, l'acceptation est refusée et rien ne bouge.

## Fin d'amitié et blocage

- `removeFriend` (`src/lib/friends.ts`) annule les offres en attente dans la même transaction, si les échanges sont allumés. Éteints, il ne touche pas la table : une offre antérieure à l'amitié actuelle est annulée quand on essaie de l'accepter. L'acceptation revérifie amitié, blocage, profils masqués, adhésions, catalogue, doublons et plafonds.
- Profil masqué (`PROFILE_VISIBILITY_ENABLED`) : ni proposition ni acceptation, dans les deux sens, avec la même phrase que l'absence d'amitié. Seule la personne masquée lit la vraie raison. L'offre reçue d'un profil masqué n'apparaît pas ; celle qu'on lui a envoyée reste, pour pouvoir l'annuler.
- `UserBlock` est global comme l'amitié. Il ne concerne QUE les échanges de cartes : il les empêche dans les deux sens et annule les offres en attente. L'amitié, les soirées, le profil et les messages ne changent pas : ce n'est pas un blocage général. La personne bloquée n'est pas prévenue et reçoit la même phrase qu'en l'absence d'amitié, mais elle peut le deviner : l'ami disparaît de sa page Échanges alors qu'il reste dans ses amis. Seule la personne qui a bloqué peut débloquer.
- Verrous : proposer et accepter lisent la ligne `Friendship` `FOR SHARE` ; retirer ou bloquer la verrouille avant d'annuler. Aucune offre ne survit à une rupture simultanée.

## Signalement

Privé, un par personne et par échange, quel que soit l'état de l'offre. `ModerationReport` n'est pas réutilisable : il décrit un message Discord (salon, message, auteur obligatoires). Table dédiée `CardTradeReport`, lue sur `/admin/echanges` par les administrateurs (`requireAdmin`), classée avec une ligne au journal (`cards.trade_report_close`). Un admin visé ne voit pas le signalement et ne peut pas le classer. S'il est le seul admin, la fenêtre de signalement le dit : le signalement attend un autre admin.

## Données

Migration `20261224100000_card_trades` (additive) : `CardTrade`, `CardTradeReport`, `UserBlock`. Retour arrière : `prisma/rollbacks/20261224100000_card_trades.sql`. Attendre le run vert de la migration avant d'allumer, et avant tout export ou toute suppression de compte, qui lisent ces tables même échanges éteints. Suppression de compte : tout est supprimé. Export : mes offres sans la carte ni l'identité de l'autre ; un blocage reçu n'y figure pas (`EXPORT_EXCLUSIONS`).
