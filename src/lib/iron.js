// ─────────────────────────────────────────────────────────────────────────────
// iron.js — conseils pour mieux absorber le fer, à partir de ce qui est noté.
//
// Le fer des végétaux est peu absorbé seul ; la vitamine C prise au même repas
// l'aide, le thé et le café le gênent (pris une heure après, nettement moins).
// Une viande ou un poisson au même repas aide aussi : on ne conseille rien dans
// ce cas. On ne propose jamais de complément de fer.
//
// Fonctions pures : pas de date, pas de base de données.
// ─────────────────────────────────────────────────────────────────────────────
import { evaluateFodmap, memoFodmapProfile } from './fodmap'
import { getPortion, isSeasoningCategory } from './ciqualExplorer'
import { mergeReminder, hLabel } from './complementReminders'

// Seuils pratiques, pas des normes : sous 2 mg le repas n'est pas une vraie
// source de fer ; autour de 25 mg, la vitamine C a déjà un effet sensible.
export const IRON_MEAL_MIN_MG = 2
export const VITC_ENOUGH_MG = 25

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/’/g, "'")

const VEGGIE_RE = /vegetal|vegetarien|vegan|sans viande/
const MEAT_RE = /viande|boeuf|steak|\bveau\b|agneau|\bporc\b|mouton|entrecote|bavette|rumsteck|\bfoies?\b|rognon|boudin|gibier|lapin|canard|poulet|dinde|volaille|pintade|jambon|lardon|bacon|chorizo|sauciss|merguez|chipolata|charcuterie|\bpate de\b|terrine|bolognaise|carne\b|burger|nuggets|kebab|poisson|saumon|sardine|maquereau|hareng|anchois|truite|cabillaud|\bcolin\b|\blieu\b|merlu|merlan|\bthon\b|dorade|daurade|\bsole\b|crevette|gambas|\bmoules?\b(?! a)|saint.jacques|calamar|poulpe|crabe|homard|huitre|palourde|surimi|morue/
const ANIMAL_OTHER_RE = /\boeufs?\b|omelette|fromage|yaourt|\blait\b(?! (de|d'))|cacao|chocolat/
const PLANT_RE = /lentille|pois chiche|houmous|falafel|haricot|\bfeves?\b|pois casse|petits pois|tofu|tempeh|soja|epinard|quinoa|avoine|sarrasin|dahl|\bdal\b|vegetarien|vegetal|vegan/
const VITC_FOOD_RE = /orange|citron|clementine|mandarine|pamplemousse|kiwi|fraise|cassis|goyave|litchi|papaye|poivron|brocoli|chou-fleur|\bchou\b|vitamine c/
const TEA_COFFEE_RE = /\bthes?\b|\bcafes?\b|matcha|cappuccino|expresso|espresso/
const NOT_A_DRINK_RE = /glace|gateau|biscuit|yaourt|dessert|eclair|tiramisu|chocolat|bonbon|creme (au|cafe)|mousse/

const isMeat = (n) => MEAT_RE.test(n) && !VEGGIE_RE.test(n)

export function isTeaOrCoffee(name) {
  const n = normalize(name)
  return TEA_COFFEE_RE.test(n) && !NOT_A_DRINK_RE.test(n)
}

function mealIron(entries) {
  let ironMg = 0
  let vitC = 0
  let tea = false
  for (const e of entries) {
    const n = normalize(e.food_name)
    if (isMeat(n)) return null
    if (isTeaOrCoffee(e.food_name)) tea = true
    const fer = Number(e.fer) || 0
    // Une recette au nom muet (« Chili », « Lasagnes ») peut contenir de la
    // viande : mieux vaut se taire que donner un conseil faux.
    if (e.food_source === 'recette' && fer > 0 && !PLANT_RE.test(n)) return null
    if (!ANIMAL_OTHER_RE.test(n) || PLANT_RE.test(n)) ironMg += fer
    const c = Number(e.vit_c) || 0
    // Fiche sans vitamine C renseignée (0 par défaut) : on se fie au nom.
    vitC += c > 0 ? c : (VITC_FOOD_RE.test(n) && (Number(e.qty_g) || 0) >= 20 ? VITC_ENOUGH_MG : 0)
  }
  return { ironMg, vitC, tea }
}

// Dernier repas du jour qui mérite un conseil :
//   { meal, ironMg, needsVitC, hasTea } ou null.
export function ironMealTip(entries, mealOrder) {
  for (const meal of [...mealOrder].reverse()) {
    const list = (entries || []).filter(e => e.meal === meal)
    const m = list.length ? mealIron(list) : null
    if (!m || m.ironMg < IRON_MEAL_MIN_MG) continue
    const needsVitC = m.vitC < VITC_ENOUGH_MG
    if (!needsVitC && !m.tea) continue
    return { meal, ironMg: m.ironMg, needsVitC, hasTea: m.tea }
  }
  return null
}

// Favori à ajouter au repas : le plus riche en vitamine C pour une portion
// raisonnable. `foods` = aliments /100 g, compléments déjà retirés. Avec
// `fodmap`, on écarte ceux dont la portion est chargée en FODMAP.
export function pickVitCFood(foods, { fodmap = false } = {}) {
  const rows = []
  for (const food of foods || []) {
    const n = normalize(food?.alim_nom)
    if (!n || isSeasoningCategory(food.categorie) || /persil|ciboulette|coriandre|piment|poudre|seche|lyophilise/.test(n)) continue
    if (isMeat(n)) continue
    const grams = Math.min(getPortion(food).g, 200)
    const vitC = ((Number(food.vit_c) || 0) * grams) / 100
    const kcal = ((Number(food.energie_kcal) || 0) * grams) / 100
    if (vitC < VITC_ENOUGH_MG || kcal > 200) continue
    if (fodmap && ['high', 'moderate', 'likely-high'].includes(evaluateFodmap(memoFodmapProfile(food), grams)?.overall)) continue
    rows.push({ food, grams, vitC })
  }
  return rows.sort((a, b) => b.vitC - a.vitC)[0] || null
}

// ── Rappels de compléments : fer trop proche du calcium ou du magnésium ─────
export const MIN_GAP_HOURS = 2

const perDose = (a, key) => ((Number(a[key]) || 0) * getPortion(a).g) / 100
const isIronSupplement = (a) => perDose(a, 'fer') >= 5 || /\bfer\b|ferreux|tardyferon|timoferol/.test(normalize(a.nom))
const isBlockingMineral = (a) => perDose(a, 'calcium') >= 100 || perDose(a, 'magnesium') >= 50 || /calcium|magnesium/.test(normalize(a.nom))

const sharesDay = (a, b) => !a.jours.length || !b.jours.length || a.jours.some(d => b.jours.includes(d))

// Compléments dont le rappel tombe à moins de 2 h de celui du fer `item`, un
// jour commun : [{ id, nom, heure: '08:00' }]. Vide si `item` n'apporte pas de fer.
export function ironReminderConflicts(item, all) {
  const r = mergeReminder(item?.rappel)
  if (!r.enabled || !isIronSupplement(item)) return []
  const out = []
  for (const other of all || []) {
    if (other.id === item.id || !isBlockingMineral(other)) continue
    const o = mergeReminder(other.rappel)
    if (!o.enabled || !sharesDay(r, o)) continue
    const h = o.heures.find(x => r.heures.some(y => Math.abs(x - y) < MIN_GAP_HOURS))
    if (h != null) out.push({ id: other.id, nom: other.nom, heure: hLabel(h) })
  }
  return out
}
