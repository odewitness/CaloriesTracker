import { describe, it, expect } from 'vitest'
import { addMicroContribution, fillDayMicros } from './mealPlanner'
import { batchRefsFromPlannedRows } from './mealPlannerApply'
import { mapOFFProduct } from './openFoodFacts'
import { MINERAL_FIELDS, VITAMIN_FIELDS } from './nutrients'

describe('vitamines et minéraux du planificateur', () => {
  it("compte l'apport d'une recette à la portion", () => {
    const acc = {}
    addMicroContribution(acc, { kind: 'recette', id: 'r', portionG: 300, portions: 2 }, { recettesById: { r: { fer: 1.5 } }, templatesById: {} })
    expect(acc.fer).toBeCloseTo(9)
  })

  it("n'ajoute pas deux aliments pour un manque déjà comblé par le premier", () => {
    // Journée complète partout, sauf en fer.
    const day = Object.fromEntries([...VITAMIN_FIELDS, ...MINERAL_FIELDS].map(f => [f.key, f.ref]))
    day.fer = 6
    const foods = [1, 2, 3].map(i => ({ alim_code: String(i), alim_nom: `Riche en fer ${i}`, energie_kcal: 100, proteines: 0, glucides: 0, lipides: 0, fibres: 0, fer: 20 }))
    const meal = { meal: 'Dîner', items: [], totals: { kcal: 0, prot: 0, gluc: 0, lip: 0, fibres: 0 }, target: { kcal: 800, prot: 0, gluc: 0, lip: 0, fibres: 0 } }
    const added = fillDayMicros(day, [meal], foods, {}, () => 0, new Set(), 800)
    expect(added).toHaveLength(1)
    expect(added[0].qty_g).toBe(50)
  })
})

describe('batchRefsFromPlannedRows', () => {
  it('retrouve recettes et repas types, sans doublon', () => {
    const rows = [
      { source_type: 'recette', source_id: 'r1', items: [{ food_source: 'recette', food_ref_id: 'r1' }] },
      { source_type: 'libre', source_id: null, items: [{ food_source: 'recette', food_ref_id: 'r2' }, { food_source: 'ciqual', food_ref_id: '1' }] },
      { source_type: 'repas_type', source_id: 't1', items: [] },
    ]
    expect(batchRefsFromPlannedRows(rows)).toEqual({ recetteIds: ['r1', 'r2'], repasTypeIds: ['t1'] })
  })
})

describe('Open Food Facts', () => {
  it('une vitamine non déclarée reste inconnue, un 0 déclaré reste 0', () => {
    const p = mapOFFProduct({ nutriments: { iron_100g: 0.0025, calcium_100g: 0 } })
    expect(p.fer).toBe(2.5)
    expect(p.calcium).toBe(0)
    expect(p.vit_c).toBeNull()
  })
})
