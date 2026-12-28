# Hébergement sur le serveur de Maxime — décision du 08/12/2026

**Statut : serveur préparé (23/12/2026), migration non commencée.** La migration des données et la bascule démarrent seulement quand la session principale (Claude) donne son « GO » écrit à Maxime, une fois l'application déclarée terminée.

## Principe retenu (validé par Maxime)
- **Serveur maison = principal** : il héberge le site Next.js, la base PostgreSQL et les tâches planifiées.
- **Vercel + Neon = secours** : Vercel reste déployé ; Neon reçoit une **copie continue** (réplication) de la base du serveur.
- **Une seule base fait foi** : celle du serveur. Jamais deux bases qui écrivent en même temps.
- **Bascule automatique** : Cloudflare surveille le serveur. S'il tombe (courant, internet), le trafic (site et interactions Discord) bascule vers Vercel, en **mode lecture / maintenance** (« retour bientôt »), sans écriture. Au retour du serveur, tout repasse dessus automatiquement.

## Préparation du serveur, faite le 23/12/2026
- HP Z800, 4 SSD en RAID matériel, Proxmox VE 9 à jour, accès à distance par Tailscale.
- Machine virtuelle Debian 13 (4 cœurs, 8 Go, 100 Go) avec Docker ; correctifs de sécurité automatiques.
- Toutes les 5 minutes, la machine virtuelle reconstruit l'image si `main` a changé. Première construction réussie. Le conteneur n'est pas démarré : il attend le fichier `/opt/gn/GO` et `/opt/gn/app.env`.
- Sauvegarde de la machine virtuelle chaque nuit (3 gardées), copie vers un PC hors du serveur. Restauration jamais testée.
- Alertes Telegram : RAID, stockage, machine virtuelle arrêtée, sauvegarde ou copie en retard, mise à jour en échec.

## Côté code
- Fait : `DATABASE_DRIVER=native` fait parler Prisma à un PostgreSQL ordinaire (vide = Neon, comme sur Vercel).
- Fait : hors Vercel, les liens Discord reprennent `AUTH_URL` si elle est en HTTPS.
- Fait : `GAMENIGHT_RUNTIME_MODE` dit si le serveur maison a le droit d'envoyer (voir « Mode isolé » ci-dessous).
- Images (galerie, preuves, bannières) : gardées sur le serveur, volume Docker `images` (`MEDIA_DIR=/images`, `src/lib/media-store.ts`), sans jeton Vercel. Sauvegardées chaque nuit avec la base (`images-*.tar`, 7 jours). Dépôt refusé sous 5 Go libres. Au 28/12/2026, aucune image n'existait sur Vercel Blob : rien à recopier.
- Fait (24/12) : délais sur tous les appels sortants, bail des crons renouvelé, 10 connexions PostgreSQL, aucune adresse `localhost` envoyée. Détail et reste à prouver sur la machine : [audit, § 8](AUDIT_SERVEUR_MAISON_20261220.md#8-état-au-24122026-lot-h04).
- Réglages propres au serveur, tous facultatifs :

| Variable | Valeur | Effet |
|---|---|---|
| `GAMENIGHT_LISTEN_HOST` | `0.0.0.0` dans un conteneur, sinon rien | Interface d'écoute ; `127.0.0.1` par défaut |
| `GAMENIGHT_MIGRATION_GATE` | `strict` | Refuse de démarrer si une migration manque dans la base |
| `HOSTING_STORAGE_LIMIT_BYTES` | taille allouée à la base | Sans elle, aucune alerte de stockage en `native` |

## Mode isolé (`GAMENIGHT_RUNTIME_MODE`)
Lu **hors Vercel seulement** ; Vercel garde son comportement. Règle unique : `src/lib/preview-safety.ts`.

| Valeur | Effet |
|---|---|
| `isolated` | essai : rien ne part |
| `primary` | serveur principal : envoie normalement |
| absente | comportement d'avant, donc **envoie** : toujours la définir sur le serveur maison |
| vide ou inconnue | isolée, par sécurité |

Bloqués en `isolated` : webhook Discord, toute écriture du bot (messages, MP, fils, rôles, salons, commandes), file de notifications, notifications push, toutes les routes `/api/cron` et `/api/backfill`, reconnexion forcée, panneau d'accueil, worker vocal. `/api/health` répond aussi 503.

**Non couvert par ce mode :**
1. **Réponse directe à une commande ou un bouton Discord** : elle est dans la réponse HTTP. Seule protection : ne pas pointer l'URL d'interactions du portail Discord vers le serveur isolé.
2. **Images** : sur le serveur, elles vont sur son disque ; les jetons Vercel Blob ne sont jamais utilisés tant que `MEDIA_DIR` est posé.
3. **Scripts lancés à la main** avec le jeton du bot (`register-discord-commands`, `register-tower-guild-commands`, `archive-orphan-threads`, `provision-tower-layout`) : ils ne lisent pas ce mode.
4. **Lectures et services externes** : lectures Discord, connexion OAuth, Steam, IGDB, DeepL. Aucun message, mais des quotas partagés avec la production.
5. **Notifications en attente** : créées pendant l'essai, elles restent dans la base et peuvent partir au passage en `primary`. Repartir d'une copie neuve de la base pour la bascule.

## Mode lecture seule (`READ_ONLY_MODE`)
`READ_ONLY_MODE=true` met GameNight en pause : les pages se lisent, rien ne s'écrit. Toute autre valeur : éteint. Lu sur Vercel **et** sur le serveur maison. Règle : `src/lib/read-only.ts`.

| Où | Pendant la pause |
|---|---|
| Pages | s'affichent, avec un bandeau « GameNight est en pause, retour bientôt. » |
| Actions du site | refusées ; la page revient avec « Ta dernière action n'a pas été enregistrée. » |
| Connexion Discord, liaison Steam | fermées, message de pause ; un membre déjà connecté le reste |
| Commandes et boutons Discord | réponse privée « en pause », y compris `/aide` et `/profil` |
| Crons, backfills, file de notifications, bot, webhooks, push, worker vocal | arrêtés (routes : 503) |
| Images Blob | affichées ; ajout et suppression refusés |
| `/api/health` | répond toujours |

Trois protections : refus poli à l'entrée, tâches coupées, puis client Prisma qui refuse toute écriture. Sur la base de secours, ajouter une **quatrième** : donner à l'application un rôle PostgreSQL qui n'a que `SELECT`. L'application a été essayée ainsi en local.

**À savoir**
- **Allumer** : sur Vercel, changer la variable **puis redéployer** ; sur le serveur, redémarrer. La bascule Cloudflare ne change pas la variable : le Vercel de secours doit donc avoir `READ_ONLY_MODE=true` en permanence.
- **Échéances** : une soirée dont le vote se termine pendant la pause se clôture à la reprise, pas avant.
- **Se déconnecter** reste possible, mais on ne peut pas se reconnecter avant la reprise.
- **Scripts lancés à la main** (`scripts/`) : non couverts.
- **Nouveau code** : une écriture faite pendant l'affichage d'une page doit s'arrêter si `isReadOnlyMode()`. Une nouvelle action ou route est vérifiée toute seule par `src/lib/read-only.integration.test.ts`.

## Reste à faire avant le GO
- PostgreSQL sur le serveur, puis essai de l'application contre cette base (jamais fait).
- `/opt/gn/app.env` rempli par Maxime (dont `DATABASE_DRIVER=native`, `AUTH_URL` et `GAMENIGHT_RUNTIME_MODE=isolated` pour l'essai).
- Domaine et Cloudflare Tunnel.
- Surveillance extérieure « serveur injoignable ».
- Réplication vers Neon. Le mode lecture seule est codé (ci-dessus), jamais essayé sur Vercel.
- Bascule automatique : codée et essayée en local, jamais posée sur Cloudflare ([BASCULE_CLOUDFLARE.md](BASCULE_CLOUDFLARE.md)).

## À prévoir avant la migration
1. **Accès internet** : nom de domaine + HTTPS (exigé par Discord) via **Cloudflare Tunnel** (aucun port ouvert sur la box).
2. **Base** : copie Neon → PostgreSQL local (coupure de quelques minutes), puis réplication du serveur vers Neon.
3. **Tâches planifiées** : recréer sur le serveur les crons aujourd'hui lancés par cron-job.org (docs/CRONS.md).
4. **Discord** : mettre à jour l'URL des interactions du bot et les redirections OAuth (portail développeur) vers le nouveau domaine.
5. **Variables d'environnement** : recopier celles de Vercel (docs/ALLUMAGES.md), sans jamais les commiter.
6. **Sauvegardes** : sauvegarde automatique chaque nuit, stockée **hors du serveur**, et test de restauration.
7. **Fiabilité** : onduleur, mises à jour régulières, supervision (alerte si le site ne répond plus).
8. **Mode lecture côté Vercel** : `READ_ONLY_MODE=true` (voir « Mode lecture seule »), puis redéployer.

## Ordre proposé (le jour du GO)
Guide pas à pas : [GUIDE_JOUR_J.md](GUIDE_JOUR_J.md), à suivre seulement après le GO.
