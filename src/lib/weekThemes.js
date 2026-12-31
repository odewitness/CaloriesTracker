// ─────────────────────────────────────────────────────────────────────────────
// weekThemes — « semaine type » du planificateur de repas (fonctions pures) :
// un thème par jour (végétarien le lundi, poisson gras le mardi…), en option et
// désactivé par défaut. Voir docs/planificateur-repas.md.
//
// Les aliments sont reconnus avec les groupes du score anti-inflammatoire
// (inflammation.js), complétés par le nom pour repérer la viande cachée dans un
// plat tout prêt ou un bouillon.
//
// Un thème donne une ou deux `needs` : la première vaut pour le plat du
// déjeuner, la seconde pour celui du dîner. `allDay` : toute la journée doit
// la respecter (végétarien).
// ─────────────────────────────────────────────────────────────────────────────
import { sumInflammation, memoFoodInflammation } from './inflammation'

export const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']

export const DAY_THEMES = [
  { key: 'libre', label: 'Libre', emoji: '', needs: [] },
  { key: 'vegetarien', label: 'Végétarien', emoji: '🥬', needs: ['vegetarien'], allDay: true },
  { key: 'poisson_gras', label: 'Poisson gras', emoji: '🐟', needs: ['poisson_gras'] },
  { key: 'poisson_maigre', label: 'Poisson maigre ou fruits de mer', emoji: '🐠', needs: ['poisson_maigre'] },
  { key: 'oeufs', label: 'Œufs', emoji: '🥚', needs: ['oeufs'] },
  { key: 'volaille', label: 'Volaille', emoji: '🍗', needs: ['volaille'] },
  { key: 'legumineuses', label: 'Légumes secs', emoji: '🫘', needs: ['legumineuses'] },
  { key: 'volaille_legumineuses', label: 'Volaille et légumes secs', emoji: '🍗', needs: ['volaille', 'legumineuses'] },
]
export const themeOf = (key) => DAY_THEMES.find(t => t.key === key) || DAY_THEMES[0]

// Du lundi au dimanche : la semaine de la fiche « Mon programme bien-être ».
export const DEFAULT_WEEK = ['vegetarien', 'poisson_gras', 'oeufs', 'volaille_legumineuses', 'poisson_maigre', 'libre', 'libre']
export const NO_WEEK_THEMES = { enabled: false, days: DEFAULT_WEEK }

export function normalizeWeekThemes(w) {
  return {
    enabled: w?.enabled === true,
    days: DEFAULT_WEEK.map((def, i) => (DAY_THEMES.some(t => t.key === w?.days?.[i]) ? w.days[i] : def)),
  }
}

// Thème de chaque jour d'un plan qui commence à `startDateStr`.
export function themesForPlan(weekThemes, startDateStr, days) {
  if (!weekThemes?.enabled) return null
  const first = (new Date(`${startDateStr}T12:00:00`).getDay() + 6) % 7 // 0 = lundi
  return Array.from({ length: days }, (_, d) => weekThemes.days[(first + d) % 7])
}

// ── Reconnaître une recette ─────────────────────────────────────────────────
const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const FLESH_GROUPS = ['viande_rouge', 'charcuterie', 'volaille', 'poisson_gras', 'poissons_maigres']
const READY_MEAL_GROUPS = ['plat_plus', 'plat_neutre', 'plat_moins']
const FLESH = 'viandes?|steaks?|boeuf|veau|porc|agneau|mouton|poulets?|dindes?|canards?|volailles?|lapin|jambons?|lardons?|lard|bacon|saucisses?|saucissons?|chorizo|merguez|rillettes|foie|poissons?|thon|saumons?|sardines?|maquereaux?|anchois|cabillaud|colin|morue|truite|surimi|crevettes?|moules|crabe|nuoc.?mam|bolognaise|carbonara|cordon bleu|nuggets?|parmentier'
const FLESH_RE = new RegExp(`\\b(${FLESH})\\b`)
// « Jambon végétal », « saucisse de soja », « émincé végétal façon poulet »,
// mais pas « poulet sauce soja ».
const MEATLESS_RE = new RegExp(`\\b(${FLESH}) ((haches?|au|a base) )?(de )?(vegeta|vegan|soja|tofu)|vegeta\\w* facon|sans viande|coeurs? de boeuf`)
const VEGGIE_DISH_RE = /vegeta|vegan|legumes?|fromage/

export function hasFleshName(name) {
  const n = normalize(name)
  return FLESH_RE.test(n) && !MEATLESS_RE.test(n)
}

// Part d'une portion habituelle à atteindre pour que l'aliment soit « le » plat,
// pas trois anchois sur une pizza.
const MIN_SHARE = 0.5

// Quels besoins une portion de recette couvre-t-elle ? `rows` : ses ingrédients.
// Dans le doute (aliments non classés, plat tout prêt), pas « végétarien ».
export function recipeNeeds(rows, inflammationCtx) {
  const usable = (rows || []).filter(r => Number(r.qty_g) > 0)
  const out = new Set()
  if (!usable.length) return out
  const sum = sumInflammation(usable, inflammationCtx)
  const share = (...keys) => keys.reduce((s, k) => s + (sum.groups[k]?.portions || 0), 0)
  const readyMeal = READY_MEAL_GROUPS.some(k => sum.groups[k])
  // Noms compris dans les recettes imbriquées (`foods`, `unknown`).
  const names = [...usable.map(r => r.food_name), ...sum.foods.map(f => f.name), ...sum.unknown]
  const flesh = FLESH_GROUPS.some(k => sum.groups[k]) || names.some(hasFleshName)
  const unsure = sum.incomplete || (readyMeal && !usable.every(r => !isReadyMeal(r) || VEGGIE_DISH_RE.test(normalize(r.food_name))))
  if (!flesh && !unsure) out.add('vegetarien')
  if (share('poisson_gras') >= MIN_SHARE) out.add('poisson_gras')
  if (share('poissons_maigres') >= MIN_SHARE) out.add('poisson_maigre')
  if (share('volaille') >= MIN_SHARE) out.add('volaille')
  if (share('legumineuses', 'soja') >= MIN_SHARE) out.add('legumineuses')
  if (share('oeufs') >= MIN_SHARE && !flesh) out.add('oeufs')
  return out

  function isReadyMeal(row) {
    const s = sumInflammation([row], inflammationCtx)
    return READY_MEAL_GROUPS.some(k => s.groups[k])
  }
}

// Un favori ajouté un jour végétarien.
export function isMeatlessFood(food) {
  const group = memoFoodInflammation(food)?.group?.key
  return !FLESH_GROUPS.includes(group) && !hasFleshName(food?.alim_nom || food?.food_name)
}

// ── Pour le solveur ─────────────────────────────────────────────────────────
//   dayThemes : clé de thème par jour (themesForPlan) ;
//   needsOf(id) → Set renvoyé par recipeNeeds. null = pas de semaine type.
export function createThemeGuard(dayThemes, needsOf) {
  if (!dayThemes?.some(k => themeOf(k).needs.length)) return null
  return {
    themeAt: (d) => themeOf(dayThemes[d]),
    ok: (id, need) => !!needsOf(id)?.has(need),
  }
}
