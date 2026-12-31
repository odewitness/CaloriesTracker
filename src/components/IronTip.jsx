import React, { useState } from 'react'
import { Plus, X } from 'lucide-react'

const DISMISS_KEY = 'iron-tip-dismissed'

// ─────────────────────────────────────────────────────────────────────────────
// IronTip — conseil « fer au bon moment », en bas de « À combler aujourd'hui ».
// Monté avec une `key` par jour + repas : le masquage (croix, localStorage) ne
// vaut que pour ce repas de ce jour.
//
// Props :
//   tip        — sortie de ironMealTip (src/lib/iron.js), non null
//   suggestion — sortie de pickVitCFood, ou null (aucun favori adapté)
//   onAdd()    — ouvre la feuille d'ajout du favori suggéré
// ─────────────────────────────────────────────────────────────────────────────
export default function IronTip({ tip, dateStr, suggestion, onAdd }) {
  const id = `${dateStr}:${tip.meal}`
  const [hidden, setHidden] = useState(() => {
    try { return localStorage.getItem(DISMISS_KEY) === id } catch { return false }
  })
  if (hidden) return null

  const dismiss = () => {
    setHidden(true)
    try { localStorage.setItem(DISMISS_KEY, id) } catch { /* ignore */ }
  }

  return (
    <div style={{
      display: 'flex', alignItems: 'flex-start', gap: 8, marginTop: 8,
      background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: '10px 12px',
    }}>
      <div style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.45 }}>
        <strong style={{ color: 'var(--text)' }}>{tip.meal} : environ {Math.round(tip.ironMg)} mg de fer végétal.</strong>
        {tip.needsVitC && (
          <> Une source de vitamine C au même repas aide à l'absorber
            {suggestion ? <>, par exemple {Math.round(suggestion.grams)} g de <em>{suggestion.food.alim_nom}</em>.</> : ' (agrumes, kiwi, poivron).'}
          </>
        )}
        {tip.hasTea && <> Le thé et le café gênent cette absorption : prends-les plutôt une heure après.</>}
      </div>
      {tip.needsVitC && suggestion && (
        <button
          onClick={onAdd}
          className="btn-icon"
          style={{ width: 24, height: 24, flexShrink: 0, background: 'var(--white)', color: 'var(--green-dark)' }}
          aria-label={`Ajouter ${suggestion.food.alim_nom} au repas ${tip.meal}`}
        >
          <Plus size={14} />
        </button>
      )}
      <button
        onClick={dismiss}
        className="btn-icon"
        style={{ width: 24, height: 24, flexShrink: 0, color: 'var(--text-hint)' }}
        aria-label="Masquer ce conseil"
      >
        <X size={14} />
      </button>
    </div>
  )
}
