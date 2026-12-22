# Boutique tournante (V03)

Backend seul, **aucun visuel** (la direction artistique est faite ailleurs). Trois PR : **A** catalogue et rotation (cette PR), **B** achat et inventaire, **C** équipement. Interrupteur unique : `SHOP_ROTATION_ENABLED` (éteint par défaut, [ALLUMAGES.md](ALLUMAGES.md)).

## Conventions (pour les PR B et C)

- Code dans `src/lib/shop/` : `config.ts` (interrupteur), `rotation-week.ts` (semaine, pure), `rotation-rules.ts` (type d'offre et validateur, pur), `rotation-catalogue.ts` (la donnée), `rotation-service.ts` (lecture et synchronisation).
- **Semaine** : lundi 00:00 → dimanche 23:59:59 en Europe/Paris, jamais d'UTC naïf (semaines de changement d'heure de 167 h et 169 h gérées). Clé = semaine ISO « 2026-W52 », la même que les missions. `getShopWeek(now)` et `getNextShopWeek(now)` donnent `{ weekKey, startsAt, endsAt, msRemaining }`.
- **Catalogue commun** : table `ShopOffer`, sans `communityId` ni `userId` (rien à scoper, exporter ou supprimer avec un compte). Unique (`weekKey`, `itemId`). Le fichier de données reste la source de vérité ; la table en est la copie.
- `syncRotationCatalogue()` : upsert idempotent, ne supprime rien, aucun appel automatique pour l'instant (à brancher plus tard). `getShopRotation(now)` : `{ enabled: false }` si éteint, sinon semaine courante + aperçu de la suivante, offres triées par `position`.
- Le prix d'achat devra toujours être lu depuis `ShopOffer.priceXp` de la semaine courante (jamais depuis le client). Les PR B et C ajoutent leurs propres tables et migrations.

## Ajouter une semaine d'offres (quand les visuels sont validés)

1. Prendre la clé de la semaine : `getShopWeek(new Date("2027-01-04T12:00:00Z")).weekKey` (un lundi → « 2027-W01 »).
2. Dans `src/lib/shop/rotation-catalogue.ts`, ajouter à `SHOP_ROTATION_CATALOGUE` des lignes `{ weekKey, kind, itemId, priceXp, position }` :
   - `COSMETIC` : `itemId` d'un cosmétique de `PROFILE_COSMETICS` en mode `SHOP`, ou de `XP_SHOP_ITEMS` ;
   - `BOOSTER` : `itemId` fixe `tcg-booster` ;
   - `WEEKLY_CARD` : au plus UNE par semaine ; le cahier interdit toute autre vente de carte à l'unité.
3. `priceXp` : entier strictement positif, décidé par Maxime (voir les questions ci-dessous). Pas de doublon d'`itemId` ni de `position` dans une semaine.
4. `npx vitest run src/lib/shop/rotation-catalogue.test.ts` : le test valide le fichier (`validateShopCatalogue`).
5. Après fusion et migration appliquée, `syncRotationCatalogue()` recopie le fichier en base (appel à brancher, PR suivante).

## Questions de prix et de règles ouvertes (pour Maxime)

Aucun prix n'est fixé par le code ; le catalogue est vide.

1. **Cosmétiques de la rotation** : reprise des prix actuels (200 à 400 XP) ou nouveaux prix ?
2. **Booster dans la rotation** : prix (150 XP aujourd'hui, `BOOSTER_XP_PRICE`) identique ou différent de l'achat permanent ?
3. **Carte de la semaine** : prix, rareté et quantité (stock limité ou illimité sur la semaine).
4. **Heure de changement** : lundi 00:00 Europe/Paris (proposé) ou autre heure ?
5. **Articles non vendus** : reviennent-ils plus tard, restent-ils achetables, ou disparaissent-ils ?
6. **Nombre d'articles par semaine**, par type.
7. **Exclusivité vs catalogue permanent** : un cosmétique de la rotation sort-il du catalogue permanent, ou y reste-t-il en parallèle ?
8. **Lien V08** (grades XP qui ouvrent des rayons) : un rayon par grade, quels articles dans quel rayon ?
9. **Plafond hebdomadaire de la carte de la semaine** : combien d'exemplaires par membre et par semaine ?

## Achat et inventaire (PR B)

Backend seul : aucune route, aucune action serveur, aucune UI. Interrupteur : `SHOP_ROTATION_ENABLED` (éteint = `disabled` / inventaire vide, aucune lecture ni écriture).

### Table `ShopPurchase` (migration `20261222110000_shop_purchase`, retour arrière dans `prisma/rollbacks/`)

`id`, `communityId`, `userId` (FK `User`, cascade), `weekKey`, `offerId` (FK `ShopOffer`, restrict), `kind`, `itemId`, `priceXp` (copie du prix PAYÉ). **UNIQUE (`communityId`, `userId`, `weekKey`, `itemId`)** : protection de dernier recours contre le double achat. Collectif (`communityId` obligatoire, client scopé), exportée et supprimée avec le compte.

### `purchaseShopOffer(userId, communityId, offerId, now?)` (`src/lib/shop/purchase-service.ts`)

Statuts : `purchased`, `already_owned`, `insufficient`, `not_current`, `disabled`, `invalid`, `busy`, `unsupported`.

- Le prix est lu dans `ShopOffer.priceXp` DANS la transaction, jamais fourni par l'appelant. Seule une offre de la semaine COURANTE (`getShopWeek(now)`, Europe/Paris) s'achète ; l'aperçu et les semaines passées donnent `not_current`.
- Transaction calquée sur `buyShopItem` : délai 15 s, `lock_timeout` 8 s (`busy` sur 55P03, rien d'écrit), `lockCommunityProgress` (communauté ACTIVE et membre ACTIF, sinon `invalid`), `SELECT … FOR UPDATE` sur `CommunityMemberStats`.
- Débit par `spendXpBalance` : `xpBalance` SEUL (`xpTotal` et `xpLifetime` ne baissent jamais), ledger `SHOP_BALANCE_PURCHASE`, `sourceId` = `shop-offer:<weekKey>:<itemId>`. Jamais de solde négatif.
- Double achat : contrôle sous verrou (achat de la semaine, cosmétique déjà acheté, droit actif via `resolveOwnedIds`) puis UNIQUE ; un appel rejoué ou concurrent donne `already_owned` sans second débit. Un cosmétique déjà possédé (acheté en boutique permanente, gagné ou attribué) donne `already_owned` sans débit.
- `COSMETIC` : crée la ligne `CommunityMemberCosmetic` (si absente) et la ligne `ShopPurchase`.
- **`BOOSTER` et `WEEKLY_CARD` : `unsupported`** (aucune écriture). Frontière : écrire un booster ou une carte passe par `src/lib/tcg/*`, propriété du chantier cartes. `creditBoosterInTx` existe et s'utilise dans une transaction, mais le registre de boosters n'a pas de source dédiée (`BoosterSource` : DAILY_PLAY, SESSION_VALIDATED, XP_PURCHASE, ADMIN, MISSION_CHEST) ; réutiliser `XP_PURCHASE` consommerait le plafond d'achats quotidien du booster permanent (`BOOSTER_DAILY_PURCHASE_CAP`). **À faire côté Claude Code B (cartes)** : une petite PR qui expose `grantBoosterInTx(tx, communityId, userId, sourceId, now)` avec sa propre source (nouvelle valeur d'enum, migration additive), puis un `case "BOOSTER"` ici ; la carte de la semaine demande en plus ses règles (quantité, rareté, plafond, question 3 et 9 ci-dessus).

### `getShopInventory(userId, communityId, now?)` (`src/lib/shop/inventory-service.ts`)

Lecture seule, aucun nouveau drapeau : `{ enabled: false, items: [] }` si éteint, sinon `{ enabled: true, items }` de `{ itemId, source, kind, acquiredAt }`, une seule source par article (la plus précise) :

| source | origine |
| --- | --- |
| `ROTATION_PURCHASE` | ligne `ShopPurchase` |
| `SHOP_PURCHASE` | ligne `CommunityMemberCosmetic` sans achat de rotation (boutique XP permanente) |
| `EARNED` | droit `ProfileEntitlement` actif (gagné ou attribué) |
| `BOOSTER` | exclusif boosters, tant que le soutien est actif (`acquiredAt: null`) |

Règle de possession unique : `resolveOwnedIds`. Tri : plus récent d'abord.

### Tests

`purchase-service.test.ts` (base simulée : statuts, prix lu en base, semaine à l'heure de Paris, verrou) ; `purchase-service.integration.test.ts` (Postgres local : achats concurrents = un seul débit, insuffisant sans écriture, `xpTotal` / `xpLifetime` inchangés, solde = somme du ledger, semaine suivante refusée, communauté isolée, déjà possédé, interrupteur éteint, verrou externe = `busy`). Les prix des tests sont fictifs.

## Équipement (PR C)

Backend seul : services dans `src/lib/shop/equip-service.ts`, aucune action serveur, aucune page, aucune migration, aucun prix, aucune écriture d'XP. Interrupteur : `SHOP_ROTATION_ENABLED` (éteint = `disabled`, aucune lecture ni écriture).

**Aucun troisième mécanisme** : le service réutilise les deux existants.

| Cosmétique | Délégation | Écrit |
| --- | --- | --- |
| 7 types de profil (`NAME_STYLE`, `CARD_THEME`, `FRAME_FX`, `BANNER_FX`, `EFFECT`, `PROFILE_TITLE`, `ENTRANCE`) | `saveCustomization` | colonne du type de `ProfileCustomization` (vitrine de badges non touchée) ; exige aussi `PROFILE_CUSTOMIZATION_ENABLED`, sinon `disabled` |
| 7 articles historiques (`TITLE`, `FRAME`, `COLOR`) | `equipShopItem` | `equippedTitleId` / `equippedFrameId` / `equippedColorId` de `CommunityMemberStats` |

- `equipRotationCosmetic(userId, communityId, itemId, now?)` → `equipped | not_owned | invalid | disabled | busy`. Un seul cosmétique équipé par type : équiper remplace. `invalid` : article hors catalogue (ou membre inactif). `busy` : verrou externe sur la ligne de stats (reprise possible, rien d'écrit), comme `purchaseShopOffer`.
- `unequipRotationCosmetic(userId, communityId, kind, now?)` → `unequipped | invalid | disabled | busy`. Idempotent ; ne touche que le type demandé.
- `getEquippedCosmetics(userId, communityId)` → `{ enabled, equipped: [{ kind, itemId }] }`, lecture seule, fusion de `ProfileCustomization` et des `equipped*Id`. Choix **bruts** : aucun filtre de possession (un exclusif booster dont le soutien s'est arrêté reste listé ; l'affichage reste filtré par `buildPresentation`).
- **Possession** = `getShopInventory` (acheté en rotation ou en boutique permanente, gagné, attribué, booster actif), jamais la semaine courante : un article acheté reste équipable après la fin de sa semaine. Les mécanismes délégués revalident la possession et le type.

### Hors périmètre (reste à faire)

- Types V05 : polices, statut du moment, salle des trophées (aucun n'existe dans `PROFILE_COSMETICS`).
- Essayage V04 : côté client, sans écriture.
- `BOOSTER` et `WEEKLY_CARD` : toujours `unsupported` à l'achat, en attente de la PR côté cartes (`grantBoosterInTx`, source dédiée) ; rien à équiper.
- Branchement de `syncRotationCatalogue()` (aucun appel automatique), actions serveur et pages.

### Tests

`equip-service.test.ts` (base simulée : délégation, statuts, interrupteur) ; `equip-service.integration.test.ts` (Postgres local : possédé, non possédé sans écriture, remplacement, déséquiper, article d'une semaine passée, gagné/booster, isolation par communauté, interrupteurs éteints, vitrine et autres types inchangés, aucune écriture d'XP).

### Correctif : `id` dans `getShopRotation`

`ShopOfferView` (offres de `current` et de `next`) porte désormais `id` (la ligne `ShopOffer`) : c'est cet `id` que `purchaseShopOffer` attend, ce qui permet d'enchaîner lecture, achat puis équipement. L'`id` d'une offre de `next` donne `not_current` à l'achat. Test : `shop-journey.integration.test.ts`.
