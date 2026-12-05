import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn(), apply: vi.fn(), revalidatePath: vi.fn() }));
vi.mock("@/lib/current-user", () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/discord-game-roles", () => ({ applyGameRoleChoices: mocks.apply }));

import { saveGameRolesAction } from "./actions";

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [key, value] of entries) data.append(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getCurrentUser.mockResolvedValue({ id: "session-user" });
  mocks.apply.mockResolvedValue({ ok: true, results: [] });
});

describe("saveGameRolesAction", () => {
  it("non connecté : refusé, rien n'est appliqué", async () => {
    mocks.getCurrentUser.mockResolvedValue(null);
    const result = await saveGameRolesAction(null, form([["role", "1"]]));
    expect(result).toMatchObject({ ok: false });
    expect(mocks.apply).not.toHaveBeenCalled();
  });

  it("l'identité vient de la session : un userId forgé dans le formulaire est ignoré", async () => {
    await saveGameRolesAction(null, form([["userId", "victime"], ["listed", "11"], ["listed", "12"], ["role", "12"]]));
    expect(mocks.apply).toHaveBeenCalledWith({ userId: "session-user", listedIds: ["11", "12"], checkedIds: ["12"] });
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/profil/roles");
  });

  it("les valeurs de fichier du formulaire sont ignorées", async () => {
    const data = new FormData();
    data.append("role", new File(["x"], "x.txt"));
    data.append("listed", "11");
    await saveGameRolesAction(null, data);
    expect(mocks.apply).toHaveBeenCalledWith({ userId: "session-user", listedIds: ["11"], checkedIds: [] });
  });

  it("un refus du service est renvoyé tel quel, sans revalidation", async () => {
    mocks.apply.mockResolvedValue({ ok: false, error: "Trop de demandes" });
    expect(await saveGameRolesAction(null, form([["listed", "11"]]))).toEqual({ ok: false, error: "Trop de demandes" });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});
