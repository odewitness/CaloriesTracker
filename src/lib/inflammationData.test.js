import { describe, it, expect } from 'vitest'
import { INFLAMMATION_GROUPS, INFLAMMATION_GROUP_FAMILIES, INFLAMMATION_KEYWORDS, getInflammationGroup, inflammationGroupLabel } from './inflammationData'
import { CIQUAL_CODES_BY_GROUP, ciqualInflammationGroup } from './inflammationCiqual'
import { WEEK_CRITERIA, guessGroupFromName } from './inflammation'

const codesOf = (v) => (typeof v === 'string' ? v.split(/[\s,]+/).filter(Boolean) : [...v]).map(String)

describe('table des groupes', () => {
  it('chaque groupe utilisé existe', () => {
    const used = [
      ...Object.keys(CIQUAL_CODES_BY_GROUP),
      ...INFLAMMATION_KEYWORDS.map(k => k.group),
      ...INFLAMMATION_GROUP_FAMILIES.flatMap(f => f.keys),
      ...WEEK_CRITERIA.flatMap(c => c.groups),
    ]
    expect(used.filter(id => !getInflammationGroup(id))).toEqual([])
  })

  it('un aliment Ciqual n’est que dans un groupe, et tous sont classés', () => {
    const codes = Object.values(CIQUAL_CODES_BY_GROUP).flatMap(codesOf)
    expect(new Set(codes).size).toBe(codes.length)
    expect(codes).toHaveLength(3552)
    expect(ciqualInflammationGroup(codes[0])).toBeTruthy()
    expect(ciqualInflammationGroup('pas-un-code')).toBeFalsy()
  })

  it('le choix de la fiche propose tous les groupes, avec un nom distinct', () => {
    const keys = INFLAMMATION_GROUP_FAMILIES.flatMap(f => f.keys)
    expect(new Set(keys.map(k => k.split(':')[0]))).toEqual(new Set(Object.keys(INFLAMMATION_GROUPS)))
    expect(new Set(keys.map(inflammationGroupLabel)).size).toBe(keys.length)
  })
})

describe('groupe deviné d’après le nom', () => {
  it.each([
    ['Champignon shiitaké, cru', 'legumes'],
    ['Oignon nouveau ou cébette, cru', 'legumes'],
    ['Purée d’amande complète, sans sel', 'noix'],
    ['Pois chiches cuits, sans sel', 'legumineuses'],
    ['Edamame, surgelé, cuit', 'soja'],
    ['Riz noir, cuit', 'cereales_completes'],
    ['Riz noir, cru', 'cereales_completes:sec'],
    ['Farine pizza sans gluten', 'feculents_raffines:sec'],
    ['Granola sucré au miel (maison)', 'cereales_sucrees'],
    ['Granola salé (maison)', 'cereales_completes:sec'],
    ['Chocolat noir 85 % de cacao, tablette', 'chocolat_noir'],
    ['Graines de moutarde', 'herbes_epices'],
    ['Scamorza fumée', 'fromages'],
    ['Yaourt à la fraise', 'laitages_sucres'],
    ['Steak de bœuf', 'viande_rouge'],
    ['Huile d’olive vierge extra', 'huile_olive'],
    ['Magnésium liposomal', 'non_note'],
    ['Vin rouge', 'alcool'],
  ])('%s → %s', (name, group) => expect(guessGroupFromName(name)).toBe(group))

  it('ne devine rien quand le nom ne dit rien', () => {
    expect(guessGroupFromName('Provençale')).toBeNull()
    expect(guessGroupFromName('')).toBeNull()
  })
})
