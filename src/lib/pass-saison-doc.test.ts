import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { getProfileCosmetic } from "./profile-cosmetics";

// Une pièce qu'on gagne ailleurs ne donnerait rien au palier à qui l'a déjà (#1162).
it("l'exemple de docs/PASS_SAISON.md ne montre aucune pièce gagnée ailleurs qu'au pass", () => {
  const [, example] = /```json\n([\s\S]*?)```/.exec(readFileSync("docs/PASS_SAISON.md", "utf8"))!;
  for (const id of Object.values(JSON.parse(example) as Record<string, Record<string, string>>).flatMap((tiers) => Object.values(tiers))) {
    const acquisition = getProfileCosmetic(id)?.acquisition;
    if (acquisition) expect(acquisition, id).toMatchObject({ rule: { type: "seasonPass" } });
  }
});
