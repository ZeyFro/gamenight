import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import tailwind from "@tailwindcss/postcss";
import postcss from "postcss";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it } from "vitest";
import type { FactionStanding } from "@/lib/faction-war/rules";
import { LocalChromium } from "@/test-utils/local-chromium";
import { V6Factions } from "./V6Factions";

/** Nom le plus long permis, sans espace, avec les lettres les plus larges : rien ne doit déborder du téléphone. */
const LONG = "W".repeat(80);
const row = (teamId: string, rank: number | null): FactionStanding => ({ teamId, name: LONG, color: "#ff0000", emblem: "🐺", points: 600, members: 2, rank });
const standings = [row("a", 1), row("b", 2), row("c", 3), row("d", null)];

let browser: LocalChromium;
let css: string;
beforeAll(async () => {
  const file = resolve("src/app/globals.css");
  const built = await postcss([tailwind({ base: process.cwd() })]).process(readFileSync(file, "utf8"), { from: file });
  css = built.css + readFileSync(resolve("src/components/v6/v6-factions.css"), "utf8");
  browser = await LocalChromium.open();
}, 60_000);
afterAll(async () => { await browser?.close(); });

it.each([
  ["deux familles", 320, standings], ["deux familles", 390, standings], ["une seule en lice", 320, [row("a", 1), row("d", null)]],
] as const)("nom long, %s : aucun débordement à %ipx", async (_, width, rows) => {
  const markup = renderToStaticMarkup(<V6Factions screen={{
    teamsOpen: true, closing: false, sources: ["validatedSession"], family: { teamId: "a", name: LONG, color: null, emblem: null },
    war: { name: "Guerre de janvier 2027", endAt: new Date("2027-01-31T23:00:00Z"), daysLeft: 8, standings: [...rows] },
    me: { points: 210, today: 35, campPoints: 100, rank: 1, countsAt: null },
    camp: [{ userId: "u", name: LONG, avatar: null, points: 210, rank: 1, isMe: true }],
    last: { name: "Guerre de décembre 2026", standings: [...standings], reward: { points: 510, tier: 3, won: true } },
  }} />);
  await browser.render(`<!doctype html><html class="gn-v5"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style></head><body><main class="v6-main">${markup}</main></body></html>`, width, true);
  // La carte masque ce qui dépasse : on mesure chaque élément, pas seulement la page.
  const outside = await browser.evaluate<string[]>(`[...document.querySelectorAll(".v6-page *")].filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 && getComputedStyle(e).display !== "inline"; }).map(e => e.tagName + "." + e.className + " " + e.textContent.slice(0, 20))`);
  expect(outside).toEqual([]);
});
