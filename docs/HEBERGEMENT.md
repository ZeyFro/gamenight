# Hébergement : rester en gratuit, surveiller, savoir partir

> Décision de Maxime (Q11–Q12, 23/11/2026) : **rester sur les offres gratuites** de Neon et de Vercel, avec une **alerte avant saturation**, et préparer une **migration future vers un serveur local ou OVH**. Chiffres détaillés : [CAPACITE.md](CAPACITE.md).

## 1. Les limites des offres gratuites

| Service | Limite | Ce qui se passe au-delà | Relevé |
| --- | --- | --- | --- |
| Neon (base de données), offre gratuite | 100 heures de calcul par mois | La base **s'arrête** jusqu'au mois suivant : le site ne répond plus | ≈ 48 h le 22/11 pour 10 comptes |
| Neon | 1 Go de stockage | Les écritures sont **refusées** | 22 Mo le 22/11 |
| Vercel Hobby (site) | 4 heures de calcul actif par mois, 1 million d'appels de fonctions, 100 Go de transfert | Le site peut être **coupé jusqu'à 30 jours** | Voir le tableau de bord Vercel → Usage |

## 2. L'alerte avant saturation

Objectif : prévenir Maxime **avant** l'arrêt, à 70 % puis 90 % d'une limite, pour avoir le temps de réagir (purge, réduction des tâches planifiées, ou changement d'offre).

- **Neon** : lire la consommation du mois par l'API officielle de Neon (lecture seule), comparer aux limites, et poster un message dans le salon staff par la file de notifications existante. La clé nécessaire et son risque : voir plus bas.
- **Vercel** : le tableau de bord envoie déjà des e-mails à l'approche des limites Hobby. Vérifier dans **Settings → Billing / Usage** que les notifications d'usage sont activées pour l'adresse de Maxime.
- **Où** : une tâche planifiée protégée (`CRON_SECRET`), une fois par jour, comme les autres tâches (liste dans [CRONS.md](CRONS.md)).

État : **codé** (`HOSTING_ALERT_ENABLED`, route `GET /api/cron/hosting-usage`) pour la **taille de la base** : 200 sous 70 % de la limite, **503 au-delà**, ce qui fait prévenir par e-mail le moniteur externe (cron-job.org traite tout code hors 2xx comme un échec). Lecture seule, aucune clé supplémentaire.

**Une mesure illisible répond aussi 503** (`{"status":"unknown"}`) : quand le quota est épuisé, la base ne répond plus, et « ok » cacherait la panne.

### Temps de calcul Neon (éteint par défaut)

100 h CU par mois sur l'offre gratuite : la limite la plus proche. Il n'existe **aucune lecture par SQL** ; seule l'API Neon le donne (`GET …/projects/{id}`, champ `compute_time_seconds`, valeur approchée selon Neon ; la lire ne réveille pas la base). Les historiques de consommation de l'API sont refusés à l'offre gratuite.

| Variable | Rôle |
| --- | --- |
| `HOSTING_COMPUTE_ENABLED=true` | allume la mesure (avec `HOSTING_ALERT_ENABLED`) |
| `NEON_API_URL` | adresse de base de l'API Neon (jusqu'à `/api/v2`), recopiée depuis la référence d'API officielle de Neon ; `https` obligatoire |
| `NEON_API_KEY` (Sensitive) | clé d'API Neon **limitée au projet** |
| `NEON_PROJECT_ID` | identifiant du projet (Neon → Settings) |
| `HOSTING_COMPUTE_LIMIT_CU_HOURS` | facultatif, 100 par défaut |

**Le risque, à accepter ou non par Maxime** : Neon n'a **pas de clé en lecture seule**. Une clé limitée à un projet ne peut pas supprimer le projet, mais peut **tout modifier et effacer à l'intérieur** (branches, bases). Une clé personnelle peut tout. Le code ne fait qu'un `GET`, mais la même clé volée permettrait le reste. Sans cette clé, rien ne change : relever **Neon → Billing** chaque semaine ([SEMAINE_1.md](SEMAINE_1.md)), alerte à 70 h.

**Pas vérifié** (aucun appel réel) : que l'offre gratuite renvoie bien le champ, et qu'un compte gratuit puisse créer une clé limitée au projet (les clés de projet se créent dans une organisation, par un administrateur). Premier essai : appeler la route à la main et comparer avec Neon → Billing.

## 3. Partir plus tard vers un serveur local ou OVH

Le code ne dépend d'aucun service propriétaire indispensable : Next.js tourne sur n'importe quel serveur Node.js, et la base est un PostgreSQL standard.

| Élément | Aujourd'hui | Sur un serveur local ou OVH (VPS) |
| --- | --- | --- |
| Site Next.js | Vercel | `npm ci && npm run build && npm start` derrière un proxy HTTPS (Caddy ou Nginx avec Let's Encrypt) ; ou une image Docker. Node.js 22. |
| Base PostgreSQL | Neon (Francfort) | PostgreSQL 18 sur le serveur (comme Neon), ou base gérée OVH. Copie : `pg_dump` depuis Neon, `pg_restore` vers la nouvelle base, puis `prisma migrate deploy` pour vérifier. |
| Tâches planifiées (`/api/cron/*`) | Service externe | `cron` du serveur appelant les mêmes adresses avec `Authorization: Bearer <CRON_SECRET>`. |
| Travail après réponse (`after()`) | Fonctions Vercel | Fonctionne aussi sur un serveur Node classique. |
| Fichiers (bannières) | Vercel Blob | Dossier du serveur ou stockage objet compatible S3 (OVH Object Storage) ; adaptation du code de stockage nécessaire. |
| Variables d'environnement | Vercel | Fichier d'environnement du serveur (jamais dans le dépôt), mêmes noms. |
| Discord | URL Vercel | Changer dans le portail Discord : l'URL de redirection OAuth (`/api/auth/callback/discord`) et l'URL des interactions (`/api/discord/interactions`). |
| Domaine | `*.vercel.app` | Un nom de domaine à soi (environ 10 € par an), pointé vers le serveur. |

**Coût indicatif** : un petit VPS OVH (2 cœurs, 4 Go) coûte environ 5 à 10 € par mois et suffit pour plusieurs centaines de membres actifs. À revérifier au moment du choix.

**Ordre conseillé le jour venu** : 1. louer le serveur et y installer PostgreSQL ; 2. copier la base pendant une heure creuse ; 3. déployer le site avec les mêmes variables ; 4. tester sur une adresse provisoire ; 5. basculer le domaine et les URL Discord ; 6. garder Neon et Vercel une semaine en secours, puis les fermer.
