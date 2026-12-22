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
