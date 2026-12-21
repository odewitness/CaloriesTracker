// ─────────────────────────────────────────────────────────────────────────────
// glycemicData.js — table de référence de l'index glycémique (IG), curatée à
// la main (voir docs/index-glycemique.md §4). Ciqual et Open Food Facts ne
// donnent pas l'IG. Clé = alim_code Ciqual. IG sur l'échelle glucose = 100.
//
// Niveaux de confiance :
//   - `measured` : même aliment mesuré dans les tables internationales 2021
//     (moyenne des tables quand elle existe, sinon mesure(s) la/les plus
//     proche(s) du produit français) ;
//   - `similar`  : aliment très proche mesuré (autre variété, autre mode de
//     cuisson voisin, famille de produits) ;
//   - `estimated` : pas de mesure trouvée dans les tables 2021 ; valeur
//     raisonnée, à vérifier (raison dans `note`).
//
// Aliments ABSENTS de la table : IG inconnu. Le calcul (glycemic.js) les
// traite par la borne du §3.2 (CG ≤ glucides de la portion) : une portion de
// moins de 10 g de glucides a une CG forcément faible ; au-delà, « inconnu »,
// jamais « faible ». Les légumes, laitages peu sucrés, viandes, poissons,
// œufs, huiles n'ont donc pas besoin d'y figurer (les laitages y sont quand
// même, la mesure existe et une grande portion peut dépasser 10 g).
// Les plats composés (chili, curry, paëlla, tajine, kebab, tartes…) sont
// volontairement absents : pas de mesure fiable, et le gras et les protéines
// changent beaucoup la réponse.
//
// Sources : GI_SOURCES. Constituée le 2026-12-21 à partir des ~100 aliments
// Ciqual qui apportent le plus de glucides dans les journaux des deux comptes
// (86 % des glucides Ciqual consommés).
// ─────────────────────────────────────────────────────────────────────────────

export const GI_SOURCES = {
  T1: 'Atkinson et al., International tables of glycemic index and glycemic load values 2021, Am J Clin Nutr — tableau supplémentaire 1 (méthode ISO 26642:2010)',
  T2: 'Atkinson et al., International tables… 2021 — tableau supplémentaire 2 (études hors norme ISO : moins de sujets, méthode plus ancienne)',
}

const measured = (gi, source, note) => ({ gi, confidence: 'measured', source, note })
const similar = (gi, source, note) => ({ gi, confidence: 'similar', source, note })
const estimated = (gi, note) => ({ gi, confidence: 'estimated', note })

export const GI_DATA = {
  // ── Fruits ───────────────────────────────────────────────────────────────
  '13005': { name: 'Banane', ...measured(51, 'T1', 'Bananes crues australiennes : 47, 49, 53 ; très mûre : 57. Plus la banane est mûre, plus l\'IG monte (verte bouillie : 37).') },
  '13044': { name: 'Raisin blanc', ...measured(54, 'T1', 'Raisins verts et rouges sans pépins : 50 à 59.') },
  '13045': { name: 'Raisin noir', ...measured(59, 'T1', 'Raisin noir Waltham Cross : 59.') },
  '13026': { name: 'Melon cantaloup', ...similar(65, 'T2', 'Cantaloup cru : 65 et 70 (T2) ; melon italien : 60 (T1). Peu de glucides par portion : CG modérée.') },
  '13191': { name: 'Pomme Gala', ...measured(44, 'T1', 'Pommes crues (Australie, 2020) : 44 ; Golden Delicious : 39 (T2).') },
  '13190': { name: 'Pomme Chantecler', ...measured(44, 'T1', 'Pommes crues (Australie, 2020) : 44 ; Golden Delicious : 39 (T2).') },
  '13021': { name: 'Kiwi', ...similar(52, 'T2', 'Kiwi vert : 58 ; kiwi jaune : 47.') },
  '13011': { name: 'Datte sèche', ...measured(54, 'T1', 'Moyenne de 19 dattes sèches. Varie de ~35 à ~70 selon la variété.') },
  '13042': { name: 'Pruneau', ...measured(29, 'T1', 'Pruneaux dénoyautés (Sunsweet) : 29.') },
  '13000': { name: 'Abricot cru', ...measured(38, 'T1', 'Abricots crus : 34 et 42.') },
  '13188': { name: 'Poire Conférence', ...measured(33, 'T1', 'Poire Williams mûre : 33 ; encore ferme : 24.') },
  '13149': { name: 'Nectarine', ...measured(43, 'T1', 'Nectarines crues : 43.') },
  '13027': { name: 'Mirabelle', ...estimated(45, 'Prunes : une seule mesure proche, 53 chez des personnes diabétiques (T2). Valeur prudente, à vérifier.') },
  '13041': { name: 'Reine-Claude', ...estimated(45, 'Prunes : une seule mesure proche, 53 chez des personnes diabétiques (T2). Valeur prudente, à vérifier.') },
  '13718': { name: 'Ananas au sirop léger', ...estimated(65, 'Ananas cru : 66 (Australie), 82 (Malaisie) ; pas de mesure de l\'ananas en conserve.') },
  '13716': { name: 'Ananas au jus', ...estimated(65, 'Ananas cru : 66 (Australie), 82 (Malaisie) ; pas de mesure de l\'ananas en conserve.') },
  '13187': { name: 'Compote de pommes sans sucres ajoutés', ...similar(42, 'T1', 'Pommes en conserve au jus : 42.') },
  '13210': { name: 'Purée de fruits sans sucres ajoutés', ...estimated(45, 'Selon les fruits ; pommes au jus : 42, poires au jus : 31.') },

  // ── Pains et biscottes ───────────────────────────────────────────────────
  '7106': { name: 'Pain complet au seigle', ...measured(60, 'T1', 'Moyenne de 13 pains de seigle ; pumpernickel : 49, seigle au levain : 48, seigle complet : 64-67 (T2).') },
  '7098': { name: 'Pain aux céréales / graines', ...measured(56, 'T1', 'Moyenne de 27 pains aux céréales ou aux graines.') },
  '7001': { name: 'Pain blanc', ...measured(73, 'T1', 'Moyenne de 35 pains de farine blanche. Baguette française : 95 dans une étude ancienne (T2, 3 sujets).') },
  '23210': { name: 'Baguette tradition', ...similar(73, 'T1', 'Moyenne des pains blancs : 73 ; pain français au levain : 80 (T2). La baguette industrielle a été mesurée à 95 (T2, 3 sujets) : sans doute plus haut que 73.') },
  '7002': { name: 'Pain au levain', ...measured(70, 'T1', 'Moyenne de 5 pains au levain de blé.') },
  '7099': { name: 'Pain de campagne', ...similar(70, 'T1', 'Pains au levain de blé : 70 ; pains blancs : 73.') },
  '7262': { name: 'Pain à burger complet', ...similar(70, 'T1', 'Pains de farine complète : 75 en moyenne ; pains blancs : 73 ; petits pains blancs à hamburger : 62.') },
  '7402': { name: 'Pain grillé complet', ...similar(75, 'T1', 'Moyenne de 8 pains de farine complète.') },
  '7414': { name: 'Tartine craquante aux fibres', ...similar(70, 'T2', 'Ryvita : 69 ; crispbread soufflé : 81.') },
  '7352': { name: 'Galette de riz complet soufflé', ...similar(82, 'T1', 'Galettes de riz soufflé : 82 (caramel, T1) et 82 (nature, T2).') },
  '7357': { name: 'Galette de céréales soufflées aux graines', ...estimated(75, 'Galettes de riz soufflé : 82 ; les graines baissent un peu la réponse.') },

  // ── Céréales du petit déjeuner ───────────────────────────────────────────
  '32140': { name: "Flocons d'avoine", ...similar(58, 'T1', 'Porridge de flocons d\'avoine : moyenne de 8 produits ; muesli : 55 ; avoine instantanée : 82.') },
  '32129': { name: 'Boules de maïs soufflées au miel', ...similar(80, 'T1', 'Corn Pops : 80 ; cornflakes : 80 en moyenne.') },

  // ── Viennoiseries, gâteaux, biscuits ─────────────────────────────────────
  '7615': { name: 'Croissant', ...measured(56, 'T1', 'Moyenne de deux croissants (45 et 67).') },
  '7720': { name: 'Pain aux raisins', ...estimated(55, 'Pain aux raisins grillé : 53 ; croissant : 56.') },
  '23909': { name: 'Cake aux fruits', ...measured(53, 'T1', 'Cake de Noël aux fruits : 53.') },
  '23588': { name: 'Gâteau au yaourt', ...estimated(55, 'Muffins : 53 en moyenne (13 produits) ; quatre-quarts : non mesuré dans les tables 2021.') },
  '24684': { name: 'Cookie au chocolat', ...similar(42, 'T1', 'Cookies aux pépites de chocolat Montana : moyenne de 8 études.') },
  '39527': { name: 'Glace', ...estimated(50, 'Glaces allégées : 36 en moyenne (17 produits) ; glace classique : 36 (T2, 5 sujets). Les glaces riches en gras ont un IG bas ; valeur prudente.') },
  '39520': { name: 'Glace gourmande', ...estimated(50, 'Glaces allégées : 36 en moyenne ; valeur prudente.') },

  // ── Céréales, féculents ──────────────────────────────────────────────────
  '23010': { name: 'Riz basmati cuit', ...measured(60, 'T1', 'Moyenne de 10 études sur le basmati blanc.') },
  '9119': { name: 'Riz thaï ou basmati cru', ...estimated(70, 'IG du riz une fois cuit. Basmati : 60 ; riz jasmin (thaï) : 89. Valeur intermédiaire faute de savoir lequel.') },
  '9105': { name: 'Riz étuvé', ...measured(64, 'T1', 'Moyenne de 10 études sur le riz étuvé (parboiled).') },
  '9113': { name: 'Riz semi-complet', ...estimated(65, 'Riz complet : 65 à 87 selon les études ; basmati blanc : 60.') },
  '23020': { name: 'Riz complet', ...similar(70, 'T1', 'Riz complet : 65, 78 et 87 (T1), 66 et 76 (T2) : très variable selon la variété.') },
  '9110': { name: 'Riz rouge', ...similar(76, 'T1', 'Riz rouge thaï non poli : 76.') },
  '9816': { name: 'Pâtes fraîches aux œufs', ...similar(46, 'T2', 'Tagliatelles aux œufs cuites 7 min : 46.') },
  '9822': { name: 'Pâtes sèches aux œufs', ...similar(46, 'T2', 'Tagliatelles aux œufs : 46 ; spaghetti blancs : 47 en moyenne.') },
  '9877': { name: 'Pâtes semi-complètes', ...similar(50, 'T1', 'Spaghetti complets : moyenne de 5 produits.') },
  '9875': { name: 'Pâtes sans gluten (riz et maïs)', ...measured(58, 'T1', 'Moyenne de 9 pâtes sans gluten.') },
  '9685': { name: 'Couscous complet cuit', ...similar(65, 'T1', 'Couscous réhydraté : 65 ; pas de mesure du couscous complet.') },
  '9686': { name: 'Couscous semi-complet cuit', ...similar(65, 'T1', 'Couscous réhydraté : 65.') },
  '9683': { name: 'Couscous cuit', ...measured(65, 'T1', 'Couscous réhydraté à l\'eau chaude : 65.') },
  '9681': { name: 'Couscous à cuire', ...measured(65, 'T1', 'Couscous réhydraté à l\'eau chaude : 65 (IG une fois préparé).') },
  '23500': { name: 'Semoule de blé dur cuite', ...similar(65, 'T1', 'Couscous réhydraté : 65.') },
  '9341': { name: 'Quinoa cuit', ...measured(53, 'T1', 'Moyenne de 4 quinoas.') },
  '9614': { name: 'Polenta', ...similar(68, 'T1', 'Porridge de farine de maïs (Chine) : 68.') },
  '26264': { name: 'Gnocchi', ...estimated(68, 'Pas de mesure dans les tables 2021 ; valeur des tables plus anciennes, à vérifier.') },

  // ── Pommes de terre, patate douce ────────────────────────────────────────
  '4007': { name: 'Pomme de terre nouvelle cuite à l\'eau', ...measured(62, 'T1', 'Pommes de terre fermes bouillies (Nicola) : 58-59 ; pomme de terre nouvelle : 78 (T1), 55-70 (T2). Refroidie : ~49.') },
  '4029': { name: 'Pomme de terre nouvelle cuite à l\'eau, sans peau', ...measured(62, 'T1', 'Pommes de terre fermes bouillies : 58-59 ; nouvelles : 55-78.') },
  '4028': { name: 'Pomme de terre cuite à l\'eau', ...measured(73, 'T1', 'Moyenne de 29 études. Refroidie puis mangée froide ou réchauffée : 49 en moyenne.') },
  '4002': { name: 'Pomme de terre au four, sans peau', ...measured(88, 'T1', 'Pommes de terre au four : 83 et 93.') },
  '4026': { name: 'Pomme de terre au four', ...measured(88, 'T1', 'Pommes de terre au four : 83 et 93.') },
  '4032': { name: 'Frites (friteuse)', ...estimated(65, 'Pas de mesure dans les tables 2021 ; le gras de friture baisse la réponse. Valeur des tables plus anciennes, à vérifier.') },
  '4044': { name: 'Frites au four', ...estimated(70, 'Pas de mesure dans les tables 2021 ; valeur prudente, à vérifier.') },
  '4102': { name: 'Patate douce cuite', ...measured(46, 'T1', 'Bouillie : 46 (13 études). Au four ou rôtie : 86-88, frite : 71. Le mode de cuisson change tout.') },

  // ── Légumineuses ─────────────────────────────────────────────────────────
  '20532': { name: 'Pois chiches en conserve', ...similar(36, 'T2', 'Pois chiches bouillis : 31 à 36 ; pas de mesure récente des pois chiches en conserve.') },
  '20587': { name: 'Lentilles vertes cuites', ...similar(30, 'T2', 'Lentilles vertes bouillies : 22, 30, 37 (T2). Lentilles canadiennes (T1) : 16 en moyenne.') },
  '20360': { name: 'Lentilles cuites', ...similar(30, 'T2', 'Lentilles bouillies : 18 à 37 selon les études.') },
  '20510': { name: 'Lentilles cuisinées en conserve', ...estimated(40, 'Lentilles bouillies : ~30 ; la conserve donne en général un IG un peu plus haut.') },
  '20508': { name: 'Flageolets en conserve', ...similar(35, 'T2', 'Haricots blancs et rouges bouillis : 29 à 40.') },
  '20194': { name: 'Haricots blancs sauce tomate', ...measured(48, 'T1', 'Baked beans : moyenne de 6 produits.') },
  '20036': { name: 'Petits pois en conserve', ...similar(36, 'T1', 'Petits pois : moyenne de 2 études ; surgelés : 29.') },
  '20326': { name: 'Petits pois cuits', ...measured(36, 'T1', 'Moyenne de 2 études.') },

  // ── Légumes riches en glucides ───────────────────────────────────────────
  '11500': { name: 'Betterave cuite', ...similar(64, 'T2', 'Une seule étude, 5 sujets, très imprécise (± 16). Peu de glucides par portion.') },
  '20305': { name: 'Carotte cuite', ...measured(32, 'T1', 'Moyenne de 2 études. Peu de glucides par portion.') },

  // ── Produits laitiers et boissons végétales ──────────────────────────────
  '19664': { name: 'Petit-suisse nature', ...similar(32, 'T1', 'Fromages frais : moyenne de 12 produits.') },
  '19644': { name: 'Fromage blanc 0 %', ...similar(32, 'T1', 'Fromages frais : moyenne de 12 produits.') },
  '19712': { name: 'Fromage blanc de brebis', ...similar(32, 'T1', 'Fromages frais : moyenne de 12 produits.') },
  '17010': { name: 'Skyr nature', ...similar(33, 'T1', 'Tous yaourts : moyenne de 72 études.') },
  '19860': { name: 'Yaourt à la grecque nature', ...similar(33, 'T1', 'Tous yaourts : moyenne de 72 études.') },
  '19400': { name: 'Yaourt nature au lait entier', ...similar(33, 'T1', 'Tous yaourts : moyenne de 72 études.') },
  '19865': { name: 'Kéfir', ...measured(36, 'T1', 'Kéfir nature allégé : 36.') },
  '19041': { name: 'Lait demi-écrémé', ...measured(27, 'T1', 'Laits demi-écrémés ou écrémés : moyenne de 6 études ; lait entier : 37.') },
  '18902': { name: 'Boisson soja sucrée aromatisée', ...similar(37, 'T1', 'Laits de soja entiers : moyenne de 5 études.') },

  // ── Sucres, confitures, confiseries ──────────────────────────────────────
  '31024': { name: 'Confiture de fraise', ...measured(51, 'T1', 'Confiture de fraise : 51.') },
  '31037': { name: "Confiture d'abricot", ...measured(57, 'T1', "Pâtes à tartiner à l'abricot : moyenne de 7 produits.") },
  '30994': { name: 'Confiture de figue', ...similar(55, 'T1', 'Confitures : fraise 51, abricot 57, marmelade d\'orange 51.') },
  '31060': { name: 'Bonbon gélifié', ...similar(78, 'T1', 'Bonbons gélifiés : 76 (T1) ; jelly beans : 80 (T2).') },

  // ── Plats ────────────────────────────────────────────────────────────────
  '25516': { name: 'Pizza', ...estimated(60, 'Pas de mesure dans les tables 2021 ; valeur des tables plus anciennes (pizza au fromage), à vérifier.') },
  '25478': { name: 'Pizza aux fromages', ...estimated(60, 'Pas de mesure dans les tables 2021 ; valeur des tables plus anciennes, à vérifier.') },
  '25404': { name: 'Pizza margherita', ...estimated(60, 'Pas de mesure dans les tables 2021 ; valeur des tables plus anciennes, à vérifier.') },
  '25477': { name: 'Pizza champignons fromage', ...estimated(60, 'Pas de mesure dans les tables 2021 ; valeur des tables plus anciennes, à vérifier.') },
}

export function getCuratedGi(alimCode) {
  return alimCode != null ? GI_DATA[String(alimCode)] || null : null
}
