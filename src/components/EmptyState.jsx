import React from 'react'
import { useReadFailed } from '../lib/connection'

// Deux formes d'usage :
//   <EmptyState icon={<Apple size={40} />} title="..." description="..." />
//   <EmptyState style={{ padding: '20px 10px' }}>Message simple</EmptyState>
export default function EmptyState({ icon, title, description, style, children }) {
  const readFailed = useReadFailed()
  // Après une lecture ratée, « vide » peut vouloir dire « pas chargé ».
  const warning = readFailed && (
    <div style={{ marginTop: 6, color: 'var(--amber)' }}>Tes données n’ont peut-être pas fini de se charger.</div>
  )
  if (children) {
    return <div className="empty" style={style}>{children}{warning}</div>
  }
  return (
    <div className="empty" style={style}>
      {icon}
      {title && <div style={{ marginTop: 8, fontWeight: 600 }}>{title}</div>}
      {description && <div style={{ marginTop: 4 }}>{description}</div>}
      {warning}
    </div>
  )
}
