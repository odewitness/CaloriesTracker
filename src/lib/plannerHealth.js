// ─────────────────────────────────────────────────────────────────────────────
// plannerHealth — critères santé du planificateur de repas (fonctions pures) :
// charge glycémique faible, FODMAP faibles, riche en tel ou tel minéral.
// Voir docs/planificateur-repas.md.
//
// Tout est jugé sur UNE portion, avec les mêmes calculs que les fiches et la
// liste des recettes (glycemic.js, fodmap.js) : une recette « faible » ici est
// « faible » partout. Une donnée manquante n'est jamais prise pour « faible » :
// une charge glycémique incomplète ou un niveau FODMAP inconnu écarte la recette.
// ─────────────────────────────────────────────────────────────────────────────
import { sumGl, glLevel, scaleGlRows, glSumLevel, GL_DAY_LOW_MAX, GL_DAY_MEDIUM_MAX } from './glycemic'
import { evaluateMeal, FODMAP_GROUPS } from './fodmap'
import { sumInflammation, averageLevel, formatNote } from './inflammation'
import { REGIMES, REGIME_KEYS, regimeOf, recipeRegimes, matchesRegimes } from './regimes'
import { MINERAL_FIELDS } from './nutrients'
import { recipeReferenceWeight } from './recipeNutrition'

export const NO_HEALTH = { gl: null, fodmap: null, inflammation: null, minerals: [], regimes: [] }

// Charge glycémique : une zone sur la JOURNÉE (repère : moins de 80 = faible,
// voir GL_DAY_LOW_MAX), répartie à parts égales entre les repas. `min` : en
// dessous, le plan manque de glucides pour rien ; le solveur l'évite sans se
// l'interdire. 'low' et 'medium' sont les clés des réglages déjà enregistrés.
export const GL_CRITERIA = [
  { key: 'low', label: 'Moins de 30', min: 0, max: 30, name: 'Très basse', note: 'Très peu de glucides : tu risques d’avoir faim.' },
  { key: 'medium', label: '30 à 55', min: 30, max: 55, name: 'Basse', note: 'Peu de glucides.' },
  { key: 'day80', label: '55 à 80', min: 55, max: GL_DAY_LOW_MAX, name: 'Faible, avec plus de glucides', note: 'Une journée sous 80 compte encore comme faible.' },
  { key: 'day120', label: '80 à 120', min: 80, max: GL_DAY_MEDIUM_MAX, name: 'Modérée', note: 'Écarte seulement les repas les plus chargés.' },
]
export const DEFAULT_GL = 'day80'
// Un plan de moins de 3 repas garde de la place pour ceux qu'il ne prévoit pas.
const MIN_MEALS = 3
export function glMealMax(criterion, mealCount = MIN_MEALS) {
  return Math.round(criterion.max / Math.max(MIN_MEALS, mealCount))
}

// `max` : part du seuil de la famille la plus chargée (1 = le seuil).
export const FODMAP_CRITERIA = [
  { key: 'strict', label: 'Sûr', max: 1, levels: ['low'], hint: 'Seulement les recettes dont tous les ingrédients sont renseignés.' },
  { key: 'likely', label: 'Probable', max: 1, levels: ['low', 'likely-low'], hint: 'Ajoute les « probablement faibles » : rien ne dépasse, mais il manque des données sur certains ingrédients.' },
  { key: 'moderate', label: 'Modéré accepté', max: 2, levels: ['low', 'likely-low', 'moderate'], hint: 'Ajoute aussi les recettes modérées, un peu au-dessus du seuil.' },
]

// Score anti-inflammatoire de la recette (moyenne de ses ingrédients, voir
// inflammation.js). La note ne dépend pas de la quantité : aucune portion à borner.
export const INFLAMMATION_CRITERIA = [
  { key: 'anti2', label: 'Anti-inflammatoires', levels: ['anti2'], hint: 'Seulement les recettes à 8/10 ou plus : beaucoup de légumes, légumineuses, poisson gras ou fruits à coque.' },
  { key: 'anti1', label: 'Plutôt anti ou mieux', levels: ['anti2', 'anti1'], hint: 'Les recettes à 6/10 ou plus.' },
  { key: 'neutral', label: 'Neutre accepté', levels: ['anti2', 'anti1', 'neutral'], hint: 'Écarte seulement les recettes du côté pro-inflammatoire.' },
]
export const DEFAULT_INFLAMMATION = 'anti1'
// Un favori ajouté par le plan ne doit pas tirer le repas vers le bas.
const ADDON_INFLAMMATION_LEVELS = ['anti2', 'anti1', 'neutral']

// Les plus recherchés d'abord. Sans sodium, sel ni chlorure : personne ne
// cherche à en manger plus.
export const HEALTH_MINERALS = [
  'fer', 'calcium', 'magnesium', 'zinc', 'potassium', 'iode', 'selenium', 'cuivre', 'manganese', 'phosphore',
].map(key => MINERAL_FIELDS.find(f => f.key === key))

// Part du repère journalier qu'une portion doit apporter pour être « riche » :
// 30 % (le seuil européen de « riche en ») pour un plat. Un petit-déjeuner ou
// une collation, bien moins copieux, seraient presque tous écartés à 30 %.
export const RICH_SHARE = { Plat: 0.3, 'Petit-déjeuner': 0.2 }
export const RICH_SHARE_OTHER = 0.15
export function richAmount(field, categorie) {
  return field.ref * (RICH_SHARE[categorie] ?? RICH_SHARE_OTHER)
}

export function normalizeHealth(h) {
  return {
    gl: GL_CRITERIA.some(c => c.key === h?.gl) ? h.gl : null,
    fodmap: FODMAP_CRITERIA.some(c => c.key === h?.fodmap) ? h.fodmap : null,
    inflammation: INFLAMMATION_CRITERIA.some(c => c.key === h?.inflammation) ? h.inflammation : null,
    minerals: (h?.minerals || []).filter(k => HEALTH_MINERALS.some(f => f.key === k)),
    regimes: (h?.regimes || []).filter(k => REGIME_KEYS.includes(k)),
  }
}

export function hasHealthCriteria(h) {
  return !!(h && (h.gl || h.fodmap || h.inflammation || h.minerals?.length || h.regimes?.length))
}

const glCriterion = (h) => GL_CRITERIA.find(c => c.key === h?.gl) || null
const fodmapCriterion = (h) => FODMAP_CRITERIA.find(c => c.key === h?.fodmap) || null
const inflammationCriterion = (h) => INFLAMMATION_CRITERIA.find(c => c.key === h?.inflammation) || null

// Lignes d'aliments d'UNE portion d'une recette ou d'une part de repas type.
// Une recette rangée dans un repas type est remplacée par ses ingrédients.
export function recettePortionRows(recette, ingredients) {
  return scaleRows(ingredients, 1 / (recette.portions || 1))
}

export function repasTypePortionRows(repasType, recettesById, ingredientsByRecette) {
  const rows = (repasType.items || []).flatMap(it => {
    const ings = it.food_source === 'recette' ? ingredientsByRecette[it.food_ref_id] : null
    if (!ings?.length) return [it]
    const ref = recipeReferenceWeight(recettesById[it.food_ref_id], ings)
    return ref > 0 ? scaleRows(ings, (Number(it.qty_g) || 0) / ref) : [it]
  })
  return scaleRows(rows, 1 / (repasType.nb_portions || 1))
}

const SCALED_KEYS = ['qty_g', 'glucides', 'fructose', 'glucose', 'lactose', 'polyols']
function scaleRows(rows, factor) {
  return (rows || []).map(r => {
    const out = { food_name: r.food_name, food_source: r.food_source, food_ref_id: r.food_ref_id }
    for (const k of SCALED_KEYS) out[k] = r[k] == null ? null : Number(r[k]) * factor
    return out
  })
}

// Bilan d'une liste de lignes. `fodmapProfileOf(row)` : profil FODMAP d'une
// ligne (null = non évaluable). `minerals` : { [clé]: quantité } déjà calculée.
//   gl.upper : charge glycémique au pire, l'IG inconnu étant compté à 100 ;
//   fodmap.loads : { [famille]: part de son seuil }.
// Ces valeurs sont proportionnelles à la quantité mangée.
export function healthProfile(rows, { glCtx, inflammationCtx, fodmapProfileOf, regimesOf = () => null, minerals = {} }) {
  const usable = rows.filter(r => r.qty_g > 0)
  const inflammation = sumInflammation(usable, inflammationCtx)
  const sum = sumGl(scaleGlRows(usable, 1).map((r, i) => ({ ...r, id: i })), glCtx)
  const ev = evaluateMeal(usable.map((r, i) => ({ id: i, name: r.food_name, qtyG: r.qty_g, profile: fodmapProfileOf(r) })))
  // Un aliment non évaluable peut cacher n'importe quoi : le niveau n'est plus
  // connu, sauf si le reste est déjà au-dessus du seuil.
  const level = ev.skipped && ['low', 'likely-low'].includes(ev.overall) ? 'unknown' : ev.overall
  return {
    gl: {
      value: sum.gl,
      upper: sum.gl + sum.boundedCarbs + sum.unknownCarbs,
      level: usable.length ? glSumLevel(sum) : 'unknown',
    },
    fodmap: {
      level: level || 'unknown',
      loads: Object.fromEntries(ev.rows.map(r => [r.key, r.load])),
    },
    inflammation: {
      avg: inflammation.avg,
      level: inflammation.incomplete ? 'unknown' : inflammation.level,
    },
    minerals,
    // « Sans gluten »… : tous les ingrédients comptent, même sans quantité.
    regimes: recipeRegimes(rows, regimesOf),
  }
}

const maxLoad = (loads) => Math.max(0, ...Object.values(loads))

// La recette passe-t-elle les critères, pour une brique de cette catégorie ?
//   failed : 'gl' | 'fodmap' | 'inflammation' | clé de regimes.js | clé de minéral, pour dire pourquoi elle est écartée ;
//   minScale / maxScale : portions entre lesquelles elle les respecte encore
//   (une double part double la charge glycémique et les FODMAP).
// `mealCount` : nombre de repas du plan, pour la part de charge glycémique de chacun.
export function checkHealth(profile, health, categorie, mealCount) {
  const failed = []
  let minScale = 0
  let maxScale = Infinity
  const gl = glCriterion(health)
  if (gl) {
    const max = glMealMax(gl, mealCount)
    if (!profile || profile.gl.level === 'unknown' || Math.round(profile.gl.value) > max) { failed.push('gl'); maxScale = 1 }
    else if (profile.gl.upper > 0) maxScale = Math.min(maxScale, (max + 0.49) / profile.gl.upper)
  }
  const fodmap = fodmapCriterion(health)
  if (fodmap) {
    const load = profile ? maxLoad(profile.fodmap.loads) : 0
    if (!profile || !fodmap.levels.includes(profile.fodmap.level)) { failed.push('fodmap'); maxScale = 1 }
    else if (load > 0) maxScale = Math.min(maxScale, fodmap.max / load)
  }
  const inflammation = inflammationCriterion(health)
  if (inflammation && !inflammation.levels.includes(profile?.inflammation?.level)) failed.push('inflammation')
  for (const key of health?.regimes || []) if (!matchesRegimes(profile?.regimes, [key])) failed.push(key)
  for (const key of health?.minerals || []) {
    const wanted = richAmount(HEALTH_MINERALS.find(f => f.key === key), categorie)
    const amount = profile?.minerals[key] || 0
    if (amount < wanted) failed.push(key)
    else minScale = Math.max(minScale, wanted / amount)
  }
  // Une portion entière reste toujours permise (arrondis, recette imposée).
  return { ok: failed.length === 0, failed, minScale: Math.min(1, minScale), maxScale: Math.max(1, maxScale) }
}

// Pourquoi une recette est écartée, en clair.
export function describeFailure(profile, key, categorie) {
  if (key === 'gl') {
    if (!profile || profile.gl.level === 'unknown') return 'Charge glycémique incomplète'
    return `Charge glycémique trop haute (${Math.round(profile.gl.value)})`
  }
  if (key === 'fodmap') {
    if (!profile || profile.fodmap.level === 'unknown') return 'FODMAP inconnus'
    return { 'likely-low': 'FODMAP : données incomplètes', moderate: 'FODMAP modérés', 'likely-high': 'FODMAP probablement élevés' }[profile.fodmap.level] || 'FODMAP élevés'
  }
  if (key === 'inflammation') {
    if (!profile?.inflammation || profile.inflammation.level === 'unknown') return 'Score anti-inflammatoire incomplet'
    return `Score anti-inflammatoire trop bas (${formatNote(profile.inflammation.avg)})`
  }
  const regime = regimeOf(key)
  if (regime) {
    const r = profile?.regimes?.[key]
    return r?.contains.length ? `Contient ${regime.what} (${r.contains[0]})` : `${regime.label} : à vérifier${r?.toCheck.length ? ` (${r.toCheck[0]})` : ''}`
  }
  const field = HEALTH_MINERALS.find(f => f.key === key)
  return `Pas assez riche en ${field.label.toLowerCase()} (${formatAmount(profile?.minerals[key] || 0)} ${field.unit}, il en faut ${formatAmount(richAmount(field, categorie))})`
}

export function formatAmount(v) {
  return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10).toLocaleString('fr-FR')
}

// ── Garde-fou du solveur ────────────────────────────────────────────────────
// Le plan ne fait pas que choisir des recettes : il ajuste les portions et
// ajoute des favoris. Le garde-fou évite que ces ajouts annulent les critères.
//
// Une « charge » = part du plafond consommée (1 = le plafond), pour la charge
// glycémique et chaque famille de FODMAP. Elles s'additionnent sur un repas.
//   profileOf(id)     → healthProfile d'une portion de recette / repas type
//   foodProfileOf(f)  → { per100, small } : profils de 100 g et de 1 g d'un favori
export function createHealthGuard(health, { profileOf, foodProfileOf, mealCount }) {
  if (!hasHealthCriteria(health)) return null
  const gl = glCriterion(health)
  const fodmap = fodmapCriterion(health)
  const inflammation = inflammationCriterion(health)
  const glMax = gl ? glMealMax(gl, mealCount) : null

  // Appelé des milliers de fois par génération : charges en tableaux (même ordre
  // de critères partout), et une seule évaluation par favori et par recette.
  const keys = [...(gl ? ['gl'] : []), ...(fodmap ? FODMAP_GROUPS.map(g => g.key) : [])]
  const toLoads = (profile) => keys.map(k => {
    if (!profile) return 0
    return k === 'gl' ? profile.gl.upper / glMax : (profile.fodmap.loads[k] || 0) / fodmap.max
  })
  const recipeCache = new Map()
  const recipeLoads = (id) => {
    if (!recipeCache.has(id)) recipeCache.set(id, toLoads(profileOf(id)))
    return recipeCache.get(id)
  }
  const foodCache = new WeakMap()
  const foodInfo = (food) => {
    if (!foodCache.has(food)) {
      const p = foodProfileOf(food)
      // À 1 g, seuls restent les niveaux dus au manque de données.
      const allowed = !!p && (!fodmap || fodmap.levels.includes(p.small.fodmap.level))
        && (!inflammation || ADDON_INFLAMMATION_LEVELS.includes(p.per100.inflammation?.level))
        && matchesRegimes(p.per100.regimes, health.regimes)
      foodCache.set(food, { allowed, loads: toLoads(p?.per100) })
    }
    return foodCache.get(food)
  }

  const glOf = (items) => items.reduce((s, it) => s + (it.kind === 'ajout'
    ? (foodProfileOf(it.food)?.per100.gl.value || 0) * (it.qty_g || 0) / 100
    : (profileOf(it.id)?.gl.value || 0) * (it.portions || 1)), 0)
  const checks = new Map()
  const mealLoads = (items) => {
    const out = keys.map(() => 0)
    for (const it of items) {
      const isAddon = it.kind === 'ajout'
      const loads = isAddon ? foodInfo(it.food).loads : recipeLoads(it.id)
      const factor = isAddon ? (it.qty_g || 0) / 100 : it.portions || 1
      for (let i = 0; i < out.length; i++) out[i] += loads[i] * factor
    }
    return out
  }
  // Charge glycémique : sur la valeur arrondie affichée, comme partout ailleurs.
  const maxLoads = keys.map(k => (k === 'gl' ? (glMax + 0.49) / glMax : 1))

  return {
    check: (id, categorie) => {
      const k = `${categorie}|${id}`
      if (!checks.has(k)) checks.set(k, checkHealth(profileOf(id), health, categorie, mealCount))
      return checks.get(k)
    },
    mealLoads,
    // Le repas ENTIER (plat + dessert…) tient-il sous les plafonds ?
    fitsMeal: (items) => mealLoads(items).every((load, i) => load <= maxLoads[i] + 1e-6),
    // Grammes de ce favori qu'on peut encore ajouter à un repas (`used` :
    // mealLoads du repas, null = repas vide). 0 = aucun.
    addonCapG: (food, used) => {
      if (!keys.length && !inflammation && !health.regimes?.length) return Infinity
      const { allowed, loads } = foodInfo(food)
      if (!allowed) return 0
      let cap = Infinity
      for (let i = 0; i < loads.length; i++) {
        // Repas déjà au plafond : un apport négligeable (5 %) reste permis.
        if (loads[i] > 0) cap = Math.min(cap, (Math.max(1 - (used ? used[i] : 0), 0.05) / loads[i]) * 100)
      }
      return cap
    },
    // Charge glycémique affichée d'un repas, ou null sans ce critère.
    mealGl: (items) => (gl ? Math.round(glOf(items)) : null),
    // De combien la journée est sous la zone choisie (0 = dedans, 1 = rien).
    // Seulement si le plan couvre la journée.
    dayGlShortfall: (items) => (gl?.min && mealCount >= MIN_MEALS ? Math.max(0, 1 - glOf(items) / gl.min) : 0),
    // Le solveur respecte fitsMeal, mais une recette imposée ou une modification à
    // la main peut faire dépasser le repas. Critères concernés, en clair.
    // Contrairement au reste, on ne compte ici que ce qui est chiffré.
    mealOverLimits: (items) => {
      if (items.length < 2) return []
      const entries = items.map(it => (it.kind === 'ajout'
        ? [foodProfileOf(it.food)?.per100, (it.qty_g || 0) / 100]
        : [profileOf(it.id), it.portions || 1])).filter(([p]) => p)
      const total = (valueOf) => entries.reduce((s, [p, factor]) => s + valueOf(p) * factor, 0)
      const out = []
      if (gl && Math.round(total(p => p.gl.value)) > glMax) out.push('charge glycémique')
      if (fodmap && FODMAP_GROUPS.some(g => total(p => p.fodmap.loads[g.key] || 0) > fodmap.max * 1.05)) out.push('FODMAP')
      return out
    },
  }
}

// ── Aperçu ──────────────────────────────────────────────────────────────────
// Niveau FODMAP d'une portion multipliée par `factor`.
function scaledFodmapLevel(profile, factor) {
  const load = maxLoad(profile.fodmap.loads) * factor
  if (load > 2) return 'high'
  if (load > 1) return 'moderate'
  return ['moderate', 'high'].includes(profile.fodmap.level) ? 'likely-low' : profile.fodmap.level
}

// Ce que vaut un élément du plan sur chaque critère actif :
// [{ key, kind: 'gl' | 'fodmap' | 'inflammation' | 'mineral', level?, text }].
export function describeItemHealth(profile, factor, health) {
  if (!profile || !hasHealthCriteria(health)) return []
  const out = []
  if (health.gl) {
    const value = profile.gl.value * factor
    const known = profile.gl.level !== 'unknown'
    out.push({ key: 'gl', kind: 'gl', level: known ? glLevel(value) : 'unknown', text: `CG ${known ? '' : '≥ '}${Math.round(value)}` })
  }
  if (health.fodmap) out.push({ key: 'fodmap', kind: 'fodmap', level: scaledFodmapLevel(profile, factor) })
  if (health.inflammation && profile.inflammation) {
    out.push({ key: 'inflammation', kind: 'inflammation', level: averageLevel(profile.inflammation.avg), text: `Inflam. ${formatNote(profile.inflammation.avg)}` })
  }
  for (const key of health.minerals) {
    const field = HEALTH_MINERALS.find(f => f.key === key)
    out.push({ key, kind: 'mineral', text: `${field.label} ${formatAmount((profile.minerals[key] || 0) * factor)} ${field.unit}` })
  }
  return out
}

// Résumé court des critères actifs : « CG faible », « FODMAP faibles », « riche en fer ».
export function describeCriteria(health) {
  const out = []
  if (health?.gl) out.push(`CG ${glCriterion(health).label.toLowerCase()} par jour`)
  if (health?.fodmap) out.push(health.fodmap === 'moderate' ? 'FODMAP faibles ou modérés' : 'FODMAP faibles')
  if (health?.inflammation) out.push({ anti2: 'Anti-inflammatoires', anti1: 'Plutôt anti-inflammatoires', neutral: 'Sans les pro-inflammatoires' }[health.inflammation])
  for (const r of REGIMES) if (health?.regimes?.includes(r.key)) out.push(r.label)
  for (const key of health?.minerals || []) out.push(`Riche en ${HEALTH_MINERALS.find(f => f.key === key).label.toLowerCase()}`)
  return out
}
