-- Retour arrière MANUEL de 20261222110000_shop_purchase (jamais exécuté automatiquement).
-- Supprime la table des achats de la boutique tournante : les achats déjà faits (XP débités, cosmétiques déjà inscrits dans CommunityMemberCosmetic) ne sont PAS annulés, seul le registre (semaine, prix payé) est perdu.
-- Préférer laisser la table en place (l'ancien code l'ignore) et couper l'interrupteur SHOP_ROTATION_ENABLED.
-- Pour remettre la fonction, la migration suivante est aussi à rejouer (docs/MIGRATIONS.md) :
-- rejouer : 20261222140000_shop_purchase_quantity
DROP TABLE IF EXISTS "ShopPurchase";
