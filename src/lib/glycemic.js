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
