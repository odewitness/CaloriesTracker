import { describe, it, expect } from 'vitest'
import { VITAMIN_FIELDS, MINERAL_FIELDS } from './nutrients'
import { getFieldStatus, getLimitValue, limitNote, prescribedPart } from './nutrientStatus'
import { mergeReminder } from './complementReminders'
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

describe('complément prescrit', () => {
  const entry = (food_ref_id, fer, extra = {}) => ({ meal: 'Compléments', food_source: 'custom', food_ref_id, fer, ...extra })
  const rxIds = new Set(['timo'])

  it('ne déclenche pas d’excès, mais compte dans l’apport', () => {
    const rx = prescribedPart([entry('timo', 50)], null, rxIds)
    expect(rx).toEqual({ fer: 50 })
    expect(getFieldStatus(field('fer'), { fer: 58 })).toBe('excess')
    expect(getFieldStatus(field('fer'), { fer: 58 }, {}, rx)).toBe('ok')
  })
  it('le reste des apports est toujours surveillé', () => {
    const rx = prescribedPart([entry('timo', 50), entry('autre', 45)], null, rxIds)
    expect(getFieldStatus(field('fer'), { fer: 95 }, { fer: 95 }, rx)).toBe('excess')
    expect(getFieldStatus(field('zinc'), { zinc: 30 }, {}, rx)).toBe('excess')
  })
  it('suit la moyenne par jour, et la portée des limites', () => {
    const rx = prescribedPart([entry('timo', 50), entry('timo', 50), entry('autre', 100)], { fer: 20 }, rxIds)
    expect(rx.fer).toBe(10)
    const mag = prescribedPart([entry('timo', 0, { magnesium: 300 })], null, rxIds)
    expect(getFieldStatus(field('magnesium'), { magnesium: 500 }, { magnesium: 300 }, mag)).toBe('ok')
  })
  it('sans complément prescrit, rien ne change', () => {
    expect(prescribedPart([entry('autre', 50)], null, rxIds)).toBeNull()
    expect(prescribedPart([entry('timo', 50)], null, new Set())).toBeNull()
  })
  it('pastilles de la dose, et rappel qui garde la mention', () => {
    const iron = { fer: 5000 }
    expect(getComplementNutrients(iron, 0.01)[0].status).toBe('excess')
    expect(getComplementNutrients({ ...iron, rappel: { prescrit: true } }, 0.01)[0].status).toBe('ok')
    expect(mergeReminder({ prescrit: true, enabled: true }).prescrit).toBe(true)
    expect(mergeReminder({ enabled: true })).not.toHaveProperty('prescrit')
  })
})
