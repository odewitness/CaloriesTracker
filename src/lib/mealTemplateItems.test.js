import { describe, it, expect } from 'vitest'
import { resizeTemplateItem, hasInvalidQty, cleanTemplateItem } from './mealTemplateItems'

const item = { food_name: 'Riz', qty_g: 150, energie_kcal: 200, proteines: 4, glucides: 45, lipides: 1, fibres: 1.5, fer: 0.6 }

describe('grammage dans un repas type', () => {
  it('effacer puis retaper un grammage retrouve les bonnes valeurs', () => {
    let it_ = item
    for (const text of ['15', '1', '', '3', '30', '300']) it_ = resizeTemplateItem(it_, text)
    expect(cleanTemplateItem(it_)).toMatchObject({ qty_g: 300, energie_kcal: 400, fibres: 3, fer: 1.2 })
  })
  it('signale un champ laissé vide', () => {
    expect(hasInvalidQty(item)).toBe(false)
    expect(hasInvalidQty(resizeTemplateItem(item, ''))).toBe(true)
    expect(hasInvalidQty(resizeTemplateItem(item, '80'))).toBe(false)
  })
  it("n'enregistre pas les clés de saisie", () => {
    expect(Object.keys(cleanTemplateItem(resizeTemplateItem(item, '80'))).filter(k => k.startsWith('_'))).toEqual([])
  })
})
