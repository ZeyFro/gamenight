import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { profileVisibilityText } from "./profile-visibility";

describe("réglage du masquage (#1173)", () => {
  it("dit, avant comme après, que le nom reste dans les listes d'invitation", () => {
    expect(profileVisibilityText("COMMUNITY")).toMatch(/nom reste dans les listes d’invitation/);
    expect(profileVisibilityText("HIDDEN")).toMatch(/t’inviter.*nom reste dans ces listes/);
    expect(readFileSync("src/app/potes/page.tsx", "utf8")).toContain("profileVisibilityText(visibility)");
  });
});
