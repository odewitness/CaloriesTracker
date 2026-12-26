// ─────────────────────────────────────────────────────────────────────────────
// inflammation.js — score anti-inflammatoire (fonctions pures). Méthode, sources
// et limites : docs/score-anti-inflammatoire.md.
//
//   aliment          → étiquette en 5 niveaux, celle de son groupe ;
//   recette, repas,  → moyenne des notes de ses aliments, chacun pesant son
//   journée            nombre de portions, affichée sur 10 ;
//   semaine, période → score sur 100, d'après les repères nutritionnels
//                      français : ce qu'on mange assez et ce qu'on limite.
//
// Un aliment non classé n'est jamais compté comme neutre : il est laissé de
// côté et signalé. C'est un repère, pas un conseil médical.
// ─────────────────────────────────────────────────────────────────────────────
import { ciqualInflammationGroup } from './inflammationCiqual'
import { getInflammationGroup, INFLAMMATION_KEYWORDS } from './inflammationData'
import { recipeGlRows, recipePortionG } from './glycemic'

// ── Réglages (settings.inflammation) ────────────────────────────────────────
export const INFLAMMATION_DEFAULTS = { enabled: false }

export function mergeInflammationSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  return { ...INFLAMMATION_DEFAULTS, ...s }
}

// ── Niveaux ─────────────────────────────────────────────────────────────────
export const INFLAMMATION_LEVELS = ['anti2', 'anti1', 'neutral', 'pro1', 'pro2']
export const INFLAMMATION_LEVEL_LABEL = {
  anti2: 'Anti-inflammatoire',
  anti1: 'Plutôt anti-inflammatoire',
  neutral: 'Neutre ou discuté',
  pro1: 'Plutôt pro-inflammatoire',
  pro2: 'Pro-inflammatoire',
  unknown: 'Non classé',
}
// Pour les pastilles de listes, où la place manque.
export const INFLAMMATION_LEVEL_SHORT = {
  anti2: 'Anti-inflam.', anti1: 'Plutôt anti', neutral: 'Neutre',
  pro1: 'Plutôt pro', pro2: 'Pro-inflam.', unknown: 'Non classé',
}

export function averageLevel(avg) {
  if (avg == null) return 'unknown'
  if (avg >= 1.2) return 'anti2'
  if (avg >= 0.4) return 'anti1'
  if (avg > -0.4) return 'neutral'
  if (avg > -1.2) return 'pro1'
  return 'pro2'
}

// Moyenne (−2 à +2) → note sur 10.
export function noteOf10(avg) {
  return avg == null ? null : ((avg + 2) / 4) * 10
}

const oneDecimal = (n) => (Math.round(n * 10) / 10).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: 1 })

export function formatNote(avg) {
  return avg == null ? '—' : `${oneDecimal(noteOf10(avg))}/10`
}

// ── Groupe d'un aliment ─────────────────────────────────────────────────────
const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’]/g, "'")

export function guessGroupFromName(name) {
  const n = normalize(name)
  if (!n) return null
  const hit = INFLAMMATION_KEYWORDS.find(k => k.re.test(n) && !k.unless?.test(n))
  return hit ? hit.group : null
}

// Par priorité : table Ciqual ; groupe choisi dans la fiche de l'aliment perso ;
// mots-clés du nom. `via` : 'table' | 'user' | 'name'. null = non classé.
export function lookupInflammationGroup({ source, refId, name, customGroup }) {
  const src = source || 'ciqual'
  if (src === 'recette') return null
  if (src === 'ciqual' && refId != null) {
    const g = getInflammationGroup(ciqualInflammationGroup(refId))
    if (g) return { group: g, via: 'table' }
  }
  const chosen = src === 'custom' ? getInflammationGroup(customGroup) : null
  if (chosen) return { group: chosen, via: 'user' }
  const guessed = getInflammationGroup(guessGroupFromName(name))
  return guessed ? { group: guessed, via: 'name' } : null
}

// Objet aliment (explorateur, FoodPicker, entryToFood).
export function foodInflammation(food, customGroup = undefined) {
  if (!food || food._source === 'recette') return null
  return lookupInflammationGroup({
    source: food._source,
    refId: food.alim_code ?? food.id,
    name: food.alim_nom || food.nom || food.food_name,
    customGroup: customGroup !== undefined ? customGroup : food.groupe_inflammation,
  })
}

const foodMemo = new WeakMap()
export function memoFoodInflammation(food) {
  if (!food || typeof food !== 'object') return null
  if (!foodMemo.has(food)) foodMemo.set(food, foodInflammation(food))
  return foodMemo.get(food)
}

// Niveau d'un aliment : une des 5 étiquettes, 'unknown', ou null si on ne le
// note jamais (eau, sel, alcool…).
export function foundLevel(found) {
  if (!found) return 'unknown'
  return found.group.score == null ? null : averageLevel(found.group.score)
}

// ── Lignes du journal, ingrédients ──────────────────────────────────────────
// Contexte chargé par useInflammationContext :
//   customGroups : Map id d'aliment perso → groupe choisi (ou null) ;
//   recipes      : Map id de recette → { recette, ingredients }.
const EMPTY_CTX = { customGroups: new Map(), recipes: new Map() }

function lookupRow(row, ctx) {
  return lookupInflammationGroup({
    source: row.food_source,
    refId: row.food_ref_id,
    name: row.food_name,
    customGroup: row.food_source === 'custom' && row.food_ref_id != null
      ? ctx.customGroups?.get(String(row.food_ref_id)) : undefined,
  })
}

// Ingrédients d'une ligne « recette », à l'échelle de la quantité mangée.
// `ingredients_detail` : grammages corrigés au moment de l'ajout ; ils gardent
// leurs proportions, le poids mangé fixe l'échelle.
function recipeRows(row, ctx) {
  const data = row.food_ref_id != null ? ctx.recipes?.get(String(row.food_ref_id)) : null
  const qty = Number(row.qty_g) || 0
  if (!data || !(qty > 0)) return null
  let ingredients = data.ingredients || []
  const snapshot = (row.ingredients_detail || []).filter(i => Number(i.qty_g) > 0)
  if (snapshot.length) {
    const byName = new Map()
    for (const s of snapshot) byName.set(s.food_name, [...(byName.get(s.food_name) || []), Number(s.qty_g)])
    const snapSum = snapshot.reduce((s, i) => s + Number(i.qty_g), 0)
    const rawSum = ingredients.reduce((s, i) => s + (Number(i.qty_g) || 0), 0)
    ingredients = ingredients.map(i => {
      const fixed = byName.get(i.food_name)?.shift()
      return fixed == null ? i : { ...i, qty_g: (fixed / snapSum) * rawSum }
    })
  }
  const rows = recipeGlRows({ ...data, ingredients }, qty)
  return rows.length ? rows : null
}

// Évalue une ligne : { level, score, portions, group, via } ou, pour une
// recette, { level, score, portions, parts }. `portions` = poids dans la note.
export function evaluateRow(row, ctx = EMPTY_CTX, depth = 0) {
  if (row?.food_source === 'recette') {
    const rows = depth < 3 ? recipeRows(row, ctx) : null
    if (!rows) return { level: 'unknown', score: null, portions: 0 }
    const parts = sumInflammation(rows, ctx, depth + 1)
    return { level: parts.level, score: parts.avg, portions: parts.portions, parts }
  }
  const found = lookupRow(row, ctx)
  const level = foundLevel(found)
  const group = found?.group || null
  const portions = group?.counted ? (Number(row.qty_g) || 0) / group.portion : 0
  return { level, score: group?.score ?? null, portions, group, via: found?.via }
}

// Moyenne d'une liste de lignes (repas, journée, recette, repas type).
//   avg / level   : null / 'unknown' si rien n'est noté ;
//   portions      : total des portions notées ;
//   byId          : évaluation de chaque ligne ;
//   groups        : { [groupe]: { portions, grams } }, recettes dépliées ;
//   foods         : aliments triés par influence sur la note (recettes dépliées) ;
//   unknown       : noms des aliments non classés ;
//   incomplete    : une part notable du poids n'est pas classée, la note est fragile.
export const INCOMPLETE_SHARE = 0.3

export function sumInflammation(rows, ctx = EMPTY_CTX, depth = 0) {
  const out = { avg: null, level: 'unknown', portions: 0, points: 0, byId: {}, groups: {}, foods: [], unknown: [], knownG: 0, unknownG: 0 }
  const addGroup = (key, portions, grams) => {
    const g = (out.groups[key] ??= { portions: 0, grams: 0 })
    g.portions += portions
    g.grams += grams
  }
  for (const row of rows || []) {
    const ev = evaluateRow(row, ctx, depth)
    if (row.id != null) out.byId[row.id] = ev
    const qty = Number(row.qty_g) || 0
    if (ev.parts) {
      out.portions += ev.parts.portions
      out.points += ev.parts.points
      out.knownG += ev.parts.knownG
      out.unknownG += ev.parts.unknownG
      out.foods.push(...ev.parts.foods)
      out.unknown.push(...ev.parts.unknown)
      for (const [k, g] of Object.entries(ev.parts.groups)) addGroup(k, g.portions, g.grams)
      continue
    }
    if (ev.level === 'unknown') {
      if (qty > 0) { out.unknown.push(row.food_name); out.unknownG += qty }
      continue
    }
    if (!ev.group || !(qty > 0)) continue
    addGroup(ev.group.key, qty / (ev.group.portion || Infinity), qty)
    if (!ev.group.counted) continue
    out.knownG += qty
    out.portions += ev.portions
    out.points += ev.score * ev.portions
    out.foods.push({ name: row.food_name, score: ev.score, points: ev.score * ev.portions, level: ev.level })
  }
  if (out.portions > 0) {
    out.avg = out.points / out.portions
    out.level = averageLevel(out.avg)
  }
  out.empty = out.portions === 0 && out.unknown.length === 0
  out.incomplete = out.unknownG > 0 && out.unknownG / (out.unknownG + out.knownG) > INCOMPLETE_SHARE
  return out
}

// Aliments qui tirent la note vers le haut (sign 1) ou vers le bas (sign −1),
// sans doublon, du plus influent au moins influent.
export function topFoods(sum, sign, max = 3) {
  const byName = new Map()
  for (const f of sum?.foods || []) {
    if (f.points * sign > 0) byName.set(f.name, (byName.get(f.name) || 0) + f.points * sign)
  }
  return [...byName].sort((a, b) => b[1] - a[1]).slice(0, max).map(([name]) => name)
}

// Texte court : « Anti-inflam. 7,8/10 ». null s'il n'y a rien à noter.
export function inflammationSumText(sum) {
  if (!sum || sum.empty) return null
  if (sum.avg == null) return 'Score inconnu'
  return `Inflam. ${formatNote(sum.avg)}`
}

// Note d'une recette pour le tri et le filtre : la note est une moyenne, elle
// ne dépend pas du nombre de portions. null sans ingrédient noté.
export function recipeInflammation(ingredients, ctx) {
  if (!ingredients?.length) return null
  const sum = sumInflammation(ingredients, ctx)
  return { avg: sum.avg, level: sum.incomplete ? 'unknown' : sum.level }
}

export { recipePortionG }

export function evaluateDayInflammation(entries, mealOrder, ctx = EMPTY_CTX) {
  const meals = {}
  for (const m of mealOrder) meals[m] = sumInflammation((entries || []).filter(e => e.meal === m), ctx)
  const day = sumInflammation((entries || []).filter(e => mealOrder.includes(e.meal)), ctx)
  // Une journée compte dans la semaine si au moins deux repas sont notés : un
  // seul café enregistré ferait croire à un jour sans légumes.
  day.mealsNoted = mealOrder.filter(m => meals[m].portions > 0).length
  return { meals, day }
}

// ── Score d'une semaine (ou d'une période), sur 100 ─────────────────────────
// Repères : recommandations françaises (5 fruits et légumes par jour,
// légumes secs 2 fois par semaine, une petite poignée de fruits à coque, un
// féculent complet par jour, du poisson gras chaque semaine, 150 g de
// charcuterie et 500 g de viande rouge au plus). Les autres (`own: true`) sont
// des choix de l'app, faute de chiffre officiel.
//
// kind 'more' : tous les points à `target`, proportionnel en dessous.
// kind 'less' : tous les points jusqu'à `max`, plus aucun à partir de `zero`.
// Quantités ramenées à 7 jours, en portions (grammes si unit = 'g').
export const MIN_WEEK_DAYS = 3
export const MIN_MEALS_PER_DAY = 2

export const WEEK_CRITERIA = [
  { key: 'legumes', kind: 'more', points: 10, target: 21, label: 'Légumes', goal: '3 portions par jour', groups: ['legumes_verts', 'legumes_orange', 'legumes', 'tomate', 'plat_plus'],
    tip: 'Ajoute une portion de légumes à un repas qui n’en a pas.', fodmap: 'Ail, oignon, poireau, chou-fleur et champignons de Paris sont riches en FODMAP ; courgette, carotte, haricot vert et épinard passent mieux.' },
  { key: 'verts_orange', kind: 'more', points: 8, target: 7, label: 'Légumes-feuilles, choux ou légumes orange', goal: '1 portion par jour', own: true, groups: ['legumes_verts', 'legumes_orange'],
    tip: 'Pense aux épinards, à la salade, à la carotte ou à la courge : ce sont les légumes sur lesquels les sources sont le plus d’accord.' },
  { key: 'fruits', kind: 'more', points: 8, target: 14, label: 'Fruits', goal: '2 portions par jour', groups: ['pommes_baies', 'fruits'],
    tip: 'Un fruit entier en collation ou en dessert, baies et pommes en tête.', fodmap: 'Pomme, poire, cerise et mangue sont riches en FODMAP ; fraise, kiwi, orange et myrtille passent mieux.' },
  { key: 'legumineuses', kind: 'more', points: 7, target: 2, label: 'Légumineuses ou soja', goal: '2 fois par semaine', groups: ['legumineuses', 'soja'],
    tip: 'Lentilles, pois chiches ou haricots secs deux fois dans la semaine.', fodmap: 'Les légumineuses sont riches en FODMAP : petite portion en conserve bien rincée, ou tofu ferme, mieux toléré.' },
  { key: 'noix', kind: 'more', points: 7, target: 7, label: 'Fruits à coque et graines', goal: 'une petite poignée par jour', groups: ['noix'],
    tip: 'Une petite poignée de noix ou d’amandes, ou des graines dans un yaourt.', fodmap: 'Noix de cajou et pistaches sont riches en FODMAP ; noix, noix de pécan et graines de courge passent mieux.' },
  { key: 'completes', kind: 'more', points: 8, target: 7, label: 'Céréales complètes', goal: '1 portion par jour', groups: ['cereales_completes'],
    tip: 'Remplace un féculent blanc par sa version complète.', fodmap: 'Blé et seigle sont riches en FODMAP ; quinoa, riz complet, sarrasin et avoine passent mieux.' },
  { key: 'poisson_gras', kind: 'more', points: 7, target: 1, label: 'Poisson gras', goal: '1 fois par semaine', groups: ['poisson_gras'],
    tip: 'Sardines, maquereau, hareng ou saumon une fois dans la semaine.' },
  { key: 'huiles', kind: 'more', points: 5, target: 7, label: 'Huile d’olive, colza ou noix', goal: 'une cuillère à soupe par jour', own: true, groups: ['huile_olive', 'huiles_omega3'],
    tip: 'Prends l’huile d’olive ou de colza à la place du beurre et de la crème.' },
  { key: 'charcuterie', kind: 'less', points: 10, max: 150, zero: 450, unit: 'g', label: 'Charcuterie', goal: '150 g par semaine au plus', groups: ['charcuterie'],
    tip: 'Remplace une charcuterie par de la volaille, des œufs ou du poisson.' },
  { key: 'viande_rouge', kind: 'less', points: 5, max: 500, zero: 1000, unit: 'g', label: 'Viande rouge', goal: '500 g par semaine au plus', groups: ['viande_rouge'],
    tip: 'Remplace une viande rouge par du poisson, de la volaille ou des légumineuses.' },
  { key: 'sucre', kind: 'less', points: 10, max: 5, zero: 21, label: 'Produits et boissons sucrés', goal: '5 portions par semaine au plus', own: true, groups: ['sucre_ajoute', 'desserts_sucres', 'confiseries', 'boissons_sucrees', 'laitages_sucres', 'cereales_sucrees'],
    tip: 'Garde le sucré que tu préfères et remplace le reste par un fruit ou du chocolat noir.' },
  { key: 'raffines', kind: 'less', points: 10, max: 7, zero: 25, label: 'Pain blanc, pâtes et riz blancs', goal: '1 portion par jour au plus', own: true, groups: ['feculents_raffines'],
    tip: 'Passe une partie du pain, des pâtes ou du riz en version complète.' },
  { key: 'industriels', kind: 'less', points: 5, max: 2, zero: 8, label: 'Fritures, sauces et plats gras', goal: '2 portions par semaine au plus', own: true, groups: ['frits_sales', 'plat_moins', 'sauces'],
    tip: 'Une friture ou un plat tout prêt de moins fait déjà monter la note.' },
]

export const WEEK_LEVELS = [
  { min: 75, key: 'anti2', label: 'Très favorable' },
  { min: 60, key: 'anti1', label: 'Plutôt favorable' },
  { min: 45, key: 'neutral', label: 'Moyen' },
  { min: 30, key: 'pro1', label: 'Peu favorable' },
  { min: 0, key: 'pro2', label: 'Défavorable' },
]

export function weekLevel(score) {
  return WEEK_LEVELS.find(l => Math.round(score) >= l.min) || WEEK_LEVELS[WEEK_LEVELS.length - 1]
}

export const isDayCounted = (day) => !!day && day.mealsNoted >= MIN_MEALS_PER_DAY

// `days` : liste de evaluateDayInflammation(...).day, jours exclus déjà retirés.
// Renvoie { days, score: null, missing } tant qu'il manque des jours, sinon
// { days, score, level, criteria: [{ ...critère, value, earned, lost }], avg,
//   unknown, incomplete }.
export function periodInflammation(days) {
  const counted = (days || []).filter(isDayCounted)
  const n = counted.length
  if (n < MIN_WEEK_DAYS) return { days: n, score: null, missing: MIN_WEEK_DAYS - n }
  const total = (keys, unit) => counted.reduce((s, d) => s + keys.reduce((x, k) => x + (d.groups[k]?.[unit === 'g' ? 'grams' : 'portions'] || 0), 0), 0)
  const criteria = WEEK_CRITERIA.map(c => {
    const value = (total(c.groups, c.unit) * 7) / n
    const share = c.kind === 'more'
      ? Math.min(1, value / c.target)
      : Math.min(1, Math.max(0, (c.zero - value) / (c.zero - c.max)))
    const earned = c.points * share
    return { ...c, value, share, earned, lost: c.points - earned }
  })
  const score = criteria.reduce((s, c) => s + c.earned, 0)
  const portions = counted.reduce((s, d) => s + d.portions, 0)
  const unknownG = counted.reduce((s, d) => s + d.unknownG, 0)
  const knownG = counted.reduce((s, d) => s + d.knownG, 0)
  return {
    days: n,
    score,
    level: weekLevel(score),
    criteria,
    avg: portions > 0 ? counted.reduce((s, d) => s + d.points, 0) / portions : null,
    unknown: [...new Set(counted.flatMap(d => d.unknown))],
    unknownShare: unknownG + knownG > 0 ? unknownG / (unknownG + knownG) : 0,
  }
}

// Valeur d'un critère en clair : « 2,1 portions par jour », « 180 g par semaine ».
export function criterionValueText(c) {
  if (c.unit === 'g') return `${Math.round(c.value)} g par semaine`
  const plural = (v) => (v >= 2 ? 'portions' : 'portion')
  const daily = c.kind === 'more' ? c.target >= 7 : c.max >= 7
  if (daily) {
    const v = Math.round((c.value / 7) * 10) / 10
    return `${oneDecimal(v)} ${plural(v)} par jour`
  }
  const v = Math.round(c.value * 10) / 10
  return `${oneDecimal(v)} ${plural(v)} par semaine`
}

// Les changements qui rapporteraient le plus de points. `fodmap` : l'affichage
// FODMAP est activé, on ajoute alors la mise en garde du critère.
export function weekSuggestions(period, { fodmap = false, max = 2 } = {}) {
  if (period?.score == null) return []
  return [...period.criteria]
    .filter(c => c.lost >= 1.5)
    .sort((a, b) => b.lost - a.lost)
    .slice(0, max)
    .map(c => ({ key: c.key, label: c.label, gain: Math.round(c.lost), text: c.tip, warning: fodmap ? c.fodmap || null : null }))
}

// Moyennes par semaine (lundi) d'une période, pour la tendance de l'Historique.
// `byDate` : { [date]: day }. Une semaine sans assez de jours notés est omise.
export function weeklyTrend(byDate, dateKeys) {
  const weeks = new Map()
  for (const d of dateKeys) {
    const date = new Date(`${d}T12:00:00Z`)
    date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7))
    const monday = date.toISOString().slice(0, 10)
    weeks.set(monday, [...(weeks.get(monday) || []), byDate[d]])
  }
  return [...weeks].sort((a, b) => a[0].localeCompare(b[0]))
    .map(([monday, days]) => ({ monday, ...periodInflammation(days) }))
    .filter(w => w.score != null)
}

// ── Filtre de l'explorateur ─────────────────────────────────────────────────
export function passesInflammationFilter(food, levels) {
  return levels.includes(foundLevel(memoFoodInflammation(food)))
}
