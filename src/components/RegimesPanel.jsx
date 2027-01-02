import React, { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../lib/toast'
import { useRegimesContext, saveRegimeCorrection } from '../hooks/useRegimes'
import { REGIMES, recipeRegimes, visibleRegimes } from '../lib/regimes'
import { loadRecipeDisplayPrefs } from '../lib/recipeDisplayPrefs'

// ─────────────────────────────────────────────────────────────────────────────
// Étiquettes « sans gluten, sans lactose, sans sucre… » (docs/regimes.md) :
//   RegimePills         pastilles d'une carte (seulement ce qui est acquis) ;
//   RegimesLine         les mêmes, pour une fiche recette ;
//   RegimesPanel        bloc d'une fiche aliment, avec la correction à la main ;
//   RecipeRegimesPanel  bloc d'une recette : ce qui bloque chaque étiquette.
// ─────────────────────────────────────────────────────────────────────────────

const VERDICT_STYLE = {
  sans: { bg: 'var(--green-light)', color: 'var(--green-dark)', text: 'Oui' },
  contient: { bg: 'var(--gray-bg)', color: 'var(--text-muted)', text: 'Non' },
  verifier: { bg: 'var(--amber-light)', color: 'var(--amber)', text: 'À vérifier' },
}

const pill = (small) => ({
  fontSize: small ? 10 : 11, fontWeight: 600, padding: small ? '1px 6px' : '3px 8px',
  borderRadius: 999, whiteSpace: 'nowrap', flexShrink: 0,
})

function VerdictPill({ verdict }) {
  const s = VERDICT_STYLE[verdict] || VERDICT_STYLE.verifier
  return <span style={{ ...pill(false), background: s.bg, color: s.color }}>{s.text}</span>
}

// `regimes` : recipeRegimes(...) ; `prefs` : réglages d'affichage des recettes.
export function RegimePills({ regimes, prefs, small = true }) {
  return visibleRegimes(regimes, prefs).map(r => (
    <span key={r.key} style={{ ...pill(small), background: 'var(--green-light)', color: 'var(--green-dark)' }}>
      {r.icon} {r.label}
    </span>
  ))
}

export function RegimesLine({ regimes, style }) {
  const prefs = useMemo(loadRecipeDisplayPrefs, [])
  if (!visibleRegimes(regimes, prefs).length) return null
  return <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', ...style }}><RegimePills regimes={regimes} prefs={prefs} small={false} /></div>
}

// Les trois réponses possibles pour un aliment.
function VerdictChoice({ row, regime, verdict, corrected }) {
  const { user } = useAuth()
  const toast = useToast()
  const [saving, setSaving] = useState(false)
  const pick = async (next) => {
    if (saving || !user) return
    setSaving(true)
    const { error } = await saveRegimeCorrection(user.id, row, regime.key, next)
    setSaving(false)
    toast(error ? 'Erreur, rien n’a été changé' : next ? 'C’est corrigé, tes recettes aussi' : 'Retour au classement de départ')
  }
  const options = [['sans', regime.label], ['contient', `Contient ${regime.what}`], ['verifier', 'À vérifier']]
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, margin: '7px 0 4px', opacity: saving ? 0.6 : 1 }}>
      {options.map(([key, label]) => (
        <button
          key={key}
          className="chip"
          aria-pressed={verdict === key}
          disabled={saving}
          onClick={() => { if (verdict !== key) pick(key) }}
          style={verdict === key ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
        >
          {label}
        </button>
      ))}
      {corrected && (
        <button className="btn-ghost" disabled={saving} onClick={() => pick(null)} style={{ fontSize: 12, padding: '4px 2px' }}>
          Annuler ma correction
        </button>
      )}
    </div>
  )
}

function Card({ title, subtitle, children }) {
  return (
    <div className="card" style={{ marginBottom: 12, padding: '13px 16px', flexShrink: 0 }}>
      <div style={{ fontWeight: 600, fontSize: 14 }}>{title}</div>
      <div style={{ fontSize: 11, color: 'var(--text-muted)', margin: '2px 0 6px', lineHeight: 1.45 }}>{subtitle}</div>
      {children}
    </div>
  )
}

function Line({ regime, verdict, open, onToggle, children }) {
  return (
    <div style={{ borderTop: '0.5px solid var(--border)' }}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 40, textAlign: 'left', fontFamily: 'var(--font)' }}
      >
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--text)' }}>{regime.icon} {regime.label}</span>
        <VerdictPill verdict={verdict} />
        <ChevronDown size={15} color="var(--text-hint)" style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && <div style={{ paddingBottom: 9 }}>{children}</div>}
    </div>
  )
}

// `food` : objet aliment (format FoodPicker / explorateur / entryToFood).
// `ingredientsDetail` : journal.ingredients_detail d'une recette.
export default function RegimesPanel({ food, ingredientsDetail = null }) {
  const source = food?._source || 'ciqual'
  const refId = (source === 'ciqual' ? food?.alim_code : food?.id) ?? null
  const name = food?.alim_nom || food?.nom || food?.food_name
  const rows = useMemo(() => [{ food_source: source, food_ref_id: refId, food_name: name, ingredients_detail: ingredientsDetail }], [source, refId, name, ingredientsDetail])
  const { ctx, loading } = useRegimesContext(rows, !!name)
  const [openKey, setOpenKey] = useState(null)
  const row = rows[0]
  const verdicts = name && !loading ? ctx.verdictsOf(row) : null
  if (!verdicts) return null
  const isRecipe = source === 'recette'
  const correction = ctx.correctionOf(row)

  if (isRecipe) {
    return (
      <Card title="Gluten, lactose et sucre" subtitle="Le détail par ingrédient est dans la fiche de la recette.">
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          {REGIMES.map(r => {
            const s = VERDICT_STYLE[verdicts[r.key]]
            return <span key={r.key} style={{ ...pill(false), background: s.bg, color: s.color }}>{r.label} : {s.text.toLowerCase()}</span>
          })}
        </div>
      </Card>
    )
  }
  return (
    <Card title="Gluten, lactose et sucre" subtitle="Touche une ligne pour la corriger : tes recettes suivent. Les traces ne sont pas prises en compte.">
      {REGIMES.map(r => (
        <Line key={r.key} regime={r} verdict={verdicts[r.key]} open={openKey === r.key} onToggle={() => setOpenKey(k => (k === r.key ? null : r.key))}>
          <VerdictChoice row={row} regime={r} verdict={verdicts[r.key]} corrected={!!correction?.[r.key]} />
        </Line>
      ))}
    </Card>
  )
}

// Bloc d'une recette dont on a déjà les lignes et le contexte. Chaque ingrédient
// qui bloque une étiquette se corrige ici même.
export function RecipeRegimesPanel({ rows, ctx }) {
  const [openKey, setOpenKey] = useState(null)
  const regimes = useMemo(() => recipeRegimes(rows, ctx.verdictsOf), [rows, ctx])
  if (!regimes) return null
  return (
    <Card title="Gluten, lactose et sucre" subtitle="Calculé d’après tous les ingrédients. Touche une ligne pour voir pourquoi.">
      {REGIMES.map(r => {
        const { verdict } = regimes[r.key]
        // Ceux corrigés à la main restent listés, pour pouvoir revenir en arrière.
        const blocking = [...new Map(rows
          .filter(row => (ctx.verdictsOf(row)?.[r.key] || 'verifier') !== 'sans' || ctx.correctionOf(row)?.[r.key])
          .map(row => [`${row.food_source}:${row.food_ref_id ?? row.food_name}`, row])).values()]
        return (
          <Line key={r.key} regime={r} verdict={verdict} open={openKey === r.key} onToggle={() => setOpenKey(k => (k === r.key ? null : r.key))}>
            {blocking.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Aucun ingrédient ne contient {r.what}.</div>
            ) : blocking.map(row => {
              const v = ctx.verdictsOf(row)?.[r.key] || 'verifier'
              return (
                <div key={`${row.food_source}:${row.food_ref_id ?? row.food_name}`} style={{ marginTop: 6 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{row.food_name}</div>
                  {row.food_source === 'recette'
                    ? <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{v === 'contient' ? `Contient ${r.what}.` : 'À vérifier dans sa propre fiche.'}</div>
                    : <VerdictChoice row={row} regime={r} verdict={v} corrected={!!ctx.correctionOf(row)?.[r.key]} />}
                </div>
              )
            })}
          </Line>
        )
      })}
    </Card>
  )
}
