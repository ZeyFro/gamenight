import { describe, expect, it } from "vitest";
import { ONBOARDING_SNOOZE_MS, isOnboardingSnoozed, onboardingSnoozeKey, snoozeValue } from "./onboarding-snooze";

const T0 = Date.UTC(2026, 10, 28, 10, 0, 0);

describe("« Plus tard » de l'écran de première connexion", () => {
  it("dure 3 jours exactement : masqué juste avant, de retour à l'instant 3 jours", () => {
    expect(ONBOARDING_SNOOZE_MS).toBe(72 * 3_600_000);
    expect(isOnboardingSnoozed(snoozeValue(T0), T0)).toBe(true);
    expect(isOnboardingSnoozed(snoozeValue(T0), T0 + ONBOARDING_SNOOZE_MS - 1)).toBe(true);
    expect(isOnboardingSnoozed(snoozeValue(T0), T0 + ONBOARDING_SNOOZE_MS)).toBe(false);
  });
  it("valeur absente, illisible, ancienne (« later ») ou datée du futur : rien n'est masqué", () => {
    for (const raw of [null, undefined, "", "later", "NaN", "-5", "1e12", "12.5"]) expect(isOnboardingSnoozed(raw, T0)).toBe(false);
    expect(isOnboardingSnoozed(String(T0 + 1), T0)).toBe(false);
  });
  it("la clé est propre au compte", () => {
    expect(onboardingSnoozeKey("a")).not.toBe(onboardingSnoozeKey("b"));
  });
});
