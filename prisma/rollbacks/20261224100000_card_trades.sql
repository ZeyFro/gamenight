-- Retour arrière MANUEL de 20261224100000_card_trades (jamais exécuté automatiquement).
-- Supprime les offres d'échange, les signalements et les blocages : le contenu est PERDU (un joueur bloqué pourrait de nouveau proposer un
-- échange). Les cartes déjà échangées restent dans "CardInventory". Préférer éteindre CARD_TRADES_ENABLED et laisser les tables en place.
DROP TABLE IF EXISTS "CardTradeReport";
DROP TABLE IF EXISTS "CardTrade";
DROP TABLE IF EXISTS "UserBlock";
DROP TYPE IF EXISTS "CardTradeReportReason";
DROP TYPE IF EXISTS "CardTradeStatus";
