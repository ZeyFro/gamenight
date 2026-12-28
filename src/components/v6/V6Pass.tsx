"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import "./v6-pass.css";
import { claimSeasonPassAction } from "@/app/pass/actions";
import type { PassScreen } from "@/app/pass/reads";
import { AuraPortrait } from "@/components/auras/AuraPortrait";
import { EffectArt } from "@/components/cosmetic-art";
import { BoosterPackArt } from "@/components/cartes/TowerArt";
import { Button } from "@/components/ui/Button";
import { cosmeticRarity } from "@/components/v6/cosmetic-rarity";
import { plural } from "@/lib/plural";
import { getProfileCosmetic, PROFILE_KIND_LABELS } from "@/lib/profile-cosmetics";
import { SEASON_PASS_POINTS, SEASON_PASS_TIERS, type SeasonPassReward, type SeasonPassTierView } from "@/lib/season-pass/rules";
import type { CraftableRarity } from "@/lib/tcg/duplicate-rules";
import { rarityStyle } from "@/lib/tcg/rarity-display";

type Message = { ok: boolean; text: string };
const UNREACHABLE = "Le pass n’a pas répondu. Vérifie ta connexion et réessaie : rien ne sera donné deux fois.";

const SOURCES: { key: keyof typeof SEASON_PASS_POINTS; label: string }[] = [
  { key: "dailyMissions", label: "Mission du jour" },
  { key: "weeklyMissions", label: "Mission de la semaine" },
  { key: "validatedSessions", label: "Soirée validée" },
  { key: "floors", label: "Étage gagné dans la Tour" },
];

/** Pass de saison V6 : où j'en suis, ce que je peux récupérer, puis les 30 paliers. */
export function V6Pass({ screen }: { screen: PassScreen }) {
  const { season, points, tier, activity, tiers } = screen;
  const { refresh } = useRouter();
  /** Palier en cours de récupération, `all` pour tous. */
  const [pending, setPending] = useState<number | "all" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const status = useRef<HTMLParagraphElement>(null);
  const locked = useRef(false);

  const ready = tiers.filter(({ state }) => state === "CLAIMABLE").length;
  const next = tiers[tier] ?? null;
  const perTier = tiers[0].pointsRequired;
  const inTier = next ? points - tier * perTier : perTier;

  async function claim(target: number | null) {
    if (locked.current) return;
    locked.current = true;
    setPending(target ?? "all");
    setMessage(null);
    try {
      const result = await claimSeasonPassAction(target);
      setMessage(result.ok ? { ok: true, text: `Récupéré : ${rewardList(result.rewards)}.` } : { ok: false, text: result.error });
      // Le bouton utilisé disparaît : le focus va au message, jamais en haut de la page.
      status.current?.focus();
    } catch (error) {
      console.error("[pass] récupération", error);
      setMessage({ ok: false, text: UNREACHABLE });
    }
    refresh();
    locked.current = false;
    setPending(null);
  }

  return (
    <div className="v6-page">
      <header className="v6-title">
        <div><h1>Pass de saison</h1><p>{season.name} · {season.daysLeft > 1 ? `encore ${season.daysLeft} jours` : "dernier jour"}</p>
        {season.theme && <p><span aria-hidden style={{ display: "inline-block", width: "2.5rem", height: ".5rem", borderRadius: "999px", marginRight: ".5rem", background: `linear-gradient(90deg, ${season.theme.colors[0]}, ${season.theme.colors[1]})` }} />Thème : {season.theme.name}</p>}</div>
        <span className="gn-pill">Gratuit pour tous</span>
      </header>

      <section className="gn-card v6-card v6-pass-head" aria-label="Ma progression">
        <div>
          <h2 className="v6-pass-tier">Palier <b>{tier}</b> / {SEASON_PASS_TIERS}</h2>
          <div className="v6-bar" role="progressbar" aria-label={next ? `Points vers le palier ${next.tier}` : "Pass terminé"} aria-valuemin={0} aria-valuemax={perTier} aria-valuenow={inTier}><i style={{ width: `${(inTier / perTier) * 100}%` }} /></div>
          <p className="v6-muted">{next ? <>Encore <b>{next.pointsRequired - points} {plural(next.pointsRequired - points, "point")}</b> avant le palier {next.tier}</> : "Tu as atteint tous les paliers de la saison. Bravo !"}</p>
          {ready > 0 && <Button variant="primary" className="v6-pass-all" aria-disabled={pending !== null} onClick={() => claim(null)}>{pending === "all" ? "Récupération…" : ready === 1 ? "Récupérer ma récompense" : `Récupérer mes ${ready} récompenses`}</Button>}
          <p ref={status} role="status" tabIndex={-1} className="v6-pass-status" data-ok={message?.ok}>{message?.text}</p>
        </div>
        <div>
          <h3>Mes {points.toLocaleString("fr-FR")} {plural(points, "point")}</h3>
          <ul className="v6-pass-sources">
            {SOURCES.map(({ key, label }) => <li key={key}><span>{label}<small>{SEASON_PASS_POINTS[key]} points</small></span><b>× {activity[key]}</b></li>)}
          </ul>
        </div>
      </section>

      <section aria-labelledby="pass-paliers" className="v6-pass-track">
        <h2 id="pass-paliers">Les {SEASON_PASS_TIERS} paliers</h2>
        <ol className="v6-pass-tiers">
          {tiers.map((view) => <Tier key={view.tier} view={view} isNext={view.tier === next?.tier} pending={pending} onClaim={claim} />)}
        </ol>
        <p className="v6-muted">Rien n’est perdu : à la fin de la saison, les récompenses atteintes et oubliées te sont données automatiquement.</p>
      </section>
    </div>
  );
}

function Tier({ view: { tier, pointsRequired, reward, state }, isNext, pending, onClaim }: {
  view: SeasonPassTierView; isNext: boolean; pending: number | "all" | null; onClaim: (tier: number) => void;
}) {
  return (
    <li className="v6-pass-tile" data-state={state} data-next={isNext || undefined} style={rarityStyle(reward.kind === "FRAGMENTS" ? reward.rarity : reward.kind === "COSMETIC" ? cosmeticTileRarity(reward.itemId) : reward.kind === "BOOSTER" ? "EPIC" : "COMMON")}>
      <small>Palier {tier}</small>
      <RewardArt reward={reward} />
      <b>{rewardLabel(reward)}</b>
      {state === "CLAIMABLE"
        ? <button type="button" aria-disabled={pending !== null} aria-label={`Récupérer le palier ${tier} : ${rewardLabel(reward)}`} onClick={() => onClaim(tier)}>{pending === tier ? "…" : "Récupérer"}</button>
        : <span>{state === "CLAIMED" ? <><Check />Récupéré</> : state === "BLOCKED" ? (reward.kind === "COSMETIC" ? "Bientôt" : "Arrive avec les cartes") : `${pointsRequired} points`}</span>}
    </li>
  );
}

/** La vignette prend la rareté de l’objet, la même qu’à la boutique ; place encore vide : Légendaire. */
function cosmeticTileRarity(id?: string) {
  const item = getProfileCosmetic(id);
  return item ? cosmeticRarity(item) : "LEGENDARY";
}

function RewardArt({ reward }: { reward: SeasonPassReward }) {
  return (
    <span className="v6-object" aria-hidden="true">
      {reward.kind === "BOOSTER" && <BoosterPackArt />}
      {reward.kind === "FRAGMENTS" && <span className="v6-pass-shards"><i /><i /><i /></span>}
      {reward.kind === "XP" && <strong>XP</strong>}
      {reward.kind === "COSMETIC" && (!reward.itemId ? <strong>?</strong>
        : reward.itemId.startsWith("aura-") ? <AuraPortrait src={null} name="" size={36} auraId={reward.itemId} photo={<span className="aura-portrait-photo" />} decorative />
        : <span className="v6-pass-effect"><EffectArt id={reward.itemId} /></span>)}
    </span>
  );
}

const Check = () => <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5 6.5 12 13 4.5" /></svg>;

const FRAGMENTS: Record<CraftableRarity, string> = { COMMON: "communs", RARE: "rares", EPIC: "épiques", LEGENDARY: "légendaires" };

function cosmeticName(id?: string): string | null {
  const item = getProfileCosmetic(id);
  return item && `${item.name} (${PROFILE_KIND_LABELS[item.kind].toLowerCase()})`;
}

function rewardLabel(reward: SeasonPassReward): string {
  if (reward.kind === "BOOSTER") return "1 booster";
  if (reward.kind === "XP") return `${reward.amount} XP`;
  if (reward.kind === "COSMETIC") return cosmeticName(reward.itemId) ?? "Cosmétique";
  return `${reward.amount} fragments ${FRAGMENTS[reward.rarity]}`;
}

/** Cumul par récompense : « 3 boosters, 20 fragments communs, 50 XP ». */
function rewardList(rewards: SeasonPassReward[]): string {
  const boosters = rewards.filter(({ kind }) => kind === "BOOSTER").length;
  const xp = rewards.reduce((sum, reward) => sum + (reward.kind === "XP" ? reward.amount : 0), 0);
  const fragments = new Map<string, number>();
  for (const reward of rewards) if (reward.kind === "FRAGMENTS") fragments.set(reward.rarity, (fragments.get(reward.rarity) ?? 0) + reward.amount);
  return [
    ...(boosters > 0 ? [`${boosters} ${plural(boosters, "booster")}`] : []),
    ...rewards.flatMap((reward) => {
      if (reward.kind !== "FRAGMENTS" || !fragments.has(reward.rarity)) return [];
      const amount = fragments.get(reward.rarity)!;
      fragments.delete(reward.rarity);
      return [rewardLabel({ ...reward, amount })];
    }),
    ...(xp > 0 ? [`${xp} XP`] : []),
    ...rewards.flatMap((reward) => (reward.kind === "COSMETIC" ? [rewardLabel(reward)] : [])),
  ].join(", ");
}
