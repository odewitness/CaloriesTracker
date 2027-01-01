// ─────────────────────────────────────────────────────────────────────────────
// mealPlanner — solveur PUR (aucune dépendance React / Supabase) du chantier
// « Planificateur automatique de repas de la semaine ».
// Voir docs/planificateur-repas.md (cadrage, décisions, paliers).
//
// PALIER 1 : macros seulement (kcal / protéines / glucides / lipides + fibres
// en cible molle), portions = celles renseignées dans la recette (pas de
// scaling libre du grammage), aliments « en + » piochés dans les favoris.
//
// Entrée principale : buildMealPlan(params) → { days, weekTotals, weekScore,
// picks }. Le module ne parle qu'en objets simples : les hooks branchent les
// données (useRecipes, useMealTemplates, useFavorites, computeMealTargets) et
// l'UI consomme le plan.
// ─────────────────────────────────────────────────────────────────────────────

import { filterBySeasons } from './seasons'
import { isMeatlessFood } from './weekThemes'
import { distinctItems, extraCost, purchaseCost } from './sharedIngredients'
import {
  getCategoryLabel, getPortion, rawValue, getNutrientGaps, getGapAmount, gapCoverage, CLAIM_MICRO_FIELDS,
} from './ciqualExplorer'

// Macros suivies par le solveur. `key` = clé dans l'objet macros interne,
// `target` = clé correspondante dans computeMealTargets() (null = pas de cible
// par repas → traité en cible molle au niveau jour / semaine).
export const PLAN_MACROS = [
  { key: 'kcal', label: 'Calories', targetKey: 'kcal', weight: 1.0 },
  { key: 'prot', label: 'Protéines', targetKey: 'prot', weight: 1.6 },
  { key: 'gluc', label: 'Glucides', targetKey: 'gluc', weight: 0.7 },
  { key: 'lip', label: 'Lipides', targetKey: 'lip', weight: 0.8 },
  { key: 'fibres', label: 'Fibres', targetKey: null, weight: 0.5 },
]

// Poids relatif d'un slot dans son repas, par catégorie de recette — sert
// uniquement à répartir la cible du repas entre ses briques pour NOTER les
// candidats (un dessert vise ~1/4 des calories d'un plat, etc.). Normalisé par
// repas dans splitMealTarget(). Valeur par défaut 0.5 pour toute catégorie non
// listée.
export const SLOT_WEIGHT_BY_CATEGORY = {
  'Petit-déjeuner': 1.0,
  'Collation': 1.0,
  'Plat': 1.0,
  'Accompagnement': 0.4,
  'Boisson': 0.15,
  'Dessert': 0.3,
  'Pain / pâtes': 0.35,
}

// Seuil de résidu calorique d'un repas en deçà duquel on ne cherche pas
// d'aliment « en + » (les recettes suffisent).
const MIN_RESIDUAL_KCAL = 60
// Nombre max d'aliments « en + » ajoutés à un repas.
const MAX_ADDONS_PER_MEAL = 2
// Avec des critères santé, chaque ajout est plafonné : il en faut parfois plus.
const MAX_ADDONS_PER_MEAL_HEALTH = 3
// Plafond de grammage d'un aliment « en + » (repris de ciqualExplorer).
const MAX_ADDON_G = 200
// Itérations de recherche locale (passes aléatoires, après le balayage glouton).
const LOCAL_SEARCH_ROUNDS = 90
// Sans aliments « en + » à recalculer, un essai coûte dix fois moins : on en fait
// plus, utile quand les critères santé ne laissent que peu de bonnes combinaisons.
const LOCAL_SEARCH_ROUNDS_RECIPES_ONLY = 400
// Balayage glouton : nb max d'alternatives (les mieux notées) essayées par
// position de pool avant les passes aléatoires.
const SWEEP_MAX_ALTS = 6

// ── Dépassement des cibles ─────────────────────────────────────────────────
// Le solveur ne sait qu'AJOUTER des aliments « en + », jamais retirer : si les
// recettes seules dépassent déjà la cible, rien ne corrige. Pour éviter les
// plans qui débordent, on pénalise le dépassement PLUS FORT que le déficit
// (asymétrie), surtout sur les calories. Appliqué au niveau jour + semaine.
const OVERSHOOT_KCAL_WEIGHT = 1.5
const OVERSHOOT_MACRO_WEIGHT = 0.6

function overshootPenalty(total, target, { kcalWeight = OVERSHOOT_KCAL_WEIGHT, macroWeight = OVERSHOOT_MACRO_WEIGHT } = {}) {
  let p = 0
  if (target.kcal > 0 && total.kcal > target.kcal) {
    p += kcalWeight * (total.kcal - target.kcal) / target.kcal
  }
  for (const k of ['prot', 'gluc', 'lip']) {
    if (target[k] > 0 && total[k] > target[k]) {
      p += macroWeight * (total[k] - target[k]) / target[k]
    }
  }
  return p
}

// ── Repas trop légers ──────────────────────────────────────────────────────
// La distance macro seule laissait des repas à 60 % de leurs calories : servir
// davantage éloignait un peu plus les protéines de leur cible, donc le solveur ne
// servait pas davantage. Sous 95 % des calories, le manque pèse donc en plus.
const SHORTFALL_FLOOR = 0.95
const SHORTFALL_WEIGHT = 4

function mealDistance(total, target) {
  const short = target.kcal > 0 ? Math.max(0, SHORTFALL_FLOOR - total.kcal / target.kcal) : 0
  return macroDistance(total, target) + SHORTFALL_WEIGHT * short
}

// Rattrapage sur la journée : jusqu'où un repas peut dépasser sa propre cible
// quand un autre reste trop léger.
const DAY_CATCHUP_MEAL_CEILING = 1.3

// ── Précision macros (réglage utilisateur) ─────────────────────────────────
// « Stricte » colle fort aux cibles (quitte à écarter des recettes qui ne
// rentrent pas bien) ; « Souple » tolère davantage d'écart pour élargir encore
// le vivier réellement exploitable — moins de pénalité de dépassement, plafond
// de portion plus haut, tirage des candidats moins concentré sur les mieux
// notés. Réglage utilisateur : `config.macroStrictness` (UI : Options avancées
// > Précision macros), passé en `options.strictness` à buildMealPlan.
export const MACRO_STRICTNESS_LEVELS = ['strict', 'normal', 'loose']
export const MACRO_STRICTNESS_LABELS = { strict: 'Stricte', normal: 'Équilibrée', loose: 'Souple' }
const STRICTNESS_PRESETS = {
  strict: { overshootScale: 1.3, kcalCeiling: 1.05, pickPower: 1.5 },
  normal: { overshootScale: 1.0, kcalCeiling: 1.10, pickPower: 1.0 },
  loose: { overshootScale: 0.45, kcalCeiling: 1.30, pickPower: 0.4 },
}
function resolveStrictness(key) {
  return STRICTNESS_PRESETS[key] || STRICTNESS_PRESETS.normal
}

// ── Ajustement de portion (PALIER 2, étendu) ───────────────────────────────
// Le solveur peut ajuster la portion des briques éligibles d'un repas, à la
// hausse OU à la baisse : une demi-part, puis par quart de part au-dessus d'une
// part (jamais un grammage libre continu). Le quart compte avec les critères
// santé, où une part et demie dépasse souvent le plafond. Sert à
// la fois à resserrer un repas sur ses cibles ET à élargir le vivier réellement
// exploitable : une recette trop calorique ou trop légère pour tenir dans un
// repas telle quelle peut désormais y matcher via une demi ou une double part,
// au lieu d'être quasi jamais retenue.
const PORTION_SCALE_OPTIONS = [0.5, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3]
// Catégories dont une brique peut être ajustée (pas un Accompagnement / Dessert
// / Boisson : resservir la moitié ou le double de la garniture ou du dessert
// n'a pas de sens).
const PORTION_SCALE_CATEGORIES = new Set(['Plat', 'Petit-déjeuner', 'Collation'])
// On n'ajuste pas à la hausse si le repas dépasse alors ce multiple de sa
// cible kcal.
const PORTION_SCALE_KCAL_CEILING = 1.10
// Recherche locale : un repas privé d'un de ses éléments (aucun dessert ne passe
// avec ce plat), ou servi avec une recette de plus que prévu.
const SKIPPED_SLOT_PENALTY = 0.6
// Journée sous la zone de charge glycémique choisie : trop peu de glucides.
const GL_ZONE_WEIGHT = 2
const OUTSIDE_POOL_PENALTY = 0.15

// Critères santé : portions entre lesquelles la recette les respecte encore
// (voir checkHealth dans plannerHealth.js). null = pas de limite.
function scaleAllowed(limits, scale) {
  return !limits || (scale >= limits.minScale && scale <= limits.maxScale)
}

// Meilleur multiple de portion (1× ou une option de PORTION_SCALE_OPTIONS) pour
// UNE brique face à une cible donnée — 1× reste la référence si rien de mieux.
// Sert au choix des candidats (élargit ce qui peut « matcher ») ET à l'ajustement
// par repas dans build().
function bestPortionScale(unitMacros, target, { kcalCeiling = PORTION_SCALE_KCAL_CEILING, limits = null } = {}) {
  let best = { scale: 1, macros: unitMacros, dist: mealDistance(unitMacros, target) }
  for (const scale of PORTION_SCALE_OPTIONS) {
    if (!scaleAllowed(limits, scale)) continue
    if (target.kcal > 0 && (unitMacros.kcal || 0) * scale > target.kcal * kcalCeiling) continue
    const macros = scaleMacros(unitMacros, scale)
    const dist = mealDistance(macros, target)
    if (dist < best.dist - 1e-6) best = { scale, macros, dist }
  }
  return best
}
// Poids de la pénalité « portions gâchées » (recherche locale, niveau semaine) :
// privilégie les plans où le nombre total de portions d'une recette tombe sur un
// multiple propre de son rendement (moins de restes / de facteurs bâtards).
const LEFTOVER_PORTION_WEIGHT = 0.12

// ── Variété d'un plan à l'autre ─────────────────────────────────────────────
// La recherche locale finit toujours sur les quelques recettes qui collent le
// mieux aux cibles : sur 250 plats possibles, une quinzaine revenaient sans
// cesse. Chaque tirage ne cherche donc que dans une partie du vivier, prise au
// hasard, sans les recettes des derniers plans générés (`recentIds`).
const VARIETY_SHARE = 0.5
// En dessous, on garde tout : trop peu de choix pour en écarter.
const VARIETY_MIN_CANDIDATES = 12

// Une recette et sa copie « (CG basse) » sont le même plat : pas les deux dans un
// plan, ni l'une juste après l'autre.
export function dishKey(nom) {
  return (nom || '').replace(/\s*\(CG basse\)\s*$/i, '').trim().toLowerCase()
}

// Variantes d'un même plat (« Chaï pudding (overnight) », « Chaï pudding, coque au
// chocolat ») : presque les mêmes ingrédients, donc elles gagneraient toujours avec
// l'option « réutiliser les mêmes ingrédients », qui cherche des plats différents.
function dishFamily(nom) {
  return dishKey(nom).split(/[,(]/)[0].trim() || dishKey(nom)
}

// Candidats d'un tirage. `recentDishes` : plats récents, du plus récent au plus
// ancien. Les plus anciens reviennent d'abord s'il ne reste pas assez de choix.
export function varietyPool(vivier, { recentDishes = [], wanted = 1, rng, min = Math.max(VARIETY_MIN_CANDIDATES, wanted * 4) }) {
  if (vivier.length <= min) return vivier
  const rank = new Map(recentDishes.map((k, i) => [k, i]))
  const fresh = vivier.filter(c => !rank.has(dishKey(c.nom)))
  const recent = vivier.filter(c => rank.has(dishKey(c.nom)))
    .sort((a, b) => rank.get(dishKey(b.nom)) - rank.get(dishKey(a.nom)))
  const size = Math.max(min, Math.ceil(fresh.length * VARIETY_SHARE))
  if (fresh.length < size) return [...fresh, ...recent.slice(0, size - fresh.length)]
  const shuffled = fresh.map(c => [rng(), c]).sort((a, b) => a[0] - b[0])
  return shuffled.slice(0, size).map(x => x[1])
}

// ── Réutiliser les mêmes ingrédients (option) ──────────────────────────────
// Ce que coûte, dans la note du plan, un produit frais de plus à acheter (voir
// sharedIngredients.js ; un produit qui se garde compte moins). Face à une note
// de repas de l'ordre de 0,5 à 1 : assez pour grouper les achats, pas pour
// laisser filer les calories.
const SHARING_WEIGHT = 0.5
// Recherche : nb d'alternatives essayées par position, parmi les meilleures sur
// les macros ET les achats, et nb de balayages.
const SHARING_SWEEP_ALTS = 12
const SHARING_SWEEPS = 2
const SHARING_RANDOM_ALTS = 30

// ── RNG déterministe (mulberry32) ───────────────────────────────────────────
// Un même `seed` reproduit le même plan → le bouton « régénérer » change juste
// de seed, et « verrouiller + régénérer » garde les parties verrouillées avec
// un nouveau seed pour le reste.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1
  return function rng() {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pickWeighted(items, weightOf, rng) {
  const weights = items.map(weightOf)
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0)
  if (total <= 0) return items[Math.floor(rng() * items.length)] || null
  let r = rng() * total
  for (let i = 0; i < items.length; i++) {
    r -= Math.max(0, weights[i])
    if (r <= 0) return items[i]
  }
  return items[items.length - 1]
}

// ── Profil macro d'une portion ─────────────────────────────────────────────

const EMPTY_MACROS = { kcal: 0, prot: 0, gluc: 0, lip: 0, fibres: 0 }

function addMacros(a, b) {
  return {
    kcal: a.kcal + b.kcal,
    prot: a.prot + b.prot,
    gluc: a.gluc + b.gluc,
    lip: a.lip + b.lip,
    fibres: a.fibres + b.fibres,
  }
}

// Multiplie un profil macro par un scalaire (ex. 2 portions d'une brique).
// Exporté : le hook s'en sert pour le réglage manuel 1 / 2 portions dans l'aperçu.
export function scaleMacros(m, k) {
  return {
    kcal: (m.kcal || 0) * k,
    prot: (m.prot || 0) * k,
    gluc: (m.gluc || 0) * k,
    lip: (m.lip || 0) * k,
    fibres: (m.fibres || 0) * k,
  }
}

// Poids d'UNE portion d'une recette : poids cuit si renseigné, sinon poids cru,
// divisé par le nombre de portions. 0 → recette non dimensionnable (exclue du
// vivier, voir buildVivier).
function recipePortionWeightG(recette) {
  const ref = recette.poids_cuit_g || recette.poids_cru_g || 0
  const parts = recette.portions || 1
  if (ref > 0 && parts > 0) return ref / parts
  return 0
}

// Macros d'UNE portion de recette (valeurs /100 g × poids de portion).
export function recipePortionMacros(recette) {
  const g = recipePortionWeightG(recette)
  if (g <= 0) return null
  const f = g / 100
  return {
    kcal: (recette.energie_kcal || 0) * f,
    prot: (recette.proteines || 0) * f,
    gluc: (recette.glucides || 0) * f,
    lip: (recette.lipides || 0) * f,
    fibres: (recette.fibres || 0) * f,
    _portionG: g,
  }
}

// Macros d'UNE part de repas type : somme des items (déjà en valeurs absolues)
// divisée par nb_portions.
export function templateServingMacros(repasType) {
  const items = repasType.items || []
  if (!items.length) return null
  const parts = repasType.nb_portions || 1
  const sum = items.reduce((acc, it) => addMacros(acc, {
    kcal: it.energie_kcal || 0,
    prot: it.proteines || 0,
    gluc: it.glucides || 0,
    lip: it.lipides || 0,
    fibres: it.fibres || 0,
  }), { ...EMPTY_MACROS })
  const f = parts > 0 ? 1 / parts : 1
  return {
    kcal: sum.kcal * f, prot: sum.prot * f, gluc: sum.gluc * f,
    lip: sum.lip * f, fibres: sum.fibres * f,
  }
}

// ── Cibles ─────────────────────────────────────────────────────────────────

// Cible d'un repas, complétée en fibres (computeMealTargets ne donne pas les
// fibres) au prorata de la part calorique du repas dans la journée.
function mealTargetWithFibres(mealTargets, meal, goalFibres) {
  const t = mealTargets?.[meal] || { kcal: 0, prot: 0, gluc: 0, lip: 0 }
  const totalKcal = Object.values(mealTargets || {}).reduce((s, m) => s + (m?.kcal || 0), 0) || 1
  const fibShare = goalFibres > 0 ? goalFibres * ((t.kcal || 0) / totalKcal) : 0
  return { kcal: t.kcal || 0, prot: t.prot || 0, gluc: t.gluc || 0, lip: t.lip || 0, fibres: fibShare }
}

// Répartit la cible d'un repas entre ses slots, au prorata des poids de
// catégorie (SLOT_WEIGHT_BY_CATEGORY) normalisés. Sert à noter les candidats
// d'un slot ; l'évaluation finale se fait sur le repas entier.
function splitMealTarget(mealTarget, slots) {
  const weights = slots.map(s => s.type === 'repas_type' ? 1 : (SLOT_WEIGHT_BY_CATEGORY[s.categorie] ?? 0.5))
  const sum = weights.reduce((a, b) => a + b, 0) || 1
  return slots.map((_, i) => {
    const w = weights[i] / sum
    return {
      kcal: mealTarget.kcal * w, prot: mealTarget.prot * w,
      gluc: mealTarget.gluc * w, lip: mealTarget.lip * w, fibres: mealTarget.fibres * w,
    }
  })
}

// ── Score ──────────────────────────────────────────────────────────────────

// Distance pondérée d'un total macro à sa cible : Σ w·|total−cible|/cible.
// Les fibres et toute cible ≤ 0 sont ignorées pour cette échelle.
export function macroDistance(total, target) {
  let d = 0
  for (const m of PLAN_MACROS) {
    const cible = target[m.key]
    if (!cible || cible <= 0) continue
    d += m.weight * Math.abs((total[m.key] || 0) - cible) / cible
  }
  return d
}

// Niveau d'écart pour le feu tricolore, sur une macro donnée.
//   'ok'   écart relatif < 8 %
//   'warn' écart relatif < 18 %
//   'off'  au-delà
export function deviationLevel(value, target) {
  if (!target || target <= 0) return 'ok'
  const rel = Math.abs(value - target) / target
  if (rel < 0.08) return 'ok'
  if (rel < 0.18) return 'warn'
  return 'off'
}

// Somme des macros d'une liste d'items { macros }.
export function sumItemMacros(items) {
  return (items || []).reduce((acc, it) => addMacros(acc, it.macros || EMPTY_MACROS), { ...EMPTY_MACROS })
}

// Recalcule totals + scores (repas / jour / semaine) d'un plan dont les items
// ont été édités à la main (swap / retrait de brique). Les cibles ne changent
// pas.
export function recomputePlanAggregates(plan) {
  const days = plan.days.map(day => {
    const meals = day.meals.map(m => {
      const totals = sumItemMacros(m.items)
      return { ...m, totals, score: macroDistance(totals, m.target) + (totals.kcal > m.target.kcal * 1.12 ? 0.5 : 0) }
    })
    const totals = meals.reduce((acc, m) => addMacros(acc, m.totals), { ...EMPTY_MACROS })
    return { ...day, meals, totals, score: meals.reduce((s, m) => s + m.score, 0) }
  })
  const weekTotals = days.reduce((acc, d) => addMacros(acc, d.totals), { ...EMPTY_MACROS })
  return { ...plan, days, weekTotals, weekScore: days.reduce((s, d) => s + d.score, 0) }
}

// ── Vivier ─────────────────────────────────────────────────────────────────

function matchesSeason(entity, season, mode) {
  if (!season || mode !== 'filter') return true
  return filterBySeasons([entity], [season]).length > 0
}

function seasonBonus(entity, season) {
  if (!season) return 0
  return (entity.saisons || []).includes(season) ? 0.15 : 0
}

// Clé de regroupement d'un slot = sa catégorie : les slots de même catégorie
// (« Plat » au déjeuner et au dîner) partagent UN vivier et UN pool de recettes
// tirées sur la période (pas N + N).
export function slotGroupKey(slot) {
  return slot.categorie
}

function repasTypeCandidates(repasTypes, categorie, season, seasonMode) {
  return (repasTypes || [])
    .filter(rt => (rt.categories || []).includes(categorie))
    .filter(rt => matchesSeason(rt, season, seasonMode))
    .map(rt => ({ kind: 'repas_type', id: rt.id, nom: rt.nom, entity: rt, macros: templateServingMacros(rt) }))
    .filter(c => c.macros && c.macros.kcal > 0)
}

// Temps de cuisine d'une recette = préparation + cuisson (le repos est passif,
// exclu). null / 0 des deux côtés → temps inconnu, la recette passe le filtre.
export function recipeCookMinutes(recette) {
  return (recette.temps_preparation_min || 0) + (recette.temps_cuisson_min || 0)
}

function recetteCandidates(recettes, categorie, season, seasonMode, maxCookMinutes) {
  return (recettes || [])
    .filter(r => (r.categories || []).includes(categorie))
    .filter(r => (r.energie_kcal || 0) > 0)
    .filter(r => recipePortionWeightG(r) > 0)
    .filter(r => matchesSeason(r, season, seasonMode))
    .filter(r => {
      if (!maxCookMinutes) return true
      const t = recipeCookMinutes(r)
      return t === 0 || t <= maxCookMinutes
    })
    .map(r => ({ kind: 'recette', id: r.id, nom: r.nom, entity: r, macros: recipePortionMacros(r) }))
    .filter(c => c.macros)
}

// Candidats d'une catégorie : recettes de cette catégorie (+ repas types de la
// même catégorie si `includeRepasTypes`), avec valeurs nutritionnelles
// exploitables et portion dimensionnable. Exporté : réutilisé par
// useMealPlanner pour proposer un remplacement de brique dans l'aperçu.
// `bannedIds` : recettes / repas types interdits par l'utilisatrice — jamais dans
// le vivier (ni proposées en remplacement dans l'aperçu).
// `healthGuard` (createHealthGuard, plannerHealth.js) : écarte ce qui ne passe pas
// les critères santé ; null = aucun critère.
export function buildVivier(categorie, { recettes, repasTypes, season, seasonMode, includeRepasTypes = true, maxCookMinutes = null, bannedIds = null, healthGuard = null }) {
  const recs = recetteCandidates(recettes, categorie, season, seasonMode, maxCookMinutes)
  const all = includeRepasTypes
    ? [...recs, ...repasTypeCandidates(repasTypes, categorie, season, seasonMode)]
    : recs
  const banned = new Set(bannedIds || [])
  const allowed = all.filter(c => !banned.has(c.id))
  if (!healthGuard) return allowed
  return allowed
    .map(c => ({ ...c, limits: healthGuard.check(c.id, categorie) }))
    .filter(c => c.limits.ok)
}

// Candidat construit à partir d'un id de recette / repas type — sert aux
// recettes ÉPINGLÉES (slot.pinnedIds) : une recette imposée doit entrer dans le
// pool même si elle est écartée du vivier par le filtre saison strict ou le
// filtre temps de cuisine (choix explicite de l'utilisatrice → il l'emporte).
function candidateFromId(id, { recettes = [], repasTypes = [] }) {
  const r = recettes.find(x => x.id === id)
  if (r) {
    const macros = recipePortionMacros(r)
    if (macros) return { kind: 'recette', id: r.id, nom: r.nom, entity: r, macros }
  }
  const t = repasTypes.find(x => x.id === id)
  if (t) {
    const macros = templateServingMacros(t)
    if (macros && macros.kcal > 0) return { kind: 'repas_type', id: t.id, nom: t.nom, entity: t, macros }
  }
  return null
}

function averageTargets(list) {
  const n = list.length || 1
  const acc = { ...EMPTY_MACROS }
  for (const t of list) for (const k of Object.keys(acc)) acc[k] += (t[k] || 0)
  for (const k of Object.keys(acc)) acc[k] /= n
  return acc
}

// ── Aliments « en + » (favoris) ────────────────────────────────────────────

// Lignes de `favoris` → objets « aliment » exploitables par rawValue /
// getPortion / scaleFood. On écarte les recettes mises en favori (source
// 'recette' : pas un ingrédient à mettre en liste de courses), et on garantit
// un `alim_nom` non vide (sinon scaleFood produirait un item sans nom →
// insertion `journal` / `liste_courses_items` en échec).
export function favoriteFoods(favorites) {
  return (favorites || [])
    .filter(f => f && f.food_source !== 'recette')
    .map(f => {
      const d = f.food_data || {}
      return { ...d, alim_nom: d.alim_nom || d.food_name || f.food_name || d.nom || null }
    })
    .filter(d => d.alim_nom && (d.energie_kcal || 0) > 0)
}

// Comble le résidu macro d'un repas avec 0 à MAX_ADDONS_PER_MEAL favoris.
// Heuristique : à chaque tour, on vise la macro dont le déficit RELATIF est le
// plus fort (protéines pondérées plus haut via PLAN_MACROS), on prend le
// favori le plus dense sur cette macro, et on le dimensionne pour combler ce
// déficit sans dépasser le résidu calorique ni MAX_ADDON_G.
//
// `excludeKeys` : foodKey des favoris déjà utilisés ailleurs dans la journée —
// évités en priorité (repli sur la liste complète si ça ne laisse rien).
//
// `healthGuard` + `recipeItems` (recettes déjà posées dans ce repas) : avec des
// critères santé, un favori n'est ajouté que dans la limite de ce qu'il reste.
function fillWithAddons(residual, target, foods, rng, excludeKeys = new Set(), healthGuard = null, recipeItems = []) {
  const addons = []
  let res = { ...residual }
  const used = new Set()
  const preferFoods = excludeKeys.size
    ? foods.filter(f => !excludeKeys.has(foodFacts(f).key))
    : foods
  const pool = preferFoods.length ? preferFoods : foods

  const maxAddons = healthGuard ? MAX_ADDONS_PER_MEAL_HEALTH : MAX_ADDONS_PER_MEAL
  // Macros qu'aucun favori ne peut combler ici sans sortir des critères.
  const blocked = new Set()
  // Sans critères santé, seul un manque de calories (pas de protéines, etc.)
  // déclenche un ajout : comportement d'origine, gardé pour ne pas changer les
  // plans habituels. Avec des critères, les recettes ne suffisent plus.
  const targetsMacros = !!healthGuard
  const maxSteps = healthGuard ? maxAddons + PLAN_MACROS.length : maxAddons
  for (let step = 0; addons.length < maxAddons && step < maxSteps; step++) {
    if (res.kcal < MIN_RESIDUAL_KCAL) break
    const loads = healthGuard ? healthGuard.mealLoads([...recipeItems, ...addons]) : null
    const capG = (f) => (healthGuard ? healthGuard.addonCapG(f, loads) : Infinity)

    // Macro motrice = plus gros déficit relatif parmi celles avec une cible.
    let driver = null
    let driverScore = 0
    for (const m of PLAN_MACROS) {
      if (m.key === 'kcal' || blocked.has(m.key)) continue
      const cible = target[m.key]
      if (!cible || cible <= 0 || res[m.key] <= 0) continue
      const s = m.weight * (res[m.key] / cible)
      if (s > driverScore) { driverScore = s; driver = m.key }
    }
    if (!driver) driver = 'kcal'

    const field = FIELD_BY_MACRO[driver]
    // Les 4 mieux classés. `rank` : densité ; avec des critères santé, ce que le
    // favori apporte vraiment dans la limite permise (très dense mais plafonné à
    // 5 g = inutile).
    const ranked = []
    for (const f of pool) {
      const facts = foodFacts(f)
      if (used.has(facts.key)) continue
      const per100 = driver === 'kcal' ? (f.energie_kcal || 0) : targetsMacros ? facts[field] : 0
      if (!(per100 > 0)) continue
      let rank = per100
      if (healthGuard) {
        const cap = Math.min(capG(f), MAX_ADDON_G, facts.portionG)
        if (cap < 5) continue
        rank = (per100 * cap) / 100
      }
      let i = ranked.length
      while (i > 0 && ranked[i - 1].rank < rank) i--
      if (i < 4) { ranked.splice(i, 0, { f, per100, rank }); ranked.length = Math.min(ranked.length, 4) }
    }
    if (healthGuard && driver !== 'kcal' && !(ranked[0]?.rank > 0.05 * target[driver])) { blocked.add(driver); continue }
    if (!ranked.length) break

    // Un peu de variété : on pioche parmi les 4 mieux classés.
    const pick = pickWeighted(ranked, x => x.rank, rng)
    const food = pick.f
    const kcalPer100 = food.energie_kcal || 0
    if (kcalPer100 <= 0) { used.add(foodKey(food)); continue }

    // Grammage : min(ce qu'il faut pour la macro motrice, ce qui tient dans le
    // résidu kcal, plafond réaliste, portion habituelle × 2).
    const gForDriver = driver === 'kcal'
      ? (res.kcal / kcalPer100) * 100
      : (res[driver] / pick.per100) * 100
    const gForKcal = (res.kcal / kcalPer100) * 100
    // Avec des critères santé, une seule portion : ce sont surtout des aliments
    // gras ou protéinés qui restent permis, à ne pas servir en double.
    const gPortionCap = foodFacts(food).portionG * (healthGuard ? 1 : 2)
    const gHealthCap = capG(food)
    let g = Math.min(gForDriver, gForKcal, MAX_ADDON_G, gPortionCap)
    g = Math.min(Math.round(g / 5) * 5, Math.floor(gHealthCap / 5) * 5)
    if (g < 5) { used.add(foodKey(food)); continue }

    const f = g / 100
    const macros = {
      kcal: kcalPer100 * f,
      prot: (rawValue(food, 'proteines') ?? food.proteines ?? 0) * f,
      gluc: (rawValue(food, 'glucides') ?? food.glucides ?? 0) * f,
      lip: (rawValue(food, 'lipides') ?? food.lipides ?? 0) * f,
      fibres: (rawValue(food, 'fibres') ?? food.fibres ?? 0) * f,
    }
    addons.push({ kind: 'ajout', food, nom: food.alim_nom || food.food_name, qty_g: g, macros })
    used.add(foodKey(food))
    res = {
      kcal: res.kcal - macros.kcal,
      prot: res.prot - macros.prot,
      gluc: res.gluc - macros.gluc,
      lip: res.lip - macros.lip,
      fibres: res.fibres - macros.fibres,
    }
  }
  return addons
}

const FIELD_BY_MACRO = { prot: 'proteines', gluc: 'glucides', lip: 'lipides', fibres: 'fibres', kcal: 'energie_kcal' }

export function foodKey(f) {
  return `${f._source || f.food_source || 'ciqual'}:${f.alim_code || f.id || f.food_ref_id || f.alim_nom || f.food_name}`
}

// Ce qu'on relit de chaque favori des milliers de fois par génération.
const MEAT_FISH_LABEL = getCategoryLabel('viandes, oeufs, poissons')
const factsCache = new WeakMap()
function foodFacts(food) {
  let facts = factsCache.get(food)
  if (!facts) {
    facts = {
      key: foodKey(food), portionG: getPortion(food).g,
      savoury: getCategoryLabel(food.categorie) === MEAT_FISH_LABEL && !/\b(oe|œ)ufs?\b/i.test(food.alim_nom || ''),
    }
    for (const k of ['proteines', 'glucides', 'lipides', 'fibres']) facts[k] = food[k] ?? 0
    factsCache.set(food, facts)
  }
  return facts
}

// ── Manques vitamines / minéraux (favoris) ─────────────────────────────────
// PALIER 2. Après avoir posé recettes + aliments « en + » macro, on regarde
// les manques du JOUR en vitamines / minéraux (mêmes VNR que l'Explorer, via
// getNutrientGaps) et on ajoute 0 à MAX_MICRO_ADDONS_PER_DAY favoris riches
// dans ces nutriments — dans la limite des calories qu'il reste à la journée.
// Pas d'optimisation globale : c'est une passe locale, jour par jour.
const MAX_MICRO_ADDONS_PER_DAY = 2
export const MICRO_COLUMN_KEYS = [...new Set(CLAIM_MICRO_FIELDS.flatMap(f => f.sumKeys || [f.key]))]
const MICRO_FIELD_KEYS = new Set(CLAIM_MICRO_FIELDS.map(f => f.key))

// Ajoute à `acc` (indexé par clé de colonne brute, valeurs ABSOLUES) les
// vitamines / minéraux apportés par un item de repas du plan.
export function addMicroContribution(acc, item, { recettesById, templatesById }) {
  if (item.kind === 'ajout') {
    const f = (item.qty_g || 0) / 100
    const src = item.food || {}
    for (const k of MICRO_COLUMN_KEYS) {
      const v = src[k]
      if (v != null) acc[k] = (acc[k] || 0) + Number(v) * f
    }
  } else if (item.kind === 'recette') {
    const rec = recettesById[item.id]
    if (!rec) return
    const f = ((item.portionG || 0) / 100) * (item.portions || 1) // colonnes recette = /100 g
    for (const k of MICRO_COLUMN_KEYS) {
      const v = rec[k]
      if (v != null) acc[k] = (acc[k] || 0) + Number(v) * f
    }
  } else if (item.kind === 'repas_type') {
    const tpl = templatesById[item.id]
    if (!tpl) return
    const parts = tpl.nb_portions || 1
    const f = (parts > 0 ? 1 / parts : 1) * (item.portions || 1) // items du repas type = valeurs absolues
    for (const tit of (tpl.items || [])) {
      for (const k of MICRO_COLUMN_KEYS) {
        const v = tit[k]
        if (v != null) acc[k] = (acc[k] || 0) + Number(v) * f
      }
    }
  }
}

// Répartit 0..MAX_MICRO_ADDONS_PER_DAY favoris sur les repas non verrouillés du
// jour pour combler les manques micro. Mute `usedAddonKeys` et les `items` /
// `totals` / `score` des repas hôtes. Retourne les items ajoutés.
export function fillDayMicros(dayMicros, hostMeals, foods, settings, rng, usedAddonKeys, remainKcal, healthGuard = null) {
  const out = []
  let budget = remainKcal
  if (!hostMeals.length || budget <= MIN_RESIDUAL_KCAL || !foods.length) return out
  const micros = { ...dayMicros }

  for (let step = 0; step < MAX_MICRO_ADDONS_PER_DAY; step++) {
    if (budget <= MIN_RESIDUAL_KCAL) break
    const gaps = getNutrientGaps(micros, settings, 40).filter(g => MICRO_FIELD_KEYS.has(g.field.key))
    if (!gaps.length) break
    // Repas hôte = celui qui a le plus de marge calorique (on répartit).
    const host = hostMeals.slice().sort((a, b) =>
      (b.target.kcal - b.totals.kcal) - (a.target.kcal - a.totals.kcal))[0]
    const loads = healthGuard ? healthGuard.mealLoads(host.items) : null
    const capG = (f) => (healthGuard ? Math.floor(healthGuard.addonCapG(f, loads) / 5) * 5 : Infinity)

    let placed = false
    for (const g of gaps) {
      const missing = getGapAmount(micros, settings, g.field)
      if (!missing || missing <= 0) continue
      const ranked = foods
        .filter(food => !usedAddonKeys.has(foodFacts(food).key) && capG(food) >= 5)
        .map(food => ({ food, cov: gapCoverage(food, [{ field: g.field, missing }], budget) }))
        .filter(x => x.cov && x.cov.pct > 0 && x.cov.grams >= 5)
        .sort((a, b) => b.cov.pct - a.cov.pct)
      if (!ranked.length) continue

      const pick = pickWeighted(ranked.slice(0, 4), x => x.cov.pct, rng)
      if (!pick) continue
      const food = pick.food
      const gq = Math.min(capG(food), Math.max(5, Math.round(pick.cov.grams / 5) * 5))
      const factor = gq / 100
      const macros = {
        kcal: (food.energie_kcal || 0) * factor,
        prot: (food.proteines || 0) * factor,
        gluc: (food.glucides || 0) * factor,
        lip: (food.lipides || 0) * factor,
        fibres: (food.fibres || 0) * factor,
      }
      const item = {
        kind: 'ajout', food, nom: food.alim_nom || food.food_name,
        qty_g: gq, macros, micro: g.field.label,
      }
      host.items.push(item)
      host.totals = addMacros(host.totals, macros)
      host.score = macroDistance(host.totals, host.target) + (host.totals.kcal > host.target.kcal * 1.12 ? 0.5 : 0)
      usedAddonKeys.add(foodKey(food))
      budget = Math.max(0, budget - macros.kcal)
      for (const k of MICRO_COLUMN_KEYS) {
        const v = food[k]
        if (v != null) micros[k] = (micros[k] || 0) + Number(v) * factor
      }
      out.push(item)
      placed = true
      break
    }
    if (!placed) break
  }
  return out
}

// Pénalité « portions gâchées » sur tout le plan : pour chaque recette / repas
// type, on somme les portions consommées et on regarde de combien il faudrait
// arrondir au multiple supérieur de son rendement (recette pour 4 utilisée 5
// fois → 3 portions cuisinées en trop → 3/4 de fournée gâchée). Poussée dans le
// score de la recherche locale pour préférer les combinaisons « propres ».
function leftoverPortionPenalty(dayList, recettesById, templatesById) {
  const used = new Map() // id -> { kind, n }
  for (const d of dayList) {
    for (const m of d.meals) {
      for (const it of m.items) {
        if (it.kind !== 'recette' && it.kind !== 'repas_type') continue
        const cur = used.get(it.id) || { kind: it.kind, n: 0 }
        cur.n += it.portions || 1
        used.set(it.id, cur)
      }
    }
  }
  let pen = 0
  for (const [id, { kind, n }] of used) {
    const baseYield = kind === 'recette'
      ? (recettesById[id]?.portions || 1)
      : (templatesById[id]?.nb_portions || 1)
    if (baseYield <= 1) continue // rendement 1 → tout compte est « propre »
    const rem = n % baseYield
    if (rem !== 0) pen += (baseYield - rem) / baseYield
  }
  return LEFTOVER_PORTION_WEIGHT * pen
}

// Besoins de la semaine type, pour les avertissements (voir weekThemes.js).
const THEME_NEED_LABEL = {
  vegetarien: 'Végétarien', poisson_gras: 'Poisson gras', poisson_maigre: 'Poisson maigre ou fruits de mer',
  oeufs: 'Œufs', volaille: 'Volaille', legumineuses: 'Légumes secs',
}

// ── Construction du plan ───────────────────────────────────────────────────

/**
 * @param {object} p
 * @param {number} p.days            1..7
 * @param {number} [p.people=1]      nombre de personnes (liste de courses)
 * @param {string|null} [p.season]   'Printemps'|'Été'|'Automne'|'Hiver'|null
 * @param {object} p.mealConfig      { [meal]: [{ categorie, nbDifferentes, pinnedIds? }] }
 *                                   pinnedIds : recettes / repas types imposés dans le pool de la catégorie.
 * @param {Array}  p.recettes        useRecipes().recettes
 * @param {Array}  p.repasTypes      liste des repas_types
 * @param {Array}  p.favorites       useFavorites().favorites
 * @param {object} p.mealTargets     computeMealTargets(settings)
 * @param {number} [p.goalFibres=0]  settings.goal_fibres
 * @param {boolean} [p.includeRepasTypes=true]  inclure les repas types dans les viviers
 * @param {number|null} [p.maxCookMinutes=null]  temps prépa + cuisson max (min) ; null = pas de filtre
 * @param {boolean} [p.addFoods=true]  ajouter des favoris hors recettes (calories / macros ET vitamines) ; false = que des recettes
 * @param {boolean} [p.fillMicros=true]  compléter les manques vitamines / minéraux du jour avec des favoris
 * @param {boolean} [p.allowDoublePortions=true]  autoriser l'ajustement de portion (demi/double/triple) d'une brique sur un repas quand ça rapproche des cibles
 * @param {object} [p.settings]      settings (pour getNutrientGaps : goal_proteines / goal_fibres ; VNR micro = fixes)
 * @param {Array<string>} [p.bannedIds]  recettes / repas types interdits : exclus de tous les viviers, même imposées.
 * @param {object|null} [p.healthGuard]  critères santé (createHealthGuard, plannerHealth.js) : filtrent les viviers,
 *                                   bornent les portions et les aliments « en + ». Une recette imposée passe quand même.
 * @param {object|null} [p.themeGuard]  semaine type (createThemeGuard, weekThemes.js) : impose le thème du jour
 *                                   aux plats. Un jour sans recette adaptée reste libre, avec un avertissement.
 * @param {Array<string>} [p.recentIds]  recettes des derniers plans générés, de la plus récente à la plus
 *                                   ancienne : écartées tant qu'il reste assez d'autres choix (varietyPool).
 * @param {object|null} [p.ingredientIndex]  option « réutiliser les mêmes ingrédients » (createIngredientIndex,
 *                                   sharedIngredients.js) : préfère les plats différents qui partagent leurs achats.
 * @param {object} [p.options]       { seasonMode:'bonus'|'filter', seed:number, strictness:'strict'|'normal'|'loose', randomMode:boolean }
 *                                   randomMode : tirage au hasard parmi les recettes qui passent les filtres
 *                                   (catégorie, saison, temps, interdites) — aucune optimisation sur les macros :
 *                                   ni note, ni portions ajustées, ni aliments « en + », ni recherche locale.
 *                                   strictness (voir STRICTNESS_PRESETS) règle la précision aux macros :
 *                                   'loose' tolère plus d'écart pour élargir le vivier de recettes exploitables.
 * @param {object} [p.locked]        { `${dayIndex}|${meal}`: <objet repas figé de l'aperçu> }
 *                                   — repas verrouillés, repris tels quels à la régénération.
 * @returns {{ days:Array, weekTotals:object, weekScore:number, picks:object, warnings:Array }}
 */
export function buildMealPlan(p) {
  const {
    days, people = 1, season = null, mealConfig, recettes = [], repasTypes = [],
    favorites = [], mealTargets = {}, goalFibres = 0, includeRepasTypes = true,
    maxCookMinutes = null, addFoods = true, fillMicros = true, allowDoublePortions = true,
    settings = {}, options = {}, locked = {}, bannedIds = [], healthGuard = null, themeGuard = null, recentIds = [], ingredientIndex = null,
  } = p
  const seasonMode = options.seasonMode === 'filter' ? 'filter' : 'bonus'
  const vivierCtx = { recettes, repasTypes, season, seasonMode, includeRepasTypes, maxCookMinutes, bannedIds, healthGuard }
  const bannedSet = new Set(bannedIds || [])
  const randomMode = options.randomMode === true
  const rng = makeRng(options.seed || 1)
  // Précision macros demandée (voir STRICTNESS_PRESETS) : mêmes fonctions,
  // tolérances différentes — capturées ici en closures pour éviter de faire
  // porter le réglage par chaque appel.
  const strictness = resolveStrictness(options.strictness)
  const scoreOvershoot = (total, target) => overshootPenalty(total, target, {
    kcalWeight: OVERSHOOT_KCAL_WEIGHT * strictness.overshootScale,
    macroWeight: OVERSHOOT_MACRO_WEIGHT * strictness.overshootScale,
  })
  const scaleFit = (unitMacros, target, limits) => bestPortionScale(unitMacros, target, { kcalCeiling: strictness.kcalCeiling, limits })
  const mealOvershootRatio = strictness.kcalCeiling + 0.02
  const warnings = []
  // Un favori dont on ne sait pas juger les critères n'est jamais ajouté.
  const foods = favoriteFoods(favorites).filter(f => !healthGuard || healthGuard.addonCapG(f, null) > 0)
  // Les critères santé poussent vers les favoris protéinés : pas de viande ni de
  // poisson en complément d'un petit-déjeuner ou d'une collation.
  const lightFoods = healthGuard ? foods.filter(f => !foodFacts(f).savoury) : foods
  const addonFoodsFor = (meal) => (meal === 'Petit-déjeuner' || meal === 'Collation' ? lightFoods : foods)
  const recettesById = Object.fromEntries((recettes || []).map(r => [r.id, r]))
  const templatesById = Object.fromEntries((repasTypes || []).map(t => [t.id, t]))
  const recentDishes = [...new Set(recentIds.map(id => dishKey((recettesById[id] || templatesById[id])?.nom)).filter(Boolean))]

  const meals = Object.keys(mealConfig || {})

  // Slots regroupés par catégorie : « Plat » au déjeuner et au dîner partagent
  // UN vivier et UN pool de recettes tirées sur la période (pas N + N).
  const groupSlots = {} // categorie -> [{ meal, si, slot, target }]
  for (const meal of meals) {
    const slots = mealConfig[meal] || []
    const slotTargets = splitMealTarget(mealTargetWithFibres(mealTargets, meal, goalFibres), slots)
    slots.forEach((slot, si) => {
      const key = slotGroupKey(slot)
      ;(groupSlots[key] = groupSlots[key] || []).push({ meal, si, slot, target: slotTargets[si] })
    })
  }

  // Semaine type : le plat d'un jour à thème a son propre groupe (vivier et pool
  // réduits aux recettes du thème) ; pour la recherche, c'est un groupe de plus.
  const groupCat = Object.fromEntries(Object.keys(groupSlots).map(k => [k, k]))
  const groupNeed = {}
  const themedKeyAt = {}   // `${d}|${meal}|${si}` -> groupe à thème
  const slotKeyAt = (d, meal, si, slot) => themedKeyAt[`${d}|${meal}|${si}`] || slotGroupKey(slot)
  const dayThemeKeys = {}  // d -> thème réellement appliqué
  const meatlessDays = new Set()
  const freeSlots = {}     // groupe -> nombre de repas à servir sur la période
  if (themeGuard) {
    const mainSlots = ['Déjeuner', 'Dîner', ...meals.filter(m => m !== 'Déjeuner' && m !== 'Dîner')]
      .flatMap(meal => (groupSlots.Plat || []).filter(e => e.meal === meal))
    const firstPerMeal = mainSlots.filter((e, i) => mainSlots.findIndex(x => x.meal === e.meal) === i)
    const plats = mainSlots.length ? buildVivier('Plat', vivierCtx) : []
    const covered = (need) => plats.some(c => themeGuard.ok(c.id, need))
    for (let d = 0; d < days; d++) {
      const theme = themeGuard.themeAt(d)
      if (!theme.needs.length) continue
      const wanted = theme.allDay
        ? mainSlots.map(e => [e, theme.needs[0]])
        : firstPerMeal.slice(0, theme.needs.length).map((e, i) => [e, theme.needs[i]])
      const missing = wanted.find(([, need]) => !covered(need))?.[1]
      if (missing) {
        const msg = `Semaine type : aucune de tes recettes ne convient au thème « ${THEME_NEED_LABEL[missing]} » avec tes réglages. Ce plat est choisi librement.`
        if (!warnings.includes(msg)) warnings.push(msg)
      }
      const applied = wanted.filter(([, need]) => covered(need))
      for (const [entry, need] of applied) {
        const key = `Plat#${need}`
        groupCat[key] = 'Plat'
        groupNeed[key] = need
        themedKeyAt[`${d}|${entry.meal}|${entry.si}`] = key
        ;(groupSlots[key] = groupSlots[key] || []).push(entry)
      }
      if (!applied.length) continue
      dayThemeKeys[d] = theme.key
      if (theme.allDay) meatlessDays.add(d)
    }
    for (let d = 0; d < days; d++) {
      for (const meal of meals) (mealConfig[meal] || []).forEach((slot, si) => {
        const key = slotKeyAt(d, meal, si, slot)
        freeSlots[key] = (freeSlots[key] || 0) + 1
      })
    }
  }
  const meatlessOk = (d, id) => !meatlessDays.has(d) || themeGuard.ok(id, 'vegetarien')
  // Groupes à thème d'abord : le vivier général évite ensuite leurs plats.
  const groupKeys = Object.keys(groupSlots).filter(k => !themeGuard || freeSlots[k])
    .sort((a, b) => (groupNeed[b] ? 1 : 0) - (groupNeed[a] ? 1 : 0))

  // Écarte les autres versions des plats déjà pris, sauf s'il ne reste qu'elles.
  const withoutSameDish = (cands, taken) => {
    const keyOf = ingredientIndex ? dishFamily : dishKey
    const dishes = new Set(taken.map(c => keyOf(c.nom)))
    const others = cands.filter(c => !dishes.has(keyOf(c.nom)))
    return others.length ? others : cands
  }

  // 1. Vivier + pool de recettes tirées, par catégorie.
  const fitsMeal = (items) => !healthGuard || healthGuard.fitsMeal(items)
  const viviers = {}      // categorie -> [candidate,...]
  const vivierScored = {} // categorie -> [{ c, dist }] trié, tout le vivier (dernier recours)
  const drawScored = {}   // categorie -> pareil, réduit aux candidats de ce tirage (varietyPool)
  const picks = {}        // categorie -> [candidate,...] (pool partagé par les slots de la catégorie)
  // Achats déjà prévus par les repas verrouillés et les plats tirés jusqu'ici.
  const lockedItems = Object.values(locked).flatMap(m => m.items)
  const boughtBy = (items) => new Set(items.flatMap(it => [...ingredientIndex.of(it).keys()]))
  const pinnedByKey = {}  // categorie -> Set d'ids épinglés (jamais remplacés en recherche locale)
  // Plats déjà tirés par les autres groupes de la même catégorie.
  const siblings = (key) => (themeGuard ? groupKeys.filter(k => k !== key && groupCat[k] === groupCat[key]).flatMap(k => picks[k] || []) : [])
  for (const key of groupKeys) {
    const entries = groupSlots[key]
    const cat = groupCat[key]
    const need = groupNeed[key]
    const viv = buildVivier(cat, vivierCtx).filter(c => !need || themeGuard.ok(c.id, need))
    viviers[key] = viv

    // Recettes imposées pour ce groupe (une ou plusieurs briques de même
    // catégorie mutualisent leur pinnedIds), reprises même si le vivier les a
    // écartées (saison stricte / temps de cuisine).
    let wantPinned = new Set(entries.flatMap(e => e.slot.pinnedIds || []).filter(id => !bannedSet.has(id)))
    // Semaine type : une recette imposée va d'abord au jour de son thème.
    if (themeGuard) {
      const placed = new Set(siblings(key).map(c => c.id))
      const left = [...wantPinned].filter(id => !placed.has(id) && (!need || themeGuard.ok(id, need)))
      if (!need && left.length > freeSlots[key]) {
        warnings.push('Semaine type : il ne reste pas assez de repas libres pour toutes tes recettes imposées. Passe un jour en « Libre » pour leur faire de la place.')
      }
      wantPinned = new Set(need ? left.slice(0, freeSlots[key]) : left)
    }
    const chosen = []
    for (const id of wantPinned) {
      const fc = viv.find(c => c.id === id) || candidateFromId(id, vivierCtx)
      if (fc && healthGuard && !fc.limits) fc.limits = healthGuard.check(id, cat)
      if (fc && !chosen.some(x => x.id === fc.id)) chosen.push(fc)
    }
    pinnedByKey[key] = new Set(chosen.map(c => c.id))

    if (!viv.length && !chosen.length) {
      warnings.push(
        healthGuard
          ? `Aucune recette « ${cat} » ne passe tes critères santé : cet élément manque dans le plan. Assouplis un critère ou impose une recette.`
          : maxCookMinutes
          ? `Aucune recette « ${cat} » sous ${maxCookMinutes} min — augmente le temps de cuisine max ou impose une recette.`
          : `Aucune recette disponible pour « ${cat} ».`,
      )
      picks[key] = []
      continue
    }
    const avgTarget = averageTargets(entries.map(e => e.target))
    // Note d'un candidat : distance macro à la part de cible du slot, moins le
    // bonus saison. Pour les catégories ajustables (Plat / Petit-déjeuner /
    // Collation), la distance est calculée au MEILLEUR multiple de portion
    // (bestPortionScale) plutôt qu'à 1 portion fixe — une recette trop calorique
    // ou trop légère pour la cible n'est plus écartée si une demi ou une double
    // part la rapproche. Pour les autres catégories, pénalité si la portion
    // dépasse déjà la cible (le solveur ne peut pas les ajuster).
    const scaleEligible = PORTION_SCALE_CATEGORIES.has(cat)
    // Mode aléatoire : pas de note macro, tous les candidats pèsent pareil.
    const allScored = (randomMode ? viv.map(c => ({ c, dist: 0 })) : viv
      .map(c => {
        const fit = scaleEligible ? scaleFit(c.macros, avgTarget, c.limits) : null
        const dist = fit ? fit.dist : macroDistance(c.macros, avgTarget)
        const overshoot = !scaleEligible && avgTarget.kcal > 0 && c.macros.kcal > avgTarget.kcal
          ? 0.6 * strictness.overshootScale * (c.macros.kcal - avgTarget.kcal) / avgTarget.kcal
          : 0
        return { c, dist: dist - seasonBonus(c.entity, season) + overshoot }
      })
      .sort((a, b) => a.dist - b.dist))
    vivierScored[key] = allScored
    // Il faut au moins autant de recettes différentes que d'imposées.
    const nWanted = Math.max(...entries.map(e => e.slot.nbDifferentes || 1))
    const n = Math.max(1, themeGuard ? Math.min(need ? Infinity : nWanted, freeSlots[key]) : nWanted, chosen.length)
    const drawIds = randomMode ? null : new Set(varietyPool(viv, { recentDishes, wanted: n, rng, ...(need && { min: n * 2 + 1 }) }).map(c => c.id))
    const scored = drawIds ? allScored.filter(x => drawIds.has(x.c.id)) : allScored
    drawScored[key] = scored
    // Peu de choix dans cette catégorie → le plan a peu de marge pour ajuster.
    if (need) {
      if (viv.length < n) warnings.push(`Semaine type : seulement ${viv.length} recette${viv.length > 1 ? 's' : ''} pour le thème « ${THEME_NEED_LABEL[need]} », le même plat reviendra dans la semaine.`)
    } else if (healthGuard && viv.length < n) {
      warnings.push(`Seulement ${viv.length} recette${viv.length > 1 ? 's' : ''} « ${cat} » avec tes critères : tu les verras plusieurs fois.`)
    } else if (!randomMode && !healthGuard && viv.length >= 1 && viv.length < n + 2) {
      warnings.push(
        `Peu de recettes « ${cat} » (${viv.length}) — le plan a peu de marge pour coller aux calories. En ajouter quelques-unes, plutôt légères, améliorera le résultat.`,
      )
    }
    const poolSize = randomMode
      ? scored.length
      : Math.min(scored.length, Math.max(n + 3, Math.ceil(scored.length * 0.5)))
    const cpool = scored.slice(0, poolSize).map(x => x.c).filter(c => !chosen.some(x => x.id === c.id))
    while (chosen.length < n && cpool.length) {
      const bought = ingredientIndex && boughtBy([...lockedItems, ...Object.values(picks).flat(), ...chosen])
      // Part des achats du plat déjà couverte (0 à 1) : pèse fort dans le tirage.
      const sharing = (c) => {
        if (!bought?.size) return 1
        const all = purchaseCost([c], ingredientIndex)
        return all > 0 ? (0.1 + 1 - extraCost(c, bought, ingredientIndex) / all) ** 3 : 0.1
      }
      const cand = pickWeighted(
        withoutSameDish(cpool.filter(c => !chosen.some(x => x.id === c.id)), [...chosen, ...siblings(key)]),
        // Mode aléatoire : tirage uniforme, sauf les recettes de la saison
        // choisie qui pèsent double (saison « en priorité »).
        randomMode
          ? c => (seasonBonus(c.entity, season) > 0 ? 2 : 1) * sharing(c)
          : c => sharing(c) / (1 + (scored.find(s => s.c.id === c.id)?.dist ?? 1) * strictness.pickPower),
        rng,
      )
      if (!cand) break
      chosen.push(cand)
    }
    picks[key] = chosen
  }

  // Pas de viande ni de poisson en complément un jour végétarien.
  const meatlessFoods = new Map()
  const foodsOn = (d, list) => {
    if (!meatlessDays.has(d)) return list
    if (!meatlessFoods.has(list)) meatlessFoods.set(list, list.filter(isMeatlessFood))
    return meatlessFoods.get(list)
  }

  const mealScore = (totals, target) =>
    mealDistance(totals, target) + (totals.kcal > target.kcal * mealOvershootRatio ? 0.5 * strictness.overshootScale : 0)
  const asItem = (cand) => ({ kind: cand.kind, id: cand.id, portions: 1 })
  const slotsBySize = (slots) => [...slots].sort((a, b) =>
    (SLOT_WEIGHT_BY_CATEGORY[b.categorie] ?? 0.5) - (SLOT_WEIGHT_BY_CATEGORY[a.categorie] ?? 0.5))
  const canScale = (it) => (it.kind === 'recette' || it.kind === 'repas_type') && PORTION_SCALE_CATEGORIES.has(it.categorie)
  // Portion permise pour items[idx] : la recette y respecte encore les critères
  // santé, et le repas entier aussi. Baisser une portion ne peut pas faire dépasser.
  const portionAllowed = (items, idx, scale) => {
    if (!healthGuard) return true
    const it = items[idx]
    if (!scaleAllowed(healthGuard.check(it.id, it.categorie), scale)) return false
    return scale <= it.portions || fitsMeal(items.map((x, i) => (i === idx ? { ...x, portions: scale } : x)))
  }
  const setPortion = (it, scale) => { it.portions = scale; it.macros = scaleMacros(it.unitMacros, scale) }

  // La journée reste sous ses calories (un repas trop léger, bloqué par ses
  // critères) : on sert davantage aux autres repas, d'un cran à la fois.
  const catchUpDay = (dayMeals, d) => {
    const goal = dayMeals.reduce((s, m) => s + m.target.kcal, 0)
    for (let step = 0; step < 12; step++) {
      const missing = goal - dayMeals.reduce((s, m) => s + m.totals.kcal, 0)
      if (missing < goal * (1 - SHORTFALL_FLOOR)) return
      let best = null
      for (const m of dayMeals) {
        if (locked[`${d}|${m.meal}`]) continue
        m.items.forEach((it, idx) => {
          if (!canScale(it)) return
          const scale = PORTION_SCALE_OPTIONS.find(s => s > it.portions && s >= 1)
          if (!scale) return
          const totals = addMacros(m.totals, scaleMacros(it.unitMacros, scale - it.portions))
          const added = totals.kcal - m.totals.kcal
          if (added > missing * 1.2 || totals.kcal > m.target.kcal * DAY_CATCHUP_MEAL_CEILING) return
          if (!portionAllowed(m.items, idx, scale)) return
          const fill = totals.kcal / m.target.kcal
          if (!best || fill < best.fill) best = { m, it, scale, totals, fill }
        })
      }
      if (!best) return
      const before = mealScore(best.m.totals, best.m.target)
      setPortion(best.it, best.scale)
      best.m.totals = best.totals
      best.m.score += mealScore(best.totals, best.m.target) - before
    }
  }

  // 2. Affectation aux jours + aliments « en + » → structure du plan.
  const build = () => {
    const dayList = []
    // Curseur de rotation par groupe, sur toute la période : le pool [A, B] du
    // groupe « Plat » donne A, B, A, B… en enchaînant déjeuner puis dîner puis
    // jour suivant — donc midi ≠ soir dès que le pool a 2 entrées.
    const groupCursor = {}
    for (let d = 0; d < days; d++) {
      const dayMeals = []
      // Aucune brique (recette / repas type) ni aucun aliment « en + » ne doit
      // réapparaître dans un autre repas du MÊME jour — sinon on voit le même
      // plat midi et soir. Suivi sur toute la journée, tous repas confondus.
      const usedRecipeIds = new Set()
      const usedAddonKeys = new Set()
      for (const meal of meals) {
        // Repas verrouillé : repris tel quel, et ses briques / aliments « en + »
        // comptent quand même dans l'anti-répétition de la journée.
        const frozen = locked[`${d}|${meal}`]
        if (frozen) {
          dayMeals.push(frozen)
          for (const it of frozen.items) {
            if (it.kind === 'ajout') { if (it.food) usedAddonKeys.add(foodKey(it.food)) }
            else usedRecipeIds.add(it.id)
          }
          continue
        }
        const slots = mealConfig[meal] || []
        const target = mealTargetWithFibres(mealTargets, meal, goalFibres)
        const items = []
        const skipped = []
        let outsidePool = 0
        // Le plat se choisit avant le dessert, quel que soit l'ordre des réglages :
        // c'est le dessert qui s'adapte à ce qu'il reste sous les critères.
        for (const slot of healthGuard ? slotsBySize(slots) : slots) placeSlot(slot, slots.indexOf(slot))
        items.sort((a, b) => slots.indexOf(a.slot) - slots.indexOf(b.slot))
        for (const it of items) delete it.slot

        function placeSlot(slot, si) {
          const key = slotKeyAt(d, meal, si, slot)
          const cat = groupCat[key]
          const pool = picks[key]
          if (!pool || !pool.length) return
          const cur = groupCursor[key] || 0
          groupCursor[key] = cur + 1
          // Round-robin sur le pool : chaque bloc de `pool.length` occurrences
          // consécutives est une permutation complète du pool → les
          // `nbDifferentes` recettes demandées apparaissent TOUTES. Le
          // + floor(cur / pool.length) décale la permutation d'un cran à chaque
          // cycle, pour que midi/soir ne restent pas figés sur la même recette
          // tous les jours (ce que faisait l'ancien « + d », mais celui-ci
          // avançait en même temps que `cur` et sautait des entrées du pool).
          let cand = pool[(cur + Math.floor(cur / pool.length)) % pool.length]
          if (usedRecipeIds.has(cand.id)) {
            // collision dans la journée : autre entrée du pool, sinon n'importe
            // quel candidat du vivier non encore utilisé aujourd'hui. En dernier
            // recours seulement, on garde la collision.
            const alt = pool.find(c => !usedRecipeIds.has(c.id))
              || (viviers[key] || []).find(c => !usedRecipeIds.has(c.id))
            if (alt) cand = alt
          }
          // Jour végétarien : vaut aussi pour le petit-déjeuner, l'accompagnement…
          if (!meatlessOk(d, cand.id) && !pinnedByKey[key]?.has(cand.id)) {
            const ok = (c) => !usedRecipeIds.has(c.id) && meatlessOk(d, c.id)
            cand = pool.find(ok) || (viviers[key] || []).find(ok)
            if (!cand) { skipped.push(cat); return }
          }
          // Critères santé jugés sur le repas entier : si cet élément fait
          // dépasser le repas (plat + dessert), on en prend un autre qui passe,
          // d'abord parmi ceux déjà tirés, sinon il n'y en a pas à ce repas.
          // Une recette imposée reste.
          if (items.length && !pinnedByKey[key]?.has(cand.id) && !fitsMeal([...items, asItem(cand)])) {
            const ok = (c) => !usedRecipeIds.has(c.id) && meatlessOk(d, c.id) && fitsMeal([...items, asItem(c)])
            const inPool = pool.find(ok)
            cand = inPool || (drawScored[key].find(x => ok(x.c)) || vivierScored[key].find(x => ok(x.c)))?.c
            if (!cand) { skipped.push(cat); return }
            if (!inPool) outsidePool++
          }
          usedRecipeIds.add(cand.id)
          items.push({
            kind: cand.kind, id: cand.id, nom: cand.nom,
            categorie: cat, // = catégorie du slot, sert au remplacement de brique
            portions: 1,
            portionG: cand.macros._portionG || null,
            macros: { ...cand.macros },
            unitMacros: { ...cand.macros }, // référence « 1 portion » (doublement / réglage manuel)
            slot,
          })
        }

        // Ajustement de portion : on sert plus ou moins de la brique qui rapproche
        // le plus le repas de sa cible, puis d'une autre si ça aide encore, sans
        // faire déborder les calories ni les critères santé du repas entier.
        if (allowDoublePortions && !randomMode) {
          const adjusted = new Set()
          while (adjusted.size < items.length) {
            const base = sumItemMacros(items)
            let best = { idx: -1, dist: mealDistance(base, target) }
            items.forEach((it, idx) => {
              if (adjusted.has(idx) || !canScale(it)) return
              for (const scale of PORTION_SCALE_OPTIONS) {
                const trial = addMacros(base, scaleMacros(it.unitMacros, scale - it.portions))
                if (target.kcal > 0 && trial.kcal > target.kcal * strictness.kcalCeiling) continue
                const dist = mealDistance(trial, target)
                if (dist < best.dist - 1e-6 && portionAllowed(items, idx, scale)) best = { idx, scale, dist }
              }
            })
            if (best.idx < 0) break
            setPortion(items[best.idx], best.scale)
            adjusted.add(best.idx)
          }
        }

        const recipeTotals = items.reduce((acc, it) => addMacros(acc, it.macros), { ...EMPTY_MACROS })
        const residual = {
          kcal: target.kcal - recipeTotals.kcal,
          prot: target.prot - recipeTotals.prot,
          gluc: target.gluc - recipeTotals.gluc,
          lip: target.lip - recipeTotals.lip,
          fibres: target.fibres - recipeTotals.fibres,
        }
        const addons = randomMode || !addFoods ? [] : fillWithAddons(residual, target, foodsOn(d, addonFoodsFor(meal)), rng, usedAddonKeys, healthGuard, items)
        for (const a of addons) usedAddonKeys.add(foodKey(a.food))
        const allItems = [...items, ...addons]
        const totals = allItems.reduce((acc, it) => addMacros(acc, it.macros), { ...EMPTY_MACROS })
        dayMeals.push({
          meal, target, items: allItems, totals,
          skipped,
          score: mealScore(totals, target) + SKIPPED_SLOT_PENALTY * skipped.length + OUTSIDE_POOL_PENALTY * outsidePool,
        })
      }
      if (allowDoublePortions && !randomMode) catchUpDay(dayMeals, d)

      // Passe vitamines / minéraux : on répartit 0..2 favoris sur les repas non
      // verrouillés du jour pour combler les manques micro, sans déborder les
      // calories restantes de la journée.
      if (addFoods && fillMicros && !randomMode) {
        const dayMicros = {}
        for (const m of dayMeals) {
          for (const it of m.items) addMicroContribution(dayMicros, it, { recettesById, templatesById })
        }
        const lockedNames = new Set(meals.filter(mm => locked[`${d}|${mm}`]))
        const hostMeals = dayMeals.filter(m => !lockedNames.has(m.meal))
        const dayKcalTarget = meals.reduce((s, mm) => s + mealTargetWithFibres(mealTargets, mm, goalFibres).kcal, 0)
        const dayKcalSoFar = dayMeals.reduce((s, m) => s + m.totals.kcal, 0)
        fillDayMicros(dayMicros, hostMeals, foodsOn(d, foods), settings, rng, usedAddonKeys, dayKcalTarget - dayKcalSoFar, healthGuard)
      }

      const dayTarget = meals.reduce((acc, m) => addMacros(acc, mealTargetWithFibres(mealTargets, m, goalFibres)), { ...EMPTY_MACROS })
      const dayTotals = dayMeals.reduce((acc, m) => addMacros(acc, m.totals), { ...EMPTY_MACROS })
      // pénalité répétition : même recette deux jours de suite
      let repeatPenalty = 0
      if (d > 0) {
        const prev = new Set(dayList[d - 1].meals.flatMap(m => m.items.filter(i => i.kind !== 'ajout').map(i => i.id)))
        const cur = dayMeals.flatMap(m => m.items.filter(i => i.kind !== 'ajout').map(i => i.id))
        repeatPenalty = 0.25 * cur.filter(id => prev.has(id)).length
      }
      dayList.push({
        dayIndex: d, ...(dayThemeKeys[d] && { theme: dayThemeKeys[d] }), meals: dayMeals, target: dayTarget, totals: dayTotals,
        score: dayMeals.reduce((s, m) => s + m.score, 0) + repeatPenalty
          + (healthGuard ? GL_ZONE_WEIGHT * healthGuard.dayGlShortfall(dayMeals.flatMap(m => m.items)) : 0),
      })
    }
    return dayList
  }

  // Score global d'un plan : Σ scores jour + pénalité restes + pénalité de
  // DÉPASSEMENT (asymétrique) au niveau jour ET semaine — c'est ce dernier
  // terme qui pousse le solveur à ne pas déborder les calories / macros.
  const scorePlan = (dl) => {
    let s = leftoverPortionPenalty(dl, recettesById, templatesById)
    if (ingredientIndex) s += SHARING_WEIGHT * purchaseCost(distinctItems(dl), ingredientIndex)
    let wkT = { ...EMPTY_MACROS }
    let wkTgt = { ...EMPTY_MACROS }
    for (const d of dl) {
      s += d.score + scoreOvershoot(d.totals, d.target)
      wkT = addMacros(wkT, d.totals)
      wkTgt = addMacros(wkTgt, d.target)
    }
    return s + scoreOvershoot(wkT, wkTgt)
  }

  let dayList = build()
  let bestScore = scorePlan(dayList)

  // 3. Recherche locale : remplacer une recette d'un pool par une autre de son
  //    vivier, garder si le score global baisse. Recettes épinglées jamais
  //    touchées. Deux phases : (a) balayage glouton — pour chaque position
  //    libre, on essaie les meilleures alternatives et on garde la meilleure ;
  //    (b) passes aléatoires pour sortir des optima locaux.
  const swappableKeys = randomMode ? [] : Object.keys(picks).filter(k => {
    const free = picks[k].filter(c => !pinnedByKey[k]?.has(c.id)).length
    return free > 0 && (viviers[k] || []).length > picks[k].length
  })
  // `idx` : position à remplacer, dont l'autre version reste permise.
  const altsFor = (key, pool, idx) => {
    const alts = withoutSameDish(
      (drawScored[key] || []).map(x => x.c).filter(c => !pool.some(p => p.id === c.id)),
      [...pool.filter((_, i) => i !== idx), ...siblings(key)],
    )
    if (!ingredientIndex) return alts
    // Les plus prometteuses d'abord : proches des macros et peu de nouveaux achats.
    const out = pool[idx].id
    const bought = boughtBy([...lockedItems, ...Object.values(picks).flat().filter(c => c.id !== out)])
    const servings = Object.values(mealConfig).flat().filter(s => slotGroupKey(s) === groupCat[key]).length * days / pool.length
    const rank = new Map(alts.map(c => [c.id, servings * distOf[key].get(c.id) + SHARING_WEIGHT * extraCost(c, bought, ingredientIndex)]))
    return [...alts].sort((a, b) => rank.get(a.id) - rank.get(b.id))
  }
  const distOf = ingredientIndex ? Object.fromEntries(Object.entries(drawScored).map(([k, v]) => [k, new Map(v.map(x => [x.c.id, x.dist]))])) : null
  const sweepAlts = ingredientIndex ? SHARING_SWEEP_ALTS : SWEEP_MAX_ALTS
  const freeIdxFor = (key, pool) => pool
    .map((_, i) => i)
    .filter(i => !pinnedByKey[key]?.has(pool[i].id))

  // (a) balayage glouton
  for (const key of ingredientIndex ? Array(SHARING_SWEEPS).fill(swappableKeys).flat() : swappableKeys) {
    const pool = picks[key]
    for (const idx of freeIdxFor(key, pool)) {
      let bestAlt = null
      let bestAltScore = bestScore
      let tried = 0
      for (const alt of altsFor(key, pool, idx)) {
        if (tried >= sweepAlts) break
        tried++
        const prev = pool[idx]
        pool[idx] = alt
        const ts = scorePlan(build())
        pool[idx] = prev
        if (ts < bestAltScore - 1e-6) { bestAltScore = ts; bestAlt = alt }
      }
      if (bestAlt) {
        pool[idx] = bestAlt
        dayList = build()
        bestScore = bestAltScore
      }
    }
  }

  // (b) passes aléatoires
  const searchRounds = addFoods ? LOCAL_SEARCH_ROUNDS : LOCAL_SEARCH_ROUNDS_RECIPES_ONLY
  for (let round = 0; round < searchRounds && swappableKeys.length; round++) {
    const key = swappableKeys[Math.floor(rng() * swappableKeys.length)]
    const pool = picks[key]
    const freeIdx = freeIdxFor(key, pool)
    if (!freeIdx.length) continue
    const replaceIdx = freeIdx[Math.floor(rng() * freeIdx.length)]
    const alts = altsFor(key, pool, replaceIdx)
    if (!alts.length) continue
    const alt = alts[Math.floor(rng() * (ingredientIndex ? Math.min(alts.length, SHARING_RANDOM_ALTS) : alts.length))]
    const prev = pool[replaceIdx]
    pool[replaceIdx] = alt
    const trial = build()
    const trialScore = scorePlan(trial)
    if (trialScore < bestScore - 1e-6) {
      dayList = trial
      bestScore = trialScore
    } else {
      pool[replaceIdx] = prev
    }
  }

  const skippedCount = {}
  for (const m of dayList.flatMap(d => d.meals)) for (const cat of m.skipped || []) skippedCount[cat] = (skippedCount[cat] || 0) + 1
  for (const [cat, n] of Object.entries(skippedCount)) {
    warnings.push(`« ${cat} » absent de ${n} repas : ${healthGuard ? 'avec le reste du repas, aucune recette ne tenait sous tes critères santé' : 'aucune recette ne convenait à ton jour végétarien'}.`)
  }

  const weekTargets = dayList.reduce((acc, d) => addMacros(acc, d.target), { ...EMPTY_MACROS })
  const weekTotals = dayList.reduce((acc, d) => addMacros(acc, d.totals), { ...EMPTY_MACROS })
  if ((healthGuard || !addFoods) && !randomMode && weekTargets.kcal > 0 && weekTotals.kcal < weekTargets.kcal * 0.85) {
    const why = healthGuard ? 'Avec ces critères' : 'Avec seulement tes recettes'
    const fix = healthGuard ? 'Complète à la main ou assouplis un critère.' : 'Complète à la main, ou autorise l’ajout de tes favoris dans les réglages.'
    warnings.push(`${why}, le plan reste sous tes calories : ${Math.round(weekTotals.kcal / days)} kcal par jour en moyenne pour un objectif de ${Math.round(weekTargets.kcal / days)}. ${fix}`)
  }

  return {
    days: dayList,
    weekTarget: weekTargets,
    weekTotals,
    weekScore: bestScore,
    people,
    picks: Object.fromEntries(
      Object.entries(picks).map(([k, v]) => [k, v.map(c => ({ id: c.id, nom: c.nom, kind: c.kind }))]),
    ),
    warnings,
  }
}

// Récapitulatif « À préparer » : pour chaque recette / repas type du plan,
// combien de portions le plan consomme EXACTEMENT sur la période — c'est le
// « bon nombre », pas de reste. `baseYield` = portions d'origine de la recette
// (recette.portions / repasType.nb_portions) ; `factor` = de combien multiplier
// les ingrédients pour tomber pile sur `portionsNeeded` (1 = tel quel, 2 = deux
// fois la recette, 1,25 = une fois et quart…).
export function batchSummary(plan, { recettesById = {}, templatesById = {} } = {}) {
  const map = new Map()
  for (const day of plan.days) {
    for (const meal of day.meals) {
      for (const it of meal.items) {
        if (it.kind !== 'recette' && it.kind !== 'repas_type') continue
        const cur = map.get(it.id) || {
          id: it.id, nom: it.nom, kind: it.kind,
          categorie: it.categorie || null, portionsNeeded: 0,
        }
        cur.portionsNeeded += it.portions || 1
        map.set(it.id, cur)
      }
    }
  }
  return [...map.values()]
    .map(e => {
      const baseYield = e.kind === 'recette'
        ? (recettesById[e.id]?.portions || 1)
        : (templatesById[e.id]?.nb_portions || 1)
      const factor = baseYield > 0 ? e.portionsNeeded / baseYield : 1
      return { ...e, baseYield, factor }
    })
    .sort((a, b) => b.portionsNeeded - a.portionsNeeded)
}

// Config de repas par défaut : une brique par repas actif, catégorie déduite du
// repas. Les repas types de chaque catégorie sont inclus par défaut dans les
// viviers (interrupteur `includeRepasTypes`).
//
// `nbDifferentes` par défaut = nombre de jours du plan (plafonné à 7, le max de
// l'UI) : par défaut on vise un plat différent par jour plutôt qu'une
// contrainte de batch-cooking — quelqu'un avec beaucoup de recettes ne veut pas
// revoir les 2 mêmes plats toute la semaine. Qui veut du batch-cooking peut
// redescendre le curseur « N× » dans Options avancées.
//
// Renvoie les 4 repas (dans l'ordre de la journée) : c'est useMealPlanner qui
// décide lesquels sont proposés / cochés selon les réglages du profil.
export function defaultMealConfig(days = 7) {
  const n = Math.max(1, Math.min(7, days || 7))
  return {
    'Petit-déjeuner': [{ categorie: 'Petit-déjeuner', nbDifferentes: n }],
    'Déjeuner': [{ categorie: 'Plat', nbDifferentes: n }],
    'Collation': [{ categorie: 'Collation', nbDifferentes: n }],
    'Dîner': [{ categorie: 'Plat', nbDifferentes: n }],
  }
}
