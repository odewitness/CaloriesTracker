import { useState, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { mergeReminder } from '../lib/complementReminders'

// ─────────────────────────────────────────────────────────────────────────────
// usePrescribed — compléments pris sur prescription médicale (`prescrit` dans
// aliments_custom.rappel). Leur dose n'est pas comparée aux limites de sécurité,
// prévues pour l'alimentation et les compléments pris de soi-même : voir
// getFieldStatus. Renvoie { ids: Set, setPrescribed(aliment, on) }.
// ─────────────────────────────────────────────────────────────────────────────
const listeners = new Set()

export function usePrescribed() {
  const { user } = useAuth()
  const [ids, setIds] = useState(() => new Set())

  const load = useCallback(async () => {
    if (!user?.id) { setIds(new Set()); return }
    const { data, error } = await supabase
      .from('aliments_custom')
      .select('id')
      .eq('user_id', user.id)
      .eq('rappel->>prescrit', 'true')
    if (!error) setIds(new Set((data || []).map(r => String(r.id))))
  }, [user?.id])

  useEffect(() => {
    load()
    listeners.add(load)
    return () => { listeners.delete(load) }
  }, [load])

  const setPrescribed = useCallback(async (aliment, on) => {
    const rappel = mergeReminder({ ...aliment.rappel, prescrit: on })
    const { error } = await supabase.from('aliments_custom').update({ rappel }).eq('id', aliment.id).eq('user_id', user.id)
    if (!error) listeners.forEach(fn => fn())
    return { rappel, error }
  }, [user?.id])

  return { ids, setPrescribed }
}
