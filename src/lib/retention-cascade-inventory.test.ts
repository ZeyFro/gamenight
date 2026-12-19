import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Garde d'inventaire de l'effacement réel (docs/RETENTION_BASCULE.md § 1) : la purge des lignes `Session`,
 * `Tournament` et `InstantSession` (retention.ts) supprime AUSSI tout ce qui les référence en `Cascade`, et
 * seules les relations `SetNull` survivent. Ajouter un modèle relié à l'un de ces trois parents change donc
 * silencieusement ce que la bascule efface : ce test échoue, il faut alors décider (cascade voulue ? résumé
 * durable ?), mettre à jour la liste ci-dessous ET le document. Une relation sans `onDelete` (Restrict) ferait
 * échouer la suppression du parent : refusée aussi.
 */

const PARENTS = ["Session", "Tournament", "InstantSession"] as const;
type Parent = (typeof PARENTS)[number];

/** Effacé avec le parent (cascade). */
const CASCADED: Record<Parent, string[]> = {
  Session: [
    "ChatMessage", "Debt", "Proposal", "SessionApplication", "SessionDiscordSpace", "SessionGalleryMedia",
    "SessionInvite", "SessionPreparation", "SessionRating", "SessionSeat", "SessionVeto",
    "SessionVoicePresenceConsent", "SessionVoicePresenceControl", "SessionVoicePresenceGap",
    "SessionVoicePresenceInterval", "SuperlativeVote",
  ],
  Tournament: [
    "TeamTournamentGuest", "TournamentMatch", "TournamentMatchReport", "TournamentParticipant",
    "TournamentPrediction", "TournamentTeam", "TournamentTeamEntry", "TournamentTeamMember", "TournamentTeamSettings",
  ],
  InstantSession: ["InstantSessionInterest", "InstantSessionPresenceInterval"],
};

/** Conservé : la ligne survit, son lien vers le parent passe à NULL (résumé durable). */
const SURVIVES_SET_NULL: Record<Parent, string[]> = {
  Session: ["Pronostic", "SessionAttendance", "SessionAvailabilityPoll", "SessionResult", "SuperlativeAward", "XpBet"],
  Tournament: [],
  InstantSession: [],
};

function relationsToParents() {
  const schema = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8");
  const found: { parent: Parent; model: string; onDelete: string }[] = [];
  for (const block of schema.split(/\n(?=model )/)) {
    const model = block.match(/^model (\w+)/)?.[1];
    if (!model) continue;
    for (const line of block.split("\n")) {
      const parts = line.trim().split(/\s+/);
      const type = (parts[1] ?? "").replace(/[?\[\]]/g, "");
      if (!(PARENTS as readonly string[]).includes(type) || !/fields:/.test(line)) continue;
      found.push({ parent: type as Parent, model, onDelete: line.match(/onDelete: (\w+)/)?.[1] ?? "(défaut)" });
    }
  }
  return found;
}

describe("inventaire des relations vers Session / Tournament / InstantSession (effacement réel)", () => {
  const relations = relationsToParents();

  for (const parent of PARENTS) {
    it(`${parent} : cascades et survivants exactement ceux documentés`, () => {
      const cascaded = relations.filter((r) => r.parent === parent && r.onDelete === "Cascade").map((r) => r.model).sort();
      const setNull = relations.filter((r) => r.parent === parent && r.onDelete === "SetNull").map((r) => r.model).sort();
      expect(cascaded).toEqual([...CASCADED[parent]].sort());
      expect(setNull).toEqual([...SURVIVES_SET_NULL[parent]].sort());
    });

    it(`${parent} : aucune relation Restrict / NoAction qui bloquerait la suppression du parent`, () => {
      const blocking = relations.filter((r) => r.parent === parent && !["Cascade", "SetNull"].includes(r.onDelete));
      expect(blocking).toEqual([]);
    });
  }
});
