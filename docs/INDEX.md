# Index de la documentation (ancien index thématique)

> **Index de référence : [docs/README.md](README.md).** Ce fichier-ci est l'ancien index thématique, conservé pour ses liens vers les guides de fonction ; en cas de doute, c'est README.md (fichier | rôle | qui le lit | source de vérité ?) qui fait foi. L'état d'avancement, lui, est dans [ETAT.md](ETAT.md).

## Démarrer et développer

- [README](../README.md) — présentation, fonctions et stack.
- [Développement local](DEVELOPPEMENT_LOCAL.md) — PostgreSQL local, migrations, OAuth et tests.
- [Migrations Prisma](MIGRATIONS.md) — méthode standard : PR, CI, fusion, application automatique.
- [Ajouter les cartes d’un jeu](AJOUTER_DES_CARTES.md) — guide d’une page : dossier d’images et tableau, préparation, planche, mise en ligne.
- [Importer des cartes du TCG](IMPORT_CARTES.md) — format du fichier JSON et des images, garanties de l’import, workflow « Cartes Production ».
- [Octrois de la boutique tournante](CARTES_OCTROI_BOUTIQUE.md) — créditer un booster ou donner une carte dans la transaction d'achat : signatures, statuts, contrat de l'appelant.
- [Cartes et missions : contrat pour les écrans](CARTES_MISSIONS_ECRANS.md) — lectures et actions serveur prêtes à brancher : entrées, sorties, états, refus et interrupteurs.
- [Activation de la Tour](ACTIVATION_TOUR.md) — les 4 interrupteurs en une soirée, plan de la soirée et retour arrière.
- [Soirée d'activation, pas-à-pas](SOIREE_ACTIVATION.md) — ordre de la soirée (Atlas, variables Vercel, redéploiement, import du catalogue, commandes du bot, test), retours arrière en une minute.
- [Phase de test avant l’annonce](PHASE_TEST.md) — six groupes d’activation du moins au plus risqué, tests Discord et application, vocal temporaire, droits minimaux du bot (retrait d’Administrateur) et valeurs à renseigner avant les pages légales.
- [Lancement : textes Discord](LANCEMENT_DISCORD.md), [conditions de réussite](CONDITIONS_REUSSITE_LANCEMENT.md) et [présentation de recrutement](PRESENTATION_RECRUTEMENT.md) — étiquetés disponible / après activation / prévue.
- [.env.example](../.env.example) — noms des variables et interrupteurs ; aucune valeur réelle.
- [Brief initial (archive)](archive/SPEC-gamenight.md) — intention de départ, document historique qui ne décrit pas tout l’état actuel.

## Guides de fonctions

- [Sondages de disponibilités](SONDAGES_DISPONIBILITES.md) — organisation par sondage.
- [Jeux communs des participants](JEUX_COMMUNS_PARTICIPANTS.md) et [préférences de suggestions](PREFERENCES_SUGGESTIONS_JEUX.md).
- [Guerre des factions (S02)](FACTIONS.md) — barème, simulation, clôture, allumage.
- [Boîte à idées (V02)](BOITE_A_IDEES.md) — règles, droits, notification, ce qu'il reste à faire.
- [Annulation des séries](ANNULATION_SERIES.md) et [places de session](SESSION_PLACES.md).
- [Boutique tournante (V03)](BOUTIQUE_ROTATION.md) — rotation hebdomadaire : décisions, remplissage automatique, saisir une semaine à la main, changer un prix.
- [Fenêtre « Les nouveautés » (V01)](NOUVEAUTES.md) — ajouter une mise à jour, quand la fenêtre s'ouvre, limites.
- [Abonnements calendrier](ABONNEMENT_CALENDRIER.md) — flux iCal privé.
- [Suppression et export de compte](SUPPRESSION_COMPTE.md) — anonymisation, classement des relations vers `User`, export JSON, activation et limites.
- [Réponses Discord aux soirées](DISCORD_REPONSES_SOIREES.md).
- [Commandes Discord The Tower (403, invitation, enregistrement)](DISCORD_COMMANDES.md).
- [Messages à publier dans chaque salon Discord](MESSAGES_SALONS.md) — un message court par salon, avec les commandes exactes et les liens du site.
- [Commandes Discord : salons, visibilité des réponses, refus et espaces d’équipe](COMMANDES_DISCORD.md) — par commande et sous-commande : salon autorisé, réponse privée ou publique, message de refus, code et tests ; section Équipes (salons privés) ; décisions à prendre (lecture seule).
- [Procédures de preuve](PROCEDURES_PREUVES.md) — comment prouver, étape par étape et en lecture seule, les 17 éléments du cahier « non vérifiés en réel » ou « côté Discord ».
- [Défis Discord The Tower](tower-challenges.md) — lot préparé en brouillon, activation et enregistrement des commandes séparés.
- [Audit final du 23/11/2026](AUDIT_FINAL.md) — constats, corrections, restants et ce qui n'a pas pu être vérifié ; détails dans [`audit/`](audit/01-securite-owasp.md).
- [Décisions produit du 26/11/2026](DECISIONS_PRODUIT_20261126.md) — D1 à D11 (ouverture à 61 lignes vertes, /role, annonces, vocabulaire, équipes, tournois, soirées, projets, notifications, arrivée).
- [Audit local du serveur Discord](AUDIT_DISCORD.md) — inventaire REST en lecture seule, sans membres ni messages.
- [Checklist de préparation](L3-06-preparation-checklist.md) et [galerie vidéo](CLIPS_VIDEO.md).
- [Architecture The Tower 2.0](TOWER_2_ARCHITECTURE.md) — état vérifié, cible prudente, migration et retour arrière; l’inventaire détaillé reste privé.
- [Revue des rôles The Tower](TOWER_ROLE_REVIEW.md) — constats sans publier les détails de permissions.
- [Plan serveur Discord The Tower](PLAN_SERVEUR_DISCORD.md) — zones, grades, bots, dry-run et checklist manuelle (aucune écriture).
- [Lacunes progression](TOWER_PROGRESSION_GAPS.md), [GameNight et équipes](TOWER_COMMUNITY_GAPS.md) et [fidélisation](TOWER_RETENTION_GAPS.md) — fonctions présentes et prochains incréments.

## Exploitation et sécurité

- [Capacité : 100, 500 ou 1 000 membres ?](CAPACITE.md) — limites réelles de Vercel, Neon, Discord et des tâches, seuils de casse, coûts, minimum à faire.
- [Lancement : la ligne d’arrivée (GO / NO-GO)](LANCEMENT_GO.md) — liste fermée des critères, état réel des 21 constats et des migrations.
- [Permissions des bots](PERMISSIONS_BOTS.md) — rôle et droits minimaux de chaque bot du serveur, plan pas à pas pour retirer Administrateur (Workshop, AppBot) sans rien casser.
- [Cahier final : la ligne d’arrivée](CAHIER_FINAL.md) — chaque élément du cahier, son statut réel, ce qu’il reste à faire, le responsable et la preuve.
- [Plan des fusions](PLAN_FUSIONS.md) — ordre exact des PR V6, conflits, migrations, vagues et retour arrière.
- [Plan d’allumage par lots](ALLUMAGES.md) — lots A à J pour ChatGPT : variables exactes, vérifications, retour arrière.
- [Recette V6](RECETTE_V6.md) — un essai court par ligne du cahier, à faire sur le vrai site.
- [Rétention : préparer la bascule vers l’effacement réel (Q5)](RETENTION_BASCULE.md) — périmètre exact, ce qui est conservé, sauvegarde Neon, retour arrière, checklist et critères d’arrêt ; constats à trancher avant `execute`.
- [Hébergement : rester en gratuit, surveiller, savoir partir](HEBERGEMENT.md) — limites, alerte avant saturation, migration future vers un serveur local ou OVH.
- [Mise à jour du serveur maison](MISE_A_JOUR_SERVEUR.md) — livraison de `main`, retour automatique, bouton Telegram, Neon en secours.
- [Protection contre les attaques](PROTECTION_ATTAQUES.md) — Cloudflare, garde du trafic, limites du conteneur.
- [Audit serveur maison H01, H02, H04 (20/12/2026)](AUDIT_SERVEUR_MAISON_20261220.md) — constats Vercel/Neon, inventaire des 19 crons et recommandations de cadence pour un serveur 24/7.
- [Notifications sur le téléphone : les 3 clés VAPID](WEB_PUSH_VAPID.md) — générer et poser les clés dans Vercel.
- [Questions pour Maxime](QUESTIONS_MAXIME.md) — les choix à faire, en une seule liste, avec recommandation.
- [Fiche de l'application](FICHE_APPLICATION.md) — pages, rôles, interrupteurs en Production, données, tâches automatiques, limites des offres gratuites, 10 risques d'ouverture.
- [Plan de tests par rôle](PLAN_TESTS.md) — parcours, résultat et preuve attendus du visiteur à l'admin, et tests à faire par un humain.
- [Contrôle de sécurité passif](CONTROLE_SECURITE.md) — en-têtes, cookies, pages refusées, routes sensibles, constats classés par gravité.
- [Révocation d'un administrateur](REVOCATION_ADMIN.md) — retrait du rôle, sessions coupées, compte de secours neutralisé.
- [Runbook : retour arrière et incidents](RUNBOOK.md) — couper un interrupteur, revenir au déploiement précédent, restauration Neon, migration en échec, incident Discord, fuite de secret, contacts à compléter.
- [Checklist de lancement](CHECKLIST_LANCEMENT.md) — points à prouver avant l'annonce publique (pages légales, portail Discord, saison 1, catalogue, alertes, sauvegardes, tests de compte), avec la preuve attendue pour chacun.
- [Routes cron et backfill](CRONS.md) — routes, méthodes et garde d’authentification ; les cadences sont hors dépôt.
- [Réconciliation sécurité du travail de Claude](SECURITE_CLAUDE.md) — constats, preuves, correctifs et limites restant à vérifier.
- [Déploiement multi-communautés](COMMUNITY_ROLLOUT.md) — ordre de configuration et limites opérationnelles.
- [Feuille de route GameNight et The Tower 2.0](ROADMAP.md) — suivi vivant et découpage en PR.
- [État factuel Neon Test et pile Tower (archive)](archive/NEON_TEST_ETAT_20261117.md) — constats du 17/11 et opérations soumises à autorisation.
- [Plan J-14 vers le 1er décembre](PLAN-J14-20261201.md) — périmètre, calendrier et chemin critique du sprint.
- [Guide de modération](GUIDE_MODERATION.md) — brouillon : rôles réels (application et Discord), échelle de sanctions, escalade, contestations Tower, contenu illégal, mineurs, journal des décisions.
- [Semaine 1 du lancement](SEMAINE_1.md) — brouillon : calendrier du 30 novembre au 6 décembre 2026, vagues d'invités, points de contrôle, critères d'arrêt et go/no-go.
- [Messages de lancement](MESSAGES_LANCEMENT.md) — brouillon : annonce, accueil, consigne Steam, correction du guide sur les étages, panne et fin d'incident.

## Recettes et documents de référence

- [Cahier des charges canonique — The Tower 2.0 × GameNight](CAHIER_DES_CHARGES.md) — texte de référence fourni par Maxime, conservé mot pour mot.
- [Édition de navigation et décisions d'exploitation](TOWER_CAHIER_DES_CHARGES_GLOBAL.md) — complément enrichi ; en cas de divergence initiale, le cahier canonique prévaut.

- [Recette finale](RECETTE_FINALE.md) — photographie datée des parcours et validations locales ; ne vaut pas validation de configuration distante.
- [Recette locale authentifiée](RECETTE_LOCALE_AUTHENTIFIEE.md) — protocole et preuves d’une session locale datée.
- [Stabilisation V2](STABILISATION_V2.md) — relevé technique historique.
- [Domaines de communauté — PR A](COMMUNITY_DOMAINES_PR_A.md) et [PR B](COMMUNITY_DOMAINES_PR_B.md) — dossiers techniques conservés.
- [Mesures de charge communauté](COMMUNITY_LOAD_RESULTS.json) — données de mesure conservées.
- [Mission du 19 octobre](MISSION-20261019.md) — photographie de suivi datée, pas un point de reprise actif.

## Archives

Les anciens journaux et états de reprise sont dans [l’archive documentaire](archive/README.md). Ils préservent leur contexte historique ; pour l’état de reprise courant, utiliser uniquement [docs/REPRISE_AUTONOME.md](REPRISE_AUTONOME.md).

- [Recette par parcours](RECETTE_PARCOURS.md) — les 61 lignes actives regroupées en 6 parcours de test réel (arrivée et /role, recherche, équipe, compétition, soirée, sans code), avec ce qui est testable maintenant ou après une PR.
- [Recette des 61 lignes actives](RECETTE_61_LIGNES.md) — prérequis, scénarios et preuves attendues.
- [Preuves automatisées multi-utilisateurs](PREUVES_AUTOMATISEES.md) — scénarios PostgreSQL multi-comptes acceptés par la décision du 27/11, avec les contrôles réels restants.

## Repères du 20 décembre 2026

- [Commandes Discord](MESSAGES_SALONS.md) — 14 commandes slash, dont `/notifs` et `/famille`, et « Signaler » sur un message, soit 15 entrées. Voir le [manifeste](../scripts/discord-commands.json).
- [Sécurité](SECURITE.md) et [exception graphique des cartes gratuites](CAHIER_REATSU_TCG.md).
- Historique à consulter pour le contexte uniquement — [rapport du 24 novembre](archive/RAPPORT_NUIT.md) et [ancienne procédure R2](archive/PROMPT_R2_CHATGPT.md). Pour le suivi courant, voir [ETAT](ETAT.md).
