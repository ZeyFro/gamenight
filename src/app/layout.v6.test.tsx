import { isValidElement, type ReactNode } from "react";
import { afterEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as null | { id: string; soundEnabled: boolean } }));
vi.mock("server-only", () => ({}));
vi.mock("next/font/google", () => ({ DM_Sans: () => ({ variable: "" }), Space_Grotesk: () => ({ variable: "" }), Geist_Mono: () => ({ variable: "" }) }));
vi.mock("@/app/pseudo-fonts", () => ({ pseudoFontVariables: "" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/onboarding", () => ({ getOnboardingProgress: async () => null, missingOnboardingSteps: () => [] }));
vi.mock("@/lib/onboarding-reminder", () => ({ enqueueOnboardingReminder: vi.fn() }));
vi.mock("@/lib/home-whats-new", () => ({ latestWhatsNewAt: async () => null }));
vi.mock("@/components/Header", () => ({ Header: function Header() { return null; } }));
vi.mock("@/components/v6/V6Frame", () => ({ V6Frame: function V6Frame() { return null; } }));

import RootLayout from "./layout";

afterEach(() => vi.unstubAllEnvs());

async function parts(env: { NEW_DESIGN_ENABLED?: string; V6_ENABLED?: string }, user: typeof state.user): Promise<string[]> {
  for (const name of ["NEW_DESIGN_ENABLED", "V6_ENABLED"] as const) vi.stubEnv(name, env[name] ?? "");
  state.user = user;
  const names: string[] = [];
  (function walk(node: ReactNode): void {
    if (Array.isArray(node)) return node.forEach(walk);
    if (!isValidElement<{ children?: ReactNode }>(node)) return;
    names.push(typeof node.type === "string" ? node.type : (node.type as { name?: string }).name ?? "");
    walk(node.props.children);
  })(await RootLayout({ children: "page" }));
  return names;
}
const member = { id: "membre", soundEnabled: false };
const CURRENT = ["SkyBackground", "Header", "main", "SectionTabs", "BottomNav", "GuideFab"];

it("éteint : le cadre actuel, sans V6", async () => {
  for (const env of [{ NEW_DESIGN_ENABLED: "true" }, { NEW_DESIGN_ENABLED: "true", V6_ENABLED: "1" }]) {
    const names = await parts(env, member);
    expect(names).toEqual(expect.arrayContaining(CURRENT));
    expect(names).not.toContain("V6Frame");
  }
  expect(await parts({ V6_ENABLED: "true" }, member)).toEqual(expect.arrayContaining(["MotionBackground", "Header", "BottomNav"]));
  expect(await parts({ V6_ENABLED: "true" }, member)).not.toContain("V6Frame");
});

it("allumé : le cadre V6 remplace l'ancien et garde le reste", async () => {
  const names = await parts({ NEW_DESIGN_ENABLED: "true", V6_ENABLED: "true" }, member);
  expect(names).toEqual(expect.arrayContaining(["V6Frame", "PageTransition", "OfflineBanner", "CelebrationConfetti"]));
  expect(names.filter((name) => CURRENT.includes(name))).toEqual([]);
});

it("allumé sans membre connecté : la page de connexion ne change pas", async () => {
  const on = await parts({ NEW_DESIGN_ENABLED: "true", V6_ENABLED: "true" }, null);
  expect(on).toEqual(await parts({ NEW_DESIGN_ENABLED: "true" }, null));
  expect(on).toContain("Header");
});
