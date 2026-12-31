import { describe, it, expect } from 'vitest'
import { dishNameForItem } from './shoppingDishes'
import { planToPlannedRows } from './mealPlannerApply'

const food = { alim_nom: 'Pomme', _source: 'ciqual', alim_code: '1', energie_kcal: 50 }
const recipe = (id, nom) => ({ kind: 'recette', id, nom, portionG: 300 })

function namesByFood(items) {
  const { rows } = planToPlannedRows(
    { days: [{ meals: [{ meal: 'Dîner', items }] }] },
    {
      startDateStr: '2026-12-31',
      recettesById: { chili: { portions: 1 }, mug: { portions: 1 } },
      templatesById: { t: { items: [{ food_name: 'Laitue', qty_g: 50 }] } },
    },
  )
  return Object.fromEntries(rows[0].items.map(i => [i.food_name, dishNameForItem(rows[0], i)]))
}

describe('dishNameForItem', () => {
  it('ne cite que le plat qui contient l\'aliment quand le repas en réunit plusieurs', () => {
    expect(namesByFood([
      recipe('chili', 'Chili con carne'),
      recipe('mug', 'Mug cake'),
      { kind: 'repas_type', id: 't', nom: 'Salade verte' },
      { kind: 'ajout', food, qty_g: 100 },
    ])).toEqual({
      'Chili con carne': 'Chili con carne',
      'Mug cake': 'Mug cake',
      Laitue: 'Salade verte',
      Pomme: null,
    })
  })

  it('garde le nom du repas pour des aliments sans plat', () => {
    expect(namesByFood([{ kind: 'ajout', food, qty_g: 100 }])).toEqual({ Pomme: 'Dîner' })
  })

  it('gère les repas déjà planifiés', () => {
    const it0 = { food_name: 'Riz', food_source: 'ciqual' }
    expect(dishNameForItem({ nom: 'Bowl', source_type: 'repas_type' }, it0)).toBe('Bowl')
    expect(dishNameForItem({ nom: 'Riz + thon', source_type: 'repas_type' }, it0)).toBe('Riz + thon')
    expect(dishNameForItem({ nom: 'A + B', source_type: 'libre' }, it0)).toBe(null)
  })
})
