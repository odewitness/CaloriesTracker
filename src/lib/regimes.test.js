import { describe, it, expect } from 'vitest'
import { classifyFood, resolveRegimes, recipeRegimes, matchesRegimes, visibleRegimes } from './regimes'
import { checkHealth, describeFailure, normalizeHealth, NO_HEALTH } from './plannerHealth'

const g = (nom, categorie = null, rest = {}) => classifyFood({ nom, categorie, ...rest })

describe('classifyFood : gluten', () => {
  it.each([
    ['Farine de petit épeautre', 'contient'], ['Semoule de blé dur, crue', 'contient'], ['Freekeh (blé vert concassé), sec', 'contient'],
    ['Farine de sarrasin', 'sans'], ['Blé noir', 'sans'], ['Nouilles soba 100 % sarrasin, sèches', 'sans'],
    ['Courge spaghetti, chair sans peau, cuite', 'sans'], ['Calmar ou calamar ou encornet, cru', 'sans'], ['Salade de grenouille', 'sans'],
    ['Pâtes sèches, sans gluten, crues', 'sans'], ['Sauce tamari', 'sans'],
    ["Flocons d'avoine", 'verifier'], ['Sauce soja, préemballée', 'verifier'], ['Chipolata crue', 'verifier'], ['Granola sucré au miel (maison)', 'verifier'],
  ])('%s : %s', (nom, verdict) => expect(g(nom).gluten).toBe(verdict))
})

describe('classifyFood : lactose', () => {
  it('fromages affinés sans, laitages frais avec', () => {
    expect(g('Comté', 'produits laitiers', { lactose: 0 }).lactose).toBe('sans')
    expect(g('Ricotta', 'produits laitiers').lactose).toBe('contient')
    expect(g('Skyr nature').lactose).toBe('contient')
    expect(g('Beurre à 80% MG, demi-sel', 'matières grasses', { lactose: 0.5 }).lactose).toBe('contient')
  })
  it('laits et crèmes végétaux sans', () => {
    for (const n of ['Lait de coco', "Crème d'amande cuisine", 'Crème de riz cuisine', 'Laitue, crue']) expect(g(n).lactose).toBe('sans')
  })
})

describe('classifyFood : sucre', () => {
  it('le miel est un sucre ajouté, pas un sucre raffiné', () => {
    expect(g('Miel', 'produits sucrés', { sucres: 80 })).toMatchObject({ sucre_raffine: 'sans', sucre_ajoute: 'contient' })
    expect(g('Sucre blanc', 'produits sucrés')).toMatchObject({ sucre_raffine: 'contient', sucre_ajoute: 'contient' })
  })
  it('le sucre naturel des fruits ne compte pas', () => {
    expect(g('Datte, chair et peau, sans noyau, sèche').sucre_ajoute).toBe('sans')
    expect(g('Cola, sucré, sans caféine', 'eaux et autres boissons', { sucres: 0 }).sucre_raffine).toBe('contient')
  })
})

describe('recettes', () => {
  const verdicts = { Riz: 'sans', Miso: 'verifier', Pain: 'contient' }
  const of = (row) => (verdicts[row.food_name] ? { gluten: verdicts[row.food_name] } : null)
  const gluten = (...names) => recipeRegimes(names.map(food_name => ({ food_name })), of).gluten

  it('un seul ingrédient suffit à bloquer, et on sait lequel', () => {
    expect(gluten('Riz').verdict).toBe('sans')
    expect(gluten('Riz', 'Miso')).toEqual({ verdict: 'verifier', contains: [], toCheck: ['Miso'] })
    expect(gluten('Pain', 'Miso', 'Pain')).toEqual({ verdict: 'contient', contains: ['Pain'], toCheck: ['Miso'] })
    expect(gluten('Inconnu').verdict).toBe('verifier')
    expect(recipeRegimes([], of)).toBeNull()
  })
  it('la correction à la main passe avant le reste', () => {
    const out = resolveRegimes({ nom: 'Miso' }, { stored: { gluten: 'verifier', lactose: 'sans' }, correction: { gluten: 'sans' } })
    expect(out).toMatchObject({ gluten: 'sans', lactose: 'sans', sucre_ajoute: 'verifier' })
  })
  it('filtre : toutes les étiquettes demandées', () => {
    expect(matchesRegimes({ gluten: 'sans', lactose: 'contient' }, ['gluten'])).toBe(true)
    expect(matchesRegimes({ gluten: 'sans', lactose: 'contient' }, ['gluten', 'lactose'])).toBe(false)
    expect(matchesRegimes(null, ['gluten'])).toBe(false)
    expect(matchesRegimes(null, [])).toBe(true)
  })
  it('affichage : réglages respectés, pas de doublon sur le sucre', () => {
    const all = recipeRegimes([{ food_name: 'x' }], () => ({ gluten: 'sans', lactose: 'sans', sucre_raffine: 'sans', sucre_ajoute: 'sans' }))
    expect(visibleRegimes(all).map(r => r.key)).toEqual(['gluten', 'lactose', 'sucre_ajoute'])
    expect(visibleRegimes(all, { showAddedSugar: false, showGluten: false }).map(r => r.key)).toEqual(['lactose', 'sucre_raffine'])
  })
  it('planificateur : écarte la recette et dit pourquoi', () => {
    const profile = { regimes: recipeRegimes([{ food_name: 'Miso' }], of) }
    const health = normalizeHealth({ ...NO_HEALTH, regimes: ['gluten', 'inconnu'] })
    expect(health.regimes).toEqual(['gluten'])
    expect(checkHealth(profile, health, 'Plat', 3).failed).toEqual(['gluten'])
    expect(describeFailure(profile, 'gluten', 'Plat')).toBe('Sans gluten : à vérifier (Miso)')
  })
})
