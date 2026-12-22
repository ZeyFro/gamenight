// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
import { RefreshAtReset, ResetCountdown } from "./ResetCountdown";

const NOW = Date.parse("2026-12-22T20:00:00Z");
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });

describe("ResetCountdown", () => {
  it("descend à la minute", () => {
    render(<ResetCountdown resetsAt={NOW + 3 * 60_000} renderedAt={NOW} />);
    expect(screen.getByText("3 min")).toBeTruthy();
    act(() => vi.advanceTimersByTime(65_000));
    expect(screen.getByText("1 min")).toBeTruthy();
  });

  it("s'hydrate sans décalage même si l'horloge de l'appareil diffère", async () => {
    const node = <ResetCountdown resetsAt={NOW + 60 * 60_000} renderedAt={NOW} />;
    const container = document.createElement("div");
    container.innerHTML = renderToString(node);
    expect(container.textContent).toBe("1 h");
    vi.setSystemTime(NOW + 10 * 60_000);
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(container, node, { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.textContent).toBe("50 min");
    act(() => root.unmount());
  });
});

describe("RefreshAtReset", () => {
  it("rafraîchit une seule fois par échéance", () => {
    const view = render(<RefreshAtReset resetsAt={NOW + 60_000} />);
    act(() => vi.advanceTimersByTime(60_000));
    expect(router.refresh).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(3_600_000));
    view.rerender(<RefreshAtReset resetsAt={NOW + 60_000} />);
    act(() => vi.advanceTimersByTime(3_600_000));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    view.rerender(<RefreshAtReset resetsAt={NOW + 86_400_000} />);
    act(() => vi.advanceTimersByTime(86_400_000));
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });
});
