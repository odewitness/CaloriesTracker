import { ALL_NUTRIENT_KEYS } from './nutrients'

// ─────────────────────────────────────────────────────────────────────────────
// Calculs nutritionnels d'une recette (fonctions pures, testées dans
// recipeNutrition.test.js)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Somme les nutriments de tous les ingrédients (valeurs déjà scalées au poids).
 * Retourne un objet { energie_kcal, proteines, glucides, lipides, fibres, sel,
 *                     sucres, acides_gras_satures, ...ALL_NUTRIENT_KEYS }
 */
export function sumIngredients(ingredients) {
  const t = {
    energie_kcal: 0, proteines: 0, glucides: 0,
    lipides: 0, fibres: 0, sel: 0, sucres: 0, acides_gras_satures: 0,
  }
  for (const key of ALL_NUTRIENT_KEYS) t[key] = 0

  for (const ing of ingredients) {
    t.energie_kcal        += ing.energie_kcal        || 0
    t.proteines           += ing.proteines           || 0
    t.glucides            += ing.glucides            || 0
    t.lipides             += ing.lipides             || 0
    t.fibres              += ing.fibres              || 0
    // sel, sucres et acides_gras_satures font partie de ALL_NUTRIENT_KEYS :
    // ne pas les ajouter aussi à la main, sinon ils sont comptés deux fois.
    for (const key of ALL_NUTRIENT_KEYS) t[key] += ing[key] || 0
  }
  return t
}

/**
 * Calcule les valeurs nutritionnelles pour 100 g de plat cuit.
 * poidsReferenceG = poids cuit s'il est renseigné, sinon poids cru total.
 */
export function calcPer100g(totaux, poidsReferenceG) {
  if (!poidsReferenceG || poidsReferenceG <= 0) return null
  const factor = 100 / poidsReferenceG
  const per100 = {}
  per100.energie_kcal        = parseFloat(((totaux.energie_kcal        || 0) * factor).toFixed(1))
  per100.proteines           = parseFloat(((totaux.proteines           || 0) * factor).toFixed(2))
  per100.glucides            = parseFloat(((totaux.glucides            || 0) * factor).toFixed(2))
  per100.lipides             = parseFloat(((totaux.lipides            || 0) * factor).toFixed(2))
  per100.fibres              = parseFloat(((totaux.fibres              || 0) * factor).toFixed(2))
  per100.sel                 = parseFloat(((totaux.sel                 || 0) * factor).toFixed(2))
  per100.sucres              = parseFloat(((totaux.sucres              || 0) * factor).toFixed(2))
  per100.acides_gras_satures = parseFloat(((totaux.acides_gras_satures || 0) * factor).toFixed(2))
  for (const key of ALL_NUTRIENT_KEYS) {
    per100[key] = totaux[key] != null ? parseFloat((totaux[key] * factor).toFixed(4)) : null
  }
  return per100
}

/**
 * Poids de référence d'une recette : poids cuit s'il est renseigné, sinon poids
 * cru, sinon la somme des ingrédients. C'est l'unité du grammage qu'on mange.
 */
export function recipeReferenceWeight(recette, ingredients = []) {
  return Number(recette?.poids_cuit_g)
    || Number(recette?.poids_cru_g)
    || ingredients.reduce((s, i) => s + (parseFloat(i.qty_g) || 0), 0)
}

/**
 * Met les ingrédients (crus) d'une recette à l'échelle d'une quantité mangée,
 * avec des corrections éventuelles de grammage par ingrédient.
 * La cuisson fait perdre (ou prendre) du poids : le total est ramené en poids
 * de référence avec le même rapport que la recette, sinon une recette pesée
 * cuite change de grammage et de calories dès qu'on ouvre l'ajustement.
 *
 * @param {Array}  ingredients  lignes recette_ingredients (valeurs absolues)
 * @param {number} referenceG   cf. recipeReferenceWeight
 * @param {number} eatenG       quantité mangée, en poids de référence
 * @param {Object<string,number>} overrides  { [ingredientId]: grammes }
 * @param {Object<string,Object>} replacements  { [ingredientId]: aliment mis à sa
 *        place, avec ses valeurs pour son qty_g } ; un grammage corrigé s'y applique aussi
 */
export function scaleRecipeIngredients(ingredients, referenceG, eatenG, overrides = {}, replacements = {}) {
  const rawTotal = ingredients.reduce((s, i) => s + (parseFloat(i.qty_g) || 0), 0)
  const reference = referenceG > 0 ? referenceG : rawTotal
  const factor = reference > 0 ? eatenG / reference : 1
  const items = ingredients.map(i => {
    const baseQty = (parseFloat(i.qty_g) || 0) * factor
    const override = overrides[i.id]
    const other = replacements[i.id]
    if (other) {
      const otherQty = Number(other.qty_g) || 0
      const g = override != null && otherQty > 0 ? override / otherQty : 1
      const item = {
        id: i.id, food_name: other.food_name, food_source: other.food_source, food_ref_id: other.food_ref_id,
        qty_g: otherQty * g, qty_g_base: baseQty, remplace: i.food_name,
      }
      for (const key of ['energie_kcal', 'proteines', 'glucides', 'lipides', 'fibres', ...ALL_NUTRIENT_KEYS]) {
        item[key] = other[key] != null ? other[key] * g : null
      }
      return item
    }
    const f = override != null && baseQty > 0 ? factor * (override / baseQty) : factor
    const scaled = { id: i.id, food_name: i.food_name, qty_g: (parseFloat(i.qty_g) || 0) * f, qty_g_base: baseQty }
    for (const key of ['energie_kcal', 'proteines', 'glucides', 'lipides', 'fibres', ...ALL_NUTRIENT_KEYS]) {
      scaled[key] = i[key] != null ? i[key] * f : null
    }
    return scaled
  })
  const scaledRaw = items.reduce((s, i) => s + i.qty_g, 0)
  const totalQtyG = rawTotal > 0 ? scaledRaw * (reference / rawTotal) : 0
  return { items, totalQtyG }
}
