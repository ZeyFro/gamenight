import { describe, expect, it } from "vitest";
import { teamLeaveBlockMessage } from "./community-team-command-rules";
import {
  TEAM_SITE_ANSWER_MESSAGES,
  TEAM_SITE_INVITE_MESSAGES,
  TEAM_SITE_RESULTS,
  TEAM_SITE_TITLE_MESSAGES,
} from "./community-team-site-rules";

describe("messages de la page Équipes", () => {
  it("le départ refusé reprend EXACTEMENT les textes de /equipe quitter (fonction partagée)", () => {
    expect(TEAM_SITE_RESULTS.active_challenges).toBe(teamLeaveBlockMessage("active_challenges"));
    expect(TEAM_SITE_RESULTS.open_report_or_appeal).toBe(teamLeaveBlockMessage("open_report_or_appeal"));
    expect(TEAM_SITE_RESULTS.confirm_dissolution).toBe(teamLeaveBlockMessage("confirm_dissolution", { isCreator: false }));
    expect(TEAM_SITE_RESULTS.leader).toBe(teamLeaveBlockMessage("leader"));
    expect(TEAM_SITE_RESULTS.active_challenges).toContain("termine-le ou demande son retrait à l’arbitre");
  });

  it("chaque issue d'invitation, de réponse et de titre a un message, et il est préfixé dans les résultats", () => {
    for (const code of Object.keys(TEAM_SITE_INVITE_MESSAGES)) expect(TEAM_SITE_RESULTS[`invite_${code}`]).toBe(TEAM_SITE_INVITE_MESSAGES[code as keyof typeof TEAM_SITE_INVITE_MESSAGES]);
    for (const code of Object.keys(TEAM_SITE_ANSWER_MESSAGES)) expect(TEAM_SITE_RESULTS[`answer_${code}`]).toBeTruthy();
    for (const code of Object.keys(TEAM_SITE_TITLE_MESSAGES)) expect(TEAM_SITE_RESULTS[`title_${code}`]).toBeTruthy();
    // Toutes les issues de `inviteToTeam` + du chemin partagé sont couvertes (sinon l'inviteur ne verrait aucun message).
    for (const code of [
      "invited", "already_invited", "unavailable", "no_team", "self", "invitee_unknown", "invitee_not_member", "already_member",
      "invitee_in_team", "cooldown", "full", "too_many_pending", "dm_off", "delivery_off", "rate", "queue_error",
    ]) expect(TEAM_SITE_INVITE_MESSAGES).toHaveProperty(code);
  });

  it("le site ne renvoie jamais vers une commande Discord à taper, sauf dans le texte partagé de départ", () => {
    const own = [...Object.values(TEAM_SITE_INVITE_MESSAGES), ...Object.values(TEAM_SITE_ANSWER_MESSAGES), ...Object.values(TEAM_SITE_TITLE_MESSAGES)];
    for (const message of own) expect(message).not.toContain("`/");
  });

  it("les titres sont dits honorifiques", () => {
    expect(TEAM_SITE_TITLE_MESSAGES.set).toContain("aucun droit");
    expect(TEAM_SITE_TITLE_MESSAGES.not_creator).toContain("créateur");
  });
});
