import React, { useState } from 'react'
import { GlPill } from '../GlycemicPanel'
import { formatGl, glDayLevel, GL_LEVEL_LABEL } from '../../lib/glycemic'

// ─────────────────────────────────────────────────────────────────────────────
// GlycemicHistorySection — charge glycémique sur une période (onglet
// Nutrition de l'Historique ; chantier « Index et charge glycémiques »,
// Palier 4 — docs/index-glycemique.md). Moyenne par jour, répartition des
// jours selon les repères (80 / 120), jours au-delà de l'objectif s'il y en
// a un, aliments qui pèsent le plus sur la période. Information seulement.
//
// Props :
//   byDate    — { [date]: evaluateDayGl(...).day } pour les jours notés
//   dateKeys  — jours comptés (jours exclus déjà retirés)
//   objectif  — objectif de CG journalière, null = aucun
// ─────────────────────────────────────────────────────────────────────────────

const LEVEL_ORDER = ['low', 'medium', 'high']
const LEVEL_BAR = { low: 'var(--blue)', medium: 'var(--purple)', high: 'var(--amber)' }

export function summarizePeriodGl(byDate, dateKeys) {
  const days = dateKeys.map(d => byDate[d]).filter(x => x && !x.empty)
  if (!days.length) return null
  const total = days.reduce((s, x) => s + x.gl, 0)
  const counts = { low: 0, medium: 0, high: 0 }
  for (const x of days) counts[glDayLevel(x.gl)] += 1
  const carbs = days.reduce((s, x) => s + x.carbs, 0)
  const known = days.reduce((s, x) => s + x.knownCarbs, 0)
  const foods = new Map()
  for (const x of days) {
    for (const t of x.top) {
      const k = (t.name || '').trim()
      const cur = foods.get(k) || { name: k, gl: 0, times: 0 }
      cur.gl += t.gl
      cur.times += 1
      foods.set(k, cur)
    }
  }
  return {
    days: days.length,
    avg: total / days.length,
    counts,
    lowerBoundDays: days.filter(x => x.lowerBound).length,
    coverage: carbs > 0 ? known / carbs : 1,
    top: [...foods.values()].sort((a, b) => b.gl - a.gl).slice(0, 5),
    totalGl: total,
  }
}

export default function GlycemicHistorySection({ summary, objectif, overGoalDays = 0 }) {
  const [aboutOpen, setAboutOpen] = useState(false)
  if (!summary) return null
  const level = glDayLevel(summary.avg)

  return (
    <div className="card" style={{ padding: '14px 16px', marginBottom: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Moyenne par jour</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>
            {summary.lowerBoundDays > 0 ? 'au moins ' : ''}{formatGl(summary.avg)}
          </div>
        </div>
        <GlPill level={level} text={GL_LEVEL_LABEL[level]} />
      </div>

      {/* Répartition des jours selon les repères */}
      <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--gray-bg)', marginTop: 12 }}>
        {LEVEL_ORDER.map(k => summary.counts[k] > 0 && (
          <div key={k} style={{ width: `${(summary.counts[k] / summary.days) * 100}%`, background: LEVEL_BAR[k] }} />
        ))}
      </div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
        {LEVEL_ORDER.map(k => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: LEVEL_BAR[k] }} />
            {summary.counts[k]} j {k === 'low' ? 'sous 80' : k === 'medium' ? '80 à 120' : 'au-delà de 120'}
          </span>
        ))}
      </div>

      {objectif > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
          Objectif de {objectif} : dépassé {overGoalDays === 0 ? 'aucun jour' : `${overGoalDays} jour${overGoalDays > 1 ? 's' : ''} sur ${summary.days}`}.
        </div>
      )}

      {summary.top.length > 0 && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '0.5px solid var(--border)' }}>
          <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 4 }}>Ce qui pèse le plus sur la période</div>
          {summary.top.map(f => (
            <div key={f.name} style={{ display: 'flex', gap: 8, fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text)' }}>{f.name}</span>
              <span>{Math.round((f.gl / summary.totalGl) * 100)} %</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 10, lineHeight: 1.45 }}>
        IG connu pour {Math.round(summary.coverage * 100)} % des glucides notés.
        {summary.lowerBoundDays > 0 && ` ${summary.lowerBoundDays} jour${summary.lowerBoundDays > 1 ? 's comptent' : ' compte'} des aliments sans IG connu : leur total est un minimum.`}
      </div>

      <button
        onClick={() => setAboutOpen(o => !o)}
        style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--font)' }}
      >
        {aboutOpen ? 'Masquer l’explication' : 'Comment c’est calculé ?'}
      </button>
      {aboutOpen && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 6 }}>
          Chaque jour, la charge glycémique est la somme de celles des aliments notés (compléments
          exclus) ; la moyenne porte sur les jours notés de la période, sans les jours exclus.
          Repères pour une journée : faible sous 80, modérée de 80 à 120, élevée au-delà. C’est un
          repère, pas un conseil médical.
        </div>
      )}
    </div>
  )
}
