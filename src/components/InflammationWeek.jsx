import React from 'react'
import { AlertTriangle, Lightbulb } from 'lucide-react'
import { criterionValueText, weekSuggestions, MIN_WEEK_DAYS } from '../lib/inflammation'
import { InflammationPill, INFLAMMATION_LEVEL_STYLE } from './InflammationPanel'

// ─────────────────────────────────────────────────────────────────────────────
// Morceaux du score sur 100, partagés par la carte de la page du jour (7 derniers
// jours) et l'Historique (période affichée). `period` : periodInflammation(...).
// ─────────────────────────────────────────────────────────────────────────────

export function InflammationScoreHeader({ period, title }) {
  if (period.score == null) {
    const n = period.missing
    return (
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.5 }}>
        <strong style={{ color: 'var(--text)' }}>{title}</strong><br />
        Encore {n} jour{n > 1 ? 's' : ''} avec au moins deux repas notés pour calculer ton score (il en faut {MIN_WEEK_DAYS}).
      </div>
    )
  }
  const color = INFLAMMATION_LEVEL_STYLE[period.level.key].bar
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{title}</div>
          <div style={{ fontSize: 22, fontWeight: 700 }}>
            {Math.round(period.score)}<span style={{ fontSize: 13, fontWeight: 600, color: 'var(--text-hint)' }}> / 100</span>
          </div>
        </div>
        <InflammationPill level={period.level.key} text={period.level.label} />
      </div>
      <div style={{ height: 8, borderRadius: 999, background: 'var(--gray-bg)', overflow: 'hidden', marginTop: 8 }}>
        <div style={{ width: `${Math.round(period.score)}%`, height: '100%', borderRadius: 999, background: color, transition: 'width .3s' }} />
      </div>
    </div>
  )
}

export function InflammationSuggestions({ period, fodmap }) {
  const list = weekSuggestions(period, { fodmap })
  if (!list.length) return null
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, marginBottom: 5 }}>
        <Lightbulb size={13} color="var(--green)" /> Ce qui ferait le plus monter ton score
      </div>
      {list.map(s => (
        <div key={s.key} style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 6 }}>
          <strong style={{ color: 'var(--text)' }}>{s.label}</strong> (jusqu’à +{s.gain}) : {s.text}
          {s.warning && (
            <div style={{ display: 'flex', gap: 5, color: 'var(--amber)', marginTop: 2 }}>
              <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 3 }} />
              <span>{s.warning}</span>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function CriterionRow({ c }) {
  const full = c.lost < 0.5
  return (
    <div style={{ padding: '6px 0' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontSize: 12 }}>
        <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{c.label}</span>
        <span style={{ color: full ? 'var(--green-dark)' : 'var(--text-muted)', fontWeight: 600, flexShrink: 0 }}>{Math.round(c.earned)} / {c.points}</span>
      </div>
      <div style={{ height: 4, borderRadius: 999, background: 'var(--gray-bg)', overflow: 'hidden', margin: '3px 0' }}>
        <div style={{ width: `${c.share * 100}%`, height: '100%', background: full ? 'var(--green)' : 'var(--amber)' }} />
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.4 }}>
        {criterionValueText(c)} · repère : {c.goal}{c.own ? ' *' : ''}
      </div>
    </div>
  )
}

export function InflammationCriteria({ period }) {
  if (period.score == null) return null
  const block = (kind, title) => (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>{title}</div>
      {period.criteria.filter(c => c.kind === kind).map(c => <CriterionRow key={c.key} c={c} />)}
    </div>
  )
  return (
    <>
      {block('more', 'À favoriser')}
      {block('less', 'À limiter')}
      <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 6, lineHeight: 1.45 }}>
        * repère choisi par l’app, faute de chiffre officiel. Les quantités sont ramenées à 7 jours.
        {period.unknownShare >= 0.05 && ` ${Math.round(period.unknownShare * 100)} % de ce que tu as mangé n’est pas classé et ne compte pas.`}
      </div>
    </>
  )
}

export function InflammationWeekAbout() {
  return (
    <>
      Le score part de 13 repères, inspirés des recommandations françaises et des groupes d’aliments sur
      lesquels les études sont d’accord : 60 points pour ce que tu manges assez, 40 pour ce que tu
      limites. Les jours exclus et ceux avec moins de deux repas notés sont ignorés. Le café, le thé et
      l’alcool ne comptent pas. Ce que tu ne notes pas (l’huile de cuisson, par exemple) manque au score.
      Il ne mesure pas ton inflammation : c’est un repère, pas un conseil médical.
    </>
  )
}
