import { describe, it, expect } from 'vitest'
import { recipePortionGl } from './glycemic'
import { buildFodmapProfile, recipePortionFodmap } from './fodmap'
import { sortRecettes, filterByGlLevels, filterByFodmapLevels, filterByInflammationLevels, isCustomFilter, describeActiveFilters, describeSortField, DEFAULT_SORT } from './recipeSort'

const ctx = { customGi: new Map([['riz', 50]]), recipes: new Map() }
const rice = (glucides) => ({ food_name: 'Riz', food_source: 'custom', food_ref_id: 'riz', qty_g: 100, glucides })
const mystery = (glucides) => ({ food_name: 'Mystère', food_source: 'ciqual', food_ref_id: 'inconnu', qty_g: 100, glucides })

const ingredients = {
  faible: [rice(40)],                  // 2 portions → 10
  elevee: [rice(100)],                 // 25
  moyenne: [rice(60)],                 // 15
  partielle: [rice(12), mystery(60)],  // ≥ 3
  partielleHaute: [rice(160), mystery(60)], // ≥ 40
  inconnue: [mystery(60)],
  vide: [],
}
const list = Object.keys(ingredients).map(id => ({ id, nom: id, portions: 2 }))
const glById = Object.fromEntries(list.map(r => [r.id, recipePortionGl(ingredients[r.id], r.portions, ctx)]))
const ids = (l) => l.map(r => r.id)
const sort = (dir) => ids(sortRecettes(list, { primary: { field: 'glycemic', dir }, secondary: null, basis: 'per100g' }, glById))

describe('recettes par charge glycémique d’une portion', () => {
  it('trie en croissant, valeurs incomplètes puis inconnues à la fin', () => {
    expect(sort('asc')).toEqual(['faible', 'moyenne', 'elevee', 'partielle', 'partielleHaute', 'inconnue', 'vide'])
  })

  it('trie en décroissant avec le minimum connu', () => {
    expect(sort('desc')).toEqual(['partielleHaute', 'elevee', 'moyenne', 'faible', 'partielle', 'inconnue', 'vide'])
  })

  it('filtre par niveau, sans faire passer une valeur incomplète pour faible', () => {
    expect(ids(filterByGlLevels(list, ['low'], glById))).toEqual(['faible'])
    expect(ids(filterByGlLevels(list, ['medium', 'high'], glById))).toEqual(['elevee', 'moyenne', 'partielleHaute'])
    expect(ids(filterByGlLevels(list, ['unknown'], glById))).toEqual(['partielle', 'inconnue'])
  })

  it('ne filtre rien sans sélection ou tant que les CG ne sont pas chargées', () => {
    expect(filterByGlLevels(list, [], glById)).toHaveLength(list.length)
    expect(filterByGlLevels(list, ['low'], null)).toHaveLength(list.length)
    expect(isCustomFilter({ ...DEFAULT_SORT, glLevels: ['low'] })).toBe(true)
  })
})

describe('recettes par FODMAP d’une portion', () => {
  const custom = (fields, fodmap) => buildFodmapProfile({ alim_nom: 'Aliment', _source: 'custom', ...fields }, null, fodmap)
  const absent = { oligo: 'absent', fructose: 'absent', polyols: 'absent', lactose: 'absent' }
  const item = (profile, qtyG = 100) => ({ id: 1, name: 'x', profile, qtyG })
  const none = custom({}, absent)
  const { lactose: _unset, ...otherGroups } = absent
  const lactose = (v) => custom({ lactose: v }, otherGroups) // seuil : 1 g
  const noData = custom({}, null)
  const present = custom({}, { ...absent, oligo: 'present' })

  const fodmapById = {
    faible: recipePortionFodmap([item(none)]),
    presque: recipePortionFodmap([item(none), item(noData)]),
    modere: recipePortionFodmap([item(lactose(1.5))]),
    cumul: recipePortionFodmap([item(lactose(0.9)), item(lactose(0.9))]),
    probable: recipePortionFodmap([item(present)]),
    eleve: recipePortionFodmap([item(lactose(5))]),
    inconnu: recipePortionFodmap([item(noData)]),
    vide: recipePortionFodmap([]),
  }
  const recipes = Object.keys(fodmapById).map(id => ({ id, nom: id, portions: 1 }))
  const order = (dir) => ids(sortRecettes(recipes, { primary: { field: 'fodmap', dir }, secondary: null, basis: 'per100g' }, null, fodmapById))

  it('trie par niveau puis par charge, inconnus toujours à la fin', () => {
    expect(order('asc')).toEqual(['faible', 'presque', 'probable', 'modere', 'cumul', 'eleve', 'inconnu', 'vide'])
    expect(order('desc')).toEqual(['eleve', 'cumul', 'modere', 'probable', 'presque', 'faible', 'inconnu', 'vide'])
  })

  it('ne fait jamais passer une recette aux données manquantes pour faible', () => {
    expect(ids(filterByFodmapLevels(recipes, ['low'], fodmapById))).toEqual(['faible'])
    expect(ids(filterByFodmapLevels(recipes, ['likely-low'], fodmapById))).toEqual(['presque'])
    expect(fodmapById.presque.complete).toBe(false)
  })

  it('ne filtre rien sans sélection ou tant que les niveaux ne sont pas chargés', () => {
    expect(filterByFodmapLevels(recipes, [], fodmapById)).toHaveLength(recipes.length)
    expect(filterByFodmapLevels(recipes, ['low'], null)).toHaveLength(recipes.length)
  })

  it('décrit le tri et le filtre actifs', () => {
    const active = { ...DEFAULT_SORT, fodmapLevels: ['likely-low'] }
    expect(isCustomFilter(active)).toBe(true)
    expect(describeActiveFilters(active)).toEqual(['FODMAP probablement faible'])
    expect(describeSortField({ field: 'fodmap', dir: 'asc' }, 'per100g')).toBe('FODMAP (les - riches), par portion')
  })
})

describe('recettes par score anti-inflammatoire', () => {
  const recipes = ['neutre', 'bonne', 'mauvaise', 'floue', 'sans'].map(id => ({ id, nom: id, portions: 2 }))
  const byId = {
    neutre: { avg: 0, level: 'neutral' }, bonne: { avg: 1.5, level: 'anti2' }, mauvaise: { avg: -1.5, level: 'pro2' },
    floue: { avg: 2, level: 'unknown' }, sans: null,
  }
  const order = (dir) => ids(sortRecettes(recipes, { primary: { field: 'inflammation', dir }, secondary: null, basis: 'per100g' }, null, null, byId))

  it('trie sur la note, notes incomplètes à la fin dans les deux sens', () => {
    expect(order('desc')).toEqual(['bonne', 'neutre', 'mauvaise', 'floue', 'sans'])
    expect(order('asc').slice(0, 3)).toEqual(['mauvaise', 'neutre', 'bonne'])
  })

  it('filtre par étiquette, et ne filtre rien sans données', () => {
    expect(ids(filterByInflammationLevels(recipes, ['anti2', 'neutral'], byId))).toEqual(['neutre', 'bonne'])
    expect(filterByInflammationLevels(recipes, ['anti2'], null)).toHaveLength(recipes.length)
    expect(isCustomFilter({ ...DEFAULT_SORT, inflammationLevels: ['anti2'] })).toBe(true)
    expect(describeSortField({ field: 'inflammation', dir: 'desc' }, 'portion')).toBe('score anti-inflammatoire (les meilleures notes)')
  })
})
