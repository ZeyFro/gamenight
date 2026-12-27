// @vitest-environment node
// Essai de charge (H01) : il ne doit jamais sortir de la machine, ni y envoyer le cookie d'un membre.
import { spawn } from "node:child_process";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const SCRIPT = path.resolve(__dirname, "../../deploy/essai-charge.mjs");
const recues: Record<"local" | "autre", string[]> = { local: [], autre: [] };
const serveurs: Server[] = [];
const ports = { local: 0, autre: 0 };

beforeAll(async () => {
  for (const nom of ["local", "autre"] as const) {
    const serveur = createServer((req, res) => {
      recues[nom].push(req.url!);
      res.end("ok");
    });
    await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
    ports[nom] = (serveur.address() as { port: number }).port;
    serveurs.push(serveur);
  }
});
afterAll(() => serveurs.forEach((s) => s.close()));

function lancer(chemins: string) {
  return new Promise<{ code: number | null; sortie: string }>((ok) => {
    const p = spawn(process.execPath, [SCRIPT, `--url=http://127.0.0.1:${ports.local}`, `--chemins=${chemins}`, "--paralleles=1", "--duree=1"], {
      env: { PATH: process.env.PATH, GN_COOKIE: "membre=essai" } as unknown as NodeJS.ProcessEnv,
    });
    let sortie = "";
    p.stdout.on("data", (d) => (sortie += d));
    p.stderr.on("data", (d) => (sortie += d));
    p.on("close", (code) => ok({ code, sortie }));
  });
}

describe("essai de charge", { timeout: 20_000 }, () => {
  it.each(["//127.0.0.1:PORT/x", "/\\\\127.0.0.1:PORT/x", "http://127.0.0.1:PORT/x", "/,//127.0.0.1:PORT/x"])(
    "refuse un chemin qui vise un autre hôte (%s), sans rien envoyer",
    async (chemins) => {
      const { code } = await lancer(chemins.replace("PORT", String(ports.autre)));
      expect(code).toBe(2);
      expect(recues.autre).toEqual([]);
    },
  );

  it("garde les paramètres d'un chemin (?tab=history)", async () => {
    recues.local = [];
    const { code, sortie } = await lancer("/sessions?tab=history&a=1");
    expect(code, sortie).toBe(0);
    expect(recues.local[0]).toBe("/sessions?tab=history&a=1");
  });
});
