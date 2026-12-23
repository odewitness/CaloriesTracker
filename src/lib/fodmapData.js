// ─────────────────────────────────────────────────────────────────────────────
// fodmapData.js — table de référence FODMAP, curatée à la main (voir
// docs/fodmap.md §4). Complète les colonnes de `ciqual` (lactose, fructose,
// glucose, polyols) avec ce que Ciqual ne mesure pas : fructanes, GOS,
// sorbitol, mannitol. Clé = alim_code Ciqual. Valeurs en g/100 g d'aliment
// tel que saisi dans le journal (cru si l'aliment Ciqual est cru, etc.).
//
// Règles de remplissage :
//   - valeur mesurée (publication, base de composition) en priorité ;
//   - `derived` = déduite d'une portion « verte » publiée (seuil / portion),
//     donc une borne haute, pas une mesure ;
//   - `estimated` = raisonnement explicite dans `note`, à vérifier ;
//   - `ABSENT` = sous-groupe biologiquement absent de ce type d'aliment
//     (ex. lactose d'un fruit, fructanes d'un produit laitier) ;
//   - groupe plausible mais jamais mesuré → on n'écrit rien (= inconnu),
//     JAMAIS 0 : un inconnu ne doit pas s'afficher « vert ».
//   - `ignoreCiqualPolyols` : ne pas se rabattre sur la colonne Ciqual
//     `polyols` (valeur douteuse, ou « < 0,5 » converti en 0 alors que le
//     sorbitol de l'aliment est en question).
//   - `fructose` / `glucose` / `lactose` ici REMPLACENT les colonnes Ciqual
//     (codes anciens absents de Ciqual 2025, ou valeur Ciqual contredite par
//     une deuxième source mesurée — raison dans `note`).
//   - `fructoseExcess` : fructose en excès donné directement, quand Ciqual n'a
//     ni fructose ni glucose pour l'aliment.
//
// Pas de vérification possible dans un livre de référence (il ne donne pas de
// grammages) : les valeurs `derived` / `estimated` restent telles quelles,
// leur niveau de confiance est affiché à l'utilisatrice.
//
// Sources des données (mention obligatoire pour l'AFCD, licence CC BY 4.0) :
// voir FODMAP_SOURCES. Constituée le 2026-09-26 à partir des ~60 aliments les
// plus utilisés dans les journaux et recettes des deux comptes ; étendue le
// 2026-12-23 aux ingrédients incomplets les plus fréquents des recettes.
// ─────────────────────────────────────────────────────────────────────────────

export const FODMAP_SOURCES = {
  CIQUAL: 'Table Ciqual 2025, ANSES (Licence Ouverte Etalab 2.0)',
  SLO24: 'Fructanes des aliments courants en Slovénie, 2024 — méthode AOAC 999.03 (PMC11327153)',
  AFCD: 'Australian Food Composition Database, Release 3, FSANZ, 2025 (CC BY 4.0)',
  MUIR07: 'Muir et al., Fructan and free fructose content of common Australian vegetables and fruit, J Agric Food Chem, 2007',
  USDA: 'USDA FoodData Central, SR Legacy',
  PL24: 'Fructanes des produits céréaliers du commerce polonais, 2024 (PMC10820302)',
  PREB25: 'Prébiotiques (FOS, raffinose, stachyose) mesurés dans 35 aliments, 2025 (PMC11858256)',
  LEG19: 'Glucides des lentilles, haricots et pois chiches secs, 2019 (PMC6462997)',
  UG25: 'FODMAP du soja, du millet, du sorgho et du sésame, Front. Nutr., 2025 (fnut.2025.1520510)',
  AGA13: 'Métabolites d\'Agaricus bisporus, BMC Genomics, 2013 (1471-2164-14-663, tableau 3)',
  STACK24: 'Guide de portions par famille de FODMAP, Diet vs Disease, novembre 2024',
  ISP20: 'Ispiryan et al., FODMAP contents of common wheat and rye breads, Eur Food Res Technol, 2020',
}

const measured = (value, source, note) => ({ value, confidence: 'measured', source, note })
const derived = (value, note) => ({ value, confidence: 'derived', note })
const estimated = (value, note) => ({ value, confidence: 'estimated', note })
const ABSENT = { value: 0, confidence: 'absent' }

// Aliments sans glucides fermentescibles (eau, huiles, sel, œufs, viandes,
// poissons) : tous les sous-groupes à 0, sans ambiguïté.
const NO_FODMAP = {
  fructans: ABSENT, gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT,
}
// Idem, et sans aucun sucre : fructose / glucose / lactose forcés à 0 (Ciqual
// les laisse souvent non mesurés pour ces aliments).
const NO_CARBS = { ...NO_FODMAP, fructose: 0, glucose: 0, lactose: 0 }
// Produits laitiers nature : seul le lactose compte (colonne Ciqual).
const DAIRY = NO_FODMAP
// Épices et herbes, utilisées par pincées : listées pauvres en FODMAP aux doses
// de cuisine, sans mesure publiée. Polyols : colonne Ciqual.
const SEASONING = {
  fructans: estimated(0, 'Pas de mesure publiée ; pauvre en FODMAP aux doses de cuisine.'),
  gos: ABSENT, lactose: 0,
}
const SEASONING_NO_SUGAR_DATA = { ...SEASONING, fructoseExcess: estimated(0) }
// Tomate sous toutes ses formes.
const TOMATO = {
  gos: ABSENT, fructans: measured(0.01, 'SLO24', 'Valeur de la tomate.'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
// Agrumes : fructanes mesurés sur l'orange.
const CITRUS = {
  gos: ABSENT, sorbitol: estimated(0), mannitol: estimated(0), lactose: 0,
  fructans: estimated(0.2, 'Valeur mesurée sur l\'orange (étude slovène 2024).'),
}
const LEAFY = {
  gos: ABSENT, fructans: measured(0.01, 'SLO24', 'Valeur de la laitue.'),
  sorbitol: estimated(0), mannitol: estimated(0), fructoseExcess: estimated(0),
}
const POTATO = {
  gos: ABSENT, fructans: measured(0, 'SLO24', 'Non détectable (pomme de terre cuite).'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
const ALMOND = {
  fructans: measured(0.6, 'SLO24'),
  gos: derived(0.76, 'Déduit d\'une portion « verte » d\'environ 22 g (seuil 0,3 g), fructanes déduits.'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
const HAZELNUT = {
  fructans: measured(0.73, 'SLO24'),
  gos: derived(0.52, 'Déduit d\'une portion « verte » d\'environ 24 g (seuil 0,3 g), fructanes déduits.'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
const WALNUT = {
  fructans: measured(0.37, 'SLO24'),
  gos: measured(0.13, 'PREB25', 'Raffinose + stachyose.'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
const COCONUT = {
  fructans: estimated(0), gos: estimated(0), mannitol: ABSENT, lactose: 0,
}
const APPLE = {
  gos: ABSENT, mannitol: ABSENT,
  fructans: measured(0.09, 'SLO24'),
  sorbitol: estimated(0.5, 'Mesuré sur une pomme à peau rouge, pelée (AFCD).'),
}
const WHITE_FLOUR = {
  fructans: estimated(0.75, 'Mesuré sur une farine blanche équivalente à la T55 (étude slovène 2024).'),
  gos: estimated(0.2, 'Proche de la semoule de blé (0,24 g/100 g de raffinose).'),
  sorbitol: ABSENT, mannitol: ABSENT,
}
const BUTTERNUT = {
  fructans: derived(0.33, 'Fructanes et GOS ensemble, déduits d\'une portion « verte » d\'environ 60 g (seuil 0,2 g).'),
  gos: estimated(0, 'Compté avec les fructanes.'),
  sorbitol: estimated(0),
  mannitol: derived(0.44, 'Déduit d\'une portion « verte » d\'environ 45 g (seuil mannitol 0,2 g).'),
}
const RED_PEPPER = {
  gos: ABSENT, fructans: measured(0.02, 'SLO24', 'Valeur du poivron.'),
  sorbitol: estimated(0), mannitol: estimated(0),
}
const SPINACH = {
  gos: ABSENT, sorbitol: estimated(0), mannitol: estimated(0),
  fructans: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil 0,2 g) : borne haute.'),
}
// Fruits : pas de GOS ni de lactose ; fructanes et polyols à renseigner.
const FRUIT_BASE = { gos: ABSENT }

export const FODMAP_DATA = {
  // ── Sans FODMAP ──────────────────────────────────────────────────────────
  '18066': { name: 'Eau du robinet', ...NO_CARBS },
  '20100': { name: "Huile d'olive", ...NO_FODMAP, fructose: 0, glucose: 0, lactose: 0 }, // code ancien
  '17270': { name: "Huile d'olive", ...NO_CARBS },
  '11083': { name: 'Sel', ...NO_CARBS },
  '22010': { name: 'Œuf dur', ...NO_CARBS },
  '22000': { name: 'Œuf cru', ...NO_CARBS },
  '36018': { name: 'Poulet, filet', ...NO_CARBS },
  '36004': { name: 'Poulet, cuisse', ...NO_CARBS },
  '36306': { name: 'Dinde, escalope', ...NO_CARBS },
  '26181': { name: 'Thon au naturel', ...NO_CARBS },
  '16400': { name: 'Beurre', ...NO_FODMAP }, // lactose : colonne Ciqual (0,71 g/100 g)
  '11046': { name: 'Levure chimique', ...NO_CARBS },

  // ── Produits laitiers (lactose via Ciqual sauf mention) ──────────────────
  '19664': { name: 'Petit-suisse nature', ...DAIRY },
  '19865': { name: 'Kéfir de lait', ...DAIRY },
  '19041': { name: 'Lait demi-écrémé UHT', ...DAIRY },
  '12066': { name: 'Feta', ...DAIRY },
  '12110': { name: 'Comté', ...DAIRY },
  '19712': {
    name: 'Fromage blanc de brebis', ...DAIRY,
    lactose: 3.5,
    note: 'Lactose non mesuré par Ciqual pour cet aliment : valeur typique d\'un fromage blanc nature.',
  },
  '17010': {
    name: 'Skyr nature', ...DAIRY, // code ancien, absent de Ciqual 2025
    lactose: 3.5, fructose: 0, glucose: 0,
    note: 'Code Ciqual ancien : lactose repris de la valeur typique d\'un skyr (sucres ≈ lactose).',
  },
  '19400': {
    name: 'Yaourt nature', ...DAIRY, // code ancien, absent de Ciqual 2025
    lactose: 3.21, fructose: 0.092, glucose: 0.13,
    note: 'Code Ciqual ancien : valeurs de « Yaourt ou lait fermenté, nature » (Ciqual 2025, 19600).',
  },

  // ── Fruits ───────────────────────────────────────────────────────────────
  '13005': {
    name: 'Banane', ...FRUIT_BASE,
    fructans: measured(0.11, 'SLO24'),
    sorbitol: estimated(0, 'Pas de polyols dans la banane selon les listes publiées ; Ciqual : < 0,5 g/100 g.'),
    mannitol: estimated(0),
    note: 'Plus la banane est mûre, plus elle contient de fructanes : une banane très mûre est moins bien tolérée qu\'une banane ferme.',
  },
  '13044': {
    name: 'Raisin blanc', ...FRUIT_BASE,
    fructans: measured(0.06, 'SLO24'),
    sorbitol: measured(0, 'AFCD'),
    mannitol: measured(0, 'AFCD'),
    fructose: 7.7, glucose: 7.6,
    note: 'Fructose/glucose de l\'AFCD (7,7 / 7,6) plutôt que Ciqual (8,5 / 7,0) : le raisin a normalement autant de fructose que de glucose.',
  },
  '13004': {
    name: 'Avocat', ...FRUIT_BASE,
    fructans: estimated(0, 'Pas de fructanes rapportés dans l\'avocat.'),
    sorbitol: derived(0.6, 'Déduit d\'une portion « verte » d\'environ 30 g (seuil sorbitol 0,2 g).'),
    mannitol: ABSENT,
    note: 'Riche en sorbitol : bien toléré en petite quantité, beaucoup moins en demi-avocat.',
  },
  '13000': {
    name: 'Abricot', ...FRUIT_BASE,
    fructans: estimated(0),
    mannitol: ABSENT,
    // sorbitol volontairement non renseigné : sources contradictoires.
    ignoreCiqualPolyols: true,
    note: 'Sorbitol : l\'AFCD et Ciqual mesurent ≈ 0, mais les listes FODMAP classent souvent l\'abricot riche en sorbitol. Laissé inconnu.',
  },
  '13026': {
    name: 'Melon cantaloup', ...FRUIT_BASE,
    fructans: estimated(0),
    note: 'Ciqual indique 4 g/100 g de polyols, valeur inhabituelle pour un melon (les listes FODMAP le classent pauvre à portion moyenne). Polyols laissés inconnus.',
    ignoreCiqualPolyols: true,
  },
  '13191': {
    name: 'Pomme Gala', ...FRUIT_BASE,
    fructans: measured(0.09, 'SLO24'),
    sorbitol: measured(0.5, 'AFCD', 'Pomme à peau rouge, pelée, crue.'),
    mannitol: ABSENT,
    note: 'Beaucoup plus de fructose que de glucose, plus du sorbitol : peu tolérée, même en petite quantité, par les personnes sensibles au fructose.',
  },
  '13021': {
    name: 'Kiwi', ...FRUIT_BASE,
    fructans: estimated(0),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '13011': {
    name: 'Datte sèche', ...FRUIT_BASE,
    ignoreCiqualPolyols: true,
    sorbitol: measured(0, 'AFCD'),
    mannitol: estimated(0),
    // fructanes plausibles (fruits secs), non mesurés.
  },
  '31024': {
    name: 'Confiture de fraise', ...FRUIT_BASE,
    fructans: estimated(0, 'La fraise est pauvre en FODMAP.'),
    sorbitol: measured(0, 'AFCD', 'Fraise au sirop.'),
    mannitol: measured(0, 'AFCD'),
  },
  '30994': {
    name: 'Confiture de figue', ...FRUIT_BASE,
    mannitol: estimated(0),
  },

  // ── Sucres ───────────────────────────────────────────────────────────────
  '31034': { name: 'Sirop d\'érable', ...NO_FODMAP, note: 'Surtout du saccharose : pauvre en FODMAP.' },
  '16010': {
    name: 'Miel', // code ancien, absent de Ciqual 2025
    fructans: ABSENT, gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT,
    fructose: 40.4, glucose: 35.3, lactose: 0,
    note: 'Code Ciqual ancien : valeurs de « Miel » (Ciqual 2025, 31008). Le miel contient plus de fructose que de glucose.',
  },

  // ── Légumes ──────────────────────────────────────────────────────────────
  '11200': {
    name: 'Carotte crue', // code ancien, absent de Ciqual 2025
    fructans: measured(0.11, 'SLO24'),
    gos: ABSENT, sorbitol: estimated(0), mannitol: estimated(0),
    fructose: 0.55, glucose: 0.59, lactose: 0,
    note: 'Fructose/glucose de l\'USDA (0,55 / 0,59) : Ciqual 2025 donne 1,51 / 0,89, ce qui ferait de la carotte un aliment riche en fructose, contraire à toutes les listes FODMAP.',
  },
  '20192': {
    name: 'Tomate cœur de bœuf', gos: ABSENT,
    fructans: measured(0.01, 'SLO24'),
    sorbitol: estimated(0), mannitol: estimated(0),
    fructose: 1.37, glucose: 1.25,
    note: 'Fructose/glucose de l\'USDA (1,37 / 1,25) plutôt que Ciqual (1,69 / 1,25). Une grosse portion de tomate peut quand même apporter un peu de fructose en excès.',
  },
  '20172': {
    name: 'Tomate cerise', gos: ABSENT,
    fructans: measured(0.01, 'SLO24', 'Valeur de la tomate.'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20239': {
    name: 'Oignon jaune cru',
    fructans: measured(1.5, 'SLO24', 'Entre 1,1 (AFCD, oignon brun) et 2,0 (étude slovène) g/100 g.'),
    gos: estimated(0), sorbitol: estimated(0), mannitol: estimated(0),
    note: 'Une des principales sources de fructanes : même une petite quantité dépasse le seuil.',
  },
  '11420': {
    name: 'Ail cru', // code ancien, absent de Ciqual 2025
    fructans: measured(17.4, 'MUIR07'),
    gos: estimated(0), sorbitol: estimated(0), mannitol: estimated(0),
    fructose: 0.3, glucose: 0.2, lactose: 0,
    note: 'Aliment le plus riche en fructanes. Les fructanes ne passent pas dans l\'huile : une huile parfumée à l\'ail (ail retiré) n\'en contient pas.',
  },
  '20021': {
    name: 'Courgette cuite', gos: ABSENT,
    fructans: measured(0.01, 'SLO24', 'Valeur de la courgette crue.'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20020': {
    name: 'Courgette crue', gos: ABSENT,
    fructans: measured(0.01, 'SLO24'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20210': {
    name: 'Concombre sans peau', gos: ABSENT,
    fructans: measured(0, 'SLO24', 'Non détectable.'),
    sorbitol: estimated(0), mannitol: estimated(0),
    fructose: 0.75, glucose: 0.63,
    note: 'Fructose/glucose de l\'USDA (concombre pelé) plutôt que Ciqual (1,0 / 0,8).',
  },
  '20019': {
    name: 'Concombre', gos: ABSENT,
    fructans: measured(0, 'SLO24', 'Non détectable.'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20099': {
    name: 'Mâche', gos: ABSENT,
    fructans: estimated(0, 'Salades à feuilles : pauvres en FODMAP.'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '4102': {
    name: 'Patate douce cuite', gos: ABSENT,
    fructans: estimated(0),
    sorbitol: estimated(0),
    mannitol: derived(0.3, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil mannitol 0,2 g).'),
    note: 'Contient du mannitol : bien tolérée en portion moyenne, moins en grosse portion.',
  },
  '11033': { name: 'Basilic frais', gos: ABSENT, fructans: estimated(0), sorbitol: estimated(0), mannitol: estimated(0) },

  // ── Légumineuses ─────────────────────────────────────────────────────────
  '20532': {
    name: 'Pois chiches en conserve, égouttés',
    gos: measured(0.2, 'AFCD', 'Raffinose 0 + stachyose 0,2 g/100 g.'),
    fructans: estimated(0.3, 'Pois chiches secs cuits : 0,6 g/100 g (AFCD) ; une partie passe dans le jus de conserve.'),
    sorbitol: ABSENT, mannitol: ABSENT,
    note: 'En conserve et rincés, les pois chiches perdent une bonne partie de leurs GOS dans le jus : mieux tolérés que cuits à partir de secs.',
  },

  // ── Céréales, pains, féculents ───────────────────────────────────────────
  '7106': {
    name: 'Pain complet au seigle',
    fructans: estimated(1.2, 'Pains de seigle : plus de 2,5 g de FODMAP/100 g de matière sèche, surtout des fructanes (Ispiryan 2020) ; ramené au pain frais et à un pain mélangé blé/seigle.'),
    sorbitol: ABSENT,
    note: 'Le seigle est très riche en fructanes. Un pain au levain longue fermentation en contient moins.',
  },
  '9436': {
    name: 'Farine de blé T55',
    fructans: measured(0.75, 'SLO24', 'Farine blanche T500 slovène, équivalente.'),
    gos: estimated(0.2, 'Proche de la semoule de blé (0,24 g/100 g de raffinose).'),
    sorbitol: ABSENT, mannitol: ABSENT,
  },
  '32140': {
    name: "Flocons d'avoine",
    fructans: measured(0.32, 'SLO24', 'AFCD : 0,4 g/100 g.'),
    gos: measured(0.27, 'PREB25', 'Farine d\'avoine, raffinose + stachyose.'),
    sorbitol: ABSENT, mannitol: ABSENT,
  },
  '9100': {
    name: 'Riz blanc cru',
    fructans: estimated(0.1, 'L\'AFCD mesure 0,2 g/100 g de riz cru avec une méthode qui tend à surestimer ; le riz est classé sans FODMAP dans les listes publiées.'),
    gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT,
  },
  '9340': {
    name: 'Quinoa cru',
    fructans: measured(0.2, 'AFCD'),
    gos: measured(0.1, 'PREB25', 'Raffinose + stachyose.'),
    sorbitol: ABSENT, mannitol: ABSENT, fructoseExcess: estimated(0), lactose: 0,
  },
  '7352': {
    name: 'Galette de riz complet soufflé',
    fructans: measured(0.1, 'AFCD', 'Valeur du riz complet cru.'),
    gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT,
  },

  // ── Oléagineux, graines ──────────────────────────────────────────────────
  // Portions habituelles petites (10-20 g) ; GOS/fructanes plausibles mais
  // non mesurés → inconnus.
  '15047': { name: 'Graines de chia', sorbitol: ABSENT, mannitol: ABSENT },
  '15008': { name: 'Noix du Brésil', sorbitol: ABSENT, mannitol: ABSENT },
  '15010': {
    name: 'Graines de sésame', sorbitol: ABSENT, mannitol: ABSENT,
    fructans: measured(0.83, 'UG25'), gos: measured(1.93, 'UG25'), fructoseExcess: measured(0.28, 'UG25'),
  },
  '15203': {
    name: 'Tahin', sorbitol: ABSENT, mannitol: ABSENT,
    fructans: measured(0.49, 'UG25', 'Sésame grillé.'), gos: measured(2.46, 'UG25', 'Sésame grillé.'),
    fructoseExcess: measured(0.41, 'UG25', 'Sésame grillé.'),
  },
  '15202': { name: 'Beurre de cacahuète', sorbitol: ABSENT, mannitol: ABSENT },
  '31074': {
    name: 'Chocolat noir 70 %',
    sorbitol: measured(0, 'AFCD'), mannitol: ABSENT,
  },

  // ── Condiments, épices ───────────────────────────────────────────────────
  '11104': {
    name: 'Sauce soja', sorbitol: ABSENT, mannitol: ABSENT,
    fructans: estimated(0, 'Sauce fermentée : les FODMAP du soja et du blé sont en grande partie dégradés.'),
    gos: estimated(0),
  },
  '11021': { name: "Moutarde à l'ancienne", fructans: estimated(0), gos: estimated(0), sorbitol: ABSENT, mannitol: ABSENT },
  '11025': { name: 'Cannelle', fructans: estimated(0), gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT },
  '11005': {
    name: 'Curry en poudre', gos: ABSENT, sorbitol: ABSENT, mannitol: ABSENT,
    note: 'Certains mélanges contiennent de l\'ail ou de l\'oignon en poudre : vérifier la composition.',
  },

  // ── Ajouts du 2026-12-23 : ingrédients fréquents des recettes ────────────
  // Sels, sucres, amidon, vinaigres…
  '11058': { name: 'Sel iodé', ...NO_CARBS },
  '11017': { name: 'Sel', ...NO_CARBS },
  '11507': { name: 'Bicarbonate', ...NO_CARBS },
  '11007': { name: 'Gélatine', ...NO_CARBS },
  '16050': { name: 'Huile de coco', ...NO_CARBS },
  '31016': { name: 'Sucre blanc', ...NO_CARBS, note: 'Du saccharose pur : digéré normalement, ce n\'est pas un FODMAP.' },
  '31017': { name: 'Sucre roux', ...NO_FODMAP },
  '31044': { name: 'Sucre vanillé', ...NO_FODMAP },
  '31008': { name: 'Miel', ...NO_FODMAP, lactose: 0, note: 'Le miel contient plus de fructose que de glucose.' },
  '9510': { name: 'Amidon de maïs', fructans: estimated(0), gos: ABSENT },
  '11010': { name: 'Levure de boulanger', fructans: estimated(0), gos: ABSENT },
  '11018': { name: 'Vinaigre', fructans: estimated(0), gos: ABSENT },
  '11090': { name: 'Vinaigre de cidre', fructans: estimated(0), gos: ABSENT },
  '11091': { name: 'Vinaigre balsamique', fructans: estimated(0), gos: ABSENT },
  '11013': { name: 'Moutarde', fructans: estimated(0), gos: estimated(0) },
  '5215': { name: 'Vin blanc sec', fructans: estimated(0), gos: ABSENT, sorbitol: estimated(0), mannitol: estimated(0) },

  // Épices et herbes
  '11015': { name: 'Poivre noir', ...SEASONING },
  '11049': { name: 'Paprika', ...SEASONING },
  '11089': { name: 'Curcuma', ...SEASONING },
  '11006': { name: 'Gingembre en poudre', ...SEASONING },
  '11074': { name: 'Gingembre frais', ...SEASONING },
  '11014': { name: 'Persil', ...SEASONING },
  '11042': { name: 'Cumin', ...SEASONING_NO_SUGAR_DATA },
  '11088': { name: 'Piment de Cayenne', ...SEASONING_NO_SUGAR_DATA },
  '11038': { name: 'Thym', ...SEASONING_NO_SUGAR_DATA },
  '11060': { name: 'Herbes de Provence', ...SEASONING_NO_SUGAR_DATA },
  '11068': { name: 'Romarin', ...SEASONING_NO_SUGAR_DATA },
  '11094': { name: 'Coriandre fraîche', ...SEASONING_NO_SUGAR_DATA },
  '11027': { name: 'Menthe', ...SEASONING_NO_SUGAR_DATA },
  '11093': { name: 'Aneth', ...SEASONING_NO_SUGAR_DATA },
  '11002': { name: 'Cerfeuil', ...SEASONING_NO_SUGAR_DATA },
  '11057': { name: 'Vanille, gousse', ...SEASONING_NO_SUGAR_DATA },
  '11098': { name: 'Vanille, extrait', ...SEASONING_NO_SUGAR_DATA },
  '11003': {
    name: 'Ciboulette', ...SEASONING_NO_SUGAR_DATA,
    note: 'Vaut pour la ciboulette et le vert de ciboule. Le blanc de la ciboule contient des fructanes, comme l\'oignon.',
  },

  // Laitages dont Ciqual ne donne pas le lactose : sucres totaux ≈ lactose
  '21200': { name: 'Parmesan', ...DAIRY, lactose: 0 },
  '16404': { name: 'Beurre doux', ...DAIRY, lactose: 0.5 },
  '19663': { name: 'Petit-suisse 0 %', ...DAIRY, lactose: 4.2 },
  '19436': { name: 'Crème légère', ...DAIRY, lactose: 4.2 },
  '19432': { name: 'Spécialité à la crème légère', ...DAIRY, lactose: 4.5 },
  '19882': { name: 'Yaourt de brebis', ...DAIRY, lactose: 2.5 },

  // Agrumes et autres fruits
  '2007': { name: 'Jus de citron maison', ...CITRUS },
  '2028': { name: 'Jus de citron', ...CITRUS, fructoseExcess: estimated(0.1, 'Valeur du jus de citron frais.') },
  '2030': { name: 'Jus de citron vert frais', ...CITRUS },
  '2031': { name: 'Jus de citron vert', ...CITRUS, fructoseExcess: estimated(0, 'Valeur du jus de citron vert frais.') },
  '13009': { name: 'Citron', ...CITRUS },
  '13125': { name: 'Zeste de citron', ...CITRUS, fructoseExcess: estimated(0) },
  '2013': { name: 'Jus d\'orange frais', ...CITRUS },
  '13620': { name: 'Pomme Golden', ...APPLE },
  '13039': { name: 'Pomme', ...APPLE },
  '13187': { name: 'Compote de pommes', ...APPLE },
  '13025': { name: 'Mangue', ...FRUIT_BASE, fructans: estimated(0), sorbitol: estimated(0), mannitol: estimated(0) },
  '13014': {
    name: 'Fraise', ...FRUIT_BASE, fructans: estimated(0),
    sorbitol: measured(0, 'AFCD', 'Fraise au sirop.'), mannitol: measured(0, 'AFCD', 'Fraise au sirop.'),
  },
  '13015': { name: 'Framboise', ...FRUIT_BASE, fructans: measured(0.02, 'PREB25', 'Kestose.'), sorbitol: estimated(0), mannitol: estimated(0) },
  '13018': {
    name: 'Grenade', ...FRUIT_BASE, sorbitol: estimated(0), mannitol: estimated(0),
    fructans: derived(0.45, 'Déduit d\'une portion « verte » d\'environ 45 g (seuil 0,2 g).'),
  },
  '13046': {
    name: 'Raisin sec', sorbitol: estimated(0), mannitol: estimated(0),
    fructans: derived(1.8, 'Déduit d\'une portion « verte » d\'environ 11 g (seuil 0,2 g).'),
    gos: measured(0.05, 'PREB25', 'Raffinose.'),
  },
  '13033': { name: 'Olive verte', ...FRUIT_BASE, fructans: estimated(0) },

  // Légumes
  '11000': {
    name: 'Ail cru', fructans: measured(17.4, 'MUIR07'), gos: estimated(0),
    note: 'Aliment le plus riche en fructanes. Les fructanes ne passent pas dans l\'huile : une huile parfumée à l\'ail (ail retiré) n\'en contient pas.',
  },
  '20238': {
    name: 'Oignon rouge cru',
    fructans: estimated(1.5, 'Valeur retenue pour l\'oignon jaune.'),
    gos: estimated(0), sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20097': {
    name: 'Échalote crue', fructans: measured(8.9, 'MUIR07'),
    gos: estimated(0), sorbitol: estimated(0), mannitol: estimated(0),
    note: 'Bien plus riche en fructanes que l\'oignon : quelques grammes suffisent à dépasser le seuil.',
  },
  '20039': { name: 'Poireau', fructans: measured(0.24, 'SLO24'), gos: estimated(0), note: 'Le blanc contient bien plus de fructanes que le vert.' },
  '20056': {
    name: 'Champignon de Paris cru', fructans: estimated(0), gos: estimated(0), sorbitol: ABSENT,
    mannitol: measured(2.03, 'AGA13', '20,3 g/kg de champignon frais.'),
    note: 'Très riche en mannitol. Ciqual n\'indique que 0,28 g/100 g de polyols, bien en dessous des mesures publiées (1,5 à 2,3 g/100 g).',
  },
  '4008': { name: 'Pomme de terre crue', ...POTATO },
  '4007': { name: 'Pomme de terre nouvelle cuite', ...POTATO },
  '4101': {
    name: 'Patate douce crue', gos: ABSENT, fructans: estimated(0), sorbitol: estimated(0),
    mannitol: derived(0.3, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil mannitol 0,2 g).'),
    note: 'Contient du mannitol : bien tolérée en portion moyenne, moins en grosse portion.',
  },
  '20138': { name: 'Butternut crue', ...BUTTERNUT },
  '20141': { name: 'Butternut cuite', ...BUTTERNUT },
  '20385': {
    name: 'Tomate', ...TOMATO, fructose: 1.37, glucose: 1.25,
    note: 'Fructose/glucose de l\'USDA (1,37 / 1,25) plutôt que Ciqual (1,83 / 1,36). Une grosse portion de tomate peut quand même apporter un peu de fructose en excès.',
  },
  '20276': {
    name: 'Tomate ronde', ...TOMATO, fructose: 1.37, glucose: 1.25,
    note: 'Fructose/glucose de l\'USDA (1,37 / 1,25) plutôt que Ciqual (1,74 / 1,23).',
  },
  '20169': { name: 'Chair de tomate en conserve', ...TOMATO },
  '20137': { name: 'Tomate pelée en conserve', ...TOMATO },
  '20170': { name: 'Purée de tomates', ...TOMATO, lactose: 0 },
  '20260': { name: 'Coulis de tomate', ...TOMATO },
  '20068': { name: 'Concentré de tomate', ...TOMATO, fructans: estimated(0.05, 'Valeur de la tomate, concentrée environ 5 fois.') },
  '20053': {
    name: 'Aubergine crue', gos: ABSENT, fructans: estimated(0), mannitol: estimated(0),
    sorbitol: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil sorbitol 0,2 g) : borne haute.'),
  },
  '20057': {
    name: 'Brocoli cru', fructans: measured(0.02, 'SLO24'), gos: estimated(0), sorbitol: estimated(0), mannitol: estimated(0),
    note: 'Le fructose en excès est surtout dans les tiges ; les têtes sont mieux tolérées.',
  },
  '20016': {
    name: 'Chou-fleur cru', fructans: measured(0.09, 'SLO24'), gos: estimated(0), sorbitol: estimated(0),
    mannitol: derived(0.87, 'Déduit d\'une portion « verte » d\'environ 23 g (seuil mannitol 0,2 g). Une autre version de la liste donne 75 g : borne haute.'),
  },
  '20014': {
    name: 'Chou rouge cru', fructans: measured(0.03, 'SLO24', 'Valeur du chou.'),
    gos: derived(0.24, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil 0,2 g) : borne haute.'),
    sorbitol: estimated(0), mannitol: estimated(0),
  },
  '20061': {
    name: 'Haricot vert cru', fructans: measured(0.03, 'SLO24'),
    // GOS plausibles (gousse de légumineuse), non mesurés.
    sorbitol: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil sorbitol 0,2 g) : borne haute.'),
    mannitol: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil mannitol 0,2 g) : borne haute.'),
  },
  '20064': {
    name: 'Navet cru', gos: ABSENT, mannitol: estimated(0), fructoseExcess: estimated(0),
    fructans: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil 0,2 g) : borne haute.'),
    sorbitol: derived(0.27, 'Déduit d\'une portion « verte » d\'environ 75 g (seuil sorbitol 0,2 g) : borne haute.'),
  },
  '11350': {
    name: 'Poivron rouge cru', ...RED_PEPPER,
    fructoseExcess: derived(0.35, 'Déduit d\'une portion « verte » d\'environ 43 g (seuil fructose 0,15 g).'),
  },
  '20168': { name: 'Poivron jaune cru', ...RED_PEPPER },
  '20085': {
    name: 'Poivron vert cru', gos: ABSENT, sorbitol: estimated(0), mannitol: estimated(0),
    fructans: derived(0.26, 'Déduit d\'une portion « verte » d\'environ 77 g (seuil 0,2 g) : borne haute.'),
  },
  '20270': { name: 'Jeunes pousses d\'épinard', ...SPINACH },
  '20059': { name: 'Épinard cru', ...SPINACH },
  '11390': { name: 'Laitue', ...LEAFY },
  '25604': { name: 'Salade verte', ...LEAFY },
  '20272': { name: 'Mesclun', ...LEAFY },
  '20023': { name: 'Céleri branche', fructans: estimated(0), gos: estimated(0) },
  '20009': {
    name: 'Carotte crue', gos: ABSENT, fructans: measured(0.11, 'SLO24'),
    sorbitol: estimated(0), mannitol: estimated(0), fructose: 0.55, glucose: 0.59,
    note: 'Fructose/glucose de l\'USDA (0,55 / 0,59) plutôt que Ciqual (1,51 / 0,89), contraire à toutes les listes FODMAP.',
  },
  '11004': { name: 'Cornichon', gos: ABSENT, fructans: measured(0, 'SLO24', 'Non détectable.') },

  // Légumineuses et soja
  '20585': {
    name: 'Lentille verte sèche', fructans: measured(0.38, 'LEG19'),
    gos: measured(2.77, 'LEG19', 'Raffinose + stachyose, lentille crue.'),
    sorbitol: measured(0.63, 'LEG19'), mannitol: measured(0.03, 'LEG19'),
    note: 'Valeurs de la lentille crue : une partie des GOS part dans l\'eau de cuisson si on la jette.',
  },
  '20535': {
    name: 'Lentille corail sèche', fructans: measured(0.39, 'LEG19'),
    gos: measured(2.99, 'LEG19', 'Raffinose + stachyose, lentille crue.'),
    sorbitol: measured(0.65, 'LEG19'), mannitol: measured(0.02, 'LEG19'),
    note: 'Valeurs de la lentille crue. Souvent cuite sans jeter l\'eau : les GOS restent dans le plat.',
  },
  '20510': {
    name: 'Lentilles en conserve, égouttées',
    gos: derived(0.65, 'Fructanes et GOS ensemble, déduits d\'une portion « verte » d\'environ 46 g (seuil 0,3 g).'),
    fructans: estimated(0, 'Compté avec les GOS.'),
    // polyols : présents dans la lentille crue, non mesurés en conserve.
    note: 'En conserve et rincées, elles perdent une partie de leurs GOS dans le jus.',
  },
  '20524': {
    name: 'Haricots rouges en conserve, égouttés',
    fructans: measured(0.24, 'SLO24', 'Haricots en conserve.'),
    gos: derived(0.35, 'Déduit d\'une portion « verte » d\'environ 85 g (seuil 0,3 g).'),
    sorbitol: ABSENT, mannitol: ABSENT, fructoseExcess: estimated(0),
  },
  '20511': {
    name: 'Haricots blancs en conserve, égouttés',
    fructans: measured(0.24, 'SLO24', 'Haricots en conserve.'),
    // GOS certains mais non mesurés → « probablement élevé » par le nom.
    sorbitol: ABSENT, mannitol: ABSENT, fructoseExcess: estimated(0),
  },
  '20904': { name: 'Tofu ferme', fructans: estimated(0), gos: measured(0.14, 'PREB25', 'Raffinose + stachyose.') },
  '20906': { name: 'Tofu soyeux', fructans: estimated(0), gos: estimated(0.27, 'Valeur du lait de soja : le tofu soyeux n\'est pas égoutté.') },
  '11214': { name: 'Crème de soja', fructans: estimated(0), gos: estimated(0.27, 'Valeur du lait de soja.') },
  '20591': {
    name: 'Protéines de soja réhydratées',
    gos: estimated(1.6, 'Protéines de soja sèches (4,8 g/100 g), réhydratées environ 3 fois.'),
  },

  // Céréales
  '9119': {
    name: 'Riz basmati cru', fructans: measured(0.03, 'PL24'), gos: measured(0.01, 'PREB25'),
    sorbitol: ABSENT, mannitol: ABSENT,
  },
  '9440': { name: 'Farine de blé T45', ...WHITE_FLOUR },
  '9445': {
    name: 'Farine de blé T80', ...WHITE_FLOUR,
    fructans: estimated(1.1, 'Entre la farine blanche (0,75) et la farine complète (environ 2 g/100 g).'),
  },
  '9610': {
    name: 'Semoule de blé dur crue', fructans: measured(0.83, 'PL24'), gos: measured(0.24, 'PREB25', 'Raffinose.'),
    sorbitol: ABSENT, mannitol: ABSENT, fructoseExcess: estimated(0), lactose: 0,
  },
  '9690': {
    name: 'Boulgour cru', fructans: measured(0.5, 'PL24'), gos: measured(0.32, 'PREB25', 'Raffinose.'),
    sorbitol: ABSENT, mannitol: ABSENT, lactose: 0,
  },
  '9540': {
    name: 'Farine de sarrasin', fructans: measured(0.19, 'PL24', 'Sarrasin décortiqué.'), gos: measured(0, 'PREB25'),
    sorbitol: ABSENT, mannitol: ABSENT, fructoseExcess: estimated(0), lactose: 0,
  },
  '9555': {
    name: 'Farine de millet', fructans: measured(0.57, 'UG25', 'Millet en grains.'), gos: measured(0.06, 'PREB25'),
    sorbitol: ABSENT, mannitol: ABSENT,
  },

  // Oléagineux et coco
  '15041': { name: 'Amande émondée', ...ALMOND },
  '15000': { name: 'Amande', ...ALMOND },
  '15004': { name: 'Noisette', ...HAZELNUT },
  '15033': { name: 'Noisette grillée', ...HAZELNUT },
  '15005': { name: 'Noix', ...WALNUT },
  '14010': { name: 'Noix', ...WALNUT, fructoseExcess: estimated(0) },
  '15007': {
    name: 'Noix de coco sèche', ...COCONUT,
    sorbitol: derived(0.67, 'Déduit d\'une portion « verte » d\'environ 30 g (seuil sorbitol 0,2 g).'),
  },
  '18041': {
    name: 'Lait de coco', ...COCONUT,
    sorbitol: derived(0.33, 'Déduit d\'une portion « verte » d\'environ 60 g (seuil sorbitol 0,2 g).'),
  },
  '15100': {
    name: 'Crème de coco', ...COCONUT, fructoseExcess: estimated(0),
    sorbitol: estimated(0.33, 'Valeur du lait de coco.'),
  },
}

export function getCuratedFodmap(alimCode) {
  return alimCode != null ? FODMAP_DATA[String(alimCode)] || null : null
}
