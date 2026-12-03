-- Favoris personnels de Potes : choix de la personne, sans demande d'ami et sans effet sur les permissions.
-- Migration ADDITIVE uniquement (création de table et d'index, aucune donnée existante touchée).
CREATE TABLE "PoteFavorite" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PoteFavorite_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PoteFavorite_ownerId_targetId_key" ON "PoteFavorite"("ownerId", "targetId");

CREATE INDEX "PoteFavorite_targetId_idx" ON "PoteFavorite"("targetId");

ALTER TABLE "PoteFavorite" ADD CONSTRAINT "PoteFavorite_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PoteFavorite" ADD CONSTRAINT "PoteFavorite_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
