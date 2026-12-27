# Plan des fusions

**Rien ne commence sans « GO FUSIONS » écrit par Maxime.** 98 PR, en 8 lots : une branche et une seule PR par lot. Le résultat des 8 lots est identique, fichier par fichier, à la répétition complète [#1180](https://github.com/ZeyFro/gamenight/pull/1180).

**Durée** : environ 20 minutes par lot, donc **2 h 30 à 3 h** en tout si rien ne casse. Compte 30 minutes de plus par incident. On peut s'arrêter après chaque lot : le site est stable et la suite peut attendre plusieurs jours.

| Étape d'un lot | Temps mesuré |
|---|---|
| CI de la PR du lot | 7 à 11 min |
| Déploiement Vercel | 1 min |
| « Migrations Production » (lots 2, 3, 4, 5 et 7), puis nouveau déploiement | 1 à 2 min, puis 1 min |
| Branche, PR, bases, contrôles du site et des journaux | 5 à 8 min |

## Avant de commencer

1. La base Neon répond et n'a plus dépassé son quota.
2. `/api/health` est vert et les journaux Vercel n'ont pas d'erreur nouvelle.
3. Maxime a noté l'heure de restauration possible dans la console Neon, et vérifié que l'environnement GitHub `production-migrations` n'accepte que `main`.
4. Aucun interrupteur n'est allumé pendant les fusions.
5. **Têtes gelées** : plus personne ne pousse sur les PR d'origine. Une PR modifiée après la répétition oblige à la refaire.

## Pour chaque lot

1. **Préparer** : `git fetch origin`, puis `bash docs/fusions/lot.sh <lot> <répétition>`. Le commit `<répétition>` est écrit en haut de #1180. L'outil refait chaque merge commit avec la vraie tête de la PR et la solution déjà essayée. Il s'arrête si `main`, une tête ou le contenu diffère.
2. **Ouvrir** : pousser `claude/fusion-<lot>` et ouvrir sa PR vers `main`.
3. **CI** : entièrement verte. Un test ignoré est signalé.
4. **PR empilées** : remettre leur base sur `main`. À faire avant la fusion : après, il n’y a plus de commits à comparer et GitHub peut refuser.
5. **Fusion** : « merge commit », jamais « squash » ni « rebase ».
6. **Déploiement** : réussi en production, sur le bon commit.
7. **Contrôle** : accueil et `/api/health` répondent, aucune erreur nouvelle dans les journaux, page du lot ouverte.
8. **PR d'origine** : toutes marquées « Merged ».

**Arrêt au moindre écart** : on ne passe pas au lot suivant, et Maxime est prévenu.

Le nom `claude/fusion-…` est voulu : la boucle roadmap a le droit de fusionner seule les PR `claude/lot[1-7]-*`.

## PR d'origine marquées « fusionnées »

GitHub marque une PR « Merged » dès que sa tête est contenue dans sa branche de base, même par une autre PR ([documentation](https://docs.github.com/en/pull-requests/reference/pull-request-merges#indirect-merges)). C'est déjà arrivé ici : #995, #997, #999, #1000 et #1001 ont été marquées en 3 secondes par la fusion de #1002.

- **PR basée sur `main`** : rien à faire.
- **PR empilée** : sa base est une autre branche, donc elle resterait ouverte. Il faut remettre sa base sur `main` juste avant de fusionner le lot. #996 et #998 ont suivi ce chemin.
- **Tête modifiée entre-temps** : la PR resterait ouverte, avec du travail non fusionné. D'où le gel des têtes.

## Pour les lots 2, 3, 4, 5 et 7 (une migration chacun)

1. Avant : lancer « Précontrôle Production (lecture seule) », et attendre 0 inachevée, 0 doublon, 0 orphelin.
2. Après la fusion : « Migrations Production » doit être vert (environ une minute).
3. Le déploiement peut d'abord échouer, car il attend la migration. L'ancienne version reste en ligne. Une fois la migration verte, relancer ce déploiement (« Redeploy »).
4. Ne lancer aucun import de cartes ni précontrôle pendant une migration.

Répété lot par lot sur PostgreSQL 18 avec 1 511 comptes et 150 048 lignes d'XP : moins de 2 secondes par migration, 9 tables ajoutées. Seul le lot 7 touche une table existante : deux colonnes vides sur `User`, sans changer ses données.

## Badges de tournoi : juste après le déploiement du lot 6

Sinon, **Discord annoncera d'anciens badges** au prochain tournoi terminé.

1. Fusionner le lot 6 quand aucun tournoi n'est sur le point de finir.
2. Essai, qui n'écrit rien : `POST /api/backfill/tournament-badges` avec `Authorization: Bearer <CRON_SECRET>`. Lire `missing`.
3. Exécution : même appel avec `?execute=true`. Aucun message n'est envoyé.
4. Refaire l'essai : `missing` vaut 0. Seulement ensuite, passer au lot 7.

## Les 8 lots

### Lot 1 : Garde-fous, serveur maison, corrections, rôles Discord

**40 PR** · aucune migration

- Garde-fous de la CI : [#1133](https://github.com/ZeyFro/gamenight/pull/1133) [#1056](https://github.com/ZeyFro/gamenight/pull/1056) [#1163](https://github.com/ZeyFro/gamenight/pull/1163) [#1110](https://github.com/ZeyFro/gamenight/pull/1110) [#1127](https://github.com/ZeyFro/gamenight/pull/1127) [#1251](https://github.com/ZeyFro/gamenight/pull/1251)
- Serveur maison et secours : [#1045](https://github.com/ZeyFro/gamenight/pull/1045) [#1048](https://github.com/ZeyFro/gamenight/pull/1048) [#1052](https://github.com/ZeyFro/gamenight/pull/1052) [#1053](https://github.com/ZeyFro/gamenight/pull/1053) [#1135](https://github.com/ZeyFro/gamenight/pull/1135) [#1182](https://github.com/ZeyFro/gamenight/pull/1182) [#1134](https://github.com/ZeyFro/gamenight/pull/1134) [#1142](https://github.com/ZeyFro/gamenight/pull/1142) [#1068](https://github.com/ZeyFro/gamenight/pull/1068) [#1125](https://github.com/ZeyFro/gamenight/pull/1125) [#1136](https://github.com/ZeyFro/gamenight/pull/1136)
- Corrections et textes : [#1064](https://github.com/ZeyFro/gamenight/pull/1064) [#1140](https://github.com/ZeyFro/gamenight/pull/1140) [#1179](https://github.com/ZeyFro/gamenight/pull/1179) [#1184](https://github.com/ZeyFro/gamenight/pull/1184) [#1188](https://github.com/ZeyFro/gamenight/pull/1188) [#1058](https://github.com/ZeyFro/gamenight/pull/1058) [#1050](https://github.com/ZeyFro/gamenight/pull/1050) [#1037](https://github.com/ZeyFro/gamenight/pull/1037) [#1102](https://github.com/ZeyFro/gamenight/pull/1102) [#1034](https://github.com/ZeyFro/gamenight/pull/1034) [#1071](https://github.com/ZeyFro/gamenight/pull/1071) [#1073](https://github.com/ZeyFro/gamenight/pull/1073) [#1074](https://github.com/ZeyFro/gamenight/pull/1074) [#1124](https://github.com/ZeyFro/gamenight/pull/1124) [#1083](https://github.com/ZeyFro/gamenight/pull/1083) [#1181](https://github.com/ZeyFro/gamenight/pull/1181) [#1123](https://github.com/ZeyFro/gamenight/pull/1123) [#1144](https://github.com/ZeyFro/gamenight/pull/1144) [#1185](https://github.com/ZeyFro/gamenight/pull/1185) [#1186](https://github.com/ZeyFro/gamenight/pull/1186)
- Rôles Discord : [#1122](https://github.com/ZeyFro/gamenight/pull/1122) [#1249](https://github.com/ZeyFro/gamenight/pull/1249) [#1041](https://github.com/ZeyFro/gamenight/pull/1041)

**À remettre sur `main` avant la fusion** : [#1251](https://github.com/ZeyFro/gamenight/pull/1251) [#1048](https://github.com/ZeyFro/gamenight/pull/1048) [#1052](https://github.com/ZeyFro/gamenight/pull/1052) [#1053](https://github.com/ZeyFro/gamenight/pull/1053) [#1135](https://github.com/ZeyFro/gamenight/pull/1135) [#1182](https://github.com/ZeyFro/gamenight/pull/1182) [#1124](https://github.com/ZeyFro/gamenight/pull/1124) [#1249](https://github.com/ZeyFro/gamenight/pull/1249).

**À vérifier après** : Ouvrir une soirée, voter, ouvrir son profil. Le serveur maison et les rôles Discord restent éteints.

### Lot 2 : Échanges de cartes, cosmétiques, assistant

**12 PR** · migration `20261224100000_card_trades`

- Cartes : échanges : [#1042](https://github.com/ZeyFro/gamenight/pull/1042) [#1044](https://github.com/ZeyFro/gamenight/pull/1044) [#1105](https://github.com/ZeyFro/gamenight/pull/1105) [#1128](https://github.com/ZeyFro/gamenight/pull/1128)
- Cosmétiques et boutique : [#1049](https://github.com/ZeyFro/gamenight/pull/1049) [#1054](https://github.com/ZeyFro/gamenight/pull/1054) [#1060](https://github.com/ZeyFro/gamenight/pull/1060) [#1143](https://github.com/ZeyFro/gamenight/pull/1143) [#1145](https://github.com/ZeyFro/gamenight/pull/1145) [#1062](https://github.com/ZeyFro/gamenight/pull/1062)
- Assistant : [#1046](https://github.com/ZeyFro/gamenight/pull/1046) [#1139](https://github.com/ZeyFro/gamenight/pull/1139)

**À remettre sur `main` avant la fusion** : [#1044](https://github.com/ZeyFro/gamenight/pull/1044) [#1054](https://github.com/ZeyFro/gamenight/pull/1054) [#1060](https://github.com/ZeyFro/gamenight/pull/1060) [#1143](https://github.com/ZeyFro/gamenight/pull/1143) [#1145](https://github.com/ZeyFro/gamenight/pull/1145) [#1062](https://github.com/ZeyFro/gamenight/pull/1062) [#1139](https://github.com/ZeyFro/gamenight/pull/1139).

**À vérifier après** : Boutique, cartes et personnalisation s'ouvrent. Aucun échange ni assistant visible.

### Lot 3 : Guerre des factions

**1 PR** · migration `20261224110000_faction_war`

- Factions : [#1047](https://github.com/ZeyFro/gamenight/pull/1047)

**À remettre sur `main` avant la fusion** : aucune.

**À vérifier après** : Aucune page nouvelle visible.

### Lot 4 : Mini-jeux et menu

**2 PR** · migration `20261224120000_mini_games`

- Mini-jeux et menu : [#1055](https://github.com/ZeyFro/gamenight/pull/1055) [#1066](https://github.com/ZeyFro/gamenight/pull/1066)

**À remettre sur `main` avant la fusion** : aucune.

**À vérifier après** : Menu sur téléphone et ordinateur. Aucun mini-jeu visible.

### Lot 5 : Profil et vocal

**2 PR** · migration `20261224140000_profile_status`

- Profil et vocal : [#1061](https://github.com/ZeyFro/gamenight/pull/1061) [#1057](https://github.com/ZeyFro/gamenight/pull/1057)

**À remettre sur `main` avant la fusion** : aucune.

**À vérifier après** : Profil d'un pote.

### Lot 6 : Badges de tournoi

**1 PR** · aucune migration

- Tournois : [#1043](https://github.com/ZeyFro/gamenight/pull/1043)

**À remettre sur `main` avant la fusion** : aucune.

**À vérifier après** : Puis le rattrapage des badges, avant le lot 7.

### Lot 7 : Tournois, accessibilité, corrections de recette, partage Steam, documents

**39 PR** · migration `20261227100000_steam_share_prompt`

- Tournois : [#1067](https://github.com/ZeyFro/gamenight/pull/1067)
- Accessibilité, guide, vitesse : [#1114](https://github.com/ZeyFro/gamenight/pull/1114) [#1121](https://github.com/ZeyFro/gamenight/pull/1121) [#1126](https://github.com/ZeyFro/gamenight/pull/1126) [#1141](https://github.com/ZeyFro/gamenight/pull/1141) [#1147](https://github.com/ZeyFro/gamenight/pull/1147) [#1146](https://github.com/ZeyFro/gamenight/pull/1146)
- Corrections trouvées pendant la recette : [#1208](https://github.com/ZeyFro/gamenight/pull/1208) [#1207](https://github.com/ZeyFro/gamenight/pull/1207) [#1204](https://github.com/ZeyFro/gamenight/pull/1204) [#1203](https://github.com/ZeyFro/gamenight/pull/1203) [#1209](https://github.com/ZeyFro/gamenight/pull/1209) [#1210](https://github.com/ZeyFro/gamenight/pull/1210) [#1211](https://github.com/ZeyFro/gamenight/pull/1211) [#1212](https://github.com/ZeyFro/gamenight/pull/1212) [#1213](https://github.com/ZeyFro/gamenight/pull/1213) [#1214](https://github.com/ZeyFro/gamenight/pull/1214) [#1215](https://github.com/ZeyFro/gamenight/pull/1215) [#1219](https://github.com/ZeyFro/gamenight/pull/1219) [#1220](https://github.com/ZeyFro/gamenight/pull/1220) [#1222](https://github.com/ZeyFro/gamenight/pull/1222) [#1223](https://github.com/ZeyFro/gamenight/pull/1223) [#1228](https://github.com/ZeyFro/gamenight/pull/1228) [#1229](https://github.com/ZeyFro/gamenight/pull/1229) [#1230](https://github.com/ZeyFro/gamenight/pull/1230) [#1231](https://github.com/ZeyFro/gamenight/pull/1231) [#1232](https://github.com/ZeyFro/gamenight/pull/1232) [#1243](https://github.com/ZeyFro/gamenight/pull/1243) [#1244](https://github.com/ZeyFro/gamenight/pull/1244) [#1246](https://github.com/ZeyFro/gamenight/pull/1246) [#1247](https://github.com/ZeyFro/gamenight/pull/1247) [#1248](https://github.com/ZeyFro/gamenight/pull/1248) [#1250](https://github.com/ZeyFro/gamenight/pull/1250)
- Documents et recette Docker : [#1072](https://github.com/ZeyFro/gamenight/pull/1072) [#1094](https://github.com/ZeyFro/gamenight/pull/1094) [#1183](https://github.com/ZeyFro/gamenight/pull/1183) [#1104](https://github.com/ZeyFro/gamenight/pull/1104) [#1202](https://github.com/ZeyFro/gamenight/pull/1202) [#1138](https://github.com/ZeyFro/gamenight/pull/1138)

**À remettre sur `main` avant la fusion** : [#1121](https://github.com/ZeyFro/gamenight/pull/1121) [#1126](https://github.com/ZeyFro/gamenight/pull/1126) [#1141](https://github.com/ZeyFro/gamenight/pull/1141) [#1147](https://github.com/ZeyFro/gamenight/pull/1147).

**À vérifier après** : Accueil, guide, confidentialité, « Jouer maintenant », fiche d'un pote, page de la Tour, clôture d'un vote, tournoi de familles.

### Lot 8 : Import des cartes

**1 PR** · aucune migration

- Import des cartes : [#1036](https://github.com/ZeyFro/gamenight/pull/1036)

**À remettre sur `main` avant la fusion** : aucune.

**À vérifier après** : Rien ne change à l'écran. En tout dernier, décision de Maxime.

**Hors du plan** : [#1200](https://github.com/ZeyFro/gamenight/pull/1200) (visuels, ne se fusionne pas), [#976](https://github.com/ZeyFro/gamenight/pull/976) (mise à jour de Prisma, à étudier à part), [#1059](https://github.com/ZeyFro/gamenight/pull/1059) (remplacée par #1140, à fermer) et la répétition #1180 (à fermer à la fin).

## Retour arrière

**D'abord le site** : Vercel, « Instant Rollback » vers le déploiement précédent. Immédiat, aucune donnée perdue, valable pour les 8 lots. Le reste peut attendre.

**Ensuite `main`**, seulement si le code doit en sortir. On annule toujours le dernier lot d'abord, par une PR avec CI verte :

| Lot | Annulation | Base de données |
|---|---|---|
| 1, 8 | `git revert -m 1 <fusion du lot>` | rien à faire |
| 6 | le même geste | les badges rattrapés et leur XP restent : ils sont mérités |
| 2, 3, 4, 5, 7 | le même geste, puis remettre les fichiers de migration (ci-dessous) | laisser les tables et colonnes : l'ancien code les ignore |

Pour les lots 2, 3, 4, 5 et 7, une annulation simple est refusée par le contrôle `immutable`, car elle efface une migration déjà appliquée :

```
git revert -m 1 --no-edit <fusion du lot>
git checkout <fusion du lot> -- prisma/migrations prisma/rollbacks
git commit --amend --no-edit
```

**Remettre un lot annulé** : annuler l'annulation (`git revert <commit d'annulation>`). Refusionner les PR ne ferait rien, car GitHub les croit déjà dans `main`.

**Retirer aussi les tables**, seulement si la migration elle-même pose problème, et jamais avant d'être revenu à l'ancien code. Les données de la nouvelle fonction sont perdues :

1. Exécuter `prisma/rollbacks/<nom>.sql` dans la console Neon, dans l'ordre inverse : `steam_share_prompt`, `profile_status`, `mini_games`, `faction_war`, `card_trades`.
2. Ne pas utiliser `prisma migrate resolve --rolled-back` : Prisma le refuse pour une migration réussie (P3012).
3. Avant de remettre la fonction : `DELETE FROM "_prisma_migrations" WHERE migration_name = '<nom>';`, puis « Migrations Production ». Sans cette ligne, les tables ne reviennent pas. Guide complet : [MIGRATIONS.md](MIGRATIONS.md).

**Une migration échoue** : ne rien fusionner d'autre et lire le journal. PostgreSQL a annulé la modification, l'ancienne version reste en ligne. Voir [MIGRATIONS.md](MIGRATIONS.md).

## Après le dernier lot

1. Vérifier que toutes les PR d'origine sont marquées « Merged », puis fermer #1180 et #1059.
2. Allumer les fonctions groupe par groupe, selon l'ordre de lancement d'[ALLUMAGES.md](ALLUMAGES.md).
3. Faire les essais de `RECETTE_V6.md` (#1104).
4. Avant d'activer des cartes : marquer les cartes exclusives. Au premier import, s'arrêter si « À mettre à jour » n'est pas à 0.
5. Annonce aux membres en tout dernier.

## Annexe : conflits et solutions

Déjà résolus dans la répétition ; `lot.sh` les recopie. Cette liste ne sert que si la répétition doit être refaite. Les autres PR passent sans conflit.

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
| [#1207](https://github.com/ZeyFro/gamenight/pull/1207) | `potes/[id]/layout.tsx`, `V6Profile.tsx` | garder tous les imports, dont `BannerFx` ; la fonction reçoit à la fois `avatarCard` et `highlights` |
| [#1214](https://github.com/ZeyFro/gamenight/pull/1214) | `confidentialite/page.tsx`, `guide/page.tsx` | garder `main` ; écrire « l’équipe de modération » dans l’un, « configurable par l’équipe d’administration » dans l’autre |
| [#1215](https://github.com/ZeyFro/gamenight/pull/1215) | `V6Frame.tsx`, `v6-nav.ts` et son test | garder le menu de `main`, ajouter `boosters` (facultatif) et `plusLinks(features.boosters)` ; 1 024 combinaisons dans le test |
| [#1220](https://github.com/ZeyFro/gamenight/pull/1220) | `tower/page.tsx` | ajouter le bloc « Mes contestations », garder `min-w-0` (#1209) sur la carte des défis de famille ; dans les tests, garder ceux de #1209 |
| [#1222](https://github.com/ZeyFro/gamenight/pull/1222) | `joueurs/page.tsx` | garder `<div>` au lieu de `<main>`, prendre les classes de #1222 pour la ligne du titre |
| [#1248](https://github.com/ZeyFro/gamenight/pull/1248) | `equipes/page.tsx` | garder tous les imports ; prendre la phrase de #1248 avec `dmAvailable`, en écrivant « joue à ton rythme » |
| [#1250](https://github.com/ZeyFro/gamenight/pull/1250) | `steam/callback/route.ts`, `ALLUMAGES.md` | garder tous les imports, et la ligne qui remet `steamSharePromptShownAt` à `null` ; garder les deux textes |
| [#1183](https://github.com/ZeyFro/gamenight/pull/1183) | `ALLUMAGES.md` | garder les deux textes |

**Huit retouches sans conflit visible**, regroupées dans un commit à la fin des lots 1, 2, 4 et 7 :

- #1102 : ajouter `# WHATS_NEW_LAUNCH_DATE=` avant `# WHATS_NEW_WINDOW_ENABLED=` dans `deploy/app-env.modele`.
- #1250 : ajouter `# STEAM_SHARE_PROMPT_ENABLED=` après `# STEAM_PLAY_XP_ENABLED=` dans le même fichier.
- #1143 : ajouter `# SEASON_THEME_ENABLED=` après `# SEASON_PASS_ENABLED=` dans `deploy/app-env.modele`.
- #1145 : dans `studio-items.test.ts`, chercher le premier titre dont l'identifiant ne commence pas par `theme-`.
- #1066 : dans `V6Frame.tsx`, ne garder qu'un import `prisma`.
- #1215 : dans `nav-links.test.ts`, ajouter `recap`, `factions`, `miniGames` et `ideas` à l’appel de `v6More`.
- #1222 : dans `FriendsPanel.tsx`, réduire sa condition à `pending_sent` ; dans `petits-defauts.test.tsx`, simuler `removeFriendAction` et attendre « Déjà ami ».
- #1222 : dans `CartesTabsBar.tsx`, retirer le calcul de défilement, que `TabLink` fait désormais.
