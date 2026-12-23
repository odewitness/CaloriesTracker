import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/AuthContext'
import { bumpFavoriteUsage } from './useFavorites'

export function useJournal(date) {
  const { user } = useAuth()
  const [entries, setEntries] = useState([])
  const [loading, setLoading] = useState(true)

  // Seule la dernière lecture demandée compte : en changeant de jour vite, une
  // réponse en retard afficherait les aliments d'un autre jour.
  const requestRef = useRef(0)
  const dateRef = useRef(date)
  dateRef.current = date

  const fetchEntries = useCallback(async () => {
    const request = ++requestRef.current
    if (!date || !user?.id) { setEntries([]); setLoading(false); return }
    setLoading(true)
    const { data, error } = await supabase
      .from('journal')
      .select('*')
      .eq('date', date)
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
    if (request !== requestRef.current) return
    // Lecture ratée : on garde ce jour tel qu'il était affiché.
    setEntries(prev => (error ? prev.filter(e => e.date === date) : data || []))
    setLoading(false)
  }, [date, user?.id])

  useEffect(() => { fetchEntries() }, [fetchEntries])

  const addEntry = async (entry) => {
    if (!user) return { error: 'Non connecté' }
    const { data, error } = await supabase
      .from('journal')
      .insert([{ ...entry, date, user_id: user.id }])
      .select()
      .single()
    if (!error && data) {
      if (data.date === dateRef.current) setEntries(e => [...e, data])
      // Non bloquant : ne doit jamais retarder ni faire échouer l'ajout au journal.
      bumpFavoriteUsage(user.id, data)
    }
    return { data, error }
  }

  const deleteEntry = async (id) => {
    const { error } = await supabase.from('journal').delete().eq('id', id).eq('user_id', user.id)
    if (!error) setEntries(e => e.filter(x => x.id !== id))
    return { error }
  }

  const updateEntry = async (id, patch) => {
    const { data, error } = await supabase
      .from('journal')
      .update(patch)
      .eq('id', id)
      .eq('user_id', user.id)
      .select()
      .single()
    if (!error && data) setEntries(e => e.map(x => x.id === id ? data : x))
    return { data, error }
  }

  return { entries, loading, addEntry, deleteEntry, updateEntry, refetch: fetchEntries }
}