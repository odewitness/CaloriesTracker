import { describe, expect, it } from 'vitest'
import { EXPORT_TABLES, buildJournalCsv, fetchFullExport } from './exportData'

const entry = (extra) => ({ date: '2026-12-01', created_at: '2026-12-01T08:00:00Z', meal: 'Dîner', food_name: 'Riz', qty_g: 100, ...extra })

describe('buildJournalCsv', () => {
  const parse = (csv) => csv.replace('\uFEFF', '').split('\r\n')

  it('écrit pour Excel en français et laisse vide ce qui est inconnu', () => {
    const csv = buildJournalCsv([entry({ energie_kcal: 1130.5, proteines: 0, fer: null })])
    expect(csv.startsWith('\uFEFFDate;Repas;Aliment;')).toBe(true)
    expect(parse(csv)[1]).toMatch(/^2026-12-01;Dîner;Riz;100;1130,5;0;;/)
  })
  it('trie par date et protège les textes', () => {
    const rows = parse(buildJournalCsv([
      entry({ date: '2026-12-02', food_name: 'Pain ; "maison"' }),
      entry({ food_name: '=1+1' }),
    ]))
    expect(rows[1]).toContain(";'=1+1;")
    expect(rows[2]).toContain('"Pain ; ""maison"""')
  })
  it('donne un nom lisible à chaque colonne', () => {
    expect(parse(buildJournalCsv([]))[0].split(';').filter(label => /_/.test(label))).toEqual([])
  })
})

describe('fetchFullExport', () => {
  // Fausse base : note les filtres et renvoie une ligne par table.
  const fakeDb = ({ failing } = {}) => {
    const filters = {}
    return {
      filters,
      from: (table) => {
        const query = {
          select: () => query,
          order: () => query,
          eq: (column, value) => { filters[table] = [column, value]; return query },
          or: (value) => { filters[table] = value; return query },
          range: async () => (table === failing ? { error: new Error('coupure') } : { data: [{ table }] }),
        }
        return query
      },
    }
  }

  it('filtre chaque table sur le compte', async () => {
    const db = fakeDb()
    const { donnees } = await fetchFullExport(db, 'moi')
    expect(Object.keys(donnees)).toHaveLength(EXPORT_TABLES.length + 1)
    for (const { table } of EXPORT_TABLES) expect(db.filters[table][1]).toBe('moi')
    expect(db.filters.partages_journal[0]).toBe('auteur_id')
    expect(db.filters.amities).toContain('demandeur_id.eq.moi')
  })
  it('échoue en entier si une table ne répond pas', async () => {
    await expect(fetchFullExport(fakeDb({ failing: 'sommeil' }), 'moi')).rejects.toThrow('coupure')
  })
})
