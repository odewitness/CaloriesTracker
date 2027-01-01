import { describe, it, expect } from 'vitest'
import { buildMealPlan } from './mealPlanner'
import { createIngredientIndex, distinctItems, purchaseCost, purchaseOf, sharedIngredients } from './sharedIngredients'

const key = (n) => purchaseOf(n)?.key

describe('purchaseOf', () => {
  it('reconnaît un même achat sous plusieurs noms', () => {
    expect(key('Poulet, filet sans peau grillé/poêlé')).toBe(key('Poulet, filet sans peau cru'))
    expect(key('Oeuf dur')).toBe(key('Oeuf cru'))
    expect(key('Citron, zeste, cru')).toBe(key('Jus de citron, fait maison'))
    expect(key("Pois chiche, bouilli/cuit à l'eau")).toBe(key('Pois chiche, appertisé, égoutté'))
  })

  it('sépare ce qui ne s’achète pas ensemble', () => {
    expect(key('Poulet, cuisse, viande et peau crue')).not.toBe(key('Poulet, filet sans peau cru'))
    expect(key('Tomate, coulis, appertisé (purée de tomates mi-réduite à 11%)')).not.toBe(key('Tomate cerise, crue'))
    expect(key('Jus de citron vert, pur jus')).not.toBe(key('Jus de citron, pur jus'))
    expect(key('Courge, graine, séchée')).not.toBe(key('Courge butternut (doubeurre), chair sans peau, crue'))
    expect(key('Lentille corail, sèche')).not.toBe(key('Lentille verte, sèche'))
  })

  it('ignore le placard, mais pas les herbes fraîches', () => {
    for (const n of ["Huile d'olive vierge extra", 'Poivre noir, poudre', 'Coriandre, graine', 'Thym, séché', 'Eau du robinet']) expect(purchaseOf(n)).toBeNull()
    expect(purchaseOf('Coriandre, fraiche').weight).toBe(1)
    expect(purchaseOf('Riz complet, cru').weight).toBeLessThan(1)
  })
})

describe('option « réutiliser les mêmes ingrédients »', () => {
  const LEGUMES = ['Carotte', 'Courgette', 'Poireau', 'Fenouil', 'Panais', 'Navet', 'Brocoli', 'Aubergine', 'Endive', 'Céleri-rave']
  const plats = Array.from({ length: 60 }, (_, i) => ({
    id: `p${i}`, nom: `Plat ${i}`, categories: ['Plat'], portions: 1, poids_cru_g: 400,
    energie_kcal: 150 + (i % 20), proteines: 9, glucides: 15, lipides: 5, fibres: 3,
  }))
  const index = createIngredientIndex(new Map(plats.map((p, i) => [p.id, [
    { food_name: `${LEGUMES[i % 10]}, cru` }, { food_name: `${LEGUMES[(i * 7 + 3) % 10]}, cru` }, { food_name: `Produit ${i}` }, { food_name: "Huile d'olive" },
  ]])))
  const t = { kcal: 700, prot: 40, gluc: 70, lip: 25 }
  const slot = [{ categorie: 'Plat', nbDifferentes: 5 }]
  const plan = (extra) => buildMealPlan({
    days: 5, addFoods: false, mealTargets: { 'Déjeuner': t, 'Dîner': t }, recettes: plats,
    mealConfig: { 'Déjeuner': slot, 'Dîner': slot }, ...extra,
  })
  const cost = (p) => purchaseCost(distinctItems(p.days), index)
  const seeds = [1, 2, 3, 4, 5]
  const total = (f) => seeds.reduce((s, seed) => s + f(seed), 0)

  it('demande moins d’achats, avec autant de plats différents', () => {
    for (const randomMode of [false, true]) {
      const on = (seed) => plan({ ingredientIndex: index, options: { seed, randomMode } })
      for (const seed of seeds) expect(new Set(on(seed).picks.Plat.map(c => c.id)).size).toBe(5)
      expect(total(s => cost(on(s)))).toBeLessThan(total(s => cost(plan({ options: { seed: s, randomMode } }))))
    }
  })

  it('respecte les plats récents, imposés et interdits', () => {
    const recentIds = plats.slice(0, 20).map(p => p.id)
    const slots = [{ ...slot[0], pinnedIds: ['p5'] }]
    const ids = plan({ ingredientIndex: index, recentIds, bannedIds: ['p30'], mealConfig: { 'Déjeuner': slots } }).picks.Plat.map(c => c.id)
    expect(ids).toContain('p5')
    expect(ids).not.toContain('p30')
    expect(ids.filter(id => id !== 'p5' && recentIds.includes(id))).toEqual([])
  })

  it('ne compte pas deux variantes d’un plat comme deux plats différents', () => {
    const recettes = plats.map((p, i) => ({ ...p, nom: `Bol ${Math.floor(i / 2)}${i % 2 ? ', coque au chocolat' : ' (overnight)'}` }))
    for (const seed of seeds) {
      const names = plan({ recettes, ingredientIndex: index, options: { seed } }).picks.Plat.map(c => c.nom.split(/[,(]/)[0].trim())
      expect(new Set(names).size).toBe(5)
    }
  })

  it('compte une seule fois un plat servi plusieurs jours', () => {
    const it1 = { kind: 'recette', id: 'p0', nom: 'Plat 0' }
    const it2 = { kind: 'recette', id: 'p10', nom: 'Plat 10' }
    const days = [{ meals: [{ items: [it1] }] }, { meals: [{ items: [it1, it2] }] }]
    const { shared } = sharedIngredients(days, index)
    expect(shared.map(s => [s.label, s.dishes])).toContainEqual(['Carotte', ['Plat 0', 'Plat 10']])
    expect(sharedIngredients(days.slice(0, 1), index).shared).toEqual([])
  })
})
