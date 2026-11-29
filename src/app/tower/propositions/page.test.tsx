import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ overview: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: async () => ({ id: "me" }) }));
vi.mock("@/lib/tower-challenge-proposals", () => ({ getTowerProposalOverview: mocks.overview, getTowerProposalsCommunityId: async () => "community" }));
vi.mock("./actions", () => ({ proposeTowerChallengeAction: vi.fn() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw Error("NOT_FOUND"); }, redirect: (url: string) => { throw Error(`REDIRECT:${url}`); } }));
import TowerProposalsPage from "./page";

const base = { status: "OVERVIEW", eligible: false, block: "not_ranker", mine: [], champion: null };
const render = async () => renderToStaticMarkup(await TowerProposalsPage({ searchParams: Promise.resolve({}) }));

beforeEach(() => vi.clearAllMocks());

describe("/tower/propositions : droit du champion", () => {
  it("non Ranker sans titre : pas de formulaire", async () => {
    mocks.overview.mockResolvedValue(base);
    const html = await render();
    expect(html).not.toContain("name=\"title\"");
    expect(html).not.toContain("Droit du champion");
  });

  it("champion non Ranker : formulaire ouvert, droit transmis d'office", async () => {
    mocks.overview.mockResolvedValue({ ...base, champion: { seasonName: "S1 · 2026-2027", available: true } });
    const html = await render();
    expect(html).toContain("Droit du champion · S1 · 2026-2027");
    expect(html).toContain("name=\"title\"");
    expect(html).toContain("type=\"hidden\" name=\"champion\" value=\"1\"");
  });

  it("champion Ranker : case à cocher, même quand ses quotas sont atteints", async () => {
    mocks.overview.mockResolvedValue({ ...base, eligible: true, block: "daily_limit", champion: { seasonName: "S1 · 2026-2027", available: true } });
    const html = await render();
    expect(html).toMatch(/type="checkbox"[^>]*name="champion" value="1"/);
    expect(html).not.toMatch(/<button[^>]*\sdisabled=""/);
  });

  it("droit déjà utilisé : signalé, plus de formulaire pour un non-Ranker", async () => {
    mocks.overview.mockResolvedValue({ ...base, champion: { seasonName: "S1 · 2026-2027", available: false } });
    const html = await render();
    expect(html).toContain("déjà été utilisé");
    expect(html).not.toContain("name=\"title\"");
  });
});
