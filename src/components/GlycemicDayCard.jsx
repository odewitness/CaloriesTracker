import React, { useState } from 'react'
import { ChevronDown, Activity } from 'lucide-react'
import { GlPill } from './GlycemicPanel'
import { formatGl, glDayLevel, gaugeLevel, GL_LEVEL_LABEL } from '../lib/glycemic'

// ─────────────────────────────────────────────────────────────────────────────
// GlycemicDayCard — carte « Charge glycémique » de la page du jour (chantier
// « Index et charge glycémiques », Palier 2 — docs/index-glycemique.md).
// Total du jour, repas par repas, aliments qui pèsent le plus. Si un objectif
// de CG journalière est fixé (Profil > Glycémie), jauge colorée : neutre loin
// de l'objectif, orange à partir de 90 %, rouge au-delà (décision du
// 2026-12-21) — sans message de reproche.
// Rendue par TodayPage uniquement si settings.glycemie.enabled.
//
// Props :
//   glycemic  — evaluateDayGl(...) : { meals: {[repas]: sumGl}, day: sumGl }
//   mealOrder — ordre d'affichage des repas
//   objectif  — objectif de CG journalière, null = aucun
// ─────────────────────────────────────────────────────────────────────────────

const GAUGE_COLOR = { ok: 'var(--blue)', near: 'var(--amber)', over: 'var(--coral)' }

const fmtCarbs = (g) => `${Math.round(g)} g`

function totalText(sum) {
  if (sum.knownCarbs === 0) return sum.lowerBound ? 'inconnue' : 'faible'
  return `${sum.lowerBound ? 'au moins ' : ''}${formatGl(sum.gl)}`
}

function Gauge({ gl, objectif }) {
  const level = gaugeLevel(gl, objectif)
  const pct = Math.min(100, (gl / objectif) * 100)
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-muted)', marginBottom: 5 }}>
        <span>Objectif du jour</span>
        <span style={{ fontWeight: 700, color: level === 'ok' ? 'var(--text)' : GAUGE_COLOR[level] }}>
          {formatGl(gl)} / {objectif}
        </span>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: 'var(--gray-bg)', overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', borderRadius: 999, background: GAUGE_COLOR[level], transition: 'width .3s' }} />
      </div>
    </div>
  )
}

function MealRow({ meal, sum }) {
  const top = sum.top.slice(0, 2).map(t => `${t.name} (${formatGl(t.gl)})`)
  return (
    <div style={{ padding: '10px 0', borderTop: '0.5px solid var(--border)' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{meal}</span>
        <span style={{ fontSize: 13, fontWeight: 600 }}>{totalText(sum)}</span>
      </div>
      {top.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 3 }}>
          Surtout : {top.join(', ')}
        </div>
      )}
      {sum.unknownCount > 0 && (
        <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 3 }}>
          {sum.unknownCount === 1 ? '1 aliment sans IG connu' : `${sum.unknownCount} aliments sans IG connu`} ({fmtCarbs(sum.unknownCarbs)} de glucides), non compté{sum.unknownCount > 1 ? 's' : ''}
        </div>
      )}
    </div>
  )
}

export default function GlycemicDayCard({ glycemic, mealOrder, objectif }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('glycemic-day-collapsed')) ?? false }
    catch { return false }
  })
  const [aboutOpen, setAboutOpen] = useState(false)
  const toggleCollapsed = () => setCollapsed((c) => {
    const next = !c
    try { localStorage.setItem('glycemic-day-collapsed', JSON.stringify(next)) } catch { /* ignore */ }
    return next
  })

  if (!glycemic) return null
  const { day, meals } = glycemic
  const list = mealOrder.filter(m => meals[m] && !meals[m].empty).map(m => ({ meal: m, sum: meals[m] }))
  const hasKnown = day.knownCarbs > 0
  const level = hasKnown && !day.lowerBound ? glDayLevel(day.gl) : null
  const showGauge = objectif > 0 && hasKnown

  let subtitle
  if (day.empty) subtitle = 'Pas encore de glucides notés ce jour'
  else if (!hasKnown) subtitle = day.lowerBound ? 'Pas d’IG connu pour les aliments de ce jour' : 'Aliments peu sucrés : charge faible'
  else subtitle = `Total du jour : ${totalText(day)}`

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
            <Activity size={14} color="var(--green)" />
            <span style={{ fontWeight: 700, fontSize: 14 }}>Charge glycémique</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>{subtitle}</div>
        </div>
        {level && <GlPill level={level} text={GL_LEVEL_LABEL[level]} />}
      </button>

      {showGauge && (
        <div style={{ padding: '0 14px 12px' }}>
          <Gauge gl={day.gl} objectif={objectif} />
        </div>
      )}

      {!collapsed && list.length > 0 && (
        <div style={{ padding: '0 14px 12px' }}>
          {list.map(({ meal, sum }) => <MealRow key={meal} meal={meal} sum={sum} />)}

          {day.boundedCount > 0 && (
            <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 6, lineHeight: 1.45 }}>
              {day.boundedCount === 1 ? '1 aliment peu sucré sans IG connu n’est pas compté' : `${day.boundedCount} aliments peu sucrés sans IG connu ne sont pas comptés`} (au plus {Math.max(1, Math.round(day.boundedCarbs))} en tout).
            </div>
          )}

          <button
            onClick={() => setAboutOpen(o => !o)}
            style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--font)' }}
          >
            {aboutOpen ? 'Masquer l’explication' : 'Comment c’est calculé ?'}
          </button>
          {aboutOpen && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 6 }}>
              La charge glycémique d’un repas ou d’une journée est la somme de celles de ses aliments
              (IG × glucides ÷ 100). Repères pour une journée : faible sous 80, modérée de 80 à 120,
              élevée au-delà. Les aliments dont l’IG n’est pas connu ne sont pas additionnés : le total
              est alors « au moins » ce chiffre. Une recette compte pour ses ingrédients. Pour les
              produits scannés sans IG connu, l’IG est estimé d’après le nom. C’est un
              repère, pas un conseil médical : la cuisson, le reste du repas et la personne changent
              beaucoup la réponse réelle.
            </div>
          )}
        </div>
      )}
    </div>
  )
}
