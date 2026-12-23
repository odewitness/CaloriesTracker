import React, { useMemo } from 'react'
import { useSettings } from '../hooks/useSettings'
import { useGlycemicContext } from '../hooks/useGlycemic'
import { sumGl, scaleGlRows, glSumText, glSumLevel } from '../lib/glycemic'
import { GlPill } from './GlycemicPanel'

// ─────────────────────────────────────────────────────────────────────────────
// GlycemicLine — « Charge glycémique … CG 12 » pour une liste d'aliments
// (ingrédients d'une recette, repas type, repas à planifier). Lit elle-même le
// réglage et ce qu'il faut charger ; ne rend rien si l'affichage est désactivé
// (Profil > Glycémie) ou sans glucides. Pour une LISTE de cartes, charger
// plutôt un seul contexte dans le parent (useGlycemicContext).
//
// `rows`     : aliments (food_name, food_source, food_ref_id, qty_g, glucides)
// `portions` : nombre de portions que représentent `rows` (résultat ÷ portions)
// `neutral`  : sans couleur de niveau, quand `rows` peut faire plus d'une
//              portion (les repères 10 / 20 valent pour une portion)
// ─────────────────────────────────────────────────────────────────────────────
export default function GlycemicLine({ rows, portions = 1, label = 'Charge glycémique', neutral = false, style }) {
  const { settings } = useSettings()
  const enabled = !!settings.glycemie?.enabled
  const { ctx, loading } = useGlycemicContext(rows, enabled)
  const sum = useMemo(
    () => (enabled && !loading ? sumGl(scaleGlRows(rows, 1 / (portions || 1)), ctx) : null),
    [enabled, loading, rows, portions, ctx],
  )
  const text = glSumText(sum)
  if (!text) return null
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, ...style }}>
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>{label}</span>
      <GlPill level={neutral ? 'unknown' : glSumLevel(sum)} text={text} />
    </div>
  )
}
