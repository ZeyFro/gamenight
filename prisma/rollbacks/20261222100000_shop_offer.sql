-- Retour arrière MANUEL de 20261222100000_shop_offer (jamais exécuté automatiquement).
-- Supprime la table des offres de la boutique tournante : c'est une copie du fichier src/lib/shop/rotation-catalogue.ts, rien d'autre n'est perdu à ce stade (PR A).
-- Préférer laisser la table en place (l'ancien code l'ignore) et couper l'interrupteur SHOP_ROTATION_ENABLED.
-- ShopPurchase (PR B) référence ShopOffer : elle est supprimée aussi, les achats enregistrés sont perdus (comme avec 20261222110000_shop_purchase.sql).
-- Pour remettre la fonction, les migrations suivantes sont aussi à rejouer (docs/MIGRATIONS.md) :
-- rejouer : 20261222110000_shop_purchase
-- rejouer : 20261222140000_shop_purchase_quantity
DROP TABLE IF EXISTS "ShopPurchase";
DROP TABLE IF EXISTS "ShopOffer";
