import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { LocalChromium } from "@/test-utils/local-chromium";

// Seules les entrées serveur/routage sont fictives : le vrai Header, le vrai sélecteur et le vrai CSS sont conservés.
const NAME = "The 1 Percent Gaming Club";
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "fixture", discordName: "Recette", discordAvatar: null, color: "blue", xpTotal: 100, xpLifetime: 100 }) }));
vi.mock("@/lib/notifications", () => ({ getUnreadNotificationCount: async () => 0, listRecentNotifications: async () => [], groupNotifications: async () => [] }));
vi.mock("@/lib/chat", () => ({ getChatMessages: async () => [] }));
vi.mock("@/lib/community-picker", () => ({
  isCommunityPickerEnabled: () => true,
  listPickableCommunities: async () => [{ id: "a", name: "The 1 Percent Gaming Club", slug: "a" }, { id: "b", name: "Autre serveur", slug: "b" }],
  getActiveCommunityState: async () => ({ kind: "chosen", communityId: "a" }),
}));
vi.mock("@/lib/community-read-context", () => ({ withCommunityReadContext: (render: () => unknown) => render() }));
vi.mock("@/lib/home-whats-new", () => ({ latestWhatsNewAt: async () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
vi.mock("@/app/notifications-actions", () => ({ markAllNotificationsReadAction: vi.fn() }));
vi.mock("@/app/chat/actions", () => ({ getChatMessagesAction: vi.fn(), sendChatMessageAction: vi.fn(), toggleReactionAction: vi.fn() }));
vi.mock("@/app/serveurs/actions", () => ({ changeCommunityAction: vi.fn() }));
import { Header } from "./Header";

let browser: LocalChromium;
let html: string;
beforeAll(async () => {
  const file = resolve("src/app/globals.css");
  const css = await postcss([tailwind({ base: process.cwd() })]).process(readFileSync(file, "utf8"), { from: file });
  const markup = renderToStaticMarkup(await Header());
  html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css.css}</style></head><body>${markup}</body></html>`;
  browser = await LocalChromium.open();
}, 120_000);
afterAll(async () => { await browser?.close(); });

type Measurement = { overflow: boolean; height: number; selectWidth: number; textWidth: number; fullName: string | null; menuVisible: boolean };
async function measure(width: number) {
  await browser.render(html, width, true);
  return browser.evaluate<Measurement>(`(() => {
    const select = document.querySelector('header select');
    if (!select) throw Error('Sélecteur de serveur absent');
    const probe = document.createElement('span');
    const style = getComputedStyle(select);
    probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font:'+style.font;
    probe.textContent = select.options[select.selectedIndex].text;
    document.body.appendChild(probe);
    const rect = select.getBoundingClientRect();
    return { overflow: document.documentElement.scrollWidth > innerWidth, height: rect.height, selectWidth: rect.width,
      textWidth: probe.getBoundingClientRect().width, fullName: select.getAttribute('title'),
      menuVisible: !!document.querySelector('header button[aria-label="Ouvrir le menu"]')?.getBoundingClientRect().width };
  })()`);
}

it.each([320, 390])("le sélecteur de serveur affiche le nom complet, sans débordement, avec une cible >= 44 px à %ipx", async width => {
  const result = await measure(width);
  expect(result.overflow).toBe(false);
  expect(result.height).toBeGreaterThanOrEqual(44);
  expect(result.fullName).toBe(NAME);
  expect(result.menuVisible).toBe(true);
  // La zone de texte du <select> (largeur moins flèche et marges internes, ~40 px) doit contenir le nom en entier.
  expect(result.selectWidth - 40).toBeGreaterThanOrEqual(result.textWidth);
});
