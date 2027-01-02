import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { resolveRegimes, recipeRegimes, REGIME_KEYS } from '../lib/regimes'
import { loadGlRecipes } from './useGlycemic'
import { applyIngredientsDetail, withReplacements } from '../lib/ingredientsDetail'

// ─────────────────────────────────────────────────────────────────────────────
// useRegimesContext — ce qu'il faut charger pour savoir si des lignes d'aliments
// sont sans gluten, sans lactose, sans sucre (docs/regimes.md) :
//   - les corrections faites à la main (table regimes_corrections) ;
//   - la colonne ciqual.regimes, et la fiche des aliments perso ;
//   - les recettes rangées dans un repas type, jugées par leurs ingrédients.
// Renvoie { ctx, loading } ; ctx.verdictsOf(ligne) donne { gluten: 'sans', … }.
// ─────────────────────────────────────────────────────────────────────────────

const isUuid = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const CHUNK = 100 // identifiants par requête, pour garder une URL raisonnable

// Lien d'un aliment avec sa correction. Sans identifiant (produit supprimé…) :
// son nom en tient lieu.
export const regimeRef = (row) => ({
  source: row.food_source || 'ciqual',
  refId: String(row.food_ref_id ?? row.food_name ?? ''),
})
const keyOf = (row) => { const { source, refId } = regimeRef(row); return `${source}:${refId}` }

// Caches de session, partagés par tous les écrans.
const foodCache = new Map()   // 'ciqual:20009' → { stored, food } | null
const pending = new Map()
let corrections = { userId: null, map: new Map(), promise: null }

let version = 0
const listeners = new Set()
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
const getVersion = () => version
const notify = () => { version += 1; listeners.forEach(fn => fn()) }

function ensureCorrections(userId) {
  if (corrections.userId !== userId) corrections = { userId, map: new Map(), promise: null }
  if (!userId) return Promise.resolve()
  if (!corrections.promise) {
    const own = corrections
    own.promise = supabase.from('regimes_corrections').select('food_source, food_ref_id, regimes').eq('user_id', userId)
      .then(({ data, error }) => {
        if (error) throw error
        for (const r of data || []) own.map.set(`${r.food_source}:${r.food_ref_id}`, r.regimes || {})
      })
      .catch(e => { own.promise = null; console.error('regimes_corrections', e) })
  }
  return corrections.promise
}

const SOURCES = {
  ciqual: {
    table: 'ciqual', id: 'alim_code', cols: 'alim_code, alim_nom, categorie, sucres, lactose, regimes', valid: () => true,
    toEntry: r => ({ stored: r.regimes, food: { nom: r.alim_nom, categorie: r.categorie, sucres: r.sucres, lactose: r.lactose } }),
  },
  custom: {
    table: 'aliments_custom', id: 'id', cols: 'id, nom, categorie, sucres, lactose', valid: isUuid,
    toEntry: r => ({ stored: null, food: { nom: r.nom, categorie: r.categorie, sucres: r.sucres, lactose: r.lactose } }),
  },
}

async function ensureFoods(rows) {
  const waits = []
  for (const [source, { table, id, cols, valid, toEntry }] of Object.entries(SOURCES)) {
    const ids = [...new Set(rows.filter(r => (r.food_source || 'ciqual') === source && r.food_ref_id != null)
      .map(r => String(r.food_ref_id)).filter(valid))]
    const missing = ids.filter(i => !foodCache.has(`${source}:${i}`) && !pending.has(`${source}:${i}`))
    for (let n = 0; n < missing.length; n += CHUNK) {
      const part = missing.slice(n, n + CHUNK)
      const p = supabase.from(table).select(cols).in(id, part).then(({ data, error }) => {
        for (const i of part) pending.delete(`${source}:${i}`)
        if (error) { console.error('regimes', table, error); return }
        for (const i of part) foodCache.set(`${source}:${i}`, null)
        for (const r of data || []) foodCache.set(`${source}:${r[id]}`, toEntry(r))
      })
      for (const i of part) pending.set(`${source}:${i}`, p)
    }
    for (const i of ids) { const p = pending.get(`${source}:${i}`); if (p) waits.push(p) }
  }
  await Promise.all(waits)
}

const foodVerdicts = (row) => {
  const entry = foodCache.get(keyOf(row))
  return resolveRegimes(entry?.food || { nom: row.food_name }, {
    stored: entry?.stored, correction: corrections.map.get(keyOf(row)),
  })
}

export function useRegimesContext(rows, enabled = true) {
  const { user } = useAuth()
  const userId = user?.id || null
  const currentVersion = useSyncExternalStore(subscribe, getVersion)
  const key = useMemo(
    () => (enabled ? `${userId}|${[...new Set(withReplacements(rows).map(keyOf))].sort().join(',')}` : null),
    [enabled, userId, rows],
  )
  const [state, setState] = useState({ key: null, recipes: new Map() })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const load = async () => {
      const recipeIds = [...new Set((rows || []).filter(r => r.food_source === 'recette' && isUuid(String(r.food_ref_id))).map(r => String(r.food_ref_id)))]
      const [recipes] = await Promise.all([
        recipeIds.length ? loadGlRecipes(recipeIds).catch(() => new Map()) : new Map(),
        ensureCorrections(userId),
      ])
      await ensureFoods([...withReplacements(rows), ...[...recipes.values()].flatMap(r => r.ingredients)])
      return recipes
    }
    load().catch(e => { console.error('useRegimesContext', e); return new Map() })
      .then(recipes => { if (!cancelled) setState({ key, recipes }) })
    return () => { cancelled = true }
    // `key` résume `rows`. La version compte : une fiche oubliée est à relire.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled, currentVersion])

  const ctx = useMemo(() => ({
    verdictsOf: (row) => {
      if (row.food_source !== 'recette') return foodVerdicts(row)
      const found = recipeRegimes(applyIngredientsDetail(state.recipes.get(String(row.food_ref_id))?.ingredients, row.ingredients_detail), foodVerdicts)
      return found && Object.fromEntries(REGIME_KEYS.map(k => [k, found[k].verdict]))
    },
    correctionOf: (row) => corrections.map.get(keyOf(row)) || null,
    // Les caches sont partagés : `state` et la version disent quand ils changent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [state, currentVersion])

  return { ctx, loading: enabled && state.key !== key }
}

// Corrections seules, pour une liste dont les aliments portent déjà `regimes`
// (l'explorateur).
export function useRegimeCorrections() {
  const { user } = useAuth()
  const userId = user?.id || null
  const currentVersion = useSyncExternalStore(subscribe, getVersion)
  useEffect(() => {
    let cancelled = false
    ensureCorrections(userId)?.then(() => { if (!cancelled && corrections.map.size) notify() })
    return () => { cancelled = true }
  }, [userId])
  return useMemo(
    () => (source, refId) => corrections.map.get(`${source}:${refId}`) || null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [currentVersion],
  )
}

// Enregistre le choix fait à la main pour une étiquette ; `verdict` null = revenir
// au classement de départ. Tous les écrans ouverts se recalculent.
export async function saveRegimeCorrection(userId, row, regimeKey, verdict) {
  await ensureCorrections(userId)
  const { source, refId } = regimeRef(row)
  const key = `${source}:${refId}`
  const next = { ...(corrections.map.get(key) || {}) }
  if (verdict) next[regimeKey] = verdict
  else delete next[regimeKey]
  const empty = Object.keys(next).length === 0
  const table = supabase.from('regimes_corrections')
  const { error } = empty
    ? await table.delete().eq('user_id', userId).eq('food_source', source).eq('food_ref_id', refId)
    : await table.upsert({ user_id: userId, food_source: source, food_ref_id: refId, regimes: next, updated_at: new Date().toISOString() })
  if (error) return { error }
  if (empty) corrections.map.delete(key)
  else corrections.map.set(key, next)
  notify()
  return { error: null }
}

// À appeler quand la fiche d'un aliment perso est enregistrée (nom, sucres…).
export function forgetRegimeFood(id) {
  if (id == null) return
  foodCache.delete(`custom:${id}`)
  notify()
}
