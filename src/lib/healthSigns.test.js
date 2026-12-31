import { describe, it, expect } from 'vitest'
import { heavyPeriodNotice, addDays, symptomLabel } from './cycle'
import { stoolAlertMessages, isStoolAlert, stoolAlertLabel } from './stool'
import { alertEntries } from './digestion'

const cfg = { enabled: true }
const span = (start, n) => Array.from({ length: n }, (_, i) => addDays(start, i))

describe('règles abondantes', () => {
  it('ne dit rien pour des règles ordinaires', () => {
    expect(heavyPeriodNotice('2026-12-07', span('2026-12-01', 7), {}, cfg)).toBeNull()
  })
  it('signale plus de 7 jours, au présent puis au passé', () => {
    const days = span('2026-12-01', 8)
    expect(heavyPeriodNotice('2026-12-08', days, {}, cfg).message).toMatch(/^Tes règles durent depuis 8 jours\./)
    expect(heavyPeriodNotice('2026-12-10', days, {}, cfg).message).toMatch(/^Tes règles ont duré 8 jours\./)
    expect(heavyPeriodNotice('2026-12-12', days, {}, cfg)).toBeNull()
  })
  it('n’utilise pas les jours postérieurs à la date affichée', () => {
    expect(heavyPeriodNotice('2026-12-05', span('2026-12-01', 9), {}, cfg)).toBeNull()
  })
  it('signale les signes notés, avec urgence pour la protection', () => {
    const days = span('2026-12-01', 3)
    const n = heavyPeriodNotice('2026-12-03', days, { symptomesByDate: { '2026-12-02': ['gros_caillots', 'protection_1h'] } }, cfg)
    expect(n.reasons).toHaveLength(2)
    expect(n.urgent).toBe(true)
    expect(symptomLabel('gros_caillots')).toBe('Caillots de plus de 2,5 cm')
  })
  it('signale un flux abondant sur 2 des 3 derniers cycles, pas sur un seul', () => {
    const days = [...span('2026-11-01', 4), ...span('2026-12-01', 4)]
    expect(heavyPeriodNotice('2026-12-04', days, { intensiteByDate: { '2026-12-01': 'abondant' } }, cfg)).toBeNull()
    expect(heavyPeriodNotice('2026-12-04', days, { intensiteByDate: { '2026-11-02': 'abondant', '2026-12-01': 'abondant' } }, cfg).reasons).toHaveLength(1)
  })
  it('se tait si le suivi du cycle est coupé', () => {
    expect(heavyPeriodNotice('2026-12-09', span('2026-12-01', 9), {}, { enabled: false })).toBeNull()
  })
})

describe('selles à signaler', () => {
  it('donne un message par signe, sans doubler rouge et sang', () => {
    expect(stoolAlertMessages({ couleur: 'marron_moyen', remarques: [] })).toEqual([])
    expect(stoolAlertMessages({ couleur: 'noir' })[0]).toMatch(/fer/)
    expect(stoolAlertMessages({ couleur: 'rouge', remarques: ['sang'] })).toHaveLength(1)
  })
  it('compte les couleurs dans les alertes de l’historique', () => {
    const s = [{ date: '2026-12-01', couleur: 'noir' }, { date: '2026-12-02', couleur: 'vert', remarques: ['odeur'] }, { date: '2026-12-03', remarques: ['sang'] }]
    expect(alertEntries(s).map(x => x.date)).toEqual(['2026-12-03', '2026-12-01'])
    expect(isStoolAlert({})).toBe(false)
    expect(stoolAlertLabel({ couleur: 'noir', remarques: ['mucus'] })).toBe('Mucus, couleur noir')
  })
})
