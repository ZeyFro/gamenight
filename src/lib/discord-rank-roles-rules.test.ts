import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GRADE_ART } from "@/components/v6/GradeBadge";
import { contrastRatio } from "@/lib/appearance";
import { TOWER_STEPS } from "@/lib/tower-ranks";
import { RANKS } from "@/lib/xp";
import {
  adoptionCandidates, dailyLot, foreignAdvice, GRADE_ROLE_BLUEPRINT, inspectRankRoles, needsSync, parisDayNumber, planMember, planRollback, RANK_ROLE_BLUEPRINT, rankRolesMode, readRankRolesConfig,
  type RankRolesConfig, type RoleTrace,
} from "./discord-rank-roles-rules";

const GUILD = "100000000000000001";
const id = (n: number) => `2000000000000000${String(n).padStart(2, "0")}`;
const rangs = Object.fromEntries(RANK_ROLE_BLUEPRINT.map((role, index) => [role.key, id(index + 1)]));
const grades = Object.fromEntries(GRADE_ROLE_BLUEPRINT.map((role, index) => [role.key, id(index + 21)]));
const env = (value: unknown) => ({ DISCORD_RANK_ROLES_MAP: typeof value === "string" ? value : JSON.stringify(value) }) as unknown as NodeJS.ProcessEnv;
const read = (entry: unknown, guild = GUILD) => readRankRolesConfig(guild, env({ [GUILD]: entry }));
function config(entry: object = { rangs, grades }): RankRolesConfig {
  const result = read(entry);
  if (result.status !== "ok") throw new Error(JSON.stringify(result));
  return result.config;
}
const traces = (entries: Record<string, RoleTrace> = {}) => new Map(Object.entries(entries));
const bronze = { rang: "Régulier", grade: "Bronze" };

describe("réglages", () => {
  it("éteint par défaut, essai par défaut une fois allumé", () => {
    const mode = (values: Record<string, string>) => rankRolesMode(values as unknown as NodeJS.ProcessEnv);
    expect(mode({ DISCORD_RANK_ROLES_MODE: "execute" })).toBe("essai");
    for (const value of ["", "true", "EXECUTE", "execute "]) expect(mode({ DISCORD_RANK_ROLES_ENABLED: "true", DISCORD_RANK_ROLES_MODE: value })).toBe("essai");
    expect(mode({ DISCORD_RANK_ROLES_ENABLED: "true" })).toBe("essai");
    expect(mode({ DISCORD_RANK_ROLES_ENABLED: "true", DISCORD_RANK_ROLES_MODE: "execute" })).toBe("execute");
    expect(mode({ DISCORD_RANK_ROLES_ENABLED: "true", DISCORD_RANK_ROLES_MODE: "rollback" })).toBe("rollback");
  });

  it("correspondance : absente, d'un autre serveur, illisible, incomplète, inconnue ou en double", () => {
    expect(readRankRolesConfig(GUILD, {} as NodeJS.ProcessEnv).status).toBe("missing");
    expect(read({ rangs }, "100000000000000009").status).toBe("missing");
    expect(readRankRolesConfig(GUILD, env("{")).status).toBe("invalid");
    expect(read({ rangs, couleurs: {} }).status).toBe("invalid");
    expect(read({ rangs: { ...rangs, Ranker: "Ranker" } }).status).toBe("invalid");
    expect(read({ grades: { Bronze: id(21) } })).toMatchObject({ status: "invalid", reason: expect.stringContaining("Légende") });
    expect(read({ rangs: { ...rangs, "Étage 3": id(50) } })).toMatchObject({ status: "invalid", reason: expect.stringContaining("Étage 3") });
    expect(read({ rangs, grades: { ...grades, Or: rangs.Ranker } })).toMatchObject({ status: "invalid", reason: expect.stringContaining("deux fois") });
    expect(read({ grades, adoptes: [rangs.Ranker] }).status).toBe("invalid");
    expect(read({ grades }).status).toBe("ok");
  });
});

describe("clé répétée", () => {
  it("refusée clairement : rang, serveur ou famille ; une valeur identique à une clé ne gêne pas", () => {
    const text = JSON.stringify({ [GUILD]: { rangs, grades } });
    const raw = (value: string) => readRankRolesConfig(GUILD, env(value));
    expect(raw(text.replace('"Ranker":', `"Ranker":"${id(60)}","Ranker":`))).toMatchObject({ status: "invalid", reason: expect.stringContaining("« Ranker » est écrit deux fois") });
    expect(raw(text.replace('"Ranker":', `"Ran\\u006ber":"${id(60)}","Ranker":`)).status).toBe("invalid");
    expect(raw(`{"${GUILD}":{},${text.slice(1)}`)).toMatchObject({ status: "invalid", reason: expect.stringContaining(GUILD) });
    expect(raw(JSON.stringify({ [GUILD]: { rangs, grades }, "100000000000000002": { rangs, grades } })).status).toBe("ok");
  });
});

describe("lots du jour", () => {
  it.each([100, 137, 150, 225, 299, 300])("%i membres : tous passent en ceil(n / taille) jours, même avec des membres toujours refusés", (total) => {
    const members = Array.from({ length: total }, (_, index) => index);
    for (const size of [10, 15]) for (const first of [20_000, 20_811]) {
      const seen = new Set<number>();
      const late = new Set<number>();
      for (let day = first; day < first + Math.ceil(total / size); day += 1) {
        for (const member of dailyLot(members, day, size)) seen.add(member);
        for (const member of dailyLot(members, day, size, (entry) => entry % 3 !== 0)) late.add(member);
        expect(dailyLot(members, day, size)).toHaveLength(size);
      }
      expect(seen.size).toBe(total);
      expect(late.size).toBe(members.filter((entry) => entry % 3 !== 0).length);
    }
  });

  it("change à minuit à Paris, sans saut au changement d'heure", () => {
    const day = (value: string) => parisDayNumber(new Date(value));
    expect(day("2026-12-24T22:59:00Z") + 1).toBe(day("2026-12-24T23:00:00Z"));
    expect(day("2027-03-28T21:59:00Z") + 1).toBe(day("2027-03-28T22:00:00Z"));
    expect(day("2027-03-28T10:00:00Z") - day("2027-03-27T10:00:00Z")).toBe(1);
  });
});

describe("plan d'un membre", () => {
  it("ajoute les deux rôles attendus et ne cite jamais un rôle non déclaré", () => {
    expect(planMember({ config: config(), standing: bronze, memberRoleIds: ["900000000000000001"], traces: traces() }))
      .toEqual({ add: [rangs["Régulier"], grades.Bronze], remove: [], foreign: [] });
  });

  it("changement de grade : retire l'ancien rôle posé par GameNight", () => {
    const plan = planMember({ config: config(), standing: { ...bronze, grade: "Argent" }, memberRoleIds: [rangs["Régulier"], grades.Bronze], traces: traces({ [grades.Bronze]: "added", [rangs["Régulier"]]: "added" }) });
    expect(plan).toEqual({ add: [grades.Argent], remove: [grades.Bronze], foreign: [] });
  });

  it("rôle donné à la main : signalé et laissé, retiré seulement s'il est adopté", () => {
    const input = { standing: bronze, memberRoleIds: [rangs["Régulier"], grades.Bronze, grades.Or], traces: traces({ [grades.Or]: "already" }) };
    expect(planMember({ ...input, config: config() })).toEqual({ add: [], remove: [], foreign: [grades.Or] });
    expect(planMember({ ...input, config: config({ rangs, grades, adoptes: [grades.Or] }) })).toEqual({ add: [], remove: [grades.Or], foreign: [] });
  });

  it("rang inconnu (Tour éteinte) ou famille non déclarée : rien n'est touché", () => {
    const held = { memberRoleIds: [rangs.Ranker, grades.Bronze], traces: traces({ [rangs.Ranker]: "added", [grades.Bronze]: "added" }) };
    expect(planMember({ ...held, config: config(), standing: { rang: null, grade: "Bronze" } })).toEqual({ add: [], remove: [], foreign: [] });
    expect(planMember({ ...held, config: config({ grades }), standing: bronze })).toEqual({ add: [], remove: [], foreign: [] });
  });

  it("ancien membre : seuls les rôles posés par GameNight partent, même si un autre est adopté", () => {
    const plan = planMember({ config: config({ rangs, grades, adoptes: [grades.Or] }), standing: null, memberRoleIds: [grades.Or, grades.Bronze], traces: traces({ [grades.Bronze]: "add_started" }) });
    expect(plan.remove).toEqual([grades.Bronze]);
  });

  it("profil masqué : les rôles adoptés partent aussi, un autre rôle donné à la main reste", () => {
    const adopted = config({ rangs, grades, adoptes: [grades.Or] });
    const held = { standing: null, hidden: true, memberRoleIds: [grades.Or, grades.Argent, grades.Bronze], traces: traces({ [grades.Or]: "already", [grades.Bronze]: "added" }) };
    expect(planMember({ ...held, config: adopted })).toEqual({ add: [], remove: [grades.Or, grades.Bronze], foreign: [grades.Argent] });
    expect(needsSync(adopted, null, traces({ [grades.Or]: "already" }), true)).toBe(true);
    expect(needsSync(adopted, null, traces({ [grades.Or]: "already" }))).toBe(false);
  });

  it("conseil de l'aperçu : gérer, retirer (profil masqué) ou à la main (ancien membre)", () => {
    const advice = (extra: object) => foreignAdvice({ foreign: [grades.Or], hidden: false, former: false, ...extra }, () => "grade Or");
    expect(advice({})).toContain("Pour que GameNight le gère, ajoute son identifiant");
    expect(advice({ hidden: true })).toContain("Pour que GameNight le retire, ajoute son identifiant");
    expect(advice({ former: true })).toContain("à la main sur Discord");
    expect(advice({ former: true })).not.toContain("adoptes");
  });

  it("retour arrière : exactement les rôles posés, y compris un rôle qui n'est plus déclaré", () => {
    const old = "900000000000000002";
    expect(planRollback([old, grades.Or, grades.Argent, "900000000000000003"], traces({ [old]: "added", [grades.Or]: "already", [grades.Argent]: "removed" }))).toEqual([old]);
  });

  it("retard d'après le journal", () => {
    const upToDate = { [rangs["Régulier"]]: "added", [grades.Bronze]: "already" } as const;
    expect(needsSync(config(), bronze, traces())).toBe(true);
    expect(needsSync(config(), bronze, traces(upToDate))).toBe(false);
    expect(needsSync(config(), bronze, traces({ ...upToDate, [grades.Bronze]: "add_failed" }))).toBe(true);
    expect(needsSync(config(), bronze, traces({ ...upToDate, [grades.Or]: "added" }))).toBe(true);
    expect(needsSync(config(), null, traces())).toBe(false);
    expect(needsSync(config(), null, traces(upToDate))).toBe(true);
  });
});

describe("contrôle des rôles du serveur", () => {
  const BOT = "300000000000000001";
  const role = (roleId: string, position: number, extra: object = {}) => ({ id: roleId, name: `r${roleId.slice(-2)}`, position, permissions: "0", managed: false, ...extra });
  const guild = () => [
    role(GUILD, 0), role(BOT, 40, { permissions: String(1 << 28), managed: true }),
    ...RANK_ROLE_BLUEPRINT.map((rank, index) => role(rangs[rank.key], 30 - index, { hoist: true, color: 0 })),
    ...GRADE_ROLE_BLUEPRINT.map((grade, index) => role(grades[grade.key], 20 - index, { hoist: false, color: 0xffffff })),
  ];
  const inspect = (roles = guild(), extra: object = {}) => inspectRankRoles({ config: config(), guildId: GUILD, roles, reserved: new Set(), botRoleIds: [BOT], channels: [], ...extra });
  const change = (roleId: string, extra: object) => guild().map((entry) => (entry.id === roleId ? { ...entry, ...extra } : entry));

  it("serveur prêt : aucun problème, aucune remarque", () => expect(inspect()).toEqual({ problems: [], warnings: [] }));

  it.each([
    ["rôle au-dessus du bot", change(grades.Or, { position: 41 }), {}, "plus haut que le rôle du bot"],
    ["rôle au niveau du bot", change(grades.Or, { position: 40 }), {}, "plus haut que le rôle du bot"],
    ["rôle absent", guild().filter((entry) => entry.id !== grades.Or), {}, "n’existe pas"],
    ["rôle avec permissions", change(grades.Or, { permissions: "1024" }), {}, "donne des permissions"],
    ["rôle d'intégration", change(grades.Or, { managed: true }), {}, "géré par Discord"],
    ["permission du bot absente", change(BOT, { permissions: "0" }), {}, "Gérer les rôles"],
    ["rôle déjà utilisé", guild(), { reserved: new Set([rangs["Irrégulier"]]) }, "autre fonction"],
    ["rôle qui ouvre un salon", guild(), { channels: [{ name: "rankers", permission_overwrites: [{ id: rangs.Ranker, type: 0, allow: "1024", deny: "0" }] }] }, "rankers"],
  ])("bloque : %s", (_name, roles, extra, expected) => {
    const { problems } = inspect(roles, extra);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(expected);
  });

  it("signale sans bloquer : affichage, ordre, couleur concurrente, limite de 250 rôles", () => {
    expect(inspect(change(rangs.Ranker, { hoist: false, color: 1 })).warnings).toHaveLength(2);
    expect(inspect(change(grades.Or, { hoist: true, color: 0 })).warnings).toHaveLength(2);
    expect(inspect(change(rangs["Régulier"], { position: 39 })).warnings).toEqual([expect.stringContaining("ordre")]);
    expect(inspect([...guild(), role("900000000000000001", 35, { color: 5 })]).warnings).toEqual([expect.stringContaining("coloré")]);
    const full = [...guild(), ...Array.from({ length: 230 }, (_, n) => role(`8000000000000${String(n).padStart(5, "0")}`, 1))];
    expect(inspect(full).warnings).toEqual([expect.stringContaining("250")]);
    expect(inspect(full).problems).toEqual([]);
  });

  it("adoption : seulement proposée, par nom exact, jamais un rôle d'intégration", () => {
    const roles = [role(id(60), 5, { name: "ranker" }), role(id(61), 5, { name: "Ranker", managed: true }), role(id(62), 5, { name: "Rankers" })];
    expect(adoptionCandidates(roles, (name) => name.toLowerCase())).toEqual([{ key: "Ranker", id: id(60), name: "ranker" }]);
  });
});

describe("rôles à créer", () => {
  it("couvre exactement les rangs et les grades du site, dans l'ordre", () => {
    expect(RANK_ROLE_BLUEPRINT.map((role) => role.key).reverse()).toEqual([...TOWER_STEPS.map((step) => step.rank), "King of the Tower"]);
    expect(GRADE_ROLE_BLUEPRINT.map((role) => role.key).reverse()).toEqual(RANKS.map((rank) => rank.name));
  });

  it("reprend les couleurs V6 et reste lisible (3:1) sur Discord sombre et clair", () => {
    for (const role of GRADE_ROLE_BLUEPRINT) {
      expect(role.v6).toBe(GRADE_ART[role.key].mid);
      for (const background of ["#313338", "#2b2d31", "#ffffff", "#f2f3f5"]) expect(contrastRatio(role.color, background), `${role.key} ${background}`).toBeGreaterThanOrEqual(3);
    }
  });

  it("la fiche donne chaque nom et chaque couleur", () => {
    const doc = readFileSync("docs/ROLES_DISCORD_E04.md", "utf8");
    for (const role of [...RANK_ROLE_BLUEPRINT, ...GRADE_ROLE_BLUEPRINT]) expect(doc).toContain(role.name);
    for (const role of GRADE_ROLE_BLUEPRINT) expect(doc).toContain(role.color);
  });
});
