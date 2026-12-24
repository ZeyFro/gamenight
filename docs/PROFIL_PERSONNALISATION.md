# Personnalisation du profil

Interrupteur : `PROFILE_CUSTOMIZATION_ENABLED` (OFF par défaut, actif seulement si la valeur vaut exactement `true`).
Migration additive : `20261118131300_profile_customization` (enum `ProfileEntitlementSource`, tables `ProfileEntitlement`,
`ProfileCustomization`, `UserProfileEffectsPreference`). Sans la migration, activer le flag casse la page : appliquer la migration d'abord.

## Principe

Données de présentation uniquement : aucun élément ne donne d'étage, d'XP, de priorité, de vote renforcé ni de droit.
Le catalogue (`src/lib/profile-cosmetics.ts`) est du code : un membre ne saisit jamais de CSS, de couleur ni d'URL, il choisit
des identifiants. Les styles sont des classes `pc-<id>` définies dans `src/app/profile-cosmetics.css`.

## Éléments

Couleurs et dégradés du pseudo, thèmes de carte, cadres animés, bannières animées (dégradés CSS, pas d'URL), effets
(brillance, flammes, particules), titre sous le pseudo, vitrine de 3 à 6 badges débloqués, effets d'entrée.

## Obtention

| Mode | Source | Achetable |
|---|---|---|
| SHOP | boutique XP existante (`buyShopItem` débite `xpBalance`, jamais `xpTotal`) ; ligne `CommunityMemberCosmetic` | oui |
| SHOP, `retired: true` | plus en vente (`banner-aurora`, `banner-nebula`, décembre 2026) ; les acheteurs la gardent, l'équipent et l'affichent : ne jamais supprimer l'entrée du catalogue | non |
| EARNED | règle sur étages, grade, saisons terminées, tournois remportés, défis validés ; ligne `ProfileEntitlement` (source EARNED), jamais retirée | non |
| BOOSTER | drapeau d'éligibilité `booster-support` (`ProfileEntitlement`, source BOOSTER) ; exclusifs affichés tant que le drapeau est actif | non |

- `syncEarnedEntitlements(userId, communityId)` est idempotent ; il est appelé à l'ouverture de `/profil/personnalisation` et
  exposé pour les événements (fin de saison, victoire de tournoi, validation de défi).
- `grantProfileEntitlement` / `revokeProfileEntitlement` : attribution staff (source GRANT) et drapeau booster (source BOOSTER).
  La source `PREMIUM` est réservée à un futur VIP : aucun paiement n'est implémenté, elle est refusée.
- Irregular : attribution manuelle du staff ; l'élément `name-violet` s'attribue avec `grantProfileEntitlement` (source GRANT),
  jamais déduit des étages.

## Vie privée et visibilité

`loadProfilePresentation(viewerId, ownerId)` appelle `canViewPote` (communauté, `PROFILE_VISIBILITY_ENABLED`) AVANT toute lecture
des données du propriétaire. Profil masqué ou hors communauté : `null`, rien ne fuit. La vitrine n'affiche que des badges réellement
débloqués (contrôlé à l'écriture et à la lecture).

## Accessibilité et performance

- Spectateur : préférence `UserProfileEffectsPreference` (sans ligne = effets activés) et `prefers-reduced-motion` coupent toutes
  les animations et masquent les couches décoratives ; couleurs et dégradés statiques restent.
- Contraste vérifié par test (≥ 4,5:1 sur les fonds de l'app, texte clair sur chaque thème de carte).
- Le pseudo reste un texte réel ; cadres, bannières et couches sont `aria-hidden` ; titre et badges de la vitrine sont du texte.
- CSS seul (`transform`, `opacity`, `background-position`), aucun JS ni dépendance. `forced-colors` revient aux couleurs système.

## Bannière importée : animation à partir du niveau 5

Interrupteur `BANNER_ANIMATION_LEVEL_ENABLED` (OFF par défaut), sans migration ni dépendance. Ne concerne pas les bannières
décoratives ci-dessus (CSS). Sous le niveau 5, le site affiche la PREMIÈRE image de la bannière ; `User.bannerUrl` et le fichier ne
sont jamais modifiés, l'animation revient donc d'elle-même au niveau 5.

- **Une seule décision, côté serveur** : `bannerUrlForDisplay` (`src/lib/banner-animation.ts`) renvoie l'adresse à afficher. Toute
  nouvelle page qui montre une bannière l'appelle dans un composant serveur ; ne jamais passer `User.bannerUrl` à un composant client.
- **Route** `GET /api/profile-banner/[userId]?v=<version>` : reçoit un profil, jamais une adresse. Accès `canViewPote` relu à chaque
  requête, avant le 304, le cache et l'hébergeur ; masqué, inconnu, autre serveur ou non-ami = même 404. `v` est un HMAC de la bannière.
- **V6 et « réduire les animations »** : l'Accueil, la Boutique et le Profil V6 montrent au membre SA bannière figée, à tout niveau et
  même interrupteur éteint (`stillBannerUrl`). La route s'ouvre alors avec `V6_ENABLED`, mais seulement à son propriétaire connecté,
  jamais par lien signé. Hôte non autorisé (ancienne bannière) : la Tour, pas l'original animé.
- **Lecture chez l'hébergeur** (`src/lib/banner-source.ts`) : HTTPS et `BANNER_ALLOWED_HOSTS` revérifiés à chaque redirection (3 au
  plus), 5 s en tout, 5 Mo comptés pendant la lecture, type lu dans la signature. Aucun en-tête du visiteur n'est transmis.
- **Cache** : images fixes en mémoire, par instance, 24 Mo au plus ; côté navigateur `private, no-cache` avec ETag.
- **Discord** : même règle, par un lien signé de 10 minutes lié au profil, au serveur et à la version ; profil masqué = pas d'image.
  Discord garde sa propre copie de ce qui a déjà été affiché : masquer son profil ensuite ne la retire pas.

| Format (`src/lib/banner-still.ts`, sans réencodage) | Image fixe |
|---|---|
| GIF | en-tête, tables de couleurs, transparence et première image ; un GIF à une image est renvoyé tel quel |
| WebP animé | première image, sans le bit d'animation ; plus petite que le canevas ou décalée : enveloppe animée à UNE image |
| PNG animé | `acTL`, `fcTL` et `fdAT` retirés : il reste l'image par défaut choisie par l'auteur |
| JPEG, WebP et PNG fixes | tels quels |

Fichier tronqué ou illisible, hébergeur en panne : la route répond 502 et `BannerImage` montre son dégradé, jamais l'original.

Limites : sous le niveau 5, une ancienne bannière sur un hôte non autorisé montre le dégradé ; dans ses réglages, le membre voit
toujours l'adresse de sa bannière (la vider l'effacerait à l'enregistrement) et l'aperçu d'une image pas encore enregistrée peut bouger.

## Plus tard (non implémenté)

VIP payant = cosmétique et confort uniquement, jamais étages, XP, priorité, vote renforcé ni badges gagnés. Prérequis : statut,
CGV/mentions légales, prestataire de paiement, TVA, rétractation, politique mineurs.
