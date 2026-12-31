import React, { useState } from 'react'
import { ChevronDown, ChevronUp, Check } from 'lucide-react'
import { MONTHS, seasonalList, findProduce } from '../lib/seasonalProduce'

// ─────────────────────────────────────────────────────────────────────────────
// SeasonalProduceCard — liste de courses : fruits et légumes du mois, repliés
// par défaut. Un appui ajoute le produit à la liste, sans quantité.
// ─────────────────────────────────────────────────────────────────────────────
export default function SeasonalProduceCard({ month, items, onAdd }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(null)
  const listed = new Set(items.map(i => findProduce(i.nom)?.name).filter(Boolean))
  const { legumes, fruits, far } = seasonalList(month)
  const name = MONTHS[month - 1]

  const add = async (p) => {
    if (busy) return
    setBusy(p.name)
    await onAdd(p.name)
    setBusy(null)
  }

  const group = (title, list) => list.length > 0 && (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 6 }}>{title}</div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {list.map(p => {
          const done = listed.has(p.name)
          return (
            <button
              key={p.name}
              className="chip"
              disabled={done || busy === p.name}
              onClick={() => add(p)}
              aria-label={done ? `${p.name}, déjà dans la liste` : `Ajouter ${p.name} à la liste`}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4, ...(done ? { background: 'var(--green-light)', color: 'var(--green-dark)' } : { background: 'var(--gray-bg)', color: 'var(--text)' }) }}
            >
              {done && <Check size={12} />}{p.name}
            </button>
          )
        })}
      </div>
    </div>
  )

  return (
    <div className="card" style={{ marginBottom: 18, padding: '12px 14px' }}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', textAlign: 'left', fontFamily: 'var(--font)' }}
      >
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>🌱 De saison en {name}</span>
        {open ? <ChevronUp size={16} color="var(--text-hint)" /> : <ChevronDown size={16} color="var(--text-hint)" />}
      </button>
      {open && (
        <>
          {group('Légumes', legumes)}
          {group('Fruits', fruits)}
          {group('De saison, mais venus de loin', far)}
          <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.5, marginTop: 10 }}>
            Touche un produit pour l’ajouter. La liste ne contient pas tout, et les dates varient selon la région et la météo.
          </div>
        </>
      )}
    </div>
  )
}
