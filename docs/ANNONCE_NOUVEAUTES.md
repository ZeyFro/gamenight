# Annonce Discord des nouveautés (V01)

Page d'administration `/admin/nouveautes` : aperçu exact du message, puis « Annoncer » et une confirmation par serveur. Rien ne part tout seul, ni au déploiement ni par un cron. Le contenu vient de la dernière mise à jour visible de `src/lib/app-updates.ts` (voir [NOUVEAUTES.md](NOUVEAUTES.md)) : titre, date de la mise à jour (heure de Paris), une ligne par fonction **allumée**, lien de l'app.

## Interrupteur
`APP_UPDATE_ANNOUNCE_ENABLED` (exactement `true`), en plus de `V6_ENABLED` et `NEW_DESIGN_ENABLED`. Éteint : aucun lien dans l'administration, aucune annonce possible ; la page, réservée aux admins, dit seulement qu'elle est éteinte. Il ne dépend pas de `WHATS_NEW_WINDOW_ENABLED` : pour que les membres retrouvent la même chose dans l'app, allume la fenêtre avant d'annoncer.

Il faut aussi le bot (`NOTIFICATION_EXECUTOR_ENABLED`, `DISCORD_BOT_SESSION_ANNOUNCE_ENABLED`, `DISCORD_BOT_TOKEN`), un salon des soirées réglé et une adresse publique connue de l'app. Une Preview ou une instance isolée refuse.

## Garanties
- **Une fois par mise à jour et par serveur.** Le serveur est verrouillé pendant l'écriture ; si l'événement existe déjà, rien n'est enfilé. Un double clic, deux admins ou une relance ne renvoient donc jamais un message envoyé.
- **Aucune mention** : le message est un encart, avec `allowed_mentions` vide.
- **L'aperçu est ce qui part** : si une fonction s'allume ou si un texte change entre-temps, l'envoi est refusé, et la fenêtre de confirmation doit être fermée puis rouverte après relecture.
- **Un envoi en échec se relance** avec « Réessayer », sur cette page, sans être membre du serveur : même livraison, message d'origine, jamais si elle est envoyée, en attente ou en cours.
- Chaque demande est journalisée (`discord.app_update_announce`, `discord.app_update_retry`, `/admin/journal`) ; 10 demandes par minute et par admin.

## Limites
- Corriger un texte après l'annonce ne modifie pas le message Discord. Une fonction allumée après l'annonce ne peut être annoncée que par une nouvelle entrée dans `APP_UPDATES`, avec un nouvel `id`.
- Avant de réessayer, regarde si le message n'est pas déjà dans le salon. Limite générale de la file : si Discord accepte le message sans que sa réponse arrive, une nouvelle tentative peut le doubler.
- Éteindre l'interrupteur n'annule pas une annonce déjà enfilée.
