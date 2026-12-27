import React, { useMemo, useState } from 'react'
import { Search, X } from 'lucide-react'
import { searchRecipeSources, sourceIcon } from '../lib/recipeSources'

const MAX_SUGGESTIONS = 8

// ─────────────────────────────────────────────────────────────────────────────
// SourceFilter — filtre « Source » de SortModal : barre de recherche + puces
// des sources déjà utilisées dans les recettes (livres, sites, sans source).
// sources  — listRecipeSources(recettes)
// selected — clés cochées ; onToggle(key)
// ─────────────────────────────────────────────────────────────────────────────
export default function SourceFilter({ sources, selected, onToggle }) {
  const [query, setQuery] = useState('')
  const searching = query.trim() !== ''

  const matches = useMemo(() => searchRecipeSources(sources, query), [sources, query])
  // Sans recherche : les plus utilisées, plus « Sans source » et les sources
  // cochées, qui restent toujours visibles.
  const shown = searching
    ? matches
    : matches.filter((s, i) => i < MAX_SUGGESTIONS || s.type === 'none' || selected.includes(s.key))
  const hiddenCount = matches.length - shown.length

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ position: 'relative', marginBottom: 9 }}>
        <Search size={16} color="var(--text-hint)" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
        <input
          className="input"
          placeholder="Rechercher un livre, un site..."
          aria-label="Rechercher une source"
          value={query}
          onChange={e => setQuery(e.target.value)}
          style={{ paddingLeft: 36, paddingRight: query ? 36 : 12 }}
        />
        {query && (
          <button
            onClick={() => setQuery('')}
            aria-label="Effacer la recherche"
            style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-hint)' }}
          >
            <X size={16} />
          </button>
        )}
      </div>

      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {shown.map(s => (
          <button
            key={s.key}
            onClick={() => onToggle(s.key)}
            className="chip"
            aria-pressed={selected.includes(s.key)}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 5, maxWidth: '100%',
              ...(selected.includes(s.key) ? null : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }),
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sourceIcon(s.key)} {s.label}</span>
            <span style={{ flexShrink: 0, opacity: 0.65 }}>({s.count})</span>
          </button>
        ))}
      </div>

      {searching && shown.length === 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-hint)' }}>Aucune source ne correspond à ta recherche.</div>
      )}
      {hiddenCount > 0 && (
        <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 8 }}>
          {hiddenCount === 1 ? '1 autre source' : `${hiddenCount} autres sources`} : utilise la recherche pour {hiddenCount === 1 ? 'la' : 'les'} trouver.
        </div>
      )}
    </div>
  )
}
