import React, { useState } from 'react'
import { useSettings } from '../hooks/useSettings'
import { useCustomGroup, useInflammationContext } from '../hooks/useInflammation'
import {
  foodInflammation, foundLevel, sumInflammation, topFoods, formatNote,
  INFLAMMATION_LEVEL_LABEL, INFLAMMATION_LEVEL_SHORT,
} from '../lib/inflammation'
import { INFLAMMATION_SOURCES, inflammationGroupLabel } from '../lib/inflammationData'

// ─────────────────────────────────────────────────────────────────────────────
// InflammationPanel — étiquette anti-inflammatoire d'un aliment, avec le groupe
// dont elle vient et ce qu'en disent les sources ; pour une recette, note sur 10
// calculée sur ses ingrédients (docs/score-anti-inflammatoire.md).
// Affiché seulement si activé dans Profil > Score anti-inflammatoire.
//
// `food` : objet aliment (format FoodPicker / explorateur / entryToFood).
// `qty`  : quantité en grammes, utile seulement aux recettes.
// `ingredientsDetail` : journal.ingredients_detail (grammages corrigés).
// ─────────────────────────────────────────────────────────────────────────────

export const INFLAMMATION_LEVEL_STYLE = {
  anti2: { bg: 'var(--green-light)', color: 'var(--green-dark)', bar: 'var(--green)' },
  anti1: { bg: 'var(--green-light)', color: 'var(--green-dark)', bar: '#8FD0BA' },
  neutral: { bg: 'var(--gray-bg)', color: 'var(--text-muted)', bar: 'var(--border-md)' },
  pro1: { bg: 'var(--amber-light)', color: 'var(--amber)', bar: 'var(--amber)' },
  pro2: { bg: 'var(--coral-light)', color: 'var(--coral)', bar: 'var(--coral)' },
  unknown: { bg: 'var(--gray-bg)', color: 'var(--text-hint)', bar: 'var(--border)' },
}

export function InflammationPill({ level, text, small = false }) {
  const s = INFLAMMATION_LEVEL_STYLE[level] || INFLAMMATION_LEVEL_STYLE.unknown
  return (
    <span style={{
      fontSize: small ? 10 : 11, fontWeight: 600,
      padding: small ? '1px 6px' : '3px 8px', borderRadius: 999,
      background: s.bg, color: s.color, whiteSpace: 'nowrap', flexShrink: 0,
    }}>
      {text ?? (small ? INFLAMMATION_LEVEL_SHORT : INFLAMMATION_LEVEL_LABEL)[level]}
    </span>
  )
}

export function AboutToggle({ children, label = 'Comment c’est calculé ?' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: 'var(--green)', fontFamily: 'var(--font)' }}
      >
        {open ? 'Masquer l’explication' : label}
      </button>
      {open && <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 6 }}>{children}</div>}
    </>
  )
}

export function InflammationSources() {
  return (
    <span>
      Sources : {INFLAMMATION_SOURCES.map((s, i) => (
        <React.Fragment key={s.key}>
          {i > 0 && ', '}
          <a href={s.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--green)' }}>{s.label}</a>
        </React.Fragment>
      ))}.
    </span>
  )
}

const VIA_TEXT = {
  user: 'Groupe choisi dans ta fiche.',
  name: 'Groupe deviné d’après le nom.',
}

function FoodInflammation({ food, fodmap }) {
  const customGroup = useCustomGroup(food)
  const found = foodInflammation(food, customGroup)
  const level = foundLevel(found)
  // Eau, sel, compléments… : rien à dire. L'alcool, lui, est expliqué.
  if (level == null && found.group.key !== 'alcool') return null

  return (
    <div className="card" style={{ marginBottom: 12, padding: '13px 16px', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Inflammation</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            {found ? inflammationGroupLabel(found.group.id) : 'Aliment non classé'}
          </span>
        </span>
        <InflammationPill level={level ?? 'unknown'} text={level == null ? 'Non noté' : undefined} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginTop: 8 }}>
        {found
          ? <>{found.group.why}{VIA_TEXT[found.via] ? ` ${VIA_TEXT[found.via]}` : ''}</>
          : food._source === 'custom'
            ? 'Choisis son groupe dans la fiche de l’aliment (Aliments perso) pour qu’il compte dans tes notes.'
            : 'Son nom ne permet pas de le ranger dans un groupe : il ne compte pas dans tes notes.'}
        {fodmap && found?.group.score > 0 && ' Un aliment anti-inflammatoire peut être riche en FODMAP : regarde aussi ce bloc-là.'}
        {found && level != null && (
          <AboutToggle label="D’où vient cette étiquette ?">
            Aucune liste officielle ne note chaque aliment. L’étiquette est celle de son groupe : on
            compare cinq sources, et plus elles sont d’accord, plus l’étiquette est tranchée. Quand
            elles se contredisent, l’aliment est « neutre ou discuté ». Elle ne dépend pas de la
            quantité. Ce qui compte vraiment, c’est l’ensemble de ton alimentation : regarde plutôt ta
            note de la semaine. C’est un repère, pas un conseil médical. <InflammationSources />
          </AboutToggle>
        )}
      </div>
    </div>
  )
}

// Bloc d'une recette dont on a déjà les lignes. La note est une moyenne : elle
// ne change pas avec la quantité.
export function RecipeRowsInflammation({ rows, ctx }) {
  const sum = sumInflammation(rows, ctx)
  if (sum.empty) return null
  const up = topFoods(sum, 1)
  const down = topFoods(sum, -1)
  const unknown = [...new Set(sum.unknown)]
  return (
    <div className="card" style={{ marginBottom: 12, padding: '13px 16px', flexShrink: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>Inflammation</span>
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
            note de la recette : {formatNote(sum.avg)}
          </span>
        </span>
        <InflammationPill level={sum.level} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginTop: 8 }}>
        {up.length > 0 && <div>Ce qui l’aide : {up.join(', ')}</div>}
        {down.length > 0 && <div>Ce qui la baisse : {down.join(', ')}</div>}
        {unknown.length > 0 && (
          <div>
            Non classé{unknown.length > 1 ? 's' : ''}, donc non compté{unknown.length > 1 ? 's' : ''} : {unknown.slice(0, 4).join(', ')}{unknown.length > 4 ? '…' : ''}
          </div>
        )}
        <AboutToggle>
          Chaque ingrédient a l’étiquette de son groupe et pèse selon son nombre de portions (80 g de
          légumes ou 10 g d’huile valent une portion). La note est leur moyenne : 10 si tout est
          anti-inflammatoire, 5 si c’est neutre, 0 si tout est pro-inflammatoire. Les épices, le café et
          le thé ne comptent pas. C’est un repère, pas un conseil médical.
        </AboutToggle>
      </div>
    </div>
  )
}

function RecipeInflammation({ food, qty, ingredientsDetail }) {
  // La note ne dépend pas de la quantité : 100 g suffisent si rien n'est saisi.
  const row = { id: 'recette', food_source: 'recette', food_ref_id: food.id, qty_g: parseFloat(qty) || 100, ingredients_detail: ingredientsDetail }
  const { ctx, loading } = useInflammationContext([row])
  if (loading) return null
  return <RecipeRowsInflammation rows={[row]} ctx={ctx} />
}

export default function InflammationPanel({ food, qty, ingredientsDetail = null }) {
  const { settings } = useSettings()
  if (!settings.inflammation?.enabled || !food) return null
  if (food._source === 'recette') {
    return food.id ? <RecipeInflammation food={food} qty={qty} ingredientsDetail={ingredientsDetail} /> : null
  }
  return <FoodInflammation food={food} fodmap={!!settings.fodmap?.enabled} />
}
