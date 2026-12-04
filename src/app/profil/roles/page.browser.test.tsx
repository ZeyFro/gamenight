import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { LocalChromium } from "@/test-utils/local-chromium";

const mocks = vi.hoisted(() => ({ loadView: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: vi.fn().mockResolvedValue({ id: "u1" }) }));
vi.mock("@/lib/discord-game-roles", () => ({ loadGameRolesView: mocks.loadView }));
vi.mock("./actions", () => ({ saveGameRolesAction: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn(), usePathname: () => "/profil/roles" }));

import GameRolesPage from "./page";
import { ProfilTabs } from "@/components/ProfilTabs";

let browser: LocalChromium;
let html: string;
beforeAll(async () => {
  const names = ["Minecraft", "Deadlock", "Gaming", "Otaku", "Mudae", "Casino", "Sondage", "Un rôle au nom exagérément long qui ne doit jamais faire déborder la page sur téléphone", "Superlongmotsansespacesquidoitselimitersurlaligne".repeat(2)];
  mocks.loadView.mockResolvedValue({
    status: "ready",
    usesSeparator: true,
    rows: names.map((name, index) => ({ id: `1000000000000000${String(index).padStart(2, "0")}`, name, owned: index % 2 === 0, assignable: index !== 5 })),
  });
  const file = resolve("src/app/globals.css");
  const css = await postcss([tailwind({ base: process.cwd() })]).process(readFileSync(file, "utf8"), { from: file });
  const markup = renderToStaticMarkup(
    <div className="flex flex-col gap-4 px-4 sm:px-6">
      <ProfilTabs />
      {await GameRolesPage()}
    </div>,
  );
  html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body class="gn-authenticated"><main class="gn-main">${markup}</main></body></html>`;
  browser = await LocalChromium.open();
}, 90000);
afterAll(async () => {
  await browser?.close();
});

const SCRIPT = `(() => {
  const rows = [...document.querySelectorAll('ul[aria-label="Rôles de jeu"] label')].map(l => { const r = l.getBoundingClientRect(); return { right: r.right, height: r.height }; });
  return { docOverflow: document.documentElement.scrollWidth - innerWidth, rows: rows.length, maxRight: Math.max(...rows.map(r => r.right)), minHeight: Math.min(...rows.map(r => r.height)), width: innerWidth };
})()`;

it.each([320, 390, 768])("la page des rôles de jeu ne déborde pas à %ipx et garde des cibles tactiles de 44 px", async (width) => {
  await browser.render(html, width, true);
  const result = await browser.evaluate<{ docOverflow: number; rows: number; maxRight: number; minHeight: number; width: number }>(SCRIPT);
  expect(result.rows).toBe(9);
  expect(result.docOverflow).toBeLessThanOrEqual(0);
  expect(result.maxRight).toBeLessThanOrEqual(result.width);
  expect(result.minHeight).toBeGreaterThanOrEqual(44);
});
