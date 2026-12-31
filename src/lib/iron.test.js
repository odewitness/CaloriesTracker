import { describe, it, expect } from 'vitest'
import { ironMealTip, isTeaOrCoffee, pickVitCFood, ironReminderConflicts } from './iron'

const MEALS = ['Petit-déjeuner', 'Déjeuner', 'Collation', 'Dîner']
const row = (food_name, fer, extra = {}) => ({ food_name, fer, vit_c: 0, qty_g: 150, meal: 'Déjeuner', food_source: 'ciqual', ...extra })

describe('conseil fer aux repas', () => {
  it('signale un repas végétal sans vitamine C', () => {
    expect(ironMealTip([row('Lentille verte, cuite', 4)], MEALS)).toEqual({ meal: 'Déjeuner', ironMg: 4, needsVitC: true, hasTea: false })
  })
  it('se tait avec assez de vitamine C, même déduite du nom', () => {
    expect(ironMealTip([row('Lentilles', 4), row('Brocoli', 0.5, { vit_c: 40 })], MEALS)).toBeNull()
    expect(ironMealTip([row('Lentilles', 4), row('Kiwi maison', 0)], MEALS)).toBeNull()
  })
  it('signale le thé même quand la vitamine C est là', () => {
    const tip = ironMealTip([row('Lentilles', 4), row('Orange', 0, { vit_c: 70 }), row('Thé vert, infusé', 0)], MEALS)
    expect(tip).toMatchObject({ needsVitC: false, hasTea: true })
  })
  it('se tait avec viande ou poisson, sauf substitut végétal', () => {
    expect(ironMealTip([row('Lentilles', 4), row('Saumon fumé', 0.5)], MEALS)).toBeNull()
    expect(ironMealTip([row('Steak végétal au soja', 4)], MEALS)).not.toBeNull()
  })
  it('se tait devant une recette dont le nom ne dit rien', () => {
    expect(ironMealTip([row('Lasagnes de mamie', 5, { food_source: 'recette' })], MEALS)).toBeNull()
    expect(ironMealTip([row('Curry de pois chiches', 5, { food_source: 'recette' })], MEALS)).not.toBeNull()
  })
  it('ignore les œufs, les petites quantités et les compléments', () => {
    expect(ironMealTip([row('Œuf dur', 3)], MEALS)).toBeNull()
    expect(ironMealTip([row('Pain', 1)], MEALS)).toBeNull()
    expect(ironMealTip([row('Fer 14 mg', 14, { meal: 'Compléments' })], MEALS)).toBeNull()
  })
  it('garde le dernier repas concerné', () => {
    expect(ironMealTip([row('Lentilles', 4), row('Tofu', 3, { meal: 'Dîner' })], MEALS).meal).toBe('Dîner')
  })
  it('reconnaît thé et café, pas les desserts ni les tisanes', () => {
    expect(['Thé noir', 'Café expresso', 'Matcha'].every(isTeaOrCoffee)).toBe(true)
    expect(['Glace au café', 'Yaourt au thé', 'Tisane verveine', 'Pathé'].some(isTeaOrCoffee)).toBe(false)
  })
})

describe('favori riche en vitamine C', () => {
  const kiwi = { alim_nom: 'Kiwi', vit_c: 80, energie_kcal: 60, portions: [{ g: 80 }] }
  const mangue = { alim_nom: 'Mangue', vit_c: 120, energie_kcal: 65, portions: [{ g: 150 }], fructose: 5, glucose: 1 }
  it('prend le plus riche, sans aromates ni aliments pauvres', () => {
    expect(pickVitCFood([{ alim_nom: 'Persil frais', vit_c: 170 }, { alim_nom: 'Riz', vit_c: 0 }, kiwi]).food).toBe(kiwi)
    expect(pickVitCFood([{ alim_nom: 'Riz', vit_c: 0 }])).toBeNull()
  })
  it('évite un aliment chargé en FODMAP si le suivi est actif', () => {
    expect(pickVitCFood([kiwi, mangue]).food).toBe(mangue)
    expect(pickVitCFood([kiwi, mangue], { fodmap: true })?.food).not.toBe(mangue)
  })
})

describe('rappels fer et minéraux', () => {
  const supp = (id, nom, heures, extra = {}) => ({ id, nom, rappel: { enabled: true, heures, jours: [] }, portions: [{ g: 1 }], ...extra })
  const fer = supp(1, 'Bisglycinate', [8], { fer: 1400 })
  it('signale un rappel à moins de 2 h, le même jour', () => {
    expect(ironReminderConflicts(fer, [fer, supp(2, 'Magnésium', [9])])).toEqual([{ id: 2, nom: 'Magnésium', heure: '09:00' }])
    expect(ironReminderConflicts(fer, [fer, supp(2, 'Magnésium', [10])])).toEqual([])
  })
  it('ignore les jours différents, les rappels coupés et les autres compléments', () => {
    const lundi = { ...fer, rappel: { enabled: true, heures: [8], jours: [0] } }
    const mardi = supp(2, 'Calcium', [8]); mardi.rappel.jours = [1]
    expect(ironReminderConflicts(lundi, [mardi])).toEqual([])
    expect(ironReminderConflicts(fer, [{ ...supp(2, 'Calcium', [8]), rappel: null }, supp(3, 'Vitamine D', [8])])).toEqual([])
    expect(ironReminderConflicts(supp(3, 'Vitamine D', [8]), [supp(2, 'Calcium', [8])])).toEqual([])
  })
})
