import React, { useEffect, useState } from 'react'
import { Archive, Download, Share2, Table } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/AuthContext'
import { useToast } from '../../lib/toast'
import { todayStr } from '../../lib/dates'
import { buildJournalCsv, fetchFullExport, fetchJournal } from '../../lib/exportData'
import { SectionScreen } from './primitives'

const EXPORTS = [
  {
    key: 'journal',
    icon: <Table size={18} />,
    title: 'Mon journal, pour un tableur',
    text: 'Tous les aliments notés, avec leurs quantités, calories et nutriments. S’ouvre dans Excel, Numbers ou Google Sheets.',
    build: async (userId) => new File(
      [buildJournalCsv(await fetchJournal(supabase, userId))],
      `nutritrack-journal-${todayStr()}.csv`, { type: 'text/csv' },
    ),
  },
  {
    key: 'complet',
    icon: <Archive size={18} />,
    title: 'Toutes mes données',
    text: 'Journal, recettes, repas types, mesures, sport, sommeil, règles, listes, réglages… Une copie de sauvegarde au format JSON, peu lisible telle quelle. Les photos ne sont pas incluses.',
    build: async (userId) => new File(
      [JSON.stringify(await fetchFullExport(supabase, userId), null, 2)],
      `nutritrack-sauvegarde-${todayStr()}.json`, { type: 'application/json' },
    ),
  },
]

// ─────────────────────────────────────────────────────────────────────────────
// Écran de détail « Mes données ». En deux temps : préparer le fichier, puis
// l'enregistrer. Les téléphones n'autorisent le partage que juste après un
// appui, pas à la fin d'un chargement.
// ─────────────────────────────────────────────────────────────────────────────
export default function DataSection({ onBack }) {
  return (
    <SectionScreen title="Mes données" onBack={onBack}>
      {EXPORTS.map(item => <ExportCard key={item.key} item={item} />)}
      <div style={{ fontSize: 12, color: 'var(--text-hint)', lineHeight: 1.5, margin: '0 2px 20px' }}>
        Ces fichiers contiennent des informations de santé. Garde-les dans un endroit sûr.
      </div>
    </SectionScreen>
  )
}

function ExportCard({ item }) {
  const { user } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [ready, setReady] = useState(null) // { file, url } | null

  useEffect(() => () => { if (ready) URL.revokeObjectURL(ready.url) }, [ready])

  const prepare = async () => {
    setBusy(true)
    try {
      const file = await item.build(user.id)
      setReady({ file, url: URL.createObjectURL(file) })
    } catch (e) {
      console.error('Export impossible :', e)
      toast('Fichier non créé, vérifie ta connexion')
    }
    setBusy(false)
  }

  const canShare = !!ready && !!navigator.share && !!navigator.canShare?.({ files: [ready.file] })
  const share = async () => {
    try {
      await navigator.share({ files: [ready.file] })
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Partage impossible ici, enregistre le fichier')
    }
  }

  const buttonStyle = { flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, textAlign: 'center', textDecoration: 'none' }
  return (
    <div className="card" style={{ padding: 16, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
        <span style={{ color: 'var(--green)', display: 'flex' }}>{item.icon}</span>
        <span style={{ fontSize: 14.5, fontWeight: 700 }}>{item.title}</span>
      </div>
      <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 14 }}>{item.text}</div>
      {ready ? (
        <div style={{ display: 'flex', gap: 10 }}>
          <a className="btn-primary" href={ready.url} download={ready.file.name} style={buttonStyle}>
            <Download size={17} /> Enregistrer
          </a>
          {canShare && (
            <button className="btn-ghost" onClick={share} style={buttonStyle}>
              <Share2 size={17} /> Partager
            </button>
          )}
        </div>
      ) : (
        <button className="btn-primary" onClick={prepare} disabled={busy} style={{ opacity: busy ? 0.7 : 1 }}>
          {busy ? 'Préparation…' : 'Préparer le fichier'}
        </button>
      )}
    </div>
  )
}
