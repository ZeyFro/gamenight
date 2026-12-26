// @vitest-environment node
// #1176 : après un redémarrage de la base du serveur maison, les connexions gardées sont mortes.
import { PrismaClient } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import { relireSiCoupee } from "@/lib/prisma-reconnect";

const BASE = process.env.TEST_DATABASE_URL;
const NOM = `gn_relance_${process.pid}`;

describe.skipIf(!BASE)("lecture après une coupure de la base", () => {
  const url = () => `${BASE}?connection_limit=10&application_name=${NOM}`;
  const temoin = new PrismaClient({ datasourceUrl: BASE });
  const clients: PrismaClient[] = [];
  afterAll(async () => {
    await Promise.all([temoin, ...clients].map((c) => c.$disconnect()));
  });

  async function ouvrirPuisCouper(client: PrismaClient) {
    clients.push(client);
    await Promise.all(Array.from({ length: 8 }, () => client.user.findMany({ take: 1 })));
    // Seulement les connexions de ce test.
    await temoin.$queryRaw`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = ${NOM}`;
    await new Promise((ok) => setTimeout(ok, 500));
  }
  const huitLectures = (client: PrismaClient) => Promise.all(Array.from({ length: 8 }, () => client.user.findMany({ take: 1 })));

  it("les lectures repartent sur une connexion neuve, sans erreur", async () => {
    const client = relireSiCoupee(new PrismaClient({ datasourceUrl: url() }), 10);
    await ouvrirPuisCouper(client);
    await expect(huitLectures(client)).resolves.toHaveLength(8);
  });

  it("une écriture n'est jamais rejouée", async () => {
    const client = relireSiCoupee(new PrismaClient({ datasourceUrl: url() }), 10);
    await ouvrirPuisCouper(client);
    await expect(client.user.updateMany({ where: { id: "absent" }, data: { id: "absent" } })).rejects.toMatchObject({ code: "P1017" });
  });
});
