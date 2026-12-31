import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'

import { MEAL_ENABLED_DEFAULTS } from '../lib/nutrients'
import { WATER_DEFAULTS, mergeWaterSettings } from '../lib/water'
import { CYCLE_DEFAULTS, mergeCycleSettings } from '../lib/cycle'
import { SPORT_DEFAULTS, mergeSportSettings } from '../lib/sport'
import { GOAL_WEIGHT_DEFAULTS, mergeGoalWeightSettings } from '../lib/poidsObjectif'
import { DEFAULT_TODAY_SECTIONS_ORDER, normalizeTodaySectionsOrder } from '../lib/todaySections'
import { FODMAP_DEFAULTS, mergeFodmapSettings } from '../lib/fodmap'
import { syncReintro } from '../lib/fodmapReintro'
import { SLEEP_DEFAULTS, mergeSleepSettings } from '../lib/sleep'
import { GLYCEMIC_DEFAULTS, mergeGlycemicSettings } from '../lib/glycemic'
import { INFLAMMATION_DEFAULTS, mergeInflammationSettings } from '../lib/inflammation'

export const GOAL_AUTO_ADJUST_DEFAULTS = { enabled: false, last_prompt: null }

const DEFAULTS = {
  goal_kcal: 1800, goal_proteines: 100, goal_glucides: 180, goal_lipides: 60, goal_fibres: 30,
  meal_overrides: {},
  meal_enabled: { ...MEAL_ENABLED_DEFAULTS },
  notif_reminder_enabled: true,
  notif_social_enabled: true,
  notif_complements_enabled: true,
  afficher_manques_jour: true,
  ordre_sections_jour: [...DEFAULT_TODAY_SECTIONS_ORDER],
  goal_auto_adjust: { ...GOAL_AUTO_ADJUST_DEFAULTS },
  water: { ...WATER_DEFAULTS },
  cycle: { ...CYCLE_DEFAULTS },
  sport: { ...SPORT_DEFAULTS },
  poids_objectif: { ...GOAL_WEIGHT_DEFAULTS },
  // Colonne settings.fodmap (supabase/sql/fodmap_settings_setup.sql) : doit
  // exister en base AVANT le déploiement de ce code, sinon chaque upsert de
  // réglages échoue (colonne inconnue).
  fodmap: { ...FODMAP_DEFAULTS },
  // Colonne settings.sommeil (supabase/sql/sommeil_setup.sql) : même contrainte
  // que `fodmap`, elle doit exister en base avant le déploiement.
  sommeil: { ...SLEEP_DEFAULTS },
  // Colonne settings.glycemie (supabase/sql/glycemie_settings_setup.sql) : même
  // contrainte que `fodmap`, elle doit exister en base avant le déploiement.
  glycemie: { ...GLYCEMIC_DEFAULTS },
  // Colonne settings.inflammation (supabase/sql/inflammation_settings_setup.sql) : même
  // contrainte que `fodmap`, elle doit exister en base avant le déploiement.
  inflammation: { ...INFLAMMATION_DEFAULTS },
}

// Applique le même traitement que meal_enabled/meal_overrides aux blocs `water`,
// `cycle` et `sport` (fusion avec les valeurs par défaut), pour rester robuste
// si la colonne `settings.water` / `settings.cycle` / `settings.sport` est
// absente (base pas encore migrée) ou partielle.
function withWater(row) {
  return { ...DEFAULTS, ...row, meal_overrides: row?.meal_overrides || {}, meal_enabled: { ...MEAL_ENABLED_DEFAULTS, ...(row?.meal_enabled || {}) }, ordre_sections_jour: normalizeTodaySectionsOrder(row?.ordre_sections_jour), goal_auto_adjust: { ...GOAL_AUTO_ADJUST_DEFAULTS, ...(row?.goal_auto_adjust && typeof row.goal_auto_adjust === 'object' ? row.goal_auto_adjust : {}) }, water: mergeWaterSettings(row?.water), cycle: mergeCycleSettings(row?.cycle), sport: mergeSportSettings(row?.sport), poids_objectif: mergeGoalWeightSettings(row?.poids_objectif), fodmap: mergeFodmapSettings(row?.fodmap), sommeil: mergeSleepSettings(row?.sommeil), glycemie: mergeGlycemicSettings(row?.glycemie), inflammation: mergeInflammationSettings(row?.inflammation) }
}

export function useSettings() {
  const { user } = useAuth()
  const [settings, setSettings] = useState(DEFAULTS)
  const [loading, setLoading] = useState(true)

  // Dernier état connu, tenu à jour de façon synchrone : `update()` construit le
  // prochain settings à partir de CETTE ref, pas de la valeur `settings` figée
  // dans sa closure. Sans ça, deux update() rapprochés (ex. régler l'eau puis
  // l'ordre des sections) partaient tous deux du même `settings` périmé et le
  // 2ᵉ écrasait le 1ᵉ en réécrivant l'objet entier.
  const settingsRef = useRef(settings)
  const setSettingsSynced = useCallback((next) => {
    settingsRef.current = next
    setSettings(next)
  }, [])

  // Vrai une fois les réglages lus en base. Tant qu'ils ne le sont pas (coupure
  // au démarrage), l'écran montre les valeurs par défaut : les enregistrer
  // écraserait les vrais réglages.
  const loadedRef = useRef(false)

  // Sérialise les écritures Supabase : un upsert ne part qu'une fois le
  // précédent résolu, pour que l'ordre en base suive l'ordre des appels.
  const writeChain = useRef(Promise.resolve())

  const load = useCallback(async () => {
    loadedRef.current = false
    if (!user) { syncReintro(null); setSettingsSynced(DEFAULTS); setLoading(false); return }
    setLoading(true)
    const { data, error } = await supabase.from('settings').select('*').eq('user_id', user.id).maybeSingle()
    if (error) {
      console.error('useSettings.load error:', error)
    } else if (data) {
      syncReintro(data.fodmap)
      setSettingsSynced(withWater(data))
      loadedRef.current = true
    } else {
      const { data: created, error: createError } = await supabase
        .from('settings')
        .insert([{ ...DEFAULTS, user_id: user.id }])
        .select()
        .single()
      setSettingsSynced(withWater(created || {}))
      loadedRef.current = !createError
    }
    setLoading(false)
  }, [user, setSettingsSynced])

  useEffect(() => { load() }, [load])

  const update = useCallback(async (patch) => {
    if (!user) return { error: 'Non connecté' }
    if (!loadedRef.current) return { error: 'Réglages non chargés' }
    const before = settingsRef.current
    // Seulement si ce patch y touche : un autre écran peut avoir des réglages
    // FODMAP plus récents que les nôtres.
    if (patch.fodmap) syncReintro(patch.fodmap)
    setSettingsSynced({ ...before, ...patch })
    // Échec : on remet l'ancienne valeur, sauf si elle a rechangé entre-temps.
    const rollback = () => {
      const current = { ...settingsRef.current }
      for (const key of Object.keys(patch)) if (current[key] === patch[key]) current[key] = before[key]
      if (patch.fodmap) syncReintro(current.fodmap)
      setSettingsSynced(current)
    }
    writeChain.current = writeChain.current
      .then(() => supabase
        .from('settings')
        // Seulement ce qui change : un autre écran a pu modifier le reste.
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('user_id', user.id))
      .then(({ error } = {}) => {
        if (error) { console.error('useSettings.update error:', error); rollback() }
        return { error: error || null }
      })
      .catch((e) => { console.error('useSettings.update error:', e); rollback(); return { error: e } })
    return writeChain.current
  }, [user, setSettingsSynced])

  return { settings, loading, update }
}