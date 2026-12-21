import React, { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useSettings } from '../hooks/useSettings'
import { useFoodHistory } from '../hooks/useFoodHistory'
import {
  buildGiProfile, evaluateGl, usualPortion, giLevel, formatGl,
  GI_LEVEL_LABEL, GL_LEVEL_LABEL, CONFIDENCE_LABEL, sourceLabel,
  HIDE_BELOW_CARBS_PER_100G,
} from '../lib/glycemic'

// ─────────────────────────────────────────────────────────────────────────────
// GlycemicPanel — charge glycémique (CG) d'un aliment à la quantité saisie et
// à la portion habituelle, avec son index glycémique (IG) en second (chantier
// « Index et charge glycémiques », Palier 1 — docs/index-glycemique.md).
// Affiché seulement si activé dans Profil > Glycémie (settings.glycemie.enabled).
//
// `food` : objet aliment /100 g (même format que FoodPicker / explorateur /
//          entryToFood). Les recettes viendront au Palier 3 (rien affiché).
// `qty`  : quantité en grammes (nombre ou chaîne saisie).
//
// Couleurs neutres (garde-fou §8) : un niveau « élevé » n'est pas un reproche.
// ─────────────────────────────────────────────────────────────────────────────

export const GL_LEVEL_STYLE = {
  low: { bg: 'var(--blue-light)', color: 'var(--blue-dark)' },
  medium: { bg: 'var(--purple-light)', color: 'var(--purple)' },
  high: { bg: 'var(--amber-light)', color: 'var(--amber)' },
  unknown: { bg: 'var(--gray-bg)', color: 'var(--text-muted)' },
}

export function GlPill({ level, text, small = false }) {
  const s = GL_LEVEL_STYLE[level] || GL_LEVEL_STYLE.unknown
  return (
    <span style={{
      fontSize: small ? 10 : 11, fontWeight: 600,
      padding: small ? '1px 6px' : '3px 8px', borderRadius: 999,
      background: s.bg, color: s.color, whiteSpace: 'nowrap', flexShrink: 0,
    }}>
      {text}
    </span>
  )
}

const fmtG = (g) => `${Math.round(g)} g`
// Glucides à une décimale, virgule française (« 23,6 g »).
const fmtCarbs = (g) => `${String(Math.round(g * 10) / 10).replace('.', ',')} g`

// Texte court de la CG d'une évaluation (en-tête et ligne de portion).
function glText(ev) {
  if (!ev) return '—'
  if (ev.gl != null) return `CG ${formatGl(ev.gl)} · ${GL_LEVEL_LABEL[ev.level]}`
  if (ev.bounded) return `CG faible (au plus ${Math.max(1, Math.round(ev.carbs))})`
  return 'CG inconnue'
}

function FoodGlycemic({ food, qty }) {
  const profile = useMemo(() => buildGiProfile(food), [food])
  const { history } = useFoodHistory(food)
  const [open, setOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)

  if (!profile || profile.carbsPer100 < HIDE_BELOW_CARBS_PER_100G) return null

  const qtyG = parseFloat(qty) || 0
  const ev = evaluateGl(profile, qtyG)
  const portion = usualPortion(food, history.map(h => h.qty_g))
  const evPortion = evaluateGl(profile, portion.g)
  const showPortion = Math.round(portion.g) !== Math.round(qtyG)

  const giLine = !profile.applicable
    ? 'IG non pertinent : très peu de glucides'
    : profile.gi != null
      ? `IG ≈ ${profile.gi} · ${GI_LEVEL_LABEL[giLevel(profile.gi)]}`
      : 'IG inconnu pour cet aliment'

  const portionLabel = portion.kind === 'history'
    ? `ta portion habituelle (${fmtG(portion.g)})`
    : portion.kind === 'declared'
      ? `${portion.label} (${fmtG(portion.g)})`
      : '100 g'

  return (
    <div className="card" style={{ marginBottom: 12, overflow: 'hidden', flexShrink: 0 }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px', textAlign: 'left' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Charge glycémique</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            pour {fmtG(qtyG)} · {fmtCarbs(ev.carbs)} de glucides
          </span>
        </span>
        <GlPill level={ev.level} text={glText(ev)} />
        <ChevronDown size={18} color="var(--text-muted)" style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
      </button>

      <div style={{ padding: '0 16px 12px', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
        <div>{giLine}{profile.gi != null && profile.confidence ? ` (${CONFIDENCE_LABEL[profile.confidence]})` : ''}</div>
        {showPortion && (
          <div>Pour {portionLabel} : {glText(evPortion).replace(' · ', ', ')}</div>
        )}
      </div>

      {open && (
        <div style={{ padding: '0 16px 14px' }}>
          {profile.note && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, background: 'var(--gray-bg)', borderRadius: 8, padding: '9px 11px' }}>
              {profile.note}
            </div>
          )}
          {profile.source && (
            <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.45, marginTop: 6 }}>
              Source : {sourceLabel(profile.source)}
            </div>
          )}
          {profile.gi == null && profile.applicable && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5 }}>
              Pas encore d’IG connu pour cet aliment. Tant que la portion apporte moins de 10 g de glucides,
              sa charge glycémique est forcément faible ; au-delà, elle n’est pas calculée.
            </div>
          )}
          <button
            onClick={() => setAboutOpen(o => !o)}
            style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--font)' }}
          >
            {aboutOpen ? 'Masquer l’explication' : 'Comment lire ces chiffres ?'}
          </button>
          {aboutOpen && (
            <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 6 }}>
              L’index glycémique (IG) dit à quelle vitesse les glucides d’un aliment font monter le sucre dans
              le sang (glucose = 100). La charge glycémique (CG) tient compte de la quantité : IG × glucides de
              la portion ÷ 100. Repères pour une portion : faible jusqu’à 10, modérée de 11 à 19, élevée à
              partir de 20. La réponse réelle varie selon la cuisson, la maturité, le reste du repas et la
              personne. Un IG élevé n’est pas « mauvais » : autour du sport, c’est même utile. Ce sont des
              repères, pas un conseil médical.
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function GlycemicPanel({ food, qty }) {
  const { settings } = useSettings()
  if (!settings.glycemie?.enabled || !food || food._source === 'recette') return null
  return <FoodGlycemic food={food} qty={qty} />
}
