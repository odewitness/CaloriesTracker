import { describe, it, expect } from 'vitest'
import { recipePortionGl } from './glycemic'
import { sortRecettes, filterByGlLevels, isCustomFilter, DEFAULT_SORT } from './recipeSort'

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
