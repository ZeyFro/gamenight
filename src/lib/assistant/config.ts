/** Assistant GameNight (`ASSISTANT_ENABLED`), éteint par défaut : page `/assistant` et commande Discord fermées. */
export function isAssistantEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.ASSISTANT_ENABLED === "true";
}
