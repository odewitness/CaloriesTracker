import React from 'react'
import { Stethoscope } from 'lucide-react'
import { ToggleSwitch } from './profile/primitives'

// Interrupteur « Prescrit par mon médecin » d'un complément (voir usePrescribed).
export default function PrescribedToggle({ checked, onToggle }) {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Stethoscope size={18} color="var(--purple, #8b5cf6)" style={{ flexShrink: 0 }} />
        <div style={{ flex: 1, fontSize: 14, fontWeight: 500 }}>Prescrit par mon médecin</div>
        <ToggleSwitch checked={checked} onClick={onToggle} />
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.5, marginTop: 6 }}>
        {checked
          ? 'Suis la dose de ton ordonnance : elle ne déclenche plus d’alerte de dépassement. Le reste de tes apports est toujours surveillé.'
          : 'Active-le pour un traitement sur ordonnance. Sa dose dépasse souvent les repères du quotidien, c’est voulu.'}
      </div>
    </div>
  )
}
