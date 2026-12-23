import React, { useState } from 'react'
import { WifiOff } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useToast } from '../lib/toast'
import { setReadFailed, useReadFailed } from '../lib/connection'

// ─────────────────────────────────────────────────────────────────────────────
// ConnectionBanner — bandeau affiché quand des données n'ont pas pu être lues.
// Il reste dans le flux de la page, donc sous les fenêtres de saisie : on ne
// peut pas recharger par mégarde en pleine saisie.
//
// Props :
//   onRetry() — recharge les écrans, appelé seulement si la base répond.
// ─────────────────────────────────────────────────────────────────────────────
export default function ConnectionBanner({ onRetry }) {
  const readFailed = useReadFailed()
  const toast = useToast()
  const [checking, setChecking] = useState(false)

  if (!readFailed) return null

  const retry = async () => {
    setChecking(true)
    const { error } = await supabase.from('settings').select('user_id').limit(1)
    setChecking(false)
    if (error) { toast('Toujours pas de connexion'); return }
    setReadFailed(false)
    onRetry()
  }

  return (
    <div role="alert" style={{
      flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
      background: 'var(--amber-light)', color: 'var(--text)', fontSize: 12.5, lineHeight: 1.4,
    }}>
      <WifiOff size={16} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1 }}>Certaines données n’ont pas pu se charger. Elles ne sont pas perdues.</span>
      <button
        onClick={retry}
        disabled={checking}
        style={{ flexShrink: 0, fontWeight: 700, fontFamily: 'var(--font)', fontSize: 12.5, color: 'var(--green-dark)', opacity: checking ? 0.6 : 1 }}
      >
        {checking ? 'Essai…' : 'Réessayer'}
      </button>
    </div>
  )
}
