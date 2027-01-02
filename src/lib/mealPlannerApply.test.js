import { describe, it, expect } from 'vitest'
import { planToPlannedRows } from './mealPlannerApply'
import { roundQty } from './nutrients'

describe('grammages du planificateur', () => {
  it('s’arrêtent à 2 chiffres après la virgule', () => {
    const { rows } = planToPlannedRows(
      { days: [{ meals: [
        { meal: 'Déjeuner', items: [{ kind: 'recette', id: 'r', nom: 'Curry', portions: 1 }] },
        { meal: 'Dîner', items: [{ kind: 'repas_type', id: 't', nom: 'Bol', portions: 1 }] },
      ] }] },
      {
        startDateStr: '2027-01-04',
        recettesById: { r: { poids_cru_g: 1553, portions: 3, energie_kcal: 100 } },
        templatesById: { t: { nb_portions: 3, items: [{ food_name: 'Riz', qty_g: 100, energie_kcal: 130 }] } },
      },
    )
    expect(rows.map(r => r.items[0].qty_g)).toEqual([517.67, 33.33])
  })
  it('une dose minuscule n’est pas ramenée à 0', () => {
    expect(roundQty(0.004)).toBe(0.004)
    expect(roundQty(150)).toBe(150)
  })
})
