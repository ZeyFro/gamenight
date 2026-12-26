# Salle des trophées et statut du moment (V05)

## Interrupteur
`PROFILE_HIGHLIGHTS_ENABLED=true` (exactement). Éteint par défaut : aucune requête, profils inchangés. Écrans V6 : sans effet tant que `V6_ENABLED`
et `NEW_DESIGN_ENABLED` ne sont pas allumés.

## Salle des trophées
- Mon profil, onglet « Récompenses » ; fiche d'un pote, onglet « Dispos ».
- Contenu : les badges obtenus dans le serveur affiché et les récompenses de soirée, avec leur nombre. Rien à gagner en plus, aucun avantage.
- Sur mon profil, une seule liste : la salle montre les badges obtenus, puis « Badges à gagner » ne montre que les badges ouverts non obtenus. Les récompenses
  de soirée ne sont affichées qu’une fois, dans la salle.
- Le badge des 100 soirées (`LÉGENDE` en base) s’affiche « Immortel » (`badgeLabel`), même interrupteur éteint : la clé ne change pas, aucune migration.
- « En vedette » : la vitrine de badges existante (`ProfileCustomization.showcaseBadgeIds`), mêmes règles : aucun ou 3 à 6 badges obtenus.
  Choisie ici ou dans la personnalisation, c'est le même choix.

## Statut du moment
- Un texte par membre et par serveur, 80 caractères, visible 4 h, 1 jour, 3 jours ou 1 semaine, puis masqué. Effaçable à tout moment.
- Refusés : mentions (`@`, `<#…>`), liens (protocole, `www.`, adresse IP, nom de domaine à extension courante ou suivi d'un chemin). Pas de filtre de vocabulaire ni d'effacement par un admin.
- Visible sur le profil (le sien et la fiche d'un pote) : mêmes droits que la fiche (`canViewPote` : profil masqué, autre serveur, non-ami : rien).
- Table `ProfileStatus` (migration `20261224140000_profile_status`, retour arrière dans `prisma/rollbacks/`). Export et suppression de compte inclus.
