import { describe, it, expect } from 'vitest'
import { scaleNutrients, parseDecimal } from './nutrients'

const lentilles = { food_name: 'Lentilles', qty_g: 100, energie_kcal: 120, proteines: 10, glucides: 16, lipides: 0.5, fibres: 8, sucres: 1, fer: 2.5, vit_c: null }

describe('scaleNutrients', () => {
  it('reproportionne les macros, les fibres et le détail', () => {
    expect(scaleNutrients(lentilles, 2)).toMatchObject({
      energie_kcal: 240, proteines: 20, glucides: 32, lipides: 1, fibres: 16, sucres: 2, fer: 5,
    })
  })
  it('garde « non renseigné » distinct de 0', () => {
    const out = scaleNutrients({ energie_kcal: 100 }, 2)
    expect(out.vit_c).toBeNull()
    expect(out.fibres).toBeNull()
    expect(out.proteines).toBe(0)
  })
})

describe('parseDecimal', () => {
  it('accepte la virgule et signale le vide', () => {
    expect(parseDecimal('12,5')).toBe(12.5)
    expect(parseDecimal('')).toBeNaN()
  })
})
