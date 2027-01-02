import { ALL_NUTRIENT_KEYS, scaleFood, scaleNutrients } from './nutrients'
import { sumIngredients, calcPer100g } from './recipeNutrition'

// ─────────────────────────────────────────────────────────────────────────────
// journal.ingredients_detail — ce que contenait vraiment une recette mangée :
//   [{ food_name, qty_g, qty_g_avant?, remplace?, ... }]
//   qty_g_avant : grammage prévu par la recette, si l'ingrédient a été corrigé ;
//   remplace    : nom de l'ingrédient d'origine, si un autre a pris sa place.
//                 La ligne porte alors aussi food_source, food_ref_id et les
//                 nutriments du remplaçant, pour qty_g grammes (ils ne sont
//                 nulle part ailleurs : la recette enregistrée ne change pas).
// ─────────────────────────────────────────────────────────────────────────────

const NUTRIENT_KEYS = ['energie_kcal', 'proteines', 'glucides', 'lipides', 'fibres', ...ALL_NUTRIENT_KEYS]
const round1 = (v) => Math.round(v * 10) / 10

// Ne garde que les nutriments renseignés.
function scalePresent(row, factor) {
  const scaled = scaleNutrients(row, factor)
  return Object.fromEntries(NUTRIENT_KEYS.filter(k => row[k] != null).map(k => [k, scaled[k]]))
}

/** Lignes de scaleRecipeIngredients → instantané à enregistrer. */
export function toIngredientsDetail(items) {
  return items.map(i => {
    const qty_g = round1(i.qty_g)
    const before = round1(i.qty_g_base)
    if (i.remplace) {
      return {
        food_name: i.food_name, qty_g, qty_g_avant: before, remplace: i.remplace,
        food_source: i.food_source, food_ref_id: i.food_ref_id, ...scalePresent(i, 1),
      }
    }
    return Math.abs(qty_g - before) >= 0.5
      ? { food_name: i.food_name, qty_g, qty_g_avant: before }
      : { food_name: i.food_name, qty_g }
  })
}

/** Même instantané pour une autre quantité totale. */
export function rescaleIngredientsDetail(detail, factor) {
  return (detail || []).map(i => ({
    ...i,
    qty_g: round1(i.qty_g * factor),
    ...(i.qty_g_avant != null ? { qty_g_avant: round1(i.qty_g_avant * factor) } : {}),
    ...(i.remplace ? scalePresent(i, factor) : {}),
  }))
}

function groupByOriginalName(detail) {
  const map = new Map()
  for (const d of detail) {
    const name = d.remplace || d.food_name
    map.set(name, [...(map.get(name) || []), d])
  }
  return map
}

/**
 * Retrouve les corrections d'un instantané, pour rouvrir l'ajustement là où on
 * l'avait laissé. `eatenRawG` = poids cru de la portion AVANT correction, null
 * s'il n'y a aucune correction à reprendre.
 */
export function readAdjustments(ingredients, detail) {
  const byName = groupByOriginalName(detail || [])
  const overrides = {}
  const replacements = {}
  let beforeG = 0
  let recipeG = 0
  for (const ing of ingredients) {
    const d = byName.get(ing.food_name)?.shift()
    if (!d) continue
    beforeG += Number(d.qty_g_avant ?? d.qty_g) || 0
    recipeG += Number(ing.qty_g) || 0
    if (d.remplace) replacements[ing.id] = d
    else if (d.qty_g_avant != null) overrides[ing.id] = Number(d.qty_g)
  }
  const adjusted = Object.keys(overrides).length + Object.keys(replacements).length > 0
  const rawTotal = ingredients.reduce((s, i) => s + (Number(i.qty_g) || 0), 0)
  return { overrides, replacements, eatenRawG: adjusted && recipeG > 0 ? (beforeG / recipeG) * rawTotal : null }
}

/**
 * Ingrédients d'une recette tels qu'ils ont été mangés : grammages corrigés et
 * ingrédients remplacés. Le poids total de la recette est conservé, c'est la
 * quantité mangée qui fixe l'échelle ensuite.
 */
export function applyIngredientsDetail(ingredients, detail) {
  const eaten = (detail || []).filter(d => Number(d.qty_g) > 0)
  const eatenSum = eaten.reduce((s, d) => s + Number(d.qty_g), 0)
  const rawSum = (ingredients || []).reduce((s, i) => s + (Number(i.qty_g) || 0), 0)
  if (!eatenSum || !rawSum) return ingredients || []
  const byName = groupByOriginalName(eaten)
  return ingredients.map(i => {
    const d = byName.get(i.food_name)?.shift()
    if (!d) return i
    const qty_g = (Number(d.qty_g) / eatenSum) * rawSum
    if (d.remplace) {
      return {
        id: i.id, food_name: d.food_name, food_source: d.food_source, food_ref_id: d.food_ref_id,
        ...scalePresent(d, qty_g / Number(d.qty_g)), qty_g,
      }
    }
    return Number(i.qty_g) > 0 ? { ...i, ...scalePresent(i, qty_g / Number(i.qty_g)), qty_g } : i
  })
}

/** Lignes de journal + les ingrédients de remplacement qu'elles contiennent. */
export function withReplacements(rows) {
  const extra = (rows || []).flatMap(r => (r.ingredients_detail || []).filter(d => d.remplace))
  return extra.length ? [...rows, ...extra] : rows || []
}

/** Entrée de journal (sans repas ni date) pour une recette entière. */
export function buildRecipeEntry({ recette, items, totalQtyG }) {
  const qty = round1(totalQtyG)
  const per100 = calcPer100g(sumIngredients(items), totalQtyG)
  return {
    ...scaleFood({ ...per100, alim_nom: recette.nom, _source: 'recette', id: recette.id }, qty),
    ingredients_detail: toIngredientsDetail(items),
  }
}
