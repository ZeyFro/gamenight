import { describe, expect, it } from "vitest";
import {
  MAX_PENDING_TEAM_INVITATIONS,
  TEAM_COMMAND_MAX_MEMBERS,
  TEAM_DISSOLVE_CONFIRM_TTL_MS,
  TEAM_INVITATION_TTL_MS,
  TEAM_TITLE_MAX,
  displayTeamTitle,
  parseTeamName,
  parseTeamTitle,
  teamCapacity,
  teamLeaveBlockMessage,
} from "./community-team-command-rules";
import { MAX_MEMBERS_PER_SPACE } from "./discord-team-spaces";

describe("limites d'une équipe de 30 à 50 joueurs", () => {
  it("la taille maximale égale celle du salon privé (50) et reste sous les 100 surcharges de permission de Discord", () => {
    expect(TEAM_COMMAND_MAX_MEMBERS).toBe(50);
    expect(TEAM_COMMAND_MAX_MEMBERS).toBe(MAX_MEMBERS_PER_SPACE);
    // 50 surcharges nominatives + @everyone + le bot : très en dessous de la limite de 100 surcharges par salon.
    expect(TEAM_COMMAND_MAX_MEMBERS + 2).toBeLessThan(100);
  });

  it("l'invitation en série de 49 membres n'est pas freinée par le plafond d'invitations en attente", () => {
    expect(MAX_PENDING_TEAM_INVITATIONS).toBeGreaterThanOrEqual(TEAM_COMMAND_MAX_MEMBERS - 1);
    expect(TEAM_INVITATION_TTL_MS).toBe(7 * 24 * 60 * 60 * 1000);
    expect(TEAM_DISSOLVE_CONFIRM_TTL_MS).toBe(5 * 60 * 1000);
  });
});

describe("parseTeamName", () => {
  it.each([["Apex Squad", "Apex Squad"], ["  Les   Loups  ", "Les Loups"], ["Dr. Mario & co", "Dr. Mario & co"], ["Équipe 42", "Équipe 42"]])(
    "accepte %j", (raw, expected) => expect(parseTeamName(raw)).toEqual({ ok: true, value: expected }),
  );

  it.each([
    ["trop court", "ab"], ["trop long", "x".repeat(33)], ["mention", "@everyone"], ["mention dans le nom", "Les @here"],
    ["salon", "#general"], ["lien", "https://discord.gg/abc"], ["domaine", "monsite.com"], ["discord.gg", "discord.gg"],
    ["mise en forme", "**Gras**"], ["souligné", "a_b_c"], ["retour à la ligne seul", "\n\n"], ["balise", "<@123456789012345678>"], ["vide", "   "],
  ])("refuse : %s", (_label, raw) => {
    const result = parseTeamName(raw);
    expect(result.ok).toBe(false);
  });

  it("neutralise les contrôles invisibles et les retours à la ligne", () => {
    expect(parseTeamName("Les​Loups\nBleus")).toEqual({ ok: true, value: "Les Loups Bleus" });
  });
});

describe("parseTeamTitle", () => {
  it("chef, adjoint et membre (casse libre) ; membre efface le titre", () => {
    expect(parseTeamTitle("CHEF")).toEqual({ ok: true, value: "Chef" });
    expect(parseTeamTitle("adjoint")).toEqual({ ok: true, value: "Adjoint" });
    expect(parseTeamTitle("Membre")).toEqual({ ok: true, value: null });
  });

  it("texte libre court, nettoyé", () => {
    expect(parseTeamTitle("  Maître   des  quêtes ")).toEqual({ ok: true, value: "Maître des quêtes" });
    expect(parseTeamTitle("x".repeat(TEAM_TITLE_MAX))).toMatchObject({ ok: true });
  });

  it.each([["trop long", "x".repeat(TEAM_TITLE_MAX + 1)], ["mention", "@everyone"], ["mention de salon", "#hall"], ["lien", "https://x.fr/a"], ["domaine", "gamenight.fr"], ["vide", " "], ["balise", "<@1>"]])(
    "refuse : %s", (_label, raw) => expect(parseTeamTitle(raw).ok).toBe(false),
  );
});

describe("displayTeamTitle", () => {
  it("le titre posé, sinon Chef pour le responsable et Membre pour les autres", () => {
    expect(displayTeamTitle("Adjoint", false)).toBe("Adjoint");
    expect(displayTeamTitle(null, true)).toBe("Chef");
    expect(displayTeamTitle(undefined, false)).toBe("Membre");
  });
});

describe("teamLeaveBlockMessage (réutilisable par le site)", () => {
  it("défi en cours : dit quoi faire (le terminer ou demander son retrait à l'arbitre, puis réessayer)", () => {
    const generic = teamLeaveBlockMessage("active_challenges");
    expect(generic).toContain("défi de famille en cours");
    expect(generic).toContain("/tower-admin retirer-defi");
    expect(teamLeaveBlockMessage("active_challenges", { challengeTitle: "Joue 1 partie" })).toContain("« Joue 1 partie »");
  });

  it("signalement ou contestation ouverts : attendre la clôture ou écrire au staff", () => {
    const message = teamLeaveBlockMessage("open_report_or_appeal");
    expect(message).toContain("signalement ou une contestation");
    expect(message).toContain("réessaie");
  });

  it("dernier membre : la voie dépend du créateur (commande) ou non (site)", () => {
    expect(teamLeaveBlockMessage("confirm_dissolution", { isCreator: true })).toContain("`/famille dissoudre`");
    const other = teamLeaveBlockMessage("confirm_dissolution", { isCreator: false });
    expect(other).toContain("GameNight");
    expect(other).not.toContain("`/famille dissoudre`");
  });

  it("seul dans l'équipe : propose la dissolution", () => {
    expect(teamLeaveBlockMessage("leader")).toContain("dissoudre");
  });

  it("chaque motif a un message non vide, sans mention", () => {
    for (const reason of ["active_challenges", "open_report_or_appeal", "confirm_dissolution", "leader"] as const) {
      const message = teamLeaveBlockMessage(reason);
      expect(message.length).toBeGreaterThan(20);
      expect(message).not.toMatch(/@everyone|@here|<@/);
    }
  });
});

describe("capacité effective d'une équipe (règle des 50)", () => {
  it("n'est jamais plafonnée par l'ancienne valeur 2 à 8 d'une équipe existante", () => {
    for (const legacy of [2, 4, 6, 8]) expect(teamCapacity(legacy)).toBe(TEAM_COMMAND_MAX_MEMBERS);
    expect(TEAM_COMMAND_MAX_MEMBERS).toBe(50);
  });

  it("garde une valeur supérieure : aucune équipe existante n'est réduite", () => {
    expect(teamCapacity(50)).toBe(50);
    expect(teamCapacity(80)).toBe(80);
  });
});
