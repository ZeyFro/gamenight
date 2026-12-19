import { hasPcConfig, type PcConfigData } from "@/lib/pc-config";
import { PcConfig } from "@/components/PcConfig";
import { updatePcConfigAction } from "@/app/profil/pc-config-actions";
import { RATE_LIMIT_MESSAGE } from "@/lib/rate-limit";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";

const FEEDBACK: Record<string, string> = {
  ok: "Ta config PC a été enregistrée.",
  invalide: "Vérifie la longueur de chaque champ (120 caractères, 500 pour écran/périphériques).",
  rate_limited: RATE_LIMIT_MESSAGE,
};

export function PcConfigForm({ config, feedback }: { config: PcConfigData | null; feedback?: string }) {
  return (
    <Card id="pc-config" className="flex flex-col gap-4">
      <h2 className="font-semibold">Ma config PC</h2>
      <p className="text-sm text-muted">Facultatif : partage ton processeur, ta carte graphique, ta RAM et ton écran ou tes périphériques (texte libre). Visible sur ton profil public par les membres autorisés à le consulter, seulement si tu renseignes au moins un champ.</p>
      {feedback && FEEDBACK[feedback] && <p role={feedback === "ok" ? "status" : "alert"} className="text-sm">{FEEDBACK[feedback]}</p>}
      <form action={updatePcConfigAction} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Processeur</span>
          <input type="text" name="cpu" maxLength={120} defaultValue={config?.cpu ?? ""} placeholder="Ex. Intel Core i7-13700K" className="rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Carte graphique</span>
          <input type="text" name="gpu" maxLength={120} defaultValue={config?.gpu ?? ""} placeholder="Ex. NVIDIA RTX 4070" className="rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">RAM</span>
          <input type="text" name="ram" maxLength={120} defaultValue={config?.ram ?? ""} placeholder="Ex. 32 Go DDR5" className="rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Écran / périphériques</span>
          <textarea name="peripherals" maxLength={500} defaultValue={config?.peripherals ?? ""} placeholder="Ex. écran 27 pouces 165 Hz, clavier mécanique, souris sans fil" rows={3} className="rounded-lg border border-border bg-background px-3 py-2 text-foreground" />
        </label>
        <p className="text-sm text-muted">Vide un champ et enregistre pour l&apos;effacer.</p>
        <Button type="submit" variant="primary">Enregistrer ma config PC</Button>
      </form>
      <div className="flex flex-col gap-2 border-t border-border pt-4" aria-label="Aperçu du rendu public">
        <h3 className="text-sm font-semibold">Aperçu : ce que voient les autres membres</h3>
        <p className="text-xs text-muted">D&apos;après la dernière config enregistrée, avec le composant de ton profil public : rien de plus n&apos;est montré.</p>
        {hasPcConfig(config) ? <PcConfig config={config} /> : <p className="text-sm text-muted">Rien n&apos;est affiché sur ton profil public tant qu&apos;aucun champ n&apos;est renseigné.</p>}
      </div>
    </Card>
  );
}
