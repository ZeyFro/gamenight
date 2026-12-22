# Octrois de la boutique tournante (cartes et boosters)

Deux fonctions du TCG, dans `src/lib/tcg/shop-grant-service.ts`, que l'achat de la boutique tournante (V03) appelle **dans sa propre transaction** : `grantBoosterInTx` crédite 1 booster, `grantCardInTx` donne 1 exemplaire d'une carte précise. Aucun appelant pour l'instant. Interrupteur : `TCG_ENABLED`. Migration : `20261222130000_card_grant_ledger`.

## Signatures

```ts
grantBoosterInTx(tx: Prisma.TransactionClient, input: { communityId: string; userId: string; sourceId: string; now?: Date }): Promise<GrantBoosterResult>
grantCardInTx(tx: Prisma.TransactionClient, input: { communityId: string; userId: string; sourceId: string; cardCode: string }): Promise<GrantCardResult>
```

| Statut | Booster | Carte | Sens |
|---|---|---|---|
| `granted` | oui (`boosters`) | oui (`card`, `quantity`) | Octroi fait. Le seul statut qui autorise à valider l'achat. |
| `already_granted` | oui | oui | Ce `sourceId` a déjà été honoré : rien de plus n'est donné. |
| `source_conflict` | non | oui (`grantedCode`) | Ce `sourceId` a déjà donné une **autre** carte. Anomalie de l'appelant, à journaliser. |
| `card_unknown`, `card_inactive`, `card_exclusive` | non | oui | Carte absente, désactivée ou exclusive. |
| `tcg_disabled`, `not_active_member` | oui | oui | Interrupteur éteint ; membre ou communauté non actifs. |

Un `sourceId` vide ou de plus de 120 caractères lève une erreur. Les erreurs de base remontent telles quelles.

## Contrat de l'appelant

1. **Tout statut autre que `granted` doit lever une erreur**, attrapée hors de la transaction. Un `return` dans `$transaction` la **valide** : le débit d'XP serait gardé et le joueur paierait sans rien recevoir.
2. Passer le client `tx` de la transaction, jamais le client global : `tsc` ne voit pas la différence, et rien ne serait annulé en cas d'échec.
3. Utiliser un `sourceId` stable par achat. `shopOfferSourceId(weekKey, itemId)` convient ; les registres étant par communauté et par membre, il n'a pas à les contenir.
4. Les deux verrous (`lockCommunityProgress`, puis la ligne `CommunityMemberStats` en `FOR UPDATE`) peuvent déjà être pris : ils sont repris sans attente. Garder cet ordre.

```ts
class GrantRefused extends Error { constructor(readonly status: string) { super(status); } }

try {
  return await prisma.$transaction(async (tx) => {
    // … verrous, contrôles, puis débit :
    const sourceId = shopOfferSourceId(offer.weekKey, offer.itemId);
    if ((await spendXpBalance(tx, communityId, userId, offer.priceXp, sourceId)) === null) return "insufficient" as const; // rien n'est encore débité
    const result = offer.kind === "BOOSTER"
      ? await grantBoosterInTx(tx, { communityId, userId, sourceId, now })
      : await grantCardInTx(tx, { communityId, userId, sourceId, cardCode: offer.itemId });
    if (result.status !== "granted") throw new GrantRefused(result.status); // annule le débit
    // … ligne ShopPurchase
    return "purchased" as const;
  }, SHOP_TX_OPTIONS);
} catch (error) {
  if (error instanceof GrantRefused) return "invalid"; // à traduire selon error.status
  throw error;
}
```

## Règles

- **Plafond** : la source `SHOP_ROTATION` est hors du plafond d'achats de boosters par jour, qui ne compte que `XP_PURCHASE`. Le nombre d'achats en boutique est donc limité par la boutique seule. Aujourd'hui, l'UNIQUE de `ShopPurchase` (communauté, membre, semaine, article) limite à **un achat par article et par semaine** ; en vendre plusieurs demande de changer cette clé et le `sourceId`.
- **Carte désignée par `Card.code`** : écrit à la main dans le fichier de cartes et identique dans toutes les bases, alors que `Card.id` est généré à l'import. Le catalogue de la boutique est lui aussi un fichier : `itemId` d'une offre `WEEKLY_CARD` = le `code`. Limite : `ShopOffer.itemId` accepte 64 caractères, `Card.code` 80.
- **Carte exclusive refusée** : le cahier (T04) les réserve aux exploits et aux étages de la Tour. À confirmer par Maxime.
- Toutes les raretés sont permises, Mythique et Sommet compris. Une carte déjà possédée gagne un exemplaire.
- Un octroi ne fait avancer aucune mission. Le registre `CardGrantLedger` est exporté et supprimé avec le compte.
