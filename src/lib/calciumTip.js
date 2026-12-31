// ─────────────────────────────────────────────────────────────────────────────
// calciumTip.js — le calcium vraiment absorbé (fiches Calcium et Oxalates).
//
// Les oxalates des épinards et de la rhubarbe bloquent leur calcium : environ
// 5 % et 9 % absorbés, contre 30 % pour le lait et 40 à 50 % pour le chou frisé
// (Heaney 1988 ; tableau de Weaver). Blette, oseille : aussi riches en oxalates,
// sans taux mesuré affiché. Le total de calcium du jour ne change pas : la
// référence de 950 mg suppose déjà une absorption moyenne.
// ─────────────────────────────────────────────────────────────────────────────
import { evaluateFodmap, memoFodmapProfile } from './fodmap'
import { getPortion, isSeasoningCategory } from './ciqualExplorer'

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')

const LOW = [
  { label: 'des épinards', re: /^(jeunes )?(pousses? d.)?epinards?\b/ },
  { label: 'de la rhubarbe', re: /^(compotes? de )?rhubarbe\b/ },
  { label: 'des blettes', re: /^(blettes?|bettes?)\b/ },
  { label: 'de l’oseille', re: /^oseille\b/ },
]
// Un plat contient d'autres sources de calcium : on ne sait pas les séparer.
const DISH_RE = /creme|fromage|chevre|ricotta|bechamel|gratin|tarte|quiche|lasagne|yaourt|feta|mozzarella|parmesan|saumon|soupe|veloute|crumble|gateau/

export function lowCalciumSource(name) {
  const n = normalize(name)
  return DISH_RE.test(n) ? null : LOW.find(l => l.re.test(n)) || null
}

export const MIN_BLOCKED_MG = 100
export const MIN_SHARE = 0.3

// `target` : référence du jour. { totalMg, blockedMg, labels } quand une bonne
// part du calcium noté vient de ces légumes et que le reste ne suffit pas.
export function calciumTip(entries, target) {
  let totalMg = 0
  let blockedMg = 0
  const labels = new Set()
  for (const e of entries || []) {
    const mg = Number(e.calcium) || 0
    totalMg += mg
    const src = mg > 0 && e.food_source !== 'recette' ? lowCalciumSource(e.food_name) : null
    if (src) { blockedMg += mg; labels.add(src.label) }
  }
  if (blockedMg < MIN_BLOCKED_MG || blockedMg < totalMg * MIN_SHARE || totalMg - blockedMg >= target) return null
  return { totalMg, blockedMg, labels: [...labels] }
}

// Part absorbée, pour comparer des favoris entre eux (jamais affichée).
const GOOD_CABBAGE_RE = /^(chou\b|choux\b|brocoli|cresson)/
const NUT_BEAN_RE = /amande|noisette|pistache|sesame|haricot|pois chiche|lentille/
const absorbedShare = (n) => (GOOD_CABBAGE_RE.test(n) ? 0.5 : NUT_BEAN_RE.test(n) ? 0.2 : 0.3)

const MIN_PICK_MG = 120

// Favori qui apporte le plus de calcium absorbé dans une portion raisonnable.
export function pickCalciumFood(foods, { fodmap = false } = {}) {
  const rows = []
  for (const food of foods || []) {
    const n = normalize(food?.alim_nom)
    if (!n || lowCalciumSource(n) || isSeasoningCategory(food.categorie) || /poudre|persil|basilic|thym|seche|lyophilise/.test(n)) continue
    const grams = Math.min(getPortion(food).g, 200)
    const mg = ((Number(food.calcium) || 0) * grams) / 100
    const kcal = ((Number(food.energie_kcal) || 0) * grams) / 100
    if (mg < MIN_PICK_MG || kcal > 250) continue
    if (fodmap && ['high', 'moderate', 'likely-high'].includes(evaluateFodmap(memoFodmapProfile(food), grams)?.overall)) continue
    rows.push({ food, grams, mg, absorbed: mg * absorbedShare(n) })
  }
  return rows.sort((a, b) => b.absorbed - a.absorbed)[0] || null
}
