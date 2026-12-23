import { describe, it, expect } from 'vitest'
import { sumGl, scaleGlRows, glSumText, glSumLevel, recipeGlRows } from './glycemic'

// IG saisi dans la fiche perso : ne dépend pas de la table Ciqual.
const ctx = { customGi: new Map([['riz', 50]]), recipes: new Map() }
const rice = { id: 1, food_name: 'Riz maison', food_source: 'custom', food_ref_id: 'riz', qty_g: 400, glucides: 120 }
const mystery = { id: 2, food_name: 'Aliment mystère', food_source: 'ciqual', food_ref_id: 'inconnu', qty_g: 100, glucides: 40 }

describe('charge glycémique d’une portion', () => {
  it('divise la CG du plat par le nombre de portions', () => {
    const sum = sumGl(scaleGlRows([rice], 1 / 4), ctx)
    expect(sum.gl).toBeCloseTo(15) // 30 g de glucides × 50 / 100
    expect(glSumText(sum)).toBe('CG 15')
    expect(glSumLevel(sum)).toBe('medium')
  })

  it('signale une valeur incomplète quand un IG manque', () => {
    const sum = sumGl(scaleGlRows([rice, mystery], 1 / 2), ctx)
    expect(glSumText(sum)).toBe('CG ≥ 30')
    expect(glSumLevel(sum)).toBe('unknown')
  })

  it('un IG inconnu est « faible » seulement à 10 g de glucides ou moins', () => {
    expect(glSumText(sumGl(scaleGlRows([mystery], 1), ctx))).toBe('CG inconnue')
    expect(glSumText(sumGl(scaleGlRows([mystery], 1 / 4), ctx))).toBe('CG faible')
  })

  it('n’affiche rien sans glucides', () => {
    expect(glSumText(sumGl([], ctx))).toBeNull()
    expect(glSumText(sumGl(scaleGlRows([{ ...rice, glucides: 0 }], 1), ctx))).toBeNull()
  })

  it('donne la même CG par la fiche et par une ligne « recette » du planning', () => {
    const data = { recette: { portions: 4, poids_cuit_g: 1000 }, ingredients: [rice] }
    const direct = sumGl(scaleGlRows([rice], 1 / 4), ctx).gl
    expect(sumGl(recipeGlRows(data, 250), ctx).gl).toBeCloseTo(direct)
    const planned = { id: 9, food_name: 'Plat', food_source: 'recette', food_ref_id: 'r1', qty_g: 250, glucides: 30 }
    expect(sumGl([planned], { ...ctx, recipes: new Map([['r1', data]]) }).gl).toBeCloseTo(direct)
  })
})
