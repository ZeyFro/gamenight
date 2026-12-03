-- Retour arrière MANUEL de 20261203203000_tournament_rules (jamais exécuté automatiquement).
-- Effet : supprime la colonne facultative "rules" ; les règlements saisis sur les tournois sont perdus.
-- Aucune autre colonne ni table n'est touchée.
-- Avant : revenir à un code antérieur à cette PR (sinon la création lit une colonne absente).
ALTER TABLE "Tournament" DROP COLUMN "rules";
