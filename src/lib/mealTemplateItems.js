import { scaleNutrients, parseDecimal } from './nutrients'

// ─────────────────────────────────────────────────────────────────────────────
// Changement de grammage d'un aliment dans l'édition d'un repas type.
//
// Pendant la saisie, le champ passe par des états vides ou partiels (« », « 1 »
// avant « 150 »). On garde donc à part le texte tapé (`_qtyText`) et l'aliment
// d'origine (`_base`), et on recalcule toujours depuis l'origine : ni un champ
// vide ni les arrondis successifs n'abîment les valeurs. Ces deux clés sont
// retirées à l'enregistrement (cleanTemplateItem).
// ─────────────────────────────────────────────────────────────────────────────
export function resizeTemplateItem(item, text) {
  const base = item._base || item
  const draft = { ...item, _base: base, _qtyText: text }
  const qty = parseDecimal(text)
  if (!(qty > 0)) return draft
  // Sans grammage de départ, impossible de reproportionner : on garde les valeurs.
  if (!(base.qty_g > 0)) return { ...draft, qty_g: qty }
  return { ...draft, qty_g: qty, ...scaleNutrients(base, qty / base.qty_g) }
}

export function hasInvalidQty(item) {
  return item._qtyText !== undefined && !(parseDecimal(item._qtyText) > 0)
}

export function cleanTemplateItem({ _base, _qtyText, ...item }) {
  return item
}
