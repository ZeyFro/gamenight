# Journal opérateur — 30 novembre 2026 (et relevés des 29/11 au 01/12)

> Déplacé depuis [docs/ETAT.md](../ETAT.md) le 01/12/2026 pour que l'état reste lisible
> (~35 Ko au lieu de 93 Ko). **Aucune information n'a été supprimée** : ce journal contient
> les relevés bruts, les SELECT collés, les inventaires et les preuves intégrales tronquées
> dans ETAT.md. La source de vérité des statuts reste [docs/ETAT.md](../ETAT.md) ; les lignes ✅
> sont dans [docs/ETAT_VERT.md](../ETAT_VERT.md).

## Relevés de tête (avant le tableau)

### Contrôle différé C050 — 01/12/2026, 07:27 Paris

- Contrôle exécuté à la reprise de 07:27, et non aux créneaux prévus de 00:15/00:30 : aucune observation rétroactive de ces créneaux n'est revendiquée.
- Neon Production `br-super-cell-b1ukvk08`, transaction READ ONLY : `SELECT "seasonName", count(*) FROM "TowerSeasonAward" GROUP BY "seasonName"` renvoie zéro ligne, donc aucune récompense S3 observée à cette heure. Le cahier indique zéro défi récompensé en S3 et un premier palmarès S1 : aucune panne déduite de cette absence.
- Vercel : `TOWER_CHALLENGES_ENABLED=true` et `TOWER_SEASON_AWARDS_ENABLED=true`, toutes deux Plain ; aucune variable modifiée. Recherche des journaux `notification-executor` sur les trente dernières minutes : aucun résultat. Les journaux de 00:15/00:30 sont hors rétention Hobby au moment du contrôle : le déclenchement de cette nuit n'est pas prouvé par ce relevé.
- C050 et C052 restent dans leur état canonique existant, fondé sur la décision du 30/11 et les tests de simulation. Ce contrôle ne les revalide pas et n'invente aucune récompense réelle.
- #658, #660 et #661 n'ont pas été refusionnées. Aucune récompense créée, aucune écriture Neon ou Discord, aucun secret affiché. La seule automatisation C050 est supprimée après ce relevé différé ; les autres routines sont conservées.
- Blocage de publication de ce relevé : la CI de la PR documentaire #735 échoue dans le job `lint`, étape `npm audit --omit=dev --audit-level=high`, sur `cross-spawn` (avis GHSA-ghv9-86vm-4v8m, sévérité critical selon npm). La PR ne modifie que ce document : aucune correction de dépendance ni suppression du contrôle de sécurité dans cette reprise C050, aucune fusion avec CI rouge. Résultat conservé dans le run `46590707090`.


### Recette du 01/12/2026

- Melah, à 390 px : /, /tower et /bibliotheque chargent en HTTP 200 sans débordement visible. /sessions/new affiche « Introuvable » et ne produit pas de 500. Sur main, il n’existe pas de page /sessions/new : le formulaire se trouve sur /sessions et la route dynamique interprète new comme un identifiant.
- À 07:54 Paris, Discord demandait une reconnexion pour ZeyFro. C005, C011, C056, C123 et A02 conservent leurs relevés précédents. C059/C078 : Melah n’a trouvé aucune preuve d’un autre compte à voter. C086/D01 : aucun nouvel écran de consentement observé. C108/C111/C112 : aucune nouvelle preuve de bannière.

### Session Claude Code A du 30/11
- Bloc 0 vérifié : #670, #659, #639, #649, #642, #646, #640, #650, #658, #660 et #661 déjà fusionnées ; #673 fermée et sa branche supprimée.
- Fusionnées le 30/11 : #680 (relevés), #674 (B01-B05, migration session_name appliquée en Production, déploiement OK), #681 (C008 : grade Irregular synchronisé depuis le rôle Discord par booster-sync), #682 (C089/D15, B07 +10 % d’XP, B06). #671 fermée. Reste ouverte : #672 (docs Codex, non traitée).
- **Reste à faire (arrêt propre du 30/11, limite hebdomadaire)** :
  1. B01 : carte publique unique et éditée dans #🎮・soirées pour les soirées PUBLIC (aujourd’hui seul le ping du rôle de jeu y est posté : un seul jeu, rôle de jeu, au moins un abonné).
  2. B02 : empêcher plusieurs SEND par targetSlot (idempotence + test) ; seule la 2e carte « Soirée validée » est supprimée.
  3. B09 (conditions du vocal privé à T-30 dans PROCEDURES_PREUVES.md), C083 (suppression d’un projet par son auteur, fil privé), B05 (script des fils orphelins cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll, cmwuswnq).
  4. Bloc 4 audit (A04, A07, A08, A13, A15, A16) : non commencé (A04 : accueil et /tower lisent déjà la même fonction ; « Été · 2026 » vient du palmarès / droit du champion).
  5. Bloc 6 : sécurité S01-S12, import des rangs C102, traduction C095 : non commencés.
  6. Bloc 5 : relevé Vercel partiel (100 variables visibles sur 138 via le connecteur ; CLI absente). TOWER_SEASON_AWARDS_ENABLED non vue.
  7. Bloc 7 : 30/11 après 22:36, résultat du vote « La partie sans HUD » (C059) ; 1/12 après 00:15, vérifier "TowerSeasonAward" S3 · 2026 (C050) — #658, #660, #661 ont été fusionnées AVANT les récompenses : signaler tout écart (vérification programmée le 1/12 à 00:20).
  8. C020 : passée ✅ sur consigne, mais dans le cahier C020 = bouton « Remplacer » jamais vu (voir C078) : à remettre en 🟡 si la règle 3 s’applique.
- **Testeur** : réenregistrer les commandes Discord (/admin/discord-commands, mode execute : option jeu de /tower-admin ajouter, texte de /boost) ; puis C089/D15 (Melah voit badge, halo, cadre de ZeyFro ; ZeyFro sur /soutiens), C008 (Melah : « Rang : Irregular » sur /tower/palmares après booster-sync ; option : TOWER_IRREGULAR_DISCORD_ROLE_ID sur Vercel), B01-B05 (procédure dans les lignes B01-B05), commandes B06/C079 dans C078/C079.
- Bloc 1 : relevés du testeur navigateur des 29-30/11 (ZeyFro = admin et booster, Melah<3 = membre) reportés ci-dessous ; détail Neon dans l'issue #679.
- Bloc 3 (PR #682) : C089/D15 : correctif livré, preuve réelle attendue (causes : fiche `/potes/[id]` sans badge ni halo, mur filtrant les lignes de visibilité COMMUNITY, exclusifs boosters jamais attribués), B07 +10 % d’XP dans `awardXp`, B06 option `jeu` de `/tower-admin ajouter` ; commandes du testeur dans C078/C079 et ACTIVATION_TOUR.md. Réenregistrement des commandes Discord requis (manifeste modifié).

---

## Réconciliation opérateur — 30/11/2026 17:43 Paris

Main courant conservé pour tous les autres statuts : les relevés ci-dessous sont historiques (session de 00 h), non des preuves répétées cet après-midi. Le complément initial demandait C020 verte pour les commandes ; le cahier et le test la définissent comme le bouton Remplacer. C020 reste donc partielle selon la règle commune, sans affaiblir le test. Les échecs précédents du run 46322337497 (unitaires et tranche PostgreSQL 1) provenaient de cette différence de statut. Aucune relance identique ni correction applicative. Mise à jour de main dans la branche et conservation des lignes plus récentes, puis validation ciblée du compteur.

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

---

## Preuves intégrales des lignes non-✅

> Chaque preuve ci-dessous est celle d'origine, **avant** la limite de 300 caractères appliquée
> dans ETAT.md. Le texte de ETAT.md est un préfixe exact de celui-ci.

###  C003 

29/11 et 30/11 (3 essais) : aucune annonce dans #🎮・soirées pour une soirée publique « Prévue » ; 2 cartes « Soirée validée » dans le fil (l'une éditée, l'autre avec l'heure périmée) ; en base, 13 `targetSlot` avec plusieurs SEND dans `NotificationDelivery` (détail dans l'issue #679) ; fil supprimé avec la soirée : OK ; Tests verts : `lib/notification-executor.integration.test.ts` ; contrôle SQL en Production du 25/11 : 9 group…

###  C008 

❌ relevé 30/11 : rôle Irregular présent dans Discord (donné à Melah<3 par ZeyFro, 6 → 7 membres), /tower/palmares affiche "Rang : Régulars" ; corrigé dans PR #681 (synchro depuis Discord, cron `booster-sync`) puis cause constatée : la synchro ne tournait QUE dans `GET /api/cron/booster-sync` (cadence externe) et exige `DISCORD_BOOSTERS_ENABLED`, `TOWER_CHALLENGES_ENABLED`, `TOWER_IRREGULAR_GRANTS_ENABLED`, `DISCORD_BOT_TOKEN`, un lot rotatif de 100 membres, et un rôle résolu par `TOWER_IRREGULAR_DISCORD_ROLE_ID` sinon UN SEUL rôle non géré nommé exactement « Irregular » (casse et accents exacts, pas d’émoji ; doublon = rien) ; palmarès et profil lisent bien le grant via `getTowerPersonalProgress` ; ajout : synchro du membre à la connexion et au chargement de /tower/palmares (`syncMemberIrregularNow`, tâche `after()`, au plus 1 fois / 5 min, mêmes interrupteurs) ; Tests verts : `lib/tower-irregular-discord-sync.integration.test.ts`, `lib/tower-ranks.integration.test.ts`

###  C029 

À 07:33 Paris, la recette a enregistré un souvenir [TEST] dans /profil/lore/musee. /tower/palmares indique « Aucun défi validé cette semaine ». Relevé précédent : Aucun défi validé cette semaine (relevé testeur) ; Preuve automatisée : `lib/community-highlights.integration.test.ts`, `lib/tower-weekly-recap.integration.test…

###  C043 

Scénario #662 : `tournament-c043.integration.test.ts`, organisateur et inscrits, création, inscriptions, résu… Correctif de bannière #745 validé le 01/12/2026 vers 19 h 50 (Paris), Production `31209a2b` : [TEST] C043 Deadlock affiche « Inscriptions ouvertes » sur `/accueil-v2` et figure dans « À venir » sur `/tournois`, avec le même lien de fiche.

###  C078 

Bouton « Remplacer » jamais vu : aucun défi n'exige de jeu précis ; vote ZeyFro observé (voir C059) ; Preuve automatisée : `lib/tower-discord-votes.integration.test.ts` (2 tests C078 ajoutés), `lib/tower-challen… ; **B06 (30/11, Claude Code)** : cause du bouton jamais vu = aucun moyen de déclarer un jeu exigé (ni `/tower-admin ajouter`, ni packs, ni propositions ne remplissaient `gameId`) ; option `jeu:<appid Steam>` ajoutée à `/tower-admin ajouter`, preuve automatisée `lib/tower-challenge-replacement.integration.test.ts` (test B06) ; paramètres : ACTIVATION_TOUR.md « Commandes du catalogue »

###  C083 

Melah a vu l’organisateur, la date de fin, le fil public et l’état « Projet clôturé ». Le projet a disparu de /projets après suppression. Le bandeau du fil public a disparu, tandis que le message système est resté. ZeyFro n’a pas observé la confirmation. Relevé précédent : Projet créé, fil public dans #soirées ; preuve automatisée `lib/projects.integration.test.ts`. PR freebuff/c083-projets : projet clôturé affiché « Clôturé : plus de participants », « Clôturer » et « Supprimer » demandent une confirmation ; l'organisateur peut supprimer son projet (candidatures comprises) et la file supprime les fils Discord public et privé (`deleteThreadPermanently`) ; le fil privé n'est plus créé à la création mais à la PREMIÈRE validation d'un participant, et la page l'explique ; Tests verts : `lib/project-space-service.test.ts` (15), `lib/projects-rules.test.ts` (8)

###  C089 

Le relevé de nuit signale une preuve DOM du correctif booster. Le détail des contrôles du mur, du cadre, du halo et du cycle de retrait reste à joindre. Relevé précédent : /boost OK (« booster depuis le 28/11 »), rôle « Soutien de la Tour » et salons présents, badge visible par ZeyFro sur son propre profil ; Tests verts : `lib/booster-support.test.ts` ; essai réel à consigner ; **Correctif C089/D15 + B07 (PR bloc 3)** — causes : `/potes/[id]` ne rendait ni badge ni halo (seul `/profil` de soi-même), le mur excluait toute ligne de visibilité même COMMUNITY (`profileVisibility: { is: null }`), les exclusifs boosters exigeaient un droit jamais attribué ; +10 % d'XP ajouté dans `awardXp` (arrondi demi vers le haut). Preuve automatisée : `lib/booster-public-xp.integration.test.ts` (4 tests, échouent sans le correctif)

###  C093 

Le 01/12, 5 SEND Discord marqués SENT ont été créés après le déploiement #724 : 2 PROJECT_SYNC et 3 COMMUNITY_SYSTEM_ANNOUNCE. ZeyFro a relevé des erreurs terminales dans /admin/erreurs à 07:55. Relevé précédent : PR #613 : garde de non-contournement des imports Discord ; livraisons SENT dans Neon ; journal Vercel d'une n… Aucune cible n’a plus d’un SEND Discord en état SENT parmi les livraisons créées après le dernier déploiement. Ce relevé porte sur cinq livraisons et ne valide pas le parcours B02. Preuve automatique ajoutée le 01/12 (PR codex-style, `lib/session-announce.integration.test.ts`, test « C093 ») : soirée créée → mise en file par le producteur réel → executor réel avec le vrai résolveur SESSION et un client Discord simulé (aucun appel réseau) → ligne `announce` `SENT` avec `discordMessageId`/`discordChannelId`/`sentAt`, événement `SESSION`/`SESSION_CREATED`/`sourceId` de la soirée, `groupBy targetSlot` sans doublon (un seul SEND par cible) et date de la soirée présente dans le message posté. Deux messages Discord réels cités par Maxime : `1577380913376010240` (01/12 18:48) et `1576951262786756609` (30/11 14:21).

###  D15 

/boost OK (« booster depuis le 28/11 »), rôle « Soutien de la Tour » et salons présents, badge visible par ZeyFro sur son propre profil ; Tests verts : `lib/booster-support.test.ts` ; capture en Production ; procédure : PROCEDURES_PREUVES.md § D15 ; **Correctif C089/D15 + B07 (PR bloc 3)** — causes : `/potes/[id]` ne rendait ni badge ni halo (seul `/profil` de soi-même), le mur excluait toute ligne de visibilité même COMMUNITY (`profileVisibility: { is: null }`), les exclusifs boosters exigeaient un droit jamais attribué ; +10 % d'XP ajouté dans `awardXp` (arrondi demi vers le haut). Preuve automatisée : `lib/booster-public-xp.integration.test.ts` (4 tests, échouent sans le correctif)

###  A13 

Le relevé transmis par Maxime annonce ✅. Le détail de l’essai sur les participants par défaut et l’aide du rappel reste à joindre. Relevé précédent : Aide du rappel réécrite sans jeton : une phrase et un exemple concret ; les cases de participants ne sont plus cochées par défaut ; Tests verts : `src/app/sessions/rappel-personnalise-aide.test.ts`

###  A16 

Le relevé de nuit indique encore « Community leader » en anglais ; PR #736 en brouillon. Relevé précédent : Restes corrigés : accueil et accueil-v2 « Meilleure série en cours », classement des jeux titré en français (« Mon classement de jeux » au lieu de « Ma tierlist ») ; bibliothèque française depuis #568 ; Tests verts : `src/lib/vocabulaire-francais.test.ts`, `src/components/bibliotheque-vocabulaire.test.tsx`

###  A18 

Le relevé de nuit indique « kurwa » non masqué. Melah ne trouve pas de champ de nom d’affichage dans les paramètres, le compte ou la personnalisation ; le nom vient de Discord. Aucun changement de pseudo réalisé. Relevé précédent : Masquage livré : liste de mots par défaut + `PUBLIC_NAME_BLOCKED_WORDS`, « Joueur masqué » au classement, podiums, séries et Potes ; lien « Signaler ce pseudo au staff » vers la marche à suivre du guide (commande Discord « Signaler ») ; Tests verts : `src/lib/public-name.test.ts`

###  A19 

À 488 px avec ZeyFro : 9 onglets admin sur deux lignes et cibles de 44 px, sans débordement. À 390 px avec Melah : le navigateur est bien à 390 px mais affiche seulement la page 404. Relevé précédent : Les onglets passaient déjà à la ligne ; les libellés se coupaient mal au milieu des mots. `whitespace-nowrap` sur chaque onglet, et le parcours Playwright `scripts/recette-parcours.mjs` vérifie à 390 px : aucun débordement, les 9 onglets entiers à l'écran, cible ≥ 44 px (capture `mobile-onglets-admin.png`) ; Tests verts : `src/components/admin/AdminTabs.test.tsx`

###  S10 

/profil/compte propose l’export et la suppression avec confirmation. Aucun export ni suppression effectué. Aucune entrée observée dans AccountDeletionLog lors du relevé de 07:39. Relevé précédent : OK : chaque relation vers User classée et gardée par account-deletion-plan.test.ts (docs/SECURITE.md § S10)

###  A25 

Les six fils ciblés ne sont pas visibles dans la barre latérale Discord de Melah. Elle n’affiche que les fils actifs. Relevé précédent : Six fils ciblés supprimés après correspondance SQL/nom UI : cmx2a0kh, cmx29yr0, cmx29wxd, cmx24ifu, cmx0z0ll, cmwuswnq ; absents de la liste. Espace courant 1576678020738191410 de cmwuswnq préservé

###  A26 

Le relevé transmis par Maxime annonce ✅. Le détail de la vérification du libellé et de l’absence d’annonce reste à joindre. Relevé précédent : Le formulaire de création dit maintenant qu'une soirée publique n'est annoncée dans #🎮・soirées que si un jeu est retenu après le vote ; PROCEDURES_PREUVES § C003 le rappelle ; Tests verts : `src/app/sessions/visibilite-annonce.test.ts`

## Restes à faire intégraux des lignes non-✅

> Colonne « Reste » d'origine, avant la limite de 240 caractères appliquée dans ETAT.md.

### C008

TOWER_IRREGULAR_GRANTS_ENABLED absente du relevé Vercel du 30/11 (#679, 100/138 variables visibles) : à vérifier en premier. À revérifier par Melah<3 sur /tower/palmares après le passage du cron `booster-sync` (30 min) suivant le déploiement de #681 ; prérequis : `TOWER_IRREGULAR_DISCORD_ROLE_ID` renseignée (sinon repli sur le rôle nommé exactement « Irregular ») ; vérifier aussi les quatre grades/rôles dans Discord

### C053

⏳ Test non concluant (pas de jeu retenu, Melah<3 n'avait pas accepté) : à refaire ; 30/11 : vocal privé de soirée à T-30 non vu (B09) : conditions à établir par le code, reste à faire ; 30/11 : soirée privée à 2 votants annulée « 0 dispo et possède le jeu » : correctif livré (le vote compte comme présence, raison par joueur sur le badge et l’annonce d’annulation), preuve réelle attendue

### C078

Résultat du vote à la clôture (30/11 22:36). B06 : réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter titre:[TEST] Jeu exigé — Deadlock consigne:[TEST] Joue une partie de Deadlock et partage une capture de l'écran de fin avec ton code de preuve écrit dans le chat. Preuve postérieure à l'attribution, jamais réutilisée d'un autre défi. etages:1 jeu:1422450` ; un joueur possédant Deadlock tire ce défi (tirage aléatoire, 1 / 12 h), décoche « possédé », recharge /tower : bouton « Remplacer » attendu

### C079

Aucun défi mesurable attribué. Réenregistrer les commandes, puis ZeyFro tape `/tower-admin ajouter-mesure titre:[TEST] Steam — 30 minutes consigne:[TEST] Joue 30 minutes à Deadlock depuis l'attribution du défi. Validation automatique par ton temps de jeu Steam (profil public), plafonnée à 2 h par jour ; profil privé = preuve et vote. etages:1 mesure:temps appid:1422450 cible:30` (appid d'un jeu de SA bibliothèque Steam) ; tirage aléatoire, sans commande d'attribution ciblée ; puis le repli vote avec un profil privé

### C089

Correctif en attente de preuve réelle (jamais ✅ sans elle) : après déploiement et un passage du cron booster-sync, Melah<3 ouvre /potes/<id ZeyFro> et voit badge « Booster The Tower » + halo ; ZeyFro équipe « Cadre Soutien » dans /profil/personnalisation et Melah le voit ; /soutiens liste ZeyFro et AlexGG ; ZeyFro gagne une XP (ex. vote) et l’historique XP (/profil/historique ou XpEvent) montre +10 % (15 → 17). /boost : réenregistrer les commandes (description modifiée)

### C093

Écart : la lecture de production n’a pas été faite — aucun accès Neon en lecture seule (ni connecteur, ni CLI, ni `psql`) dans l’environnement de l’agent, donc les deux `discordMessageId` réels et l’unicité du SEND par `targetSlot` ne sont pas relevés en base. À exécuter si Maxime fournit cet accès. Le test prouve le comportement du code, pas l’état de la base de production. Corréler une même action avec le journal de la requête, le passage de l’executor et le message observé dans Discord.

### D15

Correctif en attente de preuve réelle (jamais ✅ sans elle) : après déploiement et un passage du cron booster-sync, Melah<3 ouvre /potes/<id ZeyFro> et voit badge « Booster The Tower » + halo ; ZeyFro équipe « Cadre Soutien » dans /profil/personnalisation et Melah le voit ; /soutiens liste ZeyFro et AlexGG ; ZeyFro gagne une XP (ex. vote) et l’historique XP (/profil/historique ou XpEvent) montre +10 % (15 → 17). /boost : réenregistrer les commandes (description modifiée). Preuve automatisée des cosmétiques ajoutée le 01/12 : `lib/booster-cosmetics-removal.test.ts` (5 tests) — boost terminé ⇒ plus aucun exclusif possédé ⇒ cadre « Soutien » plus rendu, choix conservé en base et réaffiché au retour du boost.

### S03

Correctif livré (branche claude/securite-signature-fraicheur) : fraîcheur ±300 s centralisée dans verifyDiscordSignature, test discord-signature.test.ts ; preuve attendue : un clic de bouton et /gamenight setup fonctionnent toujours en Production

### B01

Corrigé en partie dans PR #674 : le ping du rôle de jeu (seul message posté dans #soirées) est enfilé aussi à l'ajout de jeu, au tirage et à la clôture ; il exige un rôle de jeu unique et un abonné opt-in. Reste à faire : carte publique unique, éditée, dans #soirées pour les soirées PUBLIQUES (demande de Maxime), via la file. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : Melah s'abonne au ping du jeu, ZeyFro crée une soirée publique d'un seul jeu ; constater le ping du rôle dans #soirées, sans mention du créateur

### B02

Carte doublon (résumé enfilé en plus à la validation) supprimée dans PR #674, à prouver en réel. Idempotence livrée (PR B02) : cause des 26 `session-space-provision` : une fenêtre de 10 min = un nouvel événement = un nouveau SEND ; les synchronisations d espace de soirée (`rearm`) ré-arment désormais l unique ligne du slot. Invitations en doublon (`invite:<user>`, `creator-member`) : établi par le code, aucun 2e message Discord. Ces slots ne sont PAS des messages mais des synchronisations d appartenance au fil privé (`add_thread_member_verified` / `remove_thread_member_verified`, PUT idempotent, état lu à l exécution dans `resolveInviteSync` / `resolveCreatorThreadMembership`). Les SEND multiples viennent des rejeux voulus : ajout d invité (`addSessionInviteAction`), réinvitation / révocation, candidature acceptée, réessai créateur (`retrySessionCreatorThreadSyncAction`, occurrence aléatoire) ; `claimNextDelivery` abandonne les anciens PENDING/FAILED (SKIPPED) et un ancien SENT ne produit rien de plus. Le schéma « le plus récent survit » est donc conservé (rearm inutile) ; preuve réelle attendue ; slots déjà en double en base non nettoyés. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : clôturer le vote ; une seule carte « Soirée validée », éditée ; SQL de C003 sur la soirée

### B03

Corrigé dans PR #674, à prouver en réel : 0 vote + un seul jeu = retenu ; plusieurs = l'organisateur choisit (« Retenir ») ; aucun = reste en vote, annulation avec confirmation. Test (ZeyFro organisateur, Melah invitée non admin, après déploiement de #674) : soirée à deux jeux, aucun vote, échéance passée ; « Retenir » proposé, aucune annulation

### B09

Conditions établies par le code et écrites dans PROCEDURES_PREUVES.md § C053 étape 4 : pas de vocal pour une soirée PUBLIC (cas du 30/11, comportement voulu), ni en vote, ni sans invité actif, ni à moins de 2 personnes ; aucun bug de code constaté ; preuve réelle attendue avec une soirée privée ou sur candidature acceptée
