"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { buyBoosterAction, openBoosterAction } from "@/app/cartes/actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { setBoosterPreference, useBoosterPreference, type BoosterPreference } from "@/lib/booster-preferences";
import type { OpenedCard } from "@/lib/tcg/booster-service";
import { rarityLabel, rarityStyle } from "@/lib/tcg/rarity-display";
import type { BoosterScreen } from "@/lib/tcg/screen-reads";
import { BoosterPack } from "./BoosterPack";
import { RefreshAtReset, ResetCountdown } from "@/components/missions/ResetCountdown";
import styles from "./BoosterRoom.module.css";

/** Tout le code de l'animation est dans ce morceau : téléchargé à la première ouverture, jamais avec la page. */
const loadOpening = () => import("./opening/BoosterOpening");
const BoosterOpening = dynamic(loadOpening, { ssr: false });

interface Opening {
  id: number;
  cards: OpenedCard[];
  boostersLeft: number;
  torn: boolean;
  audio: AudioContext | null;
}

/** À appeler dans le geste de l'utilisateur, AVANT toute attente : Safari refuse le son sinon. `null` = navigateur sans Web Audio. */
function createAudio(): AudioContext | null {
  if (typeof window.AudioContext !== "function") return null;
  const audio = new AudioContext();
  void audio.resume();
  return audio;
}

const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const number = new Intl.NumberFormat("fr-FR");
const plural = (count: number, word: string) => `${number.format(count)} ${word}${count > 1 ? "s" : ""}`;

export function BoosterRoom({ screen, renderedAt, soundEnabled, spectacle = false }: { screen: BoosterScreen; renderedAt: Date; soundEnabled: boolean; spectacle?: boolean }) {
  const router = useRouter();
  const sound = useBoosterPreference("sound", soundEnabled);
  const shake = useBoosterPreference("shake", true);
  const anim = useBoosterPreference("anim", true);
  /** Sans le réglage (interrupteur éteint), une ancienne préférence gardée sur l'appareil ne compte pas. */
  const still = spectacle && !anim;
  const [opening, setOpening] = useState<Opening | null>(null);
  const [busy, setBusy] = useState<"open" | "buy" | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const [buyMessage, setBuyMessage] = useState<{ text: string; failed: boolean } | null>(null);

  // Verrou SYNCHRONE : un état React ne bloque pas le second clic d'un double clic, déjà parti avant le nouveau rendu.
  const status = useRef<"idle" | "pending" | "showing">("idle");
  const mounted = useRef(false);
  const audio = useRef<AudioContext | null>(null);
  const openings = useRef(0);
  const openButton = useRef<HTMLButtonElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const restoreFocus = useRef(false);

  function closeAudio() {
    if (audio.current && audio.current.state !== "closed") void audio.current.close();
    audio.current = null;
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      closeAudio();
    };
  }, []);

  useEffect(() => {
    if (opening || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (openButton.current && !openButton.current.disabled) openButton.current.focus();
    else title.current?.focus();
  }, [opening]);

  /** `again` : demandé depuis l'éventail, seul moment où une ouverture affichée peut en lancer une autre. */
  async function open(torn: boolean, again = false) {
    if (status.current !== (again ? "showing" : "idle")) return;
    status.current = "pending";
    const next = sound && !still ? createAudio() : null;
    setBusy("open");
    setOpenError(null);
    setBuyMessage(null);
    const giveUp = (message: string) => {
      void next?.close();
      status.current = again ? "showing" : "idle";
      if (!mounted.current) return;
      setOpenError(message);
      setBusy(null);
    };
    try {
      // Le code d'abord, le booster ensuite : si le téléchargement échoue, rien n'est dépensé.
      await loadOpening();
    } catch (error) {
      console.error("[boosters] animation non chargée", error);
      return giveUp("L'ouverture n'a pas pu se charger. Ton booster est conservé : réessaie.");
    }
    let result: Awaited<ReturnType<typeof openBoosterAction>>;
    try {
      result = await openBoosterAction();
    } catch (error) {
      console.error("[boosters] réponse perdue", error);
      giveUp("La réponse n'est pas arrivée. Si un booster manque, ses cartes sont déjà dans ton album.");
      if (mounted.current) router.refresh();
      return;
    }
    if (!result.ok) return giveUp(result.error);
    if (!mounted.current) return void next?.close();
    closeAudio();
    audio.current = next;
    status.current = "showing";
    openings.current += 1;
    setOpening({ id: openings.current, cards: result.cards, boostersLeft: result.boostersLeft, torn, audio: next });
    setBusy(null);
  }

  function closeOpening() {
    if (status.current !== "showing") return;
    status.current = "idle";
    restoreFocus.current = true;
    closeAudio();
    setOpenError(null);
    setOpening(null);
  }

  async function buy() {
    if (status.current !== "idle") return;
    status.current = "pending";
    setBusy("buy");
    setOpenError(null);
    setBuyMessage(null);
    try {
      const result = await buyBoosterAction();
      setBuyMessage(result.ok
        ? { text: `Booster ajouté. Il te reste ${number.format(result.xpBalance)} XP.`, failed: false }
        : { text: result.error, failed: true });
    } catch (error) {
      console.error("[boosters] achat sans réponse", error);
      setBuyMessage({ text: "La réponse n'est pas arrivée. Vérifie ton solde avant de réessayer.", failed: true });
      router.refresh();
    } finally {
      status.current = "idle";
      setBusy(null);
    }
  }

  const { openBlocker, buyBlocker } = screen;
  const waiting = busy === "open";
  const cannotOpen = openBlocker !== null || busy !== null;

  return (
    <>
      <section className={styles.vault} aria-labelledby="booster-titre" aria-busy={waiting}>
        <div className={styles.dais}>
          <div className={styles.halo} />
          <div className={styles.podium} />
          <div className={waiting ? styles.waiting : undefined}>
            <BoosterPack disabled={cannotOpen} pending={waiting} onOpen={(torn) => void open(torn)} />
          </div>
        </div>
        <div className={styles.console}>
          <p className={styles.tag}>The Tower <span aria-hidden="true">✦</span> Collection</p>
          <h2 id="booster-titre" ref={title} tabIndex={-1}>Booster de la Tour</h2>
          <p className={styles.stock}>{screen.cardsPerBooster} cartes · <strong>{screen.boosters === 0 ? "Aucun booster" : `${plural(screen.boosters, "booster")} ${screen.cardsAvailable ? "à ouvrir" : "en réserve"}`}</strong></p>
          <button ref={openButton} type="button" className={styles.ignite} disabled={cannotOpen} onClick={() => void open(false)}>
            {waiting ? "Ouverture…" : "Ouvrir un booster"} <span aria-hidden="true">→</span>
          </button>
          {openBlocker ? <p className={styles.blocked}>{openBlocker.message}</p> : <p className={styles.tip}>Ou glisse sur le sachet pour le déchirer.</p>}
          <p role="alert" className={styles.error}>{opening ? null : openError}</p>
          <div className={styles.toggles}>
            {spectacle && <PreferenceToggle name="anim" label="Animation" checked={anim} />}
            <PreferenceToggle name="sound" label="Sons" checked={sound} />
            <PreferenceToggle name="shake" label="Secousses" checked={shake} />
          </div>
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-foreground">Acheter un booster</h2>
          <dl className="flex flex-col gap-2 text-sm">
            <Line label="Ton solde">{number.format(screen.xpBalance)} XP</Line>
            <Line label="Prix">{number.format(screen.price)} XP</Line>
            <Line label="Achats restants aujourd'hui">{screen.purchasesLeftToday} sur {screen.dailyPurchaseCap}</Line>
          </dl>
          <Button type="button" variant="primary" fullWidthOnMobile disabled={buyBlocker !== null || busy !== null} onClick={() => void buy()}>
            {busy === "buy" ? "Achat…" : `Acheter pour ${number.format(screen.price)} XP`}
          </Button>
          {buyBlocker && !buyMessage?.failed && <p className="text-sm text-muted">{buyBlocker.message}</p>}
          <p role="status" className={buyMessage ? `text-sm ${buyMessage.failed ? "text-destructive-hover" : "text-foreground"}` : "sr-only"}>{buyMessage?.text}</p>
          <p className="border-t border-border pt-4 text-sm text-muted">
            <strong className="block text-foreground">Booster gratuit du jour : {screen.freeBoosterToday === "obtained" ? "reçu" : "pas encore"}</strong>
            {screen.freeBoosterToday === "obtained" ? "Il est dans tes boosters. Le prochain se gagne en jouant demain." : "Joue une soirée ou une partie Steam aujourd'hui : il arrive tout seul."}
          </p>
          <p className="text-sm text-muted">Remise à zéro à minuit, heure de Paris <span className="whitespace-nowrap">(dans <ResetCountdown resetsAt={screen.resetsAt.getTime()} renderedAt={renderedAt.getTime()} />)</span>.<RefreshAtReset resetsAt={screen.resetsAt.getTime()} /></p>
        </Card>

        <Card className="flex flex-col gap-4 p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-foreground">Tes chances, par carte</h2>
          <dl className={styles.odds}>
            {screen.odds.map(({ rarity, percent: value }) => (
              <div key={rarity} style={rarityStyle(rarity)}>
                <dt>{rarityLabel(rarity)}</dt>
                <dd>{percent.format(value)} %</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted">Si une rareté n&apos;a encore aucune carte, c&apos;est la rareté juste en dessous qui sort.</p>
        </Card>
      </div>

      {opening && (
        <BoosterOpening
          key={opening.id}
          cards={opening.cards}
          boostersLeft={opening.boostersLeft}
          torn={opening.torn}
          audio={opening.audio}
          shake={shake}
          spectacle={spectacle}
          still={still}
          pending={waiting}
          error={openError}
          onAgain={() => void open(false, true)}
          onClose={closeOpening}
        />
      )}
    </>
  );
}

function PreferenceToggle({ name, label, checked }: { name: BoosterPreference; label: string; checked: boolean }) {
  return (
    <label>
      <input type="checkbox" checked={checked} onChange={(event) => setBoosterPreference(name, event.target.checked)} />
      {label}
    </label>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="font-semibold tabular-nums text-foreground">{children}</dd>
    </div>
  );
}
