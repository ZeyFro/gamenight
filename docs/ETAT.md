# État opérateur — 30 novembre 2026, 00 h 03 (Paris)

> Source de reprise demandée par Maxime le 29/11. Cette section prévaut sur l’archive historique ci-dessous. Une CI, un déploiement ou une lecture SQL ne remplace pas une preuve fonctionnelle. Aucun BLOC ETAT externe fourni pendant cette session.

## BLOC ETAT du Claude testeur — reçu le 30/11 (texte conservé)

C020 | 29/11 23:50 ZeyFro | ✅ /tower defi et /tower progression OK (Melah le 29/11 22:36, ZeyFro le 29/11 23:50)
C059 | 29/11 23:49 ZeyFro | 🟡 vote OK : compteur édité dans le même message, sans doublon, fil créé, 2e clic = « Ton vote est enregistré » (compteur à 1) | reste : résultat à la clôture (30/11 22:36)
C078 | 29/11 23:50 ZeyFro | 🟡 bouton « Remplacer » non observé : aucun défi avec jeu requis | reste : défi [TEST] avec jeu requis (B06)
C089/D15 | 29/11 23:53 ZeyFro | 🟡 /boost OK (booster depuis le 28/11), rôle « Soutien de la Tour » et salons présents | reste : rôle porté, badge et cadre sur le site, Mur des soutiens, +10 % d'XP (B07)
C003/C085/D09 | 30/11 00:00 ZeyFro | ❌ aucune annonce dans #soirées (B01), carte « Soirée validée » en double (B02), clôture sans vote = annulation (B03) ; édition de l'heure OK ; fils supprimés avec la soirée OK | reste : MP, mention du rôle du jeu
C006 | 30/11 00:10 | ⬜ en attente de la fusion de #640 (fenêtre d'accueil du site, pas un panneau Discord)

Note opérateur distincte : #640 est déjà fusionnée (`5e58f299`, 29/11 13:54 Paris) ; la ligne reçue ci-dessus est conservée telle quelle. La vérification fonctionnelle C006 reste à faire, pas une seconde fusion.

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
- **A01 partiel** : invitation Disboard vers `moderator-only` et deux invitations vers `sanction` révoquées. Tableau des invitations contrôlé : plus de cible `moderator-only` ou `sanction`. Invitation permanente existante vers bienvenue conservée. **Le réglage de destination propre à Disboard reste à reconfigurer et vérifier**, sa précédente invitation est révoquée.
- **A02 lecture bienvenue OK** : Régulars autorisé explicitement à « Voir le salon » et « Voir les anciens messages », envoi refusé (salon d’accueil). Aucune synchronisation globale de permissions. Routage des départs Koya encore à contrôler.
- **A06 déjà fait** : phrase « équipes et ascension en préparation » absente des messages visibles d’annonces et guide-de-la-tour (salons chargés depuis leur début). Aucun autre texte modifié.
- **A10 déjà absent** : règlement chargé depuis le début, aucun message YAGPDB anglais visible ; aucune suppression effectuée.
- **A11 en attente** : recherche TempVoice dans les rôles du serveur renvoie zéro rôle. Installation/intégration exacte, droits et parcours vocal restent à contrôler ; aucun Administrateur accordé.
- L’étiquette « Salon privé (verrouillé) » de général/qui-joue-ce-soir/présentations est visible pour Melah, mais **pas encore qualifiée comme bug ou non-bug** : comparaison complète des permissions et écriture non réalisées.
- Fils cmx2a0kh/cmx29yr0/cmx29wxd/cmx0z0ll : aucune suppression ; correspondance avec des identifiants Discord et présence du correctif « 2c » non établies. Ne pas deviner une cible.
- Branche distante `claude/relaxed-volta-apx0pv` supprimée après contrôle #657 CLOSED et absence de PR ouverte sur cette branche ; absence revalidée par 404 de la référence GitHub.

## Prochaine reprise

Finir A01 (configuration Disboard), Koya/A02, permissions des trois salons et TempVoice/A11, puis contrôle du relais forum. Pas de nouvelle clé Riot/Faceit créée : aucune procédure spécifique ni besoin concret identifié dans cette session. Ne répéter aucune ligne terminée. Routine existante mise à jour pour cette mission ; routines 22 h/08 h et tâche Windows non modifiées. Quota Codex non mesurable, aucune garantie de réserve de 10 %.

---

## Archive historique (états datés, ne pas utiliser comme état courant)

# État de reprise — 6 novembre 2026

> **Remplacé le 17 novembre 2026 :** « Neon Test puis Production avec accords séparés » et « un flag par jour » ne sont plus la règle. Voir [MIGRATIONS.md](MIGRATIONS.md) (migrations appliquées automatiquement après fusion) et [ACTIVATION_TOUR.md](ACTIVATION_TOUR.md) (Tour activée en une soirée). Les passages ci-dessous qui les décrivent sont historiques.

## Mise à jour du 20 novembre 2026 — état courant

- `main` = `6c0b25b` : les 33 PR du lot Tower 2.0 et du cahier v1.1 sont fusionnées, **aucune PR ouverte**. Chaque migration fusionnée pendant la chaîne des 19-20/11 a eu un run « Migrations Production » vert. Les paragraphes ci-dessous (6 novembre) sont **historiques**.
- Statut par sujet : [COUVERTURE_CAHIER.md](COUVERTURE_CAHIER.md) ; conditions de lancement : [CONDITIONS_REUSSITE_LANCEMENT.md](CONDITIONS_REUSSITE_LANCEMENT.md) (0 / 17 cochées) ; ordre d'activation : [ACTIVATION_TOUR.md](ACTIVATION_TOUR.md) ; plan : [PLAN-J14-20261201.md](PLAN-J14-20261201.md) (ouverture la semaine du 1er décembre 2026).
- **Interrupteurs : 85 variables `*_ENABLED` dans le code, toutes présentes dans `.env.example`, toutes OFF par défaut** (actives seulement si la valeur vaut exactement `true`). Aucun interrupteur n'est activé par le dépôt, aucun n'est vérifié en Production depuis ce dépôt.

Inventaire (ajouté le 20/11 : `ADMIN_DASHBOARD_V2_ENABLED`, `TEAM_RECRUITMENT_CRITERIA_ENABLED` et tous les interrupteurs v1.1 ne figuraient pas dans ce fichier) :

| Domaine | Variables |
| --- | --- |
| The Tower — les 4 interrupteurs du soir | `TOWER_CHALLENGES_ENABLED` · `TOWER_DISCORD_ANNOUNCE_ENABLED` · `TOWER_TEAM_DAILY_ENABLED` |
| The Tower — lot 2.0 et v1.1 | `TOWER_IRREGULAR_GRANTS_ENABLED` · `TOWER_CHALLENGE_REPLACEMENT_ENABLED` · `TOWER_CHALLENGE_PROPOSALS_ENABLED` · `TOWER_SEASON_AWARDS_ENABLED` · `TOWER_DISCORD_VOTES_ENABLED` · `TOWER_STEAM_AUTOVALIDATE_ENABLED` · `TOWER_ONBOARDING_PANEL_ENABLED` · `TOWER_DISCORD_PREFLIGHT_ENABLED` |
| Équipes, projets, profil | `TEAM_APPLICATIONS_ENABLED` · `TEAM_RECRUITERS_ENABLED` · `TEAM_RECRUITMENT_CRITERIA_ENABLED` · `TEAM_RIVALRIES_ENABLED` · `TEAM_CAPTAIN_HANDOVER_ENABLED` · `PROJECT_ORGANIZER_ENABLED` · `DISCORD_PROJECT_COMMAND_ENABLED` · `DISCORD_PROJECT_WRITE_ENABLED` · `DISCORD_TEAM_SPACES_ENABLED` · `PROFILE_VISIBILITY_ENABLED` · `PROFILE_CUSTOMIZATION_ENABLED` · `GAME_LEVELS_ENABLED` · `GAME_LEVELS_MATCHMAKING_ENABLED` · `GAME_PLATFORMS_ENABLED` |
| Soirées, tournois, roulette | `SESSION_VISIBILITY_ENABLED` · `TOURNAMENT_TEAMS_ENABLED` · `SESSION_CHRONICLES_ENABLED` · `SESSION_PREPARATION_ENABLED` · `SESSION_VIDEO_ENABLED` · `SESSION_SERIES_CANCEL_ENABLED` · `TOURNAMENT_PREDICTIONS_ENABLED` · `TOURNAMENT_SCORES_ENABLED` · `VOTE_VETO_ENABLED` · `ROULETTE_PLAYER_FILTER_ENABLED` · `WHO_PLAYS_TONIGHT_ENABLED` · `CALENDAR_SUBSCRIPTIONS_ENABLED` · `VOICE_PRESENCE_ENABLED` |
| Notifications, administration, Discord (rôles, signalement, boosters, connexions) | `NOTIFICATION_EXECUTOR_ENABLED` · `NOTIFICATION_CENTER_ENABLED` · `ADMIN_DASHBOARD_V2_ENABLED` · `DISCORD_ROLE_COMMAND_ENABLED` · `DISCORD_ROLE_SELF_CREATION_ENABLED` · `DISCORD_ROLE_AUTOCREATE_ENABLED` · `DISCORD_REPORT_COMMAND_ENABLED` · `DISCORD_BOOSTERS_ENABLED` · `DISCORD_CONNECTIONS_SCOPE_ENABLED` |
| Communauté et serveurs | `COMMUNITY_ISOLATION_ENABLED` · `COMMUNITY_PICKER_ENABLED` · `COMMUNITY_ADMIN_ENABLED` · `COMMUNITY_CHANNELS_ENABLED` · `COMMUNITY_AUTO_CREATE_ENABLED` · `COMMUNITY_SETUP_COMMAND_ENABLED` · `COMMUNITY_QUICK_POLLS_ENABLED` · `COMMUNITY_GAME_GRAVEYARD_ENABLED` · `COMMUNITY_EXPRESSIONS_ENABLED` · `COMMUNITY_HIGHLIGHTS_ENABLED` |
| Jeux et catalogue | `GAME_PREPARATION_TIME_ENABLED` · `FREE_GAME_FEED_ENABLED` · `STEAM_NOW_PLAYING_ENABLED` |
| Discord : annonces, MP, commandes | `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED` · `DISCORD_BOT_TOURNAMENT_ANNOUNCE_ENABLED` · `DISCORD_BOT_INSTANT_SESSION_INVITE_ENABLED` · `DISCORD_BOT_FREE_GAME_ANNOUNCE_ENABLED` · `DISCORD_DM_SESSION_ENABLED` · `DISCORD_DM_TOURNAMENT_ENABLED` · `DISCORD_DM_ROULETTE_ENABLED` · `DISCORD_THREAD_CLEANUP_ENABLED` · `DISCORD_THREAD_CLOSE_ON_END_ENABLED` · `DISCORD_SESSION_COMMAND_ENABLED` · `DISCORD_SESSION_WRITE_ENABLED` · `DISCORD_TOURNAMENT_COMMAND_ENABLED` · `DISCORD_TOURNAMENT_WRITE_ENABLED` · `DISCORD_PLAYER_COMMAND_ENABLED` · `DISCORD_PLAYER_WRITE_ENABLED` · `DISCORD_PROFILE_COMMAND_ENABLED` · `DISCORD_BOOSTER_ENABLED` |
| Site, sécurité, rétention, push | `GUIDE_V2_ENABLED` · `HOME_V2_ENABLED` · `PAGE_TITLES_ENABLED` · `PAGE_TITLES_DYNAMIC_ENABLED` · `SKIP_LINK_ENABLED` · `CSP_REPORT_ENABLED` · `RETENTION_CLEANUP_ENABLED` · `WEB_PUSH_ENABLED` |

Source de vérité : [issue #400](https://github.com/ZeyFro/gamenight/issues/400).
Les états CI sont des relevés ; relire les têtes et commentaires avant reprise.

## Dry-run Neon Test réellement réussi

#418 est fusionnée dans main, `b603dd03d398588f3a70086997f313af6e5dbbb1`.
[Run 42291255308](https://github.com/ZeyFro/gamenight/actions/runs/42291255308),
job migrate, tentative 1 : SUCCESS, après approbation standard de ZeyFro.
Le préflight Prisma natif et le runner ont vérifié le projet
`misty-tooth-45335023`, la branche `tower-migration-test-20261105`
(`br-snowy-snow-b1cggq2w`), la base `neondb`, l'endpoint direct et le rôle
`gamenight_test_migrator`, distinct du rôle applicatif, avec propriété/droits DDL.
TLS est requis par la configuration ; la version négociée n'est pas publiée.

Seulement deux migrations en attente, dans cet ordre :

1. `20261104140000_tower_team_membership_policy`, SHA-256
   `9f642e6200bef888669e9c058bf1623ad582cd2772ea5e433a7b78bfa596db8f`.
2. `20261105120000_tower_launch_channels_appeals_matchmaking`, SHA-256
   `e7782519fcdf5e9637f131fbd348ceb07c8f6f177dbe87f82ba9a18f6c94a9de`.

Le journal confirme DRY-RUN, aucune écriture. La lecture indépendante Work après
le run confirme 118 entrées Prisma, aucune inachevée et aucune entrée pour ces
deux migrations. [Preuve complète et sauvegarde](https://github.com/ZeyFro/gamenight/issues/400#issuecomment-6696087598).
La sauvegarde `backup-tower-migration-test-20261106` (`br-purple-mud-b1nt0tfi`)
est ready, enfant de la cible, no_compute, point `0/2A355C30` ; limite 10 branches.
**La restauration reste à éprouver séparément.** Ne modifier/supprimer aucune
sauvegarde ni créer une branche pour contourner la limite.

Work a configuré environnement protégé main/ZeyFro, rôle et secret. Les refus
API Cloud pour approbation/listes de secrets ne prouvent pas leur absence.
Ne pas recréer ces ressources. Aucun secret à demander dans le chat.

## PR et dépendances

- #370 `6cff66b` : réouverture d'une équipe dissoute refusée, limite de créations
  couverte, index conservé sans réécriture SQL. 23 tests locaux ; CI verte.
- #406 `23ba5a8` : correctif roulette et B14, puis fixtures VAPID P-256 et
  restauration des environnements de test T4/T5. CI générale, rules/storage et
  Preview vertes. Compatibilité stricte avec #325 à simuler sur copie jetable.
- #396 `e582df3` : trois défauts corrigés, contre-tests conservés, 51 tests
  PostgreSQL revalidés et CI verte ; PR encore Draft.
- #407 `6ec348d` : arbitre fixe configuré à l'avance, journalisé et gelé pendant
  une contestation ouverte ; cas OWNER réservé à cet arbitre, délai 24 h après
  annonce effective. 114 tests ciblés et 3 707 en suite locale, CI verte.
  Migration `20261106150000_tower_fixed_arbiter` uniquement locale, hors du
  périmètre des deux migrations autorisées à préparer.
- #408 `0e9ff59` et #416 `3f2702f` : parents intégrés, respectivement 60 et 81 tests
  ciblés, CI vertes. #416 reste empilée sur #408 ; aucun enregistrement Discord.
- #415 (préflight local), #417 (podium en lecture seule) et #413 (documentation)
  sont des lots autonomes sans migration : intégrer main, vérifier le périmètre,
  tests/typage/lint/CI et revue indépendante avant Ready. Le propriétaire a
  autorisé ce Ready ciblé ; aucune fusion automatique. SHA et résultats dans #400.
- #395 et #414 fermées sans fusion ; exclusion des comptes de test retirée,
  aucune API OpenAI payante ni activation de pilote payant.

## Ordre obligatoire et prochaine reprise

1. Préparer dans une PR Draft un workflow manuel distinct d'application de #370
   puis #406 sur Neon Test. Le runner applique tous les dossiers présents :
   stage118+370 seul, contrôle après119, ajout406 seulement ensuite et contrôle120.
   Vérifier checksums, schéma, données, rôle et TLS avant/après chaque étape.
   Aucun apply tant que revue, restauration, contrôles et accord distinct manquent.
2. #370 et #406 ne sont pas fusionnées ; aucune migration de ces PR appliquée
   à Neon Test ou Production au dernier relevé. Production option B : préparation
   seulement après validation Neon Test, autorisation Production séparée.
3. #325 appartient exclusivement à Claude Code. Le jalon officiel exige
   **#370 ET #406 fusionnées sur main ET leurs migrations appliquées en Production**.
   Alors seulement annoncer : « #370 et #406 mergées et migrées, #325 peut passer
   en phase 4 ». Après ce jalon, ne fusionner aucune autre PR contenant une
   migration tant que #325 n'a pas été migrée. Claude seul attribuera ses nouveaux
   horodatages réels ; ne pas contourner le garde chronologique ni modifier #325.
4. Recette/OAuth, Discord/Atlas/rôles/bots, catalogue/flags/activation/bêta :
   configuration autorisée, intégrations et preuves de vrais membres encore
   nécessaires. Tests locaux/Preview ne valent pas recette réelle ni ouverture.

Les répétitions SQL antérieures étaient sur PostgreSQL fictif local :118→119→120,
puis121 pour #407. Elles ne sont pas des migrations distantes. Aucun merge,
Ready hors du lot autorisé, migration distante, variable Vercel, flag ou action
Discord effectué par cette préparation. Quota réel non mesurable : cible10 %
non garantie ; poursuivre utilement sans boucle ni relance inutile.

#410 a été fusionnée historiquement dans une ancienne branche documentaire,
mais son UI n'est pas dans main. Son historique est préservé et aucun fichier UI
n'est importé par #413 ; réintégration séparée à prévoir selon plafond de PR.
