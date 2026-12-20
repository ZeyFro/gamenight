# H04.3 — Origine publique et isolement

Proposition : une origine HTTPS explicite pour les liens Discord et une politique de sécurité indépendante de la plate-forme. En l’absence de configuration maison, préserver la résolution Vercel et les blocages Preview. Une valeur locale ne doit jamais lever un blocage Preview. Ne pas déduire une origine publique des en-têtes d’une requête.

Le risque est de publier des liens pointant vers le mauvais hôte ou de laisser une copie de recette envoyer des messages. Avant ouverture, tester les invitations, MP, boutons, OAuth et Activity avec un serveur isolé. Conserver une seule instance émettrice. Ne pas toucher aux médias ni au cycle d’arrêt.

## Configuration proposée

| Cible | Origine | Mode |
|---|---|---|
| Vercel existant | Conserver VERCEL_PROJECT_PRODUCTION_URL ou VERCEL_URL | Variables nouvelles absentes |
| Preview | Domaine du déploiement | Protection prioritaire même si primary est hérité |
| Maison en recette | GAMENIGHT_PUBLIC_ORIGIN sur un domaine HTTPS isolé | GAMENIGHT_RUNTIME_MODE=isolated |
| Maison principale après bascule | GAMENIGHT_PUBLIC_ORIGIN sur le domaine public sans chemin | GAMENIGHT_RUNTIME_MODE=primary |

Le mode absent conserve le comportement historique. Sur la maison, vérifier la présence des deux variables avant lancement. Un mode inconnu active les protections Preview. Définir les valeurs au build et au démarrage. Une origine maison invalide supprime le lien. Le panneau garde son ancien domaine uniquement en compatibilité sans configuration et hors Preview. Les liens déjà publiés doivent être testés séparément.

Ce mode réutilise les gardes existantes. Il ne rend pas toute la base accessible en lecture seule et ne pilote ni la réplication ni l’élection du primaire. Garder les tâches externes et le worker vocal désactivés sur la copie. Le secours doit utiliser des droits SQL restreints. Pour revenir au comportement Vercel initial, retirer les nouvelles variables et redéployer après avoir arrêté les sorties du serveur maison.
