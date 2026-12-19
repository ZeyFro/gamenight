# Hébergement sur le serveur de Maxime — décision du 08/12/2026

**Statut : prévu, ne pas commencer.** La migration démarre seulement quand la session principale (Claude) donne son « GO » écrit à Maxime, une fois l'application déclarée terminée.

## Principe retenu (validé par Maxime)
- **Serveur maison = principal** : il héberge le site Next.js, la base PostgreSQL et les tâches planifiées.
- **Vercel + Neon = secours** : Vercel reste déployé ; Neon reçoit une **copie continue** (réplication) de la base du serveur.
- **Une seule base fait foi** : celle du serveur. Jamais deux bases qui écrivent en même temps.
- **Bascule automatique** : Cloudflare surveille le serveur. S'il tombe (courant, internet), le trafic (site et interactions Discord) bascule vers Vercel, en **mode lecture / maintenance** (« retour bientôt »), sans écriture. Au retour du serveur, tout repasse dessus automatiquement.

## À prévoir avant la migration
1. **Accès internet** : nom de domaine + HTTPS (exigé par Discord) via **Cloudflare Tunnel** (aucun port ouvert sur la box).
2. **Base** : copie Neon → PostgreSQL local (coupure de quelques minutes), puis réplication du serveur vers Neon.
3. **Tâches planifiées** : recréer sur le serveur les crons aujourd'hui lancés par cron-job.org (docs/CRONS.md).
4. **Discord** : mettre à jour l'URL des interactions du bot et les redirections OAuth (portail développeur) vers le nouveau domaine.
5. **Variables d'environnement** : recopier celles de Vercel (docs/ALLUMAGES.md), sans jamais les commiter.
6. **Sauvegardes** : sauvegarde automatique chaque nuit, stockée **hors du serveur**, et test de restauration.
7. **Fiabilité** : onduleur, mises à jour régulières, supervision (alerte si le site ne répond plus).
8. **Mode lecture côté Vercel** : interrupteur à coder pour refuser les écritures pendant une bascule.

## Ordre proposé (le jour du GO)
Guide pas à pas fourni par Claude au moment du GO.
