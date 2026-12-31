// ─────────────────────────────────────────────────────────────────────────────
// snack.js — « J'ai un petit creux » (page du jour). Fonctions pures, plus un
// petit état gardé sur l'appareil. Tiré des fiches Collation, Pulsions
// alimentaires et Satiété de l'utilisatrice.
//
// Garde-fous : on propose, on ne juge pas. Jamais de compteur d'envies, jamais
// d'invitation à sauter une collation ou un repas, et les calories restantes du
// jour ne limitent pas les propositions.
// ─────────────────────────────────────────────────────────────────────────────
import { getPortion } from './ciqualExplorer'
import { evaluateGl, memoGiProfile, roundPortionG } from './glycemic'
import { evaluateFodmap, memoFodmapProfile } from './fodmap'

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Aliments qui se mangent tels quels, par type : les trois propositions sont de
// types différents. `max` : grammage d'une collation. Premier type trouvé gagne.
const KINDS = [
  { key: 'noix', max: 30, re: /^(noix|amandes?|noisettes?|pistaches?|cacahuetes?|arachides?|melange de (noix|fruits a coque)|graines? de (courge|tournesol))\b/, not: /coco|muscade|saint-jacques|st-jacques/ },
  { key: 'laitage', max: 200, re: /^(yaourt|yogourt|skyr|fromage blanc|faisselle|petit-suisse|petits-suisses|kefir|lait fermente|specialite (laitiere|vegetale))/ },
  { key: 'fromage', max: 30, re: /^(fromage|comte|emmental|gruyere|beaufort|cantal|chevre|mozzarella|feta|tomme|gouda|edam|parmesan|brie|camembert|cottage)\b/ },
  { key: 'oeuf', max: 120, re: /^oeufs?\b.*\bdurs?\b/ },
  { key: 'proteine', max: 60, re: /^(jambon|blanc de (poulet|dinde)|sardines?|maquereaux?|thon|houmous|hoummous|edamame|tofu fume)\b/, not: /\bcrus?\b|\bcrue\b/ },
  { key: 'fruit', max: 200, re: /^(pommes?|poires?|oranges?|clementines?|mandarines?|kiwis?|bananes?|fraises?|framboises?|myrtilles?|mures?|abricots?|peches?|nectarines?|brugnons?|prunes?|cerises?|raisins?|ananas|mangues?|melon|pasteque|pamplemousse|figues?|grenade|compotes?)\b/, not: /terre/ },
  { key: 'legume', max: 200, re: /^(carottes?|concombres?|radis|tomates?|fenouil|celeri|poivrons?|avocats?|guacamole|brocolis?)\b/, not: /\bcuite?s?\b|rave|farcie?s?|concentre|pelee?s?/ },
  { key: 'pain', max: 50, re: /^pains?\b/, not: /epices|chocolat|\blait\b|perdu/ },
]
// Sucrés, gras ajoutés, ingrédients et plats : jamais une idée de collation ici.
const NOT_READY_RE = /poudre|farine|huile|\bjus\b|nectar|sirop|confite?s?|confiture|glace|sorbet|tarte|gateau|beignet|chips|puree d|deshydrat|\bsech|\bsecs?\b|\bseches?\b|sucree?s?\b|au sucre|caramel|chocolat|soupe|sauce|panee?s?|frite?s?|a cuire|surgele/
const SWEET_OK_RE = /non sucre|sans sucre|sans sucres/

export function snackKind(food) {
  const n = normalize(food?.alim_nom)
  if (!n || (NOT_READY_RE.test(n) && !(SWEET_OK_RE.test(n) && !/chocolat|confiture|sirop/.test(n)))) return null
  return KINDS.find(k => k.re.test(n) && !k.not?.test(n)) || null
}

export const MIN_FIBRES_G = 2.5
export const MIN_PROT_G = 5
const LOWISH = new Set(['low', 'likely-low'])

// Portion de collation : la portion déclarée, plafonnée au grammage du type.
function snackGrams(food, kind) {
  const p = getPortion(food)
  return roundPortionG(Math.min(p.declared ? p.g : Math.min(100, kind.max), kind.max))
}

// Favoris qui conviennent : { food, kind, grams, kcal, fibres, prot }. Des fibres
// ou des protéines, charge glycémique faible, et FODMAP faibles si `fodmap`.
export function snackCandidates(foods, { fodmap = false } = {}) {
  const seen = new Set()
  const out = []
  for (const food of foods || []) {
    const kind = snackKind(food)
    const name = normalize(food?.alim_nom)
    if (!kind || seen.has(name)) continue
    const grams = snackGrams(food, kind)
    const at = (v) => ((Number(v) || 0) * grams) / 100
    const fibres = at(food.fibres), prot = at(food.proteines)
    if (fibres < MIN_FIBRES_G && prot < MIN_PROT_G) continue
    if (evaluateGl(memoGiProfile(food), grams)?.level !== 'low') continue
    if (fodmap && !LOWISH.has(evaluateFodmap(memoFodmapProfile(food), grams)?.overall)) continue
    seen.add(name)
    out.push({ food, kind: kind.key, grams, kcal: Math.round(at(food.energie_kcal)), fibres, prot })
  }
  return out
}

// Trois idées au hasard, de types différents tant que c'est possible.
export function pickSnacks(candidates, { count = 3, rng = Math.random } = {}) {
  const pool = candidates.map(c => [rng(), c]).sort((a, b) => a[0] - b[0]).map(x => x[1])
  const out = []
  for (const c of pool) if (out.length < count && !out.some(o => o.kind === c.kind)) out.push(c)
  for (const c of pool) if (out.length < count && !out.includes(c)) out.push(c)
  return out
}

// ── Petits creux qui reviennent ─────────────────────────────────────────────
// `log` : vraies faims notées, [{ date: 'YYYY-MM-DD', min }] (min = minutes
// depuis minuit). Trois jours différents sur les 14 derniers, à une heure près
// → le repas d'avant est sans doute trop léger. null sinon.
export const RECUR_DAYS = 3
const RECUR_WINDOW_DAYS = 14
const RECUR_SPREAD_MIN = 60

export const mealBefore = (min) => (min < 720 ? 'petit-déjeuner' : min < 1140 ? 'déjeuner' : 'dîner')

export function recurringHunger(log, today, nowMin) {
  const age = (d) => Math.round((new Date(`${today}T12:00:00`) - new Date(`${d}T12:00:00`)) / 86400000)
  const near = (log || []).filter(x => age(x.date) >= 0 && age(x.date) < RECUR_WINDOW_DAYS
    && Math.abs(x.min - nowMin) <= RECUR_SPREAD_MIN && mealBefore(x.min) === mealBefore(nowMin))
  const days = new Set(near.map(x => x.date))
  return days.size >= RECUR_DAYS ? { meal: mealBefore(nowMin) } : null
}

// ── État gardé sur l'appareil ───────────────────────────────────────────────
//   hidden    : carte masquée (Profil > Page du jour)
//   waitUntil : fin de l'attente en cours, en ms
//   log       : vraies faims récentes (jamais les envies soudaines)
export const WAIT_MIN = 10
const EMPTY = { hidden: false, waitUntil: null, log: [] }
const keyFor = (userId) => `snack:${userId || 'anon'}`
const cache = new Map()
const listeners = new Set()

export const subscribeSnack = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }

export function readSnack(userId) {
  const key = keyFor(userId)
  if (!cache.has(key)) {
    let v = null
    try { v = JSON.parse(localStorage.getItem(key)) } catch { /* illisible : on repart à vide */ }
    cache.set(key, { ...EMPTY, ...(v && typeof v === 'object' ? v : {}), log: Array.isArray(v?.log) ? v.log : [] })
  }
  return cache.get(key)
}

export function writeSnack(userId, patch) {
  const next = { ...readSnack(userId), ...patch }
  cache.set(keyFor(userId), next)
  try { localStorage.setItem(keyFor(userId), JSON.stringify(next)) } catch { /* stockage plein ou bloqué */ }
  listeners.forEach(fn => fn())
}

// Une faim par jour et par heure : rouvrir la feuille ne compte pas deux fois.
export function addHunger(log, date, min) {
  if (log.some(x => x.date === date && Math.abs(x.min - min) <= RECUR_SPREAD_MIN)) return log
  return [...log, { date, min }].slice(-60)
}
