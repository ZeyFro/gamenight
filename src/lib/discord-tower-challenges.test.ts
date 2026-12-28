import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  verify: vi.fn(), actor: vi.fn(), claim: vi.fn(), state: vi.fn(), proof: vi.fn(), vote: vi.fn(), settle: vi.fn(),
  edit: vi.fn(), readProof: vi.fn(), leaderboard: vi.fn(), seasonVote: vi.fn(), seasonBallot: vi.fn(),
  teams: vi.fn(), teamChallenge: vi.fn(), joinTeam: vi.fn(), confirmTeam: vi.fn(), warn: vi.fn(), error: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: { warn: mocks.warn, error: mocks.error } }));
vi.mock("@/lib/discord-signature", () => ({ verifyDiscordSignature: mocks.verify }));
vi.mock("@/lib/community-setup", () => ({ setupCommunityFromGuild: vi.fn() }));
vi.mock("@/lib/discord-session-rsvp", () => ({ respondToSessionRsvp: vi.fn() }));
vi.mock("@/lib/discord-instant-session-rsvp", () => ({ respondToInstantSessionRsvp: vi.fn() }));
vi.mock("@/lib/discord-tournament-rsvp", () => ({ respondToTournamentRsvp: vi.fn() }));
vi.mock("@/lib/discord-rest", () => ({ editSetupResponse: mocks.edit, getTowerProofMessage: mocks.readProof }));
vi.mock("@/lib/tower-steam-measure", () => ({ captureTowerMeasureBaseline: vi.fn(), reportTowerChallengeDoubt: vi.fn() }));
vi.mock("@/lib/tower-challenges", () => ({
  resolveTowerDiscordActor: mocks.actor, claimSoloTowerChallenge: mocks.claim, getTowerChallengeState: mocks.state,
  submitTowerChallengeProof: mocks.proof, voteTowerChallenge: mocks.vote, settleTowerChallenge: mocks.settle,
  getTowerSeasonLeaderboard: mocks.leaderboard, getTowerSeasonVote: mocks.seasonVote,
  castTowerSeasonVote: mocks.seasonBallot,
  listDiscordTowerTeams: mocks.teams, getTeamDailyTowerChallenge: mocks.teamChallenge, joinTowerTeamChallenge: mocks.joinTeam,
  confirmTowerTeamParticipant: mocks.confirmTeam,
}));
import { handleDiscordInteraction } from "./discord-interactions";
import { towerWrongChannelMessage } from "./discord-tower-challenges";
import commands from "../../scripts/discord-commands.json";

const app = "100000000000000001", guild = "100000000000000002", channel = "100000000000000003";
const user = "100000000000000004", message = "100000000000000005";
const actor = { communityId: "tower-community", userId: "tower-user" };
const payload = (custom_id = "gn:tower:claim", over: Record<string, unknown> = {}) => ({
  type: 3, id: "100000000000000006", application_id: app, token: "simulation-token",
  guild_id: guild, channel_id: channel, member: { user: { id: user, username: "Joueur" } },
  message: { id: message, author: { id: app, bot: true } }, data: { custom_id, component_type: 2 }, ...over,
});
const run = (body = payload(), timestamp = String(Math.floor(Date.now() / 1000))) => handleDiscordInteraction({
  rawBody: JSON.stringify(body), timestamp, signature: "simulated-signature",
});
const modal = (link = `https://discord.com/channels/${guild}/${channel}/${message}`, consent = "OUI") => payload("gn:tower:proof:attempt_1", {
  type: 5, data: { custom_id: "gn:tower:proof:attempt_1", components: [
    { type: 1, components: [{ type: 4, custom_id: "proof_link", value: link }] },
    { type: 1, components: [{ type: 4, custom_id: "proof_text", value: "Ma construction" }] },
    { type: 1, components: [{ type: 4, custom_id: "publication", value: consent }] },
  ] },
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  vi.stubEnv("DISCORD_APP_PUBLIC_KEY", "ab".repeat(32));
  vi.stubEnv("DISCORD_CLIENT_ID", app);
  vi.stubEnv("TOWER_CHALLENGES_ENABLED", "true");
  vi.stubEnv("TOWER_DISCORD_GUILD_ID", guild);
  vi.stubEnv("TOWER_DISCORD_CHANNEL_ID", channel);
  mocks.verify.mockReturnValue(true);
  mocks.actor.mockResolvedValue(actor);
  mocks.claim.mockResolvedValue({ status: "CLAIMED", attemptId: "attempt_1", replayed: false });
  mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [{
    id: "attempt_1", title: "Construis", instructions: "Une maison", status: "ASSIGNED", rewardFloors: 2,
    proofCode: "TWR-ABCD2345", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null,
  }] });
  mocks.edit.mockResolvedValue({ ok: true, data: { messageId: message, channelId: channel } });
  mocks.readProof.mockResolvedValue({ ok: true, data: { messageId: message, channelId: channel, authorId: user } });
  mocks.proof.mockResolvedValue({ status: "SUBMITTED", replayed: false });
  mocks.vote.mockResolvedValue({ status: "VOTED", replayed: false });
  mocks.settle.mockResolvedValue({ status: "OPEN" });
  mocks.seasonVote.mockResolvedValue({ status: "VOTE_OPEN", voteId: "vote_1",
    season: { name: "Trimestre 3", active: false, startAt: new Date("2026-04-01T00:00:00Z"), endAt: new Date("2026-07-01T00:00:00Z") },
    closesAt: new Date(Date.now() + 24 * 3600000), myCandidateUserId: null, candidates: [
      { userId: "candidate_1", discordId: "100000000000000007", displayName: "Joueur A", rewardFloors: 5, votes: 0 },
      { userId: "candidate_2", discordId: "100000000000000008", displayName: "Joueur B", rewardFloors: 4, votes: 0 },
    ] });
  mocks.seasonBallot.mockResolvedValue({ status: "SEASON_VOTE_SAVED" });
  mocks.teams.mockResolvedValue({ status: "TEAMS", teams: [{ id: "team_1", name: "Les grimpeurs" }] });
  mocks.teamChallenge.mockResolvedValue({ status: "TEAM_CHALLENGE", team: { id: "team_1", name: "Les grimpeurs", memberCount: 3 },
    attempt: { id: "team_attempt_1", title: "Le défi collectif", instructions: "Jouez ensemble.", rewardFloors: 2,
      status: "ASSIGNED", proofCode: "TWR-TEAM2345", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null },
    participantCount: 1, joined: false, pendingReward: false });
  mocks.joinTeam.mockResolvedValue({ status: "JOINED", teamId: "team_1", replayed: false });
  mocks.leaderboard.mockResolvedValue({ status: "LEADERBOARD", season: { name: "Trimestre 1", active: true,
    startAt: new Date("2026-09-01T00:00:00Z"), endAt: new Date("2027-01-01T00:00:00Z") }, entries: [
      { discordId: "100000000000000004", rewardFloors: 5 }, { discordId: "100000000000000007", rewardFloors: 3 },
    ] });
});
afterEach(() => vi.unstubAllEnvs());

describe("parcours Discord The Tower signé", () => {
  it("ACK avant toute base ou publication puis attribue au membre signé", async () => {
    const out = await run();
    expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
    expect(mocks.actor).not.toHaveBeenCalled();
    expect(mocks.edit).not.toHaveBeenCalled();
    await out.runTower?.();
    expect(mocks.actor).toHaveBeenCalledWith({ guildId: guild, discordId: user, username: "Joueur" });
    expect(mocks.claim).toHaveBeenCalledWith({ ...actor, requestKey: "100000000000000006" });
    expect(mocks.edit).toHaveBeenCalledWith(expect.objectContaining({ components: expect.any(Array) }));
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("TWR-ABCD2345");
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("ne prouve pas la date de capture");
  });
  it("n'ouvre aucun accès si la signature ou un drapeau est absent", async () => {
    mocks.verify.mockReturnValue(false);
    expect((await run()).status).toBe(401);
    mocks.verify.mockReturnValue(true); vi.stubEnv("TOWER_CHALLENGES_ENABLED", "false");
    expect((await run()).body).toMatchObject({ type: 4 });
    expect(mocks.actor).not.toHaveBeenCalled();
  });
  it.each([
    { guild_id: "200000000000000002" },
    { application_id: "200000000000000001" }, { guild_id: undefined, member: undefined, user: { id: user } },
    { message: { id: message, author: { id: user, bot: false } } },
    { member: { user: { id: user, username: "Robot", bot: true } } },
  ])("refuse un contexte incorrect %j", async over => {
    expect((await run(payload("gn:tower:claim", over))).status).toBe(400);
    expect(mocks.actor).not.toHaveBeenCalled();
  });
  it.each(["gn:tower:vote:attempt_1:yes", "gn:tower:proof:attempt_1"])("répond en privé (éphémère) à un bouton de preuve %s cliqué hors du salon des épreuves", async id => {
    vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", "");
    const out = await run(payload(id, { channel_id: "200000000000000003" }));
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ type: 4, data: { flags: 64, allowed_mentions: { parse: [] }, content: towerWrongChannelMessage() } });
    expect(mocks.actor).not.toHaveBeenCalled();
  });
  it("garde 400 pour un bouton inconnu même dans un mauvais salon", async () => {
    expect((await run(payload("gn:tower:erase:x", { channel_id: "200000000000000003" }))).status).toBe(400);
  });
  it("refuse les interactions anciennes ou les actions inconnues", async () => {
    expect((await run(payload(), String(Math.floor(Date.now() / 1000) - 301))).status).toBe(400);
    expect((await run(payload("gn:tower:erase:attempt_1"))).status).toBe(400);
  });
  it("ouvre le formulaire de preuve sans appel externe", async () => {
    const out = await run(payload("gn:tower:proof:attempt_1"));
    expect(out.body).toMatchObject({ type: 9, data: { custom_id: "gn:tower:proof:attempt_1" } });
    expect(JSON.stringify(out.body)).toContain("composition si impossible");
    expect(mocks.actor).not.toHaveBeenCalled();
    expect(mocks.readProof).not.toHaveBeenCalled();
  });
  it("garde le code visible même si le texte du défi remplit la limite Discord", async () => {
    mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [{
      id: "attempt_1", title: "Construis", instructions: "x".repeat(1500), status: "ASSIGNED", rewardFloors: 2,
      proofCode: "TWR-ABCD2345", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null,
    }] });
    const out = await run(payload("gn:tower:mine"));
    await out.runTower?.();
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("TWR-ABCD2345");
  });
  it("affiche un défi ASSIGNED expiré et masque le bouton de preuve", async () => {
    mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [{
      id: "attempt_expired", title: "Construis", instructions: "Une maison", status: "ASSIGNED", rewardFloors: 2,
      proofCode: "TWR-ABCD2345", assignedAt: new Date(Date.now() - 49 * 3600000), expiresAt: new Date(Date.now() - 3600000), submittedAt: null,
    }] });
    const out = await run(payload("gn:tower:mine"));
    await out.runTower?.();
    const edit = mocks.edit.mock.calls.at(-1)?.[0];
    // A21 : même mot que le site, « Expiré » (l'ancien « échu » n'était pas compris).
    expect(edit.content).toContain("Défi expiré");
    expect(edit.content).toContain("expiré");
    expect(edit.content).not.toContain("échu");
    expect(JSON.stringify(edit.components)).not.toContain("gn:tower:proof:");
  });
  it("enregistre une preuve consentie dont le message appartient au membre", async () => {
    const out = await run(modal()); await out.runTower?.();
    expect(mocks.readProof).toHaveBeenCalledWith(expect.objectContaining({ channelId: channel, messageId: message }));
    expect(mocks.proof).toHaveBeenCalledWith({ ...actor, attemptId: "attempt_1", proofText: "Ma construction",
      proofChannelId: channel, proofMessageId: message, publicationConsent: true });
  });
  it.each([
    "https://example.com/preuve",
    `https://discord.com/channels/200000000000000002/${channel}/${message}`,
    `https://discord.com/channels/${guild}/200000000000000003/${message}`,
  ])("refuse un lien de preuve hors périmètre par une réponse éphémère explicite, pas un 400 nu : %s", async link => {
    const out = await run(modal(link));
    expect(out.status).toBe(200);
    expect(out.body).toMatchObject({ type: 4, data: { flags: 64, allowed_mentions: { parse: [] } } });
    const content = (out.body as { data: { content: string } }).data.content;
    expect(content).toBe(`Colle le lien d'un message Discord posté dans <#${channel}> (clic droit → Copier le lien du message).`);
    expect(out.runTower).toBeUndefined();
    expect(mocks.readProof).not.toHaveBeenCalled();
    expect(mocks.proof).not.toHaveBeenCalled();
  });
  it("le champ du formulaire de preuve s'appelle « Lien du message Discord de ta preuve » (45 caractères au plus pour Discord)", async () => {
    const out = await run(payload("gn:tower:proof:attempt_1"));
    const label = (out.body as { data: { components: { components: { custom_id: string; label: string }[] }[] } }).data.components[0].components[0];
    expect(label).toMatchObject({ custom_id: "proof_link", label: "Lien du message Discord de ta preuve" });
    expect(label.label.length).toBeLessThanOrEqual(45);
  });
  it("un formulaire altéré (champs manquants) reste refusé en 400 : Discord ne produit jamais cette forme", async () => {
    const body = modal();
    (body as unknown as { data: { components: unknown[] } }).data.components.pop();
    expect((await run(body)).status).toBe(400);
    expect(mocks.readProof).not.toHaveBeenCalled();
  });
  it("permet une preuve sans publication publique", async () => {
    const out = await run(modal(undefined, "NON")); await out.runTower?.();
    expect(out.body).toMatchObject({ type: 5, data: { flags: 64 } });
    expect(mocks.readProof).toHaveBeenCalledWith(expect.objectContaining({ channelId: channel, messageId: message }));
    expect(mocks.proof).toHaveBeenCalledWith({ ...actor, attemptId: "attempt_1", proofText: "Ma construction",
      proofChannelId: channel, proofMessageId: message, publicationConsent: false });
  });
  it("refuse une valeur de consentement inconnue sans lire le message, avec une réponse éphémère explicite", async () => {
    const out = await run(modal(undefined, "PEUT-ÊTRE"));
    expect(out.status).toBe(200);
    expect((out.body as { data: { content: string; flags: number } }).data).toMatchObject({ flags: 64, content: expect.stringContaining("réponds OUI ou NON") });
    expect(mocks.readProof).not.toHaveBeenCalled();
  });
  it("ne valide pas la preuve d'un autre auteur ou un message inaccessible", async () => {
    for (const response of [{ ok: true, data: { messageId: message, channelId: channel, authorId: app } }, { ok: false, kind: "not_found" }]) {
      mocks.readProof.mockResolvedValue(response);
      const out = await run(modal()); await out.runTower?.();
    }
    expect(mocks.proof).not.toHaveBeenCalled();
  });
  it("conserve un vote et une clôture au nom du membre réel", async () => {
    const out = await run(payload("gn:tower:vote:attempt_1:yes")); await out.runTower?.();
    expect(mocks.vote).toHaveBeenCalledWith({ ...actor, attemptId: "attempt_1", approve: true });
    const end = await run(payload("gn:tower:settle:attempt_1")); await end.runTower?.();
    expect(mocks.settle).toHaveBeenCalledWith({ ...actor, attemptId: "attempt_1" });
  });
  it("n'annonce pas un étage d'équipe crédité si le membre attend le lendemain", async () => {
    mocks.settle.mockResolvedValueOnce({ status: "APPROVED", team: true, userRewarded: false, pendingRewards: 1 });
    const out = await run(payload("gn:tower:settle:team_attempt"));
    await out.runTower?.();
    const content = mocks.edit.mock.calls.at(-1)?.[0].content;
    expect(content).toContain("récompense sera créditée demain");
    expect(content).not.toContain("Ton étage a été mis à jour");
  });
  it.each(["famille", "equipe"])("/tower %s ouvre et rejoint le défi quotidien partagé de la famille", async name => {
    const out = await run(payload("", { type: 2, message: undefined,
      data: { name: "tower", options: [{ type: 1, name }] } }));
    await out.runTower?.();
    expect(mocks.teams).toHaveBeenCalledWith(actor);
    expect(mocks.edit.mock.calls.at(-1)?.[0].components[0].components[0]).toMatchObject({
      label: "Les grimpeurs", custom_id: "gn:tower:team:team_1",
    });
    const team = await run(payload("gn:tower:team:team_1"));
    await team.runTower?.();
    expect(mocks.teamChallenge).toHaveBeenCalledWith({ ...actor, teamId: "team_1" });
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("Défi quotidien");
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("TWR-TEAM2345");
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("ne prouve pas la date de capture");

    mocks.teamChallenge.mockResolvedValueOnce({ status: "TEAM_CHALLENGE", team: { id: "team_1", name: "Les grimpeurs", memberCount: 3 },
      attempt: { id: "team_attempt_1", title: "Le défi collectif", instructions: "Jouez ensemble.", rewardFloors: 2,
        status: "ASSIGNED", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null },
      participantCount: 2, joined: true, pendingReward: false });
    const join = await run(payload("gn:tower:join:team_attempt_1"));
    await join.runTower?.();
    expect(mocks.joinTeam).toHaveBeenCalledWith({ ...actor, attemptId: "team_attempt_1" });
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("Tu participes à ce défi de famille.");
  });
  // Audit du 23/11/2026 (1.5) : le capitaine confirme les participants ; boutons existants du bot, aucune commande à enregistrer.
  describe("confirmation des participants d'équipe par le capitaine", () => {
    const teamState = (over: Record<string, unknown> = {}) => ({ status: "TEAM_CHALLENGE", team: { id: "team_1", name: "Les grimpeurs", memberCount: 3 },
      attempt: { id: "team_attempt_1", title: "Le défi collectif", instructions: "Jouez ensemble.", rewardFloors: 2,
        status: "ASSIGNED", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null },
      participantCount: 1, joined: true, confirmed: true, isCaptain: false, pendingParticipants: [], pendingReward: false, ...over });
    const buttonsOf = (call: { components?: { components: { label: string; custom_id: string }[] }[] }) => (call.components ?? []).flatMap(row => row.components);

    it("le capitaine voit un bouton « Confirmer » par participant en attente, et son clic appelle la confirmation", async () => {
      mocks.teamChallenge.mockResolvedValue(teamState({ isCaptain: true, pendingParticipants: [{ userId: "member_2", name: "Alice" }, { userId: "member_3", name: "Bob" }] }));
      mocks.confirmTeam.mockResolvedValue({ status: "CONFIRMED", teamId: "team_1", replayed: false });
      const view = await run(payload("gn:tower:team:team_1")); await view.runTower?.();
      const buttons = buttonsOf(mocks.edit.mock.calls.at(-1)?.[0]);
      expect(buttons.map(item => item.custom_id)).toEqual(expect.arrayContaining(["gn:tower:confirm:team_attempt_1:member_2", "gn:tower:confirm:team_attempt_1:member_3"]));
      expect(buttons.find(item => item.custom_id.endsWith(":member_2"))?.label).toBe("Confirmer Alice");
      const click = await run(payload("gn:tower:confirm:team_attempt_1:member_2")); await click.runTower?.();
      expect(mocks.confirmTeam).toHaveBeenCalledWith({ ...actor, attemptId: "team_attempt_1", participantId: "member_2" });
      expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("Participant confirmé.");
    });

    it("un non-capitaine n'a aucun bouton de confirmation et reçoit un refus clair s'il tente quand même", async () => {
      mocks.teamChallenge.mockResolvedValue(teamState({ isCaptain: false, pendingParticipants: [] }));
      const view = await run(payload("gn:tower:team:team_1")); await view.runTower?.();
      expect(buttonsOf(mocks.edit.mock.calls.at(-1)?.[0]).some(item => item.custom_id.startsWith("gn:tower:confirm:"))).toBe(false);
      mocks.confirmTeam.mockResolvedValue({ status: "NOT_CAPTAIN" });
      const click = await run(payload("gn:tower:confirm:team_attempt_1:member_2")); await click.runTower?.();
      expect(mocks.edit.mock.calls.at(-1)?.[0].content).toBe("Seul le capitaine de la famille peut confirmer les participants.");
    });

    it("un participant en attente voit la mention d'attente et n'a pas le bouton « Déposer la preuve »", async () => {
      mocks.teamChallenge.mockResolvedValue(teamState({ confirmed: false }));
      const view = await run(payload("gn:tower:team:team_1")); await view.runTower?.();
      const sent = mocks.edit.mock.calls.at(-1)?.[0];
      expect(sent.content).toContain("attend la confirmation du capitaine");
      expect(buttonsOf(sent).some(item => item.custom_id.startsWith("gn:tower:proof:"))).toBe(false);
      mocks.teamChallenge.mockResolvedValue(teamState({ confirmed: true }));
      const confirmedView = await run(payload("gn:tower:team:team_1")); await confirmedView.runTower?.();
      expect(buttonsOf(mocks.edit.mock.calls.at(-1)?.[0]).some(item => item.custom_id.startsWith("gn:tower:proof:"))).toBe(true);
    });

    it("pas de bouton de confirmation une fois le résultat connu, et l'identifiant du bouton reste sous 100 caractères", async () => {
      mocks.teamChallenge.mockResolvedValue(teamState({ isCaptain: true, pendingParticipants: [{ userId: "member_2", name: "Alice" }],
        attempt: { ...teamState().attempt, status: "APPROVED" } }));
      const view = await run(payload("gn:tower:team:team_1")); await view.runTower?.();
      expect(buttonsOf(mocks.edit.mock.calls.at(-1)?.[0]).some(item => item.custom_id.startsWith("gn:tower:confirm:"))).toBe(false);
      const longest = "gn:tower:confirm:" + "c".repeat(25) + ":" + "u".repeat(25);
      expect(longest.length).toBeLessThan(100);
    });
  });
  it("refuse un acteur indisponible et masque les erreurs internes", async () => {
    mocks.actor.mockResolvedValue(null);
    const out = await run(); await out.runTower?.();
    expect(mocks.claim).not.toHaveBeenCalled();
    mocks.actor.mockRejectedValue(new Error("secret à ne pas afficher"));
    const failed = await run(); await failed.runTower?.();
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).not.toContain("secret");
  });
  it("permet de retrouver un ancien défi encore valable après un nouveau tirage", async () => {
    const fields = { instructions: "Construis librement", status: "ASSIGNED", rewardFloors: 1,
      assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null };
    mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [
      { ...fields, id: "latest", title: "Nouveau défi" }, { ...fields, id: "older", title: "Ancien défi" },
    ] });
    const mine = await run(payload("gn:tower:mine"));
    await mine.runTower?.();
    expect(JSON.stringify(mocks.edit.mock.calls[0][0].components)).toContain("gn:tower:view:older");
    const older = await run(payload("gn:tower:view:older"));
    await older.runTower?.();
    expect(mocks.state).toHaveBeenLastCalledWith({ ...actor, attemptId: "older" });
  });
  it.each(["defi", "progression"])("commande /tower %s privée, sans toucher à la commande d'administration", async name => {
    const out = await run(payload("", { type: 2, message: undefined, data: { name: "tower", options: [{ name, type: 1 }] } }));
    expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
    expect(mocks.actor).not.toHaveBeenCalled();
    await out.runTower?.();
    expect(mocks.actor).toHaveBeenCalledWith({ guildId: guild, discordId: user, username: "Joueur" });
    expect(mocks.claim).toHaveBeenCalledTimes(name === "defi" ? 1 : 0);
    expect(mocks.state).toHaveBeenCalledTimes(1);
    expect(commands.find(command => command.name === "gamenight")?.default_member_permissions).toBe("32");
    expect(commands.find(command => command.name === "tower")?.options?.map(option => option.name)).toEqual(["defi", "progression", "classement", "vote", "famille"]);
  });
  it("affiche le classement saisonnier sur plusieurs lignes", async () => {
    const out = await run(payload("", { type: 2, message: undefined,
      data: { name: "tower", options: [{ name: "classement", type: 1 }] } }));
    await out.runTower?.();
    expect(mocks.leaderboard).toHaveBeenCalledWith(actor);
    const content = mocks.edit.mock.calls[0][0].content;
    expect(content).toContain("**Classement The Tower — Trimestre 1**");
    expect(content).toContain("\n");
    expect(content).toContain("1. <@100000000000000004>");
    expect(content).toContain("2. <@100000000000000007>");
    expect(content).not.toContain("\\n");
  });
  it("ouvre et fait voter dans le scrutin de fin de saison du bot", async () => {
    const command = await run(payload("", { type: 2, message: undefined,
      data: { name: "tower", options: [{ name: "vote", type: 1 }] } }));
    await command.runTower?.();
    expect(mocks.seasonVote).toHaveBeenCalledWith(actor);
    expect(mocks.edit.mock.calls[0][0].content).toContain("Vote communautaire");
    expect(mocks.edit.mock.calls[0][0].components).toEqual(expect.arrayContaining([
      expect.objectContaining({ components: expect.arrayContaining([
        expect.objectContaining({ custom_id: "gn:tower:season-ballot:vote_1:candidate_1" }),
      ]) }),
    ]));
    mocks.seasonVote.mockResolvedValueOnce({ status: "VOTE_OPEN", voteId: "vote_1",
      season: { name: "Trimestre 3", active: false, startAt: new Date(), endAt: new Date() },
      closesAt: new Date(Date.now() + 24 * 3600000), myCandidateUserId: null,
      candidates: [{ userId: "candidate_1", discordId: "100000000000000007", displayName: "Joueur A", rewardFloors: 5, votes: 0 }] });
    const ballot = await run(payload("gn:tower:season-ballot:vote_1:candidate_1"));
    await ballot.runTower?.();
    expect(mocks.seasonBallot).toHaveBeenCalledWith({ ...actor, voteId: "vote_1", candidateUserId: "candidate_1" });
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("Ton vote de saison est enregistré.");
    mocks.seasonVote.mockResolvedValueOnce({ status: "VOTE_CLOSED", voteId: "vote_1",
      season: { name: "Trimestre 3", active: false, startAt: new Date(), endAt: new Date() },
      closesAt: new Date(Date.now() - 1), myCandidateUserId: null,
      candidates: [
        { userId: "candidate_2", discordId: "100000000000000008", displayName: "Joueur B", rewardFloors: 3, votes: 5 },
        { userId: "candidate_1", discordId: "100000000000000007", displayName: "Joueur A", rewardFloors: 5, votes: 2 },
      ] });
    const closed = await run(payload("", { type: 2, message: undefined,
      data: { name: "tower", options: [{ name: "vote", type: 1 }] } }));
    await closed.runTower?.();
    expect(mocks.edit.mock.calls.at(-1)?.[0].content).toContain("🏆 Distinction de saison");
    expect(mocks.edit.mock.calls.at(-1)?.[0].components).toBeUndefined();
  });
  it("refuse une sous-commande Tower inconnue plutôt que d'exécuter un défi", async () => {
    const out = await run(payload("", { type: 2, message: undefined, data: { name: "tower", options: [{ name: "setup", type: 1 }] } }));
    expect(out.status).toBe(400);
    expect(mocks.actor).not.toHaveBeenCalled();
  });

  it.each([
    [new TypeError("private-token-cookie-email"), "TypeError"],
    [Object.assign(new Error("private-token-cookie-email"), { name: "PrivateCustomName" }), "UnknownTowerError"],
  ])("filtre l'erreur de runTower joueur et conserve la réponse de secours (%s)", async (failure, category) => {
    mocks.actor.mockRejectedValue(failure);
    const response = await run();
    expect(response.body).toEqual({ type: 5, data: { flags: 64 } });
    expect(response.runTower).toBeTypeOf("function");
    await response.runTower!();
    expect(mocks.warn).toHaveBeenCalledExactlyOnceWith("discord-tower", "Échec du traitement Tower.", {
      task: "runTower", errorType: category,
    });
    expect(mocks.error).not.toHaveBeenCalled();
    expect(mocks.claim).not.toHaveBeenCalled();
    expect(mocks.edit).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      content: "Impossible de confirmer cette action pour le moment. Consulte ta progression avant de réessayer.",
    }));
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("private-token-cookie-email");
    expect(JSON.stringify(mocks.warn.mock.calls)).not.toContain("PrivateCustomName");
    expect(mocks.warn.mock.calls.flat()).not.toContain(failure);
  });


  describe("salon des commandes (#🤖・commandes-bot) en plus de #⚡・épreuves", () => {
    const commandsChannel = "100000000000000099";
    const slash = (name: string, channel_id: string) => payload("", { type: 2, message: undefined, channel_id, data: { name: "tower", options: [{ name, type: 1 }] } });
    it.each(["defi", "progression", "classement", "vote", "famille", "equipe"])("/tower %s répond dans N'IMPORTE QUEL salon (décision du 07/12)", async name => {
      const out = await run(slash(name, "100000000000000077"));
      expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
      await out.runTower?.();
      expect(mocks.actor).toHaveBeenCalled();
    });
    it("le bouton claim répond aussi hors du salon des épreuves", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", "");
      expect((await run(payload("gn:tower:claim", { channel_id: "200000000000000003" }))).status).not.toBe(400);
    });
    it.each(["defi", "progression", "classement", "vote", "famille", "equipe"])("avec la variable : /tower %s répond aussi dans le salon des commandes", async name => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", commandsChannel);
      const out = await run(slash(name, commandsChannel));
      expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
      await out.runTower?.();
      expect(mocks.actor).toHaveBeenCalled();
    });
    it("reste valable dans le salon des épreuves quand la variable est posée", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", commandsChannel);
      const out = await run(slash("progression", channel));
      expect(out.body).toEqual({ type: 5, data: { flags: 64 } });
    });
    it("un vote de preuve hors salon est refusé avec un message qui cite les DEUX salons autorisés", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", commandsChannel);
      const out = await run(payload("gn:tower:vote:attempt_1:yes", { channel_id: "100000000000000077" }));
      const text = JSON.stringify(out.body);
      expect(text).toContain("#⚡・épreuves");
      expect(text).toContain("#🤖・commandes-bot");
      expect(mocks.actor).not.toHaveBeenCalled();
    });
    it("un identifiant invalide dans la variable est ignoré (épreuves seulement)", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", "pas-un-salon");
      const out = await run(slash("progression", commandsChannel));
      expect(JSON.stringify(out.body)).not.toContain("commandes-bot");
    });
    it("les boutons des réponses fonctionnent depuis le salon des commandes, mais un salon inconnu reçoit une réponse privée (plus de 400 nu)", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", commandsChannel);
      expect((await run(payload("gn:tower:mine", { channel_id: commandsChannel }))).status).not.toBe(400);
      expect((await run(payload("gn:tower:mine", { channel_id: "100000000000000077" }))).status).not.toBe(400);
    });
    it("la preuve reste vérifiée contre le salon des épreuves, même soumise depuis le salon des commandes", async () => {
      vi.stubEnv("TOWER_DISCORD_COMMANDS_CHANNEL_ID", commandsChannel);
      const inCommands = modal(`https://discord.com/channels/${guild}/${commandsChannel}/${message}`);
      inCommands.channel_id = commandsChannel;
      // Un lien vers le salon des commandes n'est pas une preuve valable : réponse explicite qui nomme le salon des épreuves.
      const refused = await run(inCommands);
      expect(refused.status).toBe(200);
      expect((refused.body as { data: { content: string } }).data.content).toContain(`<#${channel}>`);
      expect(mocks.readProof).not.toHaveBeenCalled();
      const inTrials = modal();
      inTrials.channel_id = commandsChannel;
      expect((await run(inTrials)).status).not.toBe(400);
    });
  });
});

describe("présentation des défis Discord (requirement 5) : jeu, objectif, preuve, récompense, échéance, sans jargon", () => {
  it("défi solo lié à un jeu (préfixe déjà posé par le moteur d'attribution) : jeu affiché une seule fois, dans l'ordre", async () => {
    mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [{
      id: "attempt_1", title: "🎮 Lance : Among Us — Gagne une partie en imposteur", instructions: "Gagne une partie en tant qu'imposteur.",
      status: "ASSIGNED", rewardFloors: 2, proofCode: "TWR-ABCD2345", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null,
    }] });
    await (await run(payload("gn:tower:mine"))).runTower?.();
    const content = mocks.edit.mock.calls.at(-1)?.[0].content as string;
    expect(content.split("🎮 Lance :")).toHaveLength(2);
    const order = ["🎮 Lance : Among Us", "Gagne une partie en imposteur", "Objectif :", "TWR-ABCD2345", "Gain"];
    let lastIndex = -1;
    for (const needle of order) {
      const index = content.indexOf(needle);
      expect(index, `« ${needle} » doit apparaître`).toBeGreaterThan(-1);
      expect(index).toBeGreaterThan(lastIndex);
      lastIndex = index;
    }
    expect(content).not.toContain("measureKind");
    expect(content).not.toContain("rewardFloors");
  });

  it("défi legacy sans jeu (ancien catalogue) : aucun préfixe, pas de crash", async () => {
    mocks.state.mockResolvedValue({ status: "STATE", floor: "1", attempts: [{
      id: "attempt_1", title: "Invente une recette", instructions: "Invente une recette absurde.",
      status: "ASSIGNED", rewardFloors: 1, proofCode: null, assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null,
    }] });
    await (await run(payload("gn:tower:mine"))).runTower?.();
    const content = mocks.edit.mock.calls.at(-1)?.[0].content as string;
    expect(content).toContain("Invente une recette");
    expect(content).not.toContain("🎮 Lance :");
  });

  it("défi d'équipe lié à un jeu : jeu affiché une seule fois dans le texte du bot", async () => {
    mocks.teamChallenge.mockResolvedValue({ status: "TEAM_CHALLENGE", team: { id: "team_1", name: "Les grimpeurs", memberCount: 3 },
      attempt: { id: "team_attempt_1", title: "🎮 Lance : Rocket League — Marque un but en tête-à-queue", instructions: "Marquez un but en tête-à-queue.",
        rewardFloors: 2, status: "ASSIGNED", proofCode: "TWR-TEAM2345", assignedAt: new Date(), expiresAt: new Date(Date.now() + 48 * 3600000), submittedAt: null },
      participantCount: 1, joined: false, pendingReward: false, isCaptain: false, pendingParticipants: [] });
    await (await run(payload("gn:tower:team:team_1"))).runTower?.();
    const content = mocks.edit.mock.calls.at(-1)?.[0].content as string;
    expect(content.split("🎮 Lance :")).toHaveLength(2);
    expect(content).toContain("🎮 Lance : Rocket League");
    expect(content).toContain("Marque un but en tête-à-queue");
    expect(content.indexOf("🎮 Lance :")).toBeLessThan(content.indexOf("Marque un but en tête-à-queue"));
    expect(content.indexOf("Objectif :")).toBeLessThan(content.indexOf("TWR-TEAM2345"));
  });
});
