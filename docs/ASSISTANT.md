# Assistant GameNight (cahier R10)

Mis à jour le 2026-12-24. Page `/assistant` et commande Discord `/assistant`.

Aucune IA, aucun appel externe : des règles et des mots-clés en français, côté serveur (`src/lib/assistant/`).

## Ce qu'il fait

| Demande | Réponse |
|---|---|
| « comment ajouter mes jeux ? » | Une réponse courte et un lien, seulement pour les fonctions allumées |
| « à quoi on joue ce soir ? », « à quoi on joue à 4 avec Paul ? » | Les jeux que tout le groupe possède, au bon nombre de joueurs. Sans nom : les personnes disponibles ce soir |
| « soirée Lethal Company vendredi 21h avec Paul et Zoé » | Un résumé modifiable ; la soirée n'est créée qu'au bouton « Créer la soirée » |

Un nom refusé (« sans Paul », « mais pas Paul », « n'invite pas Paul », « sauf Paul », « Paul ne vient pas ») n'est jamais coché, et une note le dit. De même, un jeu refusé (« sans Valheim ») n'est jamais choisi ni proposé.

En cas de doute (deux jeux, deux joueurs, date passée, « samedi prochain », 25 h, heure supprimée ou doublée au changement d'heure), il le dit et propose des choix.

La répétition (« tous les vendredis ») n’est pas gérée : une seule soirée est préparée, et une note le dit.

## Règles

- **Sur Discord, `creer: Oui`** crée la soirée directement (même interrupteur d’écriture et même quota que `/soiree creer`) si la phrase dit la date et l’heure sans ambiguïté ; sinon rien n’est créé et le lien est donné. Aucun message Discord n’est envoyé aux invités. La commande doit être réenregistrée pour afficher l’option.
- **Lecture seule.** La création passe par `createSession` : mêmes droits, quotas, validation et protection contre le double clic.
- **Vie privée.** Uniquement le serveur affiché. Un joueur masqué, parti ou d'un autre serveur donne la même réponse qu'un inconnu. Les jeux viennent des bibliothèques des membres visibles.
- **Rien n'est gardé.** La phrase n'est ni enregistrée, ni journalisée, ni mise dans l'adresse. 300 caractères au maximum, 20 demandes par minute et par personne (limite en mémoire, par instance).
- Heure de Paris. Le lien prérempli ne donne aucun droit : la page retire ce que la personne ne peut pas voir et l'indique. Un lien fait pour un autre serveur n'ouvre aucun formulaire.

## Interrupteur

`ASSISTANT_ENABLED`, éteint par défaut, allumé seulement avec la valeur `true`. Aucune migration.
Éteint : page 404, action refusée, commande absente de l'enregistrement et de `/aide`.
« Ce soir » sans nom demande aussi `WHO_PLAYS_TONIGHT_ENABLED` et les annonces du serveur ; sinon l'assistant demande avec qui.

## Enregistrer la commande Discord

1. Mettre `ASSISTANT_ENABLED=true` et redéployer.
2. Enregistrer les commandes comme d'habitude : route `POST /api/admin/discord-commands` (docs/SOIREE_ACTIVATION.md § 9 sexies) ou `node scripts/register-tower-guild-commands.mjs --check` puis `--execute`, avec `ASSISTANT_ENABLED=true` dans l'environnement du script (docs/DISCORD_COMMANDES.md).

La réponse est visible par son auteur seul et donne un lien vers la page déjà remplie : c'est là qu'on confirme.

Retour arrière : enlever la variable et redéployer. La commande déjà enregistrée reste affichée dans Discord et répond « pas encore ouverte ». Tant qu'elle y reste, le mode `bulk` refuse d'écrire (commande hors manifeste) : la supprimer d'abord à la main dans Discord, ou utiliser le mode normal.
