const normalize = (s) => (s || '').toLowerCase().replace(/œ/g, 'oe').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/’/g, "'")

/** Le nom de la recette commence-t-il par la recherche ? */
export const recipeNameStartsWith = (recette, query) => normalize(recette.nom).startsWith(normalize(query).trim().replace(/\s+/g, ' '))

/**
 * Recettes dont le nom contient tous les mots cherchés, sans tenir compte des
 * accents ni de l'ordre des mots. Celles qui commencent par la recherche, puis
 * celles qui la contiennent telle quelle, passent en premier.
 */
export function searchRecipesByName(recettes, query) {
  const q = normalize(query).trim().replace(/\s+/g, ' ')
  if (!q) return recettes
  const words = q.split(' ')
  const rank = (n) => (n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2)
  return recettes
    .map(r => ({ r, n: normalize(r.nom) }))
    .filter(({ n }) => words.every(w => n.includes(w)))
    .sort((a, b) => rank(a.n) - rank(b.n) || a.n.localeCompare(b.n, 'fr'))
    .map(({ r }) => r)
}
