# Documentation — index

> Mis à jour le 01/12/2026. **Ordre de lecture unique** : [ETAT.md](ETAT.md) (où en est le projet), puis
> [../AGENTS.md](../AGENTS.md) (comment travailler). Tout le reste se lit **seulement** si la ligne
> d'ETAT concernée l'exige : c'est ce qui fait passer la lecture de démarrage de ~157 Ko à ~40 Ko.

## Source de vérité et pilotage

| Fichier | Rôle | Qui le lit | Source de vérité ? |
| --- | --- | --- | --- |
| [ETAT.md](ETAT.md) | État de chaque élément non ✅ : statut, date, compte, preuve courte, reste à faire. Compteur en tête, vérifié par la CI. | Tous les agents, à chaque session | **Oui** pour l'avancement |
| [ETAT_VERT.md](ETAT_VERT.md) | Même format, uniquement les lignes ✅ avec leur preuve intégrale. | Agents (vérifier qu'une ligne est déjà faite) | Oui, pour les lignes vertes |
| [journal/2026-11-30-operateur.md](journal/2026-11-30-operateur.md) | Journal brut : SELECT collés, inventaires, opérations du 30/11, relevés C050 et recette du 01/12, preuves intégrales tronquées dans ETAT.md. | Opérateur, audit | Non (archive de faits) |
| [CAHIER_FINAL.md](CAHIER_FINAL.md) | Exigences du cahier (148 lignes) et seuil d'ouverture. Statuts renvoyés à ETAT.md. | Maxime, agents qui codent une ligne | Non (les exigences, pas l'état) |
| [CAHIER_DES_CHARGES.md](CAHIER_DES_CHARGES.md) | Cahier canonique initial et décisions ouvertes (§26). | Maxime, agents | Non |
| [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) | Comment prouver, pas à pas et en lecture seule, chaque élément « non vérifié en réel ». | Testeur, agents qui clôturent une ligne | Non |
| [PREUVES_AUTOMATISEES.md](PREUVES_AUTOMATISEES.md) | Quelle preuve automatique (fichier de test) couvre quoi. | Agents | Non |
| [ALLUMAGES.md](ALLUMAGES.md) | Plan d'allumage par lots **et** inventaire exhaustif des interrupteurs (rôle, valeur Production, lot). | ChatGPT / Maxime (Vercel) | Non |
| [RECETTE_61_LIGNES.md](RECETTE_61_LIGNES.md) | Parcours de recette des lignes actives ; statuts renvoyés à ETAT.md. | Testeur | Non |

## Développer, livrer, exploiter

| Fichier | Rôle | Qui le lit | Source de vérité ? |
| --- | --- | --- | --- |
| [DEVELOPPEMENT_LOCAL.md](DEVELOPPEMENT_LOCAL.md) | PostgreSQL local, `.env`, migrations, base de test séparée. | Tout développeur | **Oui** pour le poste local |
| [MIGRATIONS.md](MIGRATIONS.md) | Méthode standard d'une migration Prisma (PR, CI, application après fusion). | Agents | **Oui** pour les migrations |
| [CRONS.md](CRONS.md) | Routes cron et backfill, méthodes HTTP, protection ; cadences hors dépôt. | Agents, ops | **Oui** pour les routes planifiées |
| [CLES_API.md](CLES_API.md) | Noms exacts des variables d'API externes et procédures d'obtention. | Maxime, ops | **Oui** pour les clés |
| [SECURITE.md](SECURITE.md) | Constats S01–S12, correctifs, ce qui reste. | Agents sécurité | **Oui** pour la sécurité |
| [CONTROLE_SECURITE.md](CONTROLE_SECURITE.md) | Contrôles et relevés de sécurité complémentaires. | Agents sécurité | Non |
| [RUNBOOK.md](RUNBOOK.md) | Gestes d'exploitation (incident, restauration, purge). | Ops | **Oui** en incident |
| [HEBERGEMENT.md](HEBERGEMENT.md) | Limites de l'hébergement gratuit et alerte de saturation. | Ops | **Oui** pour l'hébergement |
| [DEPOT_PRIVE.md](DEPOT_PRIVE.md) | Étude : passer le dépôt en privé (ce qui casse, minutes, runner à la maison). | Maxime, ops | Non (étude datée) |
| [VERIFS_LECTURE_SEULE.md](VERIFS_LECTURE_SEULE.md) | Requêtes de vérification sans écriture. | Ops | Non |
| [CENTRE_NOTIFICATIONS.md](CENTRE_NOTIFICATIONS.md) | Genres d'événements, politique de livraison, pings. | Agents qui touchent aux notifications | **Oui** pour les notifications |
| [R12_JEU_DISCORD.md](R12_JEU_DISCORD.md) | Étude R12 : compter le jeu affiché sur Discord (rien n'est codé). | Maxime, agents XP | Non (étude datée) |
| [TOURNOIS_EQUIPES.md](TOURNOIS_EQUIPES.md) · [POTES_AMIS.md](POTES_AMIS.md) · [PROFIL_PERSONNALISATION.md](PROFIL_PERSONNALISATION.md) · [SOIREES_VISIBILITE.md](SOIREES_VISIBILITE.md) · [SUPPRESSION_COMPTE.md](SUPPRESSION_COMPTE.md) | Guides de fonction : règles métier et interrupteurs. | Agents de la fonction | Oui, pour leur fonction |
| [COMMUNITY_ROLLOUT.md](COMMUNITY_ROLLOUT.md) | Déploiement multi-communautés : ordre et limites. | Ops | **Oui** pour le multi-serveur |
| [ROADMAP.md](ROADMAP.md) | Suivi des lots. | Maxime | Non (ETAT.md prime) |
| [INDEX.md](INDEX.md) | Ancien index thématique, conservé pour ses liens vers les guides de fonction. | Agents qui cherchent un guide | Non |

## Archives

| Fichier | Rôle | Qui le lit | Source de vérité ? |
| --- | --- | --- | --- |
| [archive/](archive/) | Rapports, audits et états datés qui ne décrivent plus le présent (raisons dans [archive/README.md](archive/README.md)). | Personne au démarrage ; historique seulement | Non |
| [journal/](journal/) | Journaux opérateur datés. | Audit | Non |

## Règles d'entretien

1. Un document qui décrit un **état** (compteur, statut, liste de lignes vertes) n'a pas sa place ici :
   il renvoie à [ETAT.md](ETAT.md). C'est déjà le cas de CAHIER_FINAL.md et RECETTE_61_LIGNES.md.
2. Un rapport daté qui n'est plus vrai va dans `archive/`, avec sa raison dans `archive/README.md`, et
   les liens qui le visaient sont corrigés dans le même commit.
3. Un nouveau guide de fonction s'ajoute au tableau ci-dessus avec son rôle et son lecteur.
4. Après toute réorganisation d'ETAT.md ou d'ETAT_VERT.md : `node scripts/etat-non-perte.mjs origin/main` doit afficher « Non-perte vérifiée » (ID, statut et preuve de chaque ligne comparés à la version de `main`).
