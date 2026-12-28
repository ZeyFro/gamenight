import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DM_Sans, Space_Grotesk, Geist_Mono } from "next/font/google";
import { MotionConfig } from "framer-motion";
import { after } from "next/server";
import { getOnboardingProgress, missingOnboardingSteps } from "@/lib/onboarding";
import { isCardRarityFxActive } from "@/lib/tcg/config";
import { enqueueOnboardingReminder } from "@/lib/onboarding-reminder";
import { OnboardingPrompt } from "@/components/onboarding/OnboardingPrompt";
import { logger } from "@/lib/logger";
import { Toaster } from "sonner";
import { pseudoFontVariables } from "@/app/pseudo-fonts";
import { isProfileCustomizationEnabled } from "@/lib/profile-cosmetics";
import { getCurrentUser } from "@/lib/current-user";
import { SteamSharePrompt } from "@/components/SteamSharePrompt";
import { canAskSteamShare, isSteamSharePromptEnabled } from "@/lib/steam-share-prompt";
import { Header } from "@/components/Header";
import { LegalFooter } from "@/components/legal/LegalFooter";
import { BottomNav } from "@/components/BottomNav";
import { SectionTabs } from "@/components/SectionTabs";
import { isNavTowerEnabled } from "@/lib/launch-texts";
import { isNotificationCenterEnabled } from "@/lib/game-ping-optin";
import { OfflineBanner } from "@/components/OfflineBanner";
import { TranslationGuard } from "@/components/TranslationGuard";
import { GuideFab } from "@/components/GuideFab";
import { CelebrationConfetti } from "@/components/CelebrationConfetti";
import { PageTransition } from "@/components/PageTransition";
import { CursorTrail } from "@/components/CursorTrail";
import { MotionBackground } from "@/components/app/MotionBackground";
import { SkyBackground } from "@/components/app/SkyBackground";
import { isV6Enabled } from "@/lib/v6";
import { appearanceVariables, serializeAppearance } from "@/lib/appearance";
import { readAppearance, readAppStyle } from "@/lib/appearance-server";
import { appStyleAttributes } from "@/lib/app-style";
import "./app-themes.css";
import { navFeatures } from "@/lib/nav-features";
import { V6Frame } from "@/components/v6/V6Frame";
import "./globals.css";
import { SkipLink } from "@/components/SkipLink";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration";
import { isSkipLinkEnabled, SKIP_LINK_TARGET_ID } from "@/lib/skip-link";
import { getSeasonalTheme } from "@/lib/seasonal-theme";
import { resolveAppOrigin } from "@/lib/app-url";
import { siteMetadata } from "@/lib/site-metadata";
import { latestWhatsNewAt } from "@/lib/home-whats-new";
import { wallClockNow } from "@/lib/wallclock";
import { isReadOnlyMode } from "@/lib/read-only";
import { ReadOnlyBanner } from "@/components/ReadOnlyBanner";

const geistSans = DM_Sans({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Polices de pseudo : seulement quand la personnalisation est ouverte.
const pseudoFonts = () => (isProfileCustomizationEnabled() ? ` ${pseudoFontVariables}` : "");
const display = Space_Grotesk({ variable: "--font-display", subsets: ["latin"] });

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// PWA : manifest et méta Apple pour l'installation ; le service worker ne
// garde qu'une page hors-ligne statique, jamais de contenu de compte.
// Aperçu du lien dans Discord (audit du 23/11/2026, constats 3.1 à 3.3) : un robot non connecté ne voit que la page de connexion,
// donc UNIQUEMENT des métadonnées statiques et publiques ; jamais de titre de soirée privée. `metadataBase` vient des variables
// que Vercel injecte (aucune valeur codée en dur) ; absente (dev local), Next retombe sur son comportement par défaut.
export const metadata: Metadata = {
  ...siteMetadata(resolveAppOrigin({
    VERCEL_ENV: process.env.VERCEL_ENV,
    VERCEL_URL: process.env.VERCEL_URL,
    VERCEL_PROJECT_PRODUCTION_URL: process.env.VERCEL_PROJECT_PRODUCTION_URL, AUTH_URL: process.env.AUTH_URL,
  })),
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "GameNight",
  },
  icons: {
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#8b5cf6",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  // Feature "forcer la reconnexion globale" (PR 75) — `getCurrentUser()`
  // est la seule source de vérité "vraiment connecté" (tient compte de
  // `forceReloginAt`, contrairement à `auth()` seul, cf. commentaire dans
  // `page.tsx`) : BottomNav/GuideFab/confettis ne doivent pas rester
  // affichés par-dessus l'écran de connexion après un déclenchement.
  const user = await getCurrentUser();
  const onboarding = user ? await getOnboardingProgress(user.id) : null;
  if (user && !isReadOnlyMode() && onboarding && missingOnboardingSteps(onboarding).length) {
    after(async () => {
      try { await enqueueOnboardingReminder(user.id); }
      catch (error) { logger.error("onboarding-reminder", error, { userId: user.id }); }
    });
  }
  const skipLink = isSkipLinkEnabled();
  const appearance = await readAppearance();
  const appStyle = await readAppStyle();
  // Nouveau design : la couleur du joueur prime, la couleur de saison est proposée dans Apparence.
  const seasonalTheme = appearance ? null : getSeasonalTheme(new Date());
  // V6 : cadre des membres connectés seulement, la page de connexion ne change pas.
  const v6User = isV6Enabled() ? user : null;
  const whatsNewLatestAt = user ? (await latestWhatsNewAt(user.id, wallClockNow()))?.toISOString() ?? null : null;
  // Après le contenu, jamais par-dessus (la fenêtre de bienvenue, elle, s'affiche dans un portail).
  const onboardingPrompt = user && onboarding && <OnboardingPrompt userId={user.id} progress={onboarding} />;

  return (
    <html
      lang="fr"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased${pseudoFonts()}${appearance ? " gn-v5" : ""}`}
      data-gn-card-fx={isCardRarityFxActive() ? "on" : undefined}
      data-gn-mode={appearance?.mode}
      data-gn-appearance={appearance ? serializeAppearance(appearance) : undefined}
      style={appearance ? appearanceVariables(appearance) : undefined}
      {...(appStyle ? appStyleAttributes(appStyle) : {})}
    >
      <body className={`flex min-h-full flex-col bg-background text-foreground ${user ? "gn-authenticated" : ""} ${seasonalTheme ? `gn-theme-${seasonalTheme}` : ""}`}>
        <MotionConfig reducedMotion="user">
          {/* En V6, la barre du haut est fixe et cacherait le bandeau : il s'affiche juste dessous, dans le contenu. */}
          {isReadOnlyMode() && !(v6User && appearance) && <ReadOnlyBanner />}
          {/* C095 : la traduction passe par le bouton du navigateur ; ce garde évite le plantage React quand Google Traduction déplace les nœuds de texte. */}
          <TranslationGuard />
          <ServiceWorkerRegistration />
          {!v6User && (appearance ? <SkyBackground /> : <MotionBackground />)}
          {skipLink && <SkipLink />}
          {v6User && appearance ? (
          <V6Frame user={v6User} appearance={appearance} whatsNewLatestAt={whatsNewLatestAt} footer={<LegalFooter raised />}>
            {isReadOnlyMode() && <ReadOnlyBanner />}
            <PageTransition>{children}</PageTransition>
            {onboardingPrompt}
          </V6Frame>
          ) : (<>
          <Header />
          <main
            id={skipLink ? SKIP_LINK_TARGET_ID : undefined}
            tabIndex={skipLink ? -1 : undefined}
            className={`gn-main flex flex-1 flex-col ${skipLink ? "focus:outline-none " : ""}${user ? "pb-16 lg:pb-0" : ""}`}
          >
            {user && <SectionTabs notifications={isNotificationCenterEnabled()} tower={isNavTowerEnabled()} />}
            <PageTransition>{children}</PageTransition>
            {onboardingPrompt}
          </main>
          <LegalFooter raised={Boolean(user)} />
          {user && <BottomNav towerLink={isNavTowerEnabled()} features={navFeatures()} whatsNewLatestAt={whatsNewLatestAt} />}
          </>)}
          <OfflineBanner raised={Boolean(user)} />
          {/* V6 : le Guide est dans le menu « Plus » ; la maquette n'a pas de bouton flottant. */}
          {user && !v6User && <GuideFab />}
          {/* Toujours monté quand l'interrupteur est allumé : la fenêtre ouverte survit à un rafraîchissement. */}
          {user && isSteamSharePromptEnabled() && <SteamSharePrompt pending={canAskSteamShare(user) && !user.steamSharePromptShownAt} />}
          {user && <CelebrationConfetti soundEnabled={user.soundEnabled} />}
          <Toaster theme={appearance?.mode ?? "dark"} position="bottom-center" richColors />
          <CursorTrail />
        </MotionConfig>
      </body>
    </html>
  );
}
