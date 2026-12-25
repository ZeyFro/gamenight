import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDay } from "@/components/cartes/album-format";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { requireAdmin } from "@/lib/admin";
import { pageMetadata } from "@/lib/page-title";
import { readCardFace } from "@/lib/tcg/card-view";
import { isCardTradesActive } from "@/lib/tcg/config";
import { rarityLabel } from "@/lib/tcg/rarity-display";
import { TRADE_REPORT_REASONS, TRADE_STATUS_LABELS } from "@/lib/tcg/trade-rules";
import { listOpenTradeReports } from "@/lib/tcg/trade-service";
import { closeTradeReportAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("Échanges signalés · Admin");

/** Signalements privés d'échanges (T05). Jeu et rareté seulement : un admin joue aussi, les cartes ne lui sont pas dévoilées. */
export default async function TradeReportsPage() {
  const admin = await requireAdmin();
  if (!admin || !isCardTradesActive()) notFound();
  const reports = await listOpenTradeReports(admin.id);
  const game = (card: { metadata: unknown }) => readCardFace(card.metadata).game ?? "Autres cartes";
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      <Link href="/admin" className="text-sm text-accent underline-offset-4 hover:underline">← Administration</Link>
      <header>
        <h1 className="text-2xl font-semibold text-foreground">Échanges de cartes signalés</h1>
        <p className="mt-1 text-sm text-muted">Signalements ouverts. La personne signalée n’est pas prévenue. Un signalement qui te vise n’apparaît pas ici. Classer un signalement ne change ni l’échange ni les comptes.</p>
      </header>
      {reports.length === 0 && <Card><p className="text-sm text-muted">Aucun signalement ouvert.</p></Card>}
      {reports.map(({ id, reason, note, createdAt, reporterId, trade }) => {
        const [reporter, other] = trade.initiatorId === reporterId ? [trade.initiator, trade.partner] : [trade.partner, trade.initiator];
        return (
          <Card key={id}>
            <h2 className="font-semibold text-foreground">{reporter.discordName} signale {other.discordName}</h2>
            <p className="mt-1 text-sm text-muted">{TRADE_REPORT_REASONS[reason]} · {formatDay(createdAt)}</p>
            <p className="mt-2 text-sm">Offre de {trade.initiator.discordName} du {formatDay(trade.createdAt)} ({TRADE_STATUS_LABELS[trade.status].toLowerCase()}) : {rarityLabel(trade.rarity)}, {game(trade.offeredCard)} contre {game(trade.requestedCard)}.</p>
            {note && <p className="mt-2 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">« {note} »</p>}
            <form action={closeTradeReportAction} className="mt-4">
              <input type="hidden" name="id" value={id} />
              <Button type="submit" size="sm">Classer</Button>
            </form>
          </Card>
        );
      })}
    </main>
  );
}
