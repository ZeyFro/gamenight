# État d'avancement : seule source de vérité

> Mis à jour le 29/11/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 98 / 181 (hors 🚫 5) · 🟡 14 · ❌ 0 · ⬜ 69**

**« 100 % » (décision de Maxime du 29/11)** = tous les éléments restants du cahier en ✅ (les lignes 🚫 sont « Hors cahier : après le serveur maison »).

## Règle commune à tous les agents (Claude Code, Codex, ChatGPT, IA locales)
1. Lire ce fichier avant toute action.
2. Ne jamais refaire une ligne ✅.
3. Ne passer une ligne en ✅ que si le résultat attendu de [PROCEDURES_PREUVES.md](PROCEDURES_PREUVES.md) est observé en entier, avec date, compte et preuve.
4. Finir CHAQUE session par la mise à jour de ce fichier. Un agent sans accès en écriture termine par un « BLOC ETAT » : les lignes prêtes à coller, que ChatGPT pousse telles quelles.
5. Toute nouvelle découverte (bug, constat) = nouvelle ligne.

**Statuts** : ✅ vert · 🟡 partiel · ❌ KO · ⬜ non testé · 🚫 retiré.

**Notes de lecture**
- Les 20 lignes vertes au 29/11 communiquées par Maxime (C001, C007, C021, C030, C031, C035, C036, C037, C038, C039, C040, C044, C076, C077, C081, C084, C090, C091, C104, C128) sont ✅ ; C059, C078 et C020 sont 🟡 (vote ZeyFro attendu). Les autres statuts sont repris de [CAHIER_FINAL.md](CAHIER_FINAL.md) : « ✅ Fait » → ✅, « Partiel » → 🟡, tout le reste → ⬜ (preuve automatisée prête mais contrôle réel restant = ⬜).
- La colonne Source indique « RECETTE_61 » quand l'ID est cité dans les groupes A, B ou C de [RECETTE_61_LIGNES.md](RECETTE_61_LIGNES.md) (63 identifiants cités pour 61 lignes annoncées : deux sont des renvois, à corriger).
- Date, agent et compte sont « — » tant que la source ne les donne pas : ne jamais les inventer.

## Hors cahier : après le serveur maison (🚫)
VIP payant (C103), IA du bot (C096, C097, C098), bot permanent : détection d'activité Discord et du vocal (C101). Restent DANS le cahier : traduction (C095) et import automatique des rangs par API officielles gratuites (C102). Boosters Nitro : +10 % d'XP en plus du cosmétique (le futur VIP devra rester au-dessus).

## Tableau

| ID | Élément | Source | Statut | Date (Paris) | Agent | Compte | Preuve | Reste |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| C001 | Budget gratuit : fonctions essentielles sans Nitro, boost ni service payant | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C001 (statut du cahier : Codé, allumé, non vérifié en réel) | — |
| C002 | Expérience quotidienne accessible depuis Discord (commandes, boutons, modales) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C002 (statut du cahier : ✅ Fait) | — |
| C003 | Actions GameNight → Discord sans doublon, interactions Discord → GameNight | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/notification-executor.integration.test.ts` ; contrôle SQL en Production du 25/11 : 9 group… | Procédure prête (PROCEDURES_PREUVES.md § C003), preuve à capturer par Maxime ; 30/11 : correctifs B01 (ping #soirées), B02 (une seule carte), B03 (0 vote), B05 (suppression du fil) en PR Draft, non vérifiés en réel : refaire le test avec deux comptes après déploiement | 
| C004 | Connexion non obligatoire pour Discord, obligatoire pour les fonctions avancées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C004 (statut du cahier : ✅ Fait) | — |
| C005 | Sept espaces et organisation du serveur | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C005 | Procédure prête (PROCEDURES_PREUVES.md § C005), preuve à capturer par ChatGPT + Maxime |
| C006 | Accueil immersif et parcours sans GameNight (panneau à 3 boutons) | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/tower-onboarding-panel.test.ts` ; essai réel à consigner | Tester en Production |
| C007 | Sélection de jeux et d'intérêts modernisée plutôt que dupliquée (/role) | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C007 (statut du cahier : ✅ Fait) | — |
| C008 | Grades Régulars / Irregular / Ranker / High Ranker | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/tower-ranks.integration.test.ts` (2 tests, 5 utilisateurs) ; [PREUVES_AUTOMATISEES.… | Contrôle réel restant : attribuer Irregular à un vrai membre et vérifier les quatre grades/rôles dans Discord. |
| C009 | Séparation des pouvoirs : un grade ne donne aucun droit d'administration | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C009 (statut du cahier : ✅ Fait) | — |
| C010 | Aucun nouveau rôle Discord permanent par étage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C010 (statut du cahier : ✅ Fait) | — |
| C011 | Examen distinct des rôles techniques et historiques (admins, modération, jeux, bots, équi… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C011 | Procédure prête (PROCEDURES_PREUVES.md § C011), preuve à capturer par ChatGPT + Maxime |
| C012 | Étages infinis, stockés en base, affichés par le bot | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C012 (statut du cahier : ✅ Fait) | — |
| C013 | Le compteur démarre de zéro sans effacer les profils ni les historiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C013 (statut du cahier : ✅ Fait) | — |
| C014 | Étages obtenus par défis, barème +1 / +2 / +3, pas de double attribution | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C014 (statut du cahier : ✅ Fait) | — |
| C015 | Progression permanente entre saisons, arrivants tardifs sans rattrapage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C015 (statut du cahier : ✅ Fait) | — |
| C016 | Bouton « Mon défi », 1 attribution toutes les 12 h, 48 h pour réaliser | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C016 (statut du cahier : ✅ Fait) | — |
| C017 | Défi d'équipe quotidien automatique, éligibilité et anti-abus | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve réelle DB : `docs/RECETTE_61_LIGNES.md` § « Fiches de preuve réelle — 29/11/2026 » (attributions quoti… | Attributions Neon constatées du 25 au 29/11 à 18:00 Paris (17:00:5x UTC) ; reste à vérifier le défi dans /tower avec Me… |
| C018 | Deux réussites validées par jour au plus, même sous validations simultanées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C018 (statut du cahier : ✅ Fait) | — |
| C019 | Variété des défis (gaming, créatifs, absurdes, coopération, hors jeu…) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C019 (statut du cahier : ✅ Fait) | — |
| C020 | Remplacement d'un défi si le jeu n'est pas possédé ; aucun achat obligatoire | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 | — | — | Tests verts : `lib/tower-challenge-replacement.integration.test.ts` ; essai réel à consigner | Vote ZeyFro attendu |
| C021 | Propositions de défis par les grades élevés (≥ Ranker) | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C021 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C022 | Dépôt de preuve postérieur à l'attribution, avec code de preuve et consentement de public… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C022 (statut du cahier : ✅ Fait) | — |
| C023 | Les défis qui autorisent des preuves anciennes doivent l'indiquer explicitement | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C023 (statut du cahier : ✅ Fait) | — |
| C024 | Vote 24 h, 3 votants distincts, majorité stricte, pas d'auto-vote, égalité = refus, sans… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C024 (statut du cahier : ✅ Fait) | — |
| C025 | Contestations publiques et anti-abus (votes multiples, rejeux, non autorisés, double réco… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C025 (statut du cahier : ✅ Fait) | — |
| C026 | Aucune IA ne valide une preuve | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C026 (statut du cahier : ✅ Fait) | — |
| C027 | Annonce automatique des réussites (joueur ou équipe, défi, preuve publiable, difficulté,… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C027 (statut du cahier : ✅ Fait) | — |
| C028 | Information de publication au dépôt, données personnelles non exposées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C028 (statut du cahier : ✅ Fait) | — |
| C029 | Animation : réussites marquantes, exploits insolites, distinctions humoristiques, résulta… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/community-highlights.integration.test.ts`, `lib/tower-weekly-recap.integration.test… | Contrôle réel restant : afficher un exploit réel sur `/tower/palmares` et vérifier un envoi Discord réel. |
| C030 | Découvrir, créer, rejoindre une équipe, candidater, recruter | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C030 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C031 | Fiche d'équipe : nom, présentation, capitaine, membres, jeux, objectifs, critères de recr… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C031 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C032 | Identité visuelle d'une équipe | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C032 (statut du cahier : ✅ Fait) | — |
| C033 | Forums existants (recherche de joueurs, recrutement, projets) avec tags | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C033 (statut du cahier : ✅ Fait) | — |
| C034 | Équipes conservées dans GameNight : 2 à 8 membres, équipe unique, capitaine | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C034 (statut du cahier : ✅ Fait) | — |
| C035 | Critères de recherche : jeux, plateformes, disponibilités, mode compétitif ou détente, ni… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C035 (statut du cahier : ✅ Fait) | — |
| C036 | Critères de recherche : langue, préférences communautaires, habitudes de jeu, centres d'i… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C036 (statut du cahier : ✅ Fait) | — |
| C037 | Parcours « Qui joue ce soir ? », « Je cherche une partie », recherche par jeu, profils pu… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C037 (statut du cahier : ✅ Fait) | — |
| C038 | Proposition de partenaires compatibles | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C038 (statut du cahier : ✅ Fait) | — |
| C039 | Découverte des joueurs respectant leur choix de visibilité | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C039 (statut du cahier : ✅ Fait) | — |
| C040 | Profil : jeux favoris, plateformes, niveaux, disponibilités, préférences, tier list, hist… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C040 (statut du cahier : Preuve automatisée prête, contrôle réel restant) | — |
| C041 | Soirées : création, jeux, disponibilités, inscriptions, votes, rappels, annonces, coordin… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C041 (statut du cahier : ✅ Fait) | — |
| C042 | Calendrier communautaire sans second bot | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C042 (statut du cahier : ✅ Fait) | — |
| C043 | Tournois : inscriptions, règles, participants, résultats, annonces, classements | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Scénario #662 : `tournament-c043.integration.test.ts`, organisateur et inscrits, création, inscriptions, résu… | Le scénario GameNight couvre inscriptions, résultats, classement et XP. Les annonces et fils Discord réels restent à vé… |
| C044 | Interfaces : « Ce soir », fiches de soirée, recherche de partie, roulette, calendrier, no… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C044 (statut du cahier : ✅ Fait) | — |
| C045 | Saisons accessibles aux arrivants tardifs | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C045 (statut du cahier : ✅ Fait) | — |
| C046 | Calendrier scolaire et saison d'été (S1 du 1er décembre au 31 mars, avril–juin, été, sept… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C046 (statut du cahier : ✅ Fait) | — |
| C047 | Classements individuel, saisonnier, permanent, historique, distinctions | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C047 (statut du cahier : ✅ Fait) | — |
| C048 | Classement d'équipes | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C048 (statut du cahier : ✅ Fait) | — |
| C049 | Réinitialisation saisonnière, étages conservés, historique, pas de salon par saison | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C049 (statut du cahier : ✅ Fait) | — |
| C050 | Récompenses : badges, titres, grades cosmétiques, distinctions de saison, Hall of Fame, p… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée partielle : `lib/tower-season-awards.integration.test.ts`, `lib/profile-customization.inte… | Hall of Fame permanent et podium figé ([#658](https://github.com/ZeyFro/gamenight/pull/658)) ; annonce sur approbation… |
| C051 | Aucun droit d'administration par récompense ; aucun cadeau payant sans budget | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C051 (statut du cahier : ✅ Fait) | — |
| C052 | Le Sommet : classements, Hall of Fame, Rankers, défis entre équipes, distinctions, exploi… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture après allumage | Tester en Production |
| C053 | Salons vocaux : groupes de jeu, équipes, événements, vocaux temporaires | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C053 | Procédure prête (PROCEDURES_PREUVES.md § C053), preuve à capturer par ChatGPT + Maxime |
| C054 | Permissions cohérentes, administrateurs vérifiés, salons privés protégés | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C054 (statut du cahier : ✅ Fait) | — |
| C055 | Journalisation des opérations sensibles | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C055 (statut du cahier : ✅ Fait) | — |
| C056 | Rôles de prestige séparés des rôles techniques ; permissions sensibles vérifiées avant ap… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Vérification du 25/11 avec !!ZeyFro : Administrateur désactivé sur les quatre grades. Lecture réelle du 27/11… | Retrait des trois permissions vocales de High Ranker en cours par ChatGPT (accord de Maxime du 28/11), puis revérificat… |
| C057 | Confidentialité des preuves, tickets et journaux de modération | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/moderation-confidentiality.integration.test.ts` (auteur, témoin, staff, autre commu… | Contrôle réel restant : avec M2, vérifier qu’il ne voit ni la preuve privée, ni le ticket, ni le journal de modération. |
| C058 | Anti-abus : récompenses multiples, votes frauduleux, validations doubles, participation a… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C058 (statut du cahier : ✅ Fait) | — |
| C059 | Bot : commandes, boutons, menus, défis, preuves, votes, progression, événements, notifica… | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 | — | — | Réponses Discord observées le 25/11 ; procédure : PROCEDURES_PREUVES.md § C059 | Vote ZeyFro attendu |
| C060 | Base de données : membres, équipes, défis, attributions, preuves, votes, récompenses, éta… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C060 (statut du cahier : ✅ Fait) | — |
| C061 | Migrations : structure vérifiée, sauvegarde, tests, retour arrière, validation de la basc… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C061 (statut du cahier : ✅ Fait) | — |
| C062 | Environnements distincts, aucune donnée de production en test | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C062 (statut du cahier : ✅ Fait) | — |
| C063 | Test : limite de 12 h entre deux attributions solo | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C063 (statut du cahier : ✅ Fait) | — |
| C064 | Test : expiration des défis à 48 h | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C064 (statut du cahier : ✅ Fait) | — |
| C065 | Test : deux réussites maximum par jour | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C065 (statut du cahier : ✅ Fait) | — |
| C066 | Test : votes de 24 h | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C066 (statut du cahier : ✅ Fait) | — |
| C067 | Test : minimum de trois votants | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C067 (statut du cahier : ✅ Fait) | — |
| C068 | Test : majorité réelle | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C068 (statut du cahier : ✅ Fait) | — |
| C069 | Test : égalités et absence de quorum | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C069 (statut du cahier : ✅ Fait) | — |
| C070 | Test : contestations | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C070 (statut du cahier : ✅ Fait) | — |
| C071 | Test : récompense attribuée une seule fois | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C071 (statut du cahier : ✅ Fait) | — |
| C072 | Test : attributions simultanées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C072 (statut du cahier : ✅ Fait) | — |
| C073 | Test : permissions | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C073 (statut du cahier : ✅ Fait) | — |
| C074 | Test : isolation des communautés | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C074 (statut du cahier : ✅ Fait) | — |
| C075 | Test : bascule depuis les anciens étages | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C075 (statut du cahier : ✅ Fait) | — |
| C076 | Notifications configurables | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C076 (statut du cahier : Partiel) | — |
| C077 | Équipes : recruteurs (≤ 2), invités de tournoi, relance 48 h, expiration 7 j, 8 joueurs m… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C077 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C078 | Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours [#476] | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 | — | — | Preuve automatisée : `lib/tower-discord-votes.integration.test.ts` (2 tests C078 ajoutés), `lib/tower-challen… | Vote ZeyFro attendu |
| C079 | Validation automatique Steam, repli sur le vote, « Signaler un doute » [#484] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/tower-steam-measure.integration.test.ts` (5 tests, 3 utilisateurs, API simulée) ; [… | Contrôle réel restant : valider un défi Steam réel avec un profil public, puis vérifier le repli vote avec un profil pr… |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#480] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/session-visibility.test.ts`, `lib/session-visibility.integration.test.ts`, `lib/session-sp… | Tester en Production |
| C081 | Tournois par équipes, score confirmé par les 2 capitaines, équilibrage par niveau [#488] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C081 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C082 | /role : création automatique de rôles via la file, 1 par joueur et par semaine, alerte à… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Trois preuves réunies : demande « Deadlock » par ZeyFro le 24/11, rôle créé en base le même jour (le flag est… | Relever dans Discord les permissions du rôle de jeu « Deadlock » : si elles sont nulles, la ligne passe ✅ ; sinon retir… |
| C083 | /projet : organisateur, date de fin, fils, archivage à 7 jours [#485] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/projects.integration.test.ts` (deux candidats, décision, isolation, clôture, archiv… | Contrôle réel restant : créer un projet réel, vérifier les deux fils Discord, la clôture puis l’archivage à J+7. |
| C084 | « Jouer maintenant » (Rejoindre / Intéressé, 2 h) et rivalités d'équipes [#487] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C084 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C085 | Notifications : MP ciblés, pings de rôle opt-in, centre in-app, jamais @everyone [#474] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/notification-kinds.test.ts` (MP seulement personnel, échec fermé), `lib/notification-polic… | Allumer `NOTIFICATION_EXECUTOR_ENABLED`, puis avec deux comptes consentants : déclencher un MP ciblé, un message de fil… ; 30/11 : correctifs B01 (ping #soirées), B02 (une seule carte), B03 (0 vote), B05 (suppression du fil) en PR Draft, non vérifiés en réel : refaire le test avec deux comptes après déploiement | 
| C086 | Console : scope OAuth connections, identifiants préremplis, plateformes, crossplay [#481] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/discord-connections.test.ts`, `lib/game-platforms.test.ts` ; essai réel à consigner | Allumer les deux flags, puis avec un compte Discord consentant : terminer le scope OAuth `connections`, vérifier les id… |
| C087 | Niveau par jeu et matchmaking (Débutant / Intermédiaire / Confirmé / Compétitif) [#468, #… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Scénario PostgreSQL multi-utilisateurs #654 : `game-levels-matchmaking.integration.test.ts` (4 utilisateurs),… | Le scénario multi-utilisateurs couvre le niveau par jeu et le matchmaking ; restent le formulaire réel d’annonce et le… |
| C088 | Signalement contextuel : ticket privé staff, aucune sanction automatique [#478] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/discord-report-command.integration.test.ts` (deux reporters, deux tickets staff, au… | Contrôle réel restant : deux membres signalent le même message et chacun obtient un ticket staff privé, sans sanction. |
| C089 | Boosters : rôle « Soutien de la Tour », mur des soutiens, salons boosters, retrait automa… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/booster-support.test.ts` ; essai réel à consigner | Tester avec un vrai booster : rôle « Soutien de la Tour », mur, salons, retrait automatique |
| C090 | Personnalisation du profil (couleurs, thèmes, cadres, effets, vitrine, entitlement sans p… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C090 (statut du cahier : ✅ Fait) | — |
| C091 | Tableau de bord staff v2 en lecture seule [#486] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C091 (statut du cahier : ✅ Fait) | — |
| C092 | Tous les interrupteurs sont OFF par défaut | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C092 (statut du cahier : ✅ Fait) | — |
| C093 | Les écritures Discord passent par la file et l'executor, jamais en direct | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | PR #613 : garde de non-contournement des imports Discord ; livraisons SENT dans Neon ; journal Vercel d'une n… | Procédure prête (PROCEDURES_PREUVES.md § C093), preuve à capturer par ChatGPT + Maxime |
| C094 | Aucune IA ne valide une preuve ; récompenses cosmétiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C094 (statut du cahier : ✅ Fait) | — |
| C095 | Internationalisation (étapes à 10 000 puis 50 000 membres actifs) | CAHIER_FINAL | ⬜ | — | — | — | — | À coder : i18n complète français + anglais (tâche 4b) |
| C096 | Concierge IA | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C097 | IA pour les contenus | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C098 | Validation IA des preuves | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C099 | Discord Activities | CAHIER_FINAL | ⬜ | — | — | — | — | Rien avant le lancement |
| C100 | Améliorations visuelles Discord (tags, bannières, styles avancés) | CAHIER_FINAL | ⬜ | — | — | — | — | Rien avant le lancement |
| C101 | Bot gateway permanent (activité Discord, temps en vocal, « 3 membres jouent à X ») | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C102 | Rangs importés via API officielles (Riot, Hypixel) | CAHIER_FINAL | ⬜ | — | — | — | — | À coder : import des rangs par API officielles gratuites (tâche 4c) |
| C103 | VIP payant cosmétique et confort | CAHIER_FINAL | 🚫 | — | — | — | — | Hors cahier : après le serveur maison (décision du 29/11) |
| C128 | Potes = amis GameNight : demande d’ami à accepter, recherche par pseudo, non-ami : voit s… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C128 (statut du cahier : ✅ Fait) | — |
| C104 | Vision : parcours complet du joueur (découvrir, partenaires, soirées, équipes, Tour, défi… | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C104 (statut du cahier : Sans code (action humaine ou Discord)) | — |
| C105 | Multigaming : aucun jeu imposé | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C105 (statut du cahier : ✅ Fait) | — |
| C106 | Lancement prioritairement francophone | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C106 (statut du cahier : ✅ Fait) | — |
| C107 | Ne pas annoncer le lancement comme terminé avant validation | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C107 (statut du cahier : ✅ Fait) | — |
| C108 | Principes d'organisation (noms, emojis, mobile, pas de salons vides, fils et panneaux) | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C109 | Règlement et validation d'accès : vérifier le rôle Régulars, tester comme un vrai nouveau… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C110 | Onboarding natif Discord (option) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C110 (statut du cahier : ✅ Fait) | — |
| C111 | Direction artistique (Tower of God, science-fiction, holographique, humour) | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C112 | Éléments visuels à harmoniser (icône, bannière, cartes, classements, annonces) | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C113 | Ton communautaire (convivial, bienveillant, sans humiliation) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C113 (statut du cahier : ✅ Fait) | — |
| C114 | Suppression des 134 rôles Étage | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C114 (statut du cahier : ✅ Fait) | — |
| C115 | Pas de deux sources concurrentes (arrêt de l'attribution d'étages d'Atlas) | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C116 | Les défis encouragent découverte, coopération, créativité, humour | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C116 (statut du cahier : ✅ Fait) | — |
| C117 | Réutiliser et améliorer avant de remplacer | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C117 (statut du cahier : ✅ Fait) | — |
| C118 | YAGPDB : préserver et moderniser la validation et la sélection de rôles | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C119 | Atlas : préparer le remplacement de l'attribution des étages | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C119 (statut du cahier : ✅ Fait) | — |
| C120 | Ticket Tool : réparer et réutiliser le panneau d'assistance | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C121 | Appy : conserver son rôle dans les candidatures | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C122 | Modération : auditer avant de choisir les mécanismes | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C122 (statut du cahier : ✅ Fait) | — |
| C123 | Protection anti-raid, anti-spam serveur et contrôle des bots et applications | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C124 | Pas de système parallèle de profils, équipes ou progression | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C124 (statut du cahier : ✅ Fait) | — |
| C125 | Exigences générales (testable, documenté, vérifiable, mobile, sans effet sur les autres c… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| C126 | Vérification sur le résultat réel (code ≠ fonction active, déploiement ≠ commande Discord) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C126 (statut du cahier : ✅ Fait) | — |
| C127 | Développement communautaire (soirées hebdomadaires, créateurs, partenariats, réseaux soci… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Capture datée (procédure : PLAN_TESTS.md) | Rendre vérifiable (procédure de capture) |
| D01 | Console : scope OAuth `connections` demandé seulement avec consentement explicite, facult… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/discord-connections.test.ts`, `auth.connections.test.ts` ; capture en Production ; procédu… | Procédure prête (PROCEDURES_PREUVES.md § D01), preuve à capturer par Maxime |
| D02 | Console : plateformes et identifiants préremplis depuis Discord, modifiables | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D02 (statut du cahier : ✅ Fait) | — |
| D03 | Console : ajout rapide de jeux par plateforme et « populaires sur ta plateforme » | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D03 (statut du cahier : ✅ Fait) | — |
| D04 | Console : champ crossplay sur la fiche jeu | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D04 (statut du cahier : ✅ Fait) | — |
| D05 | Défis : jamais de défi impossible sur les plateformes du joueur ; photo d'écran TV avec c… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D05 (statut du cahier : ✅ Fait) | — |
| D06 | Validation automatique : défis mesurables Steam validés par cron, profil privé = repli su… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D06 (statut du cahier : ✅ Fait) | — |
| D07 | Validation automatique : bouton « Signaler un doute » (membres éligibles) bascule en vote | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D07 (statut du cahier : ✅ Fait) | — |
| D08 | Notifications : MP uniquement pour ce qui vise personnellement le joueur | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D08 (statut du cahier : ✅ Fait) | — |
| D09 | Notifications : pings de rôle de jeu en opt-in + centre de notifications dans l'app, jama… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/session-game-ping.integration.test.ts`, `lib/notification-kinds.test.ts`, `lib/notificatio… | Tester en Production : soirée publique d’un seul jeu, rôle mentionné, créateur jamais mentionné ; `NOTIFICATION_CENTER_… ; 30/11 : correctifs B01 (ping #soirées), B02 (une seule carte), B03 (0 vote), B05 (suppression du fil) en PR Draft, non vérifiés en réel : refaire le test avec deux comptes après déploiement | 
| D10 | Notifications : annonces publiques seulement pour les moments marquants | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D10 (statut du cahier : ✅ Fait) | — |
| D11 | Niveau par jeu : niveau déclaratif Débutant/Intermédiaire/Confirmé/Compétitif utilisé par… | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D11 (statut du cahier : ✅ Fait) | — |
| D12 | Niveau par jeu : interface prête pour un rang importé (source DECLARED\/IMPORTED) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D12 (statut du cahier : ✅ Fait) | — |
| D13 | Groupes : 1 équipe principale ; projets et soirées illimités ; invité de tournoi d'une au… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D13 (statut du cahier : ✅ Fait) | — |
| D14 | Modération : commande « Signaler » → ticket privé staff, aucune sanction automatique, jou… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/discord-report-command.integration.test.ts` (contexte complet, aucune colonne de sa… | Contrôle réel restant : signaler un message réel, vérifier le journal complet (salon, auteur, signaleur) et l’absence d… |
| D15 | Boosters : rôle « Soutien de la Tour » sans permission, badge, mur des soutiens, salons r… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/booster-support.test.ts` ; capture en Production ; procédure : PROCEDURES_PREUVES.md § D15 | Procédure prête (PROCEDURES_PREUVES.md § D15), preuve à capturer par Maxime |
| D16 | V2 : bot gateway permanent et rangs importés (documentation seulement) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D16 (statut du cahier : ✅ Fait) | — |
| D17 | Plus tard : VIP payant cosmétique ; champ d'entitlement sans aucun paiement implémenté | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D17 (statut du cahier : ✅ Fait) | — |
| D18 | Rappel : suppression des 134 rôles Étage avant la création automatique de rôles (action m… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D18 (statut du cahier : ✅ Fait) | — |
| D19 | Principe : tous les interrupteurs OFF par défaut, écritures Discord par la file et l'exec… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D19 (statut du cahier : ✅ Fait) | — |
| D20 | Principe : aucune IA ne valide une preuve ; récompenses cosmétiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D20 (statut du cahier : ✅ Fait) | — |
| A01 | Lien d'invitation Disboard vers #moderator-only, inconnus qui arrivent | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Discord → ChatGPT) |
| A02 | #bienvenue vide pour Régulars, messages Koya de départ | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Discord → ChatGPT) |
| A03 | Deux niveaux contradictoires (« Niveau 4 » / « Niveau d'XP 1 », 92 % / 15 %) : un seul « Niveau d'XP » | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A04 | Saisons contradictoires (accueil « Saison 2 » / Tower « S3 · 2026 ») : aligner sur la saison Tower (S1 déc–mars) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A05 | Admin → Messages Discord : « tout le monde peut gérer cette liste » → réservé aux admins, test d'autorisation | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A06 | Textes #annonces et #guide-de-la-tour « en préparation » | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Discord → ChatGPT) |
| A07 | Icône du serveur cassée dans l'en-tête | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A08 | Statistiques incohérentes (18 soirées/5 actifs puis 0/0 ; 8, 9 ou 10 membres) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A09 | Titres de niveau (1-4 « Recrue », 5 « Noob ») | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A10 | Message YAGPDB en anglais dans #règlement | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Discord → ChatGPT) |
| A11 | TempVoice non fonctionnel, catégories en anglais et en double | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Discord → ChatGPT) |
| A12 | /notifications en 404 | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A13 | Création de soirée : tout le monde coché par défaut, jargon (« Deadline de vote », « session », « rappel custom », {pote} {jeu} {heure}) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A14 | Aucun salon indiqué pour le bot dans /aide | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A15 | « Guide » flottant, « Se déconnecter » en bas de l'accueil | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A16 | Anglicismes (streak, wishlist, Tierlist, IGDB, « Animations activées », « À vérifier 108 ») | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A17 | Poubelle sur chaque jaquette de la Bibliothèque (confirmation obligatoire) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A18 | Pseudo insultant visible au classement (filtre de pseudos + signalement) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A19 | Onglets admin qui débordent sur mobile | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A20 | Titre « Ce soir, on joue à quoi ? » dupliqué | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| S01 | Autorisation de chaque route API et page admin (non-admin = 404/403) | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S02 | IDOR : soirées, équipes, profils masqués, exports | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S03 | Signature des interactions Discord | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S04 | OAuth : state, scopes, refus | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S05 | Limites de débit | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S06 | CSP et en-têtes de sécurité | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S07 | Secrets dans le dépôt et l'historique (gitleaks) | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S08 | npm audit + Dependabot | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S09 | Requêtes SQL brutes (injection) | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S10 | Suppression et export de compte : données réellement effacées | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S11 | Contenus utilisateurs : XSS, liens, pseudos | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| S12 | Crons publics protégés par secret | SECURITE | ⬜ | — | — | — | — | Tester, consigner la preuve dans docs/SECURITE.md, corriger tout constat élevé ou critique (PR séparée) |
| A21 | Défi expiré affiché « À réaliser » sur /tower | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | Corrigé et fusionné (PR #666) ; à constater en réel avec Melah |
| A22 | Preuve Tower : 400 nu sur lien invalide | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | Corrigé dans la PR #668 (CI verte, à fusionner) ; à constater en réel dans Discord |
| A23 | Cron tower-steam-autovalidate : « Transaction not found » | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | Corrigé et fusionné (PR #663) ; à constater au prochain passage du cron |
| A24 | Violation CSP « eval » (Zod) qui fige /bibliotheque, /, /sessions, /sessions/new | CONSTAT_20261129 | 🟡 | 29/11/2026 | — | — | — | PR Codex #669 ouverte, relecture et fusion à faire |
| A25 | Fils Discord orphelins après suppression d'une soirée (cmx2a0kh, cmx29yr0, cmx29wxd, cmx0z0ll) | CONSTAT_20261129 | ⬜ | 29/11/2026 | — | — | — | Corriger la suppression, vérifier DISCORD_THREAD_CLEANUP_MODE, script de nettoyage si besoin |
| A26 | Libellé « Visibilité : Publique » : une soirée sans jeu n'est pas annoncée | CONSTAT_20261129 | ⬜ | 29/11/2026 | — | — | — | L'indiquer dans le formulaire et dans PROCEDURES_PREUVES.md (C003) |
