-- Retour arrière MANUEL de la migration 20261202090000_potes_favoris.
-- Ne supprime que les favoris personnels de Potes : aucune autre table, aucun compte, aucune amitié.
-- À n'exécuter qu'après accord explicite du propriétaire (jamais depuis le build ni un workflow).
DROP TABLE IF EXISTS "PoteFavorite";
