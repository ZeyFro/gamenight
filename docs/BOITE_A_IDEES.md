# Boîte à idées (V02)

Chacun propose une idée et soutient celles des autres. Interrupteur `IDEA_BOX_ENABLED`, éteint par défaut. Code : `src/lib/idea-box/`. Écran : `/idees` (V6), donc ouvert seulement si `IDEA_BOX_ENABLED`, `V6_ENABLED` et `NEW_DESIGN_ENABLED` valent `true`.

## Règles

- **Proposer** : titre de 80 caractères, texte de 500, tous deux obligatoires. 3 idées par personne et par jour, tous serveurs confondus. Le jour est le jour UTC, comme pour les soirées et les tournois. Supprimer une idée ne rend pas l'essai.
- **Soutenir** : un soutien par personne et par idée, qu'on peut retirer. Pas de vote contre. L'auteur ne soutient pas sa propre idée.
- **Trier** : les plus soutenues (idées faites et refusées après toutes les autres ; à égalité, la plus récente d'abord) ou les plus récentes, par pages de 20.
- **Modifier ou supprimer** : par l'auteur, tant que l'idée est « nouvelle ». Les soutiens déjà reçus restent après une modification.
- **États**, réservés aux admins : nouvelle, à l'étude, acceptée, faite, refusée. Un refus exige un mot d'explication (300 caractères au plus). Un admin peut revenir en arrière.
- **Masquer**, réservé aux admins : l'idée disparaît pour tout le monde, auteur compris, sauf les admins. Elle peut être rendue visible. Son état ne change pas tant qu'elle est masquée.
- **Chaque serveur ne voit que ses propres idées.**

« Admin » : propriétaire ou admin du serveur, ou admin de l'application membre de ce serveur (`effectiveCommunityRole`).

## Notification

L'auteur reçoit une notification dans l'app à chaque changement d'état, jamais sur Discord ni en push. Elle ouvre `/idees?idee=<id>` : l'idée est montrée en haut, quelle que soit sa page. L'id voyage dans `Notification.relatedSessionId`, champ libre déjà réutilisé par « Jouer maintenant ». Une notification plus ancienne ouvre la liste. Masquer une idée, ou corriger l'explication d'un refus, ne le prévient pas.

## Traces

Les changements d'état et les masquages figurent dans `/admin/journal` (`idea.status`, `idea.hide`), sans le texte. À la suppression d'un compte, ses idées restent au nom d'« Ancien membre » et ses soutiens sont supprimés.
