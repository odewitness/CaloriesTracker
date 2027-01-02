import { describe, it, expect } from 'vitest'
import { scaleRecipeIngredients, sumIngredients } from './recipeNutrition'
import { toIngredientsDetail, rescaleIngredientsDetail, readAdjustments, applyIngredientsDetail, buildRecipeEntry } from './ingredientsDetail'
import { searchRecipesByName } from './recipeSearch'
import { sumGl } from './glycemic'

const ingredients = [
  { id: 'a', food_name: 'Boeuf', food_source: 'ciqual', food_ref_id: '1', qty_g: 600, energie_kcal: 900, proteines: 120, glucides: 0, lipides: 45, fibres: 0, fer: 15 },
  { id: 'b', food_name: 'Riz', food_source: 'custom', food_ref_id: 'riz', qty_g: 400, energie_kcal: 520, proteines: 10, glucides: 112, lipides: 1, fibres: 2, fer: 1 },
]
const recette = { id: 'r', nom: 'Bœuf au riz', poids_cru_g: 1000, poids_cuit_g: 800 }
const quinoa = { food_name: 'Quinoa', food_source: 'custom', food_ref_id: 'quinoa', qty_g: 100, energie_kcal: 120, proteines: 4, glucides: 20, lipides: 2, fibres: 3, fer: 1.5 }
// 200 g mangés = 250 g crus : 150 g de boeuf, 100 g de riz.
const replaced = (overrides = {}) => scaleRecipeIngredients(ingredients, 800, 200, overrides, { b: quinoa })

describe('remplacer un ingrédient', () => {
  it('compte les valeurs du remplaçant, pas celles de l’original', () => {
    const { items, totalQtyG } = replaced()
    expect(totalQtyG).toBeCloseTo(200)
    expect(items[1]).toMatchObject({ food_name: 'Quinoa', remplace: 'Riz', qty_g: 100, qty_g_base: 100 })
    const t = sumIngredients(items)
    expect(t.energie_kcal).toBeCloseTo(225 + 120)
    expect(t.fer).toBeCloseTo(3.75 + 1.5)
  })
  it('un grammage corrigé ensuite s’applique au remplaçant', () => {
    const { items, totalQtyG } = replaced({ b: 50 })
    expect(items[1]).toMatchObject({ qty_g: 50, energie_kcal: 60 })
    expect(totalQtyG).toBeCloseTo(160)
  })
  it('se rouvre à l’identique, même après un changement de quantité', () => {
    const first = replaced({ a: 300 })
    const detail = rescaleIngredientsDetail(toIngredientsDetail(first.items), 2)
    const start = readAdjustments(ingredients, detail)
    expect(start.eatenRawG).toBeCloseTo(500)
    const again = scaleRecipeIngredients(ingredients, 800, start.eatenRawG * 0.8, start.overrides, start.replacements)
    expect(again.totalQtyG).toBeCloseTo(first.totalQtyG * 2)
    expect(sumIngredients(again.items).energie_kcal).toBeCloseTo(sumIngredients(first.items).energie_kcal * 2)
    expect(toIngredientsDetail(again.items)).toEqual(detail)
  })
  it('une entrée sans correction se rouvre sans correction', () => {
    const detail = toIngredientsDetail(scaleRecipeIngredients(ingredients, 800, 200).items)
    expect(readAdjustments(ingredients, detail)).toEqual({ overrides: {}, replacements: {}, eatenRawG: null })
    expect(readAdjustments(ingredients, null).eatenRawG).toBe(null)
  })
  it('la charge glycémique suit le remplaçant', () => {
    const { items, totalQtyG } = replaced()
    const entry = { id: 'e', ...buildRecipeEntry({ recette, items, totalQtyG }) }
    const ctx = { customGi: new Map([['riz', 70], ['quinoa', 50]]), recipes: new Map([['r', { recette, ingredients }]]) }
    expect(entry).toMatchObject({ food_name: 'Bœuf au riz', food_source: 'recette', food_ref_id: 'r', qty_g: 200, glucides: 20 })
    expect(sumGl([entry], ctx).gl).toBeCloseTo(10)
    expect(sumGl([{ ...entry, ingredients_detail: null }], ctx).gl).toBeCloseTo(0.7 * 28)
  })
  it('garde le poids total de la recette', () => {
    const rows = applyIngredientsDetail(ingredients, toIngredientsDetail(replaced({ b: 50 }).items))
    expect(rows.map(r => r.qty_g)).toEqual([750, 250])
    expect(rows[1].glucides).toBeCloseTo(50)
  })
})

describe('searchRecipesByName', () => {
  const list = ['Salade de pâtes', 'Pâtes au saumon', 'Crêpes', 'Bœuf au riz'].map(nom => ({ nom }))
  const names = (q) => searchRecipesByName(list, q).map(r => r.nom)
  it('ignore accents, ligatures et ordre des mots', () => {
    expect(names('pates')).toEqual(['Pâtes au saumon', 'Salade de pâtes'])
    expect(names('saumon pates')).toEqual(['Pâtes au saumon'])
    expect(names('boeuf')).toEqual(['Bœuf au riz'])
  })
  it('ne se limite pas à quelques recettes', () => {
    expect(searchRecipesByName(Array.from({ length: 100 }, (_, i) => ({ nom: `Poulet ${i}` })), 'poulet')).toHaveLength(100)
  })
})
