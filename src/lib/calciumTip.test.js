import { describe, it, expect } from 'vitest'
import { calciumTip, lowCalciumSource, pickCalciumFood } from './calciumTip'

const row = (food_name, calcium, extra = {}) => ({ food_name, calcium, food_source: 'ciqual', ...extra })

describe('calcium vraiment absorbé', () => {
  it('reconnaît les légumes riches en oxalates, pas les plats', () => {
    for (const n of ['Épinard, cuit', 'Pousses d’épinards', 'Rhubarbe, tige, cuite', 'Bette, crue', 'Oseille']) expect(lowCalciumSource(n), n).toBeTruthy()
    for (const n of ['Épinards à la crème', 'Betterave', 'Quiche aux épinards', 'Chou frisé', 'Tarte à la rhubarbe']) expect(lowCalciumSource(n), n).toBeNull()
  })
  it('prévient quand une bonne part vient des épinards', () => {
    expect(calciumTip([row('Épinard, cuit', 240), row('Yaourt', 180)], 950)).toEqual({ totalMg: 420, blockedMg: 240, labels: ['des épinards'] })
  })
  it('se tait si la part est faible, si le reste suffit, ou pour une recette', () => {
    expect(calciumTip([row('Épinard, cuit', 60)], 950)).toBeNull()
    expect(calciumTip([row('Épinard, cuit', 150), row('Comté', 600)], 950)).toBeNull()
    expect(calciumTip([row('Épinard, cuit', 500), row('Comté', 1000)], 950)).toBeNull()
    expect(calciumTip([row('Épinards maison', 300, { food_source: 'recette' })], 950)).toBeNull()
    expect(calciumTip([], 950)).toBeNull()
  })
})

describe('meilleure source parmi les favoris', () => {
  const food = (alim_nom, calcium, o = {}) => ({ alim_nom, calcium, energie_kcal: 60, _source: 'custom', ...o })
  it('compare le calcium absorbé, à la portion', () => {
    const list = [food('Épinard, cuit', 240), food('Yaourt nature', 150, { portions: [{ label: 'pot', g: 125 }] }), food('Chou frisé, cuit', 150), food('Thym séché', 1200)]
    expect(pickCalciumFood(list).food.alim_nom).toBe('Chou frisé, cuit')
    expect(pickCalciumFood([list[0], list[1]])).toMatchObject({ grams: 125, mg: 187.5 })
    expect(pickCalciumFood([list[0]])).toBeNull()
  })
  it('évite le lactose quand le suivi FODMAP est activé', () => {
    const milk = [food('Lait demi-écrémé', 120, { lactose: 4.8, portions: [{ label: 'verre', g: 200 }] })]
    expect(pickCalciumFood(milk)).not.toBeNull()
    expect(pickCalciumFood(milk, { fodmap: true })).toBeNull()
  })
})
