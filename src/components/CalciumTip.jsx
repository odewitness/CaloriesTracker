import React, { useState } from 'react'
import { Plus, X } from 'lucide-react'

const DISMISS_KEY = 'calcium-tip-dismissed'

// ─────────────────────────────────────────────────────────────────────────────
// CalciumTip — « calcium peu absorbé », en bas de « À combler aujourd'hui ».
// Même présentation qu'IronTip ; la croix vaut pour la journée.
//
// Props :
//   tip        — sortie de calciumTip (src/lib/calciumTip.js), non null
//   suggestion — sortie de pickCalciumFood, ou null (aucun favori adapté)
//   onAdd()    — ouvre la feuille d'ajout du favori suggéré
// ─────────────────────────────────────────────────────────────────────────────
export default function CalciumTip({ tip, dateStr, suggestion, onAdd }) {
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === dateStr } catch { return false }
  })
  if (hidden) return null

  const dismiss = () => {
    setHidden(true)
    try { localStorage.setItem(DISMISS_KEY, dateStr) } catch { /* ignore */ }
  }
  const btn = { width: 24, height: 24, flexShrink: 0 }

  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 8,
      background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: '10px 12px',
    }}>
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        <strong style={{ color: 'var(--text)' }}>
          Sur tes {Math.round(tip.totalMg)} mg de calcium, environ {Math.round(tip.blockedMg)} viennent {tip.labels.join(' et ')}.
        </strong>
        {' '}Ton corps en absorbe très peu. Ces légumes restent bons pour toi, mais ne compte pas sur eux pour le calcium.
        {suggestion
          ? <> Mieux absorbé : {Math.round(suggestion.grams)} g de <em>{suggestion.food.alim_nom}</em>, environ {Math.round(suggestion.mg)} mg.</>
          : <> Mieux absorbés : les laitages, le chou frisé, les sardines avec leurs arêtes ou une eau riche en calcium.</>}
      </div>
      {suggestion && (
        <button onClick={onAdd} className="btn-icon" style={{ ...btn, background: 'var(--white)', color: 'var(--green-dark)' }} aria-label={`Ajouter ${suggestion.food.alim_nom} au journal`}>
          <Plus size={14} />
        </button>
      )}
      <button onClick={dismiss} className="btn-icon" style={{ ...btn, color: 'var(--text-hint)' }} aria-label="Masquer ce conseil">
        <X size={14} />
      </button>
    </div>
  )
}
