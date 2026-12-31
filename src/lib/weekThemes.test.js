import { describe, it, expect } from 'vitest'
import { buildMealPlan } from './mealPlanner'
import {
  DEFAULT_WEEK, NO_WEEK_THEMES, normalizeWeekThemes, themesForPlan, recipeNeeds, createThemeGuard, isMeatlessFood, hasFleshName,
} from './weekThemes'

const row = (food_name, qty_g) => ({ food_name, food_source: 'off', qty_g })
const needs = (...rows) => [...recipeNeeds(rows)].sort()

describe('reconnaître une recette', () => {
  it('trouve le thème d’après les ingrédients', () => {
    expect(needs(row('Saumon', 120), row('Riz', 100))).toEqual(['poisson_gras'])
    expect(needs(row('Cabillaud', 120), row('Pomme de terre', 200))).toEqual(['poisson_maigre'])
    expect(needs(row('Blanc de poulet', 120), row('Carotte', 100))).toEqual(['volaille'])
    expect(needs(row('Lentilles', 150), row('Carotte', 100))).toEqual(['legumineuses', 'vegetarien'])
    expect(needs(row('Œuf', 110), row('Épinards', 100))).toEqual(['oeufs', 'vegetarien'])
  })

  it('une petite quantité ne fait pas le thème, mais retire « végétarien »', () => {
    expect(needs(row('Anchois', 10), row('Tomate', 200))).toEqual([])
    expect(needs(row('Œuf', 110), row('Lardons', 40))).toEqual([])
  })

  it('dans le doute, une recette n’est pas végétarienne', () => {
    expect(needs(row('Zzz', 300), row('Carotte', 50))).toEqual([])
    expect(needs(row('Bouillon de poulet', 5), row('Carotte', 200))).toEqual([])
    expect(needs()).toEqual([])
  })

  it('distingue la viande de ce qui lui ressemble', () => {
    expect(hasFleshName('Jambon blanc')).toBe(true)
    expect(hasFleshName('Jambon végétal')).toBe(false)
    expect(hasFleshName('Saucisse de soja')).toBe(false)
    expect(hasFleshName('Poulet sauce soja')).toBe(true)
    expect(hasFleshName('Tomate cœur de bœuf')).toBe(false)
    expect(isMeatlessFood({ alim_nom: 'Blanc de dinde' })).toBe(false)
    expect(isMeatlessFood({ alim_nom: 'Yaourt nature' })).toBe(true)
  })
})

describe('semaine type', () => {
  it('est désactivée par défaut et répare les réglages inconnus', () => {
    expect(normalizeWeekThemes(undefined)).toEqual(NO_WEEK_THEMES)
    expect(normalizeWeekThemes({ enabled: true, days: ['oeufs', 'x'] }).days).toEqual(['oeufs', ...DEFAULT_WEEK.slice(1)])
    expect(themesForPlan(NO_WEEK_THEMES, '2026-12-28', 7)).toBeNull()
    expect(createThemeGuard(null, () => null)).toBeNull()
  })

  it('suit le vrai jour de la semaine, quel que soit le début du plan', () => {
    const on = { enabled: true, days: DEFAULT_WEEK }
    expect(themesForPlan(on, '2026-12-28', 2)).toEqual(['vegetarien', 'poisson_gras']) // un lundi
    expect(themesForPlan(on, '2027-01-03', 2)).toEqual(['libre', 'vegetarien']) // un dimanche
  })
})

describe('plan avec semaine type', () => {
  const recette = (id, categorie = 'Plat', kcal = 200) => ({ id, nom: id, categories: [categorie], saisons: [], portions: 1, poids_cru_g: 300, energie_kcal: kcal, proteines: 12, glucides: 22, lipides: 6, fibres: 3 })
  const byNeed = {
    vege1: ['vegetarien'], vege2: ['vegetarien', 'legumineuses'], vege3: ['vegetarien', 'oeufs'],
    saumon: ['poisson_gras'], sardine: ['poisson_gras'], colin: ['poisson_maigre'], poulet: ['volaille'],
    boeuf1: [], boeuf2: [], boeuf3: [], boeuf4: [], boeuf5: [], boeuf6: [],
    tartine: ['vegetarien'], bacon: [],
  }
  const plats = Object.keys(byNeed).filter(k => !['tartine', 'bacon'].includes(k)).map(id => recette(id))
  const matin = [recette('bacon', 'Petit-déjeuner', 130), recette('tartine', 'Petit-déjeuner', 90)]
  const guard = (themes) => createThemeGuard(themes, id => new Set(byNeed[id]))
  const target = { kcal: 650, prot: 38, gluc: 70, lip: 20 }
  const plan = (themes, extra = {}) => buildMealPlan({
    days: 7, recettes: [...plats, ...matin], favorites: [], addFoods: false, themeGuard: guard(themes),
    mealConfig: {
      'Petit-déjeuner': [{ categorie: 'Petit-déjeuner', nbDifferentes: 1 }],
      'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 7 }], 'Dîner': [{ categorie: 'Plat', nbDifferentes: 7 }],
    },
    mealTargets: { 'Petit-déjeuner': { kcal: 350, prot: 20, gluc: 40, lip: 12 }, 'Déjeuner': target, 'Dîner': target },
    ...extra,
  })
  const idsOf = (p, d) => p.days[d].meals.flatMap(m => m.items.map(i => i.id))
  const has = (p, d, need) => idsOf(p, d).some(id => byNeed[id].includes(need))

  it('sert chaque jour un plat de son thème', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const p = plan(DEFAULT_WEEK, { options: { seed } })
      expect(idsOf(p, 0)).toHaveLength(3)
      expect(idsOf(p, 0).every(id => byNeed[id].includes('vegetarien'))).toBe(true)
      expect(has(p, 1, 'poisson_gras')).toBe(true)
      expect(has(p, 2, 'oeufs')).toBe(true)
      expect(has(p, 3, 'volaille') && has(p, 3, 'legumineuses')).toBe(true)
      expect(has(p, 4, 'poisson_maigre')).toBe(true)
      expect(p.days.map(d => d.theme)).toEqual([...DEFAULT_WEEK.slice(0, 5), undefined, undefined])
      for (const d of p.days) for (const it of d.meals[1].items) expect(it.categorie).toBe('Plat')
    }
  })

  it('un thème sans recette laisse le jour libre et le dit', () => {
    const p = plan(['poisson_gras', ...Array(6).fill('libre')], { bannedIds: ['saumon', 'sardine'] })
    expect(idsOf(p, 0)).toHaveLength(3)
    expect(p.days[0].theme).toBeUndefined()
    expect(p.warnings.some(w => w.includes('Poisson gras'))).toBe(true)
  })

  it('marche aussi en choisissant les plats au hasard', () => {
    const p = plan(DEFAULT_WEEK, { options: { seed: 3, randomMode: true } })
    expect(idsOf(p, 0).every(id => byNeed[id].includes('vegetarien'))).toBe(true)
    expect(has(p, 1, 'poisson_gras')).toBe(true)
  })

  it('garde les recettes imposées', () => {
    const p = plan(DEFAULT_WEEK, {
      mealConfig: { 'Déjeuner': [{ categorie: 'Plat', nbDifferentes: 7, pinnedIds: ['boeuf1', 'sardine'] }], 'Dîner': [{ categorie: 'Plat', nbDifferentes: 7, pinnedIds: ['boeuf1', 'sardine'] }] },
    })
    const all = p.days.flatMap((_, d) => idsOf(p, d))
    expect(all).toContain('boeuf1')
    expect(idsOf(p, 1)).toContain('sardine')
  })

  it('n’ajoute pas de viande un jour végétarien', () => {
    const favorites = [{ food_source: 'ciqual', food_data: { alim_code: 'x1', alim_nom: 'Blanc de poulet', energie_kcal: 120, proteines: 25, glucides: 0, lipides: 2, fibres: 0 } }]
    const run = (themes) => plan(themes, { favorites, addFoods: true, mealTargets: { 'Petit-déjeuner': target, 'Déjeuner': { ...target, prot: 120, kcal: 1400 }, 'Dîner': { ...target, prot: 120, kcal: 1400 } } })
      .days.map(d => d.meals.some(m => m.items.some(i => i.kind === 'ajout')))
    const added = run(['vegetarien', ...Array(6).fill('libre')])
    expect(added[0]).toBe(false)
    expect(added.slice(1).some(Boolean)).toBe(true)
  })
})
