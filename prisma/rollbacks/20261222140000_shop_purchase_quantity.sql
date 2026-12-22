-- Retour arrière MANUEL de 20261222140000_shop_purchase_quantity (jamais exécuté automatiquement).
-- Supprime le nombre d'exemplaires achetés : chaque ligne redevient « un achat », sans perte d'XP ni de booster (les registres XpEvent et BoosterLedger gardent une ligne par exemplaire).
-- Revenir AVANT au code précédent : le code qui lit "quantity" échoue sans la colonne. Préférer laisser la colonne en place (l'ancien code l'ignore, sa valeur par défaut est 1).
ALTER TABLE "ShopPurchase" DROP COLUMN IF EXISTS "quantity";
