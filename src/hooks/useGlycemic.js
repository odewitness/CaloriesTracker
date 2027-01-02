import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { withReplacements } from '../lib/ingredientsDetail'

// ─────────────────────────────────────────────────────────────────────────────
// useGlycemicContext — ce qu'il faut charger pour chiffrer la charge
// glycémique de lignes de journal au-delà des aliments Ciqual (chantier
// « Index et charge glycémiques », Palier 3 — docs/index-glycemique.md) :
//   - l'IG saisi dans les fiches des aliments perso (aliments_custom.ig) ;
//   - les recettes et leurs ingrédients (glucides), pour compter une recette
//     par ce qu'elle contient.
// Renvoie { ctx, loading } ; ctx = { customGi: Map, recipes: Map } est passé
// à evaluateDayGl / sumGl (src/lib/glycemic.js).
// ─────────────────────────────────────────────────────────────────────────────

const isUuid = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const idsOf = (rows, source) => [...new Set((rows || [])
  .filter(r => r.food_source === source && isUuid(String(r.food_ref_id)))
  .map(r => String(r.food_ref_id)))].sort()

// IG des aliments perso : cache de session, vidé par forgetCustomGi() quand
// la fiche est enregistrée.
const customGiCache = new Map()
const pendingCustom = new Map()

export function forgetCustomGi(id) {
  if (id != null) customGiCache.delete(String(id))
}

async function ensureCustomGi(ids) {
  const missing = ids.filter(c => !customGiCache.has(c) && !pendingCustom.has(c))
  if (missing.length) {
    const p = supabase.from('aliments_custom').select('id, ig').in('id', missing)
      .then(({ data, error }) => {
        for (const c of missing) pendingCustom.delete(c)
        if (error) throw error
        for (const c of missing) customGiCache.set(c, null)
        for (const r of data || []) customGiCache.set(String(r.id), r.ig ?? null)
      })
    for (const c of missing) pendingCustom.set(c, p)
  }
  await Promise.all(ids.map(c => pendingCustom.get(c)).filter(Boolean))
}

// Recettes : pas de cache de session (une recette peut être modifiée entre
// deux ouvertures), seules les requêtes identiques en cours sont partagées.
const RECIPE_COLS = 'id, nom, portions, poids_cuit_g, poids_cru_g'
const INGREDIENT_COLS = 'id, recette_id, food_name, food_source, food_ref_id, qty_g, glucides'
const pendingRecipes = new Map()

export function loadGlRecipes(ids) {
  const key = [...ids].sort().join(',')
  if (!pendingRecipes.has(key)) {
    const p = (async () => {
      const [{ data: recs, error: e1 }, { data: ings, error: e2 }] = await Promise.all([
        supabase.from('recettes').select(RECIPE_COLS).in('id', ids),
        supabase.from('recette_ingredients').select(INGREDIENT_COLS).in('recette_id', ids),
      ])
      if (e1 || e2) throw e1 || e2
      await ensureCustomGi(idsOf(ings, 'custom')).catch(() => {})
      const out = new Map()
      for (const r of recs || []) out.set(String(r.id), { recette: r, ingredients: [] })
      for (const i of ings || []) out.get(String(i.recette_id))?.ingredients.push(i)
      return out
    })().finally(() => pendingRecipes.delete(key))
    pendingRecipes.set(key, p)
  }
  return pendingRecipes.get(key)
}

export function useGlycemicContext(rows, enabled = true) {
  const customIds = enabled ? idsOf(withReplacements(rows), 'custom') : []
  const recipeIds = enabled ? idsOf(rows, 'recette') : []
  const key = `${customIds.join(',')}|${recipeIds.join(',')}`
  const [state, setState] = useState({ key: null, recipes: new Map() })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    Promise.all([
      ensureCustomGi(customIds).catch(() => {}),
      recipeIds.length ? loadGlRecipes(recipeIds).catch(() => new Map()) : new Map(),
    ]).then(([, recipes]) => { if (!cancelled) setState({ key, recipes }) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])

  const loading = enabled && state.key !== key
  const ctx = useMemo(
    () => ({ customGi: customGiCache, recipes: state.recipes }),
    // customGiCache est un Map partagé : `state` change quand il est rempli.
    [state],
  )
  return { ctx, loading }
}

// IG saisi dans la fiche d'un aliment perso reconstruit depuis le journal
// (l'objet n'y porte pas `ig`). undefined tant que rien n'est chargé ou si
// l'aliment n'est pas concerné.
export function useCustomGi(food, enabled = true) {
  const id = enabled && food?._source === 'custom' && !('ig' in food) && isUuid(String(food.id))
    ? String(food.id) : null
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!id || customGiCache.has(id)) return
    let cancelled = false
    ensureCustomGi([id]).catch(() => {}).then(() => { if (!cancelled) setTick(t => t + 1) })
    return () => { cancelled = true }
  }, [id])
  return id ? customGiCache.get(id) : undefined
}

// Recette + ingrédients pour le panneau d'une fiche. data = null tant que ça
// charge ou si la recette est introuvable. `detail` : journal.ingredients_detail,
// pour l'IG des aliments perso mis à la place d'un ingrédient.
export function useGlRecipe(recipeId, enabled = true, detail = null) {
  const [state, setState] = useState({ id: null, data: null })
  const customKey = idsOf((detail || []).filter(d => d.remplace), 'custom').join(',')
  useEffect(() => {
    if (!recipeId || !enabled) return
    let cancelled = false
    Promise.all([
      loadGlRecipes([String(recipeId)]),
      customKey ? ensureCustomGi(customKey.split(',')).catch(() => {}) : null,
    ])
      .then(([m]) => { if (!cancelled) setState({ id: recipeId, data: m.get(String(recipeId)) || null }) })
      .catch(() => { if (!cancelled) setState({ id: recipeId, data: null }) })
    return () => { cancelled = true }
  }, [recipeId, enabled, customKey])
  return { data: state.id === recipeId ? state.data : null, ctx: { customGi: customGiCache, recipes: new Map() } }
}
