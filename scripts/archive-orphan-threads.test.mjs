import { describe, expect, it } from "vitest";
import { selectOrphanThreads } from "./archive-orphan-threads.mjs";

const row = (id, kind, status = "SENT", discordThreadId = null) => ({ targetSlot: `default-guild:SESSION:${id}:${kind}`, status, discordThreadId });

describe("selectOrphanThreads", () => {
  it("sélectionne seulement les fils de soirées supprimées, non archivés", () => {
    const rows = [
      row("cmx2a0khAAA", "thread", "SENT", "111"),
      row("cmx29yr0BBB", "thread", "SENT", "222"),
      row("cmx29yr0BBB", "thread-archive"),
      row("cmx29wxdCCC", "thread", "SENT", "333"),
      row("cmx24ifuDDD", "thread", "FAILED", "444"),
      row("cmx0z0llEEE", "thread", "SENT", "555"),
      row("cmx0z0llEEE", "thread-delete"),
      row("autreXXX", "thread", "SENT", "999"),
    ];
    const r = selectOrphanThreads(rows, new Set(["cmx29wxdCCC"]), ["cmx2a0kh", "cmx29yr0", "cmx29wxd", "cmx24ifu", "cmx0z0ll"]);
    expect(r.toArchive).toEqual([{ sessionId: "cmx2a0khAAA", threadId: "111" }]);
    expect(r.skipped.map((s) => s.reason).sort()).toEqual(["aucun fil créé", "fil déjà archivé", "fil déjà supprimé", "soirée encore en base"]);
  });
});
