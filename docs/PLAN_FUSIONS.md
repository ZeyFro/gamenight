# Plan des fusions

**Rien ne commence sans « GO FUSIONS » écrit par Maxime.** Répétition complète : [#1180](https://github.com/ZeyFro/gamenight/pull/1180). Têtes relevées le 26/12/2026 le 27/12 à 16 h UTC ; elles sont relues au moment de fusionner.

## Avant de commencer

1. La base Neon répond et n'a plus dépassé son quota.
2. `/api/health` est vert et les journaux Vercel n'ont pas d'erreur nouvelle.
3. Maxime a noté l'heure de restauration possible dans la console Neon, et vérifié que l'environnement GitHub `production-migrations` n'accepte que `main`.
4. Aucun interrupteur n'est allumé pendant les fusions.

**Durée** : la CI prend environ 35 minutes par PR, et les PR passent une par une. Les 90 PR demandent donc environ 53 heures d'attente. On peut s'arrêter à la fin de chaque vague, sans rien laisser à moitié.

## Pour chaque PR

1. **Base** : si elle n'est pas `main`, la remettre sur `main` une fois la PR précédente fusionnée.
2. **Tête** : la relire. Si elle a changé depuis la répétition, relire la différence d'abord.
3. **Mise à jour** : fusionner `main` dans la branche, jamais de rebase. En cas de conflit, suivre le tableau plus bas.
4. **CI** : entièrement verte sur la nouvelle tête. Un test ignoré est signalé.
5. **Fusion** : « merge commit », jamais « squash » ni « rebase ».
6. **Déploiement** : réussi en production, sur le bon commit.
7. **Contrôle** : accueil et `/api/health` répondent, aucune erreur nouvelle dans les journaux.

**Arrêt au moindre écart** : on ne passe pas à la PR suivante, et Maxime est prévenu.

## Pour les quatre migrations (#1042, #1047, #1055, #1061)

Une seule à la fois, dans cet ordre, avec en plus :

1. Avant : lancer « Précontrôle Production (lecture seule) », et attendre 0 inachevée, 0 doublon, 0 orphelin.
2. Après la fusion : « Migrations Production » doit être vert (environ une minute).
3. Le déploiement peut d'abord échouer, car il attend la migration. L'ancienne version reste en ligne. Une fois la migration verte, relancer ce déploiement (« Redeploy »).
4. Ne lancer aucun import de cartes ni précontrôle pendant une migration.

Répété sur PostgreSQL 18 avec 1 511 comptes et 150 048 lignes d'XP : les quatre migrations prennent 1,5 seconde et ne modifient aucune table existante. Les quatre retours arrière rendent des données et un schéma identiques.

## Badges de tournoi : juste après le déploiement de #1043

Sinon, **Discord annoncera d'anciens badges** au prochain tournoi terminé.

1. Fusionner #1043 quand aucun tournoi n'est sur le point de finir.
2. Essai, qui n'écrit rien : `POST /api/backfill/tournament-badges` avec `Authorization: Bearer <CRON_SECRET>`. Lire `missing`.
3. Exécution : même appel avec `?execute=true`. Aucun message n'est envoyé.
4. Refaire l'essai : `missing` vaut 0. Seulement ensuite, passer à #1067.

## Vagues

Après la dernière PR de chaque vague, le site est stable et tout peut attendre plusieurs jours.

### Vague 1 : Garde-fous de la CI

CI plus fiable, migrations jamais annulées. Rien à voir à l'écran.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 1.1 | [#1133](https://github.com/ZeyFro/gamenight/pull/1133) chore(securite): ignorer une clé factice de la recette (gitleaks) | `main` | — |
| 1.2 | [#1056](https://github.com/ZeyFro/gamenight/pull/1056) test(bilan): comptage des requêtes stable sous charge | `main` | — |
| 1.3 | [#1163](https://github.com/ZeyFro/gamenight/pull/1163) test(migrations): sortie de db-migrate coupée en CI | `main` | — |
| 1.4 | [#1110](https://github.com/ZeyFro/gamenight/pull/1110) fix(ci): un lancement de production n’annule plus une migration en attente | `main` | — |
| 1.5 | [#1127](https://github.com/ZeyFro/gamenight/pull/1127) fix(migrations): retour arrière du TCG rejouable (#1096) | `main` | — |

### Vague 2 : Serveur maison et secours

Tout reste éteint. Le site ne change pas.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 2.1 | [#1045](https://github.com/ZeyFro/gamenight/pull/1045) feat(hebergement): mode lecture seule READ_ONLY_MODE (H03) | `main` | — |
| 2.2 | [#1048](https://github.com/ZeyFro/gamenight/pull/1048) feat(hebergement): tâches planifiées du serveur maison (H02, lot 16) | à remettre sur `main` après #1045 | — |
| 2.3 | [#1052](https://github.com/ZeyFro/gamenight/pull/1052) feat(hebergement): copie de base, restauration, charge et sonde (lot 17) | à remettre sur `main` après #1048 | — |
| 2.4 | [#1053](https://github.com/ZeyFro/gamenight/pull/1053) docs(hebergement): guide du jour J (lot 18) | à remettre sur `main` après #1052 | — |
| 2.5 | [#1135](https://github.com/ZeyFro/gamenight/pull/1135) feat(hebergement): bascule automatique vers Vercel en lecture seule (H03, éteinte) | à remettre sur `main` après #1053 | — |
| 2.6 | [#1182](https://github.com/ZeyFro/gamenight/pull/1182) fix(serveur): plus d'erreur 500 après un redémarrage de la base (#1176) | à remettre sur `main` après #1045 | — |
| 2.7 | [#1134](https://github.com/ZeyFro/gamenight/pull/1134) feat(hebergement): alerte sur le temps de calcul Neon (éteint par défaut) | `main` | — |
| 2.8 | [#1142](https://github.com/ZeyFro/gamenight/pull/1142) fix(hebergement): adresse publique sur le serveur maison (#1137) | `main` | conflit |
| 2.9 | [#1068](https://github.com/ZeyFro/gamenight/pull/1068) fix(hebergement): mémoire de Node fixe pendant la construction Docker | `main` | — |
| 2.10 | [#1125](https://github.com/ZeyFro/gamenight/pull/1125) fix(recap): rattrapage du récap mensuel jusqu'au 7 (#1120) | `main` | — |
| 2.11 | [#1136](https://github.com/ZeyFro/gamenight/pull/1136) docs(confidentialite): sauvegardes du serveur conservées 30 jours | `main` | — |

### Vague 3 : Corrections et textes

Ouvrir une soirée, voter, ouvrir son profil.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 3.1 | [#1064](https://github.com/ZeyFro/gamenight/pull/1064) fix(soirees): refuser de terminer une soirée qui n'a pas commencé | `main` | — |
| 3.2 | [#1140](https://github.com/ZeyFro/gamenight/pull/1140) fix(vocal): lacunes justes les nuits de changement d'heure (#1101) | `main` | — |
| 3.3 | [#1179](https://github.com/ZeyFro/gamenight/pull/1179) fix(notifications): pas de message Discord en double après une coupure (#1175) | `main` | — |
| 3.4 | [#1184](https://github.com/ZeyFro/gamenight/pull/1184) fix(soirees): vote en double envoi sans erreur 500 | `main` | — |
| 3.5 | [#1188](https://github.com/ZeyFro/gamenight/pull/1188) fix(soirees): pas de débordement à 320 px | `main` | — |
| 3.6 | [#1058](https://github.com/ZeyFro/gamenight/pull/1058) fix(cartes): finitions quand aucune carte n’est tirable | `main` | — |
| 3.7 | [#1050](https://github.com/ZeyFro/gamenight/pull/1050) fix(v6): retouches téléphone V6 | `main` | — |
| 3.8 | [#1037](https://github.com/ZeyFro/gamenight/pull/1037) feat(admin): annonce Discord des nouveautés (V01) | `main` | — |
| 3.9 | [#1102](https://github.com/ZeyFro/gamenight/pull/1102) feat(nouveautes): cartes du lancement et brouillon de l’annonce | `main` | conflit |
| 3.10 | [#1034](https://github.com/ZeyFro/gamenight/pull/1034) feat(idees): écran V6 de la boîte à idées (V02) | `main` | — |
| 3.11 | [#1071](https://github.com/ZeyFro/gamenight/pull/1071) fix(soirees): garder les choix faits avant la fin du chargement | `main` | conflit |
| 3.12 | [#1073](https://github.com/ZeyFro/gamenight/pull/1073) fix(profil): liens d'administration réservés aux administrateurs | `main` | — |
| 3.13 | [#1074](https://github.com/ZeyFro/gamenight/pull/1074) fix(profil): titre principal sur les sous-pages du profil | `main` | — |
| 3.14 | [#1124](https://github.com/ZeyFro/gamenight/pull/1124) fix(profil): titre principal sur les pages du Lore du groupe | à remettre sur `main` après #1074 | — |
| 3.15 | [#1083](https://github.com/ZeyFro/gamenight/pull/1083) fix(familles): derniers « équipe » visibles (R11) | `main` | — |
| 3.16 | [#1181](https://github.com/ZeyFro/gamenight/pull/1181) fix(familles): passation immédiate quand le capitaine supprime son compte | `main` | — |
| 3.17 | [#1123](https://github.com/ZeyFro/gamenight/pull/1123) fix(boutique): un article déjà attribué n'est pas payé (#1078) | `main` | — |
| 3.18 | [#1144](https://github.com/ZeyFro/gamenight/pull/1144) fix(compte): aucune perte de fichiers quand la base est en retard, et idées nettoyées | `main` | — |
| 3.19 | [#1185](https://github.com/ZeyFro/gamenight/pull/1185) fix(admin): journaliser la décision sur une proposition de défi | `main` | — |
| 3.20 | [#1186](https://github.com/ZeyFro/gamenight/pull/1186) fix(potes): dire que le masquage garde le nom dans les listes d'invitation | `main` | — |

### Vague 4 : Rôles Discord

#1122 toujours avant #1041, qui reste éteinte.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 4.1 | [#1122](https://github.com/ZeyFro/gamenight/pull/1122) fix(discord): /role ne manie que les rôles de jeu (#1098, #1099) | `main` | — |
| 4.2 | [#1041](https://github.com/ZeyFro/gamenight/pull/1041) feat(discord): rang de la Tour et grade GameNight en rôles Discord (E04) | `main` | conflit |

### Vague 5 : Cartes : échanges (MIGRATION 1)

Boutique et cartes s'ouvrent ; aucun échange visible.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 5.1 | [#1042](https://github.com/ZeyFro/gamenight/pull/1042) feat(cartes): échanges entre amis, « Ça colle », blocage et signalement | `main` | **migration**, conflit |
| 5.2 | [#1044](https://github.com/ZeyFro/gamenight/pull/1044) feat(cartes): calendrier des sorties, jauge de recyclage et compteur de garantie | à remettre sur `main` après #1042 | — |
| 5.3 | [#1105](https://github.com/ZeyFro/gamenight/pull/1105) feat(cartes): gagner les cartes exclusives (T04), éteint par défaut | `main` | — |
| 5.4 | [#1128](https://github.com/ZeyFro/gamenight/pull/1128) feat(cartes): un effet par rareté (T02), éteint par défaut | `main` | — |

### Vague 6 : Cosmétiques et boutique

Boutique et personnalisation s'ouvrent.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 6.1 | [#1049](https://github.com/ZeyFro/gamenight/pull/1049) feat(cosmetiques): pièces gagnées de la Tour et du pass de la saison 1 (V07, S01) | `main` | conflit |
| 6.2 | [#1054](https://github.com/ZeyFro/gamenight/pull/1054) feat(boutique): rayons ouverts par le grade (V08) | à remettre sur `main` après #1049 | conflit |
| 6.3 | [#1060](https://github.com/ZeyFro/gamenight/pull/1060) feat(cartes): le spectacle, acte du Sommet et thèmes de l'app (T07, V06) | à remettre sur `main` après #1054 | conflit |
| 6.4 | [#1143](https://github.com/ZeyFro/gamenight/pull/1143) feat(pass): thème de saison et pièces à la main (S01) | à remettre sur `main` après #1049 | ajouter `# SEASON_THEME_ENABLED=` au modèle |
| 6.5 | [#1145](https://github.com/ZeyFro/gamenight/pull/1145) feat(tour): un titre tous les 10 étages après le centième (V07) | à remettre sur `main` après #1049 | conflit, petite retouche |
| 6.6 | [#1062](https://github.com/ZeyFro/gamenight/pull/1062) feat(potes): carte d'amitié à paliers et titres en duo (R09) | à remettre sur `main` après #1049 | conflit |

### Vague 7 : Assistant

Aucune page visible.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 7.1 | [#1046](https://github.com/ZeyFro/gamenight/pull/1046) feat(assistant): assistant GameNight, site et Discord (R10) | `main` | — |
| 7.2 | [#1139](https://github.com/ZeyFro/gamenight/pull/1139) feat(assistant): créer la soirée depuis Discord (R10) | à remettre sur `main` après #1046 | — |

### Vague 8 : Factions (MIGRATION 2)

Aucune page visible.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 8.1 | [#1047](https://github.com/ZeyFro/gamenight/pull/1047) feat(factions): guerre des factions (S02), éteinte par défaut | `main` | **migration**, conflit |

### Vague 9 : Mini-jeux (MIGRATION 3) et menu

Menu sur téléphone et ordinateur.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 9.1 | [#1055](https://github.com/ZeyFro/gamenight/pull/1055) feat(mini-jeux): quiz du jour et duel de cartes (J01) | `main` | **migration**, conflit |
| 9.2 | [#1066](https://github.com/ZeyFro/gamenight/pull/1066) feat(menu): menu V6 à huit entrées, onglets et barre « Que veux-tu faire ? » | `main` | conflit, petite retouche |

### Vague 10 : Profil (MIGRATION 4) et vocal

Profil d'un pote.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 10.1 | [#1061](https://github.com/ZeyFro/gamenight/pull/1061) feat(profil): salle des trophées et statut du moment (V05) | `main` | **migration**, conflit |
| 10.2 | [#1057](https://github.com/ZeyFro/gamenight/pull/1057) feat(vocal): partie détectée en vocal (R03), éteinte par défaut | `main` | conflit |

### Vague 11 : Tournois

Voir « Badges de tournoi » ci-dessous.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 11.1 | [#1043](https://github.com/ZeyFro/gamenight/pull/1043) fix(tournois): compter les victoires en équipe (profil, badges, cosmétiques) | `main` | conflit, rattrapage juste après |
| 11.2 | [#1067](https://github.com/ZeyFro/gamenight/pull/1067) fix(soirees): message clair au lieu d'une 500 sans salon d'annonce | `main` | conflit |

### Vague 12 : Accessibilité, guide, vitesse

Accueil, guide, confidentialité, au clavier et sur téléphone.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 12.1 | [#1114](https://github.com/ZeyFro/gamenight/pull/1114) fix(a11y): un seul repère principal par page | `main` | — |
| 12.2 | [#1121](https://github.com/ZeyFro/gamenight/pull/1121) fix(a11y): texte lisible sur les boutons à fond d'accent en thème sombre (#1103) | à remettre sur `main` après #1114 | — |
| 12.3 | [#1126](https://github.com/ZeyFro/gamenight/pull/1126) fix(textes): tutoiement, erreurs claires, aucun nom technique | à remettre sur `main` après #1121 | — |
| 12.4 | [#1141](https://github.com/ZeyFro/gamenight/pull/1141) fix(a11y): débordements et clavier sur cinq pages | à remettre sur `main` après #1126 | conflit |
| 12.5 | [#1147](https://github.com/ZeyFro/gamenight/pull/1147) feat(guide): guide et « Bien démarrer » à jour des nouvelles fonctions | à remettre sur `main` après #1141 | — |
| 12.6 | [#1146](https://github.com/ZeyFro/gamenight/pull/1146) perf(pages): moins de code envoyé, moins de lectures répétées | `main` | — |

### Vague 13 : Corrections trouvées pendant la recette

« Jouer maintenant », fiche d'un pote, création d'un tournoi de familles, page de la Tour, liaison Steam, retrait d'un pote, menu, clôture d'un vote, contestations.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 13.1 | [#1208](https://github.com/ZeyFro/gamenight/pull/1208) fix(jouer-maintenant): écran à jour après « Terminer » et « Changer de jeu » (#1189) | `main` | — |
| 13.2 | [#1207](https://github.com/ZeyFro/gamenight/pull/1207) fix(cartes): avatar et vitrine visibles sur la fiche et le profil | `main` | conflit |
| 13.3 | [#1204](https://github.com/ZeyFro/gamenight/pull/1204) fix(formulaires): pas de doublon au second clic (#1197, #1201, #1218) | `main` | — |
| 13.4 | [#1203](https://github.com/ZeyFro/gamenight/pull/1203) fix(tour): le défi de famille n'est plus le défi solo du responsable | `main` | — |
| 13.5 | [#1209](https://github.com/ZeyFro/gamenight/pull/1209) fix(tour): pas de débordement sur téléphone avec un défi en cours | `main` | — |
| 13.6 | [#1210](https://github.com/ZeyFro/gamenight/pull/1210) fix(steam): liaison du compte Steam en un seul appel (#1198) | `main` | — |
| 13.7 | [#1211](https://github.com/ZeyFro/gamenight/pull/1211) fix(potes): pouvoir retirer un ami | `main` | — |
| 13.8 | [#1212](https://github.com/ZeyFro/gamenight/pull/1212) fix(soirees): rappels, dates et vote (#1190) | `main` | — |
| 13.9 | [#1213](https://github.com/ZeyFro/gamenight/pull/1213) fix(accueil): fond plein pour le bouton « Compléter mon profil » | `main` | — |
| 13.10 | [#1214](https://github.com/ZeyFro/gamenight/pull/1214) fix(textes): le staff reste une équipe, la roulette tire des camps | `main` | conflit |
| 13.11 | [#1215](https://github.com/ZeyFro/gamenight/pull/1215) fix(menu): « Soutiens » caché quand la page est éteinte (#1199) | `main` | conflit, petite retouche |
| 13.12 | [#1219](https://github.com/ZeyFro/gamenight/pull/1219) fix(tour): accès à la modération pour le propriétaire et l'arbitre (#1216) | `main` | — |
| 13.13 | [#1220](https://github.com/ZeyFro/gamenight/pull/1220) fix(tour): contestation et décision visibles par le joueur (#1217) | `main` | conflit |
| 13.14 | [#1222](https://github.com/ZeyFro/gamenight/pull/1222) fix(ui): quatre petits défauts de la recette (#1206) | `main` | conflit, petite retouche |
| 13.15 | [#1223](https://github.com/ZeyFro/gamenight/pull/1223) fix(admin): date exacte du dernier « Forcer la reconnexion » (#1205) | `main` | — |
| 13.16 | [#1228](https://github.com/ZeyFro/gamenight/pull/1228) fix(soirees): prévenir avant qu'une clôture du vote n'annule la soirée | `main` | — |
| 13.17 | [#1229](https://github.com/ZeyFro/gamenight/pull/1229) fix(tower): une famille sans défi possible n'est plus une panne | `main` | — |
| 13.18 | [#1230](https://github.com/ZeyFro/gamenight/pull/1230) fix(dates): heures réelles affichées à l'heure de Paris | `main` | — |
| 13.19 | [#1231](https://github.com/ZeyFro/gamenight/pull/1231) fix(accueil): annonces de joueurs datées à la bonne heure | `main` | — |
| 13.20 | [#1232](https://github.com/ZeyFro/gamenight/pull/1232) fix(ui): quatre petits défauts de recette | `main` | — |

### Vague 14 : Documents et recette Docker

Rien ne change à l'écran.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 14.1 | [#1072](https://github.com/ZeyFro/gamenight/pull/1072) docs(suivi): suivi des deux cahiers (SUIVI_CAHIER.md) | `main` | — |
| 14.2 | [#1094](https://github.com/ZeyFro/gamenight/pull/1094) docs(allumages): ordre de lancement par petits groupes | `main` | — |
| 14.3 | [#1183](https://github.com/ZeyFro/gamenight/pull/1183) docs(allumages): interrupteurs des PR de jeu (#1162) | `main` | conflit |
| 14.4 | [#1104](https://github.com/ZeyFro/gamenight/pull/1104) docs(recette): RECETTE_V6, un essai par ligne du cahier | `main` | — |
| 14.5 | [#1202](https://github.com/ZeyFro/gamenight/pull/1202) docs(fusions): plan des fusions par vagues | `main` | — |
| 14.6 | [#1138](https://github.com/ZeyFro/gamenight/pull/1138) chore(recette): environnement Docker complet avec faux Discord, Steam et Telegram | `main` | — |

### Vague 15 : Import des cartes

En tout dernier, décision de Maxime.

| Ordre | PR | Base avant fusion | Attention |
|---|---|---|---|
| 15.1 | [#1036](https://github.com/ZeyFro/gamenight/pull/1036) feat(cartes): préparer et importer les cartes de n’importe quel jeu (planche, workflow par jeu) | `main` | — |

**Hors du plan** : [#1200](https://github.com/ZeyFro/gamenight/pull/1200) (visuels, ne se fusionne pas), [#976](https://github.com/ZeyFro/gamenight/pull/976) (mise à jour de Prisma, à étudier à part), [#1059](https://github.com/ZeyFro/gamenight/pull/1059) (remplacée par #1140, à fermer) et la répétition #1180 (à fermer à la fin).

## Conflits et solutions

Rejoués depuis `main`, dans cet ordre exact. Les autres PR passent sans conflit.

| En fusionnant | Fichiers | Solution |
|---|---|---|
| [#1142](https://github.com/ZeyFro/gamenight/pull/1142) | `activity/auth`, `steam/callback`, `steam/link` | garder les deux imports, `read-only` et `app-url` |
| [#1102](https://github.com/ZeyFro/gamenight/pull/1102) | `app-updates.ts` | prendre #1102 (`visibleAppUpdates` avec la règle des familles), garder `openAppUpdates` de #1037 |
| [#1071](https://github.com/ZeyFro/gamenight/pull/1071) | `NotifyRecipientsField.tsx` | `import { useLayoutEffect, useRef, useState, type CSSProperties } from "react"` |
| [#1041](https://github.com/ZeyFro/gamenight/pull/1041) | `account-deletion.ts` | garder la lecture `readRankRoleErasures` et `enqueueLateRankRoleErasures` ; ne pas remettre l'effacement des fichiers avant la transaction (#1144) |
| [#1042](https://github.com/ZeyFro/gamenight/pull/1042) | `account-deletion-plan.ts`, `SUPPRESSION_COMPTE.md` | garder `Idea` et `CardTradeReport` ; une seule phrase cite les deux |
| [#1049](https://github.com/ZeyFro/gamenight/pull/1049) | `cron/notification-executor/route.ts`, `profile-customization.ts` | garder les deux blocs avec leurs accolades ; filtre `isClosedReward` et `\|\| isReadOnlyMode()` |
| [#1054](https://github.com/ZeyFro/gamenight/pull/1054) | `xp-shop.ts` | garder les deux imports |
| [#1060](https://github.com/ZeyFro/gamenight/pull/1060) | `cartes/page.tsx`, `ALLUMAGES.md` | garder `V6Pity`, ajouter `spectacle={isBoosterSpectacleEnabled()}` à `BoosterRoom` ; garder les deux textes |
| [#1145](https://github.com/ZeyFro/gamenight/pull/1145) | `profile-cosmetics.ts` et son test | garder `SEASON_THEME_COSMETICS` et `TOWER_FLOOR_TITLES` ; ce dernier une seule fois, en fin de liste ; le filtre du test exclut `theme-` et `ptitle-etage-` |
| [#1062](https://github.com/ZeyFro/gamenight/pull/1062) | `ALLUMAGES.md` | garder les deux textes |
| [#1047](https://github.com/ZeyFro/gamenight/pull/1047) | `community-scoped-client.ts` | ajouter `FactionWar`, `FactionWarDeparture`, `FactionWarReward` aux deux listes, après les échanges |
| [#1055](https://github.com/ZeyFro/gamenight/pull/1055) | `schema.prisma`, `community-scoped-client.ts`, `ALLUMAGES.md` | garder les deux côtés entiers ; `GameQuizAnswer` et `GameDuel` dans les deux listes |
| [#1066](https://github.com/ZeyFro/gamenight/pull/1066) | `V6Frame.tsx`, `V6Shell.test.tsx`, `v6-nav.ts` et son test, `community-scoped-client.ts` | prendre #1066 dans le menu, puis remettre `ideas` et le lien `/idees` (512 combinaisons dans le test) ; garder `main` pour `community-scoped-client.ts` |
| [#1061](https://github.com/ZeyFro/gamenight/pull/1061) | `schema.prisma`, `account-deletion-plan.ts` et son test, `SUPPRESSION_COMPTE.md`, `ALLUMAGES.md` | garder les deux côtés entiers ; `Idea`, `CardTradeReport` et `ProfileStatus` tous les trois |
| [#1057](https://github.com/ZeyFro/gamenight/pull/1057) | `SessionVoicePresencePanel.tsx`, `ALLUMAGES.md` | prendre #1057, n'importer que `formatInstantFr` |
| [#1043](https://github.com/ZeyFro/gamenight/pull/1043) | `badges.ts`, `profile-customization.ts` | garder les deux imports |
| [#1067](https://github.com/ZeyFro/gamenight/pull/1067) | `roulette.ts`, `discord-session-commands.ts` | nouvelle signature, puis `if (isReadOnlyMode()) return;` en premier ; garder `requireCommunityBotAnnouncement`, puis `createOnce` à la place de `prisma.$transaction` |
| [#1141](https://github.com/ZeyFro/gamenight/pull/1141) | `confidentialite/page.tsx` | garder le contenu de `main`, mettre chaque tableau dans `<Defilant nom="…">` ; ne perdre ni les sauvegardes, ni `APP_STYLE_COOKIE`, ni `gamenight:booster-anim` |
| [#1207](https://github.com/ZeyFro/gamenight/pull/1207) | `potes/[id]/layout.tsx`, `V6Profile.tsx` | garder tous les imports ; la fonction reçoit à la fois `avatarCard` et `highlights` |
| [#1214](https://github.com/ZeyFro/gamenight/pull/1214) | `confidentialite/page.tsx` | garder `main`, écrire « l’équipe de modération » |
| [#1215](https://github.com/ZeyFro/gamenight/pull/1215) | `V6Frame.tsx`, `v6-nav.ts` et son test | garder le menu de `main`, ajouter `boosters` (facultatif) et `plusLinks(features.boosters)` ; 1 024 combinaisons dans le test |
| [#1183](https://github.com/ZeyFro/gamenight/pull/1183) | `ALLUMAGES.md` | garder les deux textes |

**Six retouches sans conflit visible**, à faire pendant la mise à jour avec `main` :

- #1143 : ajouter `# SEASON_THEME_ENABLED=` après `# SEASON_PASS_ENABLED=` dans `deploy/app-env.modele`.
- #1145 : dans `studio-items.test.ts`, chercher le premier titre dont l'identifiant ne commence pas par `theme-`.
- #1066 : dans `V6Frame.tsx`, ne garder qu'un import `prisma`.
- #1215 : dans `nav-links.test.ts`, ajouter `recap`, `factions`, `miniGames` et `ideas` à l’appel de `v6More`.
- #1222 : dans `FriendsPanel.tsx`, réduire sa condition à `pending_sent` ; dans `petits-defauts.test.tsx`, simuler `removeFriendAction` et attendre « Déjà ami ».
- #1222 : dans `CartesTabsBar.tsx`, retirer le calcul de défilement, que `TabLink` fait désormais.

## Retour arrière

| Situation | Geste | Effet |
|---|---|---|
| Une page casse après une fusion | Vercel, « Instant Rollback » vers le déploiement précédent | Immédiat, aucune donnée perdue |
| Le code doit sortir de `main` | PR d'annulation du merge commit, avec CI verte | L'historique reste lisible |
| Une migration échoue | Ne rien fusionner d'autre, lire le journal. PostgreSQL a annulé la modification | L'ancienne version reste en ligne |
| Une migration pose problème après coup | D'abord revenir au code précédent. Seulement si nécessaire : `prisma/rollbacks/<nom>.sql`, voir [MIGRATIONS.md](MIGRATIONS.md) | Les données de la nouvelle fonction sont perdues |

Les retours arrière SQL se font dans l'ordre inverse : `profile_status`, `mini_games`, `faction_war`, `card_trades`.

## Après la dernière vague

1. Fermer #1180 et #1059.
2. Allumer les fonctions groupe par groupe, selon l'ordre de lancement d'[ALLUMAGES.md](ALLUMAGES.md).
3. Faire les essais de `RECETTE_V6.md` (#1104).
4. Avant d'activer des cartes : marquer les cartes exclusives. Au premier import, s'arrêter si « À mettre à jour » n'est pas à 0.
5. Annonce aux membres en tout dernier.
