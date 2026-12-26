import React, { useMemo, useState } from 'react'
import { ChevronDown, Leaf } from 'lucide-react'
import { InflammationPill, INFLAMMATION_LEVEL_STYLE, AboutToggle } from './InflammationPanel'
import { InflammationScoreHeader, InflammationSuggestions, InflammationCriteria, InflammationWeekAbout } from './InflammationWeek'
import { formatNote, noteOf10, topFoods, periodInflammation, isDayCounted } from '../lib/inflammation'
import { useWeekInflammation } from '../hooks/useInflammation'

// ─────────────────────────────────────────────────────────────────────────────
// InflammationDayCard — carte « Score anti-inflammatoire » de la page du jour
// (docs/score-anti-inflammatoire.md) : note du jour et repas par repas, puis
// score des 7 derniers jours avec ses repères et deux pistes.
// Rendue par TodayPage uniquement si settings.inflammation.enabled.
//
// Props :
//   inflammation — evaluateDayInflammation(...) : { meals, day }
//   mealOrder    — ordre d'affichage des repas
//   dateStr, excluded — pour les 7 jours qui finissent à cette date
//   fodmap       — affichage FODMAP activé : mises en garde dans les pistes
// ─────────────────────────────────────────────────────────────────────────────

const COLLAPSED_KEY = 'inflammation-day-collapsed'

function MealRow({ meal, sum }) {
  const up = topFoods(sum, 1, 2)
  const down = topFoods(sum, -1, 2)
  return (
    <div style={{ padding: '10px 0', borderTop: '0.5px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{meal}</span>
        <InflammationPill small level={sum.level} text={sum.avg == null ? 'Non classé' : formatNote(sum.avg)} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 3 }}>
        {up.length > 0 && <div>+ {up.join(', ')}</div>}
        {down.length > 0 && <div>− {down.join(', ')}</div>}
        {sum.unknown.length > 0 && <div style={{ fontSize: 11, color: 'var(--text-hint)' }}>Non classé : {[...new Set(sum.unknown)].join(', ')}</div>}
      </div>
    </div>
  )
}

// Un bâton par jour : hauteur = note du jour. Les jours qui ne comptent pas
// (exclus, pas assez de repas notés) sont un simple trait.
function WeekBars({ days }) {
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'flex-end', marginTop: 12 }}>
      {days.map(({ date, day, excluded }) => {
        const counted = !excluded && isDayCounted(day)
        const letter = new Date(`${date}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'narrow' })
        return (
          <div key={date} style={{ flex: 1, textAlign: 'center' }}>
            <div style={{ height: 40, display: 'flex', alignItems: 'flex-end' }}>
              <div
                title={counted ? formatNote(day.avg) : excluded ? 'Jour exclu' : 'Pas assez de repas notés'}
                style={{
                  width: '100%', borderRadius: 4,
                  height: counted ? `${Math.max(8, noteOf10(day.avg) * 10)}%` : 3,
                  background: counted ? INFLAMMATION_LEVEL_STYLE[day.level].bar : 'var(--border)',
                }}
              />
            </div>
            <div style={{ fontSize: 10, color: 'var(--text-hint)', marginTop: 3 }}>{letter}</div>
          </div>
        )
      })}
    </div>
  )
}

export default function InflammationDayCard({ inflammation, mealOrder, dateStr, excluded, fodmap }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return JSON.parse(localStorage.getItem(COLLAPSED_KEY)) ?? false }
    catch { return false }
  })
  const [detailsOpen, setDetailsOpen] = useState(false)
  const toggleCollapsed = () => setCollapsed((c) => {
    const next = !c
    try { localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })
  const { days, loading } = useWeekInflammation(dateStr, inflammation?.day, excluded, mealOrder, !!inflammation)
  const period = useMemo(
    () => (loading ? null : periodInflammation(days.filter(d => !d.excluded).map(d => d.day))),
    [days, loading],
  )

  if (!inflammation) return null
  const { day, meals } = inflammation
  const list = mealOrder.filter(m => !meals[m].empty)

  const subtitle = [
    day.avg == null ? 'Rien à noter pour l’instant' : `Ce jour : ${formatNote(day.avg)}`,
    period?.score != null ? `7 jours : ${Math.round(period.score)}/100` : null,
  ].filter(Boolean).join(' · ')

  return (
    <div className="card" style={{ overflow: 'hidden' }}>
      <button
        onClick={toggleCollapsed}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 8, padding: '12px 14px', textAlign: 'left' }}
      >
        <ChevronDown
          size={16}
          color="var(--text-hint)"
          style={{ flexShrink: 0, transition: 'transform .2s', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)' }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Leaf size={14} color="var(--green)" />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Score anti-inflammatoire</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>{subtitle}</div>
        </div>
        {day.avg != null && <InflammationPill small level={day.level} />}
      </button>

      {!collapsed && (
        <div style={{ padding: '0 14px 12px' }}>
          {list.map(m => <MealRow key={m} meal={m} sum={meals[m]} />)}

          {period && (
            <div style={{ borderTop: '0.5px solid var(--border)', paddingTop: 12, marginTop: list.length ? 2 : 0 }}>
              <InflammationScoreHeader period={period} title="7 derniers jours" />
              <WeekBars days={days} />
              <InflammationSuggestions period={period} fodmap={fodmap} />
              {period.score != null && (
                <button
                  onClick={() => setDetailsOpen(o => !o)}
                  style={{ marginTop: 4, fontSize: 12, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--font)', display: 'block' }}
                >
                  {detailsOpen ? 'Masquer le détail des points' : 'Voir le détail des points'}
                </button>
              )}
              {detailsOpen && <InflammationCriteria period={period} />}
            </div>
          )}

          <AboutToggle>
            <p style={{ margin: '0 0 8px' }}>
              La note d’un repas ou d’une journée, sur 10, est la moyenne des étiquettes de ses aliments :
              chacun pèse selon son nombre de portions, et une recette compte pour ses ingrédients.
            </p>
            <InflammationWeekAbout />
          </AboutToggle>
        </div>
      )}
    </div>
  )
}
