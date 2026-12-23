/** « 5 j 4 h 12 min » ; les minutes sont arrondies au-dessus pour ne jamais annoncer 0 avant la fin. */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return [days && `${days} j`, (days || hours) && `${hours} h`, `${minutes % 60} min`].filter(Boolean).join(" ");
}
