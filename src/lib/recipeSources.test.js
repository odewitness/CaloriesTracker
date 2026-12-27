import { describe, it, expect } from 'vitest'
import { getRecipeSource, listRecipeSources, searchRecipeSources, filterBySources, describeSource, NO_SOURCE_KEY } from './recipeSources'
import { DEFAULT_SORT, isCustomFilter, describeActiveFilters } from './recipeSort'

const book = (id, source_valeur) => ({ id, source_type: 'livre', source_valeur })
const link = (id, source_valeur) => ({ id, source_type: 'lien', source_valeur })
const recettes = [
  book('a', 'Votre assiette optimisée'),
  book('b', ' votre  assiette optimisee '),
  book('c', 'Je maigris sain, je mange bien'),
  link('d', 'https://www.quitoque.fr/recettes/tajine'),
  link('e', 'quitoque.fr/recettes/curry'),
  link('f', 'https://app.trainsweateat.com/page/nutrition/recipe/1'),
  link('g', 'Pâte à pizza - Mon Fournil https://share.google/abc'),
  { id: 'h', source_type: null, source_valeur: null },
  { id: 'i' }, { id: 'j' }, { id: 'k' },
]
const sources = listRecipeSources(recettes)
const ids = (l) => l.map(r => r.id)
const labels = (l) => l.map(s => s.label)

describe('sources des recettes', () => {
  it('regroupe les liens par site et les livres par titre', () => {
    expect(sources.map(s => [s.label, s.count])).toEqual([
      ['quitoque.fr', 2], ['Votre assiette optimisée', 2],
      ['Je maigris sain, je mange bien', 1], ['Pâte à pizza - Mon Fournil', 1], ['trainsweateat.com', 1],
      ['Sans source', 4],
    ])
  })

  it('accepte une adresse illisible sans planter', () => {
    expect(getRecipeSource(link('x', 'http://[')).label).toBe('http://[')
  })

  it('ne confond pas un livre et un site du même nom', () => {
    expect(getRecipeSource(book('x', 'quitoque.fr')).key).not.toBe(getRecipeSource(link('y', 'quitoque.fr')).key)
  })

  it('cherche sans accents, dans le désordre, et par type', () => {
    expect(labels(searchRecipeSources(sources, 'optimisee votre'))).toEqual(['Votre assiette optimisée'])
    expect(labels(searchRecipeSources(sources, 'livre'))).toEqual(['Votre assiette optimisée', 'Je maigris sain, je mange bien'])
    expect(searchRecipeSources(sources, 'zzz')).toEqual([])
    expect(searchRecipeSources(sources, '  ')).toBe(sources)
  })

  it('filtre sur une ou plusieurs sources', () => {
    const key = (id) => getRecipeSource(recettes.find(r => r.id === id)).key
    expect(ids(filterBySources(recettes, [key('a')]))).toEqual(['a', 'b'])
    expect(ids(filterBySources(recettes, [key('d'), key('c')]))).toEqual(['c', 'd', 'e'])
    expect(ids(filterBySources(recettes, [NO_SOURCE_KEY]))).toEqual(['h', 'i', 'j', 'k'])
    expect(filterBySources(recettes, [])).toBe(recettes)
  })

  it('décrit le filtre actif', () => {
    const active = { ...DEFAULT_SORT, sources: [getRecipeSource(recettes[0]).key, NO_SOURCE_KEY] }
    expect(isCustomFilter(active)).toBe(true)
    expect(describeActiveFilters(active, sources)).toEqual(['Votre assiette optimisée', 'sans source'])
    expect(describeSource('livre:ancien titre', sources)).toBe('ancien titre')
  })
})
