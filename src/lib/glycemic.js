// ─────────────────────────────────────────────────────────────────────────────
// glycemic.js — index glycémique (IG) et charge glycémique (CG) d'un aliment
// à une quantité donnée (chantier « Index et charge glycémiques », voir
// docs/index-glycemique.md §3). Fonctions pures.
//
//   CG = IG × glucides disponibles de la portion (g) ÷ 100
//
// Les glucides Ciqual sont déjà « disponibles » (hors fibres). L'IG vient de
// glycemicData.js (aliments Ciqual uniquement pour l'instant). Sans IG, on
// s'appuie sur la borne CG ≤ glucides (l'IG ne dépasse pratiquement pas
// 100) : moins de 10 g de glucides dans la portion → CG forcément faible ;
// au-delà, « inconnue », jamais « faible ».
// ─────────────────────────────────────────────────────────────────────────────
import { getCuratedGi, GI_SOURCES } from './glycemicData'

// ── Réglages (settings.glycemie) ────────────────────────────────────────────
// objectif_cg : objectif de CG journalière facultatif (Palier 2), null = aucun.
export const GLYCEMIC_DEFAULTS = { enabled: false, objectif_cg: null }

export function mergeGlycemicSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {}
  return { ...GLYCEMIC_DEFAULTS, ...s }
}

// ── Seuils (Université de Sydney, conventions) ─────────────────────────────
export const GI_LOW_MAX = 55     // IG ≤ 55 : bas
export const GI_MEDIUM_MAX = 69  // 56–69 : moyen ; ≥ 70 : élevé
export const GL_LOW_MAX = 10     // CG d'une portion ≤ 10 : faible
export const GL_MEDIUM_MAX = 19  // 11–19 : modérée ; ≥ 20 : élevée

// En dessous de ce seuil de glucides /100 g, l'IG n'a pas de sens (il
// faudrait manger des kilos d'aliment pour atteindre les 50 g du test).
export const GI_MIN_CARBS_PER_100G = 5
// Sous ce seuil /100 g, on n'affiche rien du tout (viandes, huiles, eau…).
export const HIDE_BELOW_CARBS_PER_100G = 1

export function giLevel(gi) {
  if (gi == null) return 'unknown'
  if (gi <= GI_LOW_MAX) return 'low'
  if (gi <= GI_MEDIUM_MAX) return 'medium'
  return 'high'
}

export function glLevel(gl) {
  if (gl == null) return 'unknown'
  // Comparaison sur la valeur arrondie affichée : « CG 10 » doit être faible.
  const r = Math.round(gl)
  if (r <= GL_LOW_MAX) return 'low'
  if (r <= GL_MEDIUM_MAX) return 'medium'
  return 'high'
}

export const GI_LEVEL_LABEL = { low: 'bas', medium: 'moyen', high: 'élevé', unknown: 'inconnu' }
export const GL_LEVEL_LABEL = { low: 'faible', medium: 'modérée', high: 'élevée', unknown: 'inconnue' }

export const CONFIDENCE_LABEL = {
  measured: 'mesuré',
  similar: 'mesuré sur un aliment proche',
  estimated: 'estimé, à vérifier',
}

export function sourceLabel(key) {
  return GI_SOURCES[key] || null
}

const num = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? null : Number(x))

// ── Profil d'un aliment (pour 100 g) ────────────────────────────────────────
// `food` : objet aliment /100 g (format FoodPicker / explorateur / entryToFood).
// Renvoie null si l'aliment n'est pas évaluable (recette, pas de glucides
// connus), sinon :
//   { carbsPer100, gi, confidence, source, note, applicable }
// `gi` null = inconnu. `applicable` false = trop peu de glucides pour qu'un
// IG ait un sens (affiché « non pertinent »).
export function buildGiProfile(food) {
  if (!food || food._source === 'recette') return null
  const carbsPer100 = num(food.glucides)
  if (carbsPer100 == null) return null
  const isCiqual = (food._source || 'ciqual') === 'ciqual' && food.alim_code != null
  const curated = isCiqual ? getCuratedGi(food.alim_code) : null
  return {
    carbsPer100,
    gi: curated ? curated.gi : null,
    confidence: curated?.confidence || null,
    source: curated?.source || null,
    note: curated?.note || null,
    applicable: carbsPer100 >= GI_MIN_CARBS_PER_100G,
  }
}

// ── À une quantité donnée ───────────────────────────────────────────────────
// Renvoie { carbs, gl, level, bounded } :
//   - gl : CG calculée (IG connu), sinon null ;
//   - bounded : true quand le niveau « faible » vient de la borne CG ≤ glucides
//     (IG inconnu mais moins de 10 g de glucides) ; gl reste null.
export function evaluateGl(profile, qtyG) {
  if (!profile) return null
  const q = Number(qtyG) || 0
  const carbs = (profile.carbsPer100 * q) / 100
  if (profile.gi != null) {
    const gl = (profile.gi * carbs) / 100
    return { carbs, gl, level: glLevel(gl), bounded: false }
  }
  if (carbs <= GL_LOW_MAX) return { carbs, gl: null, level: 'low', bounded: true }
  return { carbs, gl: null, level: 'unknown', bounded: false }
}

// ── Portion habituelle (docs/index-glycemique.md §3.5) ──────────────────────
// Par priorité : médiane de ses propres quantités dans le journal (au moins
// MIN_HISTORY saisies), puis première portion déclarée de l'aliment, puis
// 100 g. `historyQtys` : grammages du journal pour cet aliment.
export const MIN_HISTORY = 3

export function median(values) {
  const v = values.map(Number).filter(x => x > 0).sort((a, b) => a - b)
  if (!v.length) return null
  const mid = Math.floor(v.length / 2)
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2
}

// Arrondi lisible d'un grammage de portion (5 g sous 100 g, 10 g au-delà).
export function roundPortionG(g) {
  if (!(g > 0)) return 0
  const step = g < 100 ? 5 : 10
  return Math.max(step, Math.round(g / step) * step)
}

export function usualPortion(food, historyQtys = []) {
  const m = historyQtys.length >= MIN_HISTORY ? median(historyQtys) : null
  if (m) return { g: roundPortionG(m), kind: 'history', label: 'ta portion habituelle' }
  // entryToFood met « Dernière quantité » en portion : ce n'est pas une
  // portion de référence, on l'ignore.
  const declared = (food?.portions || []).find(p => p && p.g > 0 && p.label !== 'Dernière quantité')
  if (declared) return { g: Number(declared.g), kind: 'declared', label: declared.label }
  return { g: 100, kind: 'default', label: '100 g' }
}

// Formatage : la CG est arrondie à l'unité (pas de fausse précision).
export function formatGl(gl) {
  return gl == null ? '—' : String(Math.round(gl))
}

// ── Repas et journée (Palier 2, docs/index-glycemique.md §3.4) ──────────────
// À partir des lignes du journal (glucides déjà mis à l'échelle de qty_g).
// CG d'un repas / d'une journée = somme des CG des lignes. Les lignes sans IG
// connu ne sont pas additionnées : `unknownCarbs` (lignes de plus de 10 g de
// glucides, CG inconnue) et `boundedCarbs` (lignes de 10 g ou moins, CG
// faible mais non chiffrée) les décrivent. Les recettes viendront au Palier 3.

// Repères journaliers (Université de Sydney) : < 80 faible, 80–120 modérée,
// > 120 élevée.
export const GL_DAY_LOW_MAX = 79
export const GL_DAY_MEDIUM_MAX = 120

export function glDayLevel(gl) {
  if (gl == null) return 'unknown'
  const r = Math.round(gl)
  if (r <= GL_DAY_LOW_MAX) return 'low'
  if (r <= GL_DAY_MEDIUM_MAX) return 'medium'
  return 'high'
}

// Évaluation d'une ligne de journal. null si la ligne n'a pas de glucides.
export function evaluateEntryGl(entry) {
  const carbs = num(entry?.glucides)
  const qty = num(entry?.qty_g)
  if (!(carbs > 0) || !(qty > 0)) return null
  const gi = entry.food_source === 'ciqual' && entry.food_ref_id != null
    ? getCuratedGi(entry.food_ref_id)?.gi ?? null
    : null
  if (gi != null) {
    const gl = (gi * carbs) / 100
    return { carbs, gi, gl, level: glLevel(gl), bounded: false }
  }
  if (carbs <= GL_LOW_MAX) return { carbs, gi: null, gl: null, level: 'low', bounded: true }
  return { carbs, gi: null, gl: null, level: 'unknown', bounded: false }
}

// Somme d'une liste de lignes. `gl` = somme des CG connues ; `complete` =
// toutes les lignes ont un IG ; `lowerBound` = des lignes de plus de 10 g de
// glucides n'ont pas d'IG (le total réel est plus haut).
export function sumGl(entries) {
  const out = {
    gl: 0, carbs: 0, knownCarbs: 0, unknownCarbs: 0, boundedCarbs: 0,
    unknownCount: 0, boundedCount: 0, byId: {}, top: [],
  }
  for (const e of entries || []) {
    const ev = evaluateEntryGl(e)
    if (!ev) continue
    out.byId[e.id] = ev
    out.carbs += ev.carbs
    if (ev.gl != null) {
      out.gl += ev.gl
      out.knownCarbs += ev.carbs
      out.top.push({ id: e.id, name: e.food_name, gl: ev.gl })
    } else if (ev.bounded) {
      out.boundedCarbs += ev.carbs
      out.boundedCount += 1
    } else {
      out.unknownCarbs += ev.carbs
      out.unknownCount += 1
    }
  }
  out.top.sort((a, b) => b.gl - a.gl)
  out.lowerBound = out.unknownCount > 0
  out.complete = out.unknownCount === 0 && out.boundedCount === 0
  out.empty = out.carbs === 0
  return out
}

// Repas par repas + total du jour. `mealOrder` : repas à compter (les
// compléments n'en font pas partie).
export function evaluateDayGl(entries, mealOrder) {
  const meals = {}
  for (const m of mealOrder) meals[m] = sumGl((entries || []).filter(e => e.meal === m))
  const day = sumGl((entries || []).filter(e => mealOrder.includes(e.meal)))
  return { meals, day }
}

// Jauge de l'objectif journalier (décision du 2026-12-21) : neutre loin de
// l'objectif, orange à partir de 90 %, rouge au-delà.
export const GAUGE_WARN_RATIO = 0.9

export function gaugeLevel(gl, objectif) {
  if (!(objectif > 0) || gl == null) return null
  const r = gl / objectif
  if (r > 1) return 'over'
  if (r >= GAUGE_WARN_RATIO) return 'near'
  return 'ok'
}

// Objectif saisi dans le Profil : entier positif, sinon null (aucun).
export function parseObjective(raw) {
  const n = Math.round(Number(String(raw ?? '').replace(',', '.')))
  return Number.isFinite(n) && n > 0 && n < 1000 ? n : null
}
