// ─────────────────────────────────────────────────────────────────────────────
// shoppingDishes — quel plat afficher sous un article de la liste de courses
// quand elle est générée depuis des repas planifiés. PUR.
//
// Un repas planifié peut réunir plusieurs plats (nom « Chili con carne + Mug
// cake ») : chaque ingrédient ne doit citer que le plat qui le contient, pas le
// repas entier.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * @param {object} repas  ligne repas_planifies ({ nom, source_type, items })
 * @param {object} item   un de ses items
 * @returns {string|null} nom du plat, ou null si aucun plat précis ne le contient
 */
export function dishNameForItem(repas, item) {
  if (item.food_source === 'recette') return item.food_name || null
  // Posé par le planificateur (planToPlannedRows) ; null = aliment ajouté à côté
  // des plats.
  if (item.source_nom !== undefined) return item.source_nom
  // Repas planifiés avant l'ajout de `source_nom` : impossible de savoir auquel
  // des plats réunis l'aliment appartient, on n'en cite aucun.
  if (repas.source_type === 'libre' && repas.nom?.includes(' + ')) return null
  return repas.nom || null
}
