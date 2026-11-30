// B05 : liste puis archive les fils Discord orphelins de soirées supprimées.
// Dry-run par défaut ; MODE=execute pour agir. DATABASE_URL et (en execute) DISCORD_BOT_TOKEN requis.
// Usage : node scripts/archive-orphan-threads.mjs [prefixe ...]   (défaut : les 6 soirées du constat B05)
// Archive + verrouille (jamais de suppression), comme l'archivage de la file. Idempotent.
import { pathToFileURL } from "node:url";

export const DEFAULT_PREFIXES = ["cmx2a0kh", "cmx29yr0", "cmx29wxd", "cmx24ifu", "cmx0z0ll", "cmwuswnq"];
const SLOT = /^[^:]+:SESSION:([^:]+):([a-z-]+)$/;

/**
 * Pure. rows : { targetSlot, status, discordThreadId }[] ; existingSessionIds : ids encore en base.
 * Retourne les fils à archiver (soirée supprimée, fil créé, ni archivé ni supprimé) et les ignorés avec raison.
 */
export function selectOrphanThreads(rows, existingSessionIds, prefixes) {
  const bySession = new Map();
  for (const row of rows) {
    const m = SLOT.exec(row.targetSlot);
    if (!m || !prefixes.some((p) => m[1].startsWith(p))) continue;
    const entry = bySession.get(m[1]) ?? { thread: null, archived: false, deleted: false };
    if (m[2] === "thread" && row.status === "SENT" && row.discordThreadId) entry.thread = row.discordThreadId;
    if (m[2] === "thread-archive" && row.status === "SENT") entry.archived = true;
    if (m[2] === "thread-delete" && row.status === "SENT") entry.deleted = true;
    bySession.set(m[1], entry);
  }
  const toArchive = [];
  const skipped = [];
  for (const [sessionId, e] of [...bySession].sort()) {
    const reason = existingSessionIds.has(sessionId) ? "soirée encore en base"
      : !e.thread ? "aucun fil créé"
      : e.deleted ? "fil déjà supprimé"
      : e.archived ? "fil déjà archivé" : null;
    if (reason) skipped.push({ sessionId, reason });
    else toArchive.push({ sessionId, threadId: e.thread });
  }
  return { toArchive, skipped };
}

async function main() {
  const execute = process.env.MODE === "execute";
  const prefixes = process.argv.length > 2 ? process.argv.slice(2) : DEFAULT_PREFIXES;
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient();
  try {
    const rows = await db.notificationDelivery.findMany({
      where: { OR: prefixes.map((p) => ({ targetSlot: { contains: `:SESSION:${p}` } })) },
      select: { targetSlot: true, status: true, discordThreadId: true },
    });
    const ids = [...new Set(rows.map((r) => SLOT.exec(r.targetSlot)?.[1]).filter(Boolean))];
    const existing = new Set((await db.session.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((s) => s.id));
    const { toArchive, skipped } = selectOrphanThreads(rows, existing, prefixes);
    console.log(`Mode : ${execute ? "EXECUTE" : "dry-run"} ; préfixes sans aucune livraison : ${prefixes.filter((p) => !ids.some((i) => i.startsWith(p))).join(", ") || "aucun"}`);
    for (const s of skipped) console.log(`ignoré  ${s.sessionId} : ${s.reason}`);
    for (const t of toArchive) {
      if (!execute) { console.log(`à archiver  ${t.sessionId} fil ${t.threadId}`); continue; }
      const res = await fetch(`https://discord.com/api/v10/channels/${t.threadId}`, {
        method: "PATCH",
        headers: { Authorization: `Bot ${process.env.DISCORD_BOT_TOKEN}`, "Content-Type": "application/json" },
        body: JSON.stringify({ archived: true, locked: true }),
        signal: AbortSignal.timeout(15_000),
      });
      console.log(`${res.ok ? "archivé" : res.status === 404 ? "déjà absent (404)" : `ÉCHEC ${res.status}`}  ${t.sessionId} fil ${t.threadId}`);
      await new Promise((r) => setTimeout(r, 1000));
    }
  } finally {
    await db.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
