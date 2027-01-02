// ─────────────────────────────────────────────────────────────────────────────
// glycemic.js — index glycémique (IG) et charge glycémique (CG) d'un aliment
// à une quantité donnée (chantier « Index et charge glycémiques », voir
// docs/index-glycemique.md §3). Fonctions pures.
//
//   CG = IG × glucides disponibles de la portion (g) ÷ 100
//
// Les glucides Ciqual sont déjà « disponibles » (hors fibres). L'IG vient de
// glycemicData.js, de la fiche des aliments perso ou du nom (lookupGi). Sans IG, on
// s'appuie sur la borne CG ≤ glucides (l'IG ne dépasse pratiquement pas
// 100) : moins de 10 g de glucides dans la portion → CG forcément faible ;
// au-delà, « inconnue », jamais « faible ».
// ─────────────────────────────────────────────────────────────────────────────
import { getCuratedGi, GI_SOURCES } from './glycemicData'
import { applyIngredientsDetail } from './ingredientsDetail'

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
  user: 'indiqué dans ta fiche',
  name: 'estimé d’après le nom',
}

export function sourceLabel(key) {
  return GI_SOURCES[key] || null
}

const num = (x) => (x == null || x === '' || Number.isNaN(Number(x)) ? null : Number(x))

// ── IG d'un aliment : table, fiche perso, nom ───────────────────────────────
// Par priorité (Palier 3, docs/index-glycemique.md §6) :
//   1. aliment Ciqual présent dans glycemicData.js ;
//   2. aliment perso : IG saisi dans sa fiche (aliments_custom.ig) ;
//   3. produit scanné ou aliment perso sans IG : mots-clés du nom (estimation
//      grossière, signalée comme telle) ;
//   4. sinon inconnu. Les aliments Ciqual absents de la table restent
//      inconnus : leur nom Ciqual est trop précis pour qu'un mot-clé soit sûr.
const normalize = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')

// Mots-clés → IG, testés dans l'ordre (le premier qui correspond gagne).
// Valeurs reprises de glycemicData.js / tables 2021 pour la famille la plus
// proche. `unless` écarte les faux amis.
export const GI_KEYWORDS = [
  { re: /galette.*riz|riz souffle|galette.*souffle/, gi: 82, label: 'galette de riz soufflé' },
  { re: /corn ?flakes|petales de mais/, gi: 80, label: 'pétales de maïs' },
  { re: /pain de mie|pain burger|bun\b/, gi: 70, label: 'pain de mie' },
  { re: /baguette|pain blanc|pain de campagne|pain au levain/, gi: 73, label: 'pain blanc' },
  { re: /pain.*seigle|seigle/, gi: 60, label: 'pain de seigle' },
  { re: /pain.*(cereales|graines)|pain complet/, gi: 56, label: 'pain aux céréales' },
  { re: /flocons d.avoine|porridge/, gi: 58, label: 'flocons d’avoine' },
  { re: /muesli|granola/, gi: 55, label: 'muesli' },
  { re: /basmati/, gi: 60, label: 'riz basmati' },
  { re: /riz au lait/, gi: 75, label: 'riz au lait' },
  { re: /\briz\b/, unless: /lait de riz|boisson.*riz|farine de riz/, gi: 70, label: 'riz' },
  { re: /\bpates?\b|spaghetti|penne|fusilli|tagliatelle|macaroni|coquillettes|linguine|farfalle/, unless: /pates? (a tartiner|feuilletee|brisee|sablee|a pizza|de fruits?|d.amande)/, gi: 50, label: 'pâtes' },
  { re: /gnocchi/, gi: 68, label: 'gnocchi' },
  { re: /quinoa/, gi: 53, label: 'quinoa' },
  { re: /couscous|semoule/, gi: 65, label: 'couscous' },
  { re: /lentille/, gi: 30, label: 'lentilles' },
  { re: /pois chiche|houmous|hummus/, gi: 36, label: 'pois chiches' },
  { re: /haricot|flageolet/, unless: /haricots? verts?/, gi: 35, label: 'haricots secs' },
  { re: /patate douce/, gi: 46, label: 'patate douce (bouillie)' },
  { re: /frites/, gi: 70, label: 'frites' },
  { re: /pizza/, gi: 60, label: 'pizza' },
  { re: /banane/, gi: 51, label: 'banane' },
  { re: /compote/, gi: 42, label: 'compote' },
  { re: /\bpommes?\b/, unless: /pommes? de terre/, gi: 44, label: 'pomme' },
  { re: /datte/, gi: 54, label: 'dattes' },
  { re: /confiture|marmelade/, gi: 55, label: 'confiture' },
  { re: /\bmiel\b/, gi: 60, label: 'miel' },
  { re: /bonbon|gelifie|guimauve/, gi: 78, label: 'bonbons gélifiés' },
  { re: /chocolat noir/, gi: 29, label: 'chocolat noir' },
  { re: /chocolat au lait|barre chocolatee/, gi: 45, label: 'chocolat au lait' },
  { re: /yaourt|yogourt|skyr|fromage blanc|petit suisse|faisselle/, gi: 33, label: 'yaourt' },
  { re: /boisson.*soja|lait de soja/, gi: 37, label: 'boisson au soja' },
  { re: /\blait\b/, unless: /lait de (coco|riz|soja|amande|avoine)|boisson|chocolat au lait|au lait/, gi: 30, label: 'lait' },
  { re: /glace|creme glacee/, gi: 50, label: 'glace' },
  { re: /croissant|viennoiserie|brioche/, gi: 60, label: 'viennoiserie' },
]

export function guessGiFromName(name) {
  const n = normalize(name)
  if (!n) return null
  for (const k of GI_KEYWORDS) {
    if (k.re.test(n) && !(k.unless && k.unless.test(n))) return k
  }
  return null
}


// IG d'un aliment décrit par sa source, sa référence et son nom.
// `customGi` : IG saisi dans la fiche perso (null/undefined = non saisi).
// Renvoie { gi, confidence, source?, note? } ou null (inconnu).
export function lookupGi({ source, refId, name, customGi }) {
  const src = source || 'ciqual'
  if (src === 'ciqual') {
    const c = refId != null ? getCuratedGi(refId) : null
    return c ? { gi: c.gi, confidence: c.confidence, source: c.source, note: c.note } : null
  }
  if (src === 'recette') return null
  const user = num(customGi)
  if (src === 'custom' && user != null && user > 0) return { gi: Math.round(user), confidence: 'user' }
  const k = guessGiFromName(name)
  return k ? { gi: k.gi, confidence: 'name', note: `Estimé d’après le nom (${k.label}).` } : null
}

// ── Profil d'un aliment (pour 100 g) ────────────────────────────────────────
// `food` : objet aliment /100 g (format FoodPicker / explorateur / entryToFood).
// `customGi` : IG relu dans aliments_custom quand l'objet ne le porte pas
// (aliment perso reconstruit depuis le journal).
// Renvoie null si l'aliment n'est pas évaluable (recette, glucides inconnus),
// sinon { carbsPer100, gi, confidence, source, note, applicable }.
// `gi` null = inconnu. `applicable` false = trop peu de glucides pour qu'un
// IG ait un sens (affiché « non pertinent »).
export function buildGiProfile(food, customGi = undefined) {
  if (!food || food._source === 'recette') return null
  const carbsPer100 = num(food.glucides)
  if (carbsPer100 == null) return null
  const found = lookupGi({
    source: food._source,
    refId: food.alim_code ?? food.id,
    name: food.alim_nom || food.nom || food.food_name,
    customGi: customGi !== undefined ? customGi : food.ig,
  })
  return {
    carbsPer100,
    gi: found ? found.gi : null,
    confidence: found?.confidence || null,
    source: found?.source || null,
    note: found?.note || null,
    applicable: carbsPer100 >= GI_MIN_CARBS_PER_100G,
  }
}

// Profils mémorisés par objet aliment (explorateur : des milliers de lignes).
const profileMemo = new WeakMap()
export function memoGiProfile(food) {
  if (!food || typeof food !== 'object') return null
  if (!profileMemo.has(food)) profileMemo.set(food, buildGiProfile(food))
  return profileMemo.get(food)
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
// faible mais non chiffrée) les décrivent. Recettes : par leurs ingrédients
// (Palier 3), sinon comptées comme une ligne sans IG.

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

// Contexte de calcul des lignes de journal (chargé par useGlycemic) :
//   customGi : Map id d'aliment perso → IG saisi (ou null) ;
//   recipes  : Map id de recette → { recette, ingredients } (voir
//              recipeGlRows), pour compter une recette par ses ingrédients.
const EMPTY_CTX = { customGi: new Map(), recipes: new Map() }

// Lignes d'ingrédients d'une portion de `portionG` grammes de recette, au
// format d'une ligne de journal (glucides mis à l'échelle). Même règle
// d'échelle que les FODMAP : poids cuit, sinon cru, sinon somme des
// ingrédients. `detail` : journal.ingredients_detail (grammages corrigés,
// ingrédients remplacés).
export function recipeGlRows(data, portionG, detail = null) {
  if (!data) return []
  const ings = applyIngredientsDetail(data.ingredients, detail).filter(i => Number(i.qty_g) > 0)
  const sumRaw = ings.reduce((s, i) => s + Number(i.qty_g), 0)
  const poidsRef = Number(data.recette?.poids_cuit_g) || Number(data.recette?.poids_cru_g) || sumRaw
  if (!sumRaw || !poidsRef) return []
  const factor = (Number(portionG) || 0) / poidsRef
  return ings.map(i => ({
    id: i.id,
    food_name: i.food_name,
    food_source: i.food_source,
    food_ref_id: i.food_ref_id,
    qty_g: Number(i.qty_g) * factor,
    glucides: (num(i.glucides) || 0) * factor,
  }))
}

// Poids d'une portion de recette (poids de référence ÷ nombre de portions).
export function recipePortionG(data) {
  if (!data) return null
  const ings = (data.ingredients || []).filter(i => Number(i.qty_g) > 0)
  const sumRaw = ings.reduce((s, i) => s + Number(i.qty_g), 0)
  const poidsRef = Number(data.recette?.poids_cuit_g) || Number(data.recette?.poids_cru_g) || sumRaw
  const n = Number(data.recette?.portions) || 0
  return poidsRef > 0 && n > 0 ? poidsRef / n : null
}

// Évaluation d'une ligne de journal (ou d'ingrédient). null si la ligne n'a
// pas de glucides. Une recette est évaluée par ses ingrédients quand ils sont
// chargés dans `ctx.recipes` (champ `parts` : la somme de ses ingrédients).
export function evaluateEntryGl(entry, ctx = EMPTY_CTX) {
  const carbs = num(entry?.glucides)
  const qty = num(entry?.qty_g)
  if (!(carbs > 0) || !(qty > 0)) return null
  if (entry.food_source === 'recette') {
    const data = entry.food_ref_id != null ? ctx.recipes?.get(String(entry.food_ref_id)) : null
    if (data) {
      const parts = sumGl(recipeGlRows(data, qty, entry.ingredients_detail), ctx)
      if (parts.knownCarbs > 0 || parts.boundedCarbs > 0) {
        return {
          carbs, gi: null, gl: parts.knownCarbs > 0 ? parts.gl : null,
          level: parts.lowerBound ? 'unknown' : glLevel(parts.gl),
          bounded: false, parts,
        }
      }
    }
  }
  const found = lookupGi({
    source: entry.food_source,
    refId: entry.food_ref_id,
    name: entry.food_name,
    customGi: entry.food_source === 'custom' && entry.food_ref_id != null
      ? ctx.customGi?.get(String(entry.food_ref_id)) : undefined,
  })
  if (found) {
    const gl = (found.gi * carbs) / 100
    return { carbs, gi: found.gi, confidence: found.confidence, gl, level: glLevel(gl), bounded: false }
  }
  if (carbs <= GL_LOW_MAX) return { carbs, gi: null, gl: null, level: 'low', bounded: true }
  return { carbs, gi: null, gl: null, level: 'unknown', bounded: false }
}

// Somme d'une liste de lignes. `gl` = somme des CG connues ; `lowerBound` =
// des lignes (ou des ingrédients de recettes) de plus de 10 g de glucides
// n'ont pas d'IG, le total réel est plus haut ; `complete` = tout est chiffré.
// Une recette compte pour la partie connue de ses ingrédients.
export function sumGl(entries, ctx = EMPTY_CTX) {
  const out = {
    gl: 0, carbs: 0, knownCarbs: 0, unknownCarbs: 0, boundedCarbs: 0,
    unknownCount: 0, boundedCount: 0, byId: {}, top: [],
  }
  for (const e of entries || []) {
    const ev = evaluateEntryGl(e, ctx)
    if (!ev) continue
    out.byId[e.id] = ev
    out.carbs += ev.carbs
    if (ev.parts) {
      out.gl += ev.parts.gl
      out.knownCarbs += ev.parts.knownCarbs
      out.boundedCarbs += ev.parts.boundedCarbs
      out.unknownCarbs += ev.parts.unknownCarbs
      if (ev.parts.unknownCount > 0) out.unknownCount += 1
      if (ev.parts.knownCarbs > 0) out.top.push({ id: e.id, name: e.food_name, gl: ev.parts.gl })
    } else if (ev.gl != null) {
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

// Lignes (ingrédients de recette, aliments d'un repas type…) ramenées à une
// autre quantité, ex. `1 / portions` pour une portion. À faire AVANT sumGl :
// la borne des 10 g de glucides s'apprécie sur la quantité mangée.
export function scaleGlRows(rows, factor) {
  return (rows || []).map(r => ({
    id: r.id,
    food_name: r.food_name,
    food_source: r.food_source,
    food_ref_id: r.food_ref_id,
    qty_g: (num(r.qty_g) || 0) * factor,
    glucides: (num(r.glucides) || 0) * factor,
  }))
}

// Texte court d'une somme (cartes, listes, planning) : « CG 12 », « CG ≥ 12 »
// si une partie n'est pas chiffrée, « CG faible » / « CG inconnue » sans aucun
// IG connu. null s'il n'y a pas de glucides du tout.
export function glSumText(sum) {
  if (!sum || sum.empty) return null
  if (sum.knownCarbs === 0) return sum.lowerBound ? 'CG inconnue' : 'CG faible'
  return `CG ${sum.lowerBound ? '≥ ' : ''}${formatGl(sum.gl)}`
}

// Niveau d'une somme lue comme UNE portion (repères 10 / 20).
export function glSumLevel(sum) {
  if (!sum || sum.lowerBound) return 'unknown'
  return sum.knownCarbs === 0 ? 'low' : glLevel(sum.gl)
}

// CG d'une portion de recette pour le tri et le filtre de la liste :
// { gl, incomplete, level } ou null sans ingrédients.
//   - gl null : aucun IG connu et trop de glucides pour conclure ;
//   - incomplete : une partie n'est pas chiffrée, gl est un minimum ;
//   - level : 'unknown' si incomplet, sauf si le minimum est déjà élevé.
export function recipePortionGl(ingredients, portions, ctx) {
  if (!ingredients?.length) return null
  const sum = sumGl(scaleGlRows(ingredients, 1 / (portions || 1)), ctx)
  const incomplete = sum.lowerBound
  const gl = incomplete && sum.knownCarbs === 0 ? null : sum.gl
  const minLevel = glLevel(gl)
  return { gl, incomplete, level: incomplete && minLevel !== 'high' ? 'unknown' : minLevel }
}

// Repas par repas + total du jour. `mealOrder` : repas à compter (les
// compléments n'en font pas partie).
export function evaluateDayGl(entries, mealOrder, ctx = EMPTY_CTX) {
  const meals = {}
  for (const m of mealOrder) meals[m] = sumGl((entries || []).filter(e => e.meal === m), ctx)
  const day = sumGl((entries || []).filter(e => mealOrder.includes(e.meal)), ctx)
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

// Filtre de l'explorateur « Charge glycémique faible » : CG faible (≤ 10) à
// la portion donnée, y compris quand l'IG est inconnu mais que la portion
// apporte 10 g de glucides ou moins. Les aliments sans glucides passent.
export function passesLowGlFilter(food, portionG) {
  const p = memoGiProfile(food)
  if (!p) return false
  return evaluateGl(p, portionG).level === 'low'
}
