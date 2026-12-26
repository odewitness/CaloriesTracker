import { describe, it, expect } from 'vitest'
import { addMicroContribution, buildMealPlan, dishKey, fillDayMicros, makeRng, varietyPool } from './mealPlanner'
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

describe('variété des plans', () => {
  const plats = Array.from({ length: 60 }, (_, i) => ({
    id: `p${i}`, nom: `Plat ${i}`, categories: ['Plat'], portions: 1, poids_cru_g: 400,
    energie_kcal: 150 + i, proteines: 9, glucides: 15, lipides: 5, fibres: 3,
  }))
  const t = { kcal: 700, prot: 40, gluc: 70, lip: 25 }
  const plan = (extra) => buildMealPlan({
    days: 5, addFoods: false, mealTargets: { 'Déjeuner': t, 'Dîner': t }, recettes: plats,
    mealConfig: { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 3 }], 'Dîner': [{ categorie: 'Plat', nbDifferentes: 3 }] },
    ...extra,
  }).picks.Plat.map(c => c.id)

  it('ne repropose pas les plats des derniers plans', () => {
    let recent = []
    for (let i = 0; i < 6; i++) {
      const ids = plan({ recentIds: recent, options: { seed: i + 1 } })
      expect(ids).toHaveLength(3)
      expect(ids.filter(id => recent.includes(id))).toEqual([])
      recent = [...ids, ...recent]
    }
  })

  it('garde une recette imposée même si elle est récente', () => {
    const slot = { categorie: 'Plat', nbDifferentes: 3, pinnedIds: ['p5'] }
    expect(plan({ recentIds: ['p5'], mealConfig: { 'Déjeuner': [slot] } })).toContain('p5')
  })

  it('traite une recette et sa copie CG basse comme le même plat', () => {
    expect(dishKey('Dahl (CG basse)')).toBe(dishKey('Dahl'))
    const recettes = plats.slice(0, 20).flatMap(r => [r, { ...r, id: `${r.id}b`, nom: `${r.nom} (CG basse)` }])
    for (let seed = 1; seed <= 5; seed++) {
      const dishes = plan({ recettes, options: { seed } }).map(id => id.replace('b', ''))
      expect(new Set(dishes).size).toBe(3)
    }
  })

  it('fait revenir les plats les plus anciens quand il manque du choix', () => {
    const vivier = plats.slice(0, 14).map(r => ({ id: r.id, nom: r.nom }))
    const recentDishes = vivier.map(c => dishKey(c.nom))
    const ids = varietyPool(vivier, { recentDishes, wanted: 3, rng: makeRng(1) }).map(c => c.id)
    expect(ids).toHaveLength(12)
    expect(ids).not.toContain('p0')
    expect(ids).not.toContain('p1')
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
