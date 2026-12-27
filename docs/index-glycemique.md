# Chantier « Index et charge glycémiques »

Document d'étude préalable (science, données, calcul, fonctionnalités,
architecture). Décisions de cadrage prises le 2026-12-21 (§10). Suivi
d'avancement : §9 (Paliers 0 à 4 faits le 2026-12-21). Même démarche que `docs/fodmap.md`, dont ce chantier reprend
l'architecture (table curatée + calcul à la lecture).
Créé le 2026-12-21.

---

## 1. Objectif et périmètre

Afficher l'**index glycémique (IG)** des aliments et surtout la **charge
glycémique (CG)** de ce qu'on mange : aliment, repas, journée, recette,
**à la quantité réellement consommée**, et pour une **portion habituelle**
dans les fiches d'aliments et l'explorateur.

Comme pour les FODMAP, la quantité est le cœur du sujet : l'IG dit à quelle
vitesse les glucides d'un aliment font monter la glycémie, la CG dit
**combien** ils la font monter pour la portion mangée. Une pastèque a un IG
élevé mais une CG faible à la portion ; des pâtes ont un IG moyen mais une CG
élevée pour une grande assiette.

Périmètre décidé (2026-12-21) : **pour tous les comptes**, de
l'information **plus un objectif de CG journalière facultatif** (vide par
défaut, chacun le fixe dans son Profil). La **CG est mise en avant**, l'IG
vient en second.

**Ce que ce n'est pas** : un outil de gestion du diabète (pas de calcul
d'insuline, pas de prédiction de glycémie), ni un régime. Voir §8.

---

## 2. La science

### 2.1 Définitions

- **Index glycémique (IG)** (Jenkins et al., 1981) : on fait manger à une
  dizaine de personnes une quantité d'aliment qui apporte **50 g de glucides
  disponibles**, on mesure la glycémie pendant 2 heures, et on compare l'aire
  sous la courbe à celle de 50 g de glucose (IG = 100). Méthode normalisée :
  ISO 26642:2010. L'IG est une propriété de l'aliment, **indépendante de la
  quantité**.
- **Charge glycémique (CG)** (Salmerón et al., 1997) :
  **CG = IG × glucides disponibles de la portion (g) ÷ 100**.
  Elle combine la qualité (IG) et la quantité de glucides. Une unité de CG
  correspond environ à l'effet de 1 g de glucose.
- **Glucides disponibles** = glucides digérés et absorbés (sucres + amidon),
  **sans les fibres**. En France, la colonne « glucides » de Ciqual est déjà
  exprimée hors fibres : c'est directement la bonne valeur. (Aux États-Unis,
  les « carbohydrates » incluent les fibres : attention en lisant des tables
  américaines.)

Exemple : 150 g de pâtes cuites ≈ 45 g de glucides, IG ≈ 50 → CG ≈ 22.

### 2.2 Repères usuels (Université de Sydney)

| | Bas / faible | Moyen / modéré | Élevé |
|---|---|---|---|
| IG | ≤ 55 | 56 – 69 | ≥ 70 |
| CG d'une portion | ≤ 10 | 11 – 19 | ≥ 20 |
| CG d'une journée | < 80 | 80 – 120 | > 120 |

Ces seuils sont des conventions, pas des seuils biologiques.

### 2.3 Ce qui fait varier l'IG d'un même aliment

À assumer dans l'app (d'où des valeurs arrondies et un niveau de confiance) :

- **Variété** : riz basmati ou étuvé < riz rond ou gluant ; pomme de terre
  nouvelle < pomme de terre farineuse.
- **Cuisson** : pâtes al dente < pâtes trop cuites ; purée > pomme de terre
  entière.
- **Maturité** : banane verte < banane bien mûre.
- **Refroidissement** : pâtes, riz, pommes de terre cuits puis refroidis
  forment de l'amidon résistant → IG plus bas.
- **Forme** : jus < fruit entier pour les fibres, mais IG du jus souvent plus
  élevé ; farine fine > grains entiers.
- **Ce qu'on mange avec** : gras, protéines, fibres solubles et acidité
  (vinaigre, citron) ralentissent la vidange de l'estomac et baissent la
  réponse.
- **La personne** : pour un même aliment, la réponse varie beaucoup d'une
  personne à l'autre et d'un jour à l'autre chez la même personne (de l'ordre
  de 20 à 25 % ; Matthan et al., 2016 ; Zeevi et al., 2015).

### 2.4 Ce qui est établi, ce qui l'est moins

- **Diabète** : chez les personnes diabétiques, une alimentation à IG/CG bas
  améliore modestement l'HbA1c (environ −0,3 point), la glycémie à jeun et le
  LDL-cholestérol (méta-analyse Chiavaroli et al., BMJ 2021). C'est le
  domaine où l'intérêt est le mieux démontré.
- **Risque de diabète de type 2 et maladies cardiovasculaires** : une CG
  élevée au long cours est associée à un risque un peu plus élevé dans les
  grandes cohortes (Livesey et al., 2019 ; Jenkins et al., NEJM 2021,
  cohorte PURE). Association, pas preuve de causalité.
- **Poids** : effet faible ou non démontré quand les calories sont égales.
- **Énergie, faim, « coups de barre »** : plausible pour certaines personnes,
  peu démontré.
- **Repas mixte** : estimer l'IG d'un repas par la moyenne des IG pondérée par
  les glucides donne un ordre de grandeur, mais la prédiction est imparfaite
  (Wolever et al. 2006 la jugent correcte, Flint et al. 2004 non). La **CG
  d'un repas = somme des CG** des aliments est plus simple et plus défendable.
- **Recommandations françaises** : le PNNS et l'Anses ne fondent pas leurs
  repères sur l'IG ; ils parlent de féculents complets, de fibres et de
  limiter les sucres ajoutés. L'IG reste un outil complémentaire.

### 2.5 Liens avec ce qui existe déjà dans l'app

- Les **glucides** de chaque entrée du journal sont déjà stockés, scalés à la
  quantité : la CG n'a besoin que de l'IG en plus.
- Les **portions** Ciqual (`ciqual.portions`, ex. « 1 grosse banane, 120 g »)
  existent déjà, mais sont souvent vides (ex. pâtes fraîches).
- Le chantier **FODMAP** a posé exactement le même problème (une donnée
  absente de Ciqual, à rattacher par `alim_code` et à calculer à la
  quantité) : on réutilise son architecture (§7).

---

## 3. Le calcul

### 3.1 CG d'une entrée du journal

```
CG = IG × glucides de l'entrée ÷ 100
```

`journal.glucides` est déjà la quantité de glucides de l'entrée. Pas besoin
de relire `qty_g`.

### 3.2 IG inconnu : une borne honnête

L'IG ne dépasse pratiquement pas 100 (le glucose ; quelques aliments vont
jusqu'à ~105). Donc **CG ≤ glucides de la portion**, même sans connaître
l'IG. Conséquence utile :

- Si la portion apporte **moins de 10 g de glucides**, la CG est
  **forcément faible**, IG connu ou non. C'est le cas de la plupart des
  légumes, des produits laitiers nature, des viandes, poissons, œufs,
  fromages, huiles, noix en petite quantité.
- Sinon, sans IG, on affiche « CG inconnue » (gris), **jamais « faible »**.

Ça évite de devoir chercher l'IG des centaines d'aliments pauvres en
glucides : seuls les aliments qui en apportent vraiment comptent.

### 3.3 Aliments sans IG mesurable

L'IG n'est pas défini pour un aliment qui n'a presque pas de glucides (il
faudrait en manger des kilos pour atteindre 50 g). Pour ces aliments
(glucides < ~5 g/100 g), la fiche affiche « IG : non pertinent, très peu de
glucides » au lieu d'un nombre.

### 3.4 Repas, journée, recette

- **CG du repas / de la journée** = somme des CG des entrées.
- S'il y a des entrées à IG inconnu au-dessus de 10 g de glucides : afficher
  « au moins X » et la part des glucides couverte (« IG connu pour 85 % des
  glucides »).
- **IG du repas** (facultatif, indicatif) = moyenne des IG pondérée par les
  glucides, en le présentant comme une estimation (§2.4).
- **Recette** : CG = somme des CG des ingrédients. Même chemin que les FODMAP
  (relire `recette_ingredients`, qui ont `food_source` + `food_ref_id`).
  Possibilité d'un IG mesuré propre à certains plats de la table
  internationale (ex. lasagnes, pizza), prioritaire si l'entrée est un
  aliment Ciqual composé.

### 3.5 CG à la portion habituelle

Pour la fiche d'un aliment et l'explorateur, « CG pour une portion de X g ».
Choix de la portion, par priorité (décidé le 2026-12-21) :

1. **ta portion habituelle** : médiane des `qty_g` de cet aliment dans ton
   journal (si au moins 3 entrées) ;
2. première portion Ciqual / aliment perso (`portions`) ;
3. à défaut, **100 g** (affiché comme tel). Une portion de référence par
   famille a été écartée au Palier 1 : les familles de l'app sont trop larges
   (fruits et légumineuses ensemble, par exemple).

### 3.6 Calcul à la lecture plutôt que figé dans le journal

Comme pour les FODMAP (`docs/fodmap.md` §5.5) : **pas de colonne IG ou CG
dans `journal`**. On recalcule à l'affichage à partir de `food_source` +
`food_ref_id` + `glucides`. La table d'IG va s'enrichir et se corriger ;
chaque amélioration profitera à tout l'historique, et il n'y a pas de
migration de la table `journal`.

---

## 4. Les données : d'où viendraient les IG ?

### 4.1 Ce qui n'existe pas

- **Ciqual** ne donne pas l'IG.
- **Open Food Facts** n'a pas de champ IG fiable.
- Il n'existe pas de table d'IG française officielle.

### 4.2 Les sources de référence

1. **Tables internationales** : Atkinson FS, Brand-Miller JC, Foster-Powell K
   et al., *International tables of glycemic index and glycemic load values
   2021: a systematic review*, Am J Clin Nutr 2021;114:1625–1632 (environ
   4 000 aliments, tableaux en données supplémentaires). Version précédente
   en accès libre : Atkinson et al., Diabetes Care 2008;31:2281–2283 (environ
   2 500 aliments).
2. **Base de l'Université de Sydney** : glycemicindex.com, interrogeable par
   aliment (IG, portion testée, glucides, CG, pays).
3. En dernier recours, aliment voisin (même famille, même transformation),
   signalé comme estimation.

Les tableaux en français trouvés en ligne (souvent liés à la méthode
Montignac) ne citent pas leurs sources : **ne pas les utiliser**.

### 4.3 Ce que mangent les deux comptes (relevé du 2026-12-21, lecture seule)

Glucides cumulés dans le journal, par origine :

| Origine | Lignes | Glucides cumulés |
|---|---|---|
| Ciqual | 2 453 | ~23 500 g (75 %) |
| Recettes | 123 | ~4 100 g (13 %) |
| Open Food Facts | 130 | ~1 950 g (6 %) |
| Aliments perso | 272 | ~1 700 g (5 %) |

Côté Ciqual, 358 aliments apportent des glucides, mais très concentrés :
les **30 premiers font 60 %** des glucides Ciqual, les **60 premiers 76 %**,
les **100 premiers 86 %**. En tête : banane, pain complet au seigle, raisin,
flocons d'avoine, melon, patate douce, pâtes fraîches, dattes, riz basmati,
pommes, kiwi, petit-suisse, pommes de terre, carottes, couscous complet,
céréales soufflées au miel, pâtes sans gluten, glace, pizza, pois chiches…

Côté Open Food Facts, un seul produit pèse presque tout (« Aiguillettes
végétales », 129 lignes). Côté aliments perso : un pain sarrasin/seigle
maison et une glace.

→ **Une table de 60 à 100 aliments couvre l'essentiel.** Avec la règle du
§3.2, les légumes, laitages nature et protéines n'ont même pas besoin d'y
être.

### 4.4 Niveaux de confiance

Même logique que `fodmapData.js` :

- `measured` : même aliment, mesuré (tables internationales), idéalement
  plusieurs mesures concordantes → on garde la moyenne ou la mesure la plus
  proche du produit français ;
- `similar` : aliment très proche mesuré (autre variété, autre pays) ;
- `estimated` : raisonnement explicite dans `note`, à vérifier.

Chaque valeur garde sa source. IG arrondi à l'unité, affiché sans fausse
précision (« IG ≈ 50 »).

### 4.5 Résultat du Palier 0 (2026-12-21)

- Sources réellement utilisées : les deux tableaux supplémentaires
  d'Atkinson et al. 2021. **T1** = études conformes à la norme ISO (à
  privilégier, moyennes « mean of N » quand elles existent) ; **T2** = études
  hors norme (moins de sujets, méthodes plus anciennes), utilisé seulement
  quand T1 n'a rien. Échelle glucose = 100 dans les deux.
- `src/lib/glycemicData.js` : **91 aliments** Ciqual (35 `measured`,
  36 `similar`, 20 `estimated`).
- Couverture sur les journaux des deux comptes (lignes Ciqual avec
  glucides) : **80 %** des glucides ont un IG ; **9 %** sont dans des lignes
  de moins de 10 g de glucides (CG forcément faible, §3.2) ; **12 %**
  restent inconnus (110 lignes sur 1 891, surtout des plats composés).
- Pas de mesure dans les tables 2021 pour : pizza, frites, gnocchi, glace
  classique, mirabelle / reine-claude, gâteau au yaourt. Valeurs
  `estimated`, à vérifier (tables 2002/2008 ou base de Sydney).
- Volontairement absents à ce stade (voir §4.6 pour la suite) : plats composés (chili, curry, paëlla, tajine,
  kebab, tartes, gâteau basque…), et légumes / laitages très peu sucrés non
  mesurés (couverts par la borne du §3.2).
- Points d'attention relevés en remplissant la table : la baguette
  industrielle a été mesurée à 95 (une étude ancienne, 3 sujets) contre 73
  pour la moyenne des pains blancs ; la patate douce passe de 46 (bouillie)
  à 86-88 (au four) ; la pomme de terre de 73 (bouillie) à 49 (cuite puis
  refroidie). Ciqual ne précise pas toujours le mode de cuisson.
- **Deuxième passe (2026-12-21)** : +342 codes Ciqual, soit **433 aliments**.
  Surtout les variantes Ciqual d'aliments déjà présents (autres variétés de
  pommes, poires, raisins ; pâtes et riz pesés crus ou cuits ; pains de mie,
  biscottes, croissants ; purées et pommes de terre préparées ; yaourts et
  fromages blancs sucrés ; confitures et compotes), plus des aliments
  courants encore absents (orange, fraise, mangue, ananas, cerise, litchi,
  sucre, miel, sirops, cola, jus, chocolats, biscuits, crèmes dessert,
  sorbets, céréales du petit déjeuner, muesli, quinoa, boulgour, vermicelles,
  haricots rouges, maïs, panais…). Mêmes tables, même règle T1 avant T2 ; une
  variante sans mesure propre reprend la valeur de l'aliment mesuré le plus
  proche (`similar`). Couverture des glucides Ciqual des journaux : **80 % →
  86 %** (1 087 lignes sur 1 891 ont un IG). Le reste : surtout des plats
  composés, toujours volontairement absents.

### 4.6 Troisième passe et portions conseillées (2026-12-23)

- **+1331 codes Ciqual, soit 1764 aliments** (526 `similar`, 804 `estimated`,
  1 `measured` dans cette passe), dans `src/lib/glycemicDataComplement.js`,
  regroupés par valeur et par note. Aucune valeur existante n'a été changée :
  `GI_DATA` fusionne les deux fichiers, `glycemicData.js` gagne toujours.
- Nouvelles sources : **T08** (Atkinson 2008), **T02** (Foster-Powell 2002),
  utilisées quand les tables 2021 n'ont rien, et **LIVRE** (*Le nouveau régime
  brûle-graisses*, p. 426 à 434 : CG par portion). L'IG déduit du livre =
  CG ÷ glucides Ciqual de la portion × 100, toujours `estimated`.
- Valeurs du livre écartées, impossibles au vu des glucides de la portion :
  datte (42 pour 30 g), miel (10 pour 1 c. à café), chocolat au lait (13 pour
  20 g). La colonne « brûle-graisses » n'est pas reprise.
- Légumes à CG 0 dans le livre : IG 15 par convention, `estimated`. Un IG
  mesurable n'existe pas, mais les laisser inconnus rendait des recettes
  « incomplètes » dès 10 g de glucides de tomate ou d'oignon.
- **Plats composés** : ce n'est plus une exclusion. IG du féculent principal
  (pain, pâtes, riz, pâte à tarte…), toujours `estimated`, avec la raison en
  note. Restent absents : épices, alcools, aliments infantiles, plats sans
  féculent dominant.
- Couverture : 66 recettes sur 254 avaient un ingrédient Ciqual de plus de
  10 g de glucides sans IG, il n'en reste aucune. Journal : 52 lignes
  concernées, il en reste 3.
- **Portions conseillées** : `supabase/sql/ciqual_portions_conseillees.sql`,
  exécuté en production le 2026-12-23. 1 223 aliments ont reçu une portion
  « Portion conseillée » dans `ciqual.portions`, après les portions déjà
  déclarées. Quand l'aliment n'en avait aucune, elle devient la quantité
  proposée par défaut (à la place de 100 g). Sauvegarde :
  `ciqual_portions_backup_20261223`.

---

## 5. Fonctionnalités possibles

### Voir l'IG et la CG

La **CG est affichée en grand**, l'IG en plus petit à côté (décision
2026-12-21).

1. **Fiche aliment** (ajout d'aliment, fiche d'une entrée du journal, fiche
   de l'explorateur) : IG avec son niveau (bas/moyen/élevé), CG de la
   quantité saisie, CG à la portion habituelle (§3.5), niveau de confiance et
   source. Mise à jour en direct quand on change la quantité.
2. **Journal** : CG de chaque repas sous son en-tête ; pastille discrète sur
   les entrées à CG élevée.
3. **Page du jour** : carte « Charge glycémique » (CG de la journée, repas
   par repas), en plus de la ligne sous chaque repas. Passe par
   `todaySections.js` (cf. CLAUDE.md).
4. **Objectif de CG journalière** (facultatif) : champ vide par défaut dans
   Profil > Glycémie, avec les repères 80 / 120 rappelés à côté. S'il est
   rempli, la carte du jour affiche une **jauge colorée** « 64 / 80 » : neutre
   loin de l'objectif, orange en approchant (à partir de ~90 %), rouge
   au-delà. Pas de message d'alerte ni de notification. Sans objectif, la
   carte montre seulement le total et son niveau (faible / modéré / élevé).
5. **Recettes** : CG par portion de recette, ingrédients qui pèsent le plus.
6. **Explorateur** : tri ou filtre « CG faible à la portion », pastille IG.
7. **Historique** : CG moyenne par jour sur la période, jours au-dessus de
   l'objectif (plus tard).

### Petits plus (à discuter)

- Rappel des **leviers** dans la fiche explicative : cuisson al dente, riz
  refroidi, associer des protéines/fibres, fruit entier plutôt que jus.
- **Alternatives** à IG plus bas dans la même famille (riz basmati au lieu de
  riz rond, pain au levain au lieu de pain de mie), sur le modèle de
  `fodmapSubstitution`.

### Hors périmètre proposé

- Prédiction de la glycémie, lien avec un capteur de glucose, calcul
  d'insuline.
- Alertes, notifications ou messages « trop de sucre » ; objectif de CG
  imposé par défaut.

---

## 6. Architecture technique (ancrée dans le code actuel)

### 6.1 Fichiers

- `src/lib/glycemicData.js` : table curatée **statique, versionnée dans git**,
  clé = `alim_code` Ciqual :
  `{ gi, confidence, source, note, refPortionG? }`. Plus des règles
  mots-clés pour les produits Open Food Facts et les aliments perso
  (pain blanc, pain complet, riz, pâtes, céréales soufflées, biscuits…).
- `src/lib/glycemic.js` : fonctions pures. `GI_LEVELS`, `GL_LEVELS`,
  `giProfile(food)`, `glycemicLoad(profile, carbsG)`, `glLevel(gl)`,
  `usualPortion(food, journalQties)`, `evaluateMealGl(entries)`.
- `src/components/GlycemicPanel.jsx` : bloc de la fiche aliment, sur le
  modèle de `FodmapPanel.jsx`.
- Hooks sur le modèle de `useFodmapProfile` / `useDayFodmap` si besoin de
  relire Ciqual.

### 6.2 Base de données

| Besoin | Proposition | Palier |
|---|---|---|
| Activer/désactiver l'affichage, objectif de CG | `settings.glycemie jsonb` (`{ enabled: false, objectif_cg: null }`) | 1 (objectif : 2) |
| IG saisi à la main pour un aliment perso | `aliments_custom.ig numeric` (nullable) | 3 |

Pas de colonne dans `journal` (§3.6). Chaque modification → mise à jour de
`supabase_schema.sql` (cf. CLAUDE.md). Noms de champs en français,
identifiants de code en anglais.

### 6.3 Open Food Facts

Pas d'IG dans les produits. Repli : mots-clés du nom et de la catégorie
(→ `estimated`), sinon inconnu. La règle du §3.2 couvre déjà les produits
pauvres en glucides.

### 6.4 Modales

Toute feuille/modale montée depuis `TodayPage` →
`createPortal(…, document.body)` (cf. CLAUDE.md).

---

## 7. Cohabitation avec les FODMAP

Les deux blocs apparaissent aux mêmes endroits (fiche, repas, page du jour).
Pour ne pas surcharger l'écran :

- deux réglages indépendants dans le Profil ;
- dans la fiche aliment, un bloc chacun, repliables ;
- page du jour : deux cartes séparées, déplaçables (`todaySections.js`).

---

## 8. Garde-fous (non négociables)

1. **Pas de conseil médical.** Texte d'intro : l'IG et la CG sont des
   repères ; en cas de diabète, de prédiabète ou de traitement, c'est le
   médecin ou le·la diététicien·ne qui fixe les objectifs. L'app ne sert pas
   à doser un traitement.
2. **Informer, pas prescrire.** L'app montre des valeurs et des niveaux,
   elle ne dit jamais « évite cet aliment ». L'objectif de CG est **choisi
   par la personne** (vide par défaut) ; l'app ne propose pas de valeur.
3. **Pas de morale alimentaire.** Un IG élevé n'est pas « mauvais » :
   avant ou après le sport, c'est même ce qu'on cherche. Les niveaux des
   aliments et des repas restent en couleurs neutres. Seule la jauge de
   l'objectif journalier passe à l'orange puis au rouge (choix du
   2026-12-21), et seulement si un objectif a été fixé : pas de texte de
   reproche, pas de notification. Ne pas mélanger avec les objectifs
   caloriques ni les badges nutritionnels. Cohérent avec le garde-fou TCA
   des chantiers cycle et FODMAP (un objectif chiffré de plus peut
   renforcer le contrôle alimentaire : il reste facultatif et désactivable).
4. **Honnêteté sur les données.** IG inconnu = gris, jamais « bas ». Niveau
   de confiance visible. Pas de décimales. Rappel que la réponse réelle varie
   selon la personne, la cuisson et le reste du repas.
5. **Off par défaut**, activable dans le Profil.

---

## 9. Paliers proposés

| Palier | Contenu | Migration BDD | Taille |
|---|---|---|---|
| **0 — Données** | ✅ Fait le 2026-12-21 : `src/lib/glycemicData.js` (91 aliments, puis 433 après la deuxième passe du même jour, source et niveau de confiance pour chacun), d'après les tableaux supplémentaires 1 et 2 d'Atkinson et al. 2021. Troisième passe le 2026-12-23 (1764 aliments, portions conseillées) : §4.6. Couverture : §4.5. Les portions de référence (3ᵉ choix du §3.5) restent à définir par famille au Palier 1. | Non | M |
| **1 — Fiche aliment** | ✅ Testé et mergé sur main le 2026-12-21 : `src/lib/glycemic.js` (calcul, borne du §3.2, portion habituelle), `src/components/GlycemicPanel.jsx` (bloc « Charge glycémique » dans l'ajout d'aliment, la fiche d'une entrée du journal et la fiche de l'explorateur ; CG en grand, IG en second, CG à la portion habituelle ; masqué pour les recettes et les aliments à moins de 1 g de glucides /100 g ; couleurs neutres bleu / violet / ambre), Profil > Glycémie (`GlycemicSection.jsx`). Colonne `settings.glycemie` : `supabase/sql/glycemie_settings_setup.sql`, ✅ créée en production le 2026-12-21 et vérifiée (6 lignes `settings`, toutes à `{"enabled": false, "objectif_cg": null}`). Portion habituelle : médiane des 30 dernières saisies (au moins 3), sinon première portion déclarée, sinon 100 g — pas de portion de référence par famille (les familles Ciqual sont trop larges) | `settings.glycemie` | M |
| **2 — Repas & journée** | ✅ Testé et mergé sur main le 2026-12-21 : `evaluateEntryGl` / `sumGl` / `evaluateDayGl` dans `glycemic.js` (calcul local depuis les lignes du journal, sans requête) ; ligne « Charge glycémique » sous l'en-tête de chaque repas (texte neutre, sans niveau : pas de repère officiel par repas ; « d'au moins X » si des aliments de plus de 10 g de glucides n'ont pas d'IG) ; pastille « CG X » (ambre) sur les aliments à CG ≥ 20, à côté de celle des FODMAP ; carte « Charge glycémique » de la page du jour (`GlycemicDayCard.jsx`, clé `glycemie` dans `todaySections.js`, placée avant `fodmap`) : total, niveau du jour (80 / 120) seulement si le total est complet, repas par repas avec les 2 aliments qui pèsent le plus, aliments non comptés ; objectif facultatif dans Profil > Glycémie (champ vide par défaut, enregistré à la sortie du champ) et jauge bleu → orange (≥ 90 %) → rouge (> 100 %). Recettes comptées comme « sans IG connu » jusqu'au Palier 3. **Retirés de la page du jour le 2026-12-27** (noms d'aliments coupés, trop d'infos) : la ligne sous l'en-tête des repas et les pastilles des aliments ; l'info reste dans la fiche de l'aliment et la carte du jour. | Non (champ dans `settings.glycemie`) | M |
| **3 — Recettes, perso, explorateur** | ✅ Testé et mergé sur main le 2026-12-21 (colonne `aliments_custom.ig` créée en production le même jour). IG cherché par `lookupGi` (`glycemic.js`) : table Ciqual → IG saisi dans la fiche perso (`aliments_custom.ig`, champ « Index glycémique » du formulaire, visible si l'affichage est activé) → mots-clés du nom pour les produits scannés et les aliments perso sans IG (`GI_KEYWORDS`, ~35 familles, confiance « estimé d'après le nom ») ; les aliments Ciqual absents de la table restent inconnus. Recettes : CG par leurs ingrédients (`recipeGlRows`, même échelle que les FODMAP : poids cuit, sinon cru, sinon somme), dans le panneau de la fiche (« Surtout : … », part d'une portion de recette) comme dans les repas et la carte du jour (`useGlycemicContext` charge les recettes et les IG perso). Explorateur : filtre « Charge glycémique faible (10 ou moins) » à la portion, pastille CG sur les aliments élevés (sur tous quand le filtre est actif). Pas de tri par CG : la CG dépend de la portion, déjà portée par le filtre | `aliments_custom.ig` (`supabase/sql/glycemie_aliments_custom_setup.sql`) | M |
| **4 — Historique** | ✅ Testé et mergé sur main le 2026-12-21 : onglet Nutrition, carte « Charge glycémique » (`GlycemicHistorySection.jsx`) — moyenne par jour sur les jours comptés (jours exclus retirés), répartition des jours sous 80 / 80–120 / au-delà, jours au-delà de l'objectif s'il y en a un, 5 aliments qui pèsent le plus (part de la CG de la période), part des glucides dont l'IG est connu ; onglet Résumé, « CG X » sur chaque carte de jour. Calcul local (`evaluateDayGl` + `useGlycemicContext`), seulement si l'affichage est activé et sur ces deux onglets. Restent en idées : alternatives à IG plus bas, lien avec le sport | Non | S–M |
| **5 — Recettes et planning partout** | Fait le 2026-12-23, à tester : tri et filtre de la liste des recettes par CG d'une portion (`recipePortionGl`, `recipeSort.js`) ; CG à l'échelle affichée dans la fiche d'une recette (carte « Je regarde » et onglet Nutriments, ajustements ponctuels compris), par portion sur les cartes des recettes (réglable dans « Affichage des recettes ») et des repas types, dans les formulaires de recette et de repas type et sur les recettes partagées ; repas prévus (cartes, écran Planifier), menu de la semaine, plan généré et aperçu d'un jour du calendrier. Texte et niveau : `glSumText` / `glSumLevel` ; ligne autonome : `GlycemicLine.jsx`. Niveau coloré seulement pour une portion | Non | M |

Comme pour les FODMAP, le Palier 0 conditionne tout : c'est la qualité de la
table qui fera la valeur de la fonctionnalité.

---

## 10. Décisions (prises le 2026-12-21)

1. **Pour qui** : **tous les comptes**, avec un interrupteur dans le Profil,
   désactivé par défaut.
2. **Objectif** : information **plus un objectif de CG journalière
   facultatif**, vide par défaut (pas de valeur proposée ; repères 80 / 120
   rappelés à côté).
3. **Mise en avant** : **la CG d'abord**, l'IG en second.
4. **Portion habituelle** : **ton journal d'abord** (médiane des quantités,
   au moins 3 saisies), puis la portion Ciqual, puis une portion de
   référence (§3.5).
5. **Page du jour** : **carte « Charge glycémique » + ligne sous chaque
   repas**. Si un objectif est fixé, **jauge colorée** (neutre, orange en
   approchant, rouge au-delà), sans message d'alerte.

---

## Sources

- Jenkins DJ et al. *Glycemic index of foods: a physiological basis for
  carbohydrate exchange.* Am J Clin Nutr 1981;34:362–366.
- Salmerón J et al. *Dietary fiber, glycemic load, and risk of
  non-insulin-dependent diabetes mellitus in women.* JAMA 1997;277:472–477.
- ISO 26642:2010 — *Food products — Determination of the glycaemic index
  (GI) and recommendation for food classification.*
- Atkinson FS et al. *International tables of glycemic index and glycemic
  load values 2021: a systematic review.* Am J Clin Nutr 2021;114:1625–1632 —
  https://doi.org/10.1093/ajcn/nqab233
- Atkinson FS, Foster-Powell K, Brand-Miller JC. *International tables of
  glycemic index and glycemic load values: 2008.* Diabetes Care
  2008;31:2281–2283 — https://doi.org/10.2337/dc08-1239
- University of Sydney — *Glycemic Index database* —
  https://glycemicindex.com
- Chiavaroli L et al. *Effect of low glycaemic index or load dietary
  patterns on glycaemic control and cardiometabolic risk factors in
  diabetes.* BMJ 2021;374:n1651.
- Livesey G et al. *Dietary glycemic index and load and the risk of type 2
  diabetes: a systematic review and updated meta-analyses.* Nutrients
  2019;11:1280.
- Jenkins DJA et al. *Glycemic index, glycemic load, and cardiovascular
  disease and mortality.* N Engl J Med 2021;384:1312–1322.
- Matthan NR et al. *Estimating the reliability of glycemic index values and
  potential sources of methodological and biological variability.* Am J Clin
  Nutr 2016;104:1004–1013.
- Zeevi D et al. *Personalized nutrition by prediction of glycemic
  responses.* Cell 2015;163:1079–1094.
- Wolever TMS et al. *Food glycemic index, as given in glycemic index
  tables, is a significant determinant of glycemic responses elicited by
  composite breakfast meals.* Am J Clin Nutr 2006;83:1306–1312.
- Flint A et al. *The use of glycaemic index tables to predict glycaemic
  index of composite breakfast meals.* Br J Nutr 2004;91:979–989.
- ANSES — table Ciqual (définition des glucides, hors fibres) —
  https://ciqual.anses.fr/

Références citées de mémoire : à vérifier (pages, années) au Palier 0, en
même temps que les valeurs d'IG.
