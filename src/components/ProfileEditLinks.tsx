import { ButtonLink } from "@/components/ui/Button";

/** Ancre du formulaire « Ma config PC » (`PcConfigForm`, id="pc-config") dans les paramètres. */
export const PC_CONFIG_EDIT_HREF = "/profil/parametres#pc-config";

/** Boutons d'édition du bandeau de /profil : réglages du profil et accès direct à la config PC. */
export function ProfileEditLinks() {
  return (
    <>
      <ButtonLink href="/profil/parametres" variant="secondary" size="sm" className="gn-touch-target relative">
        ⚙️ Modifier mon profil
      </ButtonLink>
      <ButtonLink href={PC_CONFIG_EDIT_HREF} variant="secondary" size="sm" className="gn-touch-target relative">
        🖥️ Ma config PC
      </ButtonLink>
    </>
  );
}
