// ─────────────────────────────────────────────────────────────────────────────
// Sources des recettes (recettes.source_type / source_valeur) regroupées pour
// le filtre « Source » : un livre par titre (casse, accents et espaces ignorés),
// un site par nom de domaine (chaque recette a son propre lien, filtrer par URL
// complète n'aurait pas de sens). Logique pure, sans JSX.
// ─────────────────────────────────────────────────────────────────────────────
export const NO_SOURCE_KEY = 'none'
export const NO_SOURCE_LABEL = 'Sans source'

const SOURCE_ICONS = { livre: '📖', lien: '🔗', none: '∅' }

const normalize = (s) => (s || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim()

// « https://www.quitoque.fr/recettes/x » → « quitoque.fr ». Un lien partagé
// depuis un téléphone peut contenir le titre de la page avant l'adresse : c'est
// alors ce titre qui sert de libellé (l'adresse n'est souvent qu'un raccourci).
function linkLabel(value) {
  if (/\s/.test(value)) {
    const title = value.replace(/https?:\/\/\S+/gi, ' ').replace(/\s+/g, ' ').trim()
    if (title) return title
  }
  const url = value.match(/https?:\/\/\S+/i)?.[0] || `https://${value}`
  try {
    return new URL(url).hostname.replace(/^(www|app|m)\.(?=.+\.)/, '') || value
  } catch {
    return value
  }
}

// { key, label, type } de la source d'une recette ; type : 'livre' | 'lien' | 'none'.
export function getRecipeSource(recette) {
  const value = (recette.source_valeur || '').trim()
  if (!value) return { key: NO_SOURCE_KEY, label: NO_SOURCE_LABEL, type: 'none' }
  const type = recette.source_type === 'livre' ? 'livre' : 'lien'
  const label = type === 'livre' ? value.replace(/\s+/g, ' ') : linkLabel(value)
  return { key: `${type}:${normalize(label)}`, label, type }
}

// Sources présentes dans les recettes, les plus utilisées d'abord, « Sans
// source » à la fin : [{ key, label, type, count }].
export function listRecipeSources(recettes) {
  const byKey = new Map()
  for (const r of recettes) {
    const source = getRecipeSource(r)
    const known = byKey.get(source.key)
    if (known) known.count++
    else byKey.set(source.key, { ...source, count: 1 })
  }
  return [...byKey.values()].sort((a, b) =>
    (a.type === 'none') - (b.type === 'none') || b.count - a.count || a.label.localeCompare(b.label, 'fr'))
}

// Tous les mots tapés doivent se retrouver dans le nom de la source, dans
// n'importe quel ordre. « livre » et « site » / « lien » trouvent tout le type.
const TYPE_WORDS = { livre: 'livre', lien: 'site lien', none: '' }
export function searchRecipeSources(sources, query) {
  const words = normalize(query).split(' ').filter(Boolean)
  if (words.length === 0) return sources
  return sources.filter(s => {
    const text = `${normalize(s.label)} ${TYPE_WORDS[s.type]}`
    return words.every(w => text.includes(w))
  })
}

// Une recette matche si sa source est l'une des sources cochées ; aucune
// cochée = pas de filtre.
export function filterBySources(list, keys) {
  if (!keys || keys.length === 0) return list
  return list.filter(r => keys.includes(getRecipeSource(r).key))
}

// Libellé d'une source cochée. Si plus aucune recette ne l'utilise (recette
// modifiée depuis), on retombe sur le nom contenu dans la clé.
export function describeSource(key, sources = []) {
  if (key === NO_SOURCE_KEY) return NO_SOURCE_LABEL
  return sources.find(s => s.key === key)?.label || key.slice(key.indexOf(':') + 1)
}

export function sourceIcon(key) {
  return SOURCE_ICONS[key.split(':')[0]] || SOURCE_ICONS.lien
}
