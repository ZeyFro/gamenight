import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AuditLine } from "@/components/AuditLine";

/** #1224 : un instant réel s'affiche à l'heure de Paris, jamais avec `formatDateTimeFr` (réservé à l'heure murale). */
describe("affichage des instants réels", () => {
  it.each([
    ["hiver", "2026-12-26T20:14:00Z", "21:14"],
    ["été", "2026-07-14T19:14:00Z", "21:14"],
  ])("« Modifié par » donne l'heure de Paris (%s)", (_, instant, heure) => {
    for (const compact of [false, true]) {
      expect(renderToStaticMarkup(<AuditLine discordName="Admin" discordAvatar={null} date={new Date(instant)} compact={compact} />)).toContain(heure);
    }
  });

  it("aucun `createdAt`, `updatedAt`, `revokedAt` ou `sentAt` n'est formaté comme une heure murale", () => {
    const src = path.resolve(__dirname, "..");
    const fautifs = (readdirSync(src, { recursive: true }) as string[])
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .flatMap((file) =>
        [...readFileSync(path.join(src, file), "utf8").matchAll(/formatDateTimeFr\([^()]*\.(createdAt|updatedAt|revokedAt|sentAt)\)/g)].map(
          (match) => `${file} : ${match[0]}`
        )
      );
    expect(fautifs).toEqual([]);
  });
});
