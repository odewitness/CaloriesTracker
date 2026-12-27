# Score anti-inflammatoire

Créé le 2026-12-26. Même architecture que `docs/index-glycemique.md` : une table
figée + un calcul à la lecture, rien n'est stocké dans le journal.

## Principe

Aucune liste officielle ne note chaque aliment. Cinq sources classent des
**groupes** d'aliments : DIS (2019), EDIP (2016), eADI-17 (2025), Harvard, Société
française de rhumatologie (liens dans `INFLAMMATION_SOURCES`).

- Trois sources au moins dans le même sens : ±2.
- Deux sources, ou une tendance avec une réserve : ±1.
- Désaccord ou une seule source : 0 (« neutre ou discuté »).

| Niveau | Objet | Échelle |
|---|---|---|
| Aliment | étiquette de son groupe | 5 niveaux |
| Recette, repas, journée | moyenne pondérée par les portions | /10 |
| 7 jours, période | 13 repères, 60 points à favoriser + 40 à limiter | /100 |

## Données

- `src/lib/inflammationCiqual.js` : les 3 552 aliments Ciqual classés par groupe
  (généré par règles puis relu ; corrections à la main dans le fichier).
- `src/lib/inflammationData.js` : groupes (note, portion, justification) et
  mots-clés pour les aliments perso et les produits scannés.
- `aliments_custom.groupe_inflammation` : groupe choisi à la main, prioritaire
  sur le nom.

## Calcul (`src/lib/inflammation.js`)

- Moyenne des notes (−2 à +2), chaque aliment pesant quantité ÷ portion de son
  groupe. Note = (moyenne + 2) ÷ 4 × 10.
- Seuils des étiquettes : ≥ 1,2 ; ≥ 0,4 ; > −0,4 ; > −1,2 (8, 6, 4 et 2 sur 10).
- Une recette compte pour ses ingrédients, avec les grammages corrigés du journal.
- Café, thé, herbes et épices : étiquette seulement, sans poids dans la note.
- Eau, sel, bouillon, compléments et alcool : jamais notés. Certains scores
  classent le vin et la bière du bon côté ; l'app ne le reprend pas.
- Un aliment non classé n'est jamais compté comme neutre. Au-delà de 30 % du
  poids, une recette est « non classée » pour le tri, le filtre et le planificateur.

### Score sur 100

`WEEK_CRITERIA` : quantités ramenées à 7 jours. Il faut 3 jours avec au moins 2
repas notés ; les jours exclus sont retirés. Les repères marqués `own` sont des
choix de l'app, faute de chiffre officiel, et signalés par un * à l'écran.

Les pistes d'amélioration ne citent jamais un aliment riche en FODMAP sans le
dire quand l'affichage FODMAP est activé (`fodmap` de chaque critère).

## Où ça s'affiche

Réglage : `settings.inflammation.enabled` (désactivé par défaut, par compte).
Page du jour (carte et repas prévus ; retiré des repas et des aliments le
2026-12-27, trop chargé), récap du jour, Historique
(Résumé et Nutrition), fiches d'aliments, explorateur (étiquette, filtre),
recettes (carte, fiche, tri, filtre), repas types, partages, menu de la semaine,
planificateur (critère santé), aliments perso (choix du groupe).

## Limites

- Repère alimentaire, pas une mesure de l'inflammation ni un conseil médical.
- L'étiquette vaut pour un groupe : deux aliments du même groupe ont la même.
- Ce qui n'est pas noté dans le journal (huile de cuisson) manque au score.
- Les plats tout prêts sont estimés d'après leur nom et leurs nutriments.
