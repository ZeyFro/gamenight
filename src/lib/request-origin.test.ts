import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { requestOrigin } from "./app-url";

const demande = new Request("https://localhost:3000/api/x");

describe("requestOrigin (#1137)", () => {
  it("serveur maison : AUTH_URL en https, sans chemin", () => {
    expect(requestOrigin(demande, { AUTH_URL: "https://gamenight.recette.test/" })).toBe("https://gamenight.recette.test");
  });
  it("Vercel, développement ou AUTH_URL en http : l'adresse de la demande, comme avant", () => {
    for (const env of [{}, { AUTH_URL: "http://localhost:3000" }, { AUTH_URL: "https://prod.example", VERCEL_ENV: "preview" }, { AUTH_URL: "https://prod.example", VERCEL_URL: "x.vercel.app" }]) {
      expect(requestOrigin(demande, env)).toBe("https://localhost:3000");
    }
  });
  it("aucune route ne construit une adresse depuis l'origine de la demande", () => {
    const api = path.resolve(__dirname, "../app/api");
    const fautives = (readdirSync(api, { recursive: true }) as string[])
      .filter((f) => f.endsWith("route.ts"))
      .filter((f) => /nextUrl\.origin|nextUrl\.protocol|new URL\((request|req)\.url\)\.origin|,\s*(request|req)\.url\)/.test(readFileSync(path.join(api, f), "utf8")));
    expect(fautives).toEqual([]);
  });
});
