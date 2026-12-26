import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// #1171 : deux débordements à 320 px, mesurés au navigateur (25 px et 46 px). Sans navigateur en CI, la garde tient sur les classes.
const source = (file: string) => readFileSync(file, "utf8");

describe("soirée à 320 px", () => {
  it("vote, veto et « Retirer ma proposition » passent à la ligne", () => {
    expect(source("src/app/sessions/[id]/page.tsx")).toMatch(/flex flex-wrap items-center justify-between gap-3">\s*<VoteButton/);
  });

  it("les listes de la page des invités ne dépassent pas leur carte", () => {
    const page = source("src/app/sessions/[id]/invites/page.tsx");
    for (const name of ["visibility", "coOrganizerId"]) expect(page).toMatch(new RegExp(`<select name="${name}"[^>]*className="w-full min-w-0 `));
  });
});
