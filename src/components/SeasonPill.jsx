import React from 'react'

// Pastille « De saison » (calendrier : src/lib/seasonalProduce.js).
export default function SeasonPill() {
  return (
    <span style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 999, background: 'var(--green-light)', color: 'var(--green-dark)', whiteSpace: 'nowrap' }}>
      🌱 De saison
    </span>
  )
}
