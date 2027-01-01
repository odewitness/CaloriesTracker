// ─────────────────────────────────────────────────────────────────────────────
// sharedIngredients — option « Réutiliser les mêmes ingrédients » du
// planificateur. PUR. Reconnaît ce qu'on achète derrière le nom d'un aliment
// (« Poulet, filet sans peau cru » et « … grillé/poêlé » : même achat) et ce que
// des plats différents ont en commun. Voir docs/planificateur-repas.md.
// ─────────────────────────────────────────────────────────────────────────────

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

// Toujours au placard : en avoir besoin dans deux plats n'économise rien.
const PANTRY_RE = /^(sel|poivre|huiles?|vinaigre|moutarde|sucre|miel|sirop|edulcorant|eau|bouillon|levure|bicarbonate|vanille|sauce (soja|tamari|nuoc|teriyaki)|harissa|miso|mayonnaise|ketchup|farine|amidon|fecule|gomme|psyllium|gelatine|laurier|clou de girofle|noix de muscade|muscade|cannelle|cumin|curcuma|curry|paprika|cardamome|safran|zaatar|garam|ras el hanout|quatre epices|piment doux|herbes de provence|chapelure|tisane|the|produit inconnu|pate de curry)(?![a-z])|^(?!proteines?|cacao).*\bpoudre\b|^(coriandre|fenouil|moutarde|nigelle|graines? de (nigelle|moutarde)).*\bgraines?\b|^(thym|romarin|origan|basilic|menthe|persil|aneth|sauge|estragon|ail|oignon)\b.*\bseche/
// Se garde des semaines : le réutiliser compte moins que finir un produit frais.
const KEEPS_RE = /^(ail|oignons? (jaune|rouge|blanc)|oignon,|echalote|pommes? de terre|beurre|riz|quinoa|pates?|nouilles?|vermicelles?|lentilles?|pois chiches?|pois casse|haricots? (blanc|rouge|noir|mungo)|flocons|boulgour|semoule|polenta|millet|epeautre|petit epeautre|sarrasin|orge|son |chocolat|cacao|amande|noix|noisette|cacahuete|pistache|pignon|sesame|tahin|chia|lin|chanvre|courge, graine|tournesol|pavot|puree d'amande|boisson|lait de coco|creme de coco|cornichon|capres|olive|raisin sec|datte|pruneau|tapioca|granola|proteines?)(?![a-z])|appertis|conserve|surgel|deshydrat|\bsec\b|\bseche/

const WEIGHT_FRESH = 1
const WEIGHT_KEEPS = 0.4

const MEAT_RE = /^(poulet|dinde|boeuf|porc|veau|agneau|canard|lapin)(?![a-z])/
// Frais ou en boîte, entier ou en sauce : ce n'est pas le même achat.
const FORM_RE = /^(tomates?|thon|sardines?|maquereau|artichaut|mais)(?![a-z]).*?\b(coulis|concentre|puree|seche|cerise|appertise|conserve)/
const NOISE_RE = /\b(crue?s?|cuite?s?|surgelee?s?|fraiche?s?|frais|sans precision|sans peau|decortiquees?|maison|nature|preemballee?s?|dur|au plat|grillee?s?|poelee?s?|rape|rotie?|bouillie?|viande|\d+([.,]\d+)?( ?% ?(mg)?)?( de cacao)?( environ)?)(?![a-z])/g

const memo = new Map()

/** @returns {{ key:string, label:string, weight:number }|null} null = fond de placard */
export function purchaseOf(name) {
  if (memo.has(name)) return memo.get(name)
  const n = normalize(name)
  let out = null
  if (n && !PANTRY_RE.test(n)) {
    const bare = n.replace(/\([^)]*\)?/g, ' ')
    const rawBare = name.replace(/\([^)]*\)?/g, ' ')
    const segments = MEAT_RE.test(n) ? 2 : 1
    let base = bare.split(/,|\//).slice(0, segments).join(' ')
    let label = rawBare.split(',').slice(0, segments).join(',')
    const lemon = /citrons? verts?|\blime\b/.test(n) ? 'Citron vert' : /^(jus de )?citron(?![a-z])(?!.*confit)/.test(n) ? 'Citron' : null
    if (lemon) { base = normalize(lemon); label = lemon }
    if (/^oeufs?(?![a-z])/.test(n)) { base = 'oeuf'; label = 'Œufs' }
    if (/^pommes?( (golden|gala|granny))?( smith)?(,|$)/.test(n)) { base = 'pomme'; label = 'Pomme' }
    if (/^des, allumettes.*jambon/.test(n)) { base = 'jambon'; label = 'Jambon' }
    if (/^(courge|lin|sesame|tournesol|chia|chanvre|pavot)\b.*\bgraines?\b/.test(n)) {
      base = `graine ${base}`
      label = `Graines de ${label.split(/\s+ou\s+/)[0].toLowerCase()}`
    }
    const form = n.match(FORM_RE)
    if (form) {
      base += ` ${form[2]}`
      if (!normalize(label).includes(form[2])) label += { appertise: ' en conserve', conserve: ' en conserve', coulis: ' (coulis)', concentre: ' (concentré)', puree: ' (purée)', seche: ' séchée', cerise: ' cerise' }[form[2]]
    }
    const key = [...new Set(base.replace(NOISE_RE, ' ').split(/[^a-z0-9']+/).filter(Boolean).map(w => w.replace(/(..)s$/, '$1')))].join(' ')
    label = label.replace(/\s+(ou|sans|avec)\s.*$/i, '').replace(/\s+(crue?s?|cuite?s?|fraîche|frais|[àa]?\s*[\d-]+\s*%.*|nature|grillée?\/poêlée?|rôtie?s?\/cuite?s? au four)$/i, '').replace(/,?\s+(à|viande)$/i, '').replace(/\s+/g, ' ').trim()
    if (key) out = { key, label: label || name, weight: KEEPS_RE.test(n) ? WEIGHT_KEEPS : WEIGHT_FRESH }
  }
  memo.set(name, out)
  return out
}

function purchasesOfRows(rows) {
  const out = new Map()
  for (const row of rows || []) {
    const p = purchaseOf(row.food_name)
    if (p && !(out.get(p.key)?.weight >= p.weight)) out.set(p.key, p)
  }
  return out
}

/**
 * @param {Map<string,Array>} rowsById  ingrédients de chaque recette / repas type
 * @returns {{ of:(item)=>Map }} achats d'un élément du plan (recette, repas type ou favori)
 */
export function createIngredientIndex(rowsById) {
  const cache = new Map()
  const none = new Map()
  return {
    of(item) {
      if (item.kind === 'ajout') {
        const p = purchaseOf(item.nom)
        return p ? new Map([[p.key, p]]) : none
      }
      if (!cache.has(item.id)) cache.set(item.id, purchasesOfRows(rowsById.get(item.id)))
      return cache.get(item.id)
    },
  }
}

/** Éléments du plan, chacun une seule fois même s'il est servi plusieurs jours. */
export function distinctItems(days) {
  const seen = new Map()
  for (const d of days) for (const m of d.meals) for (const it of m.items) {
    const key = it.kind === 'ajout' ? `ajout:${it.nom}` : it.id
    if (!seen.has(key)) seen.set(key, it)
  }
  return [...seen.values()]
}

/** Poids de tout ce qu'il faut acheter pour ces éléments, chaque achat compté une fois. */
export function purchaseCost(items, index) {
  const seen = new Map()
  for (const it of items) for (const [k, p] of index.of(it)) if (!(seen.get(k) >= p.weight)) seen.set(k, p.weight)
  let sum = 0
  for (const w of seen.values()) sum += w
  return sum
}

/** Poids de ce que `item` ajoute aux courses quand `bought` (clés) y est déjà. */
export function extraCost(item, bought, index) {
  let sum = 0
  for (const [k, p] of index.of(item)) if (!bought.has(k)) sum += p.weight
  return sum
}

/**
 * Pour l'aperçu : ingrédients servant à au moins deux plats différents, les
 * produits frais et les plus partagés d'abord, et nombre d'achats au total.
 */
export function sharedIngredients(days, index) {
  const uses = new Map()
  for (const it of distinctItems(days)) {
    for (const [k, p] of index.of(it)) {
      const u = uses.get(k) || { ...p, dishes: [] }
      u.dishes.push(it.nom)
      uses.set(k, u)
    }
  }
  const all = [...uses.values()]
  const shared = all.filter(u => u.dishes.length > 1)
    .sort((a, b) => b.weight * b.dishes.length - a.weight * a.dishes.length || a.label.localeCompare(b.label, 'fr'))
  return { shared, total: all.length }
}
