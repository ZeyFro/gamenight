"use server";

import type { CardRarity, CardTradeReportReason, CardTradeStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { runMemberAction, type ActionResult } from "@/lib/session-member";
import type { CardView } from "@/lib/tcg/card-view";
import { isCardTradesActive } from "@/lib/tcg/config";
import { acceptTrade, blockPlayer, closeTrade, proposeTrade, reportTrade, unblockPlayer } from "@/lib/tcg/trade-service";
import { tradeIdSchema, tradePlayerSchema, tradeProposalSchema, tradeReportSchema } from "@/lib/validations";

/** Actions des échanges de cartes (docs/CARTES_ECHANGES.md). Le joueur et son serveur viennent toujours de la session. */

/** Une offre envoyée, fermée ou acceptée change aussi les doublons libres de l'atelier et de l'album. */
function refresh(result: { ok: boolean }): void {
  if (!result.ok) return;
  for (const path of ["/cartes/echanges", "/cartes/album", "/cartes/atelier"]) revalidatePath(path);
  revalidatePath("/cartes/album/[jeu]", "page");
}

export async function proposeTradeAction(input: { friendId: string; gameKey: string; rarity: CardRarity; offeredCardId: string }): Promise<ActionResult<{ tradeId: string }>> {
  const result = await runMemberAction({ name: "tcgTradePropose", enabled: isCardTradesActive(), schema: tradeProposalSchema, input }, (member, proposal) => proposeTrade(member, proposal));
  refresh(result);
  return result;
}

export async function acceptTradeAction(input: { tradeId: string }): Promise<ActionResult<{ card: CardView }>> {
  const result = await runMemberAction({ name: "tcgTradeAccept", enabled: isCardTradesActive(), schema: tradeIdSchema, input }, (member, { tradeId }) => acceptTrade(member, tradeId));
  refresh(result);
  if (result.ok) revalidatePath("/missions");
  return result;
}

/** Refuser une offre reçue ou annuler une offre envoyée. */
export async function closeTradeAction(input: { tradeId: string }): Promise<ActionResult<{ status: CardTradeStatus }>> {
  const result = await runMemberAction({ name: "tcgTradeClose", enabled: isCardTradesActive(), schema: tradeIdSchema, input }, (member, { tradeId }) => closeTrade(member, tradeId));
  refresh(result);
  return result;
}

export async function reportTradeAction(input: { tradeId: string; reason: CardTradeReportReason; note: string }): Promise<ActionResult<object>> {
  const result = await runMemberAction({ name: "tcgTradeReport", enabled: isCardTradesActive(), schema: tradeReportSchema, input, rateLimit: { limit: 5 } }, (member, report) => reportTrade(member, report));
  refresh(result);
  return result;
}

export async function blockPlayerAction(input: { playerId: string }): Promise<ActionResult<object>> {
  const result = await runMemberAction({ name: "tcgTradeBlock", enabled: isCardTradesActive(), schema: tradePlayerSchema, input }, (member, { playerId }) => blockPlayer(member, playerId));
  refresh(result);
  return result;
}

export async function unblockPlayerAction(input: { playerId: string }): Promise<ActionResult<object>> {
  const result = await runMemberAction({ name: "tcgTradeBlock", enabled: isCardTradesActive(), schema: tradePlayerSchema, input }, (member, { playerId }) => unblockPlayer(member, playerId));
  refresh(result);
  return result;
}
