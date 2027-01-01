// ─────────────────────────────────────────────────────────────────────────────
// Tri + filtre des recettes — critère principal + critère secondaire optionnel
// (ex: "moins caloriques, puis plus de protéines"), et filtre par catégories
// (une recette matche si elle a au moins une des catégories sélectionnées).
// Logique pure, sans JSX, utilisée par components/SortModal.jsx et
// components/RecipesSection.jsx.
// ─────────────────────────────────────────────────────────────────────────────
import { LEVEL_RANK } from './fodmap'
import { REGIMES, matchesRegimes } from './regimes'
import { describeSource, NO_SOURCE_KEY } from './recipeSources'

export const SORT_FIELDS = [
  { key: 'nom',       label: 'Nom',       ascLabel: 'A → Z',         descLabel: 'Z → A' },
  { key: 'kcal',      label: 'Calories',  ascLabel: 'Les - élevées', descLabel: 'Les + élevées' },
  { key: 'proteines', label: 'Protéines', ascLabel: 'Les - élevées', descLabel: 'Les + élevées' },
  { key: 'glucides',  label: 'Glucides',  ascLabel: 'Les - élevés',  descLabel: 'Les + élevés' },
  { key: 'lipides',   label: 'Lipides',   ascLabel: 'Les - élevés',  descLabel: 'Les + élevés' },
]

// Critère proposé seulement si l'affichage de la charge glycémique est activé
// (Profil > Glycémie). Toujours par portion, comme sur les cartes : la base de
// calcul (100 g / portion) ne s'y applique pas.
export const GLYCEMIC_SORT_FIELD = { key: 'glycemic', label: 'Charge glycémique', ascLabel: 'Les - élevées', descLabel: 'Les + élevées' }

// Idem pour les FODMAP (Profil > FODMAP), eux aussi jugés sur une portion.
export const FODMAP_SORT_FIELD = { key: 'fodmap', label: 'FODMAP', ascLabel: 'Les - riches', descLabel: 'Les + riches' }

// Idem pour le score anti-inflammatoire (Profil > Score anti-inflammatoire). La
// note est une moyenne : elle ne dépend ni de la portion ni de la base choisie.
export const INFLAMMATION_SORT_FIELD = { key: 'inflammation', label: 'Score anti-inflammatoire', ascLabel: 'Les - bonnes notes', descLabel: 'Les meilleures notes' }

export const SORT_BASES = [
  { key: 'per100g', label: 'Pour 100 g' },
  { key: 'portion', label: 'Par portion' },
]

export const DEFAULT_SORT = {
  primary: { field: 'nom', dir: 'asc' }, secondary: null, basis: 'per100g',
  categories: [], saisons: [], sources: [], prepRanges: [], cookRanges: [], restRanges: [], glLevels: [], fodmapLevels: [], inflammationLevels: [], regimes: [],
}

// Une recette matche le filtre si elle a au moins une des catégories
// sélectionnées ; aucune catégorie sélectionnée = pas de filtre (tout passe).
export function filterByCategories(list, categories) {
  if (!categories || categories.length === 0) return list
  return list.filter(r => (r.categories || []).some(c => categories.includes(c)))
}

// Re-export : filtre par saison(s), même sémantique que filterByCategories.
export { filterBySeasons } from './seasons'

// Re-export : filtre par source (livre, site), voir recipeSources.js.
export { filterBySources } from './recipeSources'

// ── Filtres par durée (préparation / cuisson / repos) ──────────────────────
// Tranches prédéfinies, affichées comme des puces à cocher (même logique
// "au moins une tranche sélectionnée matche" que les catégories).
export const PREP_TIME_RANGES = [
  { key: 'p15',  label: '≤ 15 min',  test: v => v != null && v <= 15 },
  { key: 'p30',  label: '15-30 min', test: v => v != null && v > 15 && v <= 30 },
  { key: 'p60',  label: '30-60 min', test: v => v != null && v > 30 && v <= 60 },
  { key: 'p60p', label: '> 1h',      test: v => v != null && v > 60 },
]

export const COOK_TIME_RANGES = PREP_TIME_RANGES

export const REST_TIME_RANGES = [
  { key: 'r0',    label: 'Sans repos',  test: v => v == null || v <= 0 },
  { key: 'r30',   label: '≤ 30 min',    test: v => v != null && v > 0 && v <= 30 },
  { key: 'r120',  label: '30 min - 2h', test: v => v != null && v > 30 && v <= 120 },
  { key: 'r120p', label: '> 2h',        test: v => v != null && v > 120 },
]

// Filtre générique par tranches de durée sur un champ de la recette.
// selectedKeys vide = pas de filtre (tout passe).
export function filterByTimeRanges(list, field, selectedKeys, ranges) {
  if (!selectedKeys || selectedKeys.length === 0) return list
  const activeRanges = ranges.filter(r => selectedKeys.includes(r.key))
  return list.filter(r => activeRanges.some(range => range.test(r[field])))
}

// ── Filtre par charge glycémique d'une portion ─────────────────────────────
// `glById` : { [recetteId]: recipePortionGl(...) } (src/lib/glycemic.js), null
// si l'affichage est désactivé ou pas encore chargé (pas de filtre).
export const GL_FILTER_LEVELS = [
  { key: 'low',     label: 'Faible (≤ 10)' },
  { key: 'medium',  label: 'Modérée (11-19)' },
  { key: 'high',    label: 'Élevée (≥ 20)' },
  { key: 'unknown', label: 'Incomplète' },
]

export function filterByGlLevels(list, levels, glById) {
  if (!levels || levels.length === 0 || !glById) return list
  return list.filter(r => levels.includes(glById[r.id]?.level))
}

// Croissant : les valeurs incomplètes (« CG ≥ 5 ») passent après les autres,
// leur vraie valeur est plus haute. Décroissant : leur minimum suffit à les
// classer. Sans valeur du tout : en fin de liste dans les deux sens.
function compareByGl(a, b, dir, glById) {
  const ga = glById?.[a.id], gb = glById?.[b.id]
  const rank = (g) => (g?.gl == null ? 2 : dir !== 'desc' && g.incomplete ? 1 : 0)
  if (rank(ga) !== rank(gb)) return rank(ga) - rank(gb)
  if (rank(ga) === 2) return 0
  const cmp = Math.round(ga.gl) - Math.round(gb.gl)
  return dir === 'desc' ? -cmp : cmp
}

// ── Filtre par niveau FODMAP d'une portion ─────────────────────────────────
// `fodmapById` : { [recetteId]: recipePortionFodmap(...) } (src/lib/fodmap.js),
// null si l'affichage est désactivé ou pas encore chargé (pas de filtre).
// Mêmes niveaux que la fiche recette : « probablement faible » reste séparé de
// « faible », car des données manquent pour certains ingrédients.
export const FODMAP_FILTER_LEVELS = [
  { key: 'low',         label: 'Faible' },
  { key: 'likely-low',  label: 'Probablement faible' },
  { key: 'moderate',    label: 'Modéré' },
  { key: 'likely-high', label: 'Probablement élevé' },
  { key: 'high',        label: 'Élevé' },
  { key: 'unknown',     label: 'Inconnu' },
]

export function filterByFodmapLevels(list, levels, fodmapById) {
  if (!levels || levels.length === 0 || !fodmapById) return list
  return list.filter(r => levels.includes(fodmapById[r.id]?.level))
}

// Par niveau, puis par charge (famille la plus haute, en part de son seuil).
// Niveau inconnu ou recette sans ingrédient : en fin de liste dans les deux sens.
function compareByFodmap(a, b, dir, fodmapById) {
  const fa = fodmapById?.[a.id], fb = fodmapById?.[b.id]
  const missing = (f) => (!f?.level || f.level === 'unknown' ? 1 : 0)
  if (missing(fa) || missing(fb)) return missing(fa) - missing(fb)
  const cmp = (LEVEL_RANK[fa.level] - LEVEL_RANK[fb.level]) || (fa.load - fb.load)
  return dir === 'desc' ? -cmp : cmp
}

// ── Filtre par étiquette anti-inflammatoire ────────────────────────────────
// `inflammationById` : { [recetteId]: recipeInflammation(...) }
// (src/lib/inflammation.js), null si désactivé ou pas encore chargé.
export const INFLAMMATION_FILTER_LEVELS = [
  { key: 'anti2',   label: 'Anti-inflammatoire' },
  { key: 'anti1',   label: 'Plutôt anti' },
  { key: 'neutral', label: 'Neutre' },
  { key: 'pro1',    label: 'Plutôt pro' },
  { key: 'pro2',    label: 'Pro-inflammatoire' },
]

export function filterByInflammationLevels(list, levels, inflammationById) {
  if (!levels || levels.length === 0 || !inflammationById) return list
  return list.filter(r => levels.includes(inflammationById[r.id]?.level))
}

// ── Filtre « sans gluten, sans lactose… » ──────────────────────────────────
// `regimesById` : { [recetteId]: recipeRegimes(...) } (src/lib/regimes.js), null
// pendant le chargement. Plusieurs étiquettes cochées : il les faut toutes.
export function filterByRegimes(list, keys, regimesById) {
  if (!keys?.length || !regimesById) return list
  return list.filter(r => matchesRegimes(regimesById[r.id], keys))
}

// Sur la note affichée (une décimale sur 10). Sans note fiable : en fin de liste
// dans les deux sens.
function compareByInflammation(a, b, dir, inflammationById) {
  const ia = inflammationById?.[a.id], ib = inflammationById?.[b.id]
  const missing = (i) => (i?.avg == null || i.level === 'unknown' ? 1 : 0)
  if (missing(ia) || missing(ib)) return missing(ia) - missing(ib)
  const cmp = Math.round(ia.avg * 25) - Math.round(ib.avg * 25)
  return dir === 'desc' ? -cmp : cmp
}

// Valeur numérique d'un champ pour une recette, selon la base choisie
// ('per100g' = valeur brute stockée, 'portion' = ramenée au poids d'une
// portion réelle, même calcul que l'affichage /portion de RecipeCard).
function getFieldValue(recette, field, basis) {
  const key = field === 'kcal' ? 'energie_kcal' : field
  const raw = recette[key]
  if (raw == null) return null
  if (basis !== 'portion') return raw
  const portions = recette.portions || 1
  const poidsRef = recette.poids_cuit_g || recette.poids_cru_g || null
  if (!poidsRef) return null
  const poidsParPortion = poidsRef / portions
  return raw * (poidsParPortion / 100)
}

export function compareByField(a, b, field, dir, basis, glById = null, fodmapById = null, inflammationById = null) {
  if (field === GLYCEMIC_SORT_FIELD.key) return compareByGl(a, b, dir, glById)
  if (field === FODMAP_SORT_FIELD.key) return compareByFodmap(a, b, dir, fodmapById)
  if (field === INFLAMMATION_SORT_FIELD.key) return compareByInflammation(a, b, dir, inflammationById)
  if (field === 'nom') {
    const cmp = (a.nom || '').localeCompare(b.nom || '', 'fr')
    return dir === 'desc' ? -cmp : cmp
  }
  const av = getFieldValue(a, field, basis), bv = getFieldValue(b, field, basis)
  // Les recettes sans valeur (pas d'ingrédient, ou pas de poids connu pour
  // ramener à la portion) sont toujours reléguées en fin de liste.
  if (av == null && bv == null) return 0
  if (av == null) return 1
  if (bv == null) return -1
  // Comparaison sur la valeur arrondie telle qu'affichée à l'écran : deux
  // recettes visuellement à égalité (ex. "53g" toutes les deux) doivent
  // laisser la main au critère de tri secondaire plutôt que se départager
  // sur un écart décimal invisible pour l'utilisatrice.
  const cmp = Math.round(av) - Math.round(bv)
  return dir === 'desc' ? -cmp : cmp
}

export function sortRecettes(list, { primary, secondary, basis }, glById = null, fodmapById = null, inflammationById = null) {
  return [...list].sort((a, b) => {
    const c1 = compareByField(a, b, primary.field, primary.dir, basis, glById, fodmapById, inflammationById)
    if (c1 !== 0) return c1
    if (secondary) {
      const c2 = compareByField(a, b, secondary.field, secondary.dir, basis, glById, fodmapById, inflammationById)
      if (c2 !== 0) return c2
    }
    return (a.nom || '').localeCompare(b.nom || '', 'fr') // tie-break stable
  })
}

export function describeSortField({ field, dir }, basis) {
  const f = [...SORT_FIELDS, GLYCEMIC_SORT_FIELD, FODMAP_SORT_FIELD, INFLAMMATION_SORT_FIELD].find(x => x.key === field)
  if (!f) return ''
  const name = field === FODMAP_SORT_FIELD.key ? f.label : f.label.toLowerCase()
  const base = `${name} (${(dir === 'asc' ? f.ascLabel : f.descLabel).toLowerCase()})`
  if ([GLYCEMIC_SORT_FIELD.key, FODMAP_SORT_FIELD.key].includes(field)) return `${base}, par portion`
  return !['nom', INFLAMMATION_SORT_FIELD.key].includes(field) && basis === 'portion' ? `${base}, par portion` : base
}

export function isCustomSort(sort) {
  return sort.primary.field !== 'nom' || sort.primary.dir !== 'asc' || !!sort.secondary || sort.basis === 'portion'
}

export function isCustomFilter(sort) {
  return [sort.categories, sort.saisons, sort.sources, sort.prepRanges, sort.cookRanges, sort.restRanges, sort.glLevels, sort.fodmapLevels, sort.inflammationLevels, sort.regimes].some(a => a && a.length > 0)
}

// Libellés lisibles de tous les filtres actifs (catégories + saisons + sources +
// tranches de durée), pour l'affichage "Filtré par ..." de RecipesSection.
// `sources` : listRecipeSources(recettes), pour le nom exact des sources cochées.
export function describeActiveFilters(sort, sources = []) {
  const labels = [...(sort.categories || []), ...(sort.saisons || [])]
  for (const key of sort.sources || []) {
    labels.push(key === NO_SOURCE_KEY ? 'sans source' : describeSource(key, sources))
  }
  for (const [selected, ranges] of [
    [sort.prepRanges, PREP_TIME_RANGES],
    [sort.cookRanges, COOK_TIME_RANGES],
    [sort.restRanges, REST_TIME_RANGES],
  ]) {
    for (const key of selected || []) {
      const range = ranges.find(r => r.key === key)
      if (range) labels.push(range.label)
    }
  }
  for (const key of sort.glLevels || []) {
    const level = GL_FILTER_LEVELS.find(l => l.key === key)
    if (level) labels.push(`charge glycémique ${level.label.toLowerCase()}`)
  }
  for (const key of sort.fodmapLevels || []) {
    const level = FODMAP_FILTER_LEVELS.find(l => l.key === key)
    if (level) labels.push(`FODMAP ${level.label.toLowerCase()}`)
  }
  for (const key of sort.inflammationLevels || []) {
    const level = INFLAMMATION_FILTER_LEVELS.find(l => l.key === key)
    if (level) labels.push(`inflammation : ${level.label.toLowerCase()}`)
  }
  labels.push(...REGIMES.filter(r => sort.regimes?.includes(r.key)).map(r => r.label.toLowerCase()))
  return labels
}
