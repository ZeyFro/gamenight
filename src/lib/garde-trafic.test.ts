import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guardTraffic, visitorKey, WINDOW_MS } from "../../scripts/garde-trafic.mjs";

const stops: (() => void)[] = [];
afterEach(() => { for (const stop of stops.splice(0)) stop(); });

async function start(options: Parameters<typeof guardTraffic>[1], handler = vi.fn((_req, res) => { res.end("page"); })) {
  const server = createServer(guardTraffic(handler, { log: () => undefined, ...options }));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  stops.push(() => { server.closeAllConnections(); server.close(); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const ask = (path = "/", ip: string | null = "203.0.113.1") => fetch(base + path, { headers: ip ? { "cf-connecting-ip": ip } : {} });
  return { ask, handler };
}

describe("garde du trafic du serveur maison", () => {
  it("arrête un visiteur qui insiste, sans gêner les autres, puis le laisse revenir", async () => {
    let time = 0;
    const { ask } = await start({ maxPerVisitor: 2, now: () => time });
    expect([(await ask()).status, (await ask()).status]).toEqual([200, 200]);
    const refused = await ask();
    expect([refused.status, refused.headers.get("retry-after")]).toEqual([429, "10"]);
    expect((await ask("/", "203.0.113.2")).status).toBe(200);
    time = WINDOW_MS;
    expect((await ask()).status).toBe(200);
  });

  it("compte à part les fichiers, bien moins coûteux que les pages", async () => {
    const { ask } = await start({ maxPerVisitor: 1, maxFiles: 2 });
    expect((await ask("/")).status).toBe(200);
    expect((await ask("/sessions")).status).toBe(429);
    expect([(await ask("/_next/static/a.js")).status, (await ask("/media/banners/u/1.jpg")).status, (await ask("/favicon.ico")).status]).toEqual([200, 200, 429]);
  });

  it("arrête une rafale simultanée d'un visiteur, un autre passe", async () => {
    const waiting: (() => void)[] = [];
    const { ask } = await start({ maxActivePerVisitor: 1 }, vi.fn((_req, res) => { waiting.push(() => res.end("page")); }));
    const first = ask();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    expect((await ask()).status).toBe(429);
    const other = ask("/", "203.0.113.2");
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    for (const end of waiting) end();
    expect([(await first).status, (await other).status]).toEqual([200, 200]);
    const again = ask();
    await vi.waitFor(() => expect(waiting).toHaveLength(3));
    waiting[2]();
    expect((await again).status).toBe(200);
  });

  it("ne limite jamais les tâches du serveur, la santé ni Discord", async () => {
    const { ask } = await start({ maxPerVisitor: 0, maxActive: 0 });
    for (const path of ["/api/health", "/api/discord/interactions?x=1"]) expect((await ask(path)).status).toBe(200);
    expect((await ask("/api/cron/reminders", null)).status).toBe(200);
    expect((await ask("/")).status).toBe(429);
  });

  it("répond « occupé » au-delà des demandes en cours, et libère la place à la fin", async () => {
    const waiting: (() => void)[] = [];
    const { ask } = await start({ maxActive: 1 }, vi.fn((_req, res) => { waiting.push(() => res.end("page")); }));
    const first = ask();
    await vi.waitFor(() => expect(waiting).toHaveLength(1));
    expect((await ask()).status).toBe(503);
    waiting[0]();
    expect((await first).status).toBe(200);
    const again = ask();
    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    waiting[1]();
    expect((await again).status).toBe(200);
  });

  it("refuse les adresses des robots sans réveiller l'application, jamais les vraies pages", async () => {
    const { ask, handler } = await start({});
    for (const path of ["/wp-login.php", "/.env", "/.git/config", "/a/config.php?x=1", "/cgi-bin/x", "//wp-admin/"]) expect((await ask(path)).status).toBe(404);
    expect(handler).not.toHaveBeenCalled();
    for (const path of ["/", "/sessions", "/.well-known/assetlinks.json", "/profil/environnement", "/_next/static/a.js", "/media/banners/u/1.jpg"]) expect((await ask(path)).status).toBe(200);
  });

  it("compte un réseau IPv6 /64 comme un seul visiteur", () => {
    expect(visitorKey("2001:db8:0:1::1")).toBe(visitorKey("2001:0db8:0000:0001:ffff::9"));
    expect(visitorKey("2001:db8:0:1::1")).not.toBe(visitorKey("2001:db8:0:2::1"));
    expect(visitorKey("::1")).toBe("0:0:0:0");
    expect(visitorKey("203.0.113.1")).toBe("203.0.113.1");
  });
});
