# Boutique tournante (V03)

Backend seul, **aucun visuel** (la direction artistique est faite ailleurs). Pour brancher un écran : [API pour l'écran](#api-pour-lécran). Six PR : **A** catalogue et rotation, **B** achat et inventaire, **C** équipement, **D** remplissage automatique et publication, **E** achat du booster et de la carte de la semaine, **F** 3 boosters de la rotation par semaine. Interrupteur unique : `SHOP_ROTATION_ENABLED` (éteint par défaut, [ALLUMAGES.md](ALLUMAGES.md)).

## Décisions de Maxime (décembre 2026)

1. **Semaine automatique** : 5 cosmétiques de types différents + 1 booster + 1 carte de la semaine, sans reprendre les articles de la semaine précédente quand c'est possible (le booster, produit unique, revient chaque semaine). Une semaine saisie à la main est prioritaire.
2. **Un seul prix par article**, identique dans la rotation et la boutique permanente : cosmétique au prix du code (aura : `AURA_SHOP_PRICES`, selon la rareté ; absente de la boutique permanente), booster à 150 XP (`BOOSTER_XP_PRICE`).
3. **Carte de la semaine** : Légendaire, 1 500 XP, 1 exemplaire par joueur et par semaine. Jamais de Mythique, Sommet, exclusive ou inactive. Aucune Légendaire disponible = pas de carte cette semaine-là.
4. **Changement** : lundi 00:00, Europe/Paris. Les articles passés peuvent revenir. La boutique permanente reste en place, inchangée.
5. **Une offre publiée ne change plus en cours de semaine.** Aucun cron.
6. **Aucune bannière dans la boutique** (ni tournante, ni permanente) : les joueurs importent la leur. `banner-season` reste une récompense gagnée.
7. **Aucun cadre en vente** : `frame-pulse`, `frame-orbit`, `frame-nebula` et `frame-solar` sont retirés (les acheteurs les gardent). **24 auras** les remplacent (`src/lib/auras.ts`, type `FRAME_FX`) : 18 vendues par la rotation SEULEMENT, 6 à gagner, dont le Sommet, jamais en vente.
8. **3 boosters de la rotation par joueur et par semaine**, à 150 XP l'unité, en plus des 3 par jour du booster permanent.
9. **Plus tard** : rayons par grade (V08), polices, statut du moment, salle des trophées.

## Conventions

- Code dans `src/lib/shop/` : `config.ts` (interrupteur et réglages), `rotation-week.ts` (semaine, pur), `rotation-rules.ts` (type d'offre et validateur, pur), `rotation-draw.ts` (tirage, pur), `rotation-catalogue.ts` (semaines saisies à la main, réserve et prix), `rotation-plan.ts` (contenu d'une semaine), `rotation-service.ts` (lecture et publication).
- **Semaine** : lundi 00:00 → dimanche 23:59:59 en Europe/Paris, jamais d'UTC naïf (semaines de changement d'heure de 167 h et 169 h gérées). Clé = semaine ISO « 2026-W52 », la même que les missions.
- **Table `ShopOffer`** : commune, sans `communityId` ni `userId` (rien à scoper, exporter ou supprimer avec un compte). Unique (`weekKey`, `itemId`). Pour une carte, `itemId` = `Card.id` (le `code`, jusqu'à 80 caractères, ne tient pas dans la colonne).

## Tirage automatique

Chaque article reçoit une empreinte SHA-256 de `semaine:identifiant` ; l'ordre des empreintes fait le tirage. Aucun hasard : même semaine, même réserve et même semaine précédente = même résultat, quel que soit l'ordre des tableaux.

- Réserve : les articles historiques encore en vente (`xpShopItemsForSale`), les cosmétiques de profil en vente et les 18 auras de boutique (`profileRotationItems`), soit 8 types. Le type `BANNER_FX` est exclu (`EXCLUDED_KINDS`, `rotation-catalogue.ts`), même si une bannière est ajoutée un jour au catalogue.
- Si la réserve ne suffit pas : on accepte d'abord une reprise de la semaine précédente, puis deux articles du même type, puis moins de 5 articles.
- Semaine précédente : ses lignes publiées ; à défaut sa saisie manuelle ; à défaut son tirage sans exclusion.
- La carte suit le même principe : jamais deux semaines de suite s'il existe une autre Légendaire éligible.

## Publication et aperçu

`getShopRotation(now)` : `{ enabled: false }` si éteint (aucune lecture ni écriture), sinon :

- **Semaine courante** : si elle n'a aucune ligne, la première lecture publie toutes ses offres en une transaction, sous un verrou PostgreSQL propre à la semaine (lectures simultanées = une seule publication). **Une semaine qui a au moins une ligne est figée** : jamais d'ajout, de modification ni de suppression, même si le code, un prix, le catalogue ou les cartes changent.
- **Semaine suivante** : calculée, jamais écrite. Elle est identique à ce qui sera publié le lundi si rien n'a changé entre-temps. Ses offres n'ont pas d'`id` : elles ne s'achètent pas.
- **Masquage à la lecture**, sans toucher aux lignes : booster et carte si `TCG_ENABLED` est éteint, cosmétique de profil si `PROFILE_CUSTOMIZATION_ENABLED` est éteint, carte qui n'est plus éligible (inactive, exclusive ou d'une autre rareté), cosmétique retiré de la vente (ou bannière). Un article masqué n'est pas remplacé : pour voir 5 cosmétiques, allumer `PROFILE_CUSTOMIZATION_ENABLED`.

Si le prix d'un cosmétique change dans le code en cours de semaine, la boutique permanente suit tout de suite et la rotation le lundi suivant : faire ces changements juste avant un lundi.

## Changer un réglage

| Réglage | Où |
| --- | --- |
| Prix de la carte (`WEEKLY_CARD_PRICE_XP`), rareté (`WEEKLY_CARD_RARITY`), nombre de cosmétiques (`WEEKLY_COSMETIC_COUNT`) | `src/lib/shop/config.ts` |
| Prix d'un cosmétique | `src/lib/xp-shop.ts` ou `src/lib/profile-cosmetics.ts` (commun avec la boutique permanente) |
| Prix du booster | `BOOSTER_XP_PRICE`, `src/lib/tcg/booster-rules.ts` (commun avec l'achat permanent) |
| Boosters de la rotation par joueur et par semaine (`WEEKLY_BOOSTER_LIMIT`, 3) | `src/lib/shop/config.ts` |

Le changement s'applique à la prochaine semaine publiée, sauf `WEEKLY_BOOSTER_LIMIT` : dès le déploiement, semaine en cours comprise, sans migration.

## Retirer un cosmétique de la vente

Dans `src/lib/profile-cosmetics.ts`, remplacer `shop(prix)` par `retiredShop(prix)` : l'article n'est plus affiché ni achetable (boutique permanente et rotation), et la page de personnalisation ne le propose plus à qui ne l'a pas. **Ne jamais supprimer l'entrée** : la possession de ceux qui l'ont acheté en dépend (`resolveOwnedIds`). C'est le cas de `banner-aurora`, `banner-nebula`, `frame-pulse` et `frame-orbit`. Pour un article historique (`XP_SHOP_ITEMS`), ajouter `retired: true` : c'est le cas de `frame-nebula` et `frame-solar`, qui restent visibles et équipables dans la boutique permanente chez leurs acheteurs. La boutique permanente n'a pas d'interrupteur : le retrait prend effet au déploiement.

## Saisir une semaine à la main

La saisie remplace TOUTE la semaine : rien n'est complété (ni booster ni carte). Elle doit être en production **avant le lundi 00:00** ; ensuite la semaine est figée.

1. Prendre la clé de la semaine : `getShopWeek(new Date("2027-01-04T12:00:00Z")).weekKey` (un lundi → « 2027-W01 »).
2. Dans `src/lib/shop/rotation-catalogue.ts`, ajouter à `SHOP_ROTATION_CATALOGUE` des lignes `{ weekKey, kind, itemId, position }`, **sans prix** (il vient du code) :
   - `COSMETIC` : `itemId` d'un cosmétique en vente de `PROFILE_COSMETICS`, sauf une bannière, ou de `XP_SHOP_ITEMS` ;
   - `BOOSTER` : `itemId` fixe `tcg-booster` ;
   - `WEEKLY_CARD` : `itemId` = le `code` de la carte, au plus UNE par semaine. Si elle n'est pas éligible à la publication, elle n'est pas publiée (journal `shop-rotation`) et n'est pas remplacée.
3. Pas de doublon d'`itemId` ni de `position` dans une semaine.
4. `npx vitest run src/lib/shop/rotation-catalogue.test.ts` valide le fichier (`validateShopCatalogue`) ; son test « vide pour l'instant » est à adapter à la première saisie.

## Achat et inventaire (PR B)

Services seuls (actions : [API pour l'écran](#api-pour-lécran)). Interrupteur : `SHOP_ROTATION_ENABLED` (éteint = `disabled` / inventaire vide, aucune lecture ni écriture).

### Table `ShopPurchase` (migration `20261222110000_shop_purchase`, retour arrière dans `prisma/rollbacks/`)

`id`, `communityId`, `userId` (FK `User`, cascade), `weekKey`, `offerId` (FK `ShopOffer`, restrict), `kind`, `itemId`, `priceXp` (copie du prix UNITAIRE payé), `quantity` (exemplaires achetés, 1 par défaut ; migration `20261222140000_shop_purchase_quantity`). **UNIQUE (`communityId`, `userId`, `weekKey`, `itemId`)** : protection de dernier recours contre le double achat. Collectif (`communityId` obligatoire, client scopé), exportée et supprimée avec le compte.

Une ligne cumule les achats d'un article sur la semaine : `createdAt` est la date du premier, et le total payé vaut `priceXp × quantity` tant que le prix de l'offre n'est pas modifié à la main en base (une offre publiée est figée). Le détail par exemplaire (date, montant) est dans `XpEvent` et `BoosterLedger`.

### `purchaseShopOffer(userId, communityId, offerId, now?, alreadyPurchased = 0)` (`src/lib/shop/purchase-service.ts`)

Statuts : `purchased`, `already_owned`, `limit_reached`, `insufficient`, `not_current`, `disabled`, `invalid`, `busy`.

- Le prix est lu dans `ShopOffer.priceXp` DANS la transaction, jamais fourni par l'appelant. Seule une offre de la semaine COURANTE (`getShopWeek(now)`, Europe/Paris) s'achète ; l'aperçu et les semaines passées donnent `not_current`.
- Transaction calquée sur `buyShopItem` : délai 15 s, `lock_timeout` 8 s (`busy` sur 55P03, rien d'écrit), `lockCommunityProgress` (communauté ACTIVE et membre ACTIF, sinon `invalid`), `SELECT … FOR UPDATE` sur `CommunityMemberStats`.
- Débit par `spendXpBalance` : `xpBalance` SEUL (`xpTotal` et `xpLifetime` ne baissent jamais), ledger `SHOP_BALANCE_PURCHASE`, `sourceId` = `shop-offer:<weekKey>:<itemId>`, puis `:2` et `:3` pour les exemplaires suivants (le même pour l'octroi). Jamais de solde négatif.
- Un cosmétique de profil est refusé (`disabled`) quand `PROFILE_CUSTOMIZATION_ENABLED` est éteint, comme à la lecture.
- **Double clic** : l'appelant transmet `alreadyPurchased`, le nombre d'exemplaires déjà achetés cette semaine qu'il a **affiché** (`getWeeklyPurchases`). Sous verrou, s'il diffère du nombre réel, la réponse est `already_owned` sans débit : des requêtes identiques n'achètent qu'une fois. Une page doit donc envoyer la valeur affichée, jamais une valeur relue au moment du clic.
- **Limite** (`weeklyPurchaseLimit`) : 3 boosters, 1 carte, 1 de chaque cosmétique. Nombre annoncé exact mais limite atteinte : `limit_reached`, sans débit.
- Double achat : contrôle sous verrou (nombre acheté cette semaine, cosmétique déjà acheté, droit actif via `resolveOwnedIds`) puis UNIQUE ; un appel rejoué ou concurrent donne `already_owned` sans second débit. Un cosmétique déjà possédé (acheté en boutique permanente, gagné ou attribué) donne `already_owned` sans débit.
- `COSMETIC` : crée la ligne `CommunityMemberCosmetic` (si absente) et la ligne `ShopPurchase`.
- `BOOSTER` et `WEEKLY_CARD` : voir ci-dessous.

### `getWeeklyPurchases(userId, communityId, now?)` (`src/lib/shop/weekly-purchases-service.ts`)

Lecture seule : `{ enabled: false, items: [] }` si éteint, sinon `{ enabled: true, weekKey, items }` de `{ offerId, itemId, kind, purchased, limit }`, une entrée par offre publiée de la semaine courante, même jamais achetée. À appeler après `getShopRotation`, qui publie la semaine et masque ce qui n'est pas vendable. Un cosmétique acquis hors rotation compte 0 : sa possession se lit dans `getShopInventory`.

### Booster et carte de la semaine (PR E)

Le TCG donne l'article (`grantBoosterInTx`, `grantCardInTx` : [CARTES_OCTROI_BOUTIQUE.md](CARTES_OCTROI_BOUTIQUE.md)) dans la transaction d'achat, après le débit et avec le même `sourceId`, puis la ligne `ShopPurchase` est écrite. Débit, octroi et achat sont validés ensemble ou pas du tout. Exige `TCG_ENABLED` et la migration `20261222130000_card_grant_ledger`.

| Cas | Statut | Débit |
| --- | --- | --- |
| `TCG_ENABLED` éteint | `disabled` | non |
| Nombre déjà acheté différent de `alreadyPurchased` (double clic, page périmée) | `already_owned` | non |
| 3 boosters ou 1 carte déjà achetés cette semaine | `limit_reached` | non |
| Booster alors qu'aucune carte n'est tirable ([BOOSTERS_SANS_CARTE.md](BOOSTERS_SANS_CARTE.md)) | `no_cards` | non |
| Carte absente, inactive, exclusive ou qui n'est plus Légendaire (`isEligibleWeeklyCard`) | `invalid` | non |
| Octroi refusé : `tcg_disabled` | `disabled` | annulé |
| Octroi refusé : `already_granted` | `already_owned` | annulé |
| Octroi refusé : `not_active_member`, `card_unknown`, `card_inactive`, `card_exclusive` | `invalid` | annulé |
| Octroi refusé : `source_conflict` (cet achat a déjà donné une autre carte) | `invalid`, journal `shop-purchase` | annulé |

- **Carte déjà possédée** (booster, fabrication, semaine passée) : l'achat reste possible, c'est un exemplaire de plus.
- `ShopOffer.itemId` d'une carte est `Card.id` ; l'achat relit la carte et passe son `code` au TCG. La carte est verrouillée (`FOR SHARE`) pendant l'achat : une carte qui passe Mythique au même instant n'est pas vendue.
- Une erreur inattendue remonte : rien n'est écrit.

**Limite : 3 boosters de la rotation par joueur et par semaine** (décision de Maxime), en plus des 3 achats quotidiens du booster permanent, qu'elle ne consomme pas ; 1 seule carte. Pour la changer : `WEEKLY_BOOSTER_LIMIT` dans `src/lib/shop/config.ts`, rien d'autre. Le premier achat crée la ligne `ShopPurchase`, les suivants augmentent `quantity`.

### `getShopInventory(userId, communityId, now?)` (`src/lib/shop/inventory-service.ts`)

Liste des **cosmétiques** : un booster ou une carte achetés n'y figurent pas (possession lue dans le TCG : `BoosterBalance`, `CardInventory`), et `equipRotationCosmetic` répond `invalid` pour eux. Lecture seule, aucun nouveau drapeau : `{ enabled: false, items: [] }` si éteint, sinon `{ enabled: true, items }` de `{ itemId, source, kind, acquiredAt }`, une seule source par article (la plus précise) :

| source | origine |
| --- | --- |
| `ROTATION_PURCHASE` | ligne `ShopPurchase` de type `COSMETIC` |
| `SHOP_PURCHASE` | ligne `CommunityMemberCosmetic` sans achat de rotation (boutique XP permanente) |
| `EARNED` | droit `ProfileEntitlement` actif (gagné ou attribué) |
| `BOOSTER` | exclusif boosters, tant que le soutien est actif (`acquiredAt: null`) |

Règle de possession unique : `resolveOwnedIds`. Tri : plus récent d'abord.

### Tests

`purchase-service.test.ts` (base simulée : statuts, prix lu en base, semaine à l'heure de Paris, verrou) ; `purchase-service.integration.test.ts` (Postgres local : achats concurrents = un seul débit, insuffisant sans écriture, `xpTotal` / `xpLifetime` inchangés, solde = somme du ledger, semaine suivante refusée, communauté isolée, déjà possédé, interrupteur éteint, verrou externe = `busy`). Les prix des tests sont fictifs. `purchase-tcg.integration.test.ts` : booster et carte de la semaine (octroi, concurrence, refus après débit annulé, carte devenue non éligible, plafond quotidien intact, 3 boosters puis `limit_reached`, requêtes identiques simultanées, semaine suivante, isolation, export et suppression du compte).

## Équipement (PR C)

Services seuls dans `src/lib/shop/equip-service.ts` (actions : [API pour l'écran](#api-pour-lécran)), aucune page, aucune migration, aucun prix, aucune écriture d'XP. Interrupteur : `SHOP_ROTATION_ENABLED` (éteint = `disabled`, aucune lecture ni écriture).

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
- Pages.

### Tests

`equip-service.test.ts` (base simulée : délégation, statuts, interrupteur) ; `equip-service.integration.test.ts` (Postgres local : possédé, non possédé sans écriture, remplacement, déséquiper, article d'une semaine passée, gagné/booster, isolation par communauté, interrupteurs éteints, vitrine et autres types inchangés, aucune écriture d'XP).

### `id` dans `getShopRotation`

Les offres de `current` portent l'`id` de leur ligne `ShopOffer`, celui que `purchaseShopOffer` attend ; celles de `next` n'en ont pas. L'`id` d'une offre d'une autre semaine donne `not_current` à l'achat. Test : `shop-journey.integration.test.ts`.

## API pour l'écran

Mêmes conventions que les cartes ([CARTES_MISSIONS_ECRANS.md](CARTES_MISSIONS_ECRANS.md)) : `ScreenState` et `ActionResult` de `src/lib/session-member.ts`, membre et communauté pris dans la session. `SHOP_ROTATION_ENABLED` éteint : `{ state: "disabled" }` ou refus `disabled`, sans toucher ni à la session ni à la base.

**Lecture** (composant serveur) : `getWeeklyShopScreen()`, `src/app/profil/boutique/rotation-reads.ts`. Types dans `src/lib/shop/screen-reads.ts`, résultat sérialisable (dates ISO).

| Champ | Contenu |
| --- | --- |
| `xpBalance` | solde dépensable |
| `current` | `weekKey`, `endsAt` et `msRemaining` (compte à rebours), `offers` avec `id`, `owned`, `purchased` et `limit` (exemplaires de la semaine), `affordable`, `buyBlocker` (`null` = achetable, sinon `code` et `message`) |
| `next` | `weekKey`, `startsAt`, `notice`, `offers` sans `id` (non achetables) |
| `inventory` | cosmétiques possédés : `source`, `acquiredAt`, `equipped`, `canEquip` |
| `equipped` | choix enregistrés, un par type au plus |

- Chaque offre a `name`, `typeLabel`, `description`, `rarity` (carte seulement : un cosmétique n'a pas de rareté), et `cosmetic` ou `card` selon son type. Aperçu sur le profil : classe `pc-<itemId>`, ou `value` pour un article historique.
- **Aperçu de la semaine suivante** : calculé, jamais écrit. Il change si, avant lundi, un prix, le catalogue, la saisie manuelle, les cartes Légendaires ou un interrupteur change.
- La toute première lecture de la semaine publie la semaine COURANTE (règle du moteur) ; aucune autre écriture.

**Actions** (`src/app/profil/boutique/rotation-actions.ts`), appelées depuis un composant client, jamais pendant un rendu :

| Action | Effet | Limite |
| --- | --- | --- |
| `buyShopOfferAction({ offerId, alreadyPurchased })` | achète un exemplaire d'une offre de la semaine courante | 10 par minute |
| `equipShopCosmeticAction({ itemId })` | équipe, remplace celui du même type | 20 par minute (commune avec retirer) |
| `unequipShopCosmeticAction({ itemId })` | retire CET article ; s'il n'est pas équipé, rien ne change et la réponse est `ok` | idem |

- Succès : `{ ok: true }` ; les pages concernées sont revalidées, le nouveau solde vient de la lecture. Refus : `error` est une phrase affichable.
- `alreadyPurchased` : la valeur `purchased` AFFICHÉE. Double clic : un seul débit, le second appel envoie le même nombre et est refusé. Désactiver le bouton pendant l'attente.
- Le prix ne s'envoie jamais : une offre publiée est figée, donc le prix affiché est le prix débité. Page restée ouverte après le lundi 00:00 : refus « La boutique a changé de semaine ».

Test : `src/app/profil/boutique/rotation.integration.test.ts`.
