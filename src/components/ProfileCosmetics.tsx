import type { ReactNode } from "react";
import type { ProfilePresentation } from "@/lib/profile-customization";
import { EffectArt, hasEffectArt, LiftDoors } from "@/components/cosmetic-art";
import { SeasonBannerArt } from "@/components/season-banner-art";
import { badgeLabel } from "@/lib/visible-labels";

/**
 * Rendu de la personnalisation du profil : composants de présentation, CSS seul (voir
 * src/app/profile-cosmetics.css), aucun JS côté navigateur. Les classes viennent uniquement des
 * identifiants du catalogue (`pc-<id>`), jamais d'une valeur libre.
 *
 * Accessibilité : le pseudo reste un texte réel (lecteurs d'écran, sélection, contraste vérifié
 * par test) ; les cadres, bannières et couches d'effets sont décoratifs (`aria-hidden`) ; aucune
 * information n'est portée par la couleur seule (le titre et les badges de la vitrine sont du texte).
 * `data-pc-effects="off"` (préférence du spectateur) et `prefers-reduced-motion` coupent les animations.
 */

const LAYER_EFFECTS = new Set(["fx-flames", "fx-flames-ranker", "fx-sparkles"]);

export function ProfileCosmeticsRoot({
  view,
  children,
  className = "",
}: {
  view: ProfilePresentation | null;
  children: ReactNode;
  className?: string;
}) {
  if (!view) return <div className={className || undefined}>{children}</div>;
  const classes = [
    "pc-root",
    view.cardTheme ? `pc-card pc-${view.cardTheme.id}` : "",
    view.effect ? `pc-${view.effect.id}` : "",
    view.entrance ? `pc-${view.entrance.id}` : "",
    className,
  ].filter(Boolean).join(" ");
  return (
    <div className={classes} data-pc-effects={view.effectsEnabled ? "on" : "off"}>
      {view.effect && LAYER_EFFECTS.has(view.effect.id) && <span aria-hidden className="pc-layer" />}
      {/* Dessin SVG : il reste visible, immobile, quand les animations sont coupées. */}
      {view.effect && hasEffectArt(view.effect.id) && <span aria-hidden className="pc-layer pc-layer-art"><EffectArt id={view.effect.id} /></span>}
      {children}
      {view.entrance?.id === "entrance-lift" && <LiftDoors />}
    </div>
  );
}

export function StyledName({ name, view }: { name: string; view: ProfilePresentation | null }) {
  // Sans police, style de pseudo ni brillance : texte brut, rendu identique à l'existant.
  if (!view?.nameFont && !view?.nameStyle && view?.effect?.id !== "fx-shine") return <>{name}</>;
  return <span className={`pc-name${view.nameStyle ? ` pc-${view.nameStyle.id}` : ""}${view.nameFont ? ` pc-${view.nameFont.id}` : ""}`}>{name}</span>;
}

/** Bannière animée du catalogue : dégradé en CSS, et le décor dessiné des bannières de saison. */
export function BannerFx({ id, className = "" }: { id: string; className?: string }) {
  return <div aria-hidden="true" className={`pc-banner pc-${id}${className && ` ${className}`}`}><SeasonBannerArt id={id} /></div>;
}

export function ProfileBanner({ view, tall = false }: { view: ProfilePresentation | null; tall?: boolean }) {
  if (!view?.bannerFx) return null;
  return <BannerFx id={view.bannerFx.id} className={tall ? "mt-2 pc-banner-tall" : "mt-2"} />;
}

export function ProfileTitle({ view }: { view: ProfilePresentation | null }) {
  if (!view?.title) return null;
  return <span className="pc-title">{view.title.name}</span>;
}

export function BadgeShowcase({ view }: { view: ProfilePresentation | null }) {
  if (!view || view.showcase.length === 0) return null;
  return (
    <section aria-label="Vitrine de badges" className="mt-3">
      <ul className="pc-showcase">
        {view.showcase.map((badge) => (
          <li key={badge.id}>
            <span aria-hidden>{badge.icon}</span>
            <span>{badgeLabel(badge.name)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
