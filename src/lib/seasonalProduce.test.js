import { describe, it, expect } from 'vitest'
import { findProduce, isInSeason, seasonalList, monthsLabel, recipeInSeason, withMonthSeason, MONTH_SEASON } from './seasonalProduce'
import { filterBySeasons } from './seasons'

describe('reconnaître un fruit ou un légume', () => {
  it('prend le bon produit', () => {
    for (const [n, p] of Object.entries({
      'Pomme de terre, bouillie': 'Pomme de terre', 'Pomme, crue': 'Pomme', 'Tomates cerises': 'Tomate', 'Céleri-rave, cru': 'Céleri-rave',
      'Céleri branche, cru': 'Céleri', 'Radis noir, cru': 'Radis noir', 'Potimarron': 'Courge', 'Courgette, crue': 'Courgette', 'Épinards frais': 'Épinard',
      'Haricots verts': 'Haricot vert', 'Bette': 'Blette',
    })) expect(findProduce(n)?.name, n).toBe(p)
  })
  it('ignore le transformé et les plats', () => {
    for (const n of ['Tomate, pelée, en conserve', 'Petits pois surgelés', 'Abricot, sec', 'Raisin sec', 'Pomme noisette', 'Jus d’orange', 'Compote de pomme',
      'Tomate farcie', 'Courge, graines', 'Citron vert', 'Figue de Barbarie', 'Maïzena', 'Salade de tomates', 'Orangeade', null]) expect(findProduce(n), String(n)).toBeNull()
  })
})

describe('calendrier', () => {
  it('suit le mois', () => {
    expect(isInSeason('Poireau, cru', 1)).toBe(true)
    expect(isInSeason('Tomate, crue', 1)).toBe(false)
    expect(isInSeason('Banane', 1)).toBe(false) // vient de loin
  })
  it('mars et juin sont complétés', () => {
    const names = (m) => { const s = seasonalList(m); return [...s.legumes, ...s.fruits].map(p => p.name) }
    expect(names(3)).toEqual(expect.arrayContaining(['Betterave', 'Céleri', 'Champignon', 'Chou-fleur', 'Endive', 'Épinard', 'Panais', 'Radis', 'Carotte', 'Kiwi']))
    expect(names(6)).toEqual(expect.arrayContaining(['Artichaut', 'Haricot vert', 'Tomate', 'Framboise', 'Pêche', 'Courgette']))
    for (let m = 1; m <= 12; m++) expect(names(m).length, `mois ${m}`).toBeGreaterThan(10)
  })
  it('écrit les mois en clair, d’une année à l’autre', () => {
    expect(monthsLabel([1, 2, 3, 10, 11, 12])).toBe('octobre à mars')
    expect(monthsLabel([3, 9])).toBe('mars, septembre')
  })
})

describe('recettes de saison', () => {
  const row = (food_name, qty_g) => ({ food_name, qty_g })
  it('un produit du mois, et rien de nettement hors saison', () => {
    expect(recipeInSeason([row('Poireau, cru', 150), row('Riz', 60)], 1)).toBe(true)
    expect(recipeInSeason([row('Poireau, cru', 150), row('Tomate, crue', 100)], 1)).toBe(false)
    expect(recipeInSeason([row('Poireau, cru', 150), row('Tomate, pelée, en conserve', 100)], 1)).toBe(true)
    expect(recipeInSeason([row('Citron, cru', 10), row('Riz', 60)], 1)).toBe(false)
    expect(recipeInSeason([row('Carotte, crue', 80), row('Courgette, crue', 80)], 11)).toBe(true) // fin de saison tolérée
    expect(recipeInSeason(undefined, 1)).toBe(false)
  })
  it('se branche sur le filtre de saison existant, sans modifier la recette', () => {
    const list = [{ id: 'a', saisons: ['Hiver'] }, { id: 'b' }]
    const tagged = withMonthSeason(list, new Map([['a', [row('Poireau', 100)]], ['b', []]]), 1)
    expect(filterBySeasons(tagged, [MONTH_SEASON]).map(r => r.id)).toEqual(['a'])
    expect(filterBySeasons(tagged, ['Hiver']).map(r => r.id)).toEqual(['a'])
    expect(list[0].saisons).toEqual(['Hiver'])
  })
})
