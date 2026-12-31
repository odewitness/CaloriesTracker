import { describe, it, expect } from 'vitest'
import { VITAMIN_FIELDS, MINERAL_FIELDS } from './nutrients'
import { getFieldStatus, getLimitValue, limitNote } from './nutrientStatus'
import { getComplementNutrients } from './complementNutrients'

const field = key => [...VITAMIN_FIELDS, ...MINERAL_FIELDS].find(f => f.key === key)

describe('limites de sécurité', () => {
  it('B6 et sélénium : la limite porte sur le total', () => {
    expect(getFieldStatus(field('vit_b6'), { vit_b6: 11.9 })).toBe('ok')
    expect(getFieldStatus(field('vit_b6'), { vit_b6: 12 })).toBe('excess')
    expect(getFieldStatus(field('selenium'), { selenium: 254 })).toBe('ok')
    expect(getFieldStatus(field('selenium'), { selenium: 255 })).toBe('excess')
  })

  it('magnésium : seuls les compléments comptent', () => {
    const f = field('magnesium')
    expect(getFieldStatus(f, { magnesium: 600 })).toBe('ok')
    expect(getFieldStatus(f, { magnesium: 600 }, { magnesium: 200 })).toBe('ok')
    expect(getFieldStatus(f, { magnesium: 400 }, { magnesium: 250 })).toBe('excess')
  })

  it('vitamine A : le bêta-carotène ne compte pas, le rétinol oui', () => {
    const f = field('vit_a')
    expect(getFieldStatus(f, { vit_a: 5000, beta_carotene: 30000 })).toBe('ok')
    expect(getFieldStatus(f, { vit_a: 5000, retinol: 4900 })).toBe('excess')
  })

  it('vitamine A d’un complément sans détail : comptée comme rétinol', () => {
    const f = field('vit_a')
    expect(getLimitValue(f, { vit_a: 3200 }, { vit_a: 3200 })).toBe(3200)
    expect(getLimitValue(f, { vit_a: 3200, beta_carotene: 19200 }, { vit_a: 3200, beta_carotene: 19200 })).toBe(0)
    // Rétinol des aliments et du complément, sans compter deux fois ce dernier.
    expect(getLimitValue(f, { retinol: 1500, vit_a: 1500 }, { retinol: 500, vit_a: 500 })).toBe(1500)
  })

  it('B9 : les folates des aliments ne comptent pas', () => {
    const f = field('folates')
    expect(getFieldStatus(f, { folates: 1200 })).toBe('ok')
    expect(getFieldStatus(f, { folates: 1200, acide_folique: 1000 })).toBe('excess')
    expect(getFieldStatus(f, { folates: 1300 }, { folates: 1000 })).toBe('excess')
  })

  it('sans dépassement, le statut suit toujours le besoin', () => {
    expect(getFieldStatus(field('magnesium'), { magnesium: 100 })).toBe('low')
    expect(getFieldStatus(field('sel'), { sel: 9 })).toBe('excess')
  })

  it('carte d’un complément : la dose entière compte', () => {
    const status = (food, scale) => getComplementNutrients(food, scale)[0].status
    expect(status({ magnesium: 30000 }, 0.01)).toBe('excess')
    expect(status({ magnesium: 30000 }, 0.005)).toBe('mid')
  })

  it('explique la portée de la limite', () => {
    expect(limitNote(field('magnesium'))).toContain('250 mg par jour, pour les compléments seulement')
    expect(limitNote(field('vit_b6'))).toBe('Limite de sécurité : 12 mg par jour.')
    expect(limitNote(field('potassium'))).toBeNull()
    expect(limitNote({ label: 'Fructose', unit: 'g' })).toBeNull()
  })
})
