import { PrismaPg } from "@prisma/adapter-pg";

// Le mode historique reste inchangé tant que le serveur maison n'est pas activé.
export function postgresOptions(driver: string | undefined, connectionString: string | undefined) {
  if (driver === undefined || driver === "neon") return null;
  if (driver !== "pg") throw new Error("GAMENIGHT_DB_DRIVER invalide (pg ou neon).");
  if (!connectionString || !/^postgres(?:ql)?:\/\//.test(connectionString)) {
    throw new Error("Le pilote pg exige une DATABASE_URL PostgreSQL.");
  }
  return { adapter: new PrismaPg({ connectionString }) };
}
