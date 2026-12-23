import { describe, it, expect } from 'vitest'
import { sumIngredients, calcPer100g, recipeReferenceWeight, scaleRecipeIngredients } from './recipeNutrition'

const ingredients = [
  { id: 'a', food_name: 'Boeuf', qty_g: 600, energie_kcal: 900, proteines: 120, glucides: 0, lipides: 45, fibres: 0, sel: 1, sucres: 0, acides_gras_satures: 18, fer: 15 },
  { id: 'b', food_name: 'Carottes', qty_g: 400, energie_kcal: 160, proteines: 4, glucides: 32, lipides: 1, fibres: 12, sel: 0.4, sucres: 20, acides_gras_satures: 0.2, fer: 1 },
]
const cuite = { poids_cru_g: 1000, poids_cuit_g: 800 }

describe('sumIngredients', () => {
  it('compte chaque nutriment une seule fois', () => {
    const t = sumIngredients(ingredients)
    expect(t.sucres).toBe(20)
    expect(t.sel).toBeCloseTo(1.4)
    expect(t.acides_gras_satures).toBeCloseTo(18.2)
    expect(t.fibres).toBe(12)
    expect(t.energie_kcal).toBe(1060)
  })
})

describe('recipeReferenceWeight', () => {
  it('préfère le cuit, puis le cru, puis la somme', () => {
    expect(recipeReferenceWeight(cuite, ingredients)).toBe(800)
    expect(recipeReferenceWeight({ poids_cru_g: 1000 }, ingredients)).toBe(1000)
    expect(recipeReferenceWeight({}, ingredients)).toBe(1000)
  })
})

describe('scaleRecipeIngredients', () => {
  it('sans correction, une recette pesée cuite garde son grammage et ses calories', () => {
    const { items, totalQtyG } = scaleRecipeIngredients(ingredients, 800, 200)
    expect(totalQtyG).toBeCloseTo(200)
    expect(sumIngredients(items).energie_kcal).toBeCloseTo(265)
    expect(items[0].qty_g).toBeCloseTo(150)
    const per100 = calcPer100g(sumIngredients(items), totalQtyG)
    expect(per100.energie_kcal).toBeCloseTo(calcPer100g(sumIngredients(ingredients), 800).energie_kcal, 1)
  })
  it('applique une correction à un seul ingrédient', () => {
    const { items, totalQtyG } = scaleRecipeIngredients(ingredients, 1000, 1000, { b: 200 })
    expect(totalQtyG).toBeCloseTo(800)
    expect(items[1]).toMatchObject({ qty_g: 200, qty_g_base: 400, energie_kcal: 80, fibres: 6 })
    expect(items[0].energie_kcal).toBe(900)
  })
})
