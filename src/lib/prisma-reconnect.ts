import type { PrismaClient } from "@prisma/client";

// Serveur maison : quand la base redémarre, les connexions déjà ouvertes sont mortes et chacune échoue une fois
// (« P1017 Server has closed the connection »). Une lecture se rejoue sans risque ; une écriture a peut-être été faite.
const LECTURES = new Set(["findUnique", "findUniqueOrThrow", "findFirst", "findFirstOrThrow", "findMany", "count", "aggregate", "groupBy"]);

export function relireSiCoupee(client: PrismaClient, essais: number): PrismaClient {
  return client.$extends({
    query: {
      $allModels: {
        async $allOperations({ operation, args, query }) {
          for (let essai = 0; ; essai++) {
            try {
              return await query(args);
            } catch (error) {
              if (essai >= essais || !LECTURES.has(operation) || (error as { code?: string }).code !== "P1017") throw error;
            }
          }
        },
      },
    },
  }) as unknown as PrismaClient;
}
