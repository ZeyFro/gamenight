import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEAM_INVITE_LINK_WINDOW_MS, createTeamInviteToken, teamInviteLinkUrl, verifyTeamInviteToken } from "./team-invite-link";

const NOW = Date.UTC(2026, 11, 6, 12, 0);

describe("lien d'invitation d'équipe : jeton signé", () => {
  beforeEach(() => { vi.stubEnv("AUTH_SECRET", "secret-de-test-assez-long-0123456789"); });
  afterEach(() => { vi.unstubAllEnvs(); });

  it("rend l'identifiant de l'équipe pour un jeton authentique, et le même jeton pendant la fenêtre", () => {
    const token = createTeamInviteToken("clteam123", NOW)!;
    expect(token).toMatch(/^clteam123\.[0-9a-z]+\.[A-Za-z0-9_-]{32}$/);
    expect(verifyTeamInviteToken(token, NOW)).toBe("clteam123");
    expect(createTeamInviteToken("clteam123", NOW + 60_000)).toBe(token);
  });

  it("refuse un jeton falsifié : autre équipe, signature modifiée, fenêtre modifiée, forme invalide", () => {
    const token = createTeamInviteToken("clteam123", NOW)!;
    const [, window, mac] = token.split(".");
    expect(verifyTeamInviteToken(`clteam999.${window}.${mac}`, NOW)).toBeNull();
    expect(verifyTeamInviteToken(`clteam123.${window}.${mac.slice(0, -1)}${mac.endsWith("a") ? "b" : "a"}`, NOW)).toBeNull();
    expect(verifyTeamInviteToken(`clteam123.${(parseInt(window, 36) + 1).toString(36)}.${mac}`, NOW)).toBeNull();
    for (const bad of ["", "x", "a.b", "a.b.c", `${token}.extra`, "../etc/passwd", `clteam123..${mac}`]) {
      expect(verifyTeamInviteToken(bad, NOW)).toBeNull();
    }
  });

  it("ne vaut que pour la fenêtre courante et la précédente : le lien expire seul", () => {
    const token = createTeamInviteToken("clteam123", NOW)!;
    expect(verifyTeamInviteToken(token, NOW + TEAM_INVITE_LINK_WINDOW_MS)).toBe("clteam123");
    expect(verifyTeamInviteToken(token, NOW + 2 * TEAM_INVITE_LINK_WINDOW_MS)).toBeNull();
    // Un jeton daté du futur (fenêtre suivante) n'est jamais accepté.
    const future = createTeamInviteToken("clteam123", NOW + 2 * TEAM_INVITE_LINK_WINDOW_MS)!;
    expect(verifyTeamInviteToken(future, NOW)).toBeNull();
  });

  it("change quand le secret change (jeton d'un autre secret refusé)", () => {
    const token = createTeamInviteToken("clteam123", NOW)!;
    vi.stubEnv("AUTH_SECRET", "un-autre-secret-assez-long-9876543210");
    expect(verifyTeamInviteToken(token, NOW)).toBeNull();
  });

  it("échoue fermé sans secret ou avec un secret trop court", () => {
    const token = createTeamInviteToken("clteam123", NOW)!;
    vi.stubEnv("AUTH_SECRET", "");
    expect(createTeamInviteToken("clteam123", NOW)).toBeNull();
    expect(verifyTeamInviteToken(token, NOW)).toBeNull();
    vi.stubEnv("AUTH_SECRET", "court");
    expect(createTeamInviteToken("clteam123", NOW)).toBeNull();
  });

  it("refuse de signer un identifiant qui n'est pas un identifiant d'équipe", () => {
    expect(createTeamInviteToken("a.b", NOW)).toBeNull();
    expect(createTeamInviteToken("", NOW)).toBeNull();
  });

  it("construit l'adresse à copier depuis l'origine publique", () => {
    vi.stubEnv("AUTH_URL", "https://gamenight.example/");
    expect(teamInviteLinkUrl("tok.en.x")).toBe("https://gamenight.example/equipes/rejoindre/tok.en.x");
  });
});
