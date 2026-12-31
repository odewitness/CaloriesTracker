// ─────────────────────────────────────────────────────────────────────────────
// fodmapReintro.js — réintroduction guidée des FODMAP (docs/fodmap.md §11).
// Fonctions pures.
//
// Une famille à la fois, trois jours de suite à dose croissante, puis une pause.
// Rythme : Monash, « Step 2 Reintroduction ». Doses et conduite à tenir selon les
// symptômes : fiches des hôpitaux de Cambridge (CUH) et de Liverpool (NHS).
//   aucun symptôme ou légers → dose suivante ;
//   moyens ou forts          → arrêt, la dose précédente reste la dose tolérée.
//
// Enregistré dans settings.fodmap.reintro :
//   { ack, strictSince, useTolerance, tests: [{
//       id, key, food, steps: [{ date, symptom }], end, tolerated }] }
//   steps[i].symptom : null (pas encore noté), 0 aucun, 1 légers, 2 moyens, 3 forts
//   end : date de fin ; tolerated : nombre de doses tolérées (0 à 3)
// ─────────────────────────────────────────────────────────────────────────────
import { addDaysStr } from './sleep'

export const SYMPTOM_LEVELS = [
  { value: 0, label: 'Aucun' },
  { value: 1, label: 'Légers' },
  { value: 2, label: 'Moyens' },
  { value: 3, label: 'Forts' },
]
const STOP_AT = 2

// `grams` : FODMAP apportés par chacune des trois doses, en g. Devient le seuil
// personnel de la famille (celui de l'aliment testé s'il en a un). Calculé avec les teneurs de fodmapData.js, ou, pour le
// fructose, le sorbitol, le céleri et le blé, 1, 2 et 3 fois le seuil général : une borne
// prudente, la teneur réelle de ces doses étant plus élevée ou mal connue.
export const REINTRO_TESTS = [
  {
    key: 'lactose', group: 'lactose', label: 'Lactose', examples: 'lait, yaourt, fromage frais',
    grams: [6, 12, 18],
    foods: [
      { key: 'lait', label: 'Lait de vache', doses: ['125 ml', '250 ml', '375 ml'] },
      { key: 'yaourt', label: 'Yaourt nature', doses: ['1 pot (125 g)', '2 pots', '3 pots'], grams: [4.5, 9, 13.5] },
    ],
  },
  {
    key: 'fructose', group: 'fructose', label: 'Fructose', examples: 'miel, mangue, jus de fruits',
    grams: [0.4, 0.8, 1.2],
    foods: [
      { key: 'miel', label: 'Miel', doses: ['1 c. à café', '2 c. à café', '3 c. à café'] },
      { key: 'mangue', label: 'Mangue', doses: ['un quart', 'une moitié', 'trois quarts'] },
    ],
  },
  {
    key: 'sorbitol', group: 'polyols', label: 'Sorbitol', examples: 'abricot, cerise, pomme, poire',
    grams: [0.2, 0.4, 0.6],
    foods: [
      { key: 'abricot', label: 'Abricots frais ou surgelés', doses: ['1 (40 g)', '2 (80 g)', '3 (120 g)'] },
      { key: 'cerise', label: 'Cerises fraîches ou surgelées', doses: ['40 g', '80 g', '120 g'] },
    ],
  },
  {
    key: 'mannitol', group: 'polyols', label: 'Mannitol', examples: 'champignon, céleri, chou-fleur',
    grams: [0.4, 0.8, 1.2],
    foods: [
      { key: 'champignon', label: 'Champignons', doses: ['20 g', '40 g', '60 g'] },
      { key: 'celeri', label: 'Céleri branche', doses: ['25 g', '50 g', '75 g'], grams: [0.2, 0.4, 0.6] },
    ],
  },
  {
    key: 'gos', group: 'oligo', label: 'Légumes secs (GOS)', examples: 'pois chiches, lentilles, haricots',
    grams: [0.08, 0.16, 0.24],
    foods: [
      { key: 'pois_chiches', label: 'Pois chiches en conserve, rincés', doses: ['40 g', '80 g', '120 g'] },
      { key: 'haricots', label: 'Haricots rouges en conserve, rincés', doses: ['40 g', '80 g', '120 g'], grams: [0.14, 0.28, 0.42] },
    ],
  },
  {
    key: 'ble', group: 'oligo', label: 'Blé (fructanes)', examples: 'pain, pâtes, semoule', gluten: true,
    grams: [0.3, 0.6, 0.9],
    foods: [
      { key: 'pates', label: 'Pâtes cuites', doses: ['5 c. à soupe', '10 c. à soupe', '15 c. à soupe'] },
      { key: 'pain', label: 'Pain de blé', doses: ['1 tranche', '2 tranches', '3 tranches'] },
    ],
  },
  {
    key: 'oignon', group: 'oligo', label: 'Oignon (fructanes)', examples: 'oignon, échalote',
    grams: [0.22, 0.45, 0.67],
    foods: [{ key: 'oignon', label: 'Oignon, cru ou cuit', doses: ['1 c. à soupe', '2 c. à soupe', '3 c. à soupe'] }],
  },
  {
    key: 'ail', group: 'oligo', label: 'Ail (fructanes)', examples: 'ail cru ou cuit',
    grams: [0.2, 0.35, 0.53],
    foods: [{ key: 'ail', label: 'Ail, cru ou cuit', doses: ['un quart de gousse', 'une demi-gousse', 'trois quarts de gousse'] }],
  },
]
export const reintroTest = (key) => REINTRO_TESTS.find(t => t.key === key) || null
export const reintroFood = (test) => {
  const def = reintroTest(test?.key)
  return def?.foods.find(f => f.key === test.food) || def?.foods[0] || null
}

export const REINTRO_DEFAULTS = { ack: false, strictSince: null, useTolerance: false, tests: [] }

export function mergeReintro(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  return {
    ...REINTRO_DEFAULTS, ...r,
    tests: (Array.isArray(r.tests) ? r.tests : []).filter(t => reintroTest(t?.key) && Array.isArray(t.steps)),
  }
}

const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000)

export const runningTest = (reintro) => reintro.tests.find(t => !t.end) || null

// Dernier résultat de chaque famille (un test refait remplace l'ancien).
export function reintroResults(reintro) {
  const out = {}
  for (const t of [...reintro.tests].filter(x => x.end).sort((a, b) => (a.end < b.end ? -1 : 1))) out[t.key] = t
  return out
}

// Doses tolérées : celles d'avant les premiers symptômes moyens ou forts.
export function toleratedDoses(steps) {
  const i = steps.findIndex(s => (s.symptom ?? 0) >= STOP_AT)
  return i < 0 ? steps.filter(s => s.symptom != null).length : i
}

// Où en est le test en cours. `action` :
//   'rate'   noter les symptômes de la dernière dose
//   'eat'    prendre la dose `dose` (0 à 2) aujourd'hui
//   'wait'   dose du jour prise et notée : la suite demain
//   'stop'   symptômes moyens ou forts : arrêter
//   'finish' trois doses prises et notées, au plus tôt le lendemain
// `gap` : jours sautés depuis la dernière dose.
export function testStatus(test, today) {
  const { steps } = test
  const last = steps[steps.length - 1]
  if (!last) return { action: 'eat', dose: 0, gap: 0 }
  const since = daysBetween(last.date, today)
  const gap = Math.max(0, since - 1)
  if ((last.symptom ?? 0) >= STOP_AT) return { action: 'stop', dose: steps.length - 1, gap: 0 }
  if (last.symptom == null) return { action: 'rate', dose: steps.length - 1, gap: 0 }
  if (since < 1) return { action: 'wait', dose: Math.min(2, steps.length), gap: 0 }
  if (steps.length >= 3) return { action: 'finish', dose: 2, gap: 0 }
  return { action: 'eat', dose: steps.length, gap }
}

const patchTest = (reintro, id, fn) => ({ ...reintro, tests: reintro.tests.map(t => (t.id === id ? fn(t) : t)) })

export function startTest(reintro, { id, key, food }) {
  if (runningTest(reintro) || !reintroTest(key)) return reintro
  return { ...reintro, tests: [...reintro.tests, { id, key, food, steps: [], end: null, tolerated: null }] }
}
export const takeDose = (reintro, id, date) => patchTest(reintro, id, t => (
  t.steps.length >= 3 || t.steps.some(s => s.date === date) ? t : { ...t, steps: [...t.steps, { date, symptom: null }] }))
export const rateDose = (reintro, id, index, symptom) => patchTest(reintro, id, t => (
  { ...t, steps: t.steps.map((s, i) => (i === index ? { ...s, symptom } : s)) }))
export const undoDose = (reintro, id) => patchTest(reintro, id, t => ({ ...t, steps: t.steps.slice(0, -1) }))
export const finishTest = (reintro, id, date) => patchTest(reintro, id, t => (
  { ...t, end: date, tolerated: toleratedDoses(t.steps) }))
export const removeTest = (reintro, id) => ({ ...reintro, tests: reintro.tests.filter(t => t.id !== id) })

// Pause avant le test suivant, comptée depuis la dernière dose : 2 jours sans
// symptôme, 3 sinon. null = aucun test terminé.
export function nextTestDate(reintro) {
  const done = reintro.tests.filter(t => t.end && t.steps.length)
  if (!done.length) return null
  const last = done.reduce((a, b) => (b.steps[b.steps.length - 1].date > a.steps[a.steps.length - 1].date ? b : a))
  const pause = last.steps.some(s => (s.symptom ?? 0) > 0) ? 3 : 2
  return addDaysStr(last.steps[last.steps.length - 1].date, pause + 1)
}

// Durée de la phase stricte (2 à 6 semaines). null = date inconnue.
export function strictPhase(reintro, today) {
  if (!reintro.strictSince) return null
  const days = daysBetween(reintro.strictSince, today)
  if (days < 0) return null
  return { days, weeks: Math.floor(days / 7), state: days < 14 ? 'early' : days > 42 ? 'long' : 'ok' }
}

export function resultText(test) {
  const food = reintroFood(test)
  if (test.tolerated === 0) return 'Gêne dès la première dose'
  return `${test.tolerated >= 3 ? 'Bien toléré' : 'Toléré'} jusqu’à ${food.doses[test.tolerated - 1]}`
}

// ── Tolérances ──────────────────────────────────────────────────────────────
// { [testKey]: { grams, full } } : dose tolérée en g de FODMAP ; full = les trois
// doses sont passées. null = rien à adapter.
export function reintroTolerance(reintro) {
  if (!reintro?.useTolerance) return null
  const out = {}
  for (const [key, t] of Object.entries(reintroResults(reintro))) {
    if (t.tolerated > 0) out[key] = { grams: (reintroFood(t).grams || reintroTest(key).grams)[t.tolerated - 1], full: t.tolerated >= 3 }
  }
  return Object.keys(out).length ? out : null
}

const normalize = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Les fructanes se testent aliment par aliment : bien digérer le pain ne dit
// rien de l'ail. Autre source de fructanes : il faut les trois.
function fructanTests(name) {
  const n = normalize(name)
  const out = []
  if (/\bail\b/.test(n)) out.push('ail')
  if (/\b(oignons?|echalotes?|ciboules?)\b/.test(n)) out.push('oignon')
  if (/(\bble\b|froment|epeautre|\bpain|pates|spaghetti|macaroni|semoule|couscous|boulgour|farine|biscotte|brioche|croissant|biscuit|gateau|pizza)/.test(n)
    && !/(seigle|orge|sarrasin|\briz\b|\bmais\b|chataigne|pois chiche|sans gluten)/.test(n)) out.push('ble')
  return out.length ? out : ['ail', 'oignon', 'ble']
}

// Tests qui couvrent un sous-groupe chiffré ou un mot repéré dans le nom ou les
// ingrédients. null = jamais couvert (inuline, édulcorants : doses trop fortes).
function testsFor(group, part, name) {
  if (group === 'lactose' || group === 'fructose') return [group]
  if (part === 'fructanes') return fructanTests(name)
  if (part === 'GOS' || part === 'légumineuses') return ['gos']
  if (part === 'sorbitol' || part === 'mannitol') return [part]
  if (part === 'ail ou oignon') return ['ail', 'oignon']
  if (part === 'blé, seigle ou orge') return ['ble']
  if (part === 'inuline / FOS' || part === 'polyols (édulcorants)') return null
  return group === 'polyols' ? ['sorbitol', 'mannitol'] : ['gos', 'ail', 'oignon', 'ble']
}

// Profil d'un aliment (fodmap.js) avec les seuils personnels. Un seuil ne fait
// que monter. Une famille qui mélange deux sous-groupes reçoit le seuil qui
// respecte la limite de chacun : chaque part compte pour quantité ÷ son seuil.
export function applyTolerance(profile, tolerance, name) {
  if (!profile || !tolerance) return profile
  const allow = (group, part) => {
    const tests = testsFor(group, part, name)
    if (!tests || tests.some(t => !tolerance[t])) return null
    return { grams: Math.min(...tests.map(t => tolerance[t].grams)), full: tests.every(t => tolerance[t].full) }
  }
  const groups = {}
  for (const [key, g] of Object.entries(profile.groups)) {
    const next = { ...g }
    const parts = g.parts.length ? g.parts : [{ label: null, value: g.value }]
    if (g.value > 0) {
      const load = parts.reduce((s, p) => s + (p.value || 0) / Math.max(g.threshold, allow(key, p.label)?.grams || 0), 0)
      const threshold = g.value / load
      if (threshold > g.threshold * 1.001) { next.threshold = threshold; next.personal = true }
    }
    // Présence sans quantité : rassurant seulement si les trois doses sont passées.
    if (g.keyword?.every(k => allow(key, k)?.full)) { next.keyword = null; next.personal = true; next.tolerated = true }
    groups[key] = next
  }
  return { ...profile, groups, personal: Object.values(groups).some(g => g.personal) }
}

// ── État partagé ────────────────────────────────────────────────────────────
// Derniers réglages FODMAP lus ou enregistrés (useSettings) : les écrans déjà
// ouverts se recalculent, et buildFodmapProfile lit la tolérance ici.
let current = { reintro: REINTRO_DEFAULTS, tolerance: null }
let signature = ''
const listeners = new Set()
export function syncReintro(fodmap) {
  const reintro = mergeReintro(fodmap?.reintro)
  const next = JSON.stringify(reintro)
  if (next === signature) return
  signature = next
  current = { reintro, tolerance: reintroTolerance(reintro) }
  listeners.forEach(fn => fn())
}
export const reintroState = () => current
export const subscribeReintro = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }

// Calcul avec les seuils généraux (corrélations de l'onglet Digestion).
export function withGeneralThresholds(fn) {
  const saved = current
  current = { ...current, tolerance: null }
  try { return fn() } finally { current = saved }
}
