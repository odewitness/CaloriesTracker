import { describe, it, expect, afterEach } from 'vitest'
import {
  REINTRO_TESTS, mergeReintro, startTest, takeDose, rateDose, finishTest, testStatus, runningTest, reintroResults,
  nextTestDate, reintroTolerance, resultText, strictPhase, syncReintro, withGeneralThresholds, undoDose,
} from './fodmapReintro'
import { buildFodmapProfile, evaluateFodmap, evaluateMeal, safePortion } from './fodmap'

const D = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']
const run = (key, food, symptoms, base = mergeReintro(null)) => {
  let r = startTest(base, { id: key, key, food })
  symptoms.forEach((s, i) => { r = rateDose(takeDose(r, key, D[i]), key, i, s) })
  return r
}
const done = (key, food, symptoms, base) => finishTest(run(key, food, symptoms, base), key, D[3])

afterEach(() => syncReintro(null))

describe('parcours de réintroduction', () => {
  it('chaque test a trois doses croissantes par aliment', () => {
    for (const t of REINTRO_TESTS) for (const f of t.foods) {
      const g = f.grams || t.grams
      expect(f.doses).toHaveLength(3)
      expect(g[0] < g[1] && g[1] < g[2], `${t.key} ${f.key}`).toBe(true)
    }
  })

  it('enchaîne dose, note, attente, dose suivante, fin', () => {
    let r = startTest(mergeReintro(null), { id: 'a', key: 'lactose', food: 'lait' })
    expect(testStatus(runningTest(r), D[0])).toMatchObject({ action: 'eat', dose: 0 })
    r = takeDose(r, 'a', D[0])
    expect(testStatus(runningTest(r), D[1]).action).toBe('rate')
    r = rateDose(r, 'a', 0, 1)
    expect(testStatus(runningTest(r), D[0]).action).toBe('wait')
    expect(testStatus(runningTest(r), D[1])).toMatchObject({ action: 'eat', dose: 1, gap: 0 })
    expect(testStatus(runningTest(r), D[3]).gap).toBe(2)
    expect(takeDose(r, 'a', D[0])).toEqual(r) // une dose par jour
    r = rateDose(takeDose(r, 'a', D[1]), 'a', 1, 0)
    r = rateDose(takeDose(r, 'a', D[2]), 'a', 2, 0)
    expect(testStatus(runningTest(r), D[2]).action).toBe('wait')
    expect(testStatus(runningTest(r), D[3]).action).toBe('finish')
    expect(runningTest(undoDose(r, 'a')).steps).toHaveLength(2)
  })

  it('arrête aux symptômes moyens et garde la dose d’avant', () => {
    expect(testStatus(runningTest(run('lactose', 'lait', [0, 2])), D[1]).action).toBe('stop')
    const r = done('lactose', 'lait', [0, 2])
    expect(reintroResults(r).lactose.tolerated).toBe(1)
    expect(resultText(r.tests[0])).toBe('Toléré jusqu’à 125 ml')
    expect(resultText(done('lactose', 'lait', [3]).tests[0])).toBe('Gêne dès la première dose')
  })

  it('un seul test à la fois, puis une pause plus longue après des symptômes', () => {
    const r = run('lactose', 'lait', [0])
    expect(startTest(r, { id: 'b', key: 'ail', food: 'ail' })).toBe(r)
    expect(nextTestDate(done('lactose', 'lait', [0]))).toBe('2027-01-03')
    expect(nextTestDate(done('lactose', 'lait', [1]))).toBe('2027-01-04')
    expect(nextTestDate(mergeReintro(null))).toBeNull()
  })

  it('situe la phase stricte', () => {
    const at = (strictSince) => strictPhase({ strictSince }, '2026-12-31')?.state
    expect([at('2026-12-25'), at('2026-12-01'), at('2026-11-01'), at(null)]).toEqual(['early', 'ok', 'long', undefined])
  })
})

describe('seuils personnels', () => {
  const lait = { alim_code: '19041', alim_nom: 'Lait demi-écrémé UHT', categorie: 'lait', _source: 'ciqual', lactose: 4.8, fructose: 0, glucose: 0 }
  const pain = { alim_nom: 'Pain de blé', _source: 'custom', fructose: 0, glucose: 0, lactose: 0, polyols: 0 }
  const level = (food, g, key) => evaluateFodmap(buildFodmapProfile(food), g).rows.find(r => r.key === key).level
  const on = (r) => syncReintro({ reintro: { ...r, useTolerance: true } })

  it('ne changent rien tant que l’option est coupée', () => {
    syncReintro({ reintro: done('lactose', 'lait', [0, 0, 0]) })
    expect(level(lait, 200, 'lactose')).toBe('high')
  })

  it('suivent la dose tolérée, sans devenir illimités', () => {
    on(done('lactose', 'lait', [0, 0, 2]))
    expect(level(lait, 250, 'lactose')).toBe('low')
    expect(level(lait, 375, 'lactose')).toBe('moderate')
    expect(Math.round(safePortion(buildFodmapProfile(lait)).grams)).toBe(250)
    expect(withGeneralThresholds(() => level(lait, 250, 'lactose'))).toBe('high')
  })

  it('un test raté laisse le seuil général', () => {
    on(done('lactose', 'lait', [3]))
    expect(level(lait, 200, 'lactose')).toBe('high')
  })

  it('les fructanes du blé, de l’oignon et de l’ail restent séparés', () => {
    const ail = { alim_code: '11420', alim_nom: 'Ail cru', _source: 'ciqual' }
    const oignon = { alim_code: '20034', alim_nom: 'Oignon', _source: 'custom' }
    on(done('ble', 'pain', [0, 0, 0]))
    expect(level(pain, 60, 'oligo')).toBe('likely-low')
    expect(level(oignon, 60, 'oligo')).toBe('likely-high')
    expect(level(ail, 3, 'oligo')).toBe('high')
    expect(evaluateMeal([{ id: 1, name: 'Pain', qtyG: 60, profile: buildFodmapProfile(pain) }]).rows.find(r => r.key === 'oligo').level).toBe('likely-low')
    on(done('ail', 'ail', [0, 0, 0]))
    expect(level(ail, 3, 'oligo')).toBe('low')
  })

  it('une présence non mesurée ne rassure qu’après les trois doses', () => {
    on(done('ble', 'pain', [0, 0]))
    expect(level(pain, 60, 'oligo')).toBe('likely-high')
  })

  it('l’inuline et les édulcorants ne sont jamais couverts', () => {
    let r = mergeReintro(null)
    for (const t of REINTRO_TESTS) r = done(t.key, t.foods[0].key, [0, 0, 0], r)
    on(r)
    expect(Object.keys(reintroTolerance({ ...r, useTolerance: true }))).toHaveLength(8)
    const barre = { alim_nom: 'Barre', _source: 'off', _ingredientsText: 'avoine, inuline, maltitol' }
    expect(level(barre, 40, 'oligo')).toBe('likely-high')
    expect(level(barre, 40, 'polyols')).toBe('likely-high')
  })

  it('accepte des réglages absents ou abîmés', () => {
    expect(mergeReintro({ tests: [{ key: 'x' }, null] }).tests).toEqual([])
    expect(reintroTolerance(mergeReintro(null))).toBeNull()
  })
})
