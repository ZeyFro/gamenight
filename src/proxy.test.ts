import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/admin", () => ({ hasAdminAccess: vi.fn(async () => false), hasTowerModerationAccess: vi.fn(async () => false) }));
import { proxy } from "./proxy";

describe("proxy : lancement d'une Activity Discord sur « / »", () => {
  it("redirige vers /discord/activity en gardant la requête, avec des ancêtres autorisés limités à discord.com et *.discordsays.com", async () => {
    const response = await proxy(new NextRequest("https://gamenight.example/?frame_id=1&instance_id=2&platform=desktop"));
    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("https://gamenight.example/discord/activity?frame_id=1&instance_id=2&platform=desktop");
    expect(response.headers.get("content-security-policy")).toBe("frame-ancestors https://discord.com https://*.discordsays.com");
    expect(response.headers.get("x-frame-options")).toBeNull();
  });

  it("sans frame_id et instance_id, « / » est laissé tel quel (aucun en-tête d'encadrement posé ici)", async () => {
    const response = await proxy(new NextRequest("https://gamenight.example/?frame_id=1"));
    expect(response.status).toBe(200);
    expect(response.headers.get("content-security-policy")).toBeNull();
  });
});
