// Convertit un produit brut de l'API Open Food Facts vers le même format
// qu'un aliment Ciqual/custom, pour que FoodRow/MacroPreview/scaleFood
// puissent le traiter sans distinction de source.
// Valeur /100 g d'OFF, ou null si le produit ne la déclare pas : pour les
// sucres utiles au calcul FODMAP, « non déclaré » ne doit pas devenir 0
// (voir docs/fodmap.md, null ≠ 0).
// Même règle pour les vitamines et minéraux : un 0 inventé crée un faux manque.
// `factor` convertit les grammes d'OFF vers l'unité de l'app (mg, µg).
function declared(n, key, factor = 1, digits = 2) {
  const v = n[key]
  return v == null || v === '' || Number.isNaN(Number(v)) ? null : parseFloat((Number(v) * factor).toFixed(digits))
}

export function mapOFFProduct(p) {
  const n = p.nutriments || {}
  return {
    alim_nom: p.product_name || p.product_name_fr || 'Produit inconnu',
    categorie: p.categories?.split(',')[0]?.trim() || 'Open Food Facts',
    marque: p.brands?.split(',')[0]?.trim() || '',
    energie_kcal: Math.round(n['energy-kcal_100g'] || (n['energy_100g'] || 0) / 4.184),
    proteines: parseFloat((n['proteins_100g'] || 0).toFixed(1)),
    glucides: parseFloat((n['carbohydrates_100g'] || 0).toFixed(1)),
    lipides: parseFloat((n['fat_100g'] || 0).toFixed(1)),
    fibres: parseFloat((n['fiber_100g'] || 0).toFixed(1)),
    vit_c: declared(n, 'vitamin-c_100g', 1000, 2),
    vit_d: declared(n, 'vitamin-d_100g', 1000000, 2),
    calcium: declared(n, 'calcium_100g', 1000, 1),
    fer: declared(n, 'iron_100g', 1000, 2),
    sucres: parseFloat((n['sugars_100g'] || 0).toFixed(1)),
    fructose: declared(n, 'fructose_100g'),
    glucose: declared(n, 'glucose_100g'),
    lactose: declared(n, 'lactose_100g'),
    polyols: declared(n, 'polyols_100g'),
    acides_gras_satures: parseFloat((n['saturated-fat_100g'] || 0).toFixed(2)),
    ag_monoinsatures: declared(n, 'monounsaturated-fat_100g'),
    ag_polyinsatures: declared(n, 'polyunsaturated-fat_100g'),
    cholesterol: declared(n, 'cholesterol_100g', 1000, 1),
    sel: parseFloat((n['salt_100g'] || 0).toFixed(2)),
    magnesium: declared(n, 'magnesium_100g', 1000, 1),
    potassium: declared(n, 'potassium_100g', 1000, 1),
    zinc: declared(n, 'zinc_100g', 1000, 2),
    sodium: declared(n, 'sodium_100g', 1000, 1),
    cuivre: declared(n, 'copper_100g', 1000, 2),
    iode: declared(n, 'iodine_100g', 1000000, 1),
    manganese: declared(n, 'manganese_100g', 1000, 2),
    phosphore: declared(n, 'phosphorus_100g', 1000, 1),
    selenium: declared(n, 'selenium_100g', 1000000, 1),
    vit_b1: declared(n, 'vitamin-b1_100g', 1000, 3),
    vit_b2: declared(n, 'vitamin-b2_100g', 1000, 3),
    vit_b3: declared(n, 'vitamin-pp_100g', 1000, 2),
    vit_b5: declared(n, 'pantothenic-acid_100g', 1000, 2),
    vit_b6: declared(n, 'vitamin-b6_100g', 1000, 3),
    vit_b12: declared(n, 'vitamin-b12_100g', 1000000, 3),
    vit_a: declared(n, 'vitamin-a_100g', 1000000, 2),
    vit_e_totale: declared(n, 'vitamin-e_100g', 1000, 2),
    vit_k1: declared(n, 'vitamin-k_100g', 1000000, 2),
    folates: declared(n, 'folates_100g', 1000000, 1),
    portions: p.serving_size ? [{ label: 'Portion recommandée', g: parseFloat(p.serving_size) || 100 }] : [],
    // Liste d'ingrédients et additifs, pour repérer les sources de FODMAP
    // (analyzeIngredients, src/lib/fodmap.js). Non enregistrés au journal.
    _ingredientsText: p.ingredients_text_fr || p.ingredients_text || '',
    _additives: Array.isArray(p.additives_tags) ? p.additives_tags : [],
    _source: 'off',
  }
}
