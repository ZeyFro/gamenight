// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  CURSOR_TRAIL_EVENT,
  isCursorTrailEnabled,
  setCursorTrailEnabled,
} from "./cursor-trail-preference";

const STORAGE_KEY = "gamenight:cursor-trail-enabled";

describe("cursor-trail-preference", () => {
  afterEach(() => {
    window.localStorage.removeItem(STORAGE_KEY);
  });

  it("est désactivé par défaut (opt-in) sans rien dans localStorage", () => {
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(isCursorTrailEnabled()).toBe(false);
  });

  it("devient actif après setCursorTrailEnabled(true) puis inactif après setCursorTrailEnabled(false)", () => {
    setCursorTrailEnabled(true);
    expect(isCursorTrailEnabled()).toBe(true);

    setCursorTrailEnabled(false);
    expect(isCursorTrailEnabled()).toBe(false);
  });

  it("déclenche CURSOR_TRAIL_EVENT lors d'un changement", () => {
    let received = false;
    const listener = () => {
      received = true;
    };
    window.addEventListener(CURSOR_TRAIL_EVENT, listener);
    try {
      setCursorTrailEnabled(true);
      expect(received).toBe(true);
    } finally {
      window.removeEventListener(CURSOR_TRAIL_EVENT, listener);
    }
  });
});
