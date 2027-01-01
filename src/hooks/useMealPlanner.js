import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { useRecipes } from './useRecipes'
import { sumIngredients, calcPer100g, recipeReferenceWeight } from '../lib/recipeNutrition'
import { fetchAllRows } from '../lib/fetchAllRows'
import { useMealTemplatesList } from './useMealTemplates'
import { useFavorites } from './useFavorites'
import { useSettings } from './useSettings'
import { computeMealTargets, MEAL_ENABLED_DEFAULTS, MEALS_ORDER } from '../lib/nutrients'
import { todayStr } from '../lib/dates'
import { getCurrentSeason } from '../lib/seasons'
import { MONTH_SEASON, monthOf, withMonthSeason } from '../lib/seasonalProduce'
import {
  buildMealPlan, defaultMealConfig, buildVivier, recomputePlanAggregates,
  recipePortionMacros, templateServingMacros, scaleMacros,
  MICRO_COLUMN_KEYS, addMicroContribution, favoriteFoods, foodKey,
} from '../lib/mealPlanner'
import {
  NO_HEALTH, HEALTH_MINERALS, normalizeHealth, hasHealthCriteria, createHealthGuard, healthProfile,
  recettePortionRows, repasTypePortionRows, checkHealth,
} from '../lib/plannerHealth'
import { NO_WEEK_THEMES, normalizeWeekThemes, themesForPlan, recipeNeeds, createThemeGuard, themeOf } from '../lib/weekThemes'
import { createIngredientIndex, distinctItems } from '../lib/sharedIngredients'
import { useGlycemicContext } from './useGlycemic'
import { useInflammationContext } from './useInflammation'
import { useRegimesContext } from './useRegimes'
import { useRowsFodmap } from './useFodmapProfile'
import { planToPlannedRows, addDaysStr } from '../lib/mealPlannerApply'

// ─────────────────────────────────────────────────────────────────────────────
// useMealPlanner — branche les données (recettes, repas types, favoris,
// réglages) sur le solveur pur `buildMealPlan` (src/lib/mealPlanner.js), et
// tient l'état de configuration + le plan généré.
//
// PALIER 1 : configuration + génération + aperçu. L'écriture dans
// `repas_planifies` et l'ajout à la liste de courses viendront brancher
// `applyToCalendar` / `addToShoppingList` une fois l'aperçu validé.
//
// Voir docs/planificateur-repas.md.
// Mémorise les derniers réglages utilisés (hors date de début, toujours
// contextuelle à la semaine ouverte) pour que « Générer un plan » reparte des
// habitudes de l'utilisatrice plutôt que des valeurs par défaut à chaque fois.
const CONFIG_STORAGE_KEY = 'meal-planner:last-config'

function loadStoredConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_STORAGE_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveStoredConfig(config) {
  try {
    const { startDateStr, ...rest } = config
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(rest))
  } catch {
    // localStorage indisponible (navigation privée…) : tant pis, pas bloquant.
  }
}

// Recettes des derniers plans générés (une liste d'ids par génération, la plus
// récente d'abord) : le solveur les écarte pour ne pas reproposer les mêmes
// plats, voir varietyPool dans mealPlanner.js.
const RECENT_STORAGE_KEY = 'meal-planner:recent-recipes'
const MAX_RECENT_PLANS = 12

function loadRecentPlans() {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY))
    return Array.isArray(v) ? v.filter(Array.isArray) : []
  } catch {
    return []
  }
}

function rememberPlan(plan) {
  const ids = [...new Set(plan.days.flatMap(d => d.meals.flatMap(m => m.items.filter(it => it.kind !== 'ajout').map(it => it.id))))]
  try {
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify([ids, ...loadRecentPlans()].slice(0, MAX_RECENT_PLANS)))
  } catch {
    // localStorage indisponible : on perd juste la mémoire des plats récents.
  }
}

// Recettes imposées : avant, une liste par brique (slot.pinnedIds). Désormais
// une liste unique `config.pinnedIds`, symétrique de `config.bannedIds`, et
// répartie automatiquement dans les briques au moment de générer (voir
// distributePinned). Convertit une config enregistrée à l'ancien format.
function normalizeConfig(c) {
  if (!c) return c
  const pinned = new Set(c.pinnedIds || [])
  let mealConfig = c.mealConfig
  if (mealConfig) {
    mealConfig = Object.fromEntries(Object.entries(mealConfig).map(([meal, slots]) => [
      meal,
      (slots || []).map(({ pinnedIds, ...slot }) => {
        for (const id of pinnedIds || []) pinned.add(id)
        return slot
      }),
    ]))
  }
  const banned = new Set(c.bannedIds || [])
  return { ...c, mealConfig, pinnedIds: [...pinned].filter(id => !banned.has(id)), health: normalizeHealth(c.health), weekThemes: normalizeWeekThemes(c.weekThemes) }
}

// Place chaque recette imposée dans la brique de SA catégorie : la première de
// ses catégories qui correspond à une brique prévue dans le plan. Une imposée
// dont aucune catégorie n'est prévue est renvoyée dans `unplaced` (l'écran le
// signale). Le solveur, lui, continue de lire slot.pinnedIds.
function distributePinned(mealConfig, pinnedIds, entityById) {
  const plannedCats = new Set(Object.values(mealConfig).flat().map(s => s.categorie))
  const byCat = {}
  const unplaced = []
  for (const id of pinnedIds || []) {
    const entity = entityById.get(id)
    if (!entity) continue
    const cat = (entity.categories || []).find(c => plannedCats.has(c))
    if (!cat) { unplaced.push(id); continue }
    ;(byCat[cat] = byCat[cat] || []).push(id)
  }
  const withPins = Object.fromEntries(Object.entries(mealConfig).map(([meal, slots]) => [
    meal,
    slots.map(s => ({ ...s, pinnedIds: byCat[s.categorie] || [] })),
  ]))
  return { mealConfig: withPins, byCat, unplaced }
}

// Plafond du réglage manuel de portions dans l'aperçu (ItemEditor). Plus haut
// que le plafond du solveur automatique (2) pour couvrir un vrai batch
// cooking (« je cuisine ce plat une fois pour toute la semaine »).
export const MAX_MANUAL_PORTIONS = 6

// Vitamines et minéraux /100 g de chaque recette, calculés depuis ses
// ingrédients. En cas d'erreur réseau, le plan se fait sans eux.
function useRecipeMicros(userId, recettes) {
  const [state, setState] = useState({ microsByRecette: {}, source: null })

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    fetchAllRows(() => supabase
      .from('recette_ingredients')
      .select(['recette_id', 'qty_g', ...MICRO_COLUMN_KEYS].join(', '))
      .eq('user_id', userId)
      .order('id', { ascending: true }))
      .then(rows => {
        if (cancelled) return
        const byRecette = {}
        for (const row of rows) (byRecette[row.recette_id] = byRecette[row.recette_id] || []).push(row)
        const microsByRecette = {}
        for (const r of recettes) {
          const ings = byRecette[r.id] || []
          const per100 = calcPer100g(sumIngredients(ings), recipeReferenceWeight(r, ings))
          if (per100) microsByRecette[r.id] = Object.fromEntries(MICRO_COLUMN_KEYS.map(k => [k, per100[k]]))
        }
        setState({ microsByRecette, source: recettes })
      })
      .catch(e => {
        console.error('[planificateur] vitamines des recettes :', e)
        if (!cancelled) setState({ microsByRecette: {}, source: recettes })
      })
    return () => { cancelled = true }
  }, [userId, recettes])

  // Prêt seulement quand le résultat correspond à la liste de recettes actuelle
  // (vide au premier rendu, puis chargée).
  return { microsByRecette: state.microsByRecette, loading: !!userId && state.source !== recettes }
}

// Un favori comme ligne d'aliment, à `qtyG` grammes (ses valeurs sont /100 g).
function favoriteRow(food, qtyG) {
  const f = qtyG / 100
  const at = (v) => (v == null ? null : Number(v) * f)
  const source = food._source || food.food_source || 'ciqual'
  return {
    food_name: food.alim_nom, food_source: source, qty_g: qtyG,
    food_ref_id: (source === 'ciqual' ? food.alim_code : food.id) ?? food.food_ref_id ?? null,
    glucides: at(food.glucides), fructose: at(food.fructose), glucose: at(food.glucose),
    lactose: at(food.lactose), polyols: at(food.polyols),
  }
}

// Charge glycémique, FODMAP et minéraux d'une portion de chaque recette et repas
// type (voir plannerHealth.js), et des favoris que le plan peut ajouter.
function useHealthProfiles(recettes, ingredientsByRecette, repasTypes, favorites) {
  const recettesById = useMemo(() => Object.fromEntries(recettes.map(r => [r.id, r])), [recettes])
  const templatesById = useMemo(() => Object.fromEntries(repasTypes.map(t => [t.id, t])), [repasTypes])
  const rowsById = useMemo(() => new Map([
    ...recettes.map(r => [r.id, recettePortionRows(r, ingredientsByRecette[r.id])]),
    ...repasTypes.map(t => [t.id, repasTypePortionRows(t, recettesById, ingredientsByRecette)]),
  ]), [recettes, repasTypes, recettesById, ingredientsByRecette])
  const allRows = useMemo(
    () => [...[...rowsById.values()].flat(), ...favoriteFoods(favorites).map(f => favoriteRow(f, 100))],
    [rowsById, favorites],
  )
  const { ctx: glCtx, loading: loadingGl } = useGlycemicContext(allRows)
  const { profileOf: fodmapProfileOf, loading: loadingFodmap, failed: fodmapFailed } = useRowsFodmap(allRows)
  const { ctx: inflammationCtx, loading: loadingInflammation } = useInflammationContext(allRows)
  const { ctx: { verdictsOf: regimesOf }, loading: loadingRegimes } = useRegimesContext(allRows)
  const loading = loadingGl || loadingFodmap || loadingInflammation || loadingRegimes

  const profiles = useMemo(() => {
    const out = new Map()
    if (loading) return out
    for (const [id, rows] of rowsById) {
      const recette = recettesById[id]
      const micros = {}
      addMicroContribution(
        micros,
        { kind: recette ? 'recette' : 'repas_type', id, portions: 1, portionG: recette ? recipePortionMacros(recette)?._portionG : null },
        { recettesById, templatesById },
      )
      const minerals = Object.fromEntries(HEALTH_MINERALS.map(f => [f.key, micros[f.key] || 0]))
      out.set(id, healthProfile(rows, { glCtx, inflammationCtx, fodmapProfileOf, regimesOf, minerals }))
    }
    return out
  }, [loading, rowsById, recettesById, templatesById, glCtx, inflammationCtx, fodmapProfileOf, regimesOf])

  // Thèmes de la semaine type que chaque recette peut couvrir.
  const themeNeeds = useMemo(
    () => new Map(loading ? [] : [...rowsById].map(([id, rows]) => [id, recipeNeeds(rows, inflammationCtx)])),
    [loading, rowsById, inflammationCtx],
  )

  const foodProfileOf = useMemo(() => {
    const cache = new Map()
    return (food) => {
      const key = foodKey(food)
      if (!cache.has(key)) {
        const at = (g) => healthProfile([favoriteRow(food, g)], { glCtx, inflammationCtx, fodmapProfileOf, regimesOf })
        cache.set(key, { per100: at(100), small: at(1) })
      }
      return cache.get(key)
    }
  }, [glCtx, inflammationCtx, fodmapProfileOf, regimesOf])

  return { rowsById, profiles, themeNeeds, foodProfileOf, loading, fodmapFailed }
}

// ─────────────────────────────────────────────────────────────────────────────
export function useMealPlanner({ defaultStartDate } = {}) {
  const { user } = useAuth()
  const { recettes: allRecettes, ingredientsByRecette, loading: loadingRecipes } = useRecipes()
  const { repasTypes: allRepasTypes, loading: loadingTemplates } = useMealTemplatesList()
  const { favorites, loading: loadingFav } = useFavorites()
  const { settings, loading: loadingSettings } = useSettings()

  const { microsByRecette, loading: loadingMicros } = useRecipeMicros(user?.id, allRecettes)
  // La table `recettes` ne stocke que les macros : sans cet enrichissement, le
  // plan compte 0 vitamine et 0 minéral pour chaque recette.
  const baseRecettes = useMemo(
    () => allRecettes.map(r => ({ ...r, ...microsByRecette[r.id] })),
    [allRecettes, microsByRecette],
  )

  const {
    rowsById, profiles: healthProfiles, themeNeeds, foodProfileOf, loading: loadingHealth, fodmapFailed,
  } = useHealthProfiles(baseRecettes, ingredientsByRecette, allRepasTypes, favorites)

  const dataLoading = loadingHealth || loadingMicros || loadingRecipes || loadingTemplates || loadingFav || loadingSettings

  const globalEnabled = useMemo(
    () => ({ ...MEAL_ENABLED_DEFAULTS, ...(settings?.meal_enabled || {}) }),
    [settings],
  )

  // ── Configuration ────────────────────────────────────────────────────────
  // Repart des derniers réglages utilisés (localStorage) quand ils existent —
  // seule `startDateStr` reste toujours celle de la semaine qu'on ouvre.
  const [config, setConfigState] = useState(() => ({
    days: 7,
    people: 1,
    startDateStr: defaultStartDate || todayStr(),
    season: getCurrentSeason(),
    seasonMode: 'bonus', // 'bonus' | 'filter'
    includeRepasTypes: true, // inclure les repas types dans les viviers
    maxCookMinutes: null, // temps prépa + cuisson max (min) ; null = pas de filtre
    fillMicros: true,     // ajouter des favoris hors recettes (calories, macros, vitamines) ; nom gardé pour les réglages déjà enregistrés
    allowDoublePortions: true, // autoriser plusieurs portions d'un même plat sur un repas
    macroStrictness: 'normal', // 'strict' | 'normal' | 'loose' — précision aux macros, voir mealPlanner.js
    randomMode: false,    // true : recettes tirées au hasard, sans tenir compte des macros
    bannedIds: [],        // recettes / repas types interdits (jamais tirés)
    pinnedIds: [],        // recettes / repas types imposés (forcément dans le plan)
    health: NO_HEALTH,    // critères santé : { gl, fodmap, inflammation, minerals, regimes }, voir plannerHealth.js
    weekThemes: NO_WEEK_THEMES, // semaine type : un thème par jour, désactivée par défaut (weekThemes.js)
    reuseIngredients: false, // préférer des plats différents qui partagent leurs ingrédients (sharedIngredients.js)
    mealConfig: null,     // rempli au premier rendu utile (voir effectiveConfig)
    excludedMeals: [],    // repas exclus de CE plan (sans toucher meal_enabled global)
    forcedMeals: [],      // Collation désactivée dans le profil mais incluse dans CE plan
    ...normalizeConfig(loadStoredConfig()),
    startDateStr: defaultStartDate || todayStr(),
  }))

  // Saison « Ce mois-ci » : les recettes du mois sont reconnues à leurs fruits et
  // légumes, puis suivent le même chemin que Printemps, Été… Autre saison : rien
  // ne change.
  const planMonth = config.season === MONTH_SEASON ? monthOf(config.startDateStr) : null
  const recettesWithMicros = useMemo(
    () => (planMonth ? withMonthSeason(baseRecettes, rowsById, planMonth) : baseRecettes),
    [baseRecettes, rowsById, planMonth],
  )
  const recettes = planMonth ? recettesWithMicros : allRecettes
  const repasTypes = useMemo(
    () => (planMonth ? withMonthSeason(allRepasTypes, rowsById, planMonth) : allRepasTypes),
    [allRepasTypes, rowsById, planMonth],
  )

  // Persiste tout changement de réglage (hors date de début) comme « derniers
  // réglages utilisés » pour la prochaine ouverture du planificateur.
  useEffect(() => { saveStoredConfig(config) }, [config])

  // Repas proposés dans l'écran de réglages : ceux activés dans le profil,
  // plus TOUJOURS la Collation — elle s'active aussi jour par jour depuis la
  // page du jour, la cacher quand elle est désactivée par défaut empêchait de
  // la planifier. Une collation désactivée dans le profil est proposée
  // décochée ; la cocher la « force » pour ce plan (config.forcedMeals).
  const plannerMeals = useMemo(
    () => MEALS_ORDER.filter(m => m in MEAL_ENABLED_DEFAULTS && (globalEnabled[m] || m === 'Collation')),
    [globalEnabled],
  )
  const excludedSet = useMemo(() => {
    const forced = new Set(config.forcedMeals || [])
    return new Set([
      ...(config.excludedMeals || []),
      ...plannerMeals.filter(m => !globalEnabled[m] && !forced.has(m)),
    ])
  }, [config.excludedMeals, config.forcedMeals, plannerMeals, globalEnabled])

  // Cibles par repas : celles du profil, en activant les repas forcés — comme
  // l'interrupteur « Collation ce jour » de la page du jour, qui prend ses
  // calories sur les autres repas.
  const mealTargets = useMemo(() => {
    const forcedOn = Object.fromEntries((config.forcedMeals || []).map(m => [m, true]))
    return computeMealTargets({ ...settings, meal_enabled: { ...globalEnabled, ...forcedOn } })
  }, [settings, globalEnabled, config.forcedMeals])

  // Composition complète (repas exclus INCLUS) pour l'écran de réglages : la
  // composition personnalisée enregistrée, complétée par les valeurs par
  // défaut pour les repas qu'elle ne contient pas (ex. une Collation activée
  // après avoir personnalisé la composition — avant, elle n'apparaissait plus).
  const baseMealConfig = useMemo(() => {
    const defaults = defaultMealConfig(config.days)
    const stored = config.mealConfig || {}
    return Object.fromEntries(plannerMeals.map(m => [m, stored[m] || defaults[m]]))
  }, [config.mealConfig, config.days, plannerMeals])

  const entityById = useMemo(
    () => new Map([...recettes, ...repasTypes].map(e => [e.id, e])),
    [recettes, repasTypes],
  )

  const pinPlacement = useMemo(() => {
    const included = Object.fromEntries(Object.entries(baseMealConfig).filter(([meal]) => !excludedSet.has(meal)))
    return distributePinned(included, config.pinnedIds, entityById)
  }, [baseMealConfig, excludedSet, config.pinnedIds, entityById])
  const effectiveMealConfig = pinPlacement.mealConfig

  const health = config.health || NO_HEALTH
  const mealCount = Object.keys(effectiveMealConfig).length
  const healthGuard = useMemo(
    () => createHealthGuard(health, { profileOf: id => healthProfiles.get(id), foodProfileOf, mealCount }),
    [health, healthProfiles, foodProfileOf, mealCount],
  )

  // Recettes réellement tirables par catégorie prévue, avec les filtres du
  // moment (critères santé, saison, temps, repas types, interdites) — affiché à côté de chaque
  // brique et en pied d'écran pour voir l'effet des filtres avant de générer.
  const beforeHealthByCategory = useMemo(() => {
    const out = {}
    for (const slots of Object.values(effectiveMealConfig)) {
      for (const s of slots) {
        if (out[s.categorie]) continue
        out[s.categorie] = buildVivier(s.categorie, {
          recettes, repasTypes, season: config.season, seasonMode: config.seasonMode,
          includeRepasTypes: config.includeRepasTypes !== false,
          maxCookMinutes: config.maxCookMinutes || null,
          bannedIds: config.bannedIds || [],
        }).map(c => c.id)
      }
    }
    return out
  }, [effectiveMealConfig, recettes, repasTypes, config.season, config.seasonMode, config.includeRepasTypes, config.maxCookMinutes, config.bannedIds])
  const possibleByCategory = useMemo(() => (healthGuard
    ? Object.fromEntries(Object.entries(beforeHealthByCategory).map(([cat, ids]) => [cat, ids.filter(id => healthGuard.check(id, cat).ok)]))
    : beforeHealthByCategory), [beforeHealthByCategory, healthGuard])
  // Combien de recettes passeraient ces critères-là, pris seuls (les autres
  // filtres restant appliqués) : affiché à côté de chaque critère.
  const countForHealth = useCallback((criteria) => new Set(
    Object.entries(beforeHealthByCategory).flatMap(([cat, ids]) => ids.filter(id => checkHealth(healthProfiles.get(id), criteria, cat, mealCount).ok)),
  ).size, [beforeHealthByCategory, healthProfiles, mealCount])
  const possibleCount = useMemo(
    () => new Set(Object.values(possibleByCategory).flat()).size,
    [possibleByCategory],
  )

  // Semaine type : combien de plats possibles conviennent à chaque thème.
  const countForTheme = useCallback((key) => {
    const { needs } = themeOf(key)
    const plats = possibleByCategory.Plat || []
    return Math.min(...needs.map(need => plats.filter(id => themeNeeds.get(id)?.has(need)).length))
  }, [possibleByCategory, themeNeeds])
  const themeGuard = useMemo(
    () => createThemeGuard(themesForPlan(config.weekThemes, config.startDateStr, config.days), id => themeNeeds.get(id)),
    [config.weekThemes, config.startDateStr, config.days, themeNeeds],
  )

  const ingredientIndex = useMemo(
    () => (config.reuseIngredients ? createIngredientIndex(rowsById) : null),
    [config.reuseIngredients, rowsById],
  )

  // ── Plan généré ─────────────────────────────────────────────────────────
  const [plan, setPlan] = useState(null)
  const [generating, setGenerating] = useState(false)
  // Repas verrouillés : Set de `${dayIndex}|${meal}`. Repris tels quels à la
  // régénération. Vidé dès que la config change (les index de jour / repas
  // pourraient ne plus correspondre).
  const [lockedKeys, setLockedKeys] = useState(() => new Set())
  // Plans précédents (avec leurs verrous), du plus ancien au plus récent : chaque
  // (re)génération y empile le plan qu'elle remplace, « Retour » le dépile.
  const [history, setHistory] = useState([])

  const setConfig = useCallback((patch) => {
    setConfigState(c => ({ ...c, ...patch }))
    setLockedKeys(new Set())
  }, [])

  const setMealConfig = useCallback((updater) => {
    setConfigState(c => ({
      ...c,
      mealConfig: typeof updater === 'function'
        ? updater(baseMealConfig)
        : updater,
    }))
    setLockedKeys(new Set())
  }, [baseMealConfig])

  // Exclure / réinclure un repas de CE plan (n'affecte pas meal_enabled).
  const toggleMeal = useCallback((meal) => {
    setConfigState(c => {
      const ex = new Set(c.excludedMeals || [])
      const forced = new Set(c.forcedMeals || [])
      const onInProfile = !!globalEnabled[meal]
      const included = !ex.has(meal) && (onInProfile || forced.has(meal))
      if (included) { ex.add(meal); forced.delete(meal) } else { ex.delete(meal); if (!onInProfile) forced.add(meal) }
      return { ...c, excludedMeals: [...ex], forcedMeals: [...forced] }
    })
    setLockedKeys(new Set())
  }, [globalEnabled])

  // Règle d'une recette / d'un repas type pour les générations suivantes :
  // 'pinned' (imposée), 'banned' (interdite) ou null (libre). Les deux listes
  // s'excluent. Ne touche pas aux verrous : la structure du plan ne change pas.
  const setRecipeRule = useCallback((id, rule) => {
    setConfigState(c => {
      const pinned = (c.pinnedIds || []).filter(x => x !== id)
      const banned = (c.bannedIds || []).filter(x => x !== id)
      if (rule === 'pinned') pinned.push(id)
      if (rule === 'banned') banned.push(id)
      return { ...c, pinnedIds: pinned, bannedIds: banned }
    })
  }, [])
  const clearRecipeRules = useCallback(() => {
    setConfigState(c => ({ ...c, pinnedIds: [], bannedIds: [] }))
  }, [])

  const toggleLock = useCallback((dayIndex, meal) => {
    setLockedKeys(s => {
      const n = new Set(s)
      const k = `${dayIndex}|${meal}`
      n.has(k) ? n.delete(k) : n.add(k)
      return n
    })
  }, [])

  const toggleLockDay = useCallback((dayIndex, meals) => {
    setLockedKeys(s => {
      const n = new Set(s)
      const keys = meals.map(m => `${dayIndex}|${m}`)
      const allLocked = keys.every(k => n.has(k))
      keys.forEach(k => (allLocked ? n.delete(k) : n.add(k)))
      return n
    })
  }, [])

  // Nombre de plans tirés (seeds différents) à chaque génération : on garde
  // celui qui colle le mieux aux cibles (weekScore le plus bas). Évite d'avoir
  // à « régénérer » plusieurs fois à la main pour tomber sur un bon résultat.
  const BEST_OF = 4
  const MAX_HISTORY = 10

  const buildOne = useCallback((seed, recentIds) => {
    // Repas figés depuis le plan courant, pour les clés verrouillées.
    const locked = {}
    if (plan) {
      for (const key of lockedKeys) {
        const [dStr, meal] = key.split('|')
        const dayMeal = plan.days[Number(dStr)]?.meals.find(m => m.meal === meal)
        if (dayMeal) locked[key] = dayMeal
      }
    }
    return buildMealPlan({
      days: config.days,
      people: config.people,
      season: config.season,
      mealConfig: effectiveMealConfig,
      recettes: recettesWithMicros,
      repasTypes,
      favorites,
      mealTargets,
      goalFibres: settings?.goal_fibres || 0,
      includeRepasTypes: config.includeRepasTypes !== false,
      maxCookMinutes: config.maxCookMinutes || null,
      addFoods: config.fillMicros !== false,
      allowDoublePortions: config.allowDoublePortions !== false,
      bannedIds: config.bannedIds || [],
      healthGuard,
      themeGuard,
      recentIds,
      ingredientIndex,
      settings,
      options: { seasonMode: config.seasonMode, seed, strictness: config.macroStrictness, randomMode: config.randomMode === true },
      locked,
    })
  }, [config, effectiveMealConfig, mealTargets, recettesWithMicros, repasTypes, favorites, settings, plan, lockedKeys, healthGuard, themeGuard, ingredientIndex])

  const runGenerate = useCallback((baseSeed) => {
    setGenerating(true)
    try {
      let best = null
      const recentIds = loadRecentPlans().flat()
      // Mode aléatoire : un seul tirage — garder « le meilleur de N » selon le
      // score macro rétablirait justement la contrainte qu'on veut lever.
      const tries = config.randomMode ? 1 : BEST_OF
      for (let i = 0; i < tries; i++) {
        const r = buildOne((baseSeed + i * 0x9e3779b9) >>> 0, recentIds)
        if (!best || r.weekScore < best.weekScore) best = r
      }
      if (plan) setHistory(h => [...h.slice(-(MAX_HISTORY - 1)), { plan, lockedKeys }])
      setPlan(best)
      rememberPlan(best)
      return best
    } finally {
      setGenerating(false)
    }
  }, [buildOne, config.randomMode, plan, lockedKeys])

  // Première génération : base de seed aléatoire.
  const generate = useCallback(() => runGenerate((Math.random() * 2 ** 31) >>> 0), [runGenerate])
  // Régénérer : nouvelle base de seed → nouveaux tirages (garde les verrous).
  const regenerate = generate

  // Revient au plan d'avant la dernière (re)génération.
  const undoGenerate = useCallback(() => {
    const prev = history[history.length - 1]
    if (!prev) return false
    setHistory(h => h.slice(0, -1))
    setPlan(prev.plan)
    setLockedKeys(prev.lockedKeys)
    return true
  }, [history])

  const reset = useCallback(() => { setPlan(null); setLockedKeys(new Set()); setHistory([]) }, [])

  // Recharge un plan enregistré (table plans_repas) : restaure sa config et son
  // aperçu tels quels. `recomputePlanAggregates` rafraîchit les totaux/scores au
  // cas où des recettes auraient changé depuis l'enregistrement.
  const loadSavedPlan = useCallback((saved) => {
    if (!saved) return false
    const hasPlan = Array.isArray(saved.plan?.days) && saved.plan.days.length > 0
    setConfigState(c => ({ ...c, ...normalizeConfig(saved.config || {}) }))
    setLockedKeys(new Set())
    setHistory([])
    setPlan(hasPlan ? recomputePlanAggregates(saved.plan) : null)
    return hasPlan
  }, [])

  // ── Édition manuelle d'une brique dans l'aperçu ─────────────────────────
  // Toute édition manuelle VERROUILLE le repas concerné (sinon la régénération
  // suivante l'écraserait sans prévenir).
  const findMealIdx = (p, dayIndex, meal) =>
    p?.days[dayIndex]?.meals.findIndex(m => m.meal === meal) ?? -1

  const applyItemsEdit = useCallback((dayIndex, meal, mapItems) => {
    setPlan(p => {
      if (!p) return p
      const mi = findMealIdx(p, dayIndex, meal)
      if (mi < 0) return p
      const days = p.days.map((d, di) => di !== dayIndex ? d : {
        ...d,
        meals: d.meals.map((m, j) => j !== mi ? m : { ...m, items: mapItems(m.items) }),
      })
      return recomputePlanAggregates({ ...p, days })
    })
    setLockedKeys(s => new Set(s).add(`${dayIndex}|${meal}`))
  }, [])

  // Recettes / repas types de remplacement possibles pour une brique donnée
  // (même catégorie), hors brique courante et hors briques déjà utilisées ce
  // jour-là.
  const swapCandidates = useCallback((dayIndex, meal, itemIndex) => {
    const mi = findMealIdx(plan, dayIndex, meal)
    if (mi < 0) return []
    const day = plan.days[dayIndex]
    const it = day.meals[mi].items[itemIndex]
    if (!it || (it.kind !== 'recette' && it.kind !== 'repas_type') || !it.categorie) return []
    const usedToday = new Set(
      day.meals.flatMap(m => m.items.filter(x => x.kind !== 'ajout').map(x => x.id)),
    )
    const others = day.meals[mi].items.filter((_, i) => i !== itemIndex)
    // Semaine type : ce que cet élément apporte au thème du jour, et que rien
    // d'autre ce jour-là ne couvre (jour végétarien : toujours).
    const theme = themeOf(day.theme)
    const restIds = [...usedToday].filter(id => id !== it.id)
    const need = theme.needs.find(n => theme.allDay
      || (themeNeeds.get(it.id)?.has(n) && !restIds.some(id => themeNeeds.get(id)?.has(n))))
    // Option « réutiliser les mêmes ingrédients » : ce que le reste du plan
    // fait déjà acheter.
    const bought = ingredientIndex && new Set(
      distinctItems(plan.days).filter(x => x.id !== it.id || x.kind === 'ajout').flatMap(x => [...ingredientIndex.of(x).keys()]),
    )
    const reused = (c) => (bought ? [...ingredientIndex.of(c).keys()].filter(k => bought.has(k)).length : 0)
    return buildVivier(it.categorie, {
      recettes, repasTypes, season: config.season, seasonMode: config.seasonMode,
      includeRepasTypes: config.includeRepasTypes !== false,
      maxCookMinutes: config.maxCookMinutes || null,
      bannedIds: config.bannedIds || [],
      healthGuard,
    })
      .filter(c => c.id !== it.id && !usedToday.has(c.id))
      // Avec le reste du repas, pas seulement prise seule.
      .filter(c => !healthGuard || !others.length || healthGuard.fitsMeal([...others, { kind: c.kind, id: c.id, portions: 1 }]))
      .map(c => ({ id: c.id, nom: c.nom, kind: c.kind, offTheme: !!need && !themeNeeds.get(c.id)?.has(need), reused: reused(c) }))
      .sort((a, b) => a.offTheme - b.offTheme || b.reused - a.reused || a.nom.localeCompare(b.nom, 'fr'))
  }, [plan, recettes, repasTypes, config.season, config.seasonMode, config.includeRepasTypes, config.maxCookMinutes, config.bannedIds, healthGuard, themeNeeds, ingredientIndex])

  const swapItem = useCallback((dayIndex, meal, itemIndex, candidateId) => {
    const rec = recettes.find(r => r.id === candidateId)
    const tpl = repasTypes.find(t => t.id === candidateId)
    const macros = rec ? recipePortionMacros(rec) : tpl ? templateServingMacros(tpl) : null
    if (!macros) return
    applyItemsEdit(dayIndex, meal, items => items.map((x, i) => i !== itemIndex ? x : {
      ...x,
      kind: rec ? 'recette' : 'repas_type',
      id: candidateId,
      nom: rec ? rec.nom : tpl.nom,
      // on garde la catégorie du slot (identité de groupe) pour pouvoir
      // re-remplacer ensuite
      categorie: x.categorie || (rec ? rec.categories?.[0] : tpl.categories?.[0]) || null,
      portions: 1,
      portionG: macros._portionG || null,
      macros: { ...macros },
      unitMacros: { ...macros },
    }))
  }, [recettes, repasTypes])

  const removeItem = useCallback((dayIndex, meal, itemIndex) => {
    applyItemsEdit(dayIndex, meal, items => items.filter((_, i) => i !== itemIndex))
  }, [])

  // Règle à la main le nombre de portions d'une brique dans l'aperçu (le
  // solveur automatique s'arrête à 3×, voir PORTION_SCALE_OPTIONS dans
  // mealPlanner.js). Verrouille le repas (via applyItemsEdit) comme toute
  // édition manuelle. Pour une vraie session de batch cooking (« je cuisine un
  // gros plat pour toute la semaine en une fois »), 3 était encore trop bas.
  const setItemPortions = useCallback((dayIndex, meal, itemIndex, n) => {
    applyItemsEdit(dayIndex, meal, items => items.map((x, i) => {
      if (i !== itemIndex) return x
      if (x.kind !== 'recette' && x.kind !== 'repas_type') return x
      const cur = x.portions || 1
      const next = Math.max(0.5, Math.min(MAX_MANUAL_PORTIONS, n))
      if (next === cur) return x
      const unit = x.unitMacros || scaleMacros(x.macros, 1 / cur)
      return { ...x, portions: next, unitMacros: unit, macros: scaleMacros(unit, next) }
    }))
  }, [applyItemsEdit])

  // ── Appliquer au calendrier ─────────────────────────────────────────────
  // Charge les données manquantes (ingrédients des recettes du plan, jours
  // exclus, repas déjà planifiés sur la plage), construit les lignes via
  // planToPlannedRows, puis insère en une fois avec un recurrence_group_id
  // commun (→ « Mes programmations » sait supprimer tout le plan d'un coup).
  //
  // conflictStrategy : 'skip' (défaut) ne planifie pas un créneau
  // date+repas déjà occupé ; 'add' insère quand même à côté. On ne supprime
  // et on n'écrase jamais rien.
  // `replaceGroupId` : plan qu'on est en train de remplacer. Ses créneaux ne
  // comptent pas comme occupés, car l'appelant ne le retire qu'APRÈS cet insert.
  const applyToCalendar = useCallback(async ({ startDateStr, conflictStrategy = 'skip', replaceGroupId = null }) => {
    if (!plan || !user?.id) return { error: 'no-plan' }

    const recetteIds = new Set()
    for (const day of plan.days) {
      for (const m of day.meals) {
        for (const it of m.items) if (it.kind === 'recette') recetteIds.add(it.id)
      }
    }
    const lastDateStr = addDaysStr(startDateStr, plan.days.length - 1)

    const [{ data: ingRows }, { data: exclRows }, { data: existRows }] = await Promise.all([
      recetteIds.size
        ? supabase.from('recette_ingredients').select('*').in('recette_id', [...recetteIds]).eq('user_id', user.id)
        : Promise.resolve({ data: [] }),
      supabase.from('jours_exclus').select('date').eq('user_id', user.id).gte('date', startDateStr).lte('date', lastDateStr),
      supabase.from('repas_planifies').select('date, meal, recurrence_group_id').eq('user_id', user.id).gte('date', startDateStr).lte('date', lastDateStr),
    ])

    const ingredientsByRecetteId = {}
    for (const r of ingRows || []) {
      (ingredientsByRecetteId[r.recette_id] = ingredientsByRecetteId[r.recette_id] || []).push(r)
    }
    const excludedDates = new Set((exclRows || []).map(r => r.date))
    const occupied = new Set((existRows || [])
      .filter(r => !replaceGroupId || r.recurrence_group_id !== replaceGroupId)
      .map(r => `${r.date}|${r.meal}`))

    const recettesById = Object.fromEntries(recettes.map(r => [r.id, r]))
    const templatesById = Object.fromEntries(repasTypes.map(t => [t.id, t]))

    // per100g enrichi (vitamines/minéraux inclus) de chaque recette du plan,
    // recalculé depuis ses ingrédients — la ligne `recettes` ne stocke que les
    // macros. Sert à ce que la ligne « recette » agrégée écrite dans
    // repas_planifies porte les mêmes nutriments qu'une recette ajoutée au
    // journal via la recherche.
    const recipePer100ById = {}
    for (const [rid, ings] of Object.entries(ingredientsByRecetteId)) {
      const rec = recettesById[rid]
      const per100 = calcPer100g(sumIngredients(ings), rec?.poids_cuit_g || rec?.poids_cru_g)
      if (per100) recipePer100ById[rid] = per100
    }

    const { rows, skippedExcluded } = planToPlannedRows(plan, {
      startDateStr, recettesById, recipePer100ById, templatesById, excludedDates,
    })

    const skippedConflict = []
    const finalRows = conflictStrategy === 'skip'
      ? rows.filter(r => {
        if (occupied.has(`${r.date}|${r.meal}`)) { skippedConflict.push(r); return false }
        return true
      })
      : rows

    if (!finalRows.length) {
      return { inserted: 0, rows: [], skippedExcluded, skippedConflict, error: null }
    }

    const groupId = crypto.randomUUID()
    const payload = finalRows.map(r => ({ ...r, user_id: user.id, recurrence_group_id: groupId }))
    const { error } = await supabase.from('repas_planifies').insert(payload)
    if (error) return { error }
    // Collation désactivée dans le profil mais planifiée : on l'active pour
    // chacun de ces jours (même interrupteur « ce jour » que la page du jour),
    // sinon ses repas prévus resteraient cachés sous une collation éteinte.
    if (!globalEnabled.Collation) {
      const collationDates = [...new Set(finalRows.filter(r => r.meal === 'Collation').map(r => r.date))]
      if (collationDates.length) {
        const now = new Date().toISOString()
        await supabase.from('collation_jours').upsert(
          collationDates.map(date => ({ user_id: user.id, date, active: true, updated_at: now })),
          { onConflict: 'user_id,date' },
        )
      }
    }
    // `rows` = lignes insérées, items d'ingrédients déjà développés → prêtes
    // pour addPlannedItems (liste de courses).
    return { inserted: finalRows.length, rows: finalRows, skippedExcluded, skippedConflict, groupId, error: null }
  }, [plan, user?.id, recettes, repasTypes, globalEnabled])

  // Retire d'un coup toutes les lignes d'un plan appliqué (même
  // recurrence_group_id). Renvoie les lignes retirées : elles servent à savoir
  // quoi enlever de Ma fournée (removePlanFromBatch).
  const removePlan = useCallback(async (groupId) => {
    if (!groupId || !user?.id) return { error: 'no-group' }
    const { data, error } = await supabase
      .from('repas_planifies')
      .delete()
      .eq('recurrence_group_id', groupId)
      .eq('user_id', user.id)
      .select('items, source_type, source_id')
    return { error, rows: data || [] }
  }, [user?.id])

  return {
    // données
    dataLoading,
    recettes,
    repasTypes,
    recipeCount: recettes.length,
    templateCount: repasTypes.length,
    favoriteCount: favorites.length,
    mealTargets,
    // config
    config,
    mealConfig: effectiveMealConfig,
    baseMealConfig,
    excludedMeals: [...excludedSet],
    mealsOffInProfile: plannerMeals.filter(m => !globalEnabled[m]),
    setConfig,
    setMealConfig,
    toggleMeal,
    setRecipeRule,
    clearRecipeRules,
    unplacedPinnedIds: pinPlacement.unplaced,
    pinnedByCategory: pinPlacement.byCat,
    possibleByCategory,
    possibleCount,
    hasHealth: hasHealthCriteria(health),
    healthGuard,
    ingredientIndex,
    healthProfiles,
    foodProfileOf,
    countForHealth,
    countForTheme,
    fodmapFailed,
    mealCount,
    // plan
    plan,
    generating,
    generate,
    regenerate,
    undoGenerate,
    canUndo: history.length > 0,
    loadSavedPlan,
    reset,
    lockedKeys,
    toggleLock,
    toggleLockDay,
    swapCandidates,
    swapItem,
    removeItem,
    setItemPortions,
    applyToCalendar,
    removePlan,
  }
}
