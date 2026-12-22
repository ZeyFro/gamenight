-- Retour arrière MANUEL de 20261222100000_shop_offer (jamais exécuté automatiquement).
-- Supprime la table des offres de la boutique tournante : c'est une copie du fichier src/lib/shop/rotation-catalogue.ts, rien d'autre n'est perdu à ce stade (PR A).
-- Préférer laisser la table en place (l'ancien code l'ignore) et couper l'interrupteur SHOP_ROTATION_ENABLED.
DROP TABLE IF EXISTS "ShopOffer";
