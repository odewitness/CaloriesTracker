import React from 'react'
import { InflammationPill, INFLAMMATION_LEVEL_STYLE, AboutToggle } from '../InflammationPanel'
import { InflammationScoreHeader, InflammationSuggestions, InflammationCriteria, InflammationWeekAbout } from '../InflammationWeek'
import {
  formatNote, averageLevel, isDayCounted, periodInflammation, weeklyTrend,
  INFLAMMATION_LEVELS, INFLAMMATION_LEVEL_LABEL,
} from '../../lib/inflammation'

// ─────────────────────────────────────────────────────────────────────────────
// InflammationHistorySection — score anti-inflammatoire d'une période (onglet
// Nutrition de l'Historique, docs/score-anti-inflammatoire.md) : score sur 100,
// répartition des jours, évolution semaine par semaine, aliments qui comptent le
// plus. Information seulement.
//
// Props :
//   summary — summarizePeriodInflammation(...)
//   fodmap  — affichage FODMAP activé : mises en garde dans les pistes
// ─────────────────────────────────────────────────────────────────────────────

const topOf = (days, sign) => {
  const foods = new Map()
  for (const d of days) {
    for (const f of d.foods) {
      if (f.points * sign > 0) foods.set(f.name, (foods.get(f.name) || 0) + f.points * sign)
    }
  }
  return [...foods].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name]) => name)
}

// `byDate` : { [date]: evaluateDayInflammation(...).day } ; `dateKeys` : jours
// comptés (jours exclus déjà retirés). null si rien n'est noté.
export function summarizePeriodInflammation(byDate, dateKeys) {
  const all = dateKeys.map(d => byDate[d]).filter(d => d && !d.empty)
  if (!all.length) return null
  const counted = all.filter(isDayCounted)
  return {
    period: periodInflammation(all),
    counts: Object.fromEntries(INFLAMMATION_LEVELS.map(k => [k, counted.filter(d => d.level === k).length])),
    up: topOf(counted, 1),
    down: topOf(counted, -1),
    weeks: weeklyTrend(byDate, dateKeys),
  }
}

const shortDate = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })

function WeekTrend({ weeks }) {
  if (weeks.length < 2) return null
  // Vue Année : trop de semaines pour une étiquette sous chaque bâton.
  const labelled = weeks.length <= 6
  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 8 }}>Semaine par semaine</div>
      <div style={{ display: 'flex', gap: labelled ? 8 : 2, alignItems: 'flex-end' }}>
        {weeks.map(w => (
          <div key={w.monday} title={`Semaine du ${shortDate(w.monday)} : ${Math.round(w.score)}/100`} style={{ flex: 1, minWidth: 0, textAlign: 'center' }}>
            {labelled && <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 2 }}>{Math.round(w.score)}</div>}
            <div style={{ height: 56, display: 'flex', alignItems: 'flex-end' }}>
              <div style={{ width: '100%', height: `${Math.max(4, w.score)}%`, borderRadius: 4, background: INFLAMMATION_LEVEL_STYLE[w.level.key].bar }} />
            </div>
            {labelled && <div style={{ fontSize: 10, color: 'var(--text-hint)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden' }}>{shortDate(w.monday)}</div>}
          </div>
        ))}
      </div>
      {!labelled && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-hint)', marginTop: 3 }}>
          <span>{shortDate(weeks[0].monday)} : {Math.round(weeks[0].score)}</span>
          <span>{shortDate(weeks[weeks.length - 1].monday)} : {Math.round(weeks[weeks.length - 1].score)}</span>
        </div>
      )}
    </div>
  )
}

export default function InflammationHistorySection({ summary, fodmap }) {
  if (!summary) return null
  const { period, counts, up, down, weeks } = summary
  const countedDays = Object.values(counts).reduce((s, n) => s + n, 0)

  return (
    <div className="card" style={{ padding: '14px 16px', marginBottom: 12 }}>
      <InflammationScoreHeader period={period} title="Score de la période" />

      {countedDays > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 14 }}>
            <span style={{ fontSize: 12, fontWeight: 600 }}>Tes journées</span>
            {period.avg != null && <InflammationPill small level={averageLevel(period.avg)} text={`${formatNote(period.avg)} en moyenne`} />}
          </div>
          <div style={{ display: 'flex', height: 8, borderRadius: 999, overflow: 'hidden', background: 'var(--gray-bg)', marginTop: 6 }}>
            {INFLAMMATION_LEVELS.map(k => counts[k] > 0 && (
              <div key={k} style={{ width: `${(counts[k] / countedDays) * 100}%`, background: INFLAMMATION_LEVEL_STYLE[k].bar }} />
            ))}
          </div>
          <div style={{ display: 'flex', gap: '4px 12px', flexWrap: 'wrap', fontSize: 11, color: 'var(--text-muted)', marginTop: 6 }}>
            {INFLAMMATION_LEVELS.map(k => counts[k] > 0 && (
              <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: INFLAMMATION_LEVEL_STYLE[k].bar }} />
                {counts[k]} j {INFLAMMATION_LEVEL_LABEL[k].toLowerCase()}
              </span>
            ))}
          </div>
        </>
      )}

      <WeekTrend weeks={weeks} />

      {(up.length > 0 || down.length > 0) && (
        <div style={{ marginTop: 12, paddingTop: 10, borderTop: '0.5px solid var(--border)', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          {up.length > 0 && <div><strong style={{ color: 'var(--text)' }}>Ce qui t’aide le plus :</strong> {up.join(', ')}</div>}
          {down.length > 0 && <div style={{ marginTop: 4 }}><strong style={{ color: 'var(--text)' }}>Ce qui baisse le plus ta note :</strong> {down.join(', ')}</div>}
        </div>
      )}

      <InflammationSuggestions period={period} fodmap={fodmap} />
      {period.score != null && (
        <AboutToggle label="Détail des points et calcul">
          <InflammationCriteria period={period} />
          <div style={{ marginTop: 10 }}><InflammationWeekAbout /></div>
        </AboutToggle>
      )}
    </div>
  )
}
