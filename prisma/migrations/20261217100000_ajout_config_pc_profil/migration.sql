-- Config PC facultative sur le profil (retour utilisateur 16/12, point 8) : table 1-1 par utilisateur,
-- champs texte libre optionnels (processeur, carte graphique, RAM, écran/périphériques).
-- CreateTable
CREATE TABLE "UserPcConfig" (
    "userId" TEXT NOT NULL,
    "cpu" VARCHAR(120),
    "gpu" VARCHAR(120),
    "ram" VARCHAR(120),
    "peripherals" VARCHAR(500),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserPcConfig_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "UserPcConfig" ADD CONSTRAINT "UserPcConfig_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
