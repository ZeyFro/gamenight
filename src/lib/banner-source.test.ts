import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BANNER_CACHE_MAX_BYTES, BANNER_SOURCE_MAX_BYTES, BANNER_SOURCE_TIMEOUT_MS, clearStillBannerCache, loadStillBanner, parseFetchableBannerUrl } from "./banner-source";
import { animatedGif } from "./banner-still-fixtures";

const SOURCE = "https://static.klipy.com/anime.gif";
const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>();
const image = (bytes: Uint8Array = animatedGif(), headers: HeadersInit = {}) => new Response(bytes.slice(), { status: 200, headers });
const redirect = (location: string, status = 302) => new Response(null, { status, headers: { location } });

beforeEach(() => {
  clearStillBannerCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock); // aucun appel réseau réel
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("adresse appelée par le serveur", () => {
  it.each([
    "http://static.klipy.com/a.gif", "https://evil.example/a.gif", "https://static.klipy.com.evil.example/a.gif", "https://127.0.0.1/a.gif",
    "https://169.254.169.254/latest/meta-data", "https://static.klipy.com:8443/a.gif", "https://moi:secret@static.klipy.com/a.gif",
    "https://static.klipy.com@evil.example/a.gif", "https://klipy.com/gifs/a", "https://tenor.com/view/a", "file:///etc/passwd", "data:image/gif;base64,R0lG", "pas une adresse",
  ])("refuse %s", async (raw) => {
    expect(parseFetchableBannerUrl(raw)).toBeNull();
    await expect(loadStillBanner(raw)).rejects.toMatchObject({ code: "FORBIDDEN_URL" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("n'envoie que des en-têtes génériques, sans cookie, et lit elle-même les redirections", async () => {
    fetchMock.mockResolvedValue(image());
    await loadStillBanner(SOURCE);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url.href).toBe(SOURCE);
    expect(init).toMatchObject({ redirect: "manual", credentials: "omit", cache: "no-store" });
    expect(Object.keys(init.headers as object).sort()).toEqual(["Accept", "User-Agent"]);
    expect(JSON.stringify(init.headers)).not.toMatch(/gamenight/i);
  });
});

describe("redirection", () => {
  it("suit une redirection vers un hôte autorisé, relative comprise", async () => {
    fetchMock.mockResolvedValueOnce(redirect("https://media.tenor.com/a.gif")).mockResolvedValueOnce(redirect("/b.gif", 307)).mockResolvedValueOnce(image());
    expect((await loadStillBanner(SOURCE)).mime).toBe("image/gif");
    expect(fetchMock.mock.calls.map(([url]) => url.href)).toEqual([SOURCE, "https://media.tenor.com/a.gif", "https://media.tenor.com/b.gif"]);
  });

  it.each(["https://evil.example/a.gif", "http://static.klipy.com/a.gif", "http://169.254.169.254/", "//evil.example/a.gif", "https://static.klipy.com:444/a.gif", "https://u:p@static.klipy.com/a.gif"])(
    "redirection interdite : %s n'est jamais appelée", async (location) => {
      fetchMock.mockResolvedValueOnce(redirect("https://media.tenor.com/a.gif")).mockResolvedValueOnce(redirect(location)).mockResolvedValue(image());
      await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "FORBIDDEN_URL" });
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

  it("s'arrête après 3 sauts et refuse une redirection sans destination", async () => {
    fetchMock.mockImplementation(async () => redirect(SOURCE));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "TOO_MANY_REDIRECTS" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    fetchMock.mockImplementation(async () => new Response(null, { status: 302 }));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "FORBIDDEN_URL" });
  });
});

describe("taille, délai et type", () => {
  const endless = (onCancel?: () => void) => new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(new Uint8Array(256 * 1024)); },
    cancel() { onCancel?.(); },
  });

  it.each([[{}], [{ "content-length": "10" }]])("dépassement de 5 Mo pendant la lecture (en-têtes %j) : arrêt immédiat", async (headers) => {
    const cancelled = vi.fn();
    fetchMock.mockResolvedValue(new Response(endless(cancelled), { status: 200, headers: headers as HeadersInit }));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "TOO_BIG" });
    expect(cancelled).toHaveBeenCalled();
  });

  it("accepte exactement 5 Mo", async () => {
    const jpeg = new Uint8Array(BANNER_SOURCE_MAX_BYTES);
    jpeg.set([0xff, 0xd8, 0xff]);
    fetchMock.mockResolvedValue(image(jpeg));
    expect((await loadStillBanner(SOURCE)).bytes.byteLength).toBe(BANNER_SOURCE_MAX_BYTES);
  });

  it("délai dépassé pendant la connexion, puis pendant le corps", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      setTimeout(() => controller.abort(new DOMException("délai", "TimeoutError")), 20);
      return controller.signal;
    });
    fetchMock.mockImplementationOnce((_url, init) => new Promise((_resolve, reject) => init.signal!.addEventListener("abort", () => reject(init.signal!.reason))));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "TIMEOUT" });

    const stuck = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(animatedGif().slice(0, 20)); } });
    fetchMock.mockResolvedValueOnce(new Response(stuck, { status: 200 }));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(timeout).toHaveBeenCalledWith(BANNER_SOURCE_TIMEOUT_MS);
  });

  it("croit la signature du fichier, jamais l'en-tête reçu", async () => {
    fetchMock.mockResolvedValueOnce(image(new TextEncoder().encode("<!doctype html><script>1</script>"), { "content-type": "image/gif" }));
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "UNSUPPORTED" });
    fetchMock.mockResolvedValueOnce(image(animatedGif(), { "content-type": "text/html" }));
    expect((await loadStillBanner(SOURCE)).mime).toBe("image/gif");
  });
});

describe("cache des images fixes", () => {
  it("un seul appel par bannière, même en parallèle ; une autre adresse a la sienne", async () => {
    fetchMock.mockImplementation(async (url) => image(animatedGif(url.href === SOURCE ? 1 : 2)));
    const [first, again] = await Promise.all([loadStillBanner(SOURCE), loadStillBanner(SOURCE)]);
    expect(again).toBe(first);
    expect(await loadStillBanner(SOURCE)).toBe(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await loadStillBanner(`${SOURCE}?2`)).bytes).not.toEqual(first.bytes);
  });

  it("hébergeur en panne : l'échec n'est pas mémorisé", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed")).mockResolvedValueOnce(new Response("x", { status: 503 })).mockResolvedValueOnce(image());
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "NETWORK" });
    await expect(loadStillBanner(SOURCE)).rejects.toMatchObject({ code: "HTTP" });
    expect((await loadStillBanner(SOURCE)).mime).toBe("image/gif");
  });

  it("reste borné : la plus ancienne image part d'abord", async () => {
    const jpeg = new Uint8Array(BANNER_SOURCE_MAX_BYTES);
    jpeg.set([0xff, 0xd8, 0xff]);
    fetchMock.mockImplementation(async () => image(jpeg));
    const count = Math.floor(BANNER_CACHE_MAX_BYTES / BANNER_SOURCE_MAX_BYTES) + 1;
    for (let i = 0; i < count; i += 1) await loadStillBanner(`${SOURCE}?${i}`);
    expect(fetchMock).toHaveBeenCalledTimes(count);
    await loadStillBanner(`${SOURCE}?${count - 1}`);
    expect(fetchMock).toHaveBeenCalledTimes(count);
    await loadStillBanner(`${SOURCE}?0`);
    expect(fetchMock).toHaveBeenCalledTimes(count + 1);
  });
});
