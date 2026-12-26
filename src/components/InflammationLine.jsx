import React, { useMemo } from 'react'
import { useSettings } from '../hooks/useSettings'
import { useInflammationContext } from '../hooks/useInflammation'
import { sumInflammation, formatNote, INFLAMMATION_LEVEL_SHORT } from '../lib/inflammation'
import { InflammationPill } from './InflammationPanel'

// ─────────────────────────────────────────────────────────────────────────────
// InflammationLine — « Inflammation … Plutôt anti · 7,2/10 » pour une liste
// d'aliments (ingrédients d'une recette, repas type, repas à planifier). Lit
// elle-même le réglage et ce qu'il faut charger ; ne rend rien si l'affichage
// est désactivé ou s'il n'y a rien à noter. Pour une LISTE de cartes, charger
// plutôt un seul contexte dans le parent (useInflammationContext).
// ─────────────────────────────────────────────────────────────────────────────
export default function InflammationLine({ rows, label = 'Inflammation', style }) {
  const { settings } = useSettings()
  const enabled = !!settings.inflammation?.enabled
  const { ctx, loading } = useInflammationContext(rows, enabled)
  const sum = useMemo(
    () => (enabled && !loading ? sumInflammation(rows, ctx) : null),
    [enabled, loading, rows, ctx],
  )
  if (!sum || sum.empty) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, ...style }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      <InflammationPill level={sum.level} text={sum.avg == null ? 'Non classé' : `${INFLAMMATION_LEVEL_SHORT[sum.level]} · ${formatNote(sum.avg)}`} />
    </div>
  )
}
