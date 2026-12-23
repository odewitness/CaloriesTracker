import { describe, it, expect } from 'vitest'
import { FODMAP_DATA, FODMAP_SOURCES } from './fodmapData'
import { buildFodmapProfile, evaluateFodmap } from './fodmap'

const PARTS = ['fructans', 'gos', 'sorbitol', 'mannitol', 'fructoseExcess']
const CONFIDENCES = ['measured', 'derived', 'estimated', 'absent']

describe('table FODMAP', () => {
  it('chaque valeur est un nombre positif avec sa confiance, chaque mesure cite une source connue', () => {
    for (const [code, entry] of Object.entries(FODMAP_DATA)) {
      for (const key of PARTS) {
        const part = entry[key]
        if (part === undefined) continue
        expect(part.value, `${code} ${key}`).toBeGreaterThanOrEqual(0)
        expect(CONFIDENCES, `${code} ${key}`).toContain(part.confidence)
        if (part.confidence === 'measured') expect(FODMAP_SOURCES, `${code} ${key}`).toHaveProperty(part.source)
        if (part.confidence === 'derived') expect(part.note, `${code} ${key}`).toBeTruthy()
      }
      for (const key of ['fructose', 'glucose', 'lactose']) {
        if (entry[key] !== undefined) expect(typeof entry[key], `${code} ${key}`).toBe('number')
      }
    }
  })

  const ciqual = (alim_code, fields = {}) => buildFodmapProfile({ alim_code, alim_nom: 'x', _source: 'ciqual', ...fields })

  it('le mannitol mesuré du champignon remplace la valeur Ciqual, trop basse', () => {
    const p = ciqual('20056', { polyols: 0.28, fructose: 0.3, glucose: 1.25, lactose: 0 })
    expect(evaluateFodmap(p, 75).rows.find(r => r.key === 'polyols').level).toBe('high')
  })

  it('un excès de fructose curaté sert quand Ciqual n’a ni fructose ni glucose', () => {
    const fructose = ciqual('11350').groups.fructose
    expect(fructose).toMatchObject({ value: 0.35, complete: true, confidence: 'derived' })
  })

  it('un aliment sans valeur reste inconnu', () => {
    expect(ciqual('99999').groups.oligo.complete).toBe(false)
  })
})
