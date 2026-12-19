-- Retour arrière MANUEL de 20261219230000_xp_lifetime (jamais exécuté automatiquement).
-- Effet : supprime la colonne de l'XP à vie ; les valeurs sont perdues, le niveau et le grade reviennent à l'XP de saison avec l'ancien code.
-- À jouer APRÈS être revenu à un code antérieur à cette migration; le code courant attend cette colonne.
ALTER TABLE "CommunityMemberStats" DROP COLUMN "xpLifetime";
