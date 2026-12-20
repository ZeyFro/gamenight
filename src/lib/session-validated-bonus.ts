import { awardXp } from "@/lib/xp-actions";
import { SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS, sessionValidatedBonusAmount } from "@/lib/xp";
import { trackMissionProgress } from "@/lib/missions/hooks";
import { grantSessionValidatedBoosters, runTcgHook } from "@/lib/tcg/booster-service";

/**
 * R04 : bonus « soirée validée », versé à la transition VOTING vers SCHEDULED (clôture, tirage, choix de l'organisateur) aux
 * joueurs confirmés = les votants du jeu retenu (même définition que PARTICIPATE). Une soirée à moins de 2 joueurs confirmés ne
 * rapporte rien ; l'organisateur n'a son supplément que s'il est lui-même confirmé. Idempotent : clé unique du ledger
 * `(communauté, joueur, SESSION_VALIDATED_BONUS, id de la soirée)` + plafond glissant de `xpWindowCap`. Aucune notification propre ;
 * l'annonce de niveau normale s'applique via `awardXp`. T04 : +1 booster TCG par joueur confirmé, mêmes règles de seuil et d'idempotence
 * (sans effet tant que TCG_ENABLED est éteint ; une panne du TCG ne fait jamais échouer la validation). L'annulation ultérieure ne retire rien (le ledger est append-only, comme
 * PARTICIPATE, qui n'est pas retiré non plus).
 */
export async function awardSessionValidatedBonus(
  session: { id: string; communityId: string | null; createdById: string },
  participantIds: readonly string[],
): Promise<number> {
  const unique = [...new Set(participantIds)];
  await runTcgHook("session-validated", 0, () => grantSessionValidatedBoosters(session, unique, SESSION_VALIDATED_BONUS_MIN_PARTICIPANTS));
  let awarded = 0;
  for (const userId of unique) {
    const amount = sessionValidatedBonusAmount(userId === session.createdById, unique.length);
    if (amount === null) return 0;
    const result = await awardXp(userId, session.communityId, "SESSION_VALIDATED_BONUS", session.id, amount, { applyStreak: false });
    if (result.awarded) {
      awarded += 1;
      // R08 : seulement le gain NEUF du ledger (un rejeu de la validation n'est pas « awarded » : pas de double comptage).
      await trackMissionProgress("session-validated", userId, session.communityId, "SESSION_VALIDATED", 1);
    }
  }
  return awarded;
}
