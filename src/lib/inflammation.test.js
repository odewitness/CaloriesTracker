import { describe, it, expect } from 'vitest'
import {
  averageLevel, formatNote, lookupInflammationGroup, foundLevel, sumInflammation, topFoods, inflammationSumText,
  recipeInflammation, evaluateDayInflammation, periodInflammation, weekSuggestions, weeklyTrend, criterionValueText,
  mergeInflammationSettings, WEEK_CRITERIA,
} from './inflammation'

let nextId = 0
const row = (food_name, qty_g, extra = {}) => ({ id: ++nextId, food_name, food_source: 'off', qty_g, ...extra })
const MEALS = ['Petit-déjeuner', 'Déjeuner', 'Dîner']
const dayOf = (entries, ctx) => evaluateDayInflammation(entries, MEALS, ctx).day
const goodDay = () => dayOf([
  row('Lentilles', 100, { meal: 'Déjeuner' }), row('Carotte', 160, { meal: 'Déjeuner' }),
  row('Épinards', 160, { meal: 'Dîner' }), row('Sardines', 100, { meal: 'Dîner' }), row('Pomme', 200, { meal: 'Dîner' }),
  row('Noix', 30, { meal: 'Petit-déjeuner' }), row('Flocons d’avoine', 60, { meal: 'Petit-déjeuner' }), row('Huile d’olive', 10, { meal: 'Dîner' }),
])
const badDay = () => dayOf([
  row('Saucisse', 150, { meal: 'Déjeuner' }), row('Frites', 200, { meal: 'Déjeuner' }), row('Soda', 500, { meal: 'Déjeuner' }),
  row('Pizza jambon', 400, { meal: 'Dîner' }), row('Bonbons', 90, { meal: 'Dîner' }), row('Baguette', 200, { meal: 'Dîner' }),
])

describe('aliment', () => {
  it('le groupe choisi dans la fiche passe avant le nom', () => {
    const found = lookupInflammationGroup({ source: 'custom', refId: 'x', name: 'Bonbon', customGroup: 'pommes_baies' })
    expect([found.group.key, found.via]).toEqual(['pommes_baies', 'user'])
    expect(lookupInflammationGroup({ source: 'custom', refId: 'x', name: 'Bonbon', customGroup: 'inconnu' }).via).toBe('name')
  })

  it('distingue non classé et jamais noté', () => {
    expect(foundLevel(lookupInflammationGroup({ source: 'off', name: 'Zzz' }))).toBe('unknown')
    expect(foundLevel(lookupInflammationGroup({ source: 'off', name: 'Vin rouge' }))).toBeNull()
  })

  it('seuils et note sur 10', () => {
    expect([1.2, 0.4, 0, -0.4, -1.2].map(averageLevel)).toEqual(['anti2', 'anti1', 'neutral', 'pro1', 'pro2'])
    expect([formatNote(2), formatNote(0.4), formatNote(-2), formatNote(null)]).toEqual(['10/10', '6/10', '0/10', '—'])
    expect(averageLevel(null)).toBe('unknown')
  })
})

describe('repas et recettes', () => {
  it('pèse chaque aliment selon ses portions', () => {
    const sum = sumInflammation([row('Lentilles', 100), row('Saucisse', 50)])
    expect(sum.avg).toBeCloseTo(0)
    expect(sumInflammation([row('Lentilles', 300), row('Saucisse', 50)]).avg).toBeCloseTo(1)
    expect(topFoods(sum, 1)).toEqual(['Lentilles'])
    expect(topFoods(sum, -1)).toEqual(['Saucisse'])
  })

  it('café, alcool et eau ne changent pas la note', () => {
    const sum = sumInflammation([row('Saucisse', 50), row('Café', 600), row('Vin rouge', 150), row('Eau', 500)])
    expect(sum.avg).toBe(-2)
    expect(sumInflammation([row('Eau', 500)]).empty).toBe(true)
    expect(inflammationSumText(sumInflammation([row('Eau', 500)]))).toBeNull()
  })

  it('un aliment non classé est signalé, jamais compté comme neutre', () => {
    const sum = sumInflammation([row('Lentilles', 100), row('Zzz', 100)])
    expect(sum.avg).toBe(2)
    expect(sum.unknown).toEqual(['Zzz'])
    expect(sum.incomplete).toBe(true)
    expect(recipeInflammation([row('Lentilles', 100), row('Zzz', 100)]).level).toBe('unknown')
    expect(recipeInflammation([])).toBeNull()
  })

  it('une recette compte pour ses ingrédients, avec les grammages corrigés', () => {
    const recipes = new Map([['r1', { recette: { id: 'r1', portions: 1 }, ingredients: [row('Lentilles', 100), row('Saucisse', 50)] }]])
    const ctx = { customGroups: new Map(), recipes }
    const eaten = { food_source: 'recette', food_ref_id: 'r1' }
    expect(sumInflammation([row('Plat', 150, eaten)], ctx).avg).toBeCloseTo(0)
    const fixed = [{ food_name: 'Lentilles', qty_g: 140 }, { food_name: 'Saucisse', qty_g: 10 }]
    expect(sumInflammation([row('Plat', 150, { ...eaten, ingredients_detail: fixed })], ctx).avg).toBeGreaterThan(1)
    expect(sumInflammation([row('Plat', 150, { ...eaten, food_ref_id: 'perdue' })], ctx).unknown).toEqual(['Plat'])
  })
})

describe('score sur 100', () => {
  it('les points font 100, dont 60 à favoriser', () => {
    const pts = (kind) => WEEK_CRITERIA.filter(c => c.kind === kind).reduce((s, c) => s + c.points, 0)
    expect([pts('more'), pts('less')]).toEqual([60, 40])
  })

  it('attend trois jours avec deux repas notés', () => {
    const oneMeal = dayOf([row('Lentilles', 100, { meal: 'Dîner' })])
    expect(periodInflammation([goodDay(), goodDay(), oneMeal])).toMatchObject({ days: 2, score: null, missing: 1 })
  })

  it('va de très favorable à défavorable, quel que soit le nombre de jours', () => {
    const good = periodInflammation([goodDay(), goodDay(), goodDay()])
    expect(good.score).toBeGreaterThan(90)
    expect(good.level.key).toBe('anti2')
    expect(periodInflammation(Array.from({ length: 14 }, goodDay)).score).toBeCloseTo(good.score)
    const bad = periodInflammation([badDay(), badDay(), badDay()])
    expect(bad.score).toBeLessThan(15)
    expect(bad.level.key).toBe('pro2')
  })

  it('quantités en clair', () => {
    const p = periodInflammation([goodDay(), goodDay(), goodDay()])
    const of = (key) => criterionValueText(p.criteria.find(c => c.key === key))
    expect(of('fruits')).toBe('2 portions par jour')
    expect(of('poisson_gras')).toBe('7 portions par semaine')
    expect(of('charcuterie')).toBe('0 g par semaine')
  })

  it('prévient pour les FODMAP seulement si l’affichage est activé', () => {
    const p = periodInflammation([badDay(), badDay(), badDay()])
    const all = weekSuggestions(p, { fodmap: true, max: 13 })
    expect(all.find(s => s.key === 'legumineuses').warning).toMatch(/riches en FODMAP/)
    expect(all.find(s => s.key === 'legumes').warning).toMatch(/Ail, oignon/)
    expect(weekSuggestions(p, { max: 13 }).every(s => s.warning === null)).toBe(true)
    expect(weekSuggestions(p)).toHaveLength(2)
  })

  it('tendance : semaines du lundi, sans celles trop peu remplies', () => {
    const dates = ['2026-12-14', '2026-12-16', '2026-12-20', '2026-12-21', '2026-12-22']
    const trend = weeklyTrend(Object.fromEntries(dates.map(d => [d, goodDay()])), dates)
    expect(trend.map(w => w.monday)).toEqual(['2026-12-14'])
  })
})

it('réglage désactivé par défaut', () => {
  expect(mergeInflammationSettings(null)).toEqual({ enabled: false })
  expect(mergeInflammationSettings({ enabled: true })).toEqual({ enabled: true })
})
