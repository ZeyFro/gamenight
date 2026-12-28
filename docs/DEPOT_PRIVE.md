# Passage du dépôt en privé (GitHub Free)

Étude du **28/12/2026**, sur `main` au commit `b6633d1a`. **Document seulement** : aucun workflow ni réglage n'a été changé, le dépôt n'a pas été basculé et aucun runner n'a été installé. Rien de ce qui suit n'a donc été essayé sur un dépôt privé.

## En bref

1. Sur GitHub Free, un dépôt privé perd la **protection de `main`** (règle « PR et CI obligatoires ») et les **secrets d'environnement** (`production-migrations`).
2. Au rythme des 30 derniers jours, la CI consomme environ **59 400 minutes**, pour **2 000 incluses**.
3. Sur Vercel Hobby, un dépôt privé ne déploie que les commits dont l'auteur est le propriétaire du compte Vercel.
4. **Recommandation** : prendre GitHub Pro (rend la règle de `main` et l'environnement), puis héberger la CI sur un runner à la maison, dans une VM séparée, **seulement après** la bascule.

## Ce qui casse

| Sujet | Aujourd'hui (public) | Privé, GitHub Free | Parade |
| --- | --- | --- | --- |
| Règle `main - PR et CI obligatoires` (PR obligatoire, `verify` et `immutable`, branche à jour, ni suppression ni `push --force`, conversations résolues) | Active | **Plus appliquée** : les ensembles de règles et les branches protégées en privé demandent Pro. Un push direct sur `main` déclenche alors Vercel Production et les migrations sans aucune CI. | GitHub Pro. Sans Pro : discipline seule (un garde local se contourne). |
| Environnement `production-migrations` (migrations, précontrôle, cartes) | Fournit `PRODUCTION_MIGRATION_DATABASE_URL` | Les secrets et protections d'environnement sont **ignorés**, et l'environnement n'est plus configurable. Le workflow devrait échouer à sa première étape (« Secret … absent ») tandis que la garde de build bloque le déploiement Vercel. | GitHub Pro. Sinon : secret de **dépôt** du même nom, mais alors lisible par tout workflow de n'importe quelle branche (dont celles poussées par les agents). |
| Environnement `neon-migration-test` (workflows `neon-test-*`, lancement manuel) | Secret et variables | Même effet | Les laisser en panne, ou les supprimer dans une PR à part. |
| Minutes Actions | Illimitées et gratuites | 2 000 par mois (voir plus bas) | Runner à la maison. |
| Machines `ubuntu-latest` | 4 cœurs, 16 Go | 2 cœurs, 8 Go : jobs plus longs, donc plus de minutes que mesuré ici (non mesuré) | Runner à la maison. |
| Jobs simultanés | 20 en Free | 20 en Free, 40 en Pro (inchangé par la bascule elle-même) | Sans objet. |
| Secret scanning et blocage au push de GitHub | Disponibles gratuitement | **Indisponibles** pour un dépôt privé de compte personnel (déduit des pages de disponibilité, voir Sources) | Gitleaks reste dans la CI (job `lint`, tout l'historique) : il détecte après le push, il ne bloque pas avant. |
| Alertes et mises à jour Dependabot | Actives | Restent actives ; les jobs Dependabot ne consomment pas de minutes. Les règles d'alerte personnalisées sont désactivées. Les PR Dependabot lancent la CI, qui consomme. | Rien. |
| CodeQL | Aucun workflow CodeQL dans le dépôt (réglage « code scanning » non lisible) | Indisponible sans Code Security | Rien à perdre si le réglage est éteint : à vérifier. |
| Déploiement Vercel | Collaboration gratuite pour un dépôt public | Voir « Vercel » | Voir « Vercel ». |
| Accès des agents et outils (Claude, Codex, Freebuff, ChatGPT) | Lecture anonyme possible | Chacun doit avoir un accès explicite (application GitHub autorisée sur ce dépôt, ou jeton). Toute lecture anonyme (URL « raw », clone HTTPS sans identifiants) échoue. | Vérifier l'autorisation de chaque application **avant** la bascule. |
| Serveur maison (`git fetch`) | Un clone anonyme suffit | Échec sans identifiants, y compris la reconstruction automatique hors dépôt | **Clé de déploiement en lecture seule**, propre à ce dépôt, posée et essayée **avant** la bascule. Elle n'est pas liée à une offre payante. |
| Workflow planifié « Tower team daily » | Gratuit | Environ 30 minutes par mois ; s'arrête si le quota est épuisé | Le remplacer par le minuteur du serveur quand il est en service. |
| Forks, étoiles, abonnés | 0 fork, 0 étoile | Sans effet | — |
| Pages, wiki | Désactivés | Sans effet | — |
| Stockage des artefacts | Gratuit | 500 Mo inclus. Relevé : 559 artefacts non expirés, **218 Mo**. | Surveiller ; la recette garde ses artefacts 7 jours. |
| Cache Actions | 10 Go | 10 Go | Rien. |

Restent possibles en privé sur Free : les PR en **Draft** (depuis mai 2025) et les clés de déploiement.

**La bascule n'efface pas le passé** : tout ce qui a été public a pu être copié. Un secret qui aurait figuré dans l'historique reste à changer.

### Vercel

La documentation Vercel dit que l'offre Hobby ne permet pas la collaboration sur un dépôt privé : l'auteur du commit déployé doit être le propriétaire du compte Vercel (compte Git relié).

- Sur les 30 derniers jours, les commits de `main` (premier parent) sont ceux de fusions faites sous le compte propriétaire, sauf 10 commits d’auteur `dependabot[bot]`.
- **Avant** : vérifier dans Vercel que le compte GitHub relié est bien celui qui fusionne.
- Une PR Dependabot fusionnée en « squash » ou « rebase » garde son auteur et serait bloquée : la fusionner par **commit de fusion**.
- Les messages de commit des agents portent des lignes `Co-Authored-By`. Des témoignages (non officiels) disent que cela peut suffire à bloquer ; la documentation Vercel n'en parle pas. **À vérifier sur le premier déploiement.**
- Les Preview des branches sont déjà coupées (`vercel.json`) : rien ne change de ce côté.

## Minutes Actions : chiffres réels

Relevé par l'API GitHub le 28/12/2026 sur les runs créés du **29/11 au 28/12** : 5 404 runs, 17 639 jobs exécutés (toutes les tentatives, jobs ignorés exclus), tous sous Linux. Chaque job est arrondi à la minute supérieure, comme le fait la facturation. La durée brute est de 49 159 minutes.

| Poste | Jobs | Minutes comptées | Durée moyenne |
| --- | ---: | ---: | ---: |
| CI : tests Postgres (4 tranches) | 5 901 | 33 564 | 5,2 min |
| Recette E2E | 1 234 | 5 976 | 4,3 min |
| CI : tests unitaires | 1 475 | 4 745 | 2,7 min |
| CI : typage | 1 475 | 3 041 | 1,6 min |
| CI : build | 1 476 | 2 991 | 1,6 min |
| CI : lint | 1 475 | 2 697 | 1,2 min |
| Migrations immutables | 1 741 | 1 837 | 0,2 min |
| Tower challenge rules | 908 | 1 837 | 1,5 min |
| CI : `verify` (agrégat) | 1 478 | 1 478 | 0,05 min |
| Tower team command | 355 | 1 128 | 2,7 min |
| Migrations Production, précontrôle, cartes, Tower daily, Dependabot, autres | 121 | 145 | — |
| **Total** | **17 639** | **59 439** | |

Une CI complète verte compte **31 minutes** (médiane) pour environ 6,5 minutes d'attente. Avec la recette, `immutable` et parfois les workflows Tower, un push sur une PR coûte de l'ordre de **40 minutes** : 2 000 minutes font environ **50 pushes par mois**, 3 000 environ 75.

La période relevée est une phase de construction intense (10 093 minutes le seul 26/12). Un mois calme coûtera moins, mais le quota gratuit tient en un jour ordinaire du rythme actuel.

Coût au même rythme, en restant sur les machines de GitHub (Linux 2 cœurs : 0,006 USD la minute) :

| Offre | Inclus | Dépassement | Environ |
| --- | --- | --- | --- |
| Free | 12 USD (2 000 min) | 57 400 min | 345 USD par mois |
| Pro | 18 USD (3 000 min) | 56 400 min | 340 USD par mois, plus l'abonnement |

Sans moyen de paiement, les jobs sont **bloqués** une fois le quota atteint : plus de `verify`, plus de migrations (et la garde de build bloque alors le déploiement). Avec un moyen de paiement, fixer un **budget avec arrêt** dans les réglages de facturation.

Pour réduire sans runner (à décider, non fait) : ne pas lancer la CI sur les Draft, fondre les deux workflows Tower dans la CI (près de 3 000 min), limiter la recette aux PR prêtes. Aucune de ces mesures ne suffit seule à tenir dans le quota.

## Tests sur un runner à la maison

GitHub ne compte pas les minutes des runners auto-hébergés (un tarif annoncé pour mars 2026 a été reporté ; à revérifier le jour de la bascule).

### Seulement après la bascule

La documentation GitHub dit qu'un runner auto-hébergé ne devrait presque jamais servir un dépôt public : n'importe qui peut ouvrir une PR depuis un fork, modifier un workflow et exécuter son code sur la machine. Ici, ce serait chez vous, à côté de la production. Une condition dans le YAML ne protège pas, puisque la PR peut la changer. La seule garantie est de **ne pas enregistrer le runner tant que le dépôt est public**, et de le désenregistrer avant tout retour en public.

En privé, le risque reste réel : les dépendances npm, les PR Dependabot et le code écrit par des agents s'exécutent sur le runner. D'où l'isolement.

### Montage proposé

- **Une VM dédiée aux tests**, distincte de la VM de production. Pas un conteneur sur le Docker de production, et jamais son `docker.sock` : un job qui a Docker est administrateur de sa machine.
- **Réseau** : réseau virtuel séparé, aucune entrée ; en sortie, HTTPS vers internet seulement. Bloquer le réseau local, la VM de production, l'hyperviseur et le stockage des sauvegardes. La règle se pose **hors** de la VM (hyperviseur ou pare-feu), sinon un job peut l'enlever.
- **Aucun secret** : ni `app.env`, ni URL Neon, ni jeton Discord ou Telegram, ni clé de déploiement. La CI n'utilise que des valeurs jetables. La base de test est celle du job.
- **Jobs éphémères** : runner `--ephemeral` (ou « just-in-time »), un seul job, puis retour de la VM à un instantané propre. L'outil qui réinitialise la VM et enregistre le runner vit **hors** de la VM : son jeton administre le dépôt et ne doit jamais y entrer.
- **Un job à la fois par VM** : les jobs Postgres publient le port fixe 55439 et se gêneraient. Avec une VM, les 6 à 10 jobs d'un push passent à la suite (environ 30 minutes) ; avec deux VM, environ la moitié.
- **Image préparée** : Docker, client `psql`, Node 22, bibliothèques de Playwright. Mises à jour automatiques du runner laissées actives.
- **Taille de départ** : 4 cœurs, 8 à 16 Go, 60 Go de disque par VM, à ajuster après mesure. Vérifier que le serveur les a sans affamer la production ; donner la priorité à la production.

### Ce qui reste chez GitHub

`migrate-production`, `precheck-production` et `cards-production` restent sur `ubuntu-latest` : leur secret n'a rien à faire sur une machine qui exécute du code de PR. Ensemble, environ 50 minutes par mois. Un runner enregistré sur un compte personnel peut être demandé par tout workflow du dépôt : relire toute modification de `.github/`.

### Activation (dans une PR future, après la bascule)

1. Passer les jobs de CI, `immutable` et la recette à `runs-on: ${{ vars.CI_RUNNER || 'ubuntu-latest' }}`. Variable absente : rien ne change.
2. Dépôt privé : préparer la VM, enregistrer le runner, poser `CI_RUNNER`.
3. Vérifier qu'une PR d'essai passe au vert, et que la VM de test ne joint ni la production ni le réseau local (essai à noter).
4. Serveur éteint ou en panne : supprimer `CI_RUNNER` pour revenir aux machines de GitHub (les minutes recomptent).

## Ordre de bascule

1. Décider : GitHub Pro ou non. Prix à lire dans Settings → Billing (non confirmé sur la page tarifs au 28/12).
2. Vérifier le compte GitHub relié à Vercel.
3. Poser la clé de déploiement en lecture seule sur le serveur et essayer un `git fetch`.
4. Autoriser les applications des agents sur le dépôt.
5. Fixer le budget Actions (ou accepter l'arrêt au quota).
6. Attendre qu'aucune PR avec migration ne soit en cours, puis passer le dépôt en privé.
7. Contrôler aussitôt : la règle de `main` est toujours marquée active ; le workflow « Précontrôle Production (lecture seule) » passe (il prouve que le secret est lu) ; la première fusion déploie sur Vercel.
8. Ensuite seulement, le runner.

Retour arrière : repasser en public rend les règles et les secrets d'environnement. Désenregistrer le runner **avant**.

## Non vérifié

- Réglages illisibles d'ici : environnements et leurs branches autorisées, secrets, variables, permissions Actions, applications installées, clés, facturation, code scanning.
- Offre actuelle du compte GitHub, et compte relié dans Vercel.
- Comportement réel à la bascule (règles, environnements, Vercel) : tiré des documentations.
- Durée des jobs sur 2 cœurs ou sur le serveur maison.

## Sources (consultées le 28/12/2026)

- [Facturation de GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [prix par minute et arrondi](https://docs.github.com/en/billing/reference/actions-runner-pricing) · [limites](https://docs.github.com/en/actions/reference/limits)
- [Machines hébergées : public et privé](https://docs.github.com/en/actions/reference/runners/github-hosted-runners)
- [Offres GitHub](https://docs.github.com/en/get-started/learning-about-github/githubs-plans) · [ensembles de règles](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets) · [environnements](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
- [Changer la visibilité d'un dépôt](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility)
- [Secret scanning](https://docs.github.com/en/code-security/concepts/secret-security/about-secret-scanning)
- [PR Draft sur toutes les offres](https://github.blog/changelog/2025-05-01-draft-pull-requests-are-now-available-in-all-repositories/)
- [Sécurité des runners auto-hébergés](https://docs.github.com/en/actions/reference/security/secure-use) · [référence des runners](https://docs.github.com/en/actions/reference/runners/self-hosted-runners)
- [Annonce de tarif reporté](https://github.blog/changelog/2025-12-16-coming-soon-simpler-pricing-and-a-better-experience-for-github-actions/)
- [Vercel : collaboration sur un dépôt privé](https://vercel.com/docs/deployments/troubleshoot-project-collaboration)
