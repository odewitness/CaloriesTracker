import { describe, it, expect } from 'vitest'
import { goalStreaks, summarizeGoal } from './history'

const goalKcal = 1800
const today = '2026-12-10'
const streaks = (kcalByDate, excluded = []) =>
  goalStreaks(kcalByDate, { from: '2026-12-01', today, goalKcal, excludedDates: new Set(excluded) })

describe('goalStreaks', () => {
  const threeGoodDays = { '2026-12-07': 1700, '2026-12-08': 1800, '2026-12-09': 1500 }

  it('garde la série tant que la journée en cours est vide ou pas finie', () => {
    expect(streaks(threeGoodDays)).toEqual({ current: 3, record: 3 })
    expect(streaks({ ...threeGoodDays, [today]: 400 })).toEqual({ current: 3, record: 3 })
  })
  it('compte aujourd’hui une fois dans la zone, et casse la série au-dessus', () => {
    expect(streaks({ ...threeGoodDays, [today]: 1600 })).toEqual({ current: 4, record: 4 })
    expect(streaks({ ...threeGoodDays, [today]: 1900 })).toEqual({ current: 0, record: 3 })
  })
  it('un jour vide ou trop bas casse la série, un jour exclu est sauté', () => {
    expect(streaks({ '2026-12-07': 1700, '2026-12-09': 1700 }).current).toBe(1)
    expect(streaks({ ...threeGoodDays, '2026-12-08': 900 }).current).toBe(1)
    expect(streaks({ ...threeGoodDays, '2026-12-08': 3000 }, ['2026-12-08']).current).toBe(2)
  })
})

describe('summarizeGoal', () => {
  it('ne compte que la zone verte, sans l’eau seule ni la journée en cours', () => {
    const kcal = { '2026-12-06': 0, '2026-12-07': 1700, '2026-12-08': 1900, '2026-12-09': 1000, [today]: 300 }
    expect(summarizeGoal(kcal, Object.keys(kcal), goalKcal, today))
      .toEqual({ reached: 1, judged: 3, balance: -800 })
  })
})
