// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StyledName } from "@/components/ProfileCosmetics";
import { getProfileCosmetic, PROFILE_COSMETICS, PROFILE_KIND_FIELD } from "@/lib/profile-cosmetics";
import { buildPresentation } from "@/lib/profile-customization";

const fonts = PROFILE_COSMETICS.filter((item) => item.kind === "NAME_FONT");
const slug = (id: string) => id.replace("font-", "");
afterEach(cleanup);

describe("polices de pseudo", () => {
  it("12 polices dans leur propre emplacement, chacune chargée et stylée", () => {
    expect(fonts).toHaveLength(12);
    expect(PROFILE_KIND_FIELD.NAME_FONT).toBe("nameFontId");
    const css = readFileSync("src/app/profile-cosmetics.css", "utf8");
    const loader = readFileSync("src/app/pseudo-fonts.ts", "utf8");
    for (const { id } of fonts) {
      expect(css, id).toContain(`.pc-name.pc-${id} { font-family: var(--pf-${slug(id)})`);
      expect(loader, id).toContain(`variable: "--pf-${slug(id)}"`);
    }
    // Aucune police téléchargée tant qu'aucun pseudo affiché ne l'utilise.
    expect(loader.match(/preload: false/g)?.length).toBeGreaterThanOrEqual(12);
  });

  it("police et couleur se cumulent ; une police non possédée est ignorée", () => {
    const base = { customization: { nameFontId: "font-comic", nameStyleId: "name-aurora" }, unlockedBadges: [], effectsEnabled: true };
    const view = buildPresentation({ ...base, owned: new Set(["font-comic", "name-aurora"]) } as unknown as Parameters<typeof buildPresentation>[0]);
    const { container } = render(<StyledName name="Zey" view={view} />);
    expect(container.firstElementChild?.className.split(" ")).toEqual(expect.arrayContaining(["pc-name", "pc-font-comic", "pc-name-aurora"]));
    const without = buildPresentation({ ...base, owned: new Set(["name-aurora"]) } as unknown as Parameters<typeof buildPresentation>[0]);
    expect(without?.nameFont).toBeNull();
    expect(without?.nameStyle).toEqual(getProfileCosmetic("name-aurora"));
  });
});
