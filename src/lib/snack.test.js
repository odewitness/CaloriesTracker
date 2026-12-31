import { describe, it, expect } from 'vitest'
import { snackKind, snackCandidates, pickSnacks, recurringHunger, addHunger } from './snack'

const food = (alim_nom, o = {}) => ({ alim_nom, _source: 'custom', energie_kcal: 60, proteines: 1, glucides: 10, lipides: 0, fibres: 3, ...o })
const names = (list, opt) => snackCandidates(list, opt).map(c => c.food.alim_nom)

describe('reconnaître une collation', () => {
  it('garde ce qui se mange tel quel', () => {
    const kinds = Object.entries({
      'Pomme, crue': 'fruit', 'Noix, cerneaux': 'noix', 'Yaourt nature': 'laitage', 'Œuf, dur': 'oeuf', 'Carotte, crue': 'legume',
      'Houmous': 'proteine', 'Comté': 'fromage', 'Pain complet': 'pain', 'Compote de pomme sans sucres ajoutés': 'fruit',
    })
    for (const [n, k] of kinds) expect(snackKind(food(n))?.key, n).toBe(k)
  })

  it('écarte ingrédients, plats et sucreries', () => {
    for (const n of ['Pomme de terre', 'Noix de coco', 'Noix de muscade', 'Œuf, cru', 'Thon, cru', 'Carotte, cuite', 'Farine de blé', 'Riz', 'Poulet rôti',
      'Pain d’épices', 'Yaourt aux fruits, sucré', 'Abricot, sec', 'Jus de pomme', 'Céleri-rave', 'Tomate, concentré', 'Pomme au chocolat']) {
      expect(snackKind(food(n)), n).toBeNull()
    }
  })
})

describe('choisir les collations', () => {
  it('demande des fibres ou des protéines et une charge glycémique faible', () => {
    expect(names([food('Pomme'), food('Raisin', { fibres: 0.9 }), food('Banane', { glucides: 60, ig: 70 }), food('Skyr nature', { fibres: 0, proteines: 10, glucides: 4 })]))
      .toEqual(['Pomme', 'Skyr nature'])
  })

  it('plafonne la portion', () => {
    const [c] = snackCandidates([food('Amandes', { energie_kcal: 600, fibres: 12, glucides: 9, proteines: 21 })])
    expect(c).toMatchObject({ grams: 30, kcal: 180 })
    expect(snackCandidates([food('Pomme', { portions: [{ label: '1 pomme', g: 150 }] })])[0].grams).toBe(150)
  })

  it('évite les FODMAP seulement si le suivi est activé', () => {
    const list = [food('Pomme', { fructose: 7, glucose: 2 })]
    expect(names(list)).toHaveLength(1)
    expect(names(list, { fodmap: true })).toHaveLength(0)
  })

  it('varie les types, sans doublon', () => {
    const c = snackCandidates([food('Pomme'), food('Poire'), food('Orange'), food('Pomme'), food('Carotte'), food('Noix', { glucides: 7, fibres: 9 })])
    expect(c).toHaveLength(5)
    for (let i = 0; i < 10; i++) expect(new Set(pickSnacks(c).map(x => x.kind)).size).toBe(3)
    expect(pickSnacks(c.slice(0, 2))).toHaveLength(2)
  })
})

describe('petits creux qui reviennent', () => {
  const at = (date, h) => ({ date, min: h * 60 })
  it('trois jours à la même heure désignent le repas d’avant', () => {
    const log = [at('2026-12-28', 16), at('2026-12-29', 16.5), at('2026-12-31', 16)]
    expect(recurringHunger(log, '2026-12-31', 16 * 60)).toEqual({ meal: 'déjeuner' })
    expect(recurringHunger(log, '2026-12-31', 10 * 60)).toBeNull()
    expect(recurringHunger(log.slice(1), '2026-12-31', 16 * 60)).toBeNull()
    expect(recurringHunger(log, '2027-01-20', 16 * 60)).toBeNull()
  })
  it('rouvrir la feuille ne compte pas deux fois', () => {
    const log = addHunger([], '2026-12-31', 960)
    expect(addHunger(log, '2026-12-31', 980)).toBe(log)
    expect(addHunger(log, '2026-12-31', 600)).toHaveLength(2)
  })
})
