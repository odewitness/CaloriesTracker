import { describe, it, expect } from 'vitest'
import {
  NO_HEALTH, normalizeHealth, healthProfile, checkHealth, createHealthGuard,
  recettePortionRows, repasTypePortionRows, describeItemHealth,
} from './plannerHealth'
import { buildMealPlan, buildVivier } from './mealPlanner'

// Profil d'une portion, sans passer par les tables d'aliments.
const profile = ({ gl = 0, glLevel = 'low', fodmap = 'low', load = 0, fer = 0 } = {}) => ({
  gl: { value: gl, upper: gl, level: glLevel }, fodmap: { level: fodmap, loads: { oligo: load } }, minerals: { fer },
})
const health = (patch) => ({ ...NO_HEALTH, ...patch })
const guardFor = (h, profiles, foods = {}) => createHealthGuard(h, {
  profileOf: id => profiles[id],
  foodProfileOf: f => foods[f.alim_code] || { per100: profile(), small: profile() },
})

describe('critères santé', () => {
  it('une donnée manquante ne passe jamais pour faible', () => {
    expect(checkHealth(profile({ gl: 4, glLevel: 'unknown' }), health({ gl: 'medium' }), 'Plat').failed).toEqual(['gl'])
    expect(checkHealth(profile({ fodmap: 'unknown' }), health({ fodmap: 'moderate' }), 'Plat').failed).toEqual(['fodmap'])
    expect(checkHealth(undefined, health({ gl: 'low', minerals: ['fer'] }), 'Plat').failed).toEqual(['gl', 'fer'])
  })

  it('« probablement faible » passe, sauf en mode sûr', () => {
    const p = profile({ fodmap: 'likely-low' })
    expect(checkHealth(p, health({ fodmap: 'likely' }), 'Plat').ok).toBe(true)
    expect(checkHealth(p, health({ fodmap: 'strict' }), 'Plat').ok).toBe(false)
  })

  it('« riche en fer » demande plus à un plat qu’à une collation', () => {
    const p = profile({ fer: 3 })
    expect(checkHealth(p, health({ minerals: ['fer'] }), 'Plat').ok).toBe(false)
    expect(checkHealth(p, health({ minerals: ['fer'] }), 'Collation').ok).toBe(true)
  })

  it('borne les portions qui respectent encore les critères', () => {
    const c = checkHealth(profile({ gl: 7, fer: 6 }), health({ gl: 'low', minerals: ['fer'] }), 'Plat')
    expect(c.maxScale).toBeCloseTo(10.49 / 7)
    expect(c.minScale).toBeCloseTo(4.8 / 6)
  })

  it('un aliment non évaluable rend le niveau FODMAP inconnu', () => {
    const p = healthProfile([{ food_name: 'Mystère', food_source: 'off', qty_g: 100, glucides: 0 }], { fodmapProfileOf: () => null })
    expect(p.fodmap.level).toBe('unknown')
  })

  it('un glucide sans index glycémique rend la charge inconnue', () => {
    const p = healthProfile([{ food_name: 'Zzz', food_source: 'off', qty_g: 100, glucides: 40 }], { fodmapProfileOf: () => null })
    expect(p.gl.level).toBe('unknown')
    expect(p.gl.upper).toBe(40)
  })

  it('oublie les critères enregistrés qui n’existent pas', () => {
    expect(normalizeHealth({ gl: 'x', minerals: ['fer', 'sel'] })).toEqual({ gl: null, fodmap: null, minerals: ['fer'] })
    expect(normalizeHealth(undefined)).toEqual(NO_HEALTH)
  })
})

describe('lignes d’une portion', () => {
  it('divise par le nombre de portions et déplie les recettes d’un repas type', () => {
    const ings = [{ food_name: 'Riz', food_source: 'ciqual', food_ref_id: '1', qty_g: 200, glucides: 60 }]
    expect(recettePortionRows({ portions: 4 }, ings)[0]).toMatchObject({ qty_g: 50, glucides: 15 })
    const type = { nb_portions: 2, items: [{ food_source: 'recette', food_ref_id: 'r', qty_g: 100, glucides: 30 }] }
    expect(repasTypePortionRows(type, { r: { poids_cuit_g: 400 } }, { r: ings })[0]).toMatchObject({ food_name: 'Riz', qty_g: 25, glucides: 7.5 })
  })
})

describe('plan avec critères', () => {
  const recette = (id, kcal = 100) => ({ id, nom: id, categories: ['Plat'], saisons: [], portions: 1, poids_cru_g: 300, energie_kcal: kcal, proteines: 5, glucides: 10, lipides: 3, fibres: 2 })
  const recettes = ['a', 'b', 'c', 'haute'].map(id => recette(id))
  const profiles = { a: profile({ gl: 6 }), b: profile({ gl: 9 }), c: profile({ gl: 10 }), haute: profile({ gl: 25, glLevel: 'high' }) }
  const favorites = [
    { food_source: 'ciqual', food_data: { alim_code: 'pain', alim_nom: 'Pain', energie_kcal: 270, proteines: 9, glucides: 55, lipides: 1, fibres: 3 } },
    { food_source: 'ciqual', food_data: { alim_code: 'poulet', alim_nom: 'Poulet', energie_kcal: 150, proteines: 30, glucides: 0, lipides: 3, fibres: 0 } },
  ]
  const foods = { pain: { per100: profile({ gl: 40, glLevel: 'high' }), small: profile({ gl: 0.4 }) } }
  const plan = (h, extra = {}) => {
    const healthGuard = guardFor(h, profiles, foods)
    return { healthGuard, plan: buildMealPlan({
      days: 3, recettes, favorites, healthGuard, fillMicros: false,
      mealConfig: { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 3 }], 'Dîner': [{ categorie: 'Plat', nbDifferentes: 3 }] },
      mealTargets: { 'Déjeuner': { kcal: 900, prot: 50, gluc: 110, lip: 25 }, 'Dîner': { kcal: 900, prot: 50, gluc: 110, lip: 25 } },
      ...extra,
    }) }
  }

  it('ne pioche que des recettes qui passent', () => {
    expect(buildVivier('Plat', { recettes, repasTypes: [], healthGuard: guardFor(health({ gl: 'low' }), profiles) }).map(c => c.id)).toEqual(['a', 'b', 'c'])
    expect(buildVivier('Plat', { recettes, repasTypes: [] })).toHaveLength(4)
  })

  it('portions et aliments ajoutés gardent chaque repas sous le plafond', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { plan: p, healthGuard } = plan(health({ gl: 'low' }), { options: { seed } })
      for (const m of p.days.flatMap(d => d.meals)) {
        expect(m.items.some(i => i.id === 'haute')).toBe(false)
        expect(healthGuard.mealOverLimits(m.items)).toEqual([])
      }
    }
  })

  it('sans ajout autorisé, le plan ne contient que des recettes', () => {
    for (const h of [NO_HEALTH, health({ gl: 'low' })]) {
      for (const seed of [1, 2, 3]) {
        const { plan: p } = plan(h, { options: { seed }, addFoods: false, fillMicros: true })
        const items = p.days.flatMap(d => d.meals).flatMap(m => m.items)
        expect(items.length).toBeGreaterThan(0)
        expect(items.some(i => i.kind === 'ajout')).toBe(false)
      }
    }
  })

  it('sans critère, le même plan ajoute librement', () => {
    const { plan: p } = plan(NO_HEALTH, { options: { seed: 1 } })
    expect(p.days.flatMap(d => d.meals).flatMap(m => m.items).some(i => (i.portions || 1) > 1 || i.nom === 'Pain')).toBe(true)
  })

  it('une recette imposée passe quand même, sans être resservie', () => {
    const mealConfig = { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 1, pinnedIds: ['haute'] }] }
    const { plan: p } = plan(health({ gl: 'low' }), { mealConfig })
    const item = p.days[0].meals[0].items.find(i => i.id === 'haute')
    expect(item.portions).toBe(1)
  })

  it('prévient quand il n’y a pas assez de choix', () => {
    const { plan: p } = plan(health({ minerals: ['fer'] }))
    expect(p.warnings[0]).toMatch(/Aucune recette « Plat »/)
  })
})

describe('aperçu', () => {
  it('suit le nombre de portions', () => {
    const facts = describeItemHealth(profile({ gl: 8, load: 0.8, fer: 3 }), 2, health({ gl: 'low', fodmap: 'likely', minerals: ['fer'] }))
    expect(facts.map(f => f.level ?? f.text)).toEqual(['medium', 'moderate', 'Fer 6 mg'])
  })
})
