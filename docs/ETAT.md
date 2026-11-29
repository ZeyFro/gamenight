# État d'avancement : seule source de vérité

> Mis à jour le 29/11/2026. **Ce fichier remplace tout autre relevé d'avancement.** Les statuts de [CAHIER_FINAL.md](CAHIER_FINAL.md) décrivent les exigences ; ici, une ligne = un élément, son statut réel et sa preuve.

<!-- Ne pas modifier la ligne ci-dessous à la main : `npm run etat:compteur` la recalcule, et le test `src/lib/etat-compteur.test.ts` échoue si elle est fausse. -->
**Compteurs : ✅ 102 / 181 (hors 🚫 5) · 🟡 18 · ❌ 3 · ⬜ 58**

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
| C003 | Actions GameNight → Discord sans doublon, interactions Discord → GameNight | CAHIER_FINAL + RECETTE_61 | ❌ | 30/11/2026 00:00 | Claude testeur (bloc transmis par Maxime) | ZeyFro | Soirée publique Prévue avec Deadlock retenu : aucune annonce #soirées (B01) ; carte Soirée validée en double (B02) ; 0 vote = annulation (B03). Édition heure et suppression des fils avec la soirée OK | MP, mention du rôle du jeu ; correctif B01 de Claude A ; #671 non fusionnée |
| C004 | Connexion non obligatoire pour Discord, obligatoire pour les fonctions avancées | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne C004 (statut du cahier : ✅ Fait) | — |
| C005 | Sept espaces et organisation du serveur | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Capture Discord datée ; procédure : PROCEDURES_PREUVES.md § C005 | Procédure prête (PROCEDURES_PREUVES.md § C005), preuve à capturer par ChatGPT + Maxime |
| C006 | Accueil immersif et parcours sans GameNight (panneau à 3 boutons) | CAHIER_FINAL + RECETTE_61 | ⬜ | 30/11/2026 00:10 | Claude testeur (bloc transmis par Maxime) | — | Fenêtre Bienvenue dans la partie ! du site ; #640 déjà fusionnée 5e58f299 le 29/11 13:54 Paris | Tester avec Melah sur ordinateur et en vue mobile |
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
| C020 | Remplacement d'un défi si le jeu n'est pas possédé ; aucun achat obligatoire | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 23:50 | Claude testeur (bloc transmis par Maxime) | ZeyFro et Melah | /tower defi et /tower progression OK : Melah 29/11 22:36, ZeyFro 29/11 23:50 | — |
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
| C059 | Bot : commandes, boutons, menus, défis, preuves, votes, progression, événements, notifica… | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 23:49 | Claude testeur (bloc transmis par Maxime) | ZeyFro | Vote : compteur édité dans le même message, sans doublon, fil créé ; 2e clic « Ton vote est enregistré », compteur 1 | Résultat à la clôture le 30/11 à 22:36 |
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
| C078 | Votes de preuves dans Discord : boutons ✅/❌, fil par preuve, votants ≥ 3 jours [#476] | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 23:50 | Claude testeur (bloc transmis par Maxime) | ZeyFro | Remplacer non observé : aucun défi n’exige un jeu précis | Défi [TEST] avec jeu requis (B06), après procédure de Claude A |
| C079 | Validation automatique Steam, repli sur le vote, « Signaler un doute » [#484] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/tower-steam-measure.integration.test.ts` (5 tests, 3 utilisateurs, API simulée) ; [… | Contrôle réel restant : valider un défi Steam réel avec un profil public, puis vérifier le repli vote avec un profil pr… |
| C080 | Soirées publique / candidature / privée, liste d'attente, espace temporaire [#480] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/session-visibility.test.ts`, `lib/session-visibility.integration.test.ts`, `lib/session-sp… | Tester en Production |
| C081 | Tournois par équipes, score confirmé par les 2 capitaines, équilibrage par niveau [#488] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C081 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C082 | /role : création automatique de rôles via la file, 1 par joueur et par semaine, alerte à… | CAHIER_FINAL + RECETTE_61 | 🟡 | — | — | — | Trois preuves réunies : demande « Deadlock » par ZeyFro le 24/11, rôle créé en base le même jour (le flag est… | Relever dans Discord les permissions du rôle de jeu « Deadlock » : si elles sont nulles, la ligne passe ✅ ; sinon retir… |
| C083 | /projet : organisateur, date de fin, fils, archivage à 7 jours [#485] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/projects.integration.test.ts` (deux candidats, décision, isolation, clôture, archiv… | Contrôle réel restant : créer un projet réel, vérifier les deux fils Discord, la clôture puis l’archivage à J+7. |
| C084 | « Jouer maintenant » (Rejoindre / Intéressé, 2 h) et rivalités d'équipes [#487] | CAHIER_FINAL + RECETTE_61 | ✅ | 29/11/2026 (ou antérieur) | — | — | CAHIER_FINAL.md ligne C084 (statut du cahier : ✅ Fait (preuve automatisée multi-utilisateurs, décision du…) | — |
| C085 | Notifications : MP ciblés, pings de rôle opt-in, centre in-app, jamais @everyone [#474] | CAHIER_FINAL + RECETTE_61 | ❌ | 30/11/2026 00:00 | Claude testeur (bloc transmis par Maxime) | ZeyFro | Même essai C003 : annonce absente avec Deadlock retenu, carte validée doublée, clôture sans vote annulée ; édition heure et nettoyage après suppression OK | MP, mention du rôle du jeu ; B01/B02/B03 |
| C086 | Console : scope OAuth connections, identifiants préremplis, plateformes, crossplay [#481] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Tests verts : `lib/discord-connections.test.ts`, `lib/game-platforms.test.ts` ; essai réel à consigner | Allumer les deux flags, puis avec un compte Discord consentant : terminer le scope OAuth `connections`, vérifier les id… |
| C087 | Niveau par jeu et matchmaking (Débutant / Intermédiaire / Confirmé / Compétitif) [#468, #… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Scénario PostgreSQL multi-utilisateurs #654 : `game-levels-matchmaking.integration.test.ts` (4 utilisateurs),… | Le scénario multi-utilisateurs couvre le niveau par jeu et le matchmaking ; restent le formulaire réel d’annonce et le… |
| C088 | Signalement contextuel : ticket privé staff, aucune sanction automatique [#478] | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/discord-report-command.integration.test.ts` (deux reporters, deux tickets staff, au… | Contrôle réel restant : deux membres signalent le même message et chacun obtient un ticket staff privé, sans sanction. |
| C089 | Boosters : rôle « Soutien de la Tour », mur des soutiens, salons boosters, retrait automa… | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 23:53 | Claude testeur (bloc transmis par Maxime) | ZeyFro | /boost OK, booster depuis 28/11, rôle Soutien de la Tour et salons présents | Rôle porté, badge/cadre du site, Mur des soutiens et +10 % XP (B07) |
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
| D09 | Notifications : pings de rôle de jeu en opt-in + centre de notifications dans l'app, jama… | CAHIER_FINAL + RECETTE_61 | ❌ | 30/11/2026 00:00 | Claude testeur (bloc transmis par Maxime) | ZeyFro | Même essai C003 : annonce absente avec Deadlock retenu, carte validée doublée, clôture sans vote annulée ; édition heure et nettoyage après suppression OK | MP, mention du rôle du jeu ; B01/B02/B03 |
| D10 | Notifications : annonces publiques seulement pour les moments marquants | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D10 (statut du cahier : ✅ Fait) | — |
| D11 | Niveau par jeu : niveau déclaratif Débutant/Intermédiaire/Confirmé/Compétitif utilisé par… | CAHIER_FINAL + RECETTE_61 | ✅ | — | — | — | CAHIER_FINAL.md ligne D11 (statut du cahier : ✅ Fait) | — |
| D12 | Niveau par jeu : interface prête pour un rang importé (source DECLARED\/IMPORTED) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D12 (statut du cahier : ✅ Fait) | — |
| D13 | Groupes : 1 équipe principale ; projets et soirées illimités ; invité de tournoi d'une au… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D13 (statut du cahier : ✅ Fait) | — |
| D14 | Modération : commande « Signaler » → ticket privé staff, aucune sanction automatique, jou… | CAHIER_FINAL + RECETTE_61 | ⬜ | — | — | — | Preuve automatisée : `lib/discord-report-command.integration.test.ts` (contexte complet, aucune colonne de sa… | Contrôle réel restant : signaler un message réel, vérifier le journal complet (salon, auteur, signaleur) et l’absence d… |
| D15 | Boosters : rôle « Soutien de la Tour » sans permission, badge, mur des soutiens, salons r… | CAHIER_FINAL + RECETTE_61 | 🟡 | 29/11/2026 23:53 | Claude testeur (bloc transmis par Maxime) | ZeyFro | /boost OK, booster depuis 28/11, rôle Soutien de la Tour et salons présents | Rôle porté, badge/cadre du site, Mur des soutiens et +10 % XP (B07) |
| D16 | V2 : bot gateway permanent et rangs importés (documentation seulement) | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D16 (statut du cahier : ✅ Fait) | — |
| D17 | Plus tard : VIP payant cosmétique ; champ d'entitlement sans aucun paiement implémenté | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D17 (statut du cahier : ✅ Fait) | — |
| D18 | Rappel : suppression des 134 rôles Étage avant la création automatique de rôles (action m… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D18 (statut du cahier : ✅ Fait) | — |
| D19 | Principe : tous les interrupteurs OFF par défaut, écritures Discord par la file et l'exec… | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D19 (statut du cahier : ✅ Fait) | — |
| D20 | Principe : aucune IA ne valide une preuve ; récompenses cosmétiques | CAHIER_FINAL | ✅ | — | — | — | CAHIER_FINAL.md ligne D20 (statut du cahier : ✅ Fait) | — |
| A01 | Lien d'invitation Disboard vers #moderator-only, inconnus qui arrivent | AUDIT_VISUEL_20261123 | ✅ | 30/11/2026 00:05 | ChatGPT opérateur | ZeyFro | Trois invitations staff révoquées (moderator-only et sanction). Disboard confirme invitation enregistrée pour bienvenue après autorisations Voir/Créer invitation sur ce seul salon. Lien du site réorienté vers bienvenue | Contrôler le prochain déploiement pour le lien du site |
| A02 | #bienvenue vide pour Régulars, messages Koya de départ | AUDIT_VISUEL_20261123 | 🟡 | 30/11/2026 00:01 | ChatGPT opérateur | ZeyFro | Régulars : Voir le salon et Voir les anciens messages autorisés explicitement dans bienvenue ; envoi refusé (accueil) | Déplacer les messages de départ Koya hors de bienvenue |
| A03 | Deux niveaux contradictoires (« Niveau 4 » / « Niveau d'XP 1 », 92 % / 15 %) : un seul « Niveau d'XP » | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A04 | Saisons contradictoires (accueil « Saison 2 » / Tower « S3 · 2026 ») : aligner sur la saison Tower (S1 déc–mars) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A05 | Admin → Messages Discord : « tout le monde peut gérer cette liste » → réservé aux admins, test d'autorisation | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A06 | Textes #annonces et #guide-de-la-tour « en préparation » | AUDIT_VISUEL_20261123 | ✅ | 30/11/2026 00:00 | ChatGPT opérateur | ZeyFro | Annonces et guide-de-la-tour chargés depuis leur début : phrase équipes et ascension en préparation absente. Aucun autre texte modifié | — |
| A07 | Icône du serveur cassée dans l'en-tête | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A08 | Statistiques incohérentes (18 soirées/5 actifs puis 0/0 ; 8, 9 ou 10 membres) | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A09 | Titres de niveau (1-4 « Recrue », 5 « Noob ») | AUDIT_VISUEL_20261123 | ⬜ | — | — | — | — | Vérifier dans le code si le constat est encore présent, corriger, consigner la preuve (Code) |
| A10 | Message YAGPDB en anglais dans #règlement | AUDIT_VISUEL_20261123 | ✅ | 29/11/2026 23:57 | ChatGPT opérateur | ZeyFro | Règlement chargé depuis le début : deux messages officiels et aucun message anglais YAGPDB ; aucune suppression nécessaire | — |
| A11 | TempVoice non fonctionnel, catégories en anglais et en double | AUDIT_VISUEL_20261123 | 🟡 | 30/11/2026 00:10 | ChatGPT opérateur | ZeyFro | TempVoice installé sans Administrateur (permissions 286280720). Créateur ➕・Créer un salon, catégorie 🎙️・SALONS TEMPORAIRES. Test muet : vocal créé, déplacement automatique, Voix connectée, départ puis disparition du vocal | Nom automatique des futurs vocaux encore anglais ; contrôler/supprimer uniquement les doublons identifiés |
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
| A25 | Fils Discord orphelins après suppression d'une soirée (cmx2a0kh, cmx29yr0, cmx29wxd, cmx0z0ll) | CONSTAT_20261129 | 🟡 | 30/11/2026 00:12 | ChatGPT opérateur | ZeyFro | Six fils ciblés supprimés après correspondance SQL/nom UI : cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll, cmwuswnq ; aucun des six ne reste dans la liste. Nouvelle SessionDiscordSpace 1576678020738191410 de cmwuswnq préservée | Correctif de cause racine 2c à fournir/valider par Claude A ; aucune écriture SQL |
| A26 | Libellé « Visibilité : Publique » : une soirée sans jeu n'est pas annoncée | CONSTAT_20261129 | ⬜ | 30/11/2026 00:12 | ChatGPT opérateur | — | #671 expressément non fusionnée par décision de Maxime du 30/11 : absence d’annonce observée aussi avec jeu | Attendre le correctif B01 de Claude A avant de conclure sur le libellé |

## Journal opérateur du 30 novembre 2026

### SELECT demandés — exécutés le 30/11 vers 00:04 Paris

Transaction Production explicitement READ ONLY ; résultats complets ci-dessous, sans mutation. Doublons = groupes de lignes SEND, pas preuve automatique de messages visibles en double.

#### Requête 1

```json
[
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt2lnjzy0000l9043g7ni33a",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt6v5v8g0000jp04ei3edw8o",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfer0005js04p99tp9ok",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmv0ulk400001ld067kerxljp:creator-member",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmw9mozms0000l808ae9ds4v4",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmv0ptnl00001k206n5b2pcgx:invite:cmv0pu2sq0014k206s28cvmoh",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmx0z28b2000ilh089mixnr0x:member:cmw9mozms0000l808ae9ds4v4",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfk20007js040lrfdsaz",
    "count": "3"
  },
  {
    "targetSlot": "553922938101825536:ADMIN:cmwuswnqz0001jt07suzos0ly:session-space-provision",
    "count": "16"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmv56g6rp0001la067cq7jnnz:member:cmt3j06650000l404d080mthp",
    "count": "2"
  },
  {
    "targetSlot": "default-guild:SESSION:cmue1hf440001js04mss9bayg:invite:cmue1hfpc0009js04kn7l2y05",
    "count": "3"
  },
  {
    "targetSlot": "default-guild:TOURNAMENT:cmuplf3rv0003jj04wudwdfl1:member:cmt2lnjzy0000l9043g7ni33a",
    "count": "2"
  }
]
```

#### Requête 2

```json
[
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "PENDING",
    "count": "2"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SENT",
    "count": "716"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "FAILED",
    "count": "145"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SKIPPED",
    "count": "20"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SENT",
    "count": "98"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "FAILED",
    "count": "5"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SKIPPED",
    "count": "11"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "SEND",
    "status": "SENT",
    "count": "359"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "SEND",
    "status": "FAILED",
    "count": "72"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SENT",
    "count": "307"
  },
  {
    "channel": "DISCORD_DM",
    "transport": "BOT",
    "operation": "EDIT",
    "status": "SKIPPED",
    "count": "60"
  }
]
```

#### Requête 3

```json
[
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread-delete"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmw9mozms0000l808ae9ds4v4"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread-invite"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:member:cmt2lnjzy0000l9043g7ni33a"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:TOURNAMENT:cmx2atot60001lb07yev58xk8:thread"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmx29wxda0001lb082rb9cwh0:invite:cmx29wxdi0002lb08lrugo0xh"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:dm:reminder:1440:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:dm:announce:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_CHANNEL",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:SESSION:cmwuswnqz0001jt07suzos0ly:invite:cmwuswnr80002jt078d57pf6d"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2lnjzy0000l9043g7ni33a"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmuztq9hn0000l006rqm4krqa"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2yt82j0000la04wae2jjbn"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt44wh6n0000jz04ci07v3sg"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmt2y1bhx0000l6042m8oxmnk"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwtb7a330001l707zzcfnf8l:invite:cmw22bx9m0000ju08p89b2yp3"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmwkgrjy80000jn08ntly32wu"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmt6v5v8g0000jp04ei3edw8o"
  },
  {
    "channel": "DISCORD_DM",
    "operation": "SEND",
    "status": "FAILED",
    "targetSlot": "default-guild:INSTANT_SESSION:cmwl2hy6i0001jp08c770ojej:invite:cmt44wh6n0000jz04ci07v3sg"
  }
]
```

## Opérations réellement effectuées

| PR | État / SHA | Heure Paris | Migrations | Production / fumée |
| --- | --- | --- | --- | --- |
| [#669](https://github.com/ZeyFro/gamenight/pull/669) CSP Zod | Fusion opérateur `237237cb` | 29/11 23:48:28 | Aucun SQL modifié, aucun run attendu | READY, puis fumée ZeyFro accueil/Tower/bibliothèque réussie |
| [#668](https://github.com/ZeyFro/gamenight/pull/668) lien de preuve | Main intégrée dans la branche, CI intégralement verte, fusion `9337041d` | 29/11 23:54:15 | Aucun SQL modifié, aucun run attendu | READY sur `9337041d`, mêmes trois pages chargées |

Redéploiement groupé : `dpl_BcgAeoHy63rUigMGhRRNQpctaWPd`, READY sur `9337041d`. Aucun runtime error remonté par le connecteur sur les quinze dernières minutes au relevé. Ce contrôle ne garantit pas l’absence future de 500. Aucun test de dépôt répété : contrôles GitHub des têtes réellement fusionnées vérifiés. Aucun contournement des protections, aucune relance CI nécessaire.

### PR déjà faites avant cette session — pas de nouvelle fusion

| PR | SHA de fusion | Heure Paris le 29/11 |
| --- | --- | --- |
| #659 | `db161ea2` | 13:41:34 |
| #639 | `7860f79d` | 14:08:54 |
| #649 | `4058beec` | 18:26:19 |
| #642 | `c866a3dc` | 18:36:55 |
| #646 | `6a4d0721` | 13:47:24 |
| #640 | `5e58f299` | 13:54:27 |
| #658 | `e55d26a0` | 19:50:53 |
| #660 | `98388a42` | 20:04:30 |
| #661 | `438f292a` | 20:21:38 |
| #650 | `e99aed8e` | 20:35:06 |

Les dix états MERGED ont été recontrôlés via GitHub. #658/#660/#661 étaient déjà fusionnées avant la nouvelle condition portant sur S3 : aucune réécriture de leur historique. Les déploiements, migrations et fumées historiques ne sont pas tous revérifiés par cet opérateur.

## Vercel Production

Inventaire complet via l’interface connectée et sa requête de liste : **138 variables**, sans lecture/affichage de secrets. L’API du connecteur tronquait trente éléments ; la liste complète de l’interface a levé cette limite. Les interrupteurs/modes présents sont tous de type Plain après conversion des anciens réglages Sensitive. Les paramètres de secrets ne sont pas convertis.

- Trois modes explicitement `dry_run` : `RETENTION_CLEANUP_MODE`, `DISCORD_THREAD_CLEANUP_MODE`, `TEAM_CAPTAIN_HANDOVER_MODE`. Début de la fenêtre contrôlée : 29/11 vers 23:52 Paris ; **aucun execute avant le 06/12 à 23:52 et sept jours de journaux propres vérifiés**. Ce relevé ne prouve pas sept jours propres.
- Neuf anciens interrupteurs masqués remplacés par Plain `true` : rétention, présence vocale, alerte d’hébergement, Steam en jeu, fermeture/nettoyage des fils, exécuteur, annonces de soirées et de tournois. `CSP_REPORT_ENABLED` converti en Plain `true`.
- Web Push : paire VAPID générée une seule fois localement, clé privée enregistrée en Sensitive sans affichage, sujet HTTPS du site et clé publique configurés ; `WEB_PUSH_ENABLED=true`. **Réception sur téléphone non testée. Ne pas régénérer cette paire.**
- `TOWER_DISCORD_PREFLIGHT_ENABLED=true`. `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED=false` : les trois identifiants approbateur/salon/rôle sont absents ; aucun destinataire inventé.
- Exclusions du plan conservées : `SESSION_VIDEO_ENABLED=false`, `DISCORD_ROLE_SELF_CREATION_ENABLED=false`, `COMMUNITY_AUTO_CREATE_ENABLED=false`, `COMMUNITY_SETUP_COMMAND_ENABLED=false`.
- Relais `PLAYER_CLASSIFIED_FORUM_RELAY_ENABLED` toujours absent/éteint : #639 fusionnée, garde HIDDEN et recontrôle à l’envoi relus dans `player-classified-forum.ts` / `player-classified-forum-runner.ts`, mais droit réel « Gérer les fils » du bot encore à confirmer. Ne pas activer avant ce contrôle.
- `DISCORD_COMMAND_REGISTRATION_ENABLED` absent : aucune réouverture de l’enregistrement temporaire.
- Le lien d’invitation du site pointait vers un salon sanction ; remplacé par une invitation permanente existante de bienvenue. Cette modification postérieure au redéploiement groupé exige le déploiement documentaire final pour être effective.

### Inventaire des interrupteurs présents (valeurs non secrètes uniquement)

| Valeur | Noms |
| --- | --- |
| true (89) | `ACCOUNT_DELETION_ENABLED` · `ADMIN_DASHBOARD_V2_ENABLED` · `CALENDAR_SUBSCRIPTIONS_ENABLED` · `COMMUNITY_ADMIN_ENABLED` · `COMMUNITY_CHANNELS_ENABLED` · `COMMUNITY_EXPRESSIONS_ENABLED` · `COMMUNITY_GAME_GRAVEYARD_ENABLED` · `COMMUNITY_HIGHLIGHTS_ENABLED` · `COMMUNITY_ISOLATION_ENABLED` · `COMMUNITY_PICKER_ENABLED` · `COMMUNITY_QUICK_POLLS_ENABLED` · `CSP_REPORT_ENABLED` · `DISCORD_BOOSTERS_ENABLED` · `DISCORD_BOOSTER_ENABLED` · `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED` · `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` · `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED` · `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED` · `DISCORD_CONNECTIONS_SCOPE_ENABLED` · `DISCORD_DM_ROULETTE_ENABLED` · `DISCORD_DM_SESSION_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` · `DISCORD_PLAYER_COMMAND_ENABLED` · `DISCORD_PLAYER_WRITE_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` · `DISCORD_PROJECT_COMMAND_ENABLED` · `DISCORD_PROJECT_WRITE_ENABLED` · `DISCORD_REPORT_COMMAND_ENABLED` · `DISCORD_ROLE_AUTOCREATE_ENABLED` · `DISCORD_ROLE_COMMAND_ENABLED` · `DISCORD_SESSION_COMMAND_ENABLED` · `DISCORD_SESSION_WRITE_ENABLED` · `DISCORD_TEAM_SPACES_ENABLED` · `DISCORD_THREAD_CLEANUP_ENABLED` · `DISCORD_THREAD_CLOSE_ON_END_ENABLED` · `DISCORD_TOURNAMENT_COMMAND_ENABLED` · `DISCORD_TOURNAMENT_WRITE_ENABLED` · `FREE_GAME_FEED_ENABLED` · `GAME_LEVELS_ENABLED` · `GAME_LEVELS_MATCHMAKING_ENABLED` · `GAME_PLATFORMS_ENABLED` · `GAME_PREPARATION_TIME_ENABLED` · `GUIDE_V2_ENABLED` · `HOME_V2_ENABLED` · `HOSTING_ALERT_ENABLED` · `LAUNCH_TEXTS_ENABLED` · `LEGAL_PAGES_ENABLED` · `MEDIA_PRIVACY_ENABLED` · `NAV_TOWER_ENABLED` · `NOTIFICATION_CENTER_ENABLED` · `NOTIFICATION_EXECUTOR_ENABLED` · `PAGE_TITLES_DYNAMIC_ENABLED` · `PAGE_TITLES_ENABLED` · `PLAYER_MATCHING_ENABLED` · `POTES_FRIENDS_ENABLED` · `PROFILE_CUSTOMIZATION_ENABLED` · `PROFILE_VISIBILITY_ENABLED` · `PROJECT_ORGANIZER_ENABLED` · `RETENTION_CLEANUP_ENABLED` · `ROULETTE_PLAYER_FILTER_ENABLED` · `SESSION_CHRONICLES_ENABLED` · `SESSION_PREPARATION_ENABLED` · `SESSION_SERIES_CANCEL_ENABLED` · `SESSION_VISIBILITY_ENABLED` · `SKIP_LINK_ENABLED` · `STEAM_NOW_PLAYING_ENABLED` · `TEAM_APPLICATIONS_ENABLED` · `TEAM_CAPTAIN_HANDOVER_ENABLED` · `TEAM_RECRUITERS_ENABLED` · `TEAM_RECRUITMENT_CRITERIA_ENABLED` · `TEAM_RIVALRIES_ENABLED` · `TOURNAMENT_PREDICTIONS_ENABLED` · `TOURNAMENT_SCORES_ENABLED` · `TOURNAMENT_TEAMS_ENABLED` · `TOWER_CHALLENGES_ENABLED` · `TOWER_CHALLENGE_PROPOSALS_ENABLED` · `TOWER_CHALLENGE_REPLACEMENT_ENABLED` · `TOWER_DISCORD_ANNOUNCE_ENABLED` · `TOWER_DISCORD_PREFLIGHT_ENABLED` · `TOWER_DISCORD_VOTES_ENABLED` · `TOWER_IRREGULAR_GRANTS_ENABLED` · `TOWER_ONBOARDING_PANEL_ENABLED` · `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_STEAM_AUTOVALIDATE_ENABLED` · `TOWER_TEAM_DAILY_ENABLED` · `VOICE_PRESENCE_ENABLED` · `VOTE_VETO_ENABLED` · `WEB_PUSH_ENABLED` · `WHO_PLAYS_TONIGHT_ENABLED` |
| false | `COMMUNITY_AUTO_CREATE_ENABLED` · `COMMUNITY_SETUP_COMMAND_ENABLED` · `DISCORD_ROLE_SELF_CREATION_ENABLED` · `SESSION_VIDEO_ENABLED` · `TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED` |
| dry_run | `DISCORD_THREAD_CLEANUP_MODE` · `RETENTION_CLEANUP_MODE` · `TEAM_CAPTAIN_HANDOVER_MODE` |

## Neon — lecture seule, cible revalidée

Projet `misty-tooth-45335023`, branche `production` / `br-super-cell-b1ukvk08` (ready, primaire/par défaut). Transactions ouvertes avec `SET TRANSACTION READ ONLY`. **165 migrations enregistrées, toutes terminées, zéro annulée** ; 165 dossiers dans main. Aucun SQL de mutation ni migration exécutés par cet opérateur.

| Contrôle | Résultat observé | Limite |
| --- | --- | --- |
| NotificationDelivery SEND, groupement par targetSlot | 12 groupes avec plusieurs lignes | Ne prouve pas plusieurs messages Discord visibles ; pas de suppression/rejeu |
| États SEND | 1056 SENT, 217 FAILED, 20 SKIPPED, 1 PENDING | Compteurs historiques globaux, pas une recette récente |
| DiscordRoleRequest | 2 CREATED, dernière complétion 25/11 10:12:39 Paris | Aucun nouveau parcours de création exécuté |
| ModerationReport | 0 ligne, 0 ticket en file, 0 clôture | D14/C088 non validés par cette lecture |
| TowerSeasonAward | 0 ligne | C050 non verte ; aucun palmarès fabriqué |

### C050 — contrôles futurs

Automatisation dédiée `contr-le-c050-1er-d-cembre` créée pour **01/12/2026 00:15 et 00:30 Paris**, lecture seule. Vérifier récompenses S3, puis flags/logs si absentes à 00:30 ; supprimer cette seule automatisation après le second contrôle. Le cahier actuel indique zéro défi récompensé en S3 et premier palmarès S1 2026-2027 : consigner le constat sans transformer une absence attendue en panne, ni marquer C050 verte sans preuve.

## Discord — opérations et limites

- Session ZeyFro authentifiée par Maxime. Session GameNight Melah déconnectée, reconnexion OAuth ZeyFro, fumée des trois pages réussie ; aucune modification de données métier pour cette fumée.
- **A01 relevé initial (résolu dans le complément opérateur ci-dessous)** : invitation Disboard vers `moderator-only` et deux invitations vers `sanction` révoquées. Tableau des invitations contrôlé : plus de cible `moderator-only` ou `sanction`. Invitation permanente existante vers bienvenue conservée. **Le réglage de destination propre à Disboard reste à reconfigurer et vérifier**, sa précédente invitation est révoquée.
- **A02 lecture bienvenue OK** : Régulars autorisé explicitement à « Voir le salon » et « Voir les anciens messages », envoi refusé (salon d’accueil). Aucune synchronisation globale de permissions. Routage des départs Koya encore à contrôler.
- **A06 déjà fait** : phrase « équipes et ascension en préparation » absente des messages visibles d’annonces et guide-de-la-tour (salons chargés depuis leur début). Aucun autre texte modifié.
- **A10 déjà absent** : règlement chargé depuis le début, aucun message YAGPDB anglais visible ; aucune suppression effectuée.
- **A11 relevé initial (installation et test réalisés dans le complément ci-dessous)** : recherche TempVoice dans les rôles du serveur renvoie zéro rôle. Installation/intégration exacte, droits et parcours vocal restent à contrôler ; aucun Administrateur accordé.
- L’étiquette « Salon privé (verrouillé) » de général/qui-joue-ce-soir/présentations est visible pour Melah, mais **pas encore qualifiée comme bug ou non-bug** : comparaison complète des permissions et écriture non réalisées.
- Fils orphelins : relevé initial remplacé par les six suppressions contrôlées décrites dans le complément ci-dessous.
- Branche distante `claude/relaxed-volta-apx0pv` supprimée après contrôle #657 CLOSED et absence de PR ouverte sur cette branche ; absence revalidée par 404 de la référence GitHub.

## Prochaine reprise

Finir A01 (configuration Disboard), Koya/A02, permissions des trois salons et TempVoice/A11, puis contrôle du relais forum. Pas de nouvelle clé Riot/Faceit créée : aucune procédure spécifique ni besoin concret identifié dans cette session. Ne répéter aucune ligne terminée. Routine existante mise à jour pour cette mission ; routines 22 h/08 h et tâche Windows non modifiées. Quota Codex non mesurable, aucune garantie de réserve de 10 %.

---
## Complément opérateur — 30/11 vers 00:14 Paris

- #670 fusionnée à 00:12:50 Paris, SHA `7b47fa03`, CI verte sur `be05195d`. Le tableau et le compteur ci-dessus sont ceux de cette PR ; le journal antérieur ci-dessous décrit les relevés successifs, pas un autre tableau d’avancement.
- Dernier complément de Maxime appliqué aux lignes C020/C059/C078/C089/D15/C003/C085/D09/C006. Il remplace le complément précédent ; aucun statut rouge masqué par un ancien vert.
- #671 non fusionnée et laissée Draft, en attente du correctif B01. #673 non fusionnée : les lignes utiles sont reportées ici, fermeture et suppression de sa branche demandées par Maxime.
- B01–B08 : le texte exact du complément de Claude A n’a pas été trouvé dans #670/#673 ni dans les derniers commentaires #400 ; ne pas inventer B04/B05/B08. L’ajout des lignes et leur prise en compte dans le compteur (qui reconnaît actuellement C/D/A/S) restent à coordonner avec Claude A.
- Disboard : droits minimaux Voir/Créer invitation accordés à son membre dans bienvenue ; le bot a confirmé à 00:05 que l’invitation est enregistrée pour bienvenue. Aucune permission globale élargie.
- TempVoice : installation réussie sans Administrateur, permissions 286280720 ; configuration confirmée par le bot, catégorie et créateur en français. Test vocal à 00:10, microphone muet : création de « !!ZeyFro’s Channel », déplacement, Voix connectée ; déconnexion puis disparition observée. Le modèle automatique de nom reste anglais, à corriger dans son dashboard ; aucun Administrateur accordé.
- A25 : les six anciens fils sont supprimés, aucun ne reste dans la liste du salon. Correspondance SQL NotificationDelivery.discordThreadId et noms UI contrôlés, confirmation exacte avant chaque suppression. Pour cmwuswnq, fil ancien `1574796673379733610` supprimé ; espace courant `1576678020738191410` préservé. Aucun DELETE/UPDATE SQL.
- Rapport B01 publié à Claude A : https://github.com/ZeyFro/gamenight/issues/400#issuecomment-7264313052 . Les flags d’annonce/session relevés sont true, sauf vidéo et annonce des récompenses explicitement false. Aucun nom SOIREE trouvé. `DISCORD_BOT_SESSION_CHANNEL_ID=1551348735882170440` (identifiant non secret), différent de #soirées `1557465643849220126` et #annonces-gamenight `1557685767151820851`. Valeur laissée intacte pour le diagnostic.

### Valeur announceViaBot — dix dernières soirées encore en base

Colonnes exactes relues dans prisma/schema.prisma. Lecture Production READ ONLY : 9 true / 1 false ; toutes ces lignes sont PRIVATE. Les objets publics du testeur supprimés ne sont pas reconstituables par cette requête : aucune conclusion inventée sur leur ancien état.

```json
[
  {
    "id": "cmx24ifu30001jm08esby8qi9",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-12-05T21:00:00.000Z",
    "createdAt": "2026-11-29T17:38:58.347Z"
  },
  {
    "id": "cmx0z0ll20001lh08kqby2px3",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-11-29T19:00:00.000Z",
    "createdAt": "2026-11-28T22:17:21.734Z"
  },
  {
    "id": "cmwv9geoi0002jt07ys3mrl9m",
    "status": "CANCELLED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-11-26T23:22:00.000Z",
    "createdAt": "2026-11-24T22:22:58.387Z"
  },
  {
    "id": "cmwuswnqz0001jt07suzos0ly",
    "status": "SCHEDULED",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-29T20:45:00.000Z",
    "createdAt": "2026-11-24T14:39:43.164Z"
  },
  {
    "id": "cmwukb7vj0001l60769t9zxoi",
    "status": "CANCELLED",
    "announceViaBot": false,
    "visibility": "PRIVATE",
    "decidedGameId": null,
    "date": "2026-12-05T21:00:00.000Z",
    "createdAt": "2026-11-24T10:39:05.887Z"
  },
  {
    "id": "cmwns9c4s0001l3089gieuzds",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-19T21:00:00.000Z",
    "createdAt": "2026-11-19T16:47:11.788Z"
  },
  {
    "id": "cmwidoy7j0001jp08qtnudb69",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2mgm3q001lla046jlps8tx",
    "date": "2026-11-16T18:00:00.000Z",
    "createdAt": "2026-11-15T22:00:35.119Z"
  },
  {
    "id": "cmwi19ile0001jv084hsokb9g",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "2f61b171-9501-4db2-a8e3-f091f89b5272",
    "date": "2026-11-15T23:15:00.000Z",
    "createdAt": "2026-11-15T16:12:39.650Z"
  },
  {
    "id": "cmwdivpq10001i608naqsphzn",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "2f61b171-9501-4db2-a8e3-f091f89b5272",
    "date": "2026-11-13T21:30:00.000Z",
    "createdAt": "2026-11-12T12:26:57.914Z"
  },
  {
    "id": "cmw88zg6t0001jh086lt5g560",
    "status": "DONE",
    "announceViaBot": true,
    "visibility": "PRIVATE",
    "decidedGameId": "cmt2yu7n3001qla042zmtny3l",
    "date": "2026-11-09T21:00:00.000Z",
    "createdAt": "2026-11-08T19:51:05.141Z"
  }
]
```

### Variables d’annonce/session, relevé B01 (Production)

```text
TOWER_SEASON_AWARDS_ANNOUNCE_ENABLED=false
SESSION_VIDEO_ENABLED=false
DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED=true
DISCORD_BOT_SESSION_ANNOUNCE_ENABLED=true
SESSION_VISIBILITY_ENABLED=true
DISCORD_SESSION_COMMAND_ENABLED=true
DISCORD_SESSION_WRITE_ENABLED=true
SESSION_PREPARATION_ENABLED=true
SESSION_SERIES_CANCEL_ENABLED=true
SESSION_CHRONICLES_ENABLED=true
DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED=true
DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED=true
TOWER_DISCORD_ANNOUNCE_ENABLED=true
DISCORD_DM_SESSION_ENABLED=true
DISCORD_BOT_SESSION_CHANNEL_ID=1551348735882170440
```
