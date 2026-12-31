import { ALL_NUTRIENT_KEYS } from './nutrients'

// ─────────────────────────────────────────────────────────────────────────────
// getNutrientStatus — statut d'une valeur de vitamine/minéral par rapport à sa
// référence (RNP = besoin, ou objectif max pour les nutriments "limite" comme
// le sel). Extrait de NutrientPanel pour être réutilisé ailleurs (ex. carte
// aliment complément alimentaire).
//
// Nutriments normaux (limite = false) : plus on s'approche de la ref, mieux
// c'est. Nutriments "limite" (ex. Sel, Sodium) : ref = max à ne pas dépasser,
// donc rester en dessous = bien (vert), dépasser = pas bien (ambre/rouge).
// ─────────────────────────────────────────────────────────────────────────────
export function getNutrientStatus(val, ref, lss, limite) {
  if (limite) {
    if (lss !== null && val >= lss) return 'excess'
    if (val >= ref) return 'mid'
    return 'ok'
  }
  if (lss !== null && val >= lss) return 'excess'
  if (val >= ref)                  return 'ok'
  if (val >= ref * 0.5)            return 'mid'
  return 'low'
}

// ─────────────────────────────────────────────────────────────────────────────
// getLimitValue — la part de l'apport à comparer à la limite de sécurité.
// Pour la plupart des nutriments c'est le total ; pour ceux qui ont un
// `lssScope`, la limite ne vise qu'une forme ou qu'une origine :
//   'supplement' → la part des compléments (magnésium)
//   'retinol'    → le rétinol, sans le bêta-carotène des végétaux
//   'folic_acid' → l'acide folique ajouté, sans les folates des aliments
// Un complément est souvent saisi sans le détail de la forme : sa vitamine A
// (hors bêta-carotène connu) compte alors comme rétinol, sa B9 comme acide
// folique. `supp` (optionnel) = part des compléments dans `totals`.
// ─────────────────────────────────────────────────────────────────────────────
const BETA_CAROTENE_PER_RE = 6 // 6 µg de bêta-carotène = 1 µg d'équivalent rétinol

const sumFieldKeys = (field, obj) =>
  (field.sumKeys || [field.key]).reduce((s, k) => s + (obj?.[k] || 0), 0)

export function getLimitValue(field, totals, supp) {
  const n = (obj, key) => obj?.[key] || 0
  switch (field.lssScope) {
    case 'supplement':
      return n(supp, field.key)
    case 'retinol': {
      const suppGuess = n(supp, 'vit_a') - n(supp, 'beta_carotene') / BETA_CAROTENE_PER_RE
      return Math.max(0, n(totals, 'retinol') - n(supp, 'retinol')) + Math.max(n(supp, 'retinol'), suppGuess)
    }
    case 'folic_acid':
      return Math.max(0, n(totals, 'acide_folique') - n(supp, 'acide_folique'))
        + Math.max(n(supp, 'acide_folique'), n(supp, 'folates'))
    default:
      return sumFieldKeys(field, totals)
  }
}

// Part des compléments pris sur prescription, aux mêmes unités que `supp`.
// `supp` peut être une moyenne par jour alors que `entries` couvre une période :
// on garde la proportion. null si aucun complément prescrit n'a été noté.
export function prescribedPart(entries, supp, prescribedIds) {
  const isRx = (e) => e.food_source === 'custom' && prescribedIds.has(String(e.food_ref_id))
  const list = (entries || []).filter(e => e.meal === 'Compléments')
  if (!prescribedIds?.size || !list.some(isRx)) return null
  const out = {}
  for (const k of ALL_NUTRIENT_KEYS) {
    let all = 0
    let rx = 0
    for (const e of list) {
      const v = Number(e[k]) || 0
      all += v
      if (isRx(e)) rx += v
    }
    if (rx > 0) out[k] = supp?.[k] != null ? (supp[k] * rx) / all : rx
  }
  return out
}

const minus = (obj, part) => {
  const out = { ...obj }
  for (const k in part) out[k] = Math.max(0, (out[k] || 0) - part[k])
  return out
}

// Statut d'un champ en tenant compte de la portée de sa limite de sécurité.
// `prescribed` (optionnel, voir prescribedPart) : dose fixée par un médecin,
// comptée dans l'apport mais pas comparée à la limite. Le reste l'est toujours.
export function getFieldStatus(field, totals, supp, prescribed = null) {
  const val = sumFieldKeys(field, totals)
  if (prescribed && field.lss && !field.limite) {
    if (getLimitValue(field, minus(totals, prescribed), minus(supp, prescribed)) >= field.lss) return 'excess'
    return getNutrientStatus(val, field.ref, null, field.limite)
  }
  if (field.lssScope && field.lss !== null) {
    if (getLimitValue(field, totals, supp) >= field.lss) return 'excess'
    return getNutrientStatus(val, field.ref, null, field.limite)
  }
  return getNutrientStatus(val, field.ref, field.lss, field.limite)
}

const LIMIT_SCOPE_NOTE = {
  supplement: 'pour les compléments seulement, le magnésium des aliments ne compte pas',
  retinol: 'pour le rétinol (foie, compléments), le bêta-carotène des végétaux ne compte pas',
  folic_acid: 'pour l’acide folique ajouté (compléments, produits enrichis), les folates des aliments ne comptent pas',
}

// Phrase affichée sous le titre du détail d'un nutriment. null si pas de limite.
export function limitNote(field) {
  if (!field.lss || field.limite) return null
  const scope = LIMIT_SCOPE_NOTE[field.lssScope]
  return `Limite de sécurité : ${field.lss} ${field.unit} par jour${scope ? `, ${scope}` : ''}.`
}

export const NUTRIENT_STATUS_COLOR = {
  excess: 'var(--coral)',
  ok:     '#1D9E75',
  mid:    'var(--amber)',
  low:    'var(--coral)',
}
