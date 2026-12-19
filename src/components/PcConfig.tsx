import { hasPcConfig, type PcConfigData } from "@/lib/pc-config";

/** L'appelant autorise le profil avant de charger ces données (même garde de visibilité que le reste du profil). */
export function PcConfig({ config }: { config: PcConfigData | null }) {
  if (!hasPcConfig(config)) return null;
  return (
    <section aria-label="Config PC" className="rounded-xl border border-border bg-surface p-4">
      <h2 className="font-semibold">Config PC</h2>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        {config.cpu && <div><dt className="text-xs text-muted">Processeur</dt><dd>{config.cpu}</dd></div>}
        {config.gpu && <div><dt className="text-xs text-muted">Carte graphique</dt><dd>{config.gpu}</dd></div>}
        {config.ram && <div><dt className="text-xs text-muted">RAM</dt><dd>{config.ram}</dd></div>}
        {config.peripherals && <div className="sm:col-span-2"><dt className="text-xs text-muted">Écran / périphériques</dt><dd>{config.peripherals}</dd></div>}
      </dl>
    </section>
  );
}
