# Avancement des 61 lignes actives — relevé du 28/11/2026

Relevé fait le 28/11/2026 au soir sur `main` (`32273261`), la base Production (lecture seule) et les PR ouvertes. Il complète [CAHIER_FINAL.md](CAHIER_FINAL.md) sans le réécrire : la PR #650 réécrit déjà ce tableau ; les statuts y seront reportés après sa fusion. **Aucune ligne n'est passée au vert ici** (règle D1) : les lignes « prêtes à valider » attendent la décision de Maxime au titre de l'amendement n° 2 (preuve automatisée multi-comptes acceptée quand le test réel à deux comptes est impossible).

Pour tout allumer et tout tester dans l'ordre : [PROMPT_ALLUMAGE_COMPLET.md](PROMPT_ALLUMAGE_COMPLET.md).

## Ce qui a avancé depuis le 26/11

| PR fusionnée | Effet sur le cahier |
| --- | --- |
| #643 | Vocabulaire « Niveau de jeu » et un seul « Étage » (D4) |
| #645, #647 | Matrice de recette des 61 lignes et 6 parcours de test réel |
| #648 | Preuves automatisées multi-comptes : C008, C030, C031, C057, C077, C078, C083, C084, C088, D14 |
| #651 | « Jouer maintenant » : compte à rebours juste (C084) |
| #652 | Défi Tower échu affiché sans bouton de preuve (C059) |
| #653 | `/role creer` n'accepte que les jeux du catalogue (C007, C082) |
| #654 | Preuves automatisées : C037 (en partie), C038, C040, C087, C128 |

## En chiffres

| Catégorie | Nombre | Lignes |
| --- | ---: | --- |
| Vertes dans le cahier | 0 / 61 | — |
| **Prêtes à valider** (preuve automatisée de bout en bout, sans élément Discord à voir) | 12 | C017, C021, C029, C030, C031, C038, C040, C077, C079, C084, C087, C128 |
| Preuve automatisée + un contrôle Discord réel | 6 | C008, C057, C078, C083, C088, D14 |
| Un seul essai réel (fonction déjà allumée) | 10 | C001, C003, C007, C043, C052, C059, C082, C089, C093, D15 |
| Allumage puis essai réel | 12 | C020, C035, C036, C037, C044, C076, C085, C086, C090, C091, D01, D09 |
| Configuration ou capture Discord | 12 | C005, C011, C056, C104, C108, C109, C112, C115, C118, C120, C121, C123 |
| Code écrit, en PR à fusionner | 4 | C006 (#640), C053 (#642, #646), C080 (#646), C081 (#641) |
| Décision de Maxime | 5 | C039, C050, C111, C125, C127 |

## Corrections de l'état réel (le tableau du cahier est en retard)

| Ligne | Le cahier dit | Constaté le 28/11 (base Production, lecture seule) |
| --- | --- | --- |
| C007, C082 | `/role` et sa création automatique éteints | **Allumés** : demandes « Deadlock » (24/11) et « skibidi » (25/11) créées par la file, `/role attribuer` réussi le 27/11 ; rôle « skibidi » à supprimer à la main dans Discord (décision du 28/11) |
| C089 | `DISCORD_BOOSTERS_ENABLED` éteint | **Allumé** selon C001 (Vercel 25/11) : les deux lignes se contredisent |
| C017 | Défi d'équipe quotidien éteint | **Attribué chaque jour à 18:00** depuis le 25/11 par le cron de la file, malgré l'interrupteur éteint ; #655 (ouverte) fait respecter l'interrupteur |
| C080 / C053 | `SESSION_VISIBILITY_ENABLED` allumé (C080) et éteint (C053) | À relever dans Vercel (étape 0 du prompt) |
| Tournois | Annonce publique à chaque création | Case « Annoncer dans le salon des tournois » ajoutée (cette PR), cochée par défaut |

## Les 61 lignes, de la plus simple à la plus longue

« Qui » : **Maxime** (décision, Discord, essai), **membre** (compte non-admin, ex. Melah), **ChatGPT** (Vercel), **Claude** (code, PR, cahier).

| Ligne | Sujet | État au 28/11 | Ce qui manque | Qui |
| --- | --- | --- | --- | --- |
| C039 | Découverte respectant la visibilité | Éteint, preuve automatisée partielle | Décision Q20 (classements), puis lot C | Maxime |
| C050 | Récompenses de saison, Hall of Fame | Titres et cadres automatiques codés, éteints | Décider : Hall of Fame permanent, annonce, droit du 1er (cadrage du 28/11, 11 questions) | Maxime, puis Claude |
| C111 | Direction artistique | Sans code | Dire ce qui vaut preuve | Maxime |
| C125 | Exigences générales | Sans code | Dire ce qui vaut preuve | Maxime |
| C127 | Développement communautaire | Sans code | Dire ce qui vaut preuve | Maxime |
| C017 | Défi d'équipe quotidien | Preuve automatisée ✔ ; attribué chaque jour en réel | Fusion de #655, lot B, valider | Maxime |
| C021 | Propositions de défis (Ranker) | Preuve automatisée ✔ | Lot B, valider | ChatGPT, Maxime |
| C029 | Animation, exploits, récapitulatifs | Preuve automatisée ✔, allumé | Valider | Maxime |
| C030 | Équipes : créer, rejoindre, recruter | Preuve automatisée ✔ (#648), allumé | Valider | Maxime |
| C031 | Fiche d'équipe complète | Preuve automatisée ✔ (#648), allumé | Valider | Maxime |
| C038 | Partenaires compatibles | Preuve automatisée ✔ (#654), éteint | Lot C, valider | ChatGPT, Maxime |
| C040 | Profil complet | Preuve automatisée ✔ côté données (#654), éteint | Lot C, valider | ChatGPT, Maxime |
| C077 | Recruteurs, relance, expiration | Preuve automatisée ✔ (#648), allumé | Valider | Maxime |
| C079 | Validation automatique Steam | Preuve automatisée ✔ (API simulée), éteint | Lot B, valider | ChatGPT, Maxime |
| C084 | Rivalités, « Intéressé », 2 h | Preuve automatisée ✔ (#648, #651), allumé | Valider | Maxime |
| C087 | Niveau par jeu et matchmaking | Preuve automatisée ✔ (#654), éteint | Lot C, valider | ChatGPT, Maxime |
| C128 | Potes et demandes d'ami | Preuve automatisée ✔ (#654), éteint | Lot C, valider | ChatGPT, Maxime |
| C008 | Grades Tower | Preuve automatisée ✔ (#648) | Voir les rôles de prestige dans Discord, lot B (Irregular) | Maxime |
| C057 | Confidentialité preuves et tickets | Preuve automatisée ✔ (#648), allumé | Vérifier dans Discord qu'un membre ne voit pas le ticket | Maxime + membre |
| C078 | Votes ✅/❌ dans Discord | Preuve automatisée ✔ (#648), allumé | Un vrai vote par un membre présent depuis 3 jours | Membre |
| C083 | Projets (`/projet`) | Preuve automatisée ✔ (#648), allumé | Voir les deux fils Discord d'un projet | Maxime + membre |
| C088 | Signalement contextuel | Preuve automatisée ✔ (#648), allumé | Un vrai signalement, ticket dans le salon staff | Membre |
| D14 | Signalement journalisé | Preuve automatisée ✔ (#648) | Même essai que C088 | Membre |
| C001 | Fonctions sans Nitro | Allumé | Essai réel sans boost | Membre |
| C003 | GameNight ↔ Discord sans doublon | Codé | Capture (PROCEDURES_PREUVES § C003) | Maxime |
| C007 | `/role` modernisé | Allumé en réalité (#653 : catalogue) | Essai réel par un non-admin | Membre |
| C043 | Tournois | Allumé ; case d'annonce (cette PR) | Essai réel, case cochée puis décochée | Membre |
| C052 | Le Sommet | Allumé | Essai réel | Membre |
| C059 | Bot Tower | Partiel ; défi échu corrigé (#652) | Parcours complet preuve → vote | Membre |
| C082 | `/role` : création par la file | Allumé en réalité | Essai réel par un non-admin (nom du catalogue) | Membre |
| C089 | Boosters | Allumé selon C001 | Essai avec un vrai booster | Maxime |
| C093 | Écritures Discord par la file | Partiel | Journal Vercel d'une écriture | ChatGPT |
| D15 | Boosters : rôle, mur, retrait | Codé | Capture (PROCEDURES_PREUVES § D15) | Maxime |
| C020 | Remplacement de défi | Éteint | Lot B, essai réel | ChatGPT, membre |
| C035 | Critères de recherche | Éteint | Lot C, essai réel | ChatGPT, membre |
| C036 | Critères : langue, habitudes | Éteint | Lot C, essai réel | ChatGPT, membre |
| C037 | « Qui joue ce soir ? » | Preuve automatisée partielle (#654), éteint | Lot C, essai réel de `/ce-soir` | ChatGPT, membre |
| C044 | Interfaces « Ce soir », notifications | Éteint | Lot C, essai réel | ChatGPT, membre |
| C076 | Notifications configurables | Éteint (#650 la propose verte) | Lot C, essai réel | ChatGPT, membre |
| C085 | MP ciblés, pings opt-in | Éteint ; relais forum dans #639 | Fusion de #639, lots C et G, essai réel | Maxime, membre |
| C086 | Comptes liés Discord, crossplay | Éteint | Lot C, essai réel | ChatGPT, membre |
| C090 | Personnalisation du profil | Éteint (#650 : partiel) | Lot C, vue par un second compte | ChatGPT, membre |
| C091 | Tableau de bord staff | Éteint | Lot A, capture | ChatGPT, Maxime |
| D01 | Scope `connections` facultatif | Codé, éteint | Lot C, capture | ChatGPT, Maxime |
| D09 | Pings de rôle opt-in | Codé, éteint | Lot C, essai réel | ChatGPT, membre |
| C005 | Sept espaces du serveur | Partiel Discord | Capture (PROCEDURES_PREUVES § C005) | Maxime |
| C011 | Rôles techniques et historiques | Partiel Discord | Capture (§ C011) | Maxime |
| C056 | Rôles de prestige séparés | Partiel Discord | Retirer les 3 permissions vocales de High Ranker | Maxime |
| C104 | Parcours complet du joueur | Sans code | Parcours 1 à 6 de RECETTE_PARCOURS.md | Maxime + membre |
| C108 | Principes d'organisation du serveur | Sans code | Capture | Maxime |
| C109 | Règlement et rôle Régulars | Sans code | Test comme un nouveau membre | Membre |
| C112 | Éléments visuels harmonisés | Sans code | Capture | Maxime |
| C115 | Arrêt des étages d'Atlas | Sans code | Capture | Maxime |
| C118 | YAGPDB | Sans code | Capture | Maxime |
| C120 | Ticket Tool | Sans code | Capture | Maxime |
| C121 | Appy | Sans code | Capture | Maxime |
| C123 | Anti-raid, contrôle des bots | Sans code | Capture | Maxime |
| C006 | Accueil et onboarding (D11) | Allumé | Fusion de #640, essai sur ordinateur et smartphone | Maxime, membre |
| C053 | Vocaux d'équipe et de soirée | Partiel | Fusion de #642 (D5) et #646 (D7), lot G, capture | Maxime |
| C080 | Soirées publique / candidature / privée | Allumé selon le cahier | Fusion de #646, essai réel | Maxime, membre |
| C081 | Tournois par équipes | Allumé | Fusion de #641 (D6), essai à 5 équipes | Maxime, membres |

Hors des 61 : **C110** (onboarding natif Discord) est ✅ mais contredit D11 ; décision de Maxime en attente.
