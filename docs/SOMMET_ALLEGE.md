# Sommet allégé (appareil lent)

L'acte « Le Sommet » du spectacle (`BOOSTER_SPECTACLE_ENABLED`) s'allège tout seul sur un appareil lent. Ni réglage ni interrupteur.

Critères (`src/components/cartes/opening/slow-device.ts`), un seul suffit :
- relief calculé en plus de 750 ms ;
- plus de 6 des 24 premières images du suspense au-delà de 24 ms (un téléphone en économie d'énergie, à 30 images par seconde, en fait partie) ;
- navigateur en économie de données, 2 Go de mémoire ou moins, ou 2 cœurs ou moins.

Aucun critère ne lit la rareté, et rien ne change à l'écran avant l'acte. Au début de l'acte, sous son voile noir : toile à 60 %, moins de neige, d'étoiles, de brume, de rayons et de colonnes d'aurore, et l'aube en fondu au lieu du balayage. Même déroulé, mêmes durées, même son.

Pour revenir en arrière : annuler la PR.
