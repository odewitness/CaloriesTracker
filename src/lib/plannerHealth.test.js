import { describe, it, expect } from 'vitest'
import {
  NO_HEALTH, normalizeHealth, healthProfile, checkHealth, createHealthGuard, describeFailure,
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
    expect(normalizeHealth({ gl: 'x', minerals: ['fer', 'sel'] })).toEqual({ gl: null, fodmap: null, inflammation: null, minerals: ['fer'], regimes: [] })
    expect(normalizeHealth(undefined)).toEqual(NO_HEALTH)
  })
})

describe('critère anti-inflammatoire', () => {
  const row = (food_name, qty_g) => ({ food_name, food_source: 'off', qty_g, glucides: 0 })
  const of = (...rows) => healthProfile(rows, { fodmapProfileOf: () => null })
  const lentils = of(row('Lentilles', 150), row('Carotte', 100))
  const pork = of(row('Saucisse', 150), row('Pâtes', 100))

  it('garde les recettes assez bien notées et dit pourquoi les autres sont écartées', () => {
    expect(checkHealth(lentils, health({ inflammation: 'anti2' }), 'Plat').ok).toBe(true)
    const c = checkHealth(pork, health({ inflammation: 'neutral' }), 'Plat')
    expect(c.failed).toEqual(['inflammation'])
    expect(describeFailure(pork, 'inflammation', 'Plat')).toMatch(/trop bas/)
  })

  it('une recette mal connue ne passe pas', () => {
    const p = of(row('Zzz', 300), row('Lentilles', 100))
    expect(checkHealth(p, health({ inflammation: 'neutral' }), 'Plat').ok).toBe(false)
    expect(describeFailure(p, 'inflammation', 'Plat')).toMatch(/incomplet/)
  })

  it('n’ajoute pas de favori pro-inflammatoire ni non classé, même sans autre critère', () => {
    const at = (name) => { const p = of(row(name, 100)); return { per100: p, small: p } }
    const g = guardFor(health({ inflammation: 'anti1' }), {}, { pomme: at('Pomme'), bonbon: at('Bonbons'), flou: at('Zzz') })
    expect(g.addonCapG({ alim_code: 'pomme' }, null)).toBe(Infinity)
    expect(g.addonCapG({ alim_code: 'bonbon' }, null)).toBe(0)
    expect(g.addonCapG({ alim_code: 'flou' }, null)).toBe(0)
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

  // Repas plat + dessert, sans favoris.
  const recipe = (id, categorie, kcal) => ({ id, nom: id, categories: [categorie], portions: 1, poids_cru_g: 100, energie_kcal: kcal, proteines: 30, glucides: 10, lipides: 10, fibres: 2 })
  const twoSlots = (recs, profs, extra = {}) => buildMealPlan({
    days: 3, recettes: recs, favorites: [], addFoods: false, healthGuard: guardFor(health({ gl: 'low' }), profs),
    mealConfig: { 'Déjeuner': [{ categorie: 'Dessert', nbDifferentes: 1 }, { categorie: 'Plat', nbDifferentes: 1 }] },
    mealTargets: { 'Déjeuner': { kcal: 700, prot: 40, gluc: 80, lip: 25 } }, ...extra,
  })

  it('la charge glycémique du repas entier reste faible, dessert compris', () => {
    const recs = [recipe('plat', 'Plat', 500), recipe('sucré', 'Dessert', 200), recipe('léger', 'Dessert', 90)]
    const profs = { plat: profile({ gl: 7 }), 'sucré': profile({ gl: 6 }), 'léger': profile({ gl: 2 }) }
    for (const seed of [1, 2, 3, 4]) {
      for (const m of twoSlots(recs, profs, { options: { seed } }).days.flatMap(d => d.meals)) {
        expect(m.items.map(i => i.id)).toEqual(['léger', 'plat'])
      }
    }
    const without = twoSlots(recs.slice(0, 2), profs)
    expect(without.days[0].meals[0].items.map(i => i.id)).toEqual(['plat'])
    expect(without.days[0].meals[0].skipped).toEqual(['Dessert'])
    expect(without.warnings.some(w => w.includes('Dessert'))).toBe(true)
  })

  it('zone de la journée : plafond partagé entre les repas, sans descendre dessous', () => {
    const recs = [recipe('pauvre', 'Plat', 600), recipe('moyen', 'Plat', 600), recipe('chargé', 'Plat', 600)]
    const profs = { pauvre: profile({ gl: 3 }), moyen: profile({ gl: 22, glLevel: 'high' }), 'chargé': profile({ gl: 30, glLevel: 'high' }) }
    const h = health({ gl: 'day80' })
    expect(checkHealth(profs.moyen, h, 'Plat', 3).ok).toBe(true)
    expect(checkHealth(profs['chargé'], h, 'Plat', 3).ok).toBe(false)
    expect(checkHealth(profs.moyen, h, 'Plat', 4).ok).toBe(false)
    const guard = createHealthGuard(h, { profileOf: id => profs[id], foodProfileOf: () => null, mealCount: 3 })
    const day = (id) => [1, 2, 3].map(() => ({ kind: 'recette', id, portions: 1 }))
    expect(guard.dayGlShortfall(day('moyen'))).toBe(0)
    expect(guard.dayGlShortfall(day('pauvre'))).toBeGreaterThan(0.8)
  })

  it('un dessert imposé reste, même si le repas dépasse', () => {
    const recs = [recipe('plat', 'Plat', 500), recipe('sucré', 'Dessert', 200)]
    const p = twoSlots(recs, { plat: profile({ gl: 7 }), 'sucré': profile({ gl: 6 }) }, {
      mealConfig: { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 1 }, { categorie: 'Dessert', nbDifferentes: 1, pinnedIds: ['sucré'] }] },
    })
    expect(p.days[0].meals[0].items.map(i => i.id)).toEqual(['plat', 'sucré'])
  })

  it('sert davantage quand le repas est trop léger, dans la limite du critère', () => {
    const portionsWith = (gl) => twoSlots([recipe('plat', 'Plat', 350)], { plat: profile({ gl }) }, {
      mealConfig: { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 1 }] },
    }).days[0].meals[0].items[0].portions
    expect(portionsWith(1)).toBe(2)
    expect(portionsWith(8)).toBe(1.25)
  })

  it('un repas bloqué est rattrapé sur un autre repas du jour', () => {
    const p = twoSlots([recipe('matin', 'Petit-déjeuner', 300), recipe('plat', 'Plat', 400)], { matin: profile({ gl: 10 }), plat: profile({ gl: 1 }) }, {
      mealConfig: { 'Petit-déjeuner': [{ categorie: 'Petit-déjeuner', nbDifferentes: 1 }], 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 1 }] },
      mealTargets: { 'Petit-déjeuner': { kcal: 500, prot: 30, gluc: 50, lip: 20 }, 'Déjeuner': { kcal: 700, prot: 40, gluc: 80, lip: 25 } },
    })
    const [matin, midi] = p.days[0].meals
    expect(matin.items[0].portions).toBe(1)
    expect(midi.totals.kcal).toBeGreaterThan(700)
    expect(midi.totals.kcal).toBeLessThanOrEqual(700 * 1.3)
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
