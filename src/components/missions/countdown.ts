const MINUTE_MS = 60_000;

/** Minutes entières restantes, jamais négatives. */
export function minutesLeft(target: number, now: number): number {
  return Math.max(0, Math.floor((target - now) / MINUTE_MS));
}

export function formatCountdown(minutes: number): string {
  if (minutes < 1) return "moins d’une minute";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) return hours > 0 ? `${days} j ${hours} h` : `${days} j`;
  if (hours > 0) return rest > 0 ? `${hours} h ${rest} min` : `${hours} h`;
  return `${rest} min`;
}
