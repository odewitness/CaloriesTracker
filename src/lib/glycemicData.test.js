import { describe, it, expect } from 'vitest'
import { GI_DATA, GI_SOURCES, getCuratedGi } from './glycemicData'
import { GI_COMPLEMENT } from './glycemicDataComplement'

describe('table des index glycémiques', () => {
  it('chaque entrée a un IG plausible, un niveau de confiance et une source connue', () => {
    for (const [code, e] of Object.entries(GI_DATA)) {
      expect(code).toMatch(/^\d+$/)
      expect(e.gi, code).toBeGreaterThan(0)
      expect(e.gi, code).toBeLessThanOrEqual(100)
      expect(['measured', 'similar', 'estimated'], code).toContain(e.confidence)
      if (e.confidence !== 'estimated') expect(e.source, code).toBeTruthy()
      if (e.source) expect(GI_SOURCES[e.source], code).toBeTruthy()
      expect(e.note, code).toBeTruthy()
    }
  })

  it('un aliment n’apparaît qu’une fois dans le complément', () => {
    const codes = GI_COMPLEMENT.flatMap(g => Object.keys(g.foods))
    expect(new Set(codes).size).toBe(codes.length)
  })

  it('garde les valeurs de base et ajoute les aliments manquants', () => {
    expect(getCuratedGi(4003).gi).toBe(73) // pomme de terre à l'eau, table de base
    expect(getCuratedGi('4008')).toMatchObject({ gi: 73, confidence: 'similar' }) // pomme de terre crue
    expect(getCuratedGi('20192')).toMatchObject({ gi: 15, confidence: 'estimated', source: 'LIVRE' }) // tomate
    expect(getCuratedGi('6250')).toBeNull() // steak haché : pas de glucides
  })
})
