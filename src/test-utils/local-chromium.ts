import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

/**
 * Relance `launch` une fois si le démarrage échoue. Un Chrome lent ou bloqué sur un runner chargé ne doit pas
 * faire échouer toute la CI : la seconde tentative repart d'un processus et d'un profil neufs.
 */
export async function withStartupRetry<T>(launch: () => Promise<T>, attempts = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try { return await launch(); } catch (error) {
      lastError = error;
      if (attempt < attempts) await delay(500);
    }
  }
  throw lastError;
}

/**
 * Supprime un profil Chromium temporaire. Chromium écrit encore dedans (crashpad, zygote) juste après la
 * fermeture : la suppression récursive lève alors ENOTEMPTY même avec `maxRetries`. Le profil est un
 * temporaire de test qui n'a aucun effet sur les assertions : on réessaie avec un délai croissant, puis on
 * abandonne sans lever (un dossier /tmp résiduel est préférable à une CI rouge). Renvoie `true` si le
 * dossier a disparu.
 */
export async function removeProfileDirectory(
  directory: string,
  options: { attempts?: number; retryDelayMs?: number; remove?: (dir: string) => void; wait?: (ms: number) => Promise<unknown> } = {},
): Promise<boolean> {
  const attempts = options.attempts ?? 6;
  const retryDelayMs = options.retryDelayMs ?? 150;
  const remove = options.remove ?? ((dir: string) => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 }));
  const wait = options.wait ?? delay;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      remove(directory);
      return true;
    } catch {
      if (attempt === attempts - 1) return false;
      await wait(retryDelayMs * (attempt + 1));
    }
  }
  return false;
}

/**
 * Budget du handshake WebSocket CDP. Sur un runner 2 vCPU chargé, Chrome écrit DevToolsActivePort
 * avant d'accepter la connexion : 5 s étaient trop justes et ont fait échouer la CI de façon
 * transitoire (même test vert sur d'autres PR au même moment). Budget borné, avec une reprise.
 */
const CDP_CONNECT_TIMEOUT_MS = 15_000;
const CDP_CONNECT_ATTEMPTS = 2;

function openCdpSocket(url: string): Promise<WebSocket> {
  const socket = new WebSocket(url);
  return new Promise<WebSocket>((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); reject(new Error("Connexion CDP locale expirée")); }, CDP_CONNECT_TIMEOUT_MS);
    socket.addEventListener("open", () => { clearTimeout(timer); resolve(socket); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timer); socket.close(); reject(new Error("Connexion CDP locale refusée")); }, { once: true });
  });
}

/** Chromium local via CDP natif Node22 : aucune dépendance ni navigation distante. */
export class LocalChromium {
  private process: ChildProcess;
  private directory: string;
  private socket!: WebSocket;
  private session?: string;
  private sequence = 0;
  private diagnostics = "";
  private pending = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> }>();

  private constructor(executable: string) {
    this.directory = mkdtempSync(join(tmpdir(), "gamenight-header-browser-"));
    this.process = spawn(executable, ["--headless", "--no-sandbox", "--disable-gpu", "--disable-background-networking", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${this.directory}`, "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
    this.process.stderr?.on("data", data => { this.diagnostics = (this.diagnostics + String(data)).slice(-4000); });
    this.process.on("error", error => { this.diagnostics = error.message; });
  }

  static async open() {
    // Le runner Ubuntu fournit Chrome stable ; son Chromium séparé est un
    // snapshot. Préférer le navigateur stable, puis le Chromium système local.
    const executable = ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe"].find(path => existsSync(path));
    if (!executable) throw new Error("Chrome/Chromium local requis pour le test tactile, à un emplacement standard.");
    return withStartupRetry(() => LocalChromium.launch(executable));
  }

  private static async launch(executable: string) {
    const browser = new LocalChromium(executable);
    try {
      const portFile = join(browser.directory, "DevToolsActivePort");
      const startupDeadline = performance.now() + 30_000;
      let endpoint: string[] | undefined;
      while (performance.now() < startupDeadline) {
        if (existsSync(portFile)) {
          const parts = readFileSync(portFile, "utf8").trim().split("\n");
          if (/^\d+$/.test(parts[0]) && parts[1]?.startsWith("/devtools/browser/")) { endpoint = parts; break; }
        }
        if (browser.process.exitCode !== null || browser.process.signalCode !== null) break;
        await delay(50);
      }
      if (!endpoint) {
        const safe = browser.diagnostics.replace(/[a-z][a-z0-9+.-]*:\/\/[^\s'"<>]+/gi, raw => {
          try { const url = new URL(raw); return url.origin + url.pathname; } catch { return "[URL masquée]"; }
        });
        throw new Error(`Chromium non prêt (${executable}, sortie=${browser.process.exitCode}, signal=${browser.process.signalCode}) : ${safe || "aucun diagnostic reçu"}`);
      }
      const [port, path] = endpoint;
      console.info(`Navigateur tactile : ${executable}`);
      const socketUrl = `ws://127.0.0.1:${port}${path}`;
      for (let attempt = 1; attempt <= CDP_CONNECT_ATTEMPTS; attempt += 1) {
        try { browser.socket = await openCdpSocket(socketUrl); break; }
        catch (error) {
          if (attempt === CDP_CONNECT_ATTEMPTS) throw error;
          await delay(500);
        }
      }
      browser.socket.addEventListener("message", event => {
        const message = JSON.parse(String(event.data));
        const pending = browser.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        browser.pending.delete(message.id);
        if (message.error) pending.reject(new Error(message.error.message));
        else pending.resolve(message.result);
      });
      const target = await browser.command("Target.createTarget", { url: "about:blank" }) as { targetId: string };
      const attached = await browser.command("Target.attachToTarget", { targetId: target.targetId, flatten: true }) as { sessionId: string };
      browser.session = attached.sessionId;
      await browser.command("Page.enable");
      await browser.command("Network.enable");
      await browser.command("Network.setBlockedURLs", { urls: ["http://*", "https://*"] });
      return browser;
    } catch (error) {
      await browser.close();
      throw error;
    }
  }

  async command(method: string, params: Record<string, unknown> = {}) {
    const id = ++this.sequence;
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`Commande CDP expirée : ${method}`)); }, 5000);
      this.pending.set(id, { resolve, reject, timer });
      this.socket.send(JSON.stringify({ id, method, params, ...(this.session ? { sessionId: this.session } : {}) }));
    });
  }

  async evaluate<T>(expression: string): Promise<T> {
    const reply = await this.command("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }) as { result: { value: T }; exceptionDetails?: { text: string } };
    if (reply.exceptionDetails) throw new Error(reply.exceptionDetails.text);
    return reply.result.value;
  }

  async render(html: string, width: number, touch: boolean) {
    await this.command("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: touch });
    await this.command("Emulation.setTouchEmulationEnabled", { enabled: touch, maxTouchPoints: 1 });
    await this.evaluate(`document.open();document.write(${JSON.stringify(html)});document.close();`);
    await this.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
  }

  async close() {
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(new Error("Navigateur fermé")); }
    this.pending.clear();
    if (this.socket?.readyState === WebSocket.OPEN && this.process.exitCode === null && this.process.signalCode === null) {
      const exited = new Promise<void>(resolve => this.process.once("exit", () => resolve()));
      this.socket.send(JSON.stringify({ id: ++this.sequence, method: "Browser.close" }));
      await Promise.race([exited, delay(3000)]);
    }
    this.socket?.close();
    if (this.process.exitCode === null && this.process.signalCode === null) {
      const exited = new Promise<void>(resolve => this.process.once("exit", () => resolve()));
      this.process.kill("SIGTERM");
      await Promise.race([exited, delay(3000)]);
      if (this.process.exitCode === null && this.process.signalCode === null) { this.process.kill("SIGKILL"); await exited; }
    }
    await removeProfileDirectory(this.directory);
  }
}
