import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ConfidentialitePage from "./page";

beforeEach(() => {
  vi.stubEnv("LEGAL_PAGES_ENABLED", "true");
});
afterEach(() => vi.unstubAllEnvs());

describe("/confidentialite : inventaire des cookies et du stockage local", () => {
  const html = () => renderToStaticMarkup(<ConfidentialitePage />);

  it("liste les cookies de connexion Auth.js et le cookie temporaire de liaison Steam, avec leur durée", () => {
    const page = html();
    for (const name of ["authjs.session-token", "authjs.csrf-token", "authjs.callback-url", "authjs.state", "authjs.pkce.code_verifier", "steam_link_state"]) {
      expect(page).toContain(name);
    }
    expect(page).toContain("Jusqu’à 30 jours");
    expect(page).toContain("10 minutes");
  });

  it("liste les préférences gardées dans le navigateur (clés exactes du code)", () => {
    const page = html();
    expect(page).toContain("gamenight:ambient-motion");
    expect(page).toContain("gamenight:cursor-trail-enabled");
    expect(page).toContain("gn:onboarding-snooze:");
    expect(page).toContain("3 jours");
  });

  it("n'annonce le cookie d'apparence que si le nouveau design est allumé", () => {
    expect(html()).not.toContain("gn_apparence");
    vi.stubEnv("NEW_DESIGN_ENABLED", "true");
    expect(html()).toContain("gn_apparence");
  });

  it("n'annonce ni publicité ni suivi", () => {
    expect(html()).toContain("Aucun ne sert à la publicité");
  });
});

describe("/confidentialite : sauvegardes", () => {
  it("annonce la conservation des sauvegardes du serveur pendant 30 jours, y compris après une suppression de compte", () => {
    const page = renderToStaticMarkup(<ConfidentialitePage />);
    expect(page).toContain("chaque sauvegarde est conservée 30 jours puis effacée");
    expect(page).toContain("Après la suppression de ton compte");
  });
});
