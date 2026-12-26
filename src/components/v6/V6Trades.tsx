"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, type RefObject } from "react";
import { acceptTradeAction, blockPlayerAction, closeTradeAction, proposeTradeAction, reportTradeAction, unblockPlayerAction } from "@/app/cartes/echanges/actions";
import { count, formatDay } from "@/components/cartes/album-format";
import { Modal } from "@/components/cartes/Modal";
import { TcgCard } from "@/components/cartes/TcgCard";
import { useCardAction } from "@/components/cartes/use-card-action";
import { Avatar } from "@/components/ui/Avatar";
import { Button, ButtonLink } from "@/components/ui/Button";
import type { ActionResult } from "@/lib/session-member";
import type { CardView } from "@/lib/tcg/card-view";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import { TRADE_NOTE_MAX, TRADE_OFFER_DAYS, TRADE_REPORT_REASONS, TRADE_STATUS_LABELS } from "@/lib/tcg/trade-rules";
import type { TradeCard, TradeFriend, TradeOffer, TradePlayer, TradeScreen } from "@/lib/tcg/trade-service";
import "./v6-echanges.css";

type Dialog =
  | { kind: "propose"; friend: TradeFriend }
  | { kind: "accept" | "close" | "report"; offer: TradeOffer }
  | { kind: "block"; player: TradePlayer };

/** Échanges entre amis. Une carte jamais vue arrive ici sans nom ni image (`TradeCard.card === null`) : dos de carte, jeu et rareté. */
export function V6Trades({ screen }: { screen: TradeScreen }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [message, setMessage] = useState("");
  const top = useRef<HTMLParagraphElement>(null);
  const router = useRouter();
  const close = (done?: string) => {
    setDialog(null);
    if (!done) return;
    setMessage(done);
    router.refresh();
  };
  const matching = screen.friends.filter((friend) => friend.rarities.length > 0);
  const others = screen.friends.filter((friend) => friend.rarities.length === 0);
  const shared = { fallback: top, onClose: close };

  return (
    <div className="v6-trades">
      <p ref={top} tabIndex={-1} className="v6-trade-limit">
        <b>{count(screen.leftToday, "échange")}</b> {screen.leftToday > 1 ? "possibles" : "possible"} aujourd’hui sur {screen.dailyCap}. Carte contre carte de même rareté, entre amis.
      </p>
      <p role="status" className="v6-trade-done">{message}</p>

      {screen.received.length > 0 && (
        <section className="gn-card v6-card" aria-labelledby="offres-recues">
          <div className="v6-head"><h2 id="offres-recues">Offres reçues</h2></div>
          <ul className="v6-trade-offers">
            {screen.received.map((offer) => (
              <Offer key={offer.id} offer={offer} open={setDialog}>
                <Button type="button" variant="primary" disabled={screen.leftToday === 0} onClick={() => setDialog({ kind: "accept", offer })}>Accepter</Button>
                <Button type="button" onClick={() => setDialog({ kind: "close", offer })}>Refuser</Button>
                {screen.leftToday === 0 && <small>Tu as fait tes {screen.dailyCap} échanges du jour. Reviens demain.</small>}
              </Offer>
            ))}
          </ul>
        </section>
      )}

      <section className="gn-card v6-card" aria-labelledby="ca-colle">
        <div className="v6-head"><h2 id="ca-colle">Ça colle</h2></div>
        <p className="v6-muted">Ces amis ont un doublon qui te manque, et il leur manque un des tiens. La carte reste une surprise jusqu’à l’échange.</p>
        {matching.length > 0 ? <Friends friends={matching} screen={screen} open={setDialog} /> : <NoMatch screen={screen} />}
      </section>

      {screen.sent.length > 0 && (
        <section className="gn-card v6-card" aria-labelledby="offres-envoyees">
          <div className="v6-head"><h2 id="offres-envoyees">Offres envoyées</h2><span className="v6-muted">{screen.sent.length} sur {screen.pendingMax}</span></div>
          <ul className="v6-trade-offers">
            {screen.sent.map((offer) => <Offer key={offer.id} offer={offer} open={setDialog}><Button type="button" onClick={() => setDialog({ kind: "close", offer })}>Annuler l’offre</Button></Offer>)}
          </ul>
        </section>
      )}

      {others.length > 0 && (
        <section className="gn-card v6-card" aria-labelledby="autres-amis">
          <div className="v6-head"><h2 id="autres-amis">Tes autres amis</h2></div>
          <Friends friends={others} screen={screen} open={setDialog} />
        </section>
      )}

      {screen.history.length > 0 && (
        <section className="gn-card v6-card" aria-labelledby="derniers-echanges">
          <div className="v6-head"><h2 id="derniers-echanges">Dernières offres</h2></div>
          <ul className="v6-trade-rows">
            {screen.history.map((offer) => (
              <li key={offer.id}>
                <span><b>{offer.friend.name}</b><small>{cardName(offer.give)} contre {cardName(offer.receive)} · {formatDay(offer.createdAt)}</small></span>
                <span className="v6-trade-status" data-status={offer.status}>{TRADE_STATUS_LABELS[offer.status]}</span>
                <ReportButton offer={offer} open={setDialog} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {screen.blocked.length > 0 && (
        <section className="gn-card v6-card" aria-labelledby="joueurs-bloques">
          <div className="v6-head"><h2 id="joueurs-bloques">Joueurs bloqués</h2></div>
          <ul className="v6-trade-rows">{screen.blocked.map((player) => <Blocked key={player.userId} player={player} onDone={close} />)}</ul>
        </section>
      )}

      {dialog?.kind === "propose" && <ProposeDialog friend={dialog.friend} screen={screen} {...shared} />}
      {dialog?.kind === "accept" && <AcceptDialog offer={dialog.offer} {...shared} />}
      {dialog?.kind === "report" && <ReportDialog offer={dialog.offer} {...shared} />}
      {dialog?.kind === "close" && (
        <ConfirmDialog {...shared} title={dialog.offer.mine ? "Annuler cette offre\u00a0?" : "Refuser cette offre\u00a0?"} confirm={dialog.offer.mine ? "Annuler l’offre" : "Refuser"} back="Retour"
          action={() => closeTradeAction({ tradeId: dialog.offer.id })} done={dialog.offer.mine ? "Offre annulée. Ton doublon est de nouveau libre." : "Offre refusée."}>
          {dialog.offer.mine ? "Le doublon promis redevient libre tout de suite." : `Aucune carte ne bouge. ${dialog.offer.friend.name} verra que l’offre est refusée.`}
        </ConfirmDialog>
      )}
      {dialog?.kind === "block" && (
        <ConfirmDialog {...shared} title={`Bloquer ${dialog.player.name}\u00a0?`} confirm="Bloquer" back="Retour"
          action={() => blockPlayerAction({ playerId: dialog.player.userId })} done={`${dialog.player.name} est bloqué pour les échanges.`}>
          Plus aucun échange possible entre vous, dans les deux sens. Vos offres en attente sont annulées. Vous restez amis et {dialog.player.name} n’est pas prévenu.
        </ConfirmDialog>
      )}
    </div>
  );
}

type Open = (dialog: Dialog) => void;
interface DialogProps { fallback: RefObject<HTMLElement | null>; onClose: (done?: string) => void }

function cardName({ card, rarity, game }: TradeCard): string {
  return card?.name ?? `une carte ${rarityLabel(rarity)} de ${game}`;
}

function TradeSide({ label, side }: { label: string; side: TradeCard }) {
  return (
    <figure className="v6-trade-side" style={rarityStyle(side.rarity)}>
      {side.card ? <TcgCard card={side.card} size="fill" /> : <TcgCard side="back" size="fill" />}
      <figcaption><small>{label}</small><b>{side.card?.name ?? "Carte surprise"}</b><span>{rarityLabel(side.rarity)} · {side.game}</span></figcaption>
    </figure>
  );
}

function Offer({ offer, open, children }: { offer: TradeOffer; open: Open; children: React.ReactNode }) {
  return (
    <li>
      <div className="v6-trade-who"><Avatar src={offer.friend.avatar} alt={offer.friend.name} size={40} /><span><b>{offer.friend.name}</b><small>Jusqu’au {formatDay(offer.expiresAt)}</small></span></div>
      <div className="v6-trade-pair"><TradeSide label="Tu donnes" side={offer.give} /><span aria-hidden="true">⇄</span><TradeSide label="Tu reçois" side={offer.receive} /></div>
      <div className="v6-trade-actions">{children}</div>
      <div className="v6-trade-safety">
        <ReportButton offer={offer} open={open} />
        <button type="button" aria-label={`Bloquer ${offer.friend.name}`} onClick={() => open({ kind: "block", player: offer.friend })}>Bloquer</button>
      </div>
    </li>
  );
}

function ReportButton({ offer, open }: { offer: TradeOffer; open: Open }) {
  return offer.reported ? <span className="v6-trade-reported">Signalé</span>
    : <button type="button" className="v6-trade-report" aria-label={`Signaler l’échange avec ${offer.friend.name}`} onClick={() => open({ kind: "report", offer })}>Signaler</button>;
}

function NoMatch({ screen }: { screen: TradeScreen }) {
  if (screen.friends.length === 0) return <div className="v6-empty"><p>Aucun ami avec qui échanger sur ce serveur.</p><ButtonLink href="/potes">Voir les potes</ButtonLink></div>;
  if (screen.duplicates.length === 0) return <div className="v6-empty"><p>Il te faut au moins un doublon libre pour échanger.</p>{screen.cardsAvailable && <ButtonLink href="/cartes">Ouvrir un booster</ButtonLink>}</div>;
  return <p className="v6-empty">Aucun ami n’a ce qu’il te faut en ce moment.{screen.cardsAvailable && " Les prochains boosters peuvent tout changer."}</p>;
}

/** Ce qu'il peut me donner, les raretés qui collent d'abord. */
const matchedFirst = ({ wishes, rarities }: TradeFriend) => [...wishes].sort((a, b) => Number(rarities.includes(b.rarity)) - Number(rarities.includes(a.rarity)));

/** Raretés que je peux donner. */
const givable = (screen: TradeScreen) => new Set(screen.duplicates.map((card) => card.rarity));

function Friends({ friends, screen, open }: { friends: TradeFriend[]; screen: TradeScreen; open: Open }) {
  const mine = givable(screen);
  return (
    <ul className="v6-trade-friends">
      {friends.map((friend) => {
        const reason = friend.pending ? "Offre déjà envoyée" : friend.wishes.length === 0 ? "Aucun doublon qui te manque"
          : !friend.wishes.some((wish) => mine.has(wish.rarity)) ? "Tu n’as pas de doublon de la même rareté" : screen.sent.length >= screen.pendingMax ? "Trop d’offres en attente" : null;
        return (
          <li key={friend.userId}>
            <div className="v6-trade-who"><Avatar src={friend.avatar} alt={friend.name} size={44} /><b>{friend.name}</b></div>
            {friend.wishes.length > 0 && (
              <ul className="v6-trade-wishes" aria-label="Ce qu’il peut te donner">
                {matchedFirst(friend).slice(0, 4).map((wish) => <li key={wish.rarity + wish.gameKey} style={rarityStyle(wish.rarity)}><i aria-hidden="true" />{rarityLabel(wish.rarity)} · {wish.game}{wish.count > 1 && ` × ${wish.count}`}</li>)}
                {friend.wishes.length > 4 && <li>et {friend.wishes.length - 4} {friend.wishes.length === 5 ? "autre" : "autres"}</li>}
              </ul>
            )}
            <div className="v6-trade-actions">
              {reason ? <small>{reason}</small> : <Button type="button" variant={friend.rarities.length ? "primary" : "secondary"} aria-label={`Proposer un échange à ${friend.name}`} onClick={() => open({ kind: "propose", friend })}>Proposer</Button>}
              <button type="button" className="v6-trade-report" aria-label={`Bloquer ${friend.name}`} onClick={() => open({ kind: "block", player: friend })}>Bloquer</button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ProposeDialog({ friend, screen, fallback, onClose }: DialogProps & { friend: TradeFriend; screen: TradeScreen }) {
  const { busy, error, run } = useCardAction();
  const mine = givable(screen);
  // Une rareté que je n'ai pas en double n'est pas proposée.
  const wishes = matchedFirst(friend).filter((wish) => mine.has(wish.rarity));
  const wanted = new Set(friend.wantedCardIds);
  // La page se rafraîchit sous la fenêtre (refus, autre onglet) : le choix se relit, il peut ne plus rien rester.
  const key = (option: (typeof wishes)[number]) => option.rarity + option.gameKey;
  const [wishKey, setWishKey] = useState("");
  const wish = wishes.find((option) => key(option) === wishKey) ?? wishes[0];
  const cards = screen.duplicates.filter((card) => card.rarity === wish?.rarity).sort((a, b) => Number(wanted.has(b.cardId)) - Number(wanted.has(a.cardId)));
  const [picked, setPicked] = useState("");
  const offered = cards.find((card) => card.cardId === picked) ?? cards[0];
  const title = `Proposer un échange à ${friend.name}`;

  if (!wish || !offered) return (
    <Modal title={title} onClose={() => onClose()} fallback={fallback}>
      <p role="alert" className="v6-trade-error">{error || "Plus aucun doublon libre à proposer pour cet échange."}</p>
      <div className="v6-trade-end"><Button type="button" onClick={() => onClose()}>Retour</Button></div>
    </Modal>
  );

  async function send() {
    if (!wish || !offered) return;
    const result = await run(() => proposeTradeAction({ friendId: friend.userId, gameKey: wish.gameKey, rarity: wish.rarity, offeredCardId: offered.cardId }));
    if (result) onClose(`Offre envoyée à ${friend.name}.`);
  }

  return (
    <Modal title={title} locked={busy} wide onClose={() => onClose()} fallback={fallback}>
      <fieldset className="v6-trade-field" disabled={busy}>
        <legend>Tu veux</legend>
        <div className="v6-trade-choices">
          {wishes.map((option) => (
            <label key={key(option)} style={rarityStyle(option.rarity)}>
              <input type="radio" name="wish" checked={option === wish} onChange={() => setWishKey(key(option))} />
              <span><b>{rarityLabel(option.rarity)}</b><small>{option.game} · {count(option.count, "carte possible", "cartes possibles")}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="v6-trade-field" disabled={busy}>
        <legend>Tu donnes un doublon {rarityLabel(wish.rarity)}</legend>
        <div className="v6-trade-cards">
          {cards.map((card) => (
            <label key={card.cardId}>
              <input type="radio" name="offered" checked={card === offered} onChange={() => setPicked(card.cardId)} />
              <TcgCard card={card} size="fill" />
              <small>{wanted.has(card.cardId) ? "Lui manque" : "Il l’a déjà"}</small>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="v6-muted">Tu découvriras la carte à l’échange : une au hasard parmi celles qui te manquent. Ton doublon est réservé {TRADE_OFFER_DAYS} jours, ou jusqu’à la réponse.</p>
      <p role="alert" className="v6-trade-error">{error}</p>
      <div className="v6-trade-end">
        <Button type="button" disabled={busy} onClick={() => onClose()}>Retour</Button>
        <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void send()}>{busy ? "Envoi…" : "Envoyer l’offre"}</Button>
      </div>
    </Modal>
  );
}

function AcceptDialog({ offer, fallback, onClose }: DialogProps & { offer: TradeOffer }) {
  const { busy, error, run } = useCardAction();
  const [card, setCard] = useState<CardView | null>(null);
  const finish = () => onClose(card ? `Échange réussi : tu as reçu ${card.name}.` : undefined);

  async function accept() {
    const result = await run(() => acceptTradeAction({ tradeId: offer.id }));
    if (result) setCard(result.card);
  }

  return (
    <Modal title={card ? "Échange réussi" : `Accepter l’échange avec ${offer.friend.name}\u00a0?`} locked={busy} onClose={finish} fallback={fallback}>
      {card ? (
        <div className="v6-trade-reveal"><TcgCard card={card} size="fill" isNew={offer.receive.card === null} eager /><p role="status">Tu as reçu <b>{card.name}</b>.</p></div>
      ) : (
        <>
          <div className="v6-trade-pair"><TradeSide label="Tu donnes" side={offer.give} /><span aria-hidden="true">⇄</span><TradeSide label="Tu reçois" side={offer.receive} /></div>
          <p className="v6-muted">Tu donnes un doublon et tu gardes ton exemplaire. Un échange accepté est définitif.</p>
          <p role="alert" className="v6-trade-error">{error}</p>
        </>
      )}
      <div className="v6-trade-end">
        {card ? <Button type="button" variant="primary" autoFocus onClick={finish}>Terminé</Button> : (
          <>
            <Button type="button" disabled={busy} onClick={finish}>Retour</Button>
            <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void accept()}>{busy ? "Échange…" : "Échanger"}</Button>
          </>
        )}
      </div>
    </Modal>
  );
}

function ConfirmDialog({ title, confirm, back, action, done, children, fallback, onClose }: DialogProps & {
  title: string; confirm: string; back: string; action: () => Promise<ActionResult<object>>; done: string; children: React.ReactNode;
}) {
  const { busy, error, run } = useCardAction();
  return (
    <Modal title={title} locked={busy} onClose={() => onClose()} fallback={fallback}>
      <p>{children}</p>
      <p role="alert" className="v6-trade-error">{error}</p>
      <div className="v6-trade-end">
        <Button type="button" disabled={busy} onClick={() => onClose()}>{back}</Button>
        <Button type="button" variant="primary" aria-disabled={busy} onClick={async () => { if (await run(action)) onClose(done); }}>{busy ? "Un instant…" : confirm}</Button>
      </div>
    </Modal>
  );
}

function ReportDialog({ offer, fallback, onClose }: DialogProps & { offer: TradeOffer }) {
  const { busy, error, run } = useCardAction();
  const [reason, setReason] = useState<keyof typeof TRADE_REPORT_REASONS>("PRESSURE");
  const [note, setNote] = useState("");
  async function send() {
    if (await run(() => reportTradeAction({ tradeId: offer.id, reason, note }))) onClose(offer.soleAdmin ? "Signalement enregistré." : "Signalement envoyé aux admins.");
  }
  return (
    <Modal title="Signaler cet échange" locked={busy} onClose={() => onClose()} fallback={fallback}>
      <p className="v6-muted">{offer.soleAdmin
        ? `${offer.friend.name} est la seule personne admin et ne voit pas les signalements qui la visent. Le tien attendra qu’il y ait un autre admin.`
        : `Seuls les admins le lisent. ${offer.friend.name} n’est pas prévenu.`}</p>
      <fieldset className="v6-trade-field" disabled={busy}>
        <legend>Que se passe-t-il ?</legend>
        <div className="v6-trade-choices">
          {(Object.keys(TRADE_REPORT_REASONS) as (keyof typeof TRADE_REPORT_REASONS)[]).map((id) => (
            <label key={id}><input type="radio" name="reason" checked={id === reason} onChange={() => setReason(id)} /><span><b>{TRADE_REPORT_REASONS[id]}</b></span></label>
          ))}
        </div>
      </fieldset>
      <label className="v6-trade-note">Précise si tu veux<textarea value={note} maxLength={TRADE_NOTE_MAX} rows={3} disabled={busy} onChange={(event) => setNote(event.target.value)} /></label>
      <p role="alert" className="v6-trade-error">{error}</p>
      <div className="v6-trade-end">
        <Button type="button" disabled={busy} onClick={() => onClose()}>Retour</Button>
        <Button type="button" variant="primary" aria-disabled={busy} onClick={() => void send()}>{busy ? "Envoi…" : "Envoyer"}</Button>
      </div>
    </Modal>
  );
}

function Blocked({ player, onDone }: { player: TradePlayer; onDone: (done: string) => void }) {
  const { busy, error, run } = useCardAction();
  return (
    <li>
      <Avatar src={player.avatar} alt={player.name} size={36} />
      <span><b>{player.name}</b>{error && <small role="alert">{error}</small>}</span>
      <Button type="button" size="sm" aria-label={`Débloquer ${player.name}`} aria-disabled={busy} onClick={async () => { if (await run(() => unblockPlayerAction({ playerId: player.userId }))) onDone(`${player.name} n’est plus bloqué.`); }}>
        Débloquer
      </Button>
    </li>
  );
}
