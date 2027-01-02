import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { addDaysStr } from '../lib/sleep'
import { evaluateDayInflammation } from '../lib/inflammation'
import { loadGlRecipes } from './useGlycemic'
import { withReplacements } from '../lib/ingredientsDetail'

// ─────────────────────────────────────────────────────────────────────────────
// useInflammationContext — ce qu'il faut charger pour noter des lignes de
// journal au-delà des aliments Ciqual (docs/score-anti-inflammatoire.md) :
//   - le groupe choisi dans les fiches des aliments perso
//     (aliments_custom.groupe_inflammation) ;
//   - les recettes et leurs ingrédients, pour noter une recette par son contenu.
// Renvoie { ctx, loading } ; ctx = { customGroups: Map, recipes: Map } est passé
// aux fonctions de src/lib/inflammation.js.
// ─────────────────────────────────────────────────────────────────────────────

const isUuid = (v) => typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v)
const idsOf = (rows, source) => [...new Set((rows || [])
  .filter(r => r.food_source === source && isUuid(String(r.food_ref_id)))
  .map(r => String(r.food_ref_id)))].sort()

// Groupes des aliments perso : cache de session, vidé par forgetCustomGroup()
// quand la fiche est enregistrée (les écrans déjà ouverts se recalculent).
const customGroupCache = new Map()
const pendingCustom = new Map()
const CHUNK = 100 // identifiants par requête, pour garder une URL raisonnable

let cacheVersion = 0
const listeners = new Set()
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn) }
const getVersion = () => cacheVersion

export function forgetCustomGroup(id) {
  if (id == null) return
  customGroupCache.delete(String(id))
  cacheVersion += 1
  listeners.forEach(fn => fn())
}

async function ensureCustomGroups(ids) {
  const missing = ids.filter(c => !customGroupCache.has(c) && !pendingCustom.has(c))
  for (let i = 0; i < missing.length; i += CHUNK) {
    const part = missing.slice(i, i + CHUNK)
    const p = supabase.from('aliments_custom').select('id, groupe_inflammation').in('id', part)
      .then(({ data, error }) => {
        for (const c of part) pendingCustom.delete(c)
        if (error) throw error
        for (const c of part) customGroupCache.set(c, null)
        for (const r of data || []) customGroupCache.set(String(r.id), r.groupe_inflammation ?? null)
      })
    for (const c of part) pendingCustom.set(c, p)
  }
  await Promise.all(ids.map(c => pendingCustom.get(c)).filter(Boolean))
}

async function loadRecipes(ids) {
  if (!ids.length) return new Map()
  const recipes = await loadGlRecipes(ids)
  const ingredients = [...recipes.values()].flatMap(r => r.ingredients)
  await ensureCustomGroups(idsOf(ingredients, 'custom')).catch(() => {})
  return recipes
}

export function useInflammationContext(rows, enabled = true) {
  const customIds = enabled ? idsOf(withReplacements(rows), 'custom') : []
  const recipeIds = enabled ? idsOf(rows, 'recette') : []
  const version = useSyncExternalStore(subscribe, getVersion)
  const key = `${customIds.join(',')}|${recipeIds.join(',')}|${version}`
  const [state, setState] = useState({ key: null, recipes: new Map() })

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    Promise.all([
      ensureCustomGroups(customIds).catch(() => {}),
      loadRecipes(recipeIds).catch(() => new Map()),
    ]).then(([, recipes]) => { if (!cancelled) setState({ key, recipes }) })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])

  const loading = enabled && state.key !== key
  const ctx = useMemo(
    () => ({ customGroups: customGroupCache, recipes: state.recipes }),
    // customGroupCache est un Map partagé : `state` change quand il est rempli.
    [state],
  )
  return { ctx, loading }
}

// Groupe choisi dans la fiche d'un aliment perso reconstruit depuis le journal
// (l'objet n'y porte pas `groupe_inflammation`).
export function useCustomGroup(food, enabled = true) {
  const id = enabled && food?._source === 'custom' && !('groupe_inflammation' in food) && isUuid(String(food.id))
    ? String(food.id) : null
  const [, setTick] = useState(0)
  useEffect(() => {
    if (!id || customGroupCache.has(id)) return
    let cancelled = false
    ensureCustomGroups([id]).catch(() => {}).then(() => { if (!cancelled) setTick(t => t + 1) })
    return () => { cancelled = true }
  }, [id])
  return id ? customGroupCache.get(id) : undefined
}

// ─────────────────────────────────────────────────────────────────────────────
// useWeekInflammation — les 7 jours qui finissent à `dateStr`, pour la carte de
// la page du jour. `todayDay` : le jour affiché, déjà évalué par la page et
// toujours à jour (seuls les 6 jours d'avant sont demandés).
// Renvoie { days, loading } ; days = [{ date, day, excluded }].
// ─────────────────────────────────────────────────────────────────────────────
const JOURNAL_COLS = 'id, date, meal, food_name, food_source, food_ref_id, qty_g, ingredients_detail'

export function useWeekInflammation(dateStr, todayDay, todayExcluded, mealOrder, enabled = true) {
  const { user } = useAuth()
  const [state, setState] = useState({ date: null, entries: [], excluded: [] })

  useEffect(() => {
    if (!enabled || !user?.id || !dateStr) return
    let cancelled = false
    const start = addDaysStr(dateStr, -6)
    Promise.all([
      supabase.from('journal').select(JOURNAL_COLS).eq('user_id', user.id).gte('date', start).lt('date', dateStr),
      supabase.from('jours_exclus').select('date').eq('user_id', user.id).gte('date', start).lt('date', dateStr),
    ]).then(([journal, excl]) => {
      if (cancelled || journal.error) return
      setState({ date: dateStr, entries: journal.data || [], excluded: (excl.data || []).map(r => r.date) })
    }).catch(e => console.error('useWeekInflammation', e))
    return () => { cancelled = true }
  }, [enabled, user?.id, dateStr])

  const ready = state.date === dateStr
  const { ctx, loading: loadingCtx } = useInflammationContext(ready ? state.entries : [], enabled)
  const loading = enabled && (!ready || loadingCtx)

  const days = useMemo(() => {
    if (loading || !enabled) return []
    const byDate = {}
    for (const e of state.entries) (byDate[e.date] ??= []).push(e)
    const out = []
    for (let i = 6; i >= 1; i--) {
      const date = addDaysStr(dateStr, -i)
      out.push({ date, excluded: state.excluded.includes(date), day: evaluateDayInflammation(byDate[date], mealOrder, ctx).day })
    }
    out.push({ date: dateStr, excluded: !!todayExcluded, day: todayDay })
    return out
  }, [loading, enabled, state, dateStr, todayDay, todayExcluded, mealOrder, ctx])

  return { days, loading }
}
