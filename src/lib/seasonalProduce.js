// ─────────────────────────────────────────────────────────────────────────────
// seasonalProduce — fruits et légumes de saison, mois par mois (France).
//
// Source : fiche « Produits de saison » de l'utilisatrice (Ma bible de
// l'alimentation Low FODMAPs, p. 189 à 195). Mars et juin, incomplets dans le
// livre, sont complétés par le calendrier de l'Ademe repris par Que Choisir.
//
// Le calendrier ne liste pas tout (peu de choux, pas d'oignon). L'app dit donc
// seulement « de saison », jamais « hors saison », sauf pour choisir des
// recettes : voir `narrow` et recipeInSeason.
//
// `far` : vient de loin même en pleine saison (banane, ananas…). Jamais de
// pastille ; listé à part dans la liste de courses.
// `narrow` : produit à saison courte, dont l'absence du calendrier veut
// vraiment dire « pas maintenant ».
// ─────────────────────────────────────────────────────────────────────────────
export const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

// [nom, rayon, mois, motif (nom normalisé, au début), options]
const L = 'Légumes', F = 'Fruits'
export const PRODUCE = [
  ['Artichaut', L, [6], 'artichauts?'],
  ['Asperge', L, [4, 5, 6], 'asperges?', { narrow: true }],
  ['Aubergine', L, [6, 7, 8, 9], 'aubergines?', { narrow: true }],
  ['Betterave', L, [1, 3, 5, 6, 7, 8, 9, 10, 11], 'betteraves?'],
  ['Blette', L, [6, 7, 8, 9, 10], 'b(l)?ettes?'],
  ['Brocoli', L, [1, 10, 11, 12], 'brocolis?'],
  ['Cardon', L, [1, 12], 'cardons?'],
  ['Carotte', L, [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12], 'carottes?'],
  ['Céleri-rave', L, [1, 2, 3], 'celeris?[- ]raves?'],
  ['Céleri', L, [3, 7, 8, 9, 10, 11, 12], 'celeris?'],
  ['Champignon', L, [3, 9], 'champignons?'],
  ['Chou-fleur', L, [3], 'choux?[- ]fleurs?'],
  ['Concombre', L, [6, 7, 8, 9, 10], 'concombres?', { narrow: true }],
  ['Courge', L, [1, 2, 10, 11, 12], 'courges?|potirons?|potimarrons?|butternuts?|citrouilles?', { narrow: true }],
  ['Courgette', L, [6, 7, 8, 9, 10], 'courgettes?', { narrow: true }],
  ['Cresson', L, [4, 5, 8, 9, 12], 'cresson'],
  ['Endive', L, [1, 2, 3, 10, 11, 12], 'endives?'],
  ['Épinard', L, [1, 3, 4, 5, 7, 8, 10, 11], 'epinards?'],
  ['Fenouil', L, [2, 5, 6, 7, 8, 9, 10, 11], 'fenouils?'],
  ['Fève', L, [4, 5, 6, 7, 8], 'feves?'],
  ['Frisée', L, [5, 10], 'frisee|chicoree frisee'],
  ['Haricot vert', L, [6, 7, 8, 10], 'haricots? verts?', { narrow: true }],
  ['Laitue', L, [4, 5, 6, 7, 8, 10], 'laitues?|salade verte'],
  ['Mâche', L, [1, 2, 11, 12], 'mache'],
  ['Maïs', L, [8, 9, 10], 'mais (doux|frais)|epis? de mais'],
  ['Navet', L, [1, 2, 3, 5, 8, 9, 10, 11], 'navets?'],
  ['Oseille', L, [4, 5, 7, 8, 9], 'oseille'],
  ['Panais', L, [1, 2, 3, 10, 11, 12], 'panais'],
  ['Patate douce', L, [9, 10, 11], 'patates? douces?'],
  ['Petit pois', L, [5, 6, 7], 'petits? pois', { narrow: true }],
  ['Poireau', L, [1, 2, 3, 9, 10, 11, 12], 'poireaux?'],
  ['Poivron', L, [6, 7, 8, 9, 10], 'poivrons?', { narrow: true }],
  ['Pomme de terre', L, [1, 5, 6, 7, 8, 10, 11, 12], 'pommes? de terre'],
  ['Radis noir', L, [1], 'radis noirs?'],
  ['Radis', L, [3, 4, 5, 6, 7, 10], 'radis'],
  ['Roquette', L, [5], 'roquette'],
  ['Rutabaga', L, [2], 'rutabagas?'],
  ['Tomate', L, [6, 7, 8, 9, 10], 'tomates?', { narrow: true }],

  ['Abricot', F, [6, 7, 8], 'abricots?', { narrow: true }],
  ['Cassis', F, [6, 7, 8, 9], 'cassis'],
  ['Cerise', F, [5, 6, 7], 'cerises?', { narrow: true }],
  ['Châtaigne', F, [10, 11, 12], 'chataignes?|marrons?'],
  ['Citron', F, [1, 2, 3, 9, 10, 11, 12], 'citrons?'],
  ['Clémentine', F, [1, 2, 11, 12], 'clementines?'],
  ['Coing', F, [10, 11, 12], 'coings?'],
  ['Figue', F, [8, 9, 10], 'figues?', { narrow: true }],
  ['Fraise', F, [4, 5, 6, 7, 8, 9, 10], 'fraises?', { narrow: true }],
  ['Framboise', F, [6, 7, 8, 9, 10], 'framboises?', { narrow: true }],
  ['Grenade', F, [9, 10, 11], 'grenades?'],
  ['Groseille', F, [6, 7, 8, 9, 10], 'groseilles?'],
  ['Kaki', F, [10, 11, 12], 'kakis?'],
  ['Kiwi', F, [1, 2, 3, 10, 11, 12], 'kiwis?'],
  ['Mandarine', F, [1, 3, 10, 11, 12], 'mandarines?'],
  ['Melon', F, [6, 7, 8], 'melons?', { narrow: true }],
  ['Mirabelle', F, [8, 9], 'mirabelles?'],
  ['Mûre', F, [7, 8, 9, 10], 'mures?'],
  ['Myrtille', F, [7, 8, 10], 'myrtilles?'],
  ['Nectarine', F, [7, 8], 'nectarines?|brugnons?', { narrow: true }],
  ['Orange', F, [1, 2, 3, 4, 11, 12], 'oranges?'],
  ['Pamplemousse', F, [1, 2, 3, 4, 11, 12], 'pamplemousses?|pomelos?'],
  ['Pastèque', F, [7, 8], 'pasteques?', { narrow: true }],
  ['Pêche', F, [6, 7, 8, 9, 10], 'peches?', { narrow: true }],
  ['Poire', F, [1, 2, 3, 8, 9, 10, 11, 12], 'poires?'],
  ['Pomme', F, [1, 2, 3, 8, 9, 10, 11, 12], 'pommes?'],
  ['Prune', F, [8, 9, 10], 'prunes?|quetsches?', { narrow: true }],
  ['Raisin', F, [9, 10], 'raisins?', { narrow: true }],
  ['Rhubarbe', F, [4, 5, 6], 'rhubarbe'],

  ['Ananas', F, [1, 3, 12], 'ananas', { far: true }],
  ['Avocat', L, [2, 4, 12], 'avocats?', { far: true }],
  ['Banane', F, [1, 4, 11, 12], 'bananes?', { far: true }],
  ['Fruit de la passion', F, [1], 'fruits? de la passion', { far: true }],
  ['Litchi', F, [1, 10, 12], 'litchis?', { far: true }],
  ['Mangue', F, [12], 'mangues?', { far: true }],
  ['Papaye', F, [1, 12], 'papayes?', { far: true }],
].map(([name, kind, months, re, opts]) => ({ name, kind, months, re: new RegExp(`^(${re})(?![a-z-])`), ...opts }))

const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()

// Ce qui se garde ou se transforme n'a pas de saison, et un plat non plus.
const NOT_FRESH_RE = /surgel|conserve|appertis|egoutt|\bsec\b|\bsecs\b|\bseche|deshydrat|lyophilis|confit|poudre|puree|coulis|concentre|sirop|\bjus\b|nectar|chips|frites?\b|farine|fecule|graines?\b|huile|soupe|potage|\bpele|vinaigre|marine|saumure|eau.de.vie|farci|creme|gratin|tarte|boisson|citrons? verts?|barbarie|noisettes?\b|dauphine|duchesse|noix/

const memo = new Map()
export function findProduce(name) {
  if (!memo.has(name)) {
    const n = normalize(name)
    memo.set(name, NOT_FRESH_RE.test(n) ? null : PRODUCE.find(p => p.re.test(n)) || null)
  }
  return memo.get(name)
}

export const monthOf = (dateStr) => Number(dateStr.slice(5, 7))
export const inMonth = (p, month) => p.months.includes(month)

// Pastille « De saison ».
export function isInSeason(name, month) {
  const p = findProduce(name)
  return !!p && !p.far && inMonth(p, month)
}

export function seasonalList(month) {
  const now = PRODUCE.filter(p => inMonth(p, month)).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  return {
    legumes: now.filter(p => p.kind === L && !p.far),
    fruits: now.filter(p => p.kind === F && !p.far),
    far: now.filter(p => p.far),
  }
}

// « janvier à mars, octobre à décembre »
export function monthsLabel(months) {
  if (months.length === 12) return 'toute l’année'
  const has = new Set(months)
  const next = (m) => (m % 12) + 1
  const starts = [...has].filter(m => !has.has(((m + 10) % 12) + 1)).sort((a, b) => a - b)
  return starts.map(s => {
    let e = s
    while (has.has(next(e))) e = next(e)
    return e === s ? MONTHS[s - 1] : `${MONTHS[s - 1]} à ${MONTHS[e - 1]}`
  }).join(', ')
}

// ── Recettes (planificateur) ────────────────────────────────────────────────
// Saison « Ce mois-ci » : rangée à côté de Printemps, Été… dans `saisons`, sur
// des copies en mémoire (jamais enregistrée).
export const MONTH_SEASON = 'Mois'

const MIN_G = 40 // par portion : une rondelle de citron ne fait pas la saison

// Nettement hors saison : ni ce mois-ci, ni le mois d'avant ou d'après.
const clearlyOut = (p, month) => p.narrow && ![month, (month % 12) + 1, ((month + 10) % 12) + 1].some(m => inMonth(p, m))

// `rows` : ingrédients d'une portion. De saison = au moins un fruit ou légume
// frais du mois, et aucun nettement hors saison.
export function recipeInSeason(rows, month) {
  const grams = new Map()
  for (const r of rows || []) {
    const p = findProduce(r.food_name)
    if (p && !p.far) grams.set(p, (grams.get(p) || 0) + (Number(r.qty_g) || 0))
  }
  const main = [...grams].filter(([, g]) => g >= MIN_G).map(([p]) => p)
  return main.some(p => inMonth(p, month)) && !main.some(p => clearlyOut(p, month))
}

export function withMonthSeason(entities, rowsById, month) {
  return entities.map(e => (recipeInSeason(rowsById.get(e.id), month) ? { ...e, saisons: [...(e.saisons || []), MONTH_SEASON] } : e))
}
