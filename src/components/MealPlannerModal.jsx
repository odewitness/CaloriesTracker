import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X, Wand2, RefreshCw, ChevronLeft, Plus, Trash2, AlertTriangle, CalendarPlus, Check, ShoppingCart, ChefHat, Lock, LockOpen, Pin, ChevronDown, Save, FolderOpen, Pencil, Undo2, Ban, Shuffle, Target } from 'lucide-react'
import { useBackButton } from '../hooks/useBackButton'
import { useMealPlanner, MAX_MANUAL_PORTIONS } from '../hooks/useMealPlanner'
import { useMealPlans } from '../hooks/useMealPlans'
import { useShoppingLists, useShoppingListItems } from '../hooks/useShoppingLists'
import { useBatchCooking, removePlanFromBatch } from '../hooks/useBatchCooking'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../lib/toast'
import { useConfirm } from '../lib/confirm'
import { deviationLevel, batchSummary, slotGroupKey, MACRO_STRICTNESS_LEVELS, MACRO_STRICTNESS_LABELS } from '../lib/mealPlanner'
import { useSettings } from '../hooks/useSettings'
import { useGlycemicContext } from '../hooks/useGlycemic'
import { sumGl, glSumText } from '../lib/glycemic'
import { useInflammationContext } from '../hooks/useInflammation'
import { sumInflammation, inflammationSumText } from '../lib/inflammation'
import { InflammationPill } from './InflammationPanel'
import { addDaysStr, planToPlannedRows, stashAppliedPlan, readAppliedPlans, removeAppliedPlan } from '../lib/mealPlannerApply'
import { mondayOf } from '../lib/dates'
import { SEASONS, getSeasonIcon } from '../lib/seasons'
import { MONTHS, MONTH_SEASON, monthOf } from '../lib/seasonalProduce'
import { RECIPE_CATEGORIES } from '../lib/recipeCategories'
import Loader from './Loader'
import PlannerRecipeRulesSheet from './PlannerRecipeRulesSheet'
import PlannerHealthSection from './PlannerHealthSection'
import { sharedIngredients } from '../lib/sharedIngredients'
import { DAY_THEMES, WEEKDAYS, DEFAULT_WEEK, normalizeWeekThemes, themeOf } from '../lib/weekThemes'
import FodmapPill, { FODMAP_LEVEL_STYLE } from './FodmapPill'
import { GlPill } from './GlycemicPanel'
import { NO_HEALTH, describeCriteria, describeItemHealth, checkHealth, describeFailure } from '../lib/plannerHealth'

// ─────────────────────────────────────────────────────────────────────────────
// MealPlannerModal — chantier « Planificateur automatique de repas de la
// semaine » (voir docs/planificateur-repas.md). Entrée depuis la vue « Menus »
// du calendrier.
//
// PALIER 1 : configuration → génération → aperçu 3 niveaux (repas / jour /
// semaine) avec feu tricolore d'écart aux cibles + régénération. L'application
// au calendrier et l'ajout à la liste de courses sont l'incrément suivant.
//
// Props :
//   onClose()
// ─────────────────────────────────────────────────────────────────────────────

const LEVEL_COLOR = { ok: 'var(--green)', warn: 'var(--amber)', off: 'var(--coral)' }
const MACRO_ROWS = [
  { key: 'kcal', label: 'kcal', unit: '' },
  { key: 'prot', label: 'Protéines', unit: 'g' },
  { key: 'gluc', label: 'Glucides', unit: 'g' },
  { key: 'lip', label: 'Lipides', unit: 'g' },
  { key: 'fibres', label: 'Fibres', unit: 'g' },
]

function r0(n) { return Math.round(n || 0) }

// Récap « À préparer » : ordre d'affichage des catégories + libellé pluriel de
// chaque groupe.
const BATCH_CAT_ORDER = ['Petit-déjeuner', 'Collation', 'Plat', 'Accompagnement', 'Boisson', 'Dessert', 'Pain / pâtes']
const BATCH_CAT_PLURAL = {
  'Petit-déjeuner': 'Petits-déjeuners',
  'Collation': 'Collations',
  'Plat': 'Plats',
  'Accompagnement': 'Accompagnements',
  'Boisson': 'Boissons',
  'Dessert': 'Desserts',
  'Pain / pâtes': 'Pain / pâtes',
}

// "lun. 8 sept."
function dayChipLabel(startStr, dayIndex) {
  const d = new Date(addDaysStr(startStr, dayIndex) + 'T12:00:00')
  return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
}

// "du lun. 8 au dim. 14 sept."
function rangeLabel(startStr, days) {
  if (!startStr || days < 1) return ''
  const a = new Date(startStr + 'T12:00:00')
  const b = new Date(addDaysStr(startStr, days - 1) + 'T12:00:00')
  const fa = a.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', ...(a.getMonth() === b.getMonth() ? {} : { month: 'short' }) })
  const fb = b.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })
  return days === 1 ? `le ${fb}` : `du ${fa} au ${fb}`
}

// Puce valeur/cible colorée par l'écart.
function MacroChip({ label, value, target, unit }) {
  const level = deviationLevel(value, target)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 58 }}>
      <span style={{ fontSize: 10, color: 'var(--text-hint)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</span>
      <span style={{ fontSize: 13, fontWeight: 700, color: LEVEL_COLOR[level] }}>
        {r0(value)}{unit}
      </span>
      {target > 0 && (
        <span style={{ fontSize: 10, color: 'var(--text-hint)' }}>/ {r0(target)}{unit}</span>
      )}
    </div>
  )
}

function MacroRow({ totals, target }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      {MACRO_ROWS.map(m => (
        <MacroChip key={m.key} label={m.label === 'kcal' ? 'kcal' : m.label.slice(0, 4)} value={totals[m.key]} target={target[m.key]} unit={m.unit} />
      ))}
    </div>
  )
}

// ── Éditeur de composition d'un repas ──────────────────────────────────────
// Une carte par repas : case « dans ce plan », puis ses briques (catégorie +
// nombre de recettes différentes sur la période). Sous chaque brique, l'effet
// des filtres (recettes possibles), les imposées qui y tombent, et le partage
// du pool avec les autres repas de même catégorie.
function MealSlotsEditor({ meal, slots, included, offInProfile, onToggleIncluded, onChange, possibleByCategory, pinnedByCategory, mealsByCategory }) {
  const [open, setOpen] = useState(false)
  // Effet des filtres, visible sans déplier : une brique sans recette saute aux yeux.
  const isEmpty = (sl) => !possibleByCategory[sl.categorie]?.length && !pinnedByCategory[sl.categorie]?.length
  const emptyCats = [...new Set(slots.filter(isEmpty).map(sl => sl.categorie))]
  const setSlot = (i, patch) => onChange(slots.map((s, si) => si === i ? { ...s, ...patch } : s))
  const removeSlot = (i) => onChange(slots.filter((_, si) => si !== i))
  const addSlot = () => onChange([...slots, { categorie: 'Dessert', nbDifferentes: 2 }])

  return (
    <div className="card" style={{ padding: '11px 12px', marginBottom: 8, opacity: included ? 1 : 0.6 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
        <input type="checkbox" checked={included} onChange={onToggleIncluded} aria-label={`Planifier : ${meal}`} style={{ width: 20, height: 20, flexShrink: 0 }} />
        <button
          onClick={() => (included ? setOpen(o => !o) : onToggleIncluded())}
          aria-expanded={included ? open : undefined}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', padding: 0, fontFamily: 'var(--font)' }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: 'var(--text)' }}>{meal}</span>
            <span style={{ display: 'block', fontSize: 11.5, marginTop: 1, color: included && emptyCats.length ? 'var(--coral)' : 'var(--text-muted)', fontWeight: included && emptyCats.length ? 600 : 400 }}>
              {!included ? 'Pas dans ce plan'
                : emptyCats.length ? `Aucune recette possible : ${emptyCats.join(', ')}`
                : slots.map(sl => `${sl.categorie} (${sl.nbDifferentes || 1} différente${(sl.nbDifferentes || 1) > 1 ? 's' : ''})`).join(' + ')}
            </span>
          </span>
          {included && <ChevronDown size={16} style={{ flexShrink: 0, color: 'var(--text-hint)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />}
        </button>
      </div>
      {offInProfile && (
        <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.45, margin: '4px 0 0 27px' }}>
          {included
            ? 'Désactivée d’habitude : elle sera activée sur les jours du plan, et ses calories prises sur les autres repas.'
            : 'Désactivée dans ton profil. Coche-la pour l’ajouter à ce plan.'}
        </div>
      )}
      {included && open && (
        <div style={{ marginTop: 10 }}>
          {slots.map((slot, i) => {
            const n = slot.nbDifferentes || 1
            const possible = possibleByCategory[slot.categorie]?.length ?? 0
            const pinned = pinnedByCategory[slot.categorie]?.length || 0
            const others = (mealsByCategory[slot.categorie] || []).filter(m => m !== meal)
            const empty = possible === 0 && pinned === 0
            return (
              <div key={i} style={{ borderTop: i ? '1px solid var(--border)' : 'none', paddingTop: i ? 9 : 0, marginTop: i ? 9 : 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <select
                    className="input"
                    value={slot.categorie}
                    onChange={e => setSlot(i, { categorie: e.target.value })}
                    aria-label={`Catégorie de la brique ${i + 1} du ${meal}`}
                    style={{ flex: 1, fontSize: 13, padding: '7px 8px' }}
                  >
                    {RECIPE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {slots.length > 1 && (
                    <button className="btn-icon" style={{ width: 30, height: 30, color: 'var(--coral)', flexShrink: 0 }} onClick={() => removeSlot(i)} aria-label="Retirer la brique">
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 7 }}>
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Recettes différentes sur la période</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
                    <button className="btn-icon" style={{ width: 28, height: 28 }} onClick={() => setSlot(i, { nbDifferentes: Math.max(1, n - 1) })} disabled={n <= 1} aria-label="Moins de recettes différentes">−</button>
                    <span style={{ fontSize: 14, fontWeight: 800, width: 22, textAlign: 'center' }}>{n}</span>
                    <button className="btn-icon" style={{ width: 28, height: 28 }} onClick={() => setSlot(i, { nbDifferentes: Math.min(7, n + 1) })} disabled={n >= 7} aria-label="Plus de recettes différentes">+</button>
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 3, lineHeight: 1.45 }}>
                  {empty
                    ? <span style={{ color: 'var(--coral)', fontWeight: 600 }}>Aucune recette ne passe tes filtres ici</span>
                    : `${possible} recette${possible > 1 ? 's' : ''} possible${possible > 1 ? 's' : ''}`}
                  {pinned > 0 && ` · ${pinned} imposée${pinned > 1 ? 's' : ''}`}
                  {pinned > n && ` (donc au moins ${pinned} différentes)`}
                  {others.length > 0 && ` · mêmes recettes que le ${others.join(' et le ')}`}
                </div>
              </div>
            )
          })}
          <button
            onClick={addSlot}
            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--green-dark)', background: 'none', border: 'none', fontFamily: 'var(--font)', padding: '8px 0 0' }}
          >
            <Plus size={13} /> Ajouter un élément à ce repas (dessert, accompagnement…)
          </button>
        </div>
      )}
    </div>
  )
}

// "8 sept."
function shortDate(dateStr) {
  if (!dateStr) return ''
  return new Date(dateStr + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

// ── Liste des plans enregistrés (vue configuration) ───────────────────────
function SavedPlansSection({ plans, onLoad, onRename, onDelete }) {
  const [open, setOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [draft, setDraft] = useState('')
  if (!plans.length) return null

  const startEdit = (p) => { setEditingId(p.id); setDraft(p.nom) }
  const commitEdit = () => {
    if (editingId && draft.trim()) onRename(editingId, draft.trim())
    setEditingId(null)
  }

  return (
    <div className="card" style={{ padding: '10px 12px', marginBottom: 16, borderLeft: '3px solid var(--green)' }}>
      <button
        onClick={() => setOpen(o => !o)}
        style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', justifyContent: 'space-between', background: 'none', border: 'none', fontFamily: 'var(--font)', fontSize: 12.5, fontWeight: 700, color: 'var(--text)' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <FolderOpen size={14} color="var(--green-dark)" /> Reprendre un plan enregistré ({plans.length})
        </span>
        <ChevronDown size={15} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ fontSize: 11, color: 'var(--text-hint)', marginBottom: 4 }}>
            Touche un plan pour l'ouvrir dans l'aperçu, l'ajuster et l'appliquer à la semaine de ton choix.
          </div>
          {plans.map(p => (
            <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
              {editingId === p.id ? (
                <input
                  className="input"
                  value={draft}
                  autoFocus
                  onChange={e => setDraft(e.target.value)}
                  onBlur={commitEdit}
                  onKeyDown={e => { if (e.key === 'Enter') commitEdit() }}
                  style={{ flex: 1, fontSize: 12.5, padding: '5px 8px' }}
                />
              ) : (
                <button
                  onClick={() => onLoad(p.id)}
                  style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', fontFamily: 'var(--font)', padding: '2px 0' }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text)', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.nom}</span>
                  <span style={{ fontSize: 10.5, color: 'var(--text-hint)' }}>
                    {(p.plan?.days?.length || 0)} j · modifié le {shortDate((p.updated_at || '').slice(0, 10))}
                  </span>
                </button>
              )}
              <button className="btn-icon" style={{ width: 26, height: 26, color: 'var(--text-hint)', flexShrink: 0 }} onClick={() => startEdit(p)} aria-label="Renommer">
                <Pencil size={12} />
              </button>
              <button className="btn-icon" style={{ width: 26, height: 26, color: 'var(--coral)', flexShrink: 0 }} onClick={() => onDelete(p.id)} aria-label="Supprimer">
                <Trash2 size={12} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Enregistrer le plan courant (vue aperçu) ──────────────────────────────
// Volontairement DISCRET : un lien texte, pas un gros bouton plein — pour ne
// pas entrer en concurrence avec « Appliquer au calendrier », qui est l'action
// principale de cet écran. Le champ « nom » ne se déplie qu'au clic.
function SavePlanCard({ savedPlanId, savedPlanName, defaultName, onSave }) {
  const [name, setName] = useState(defaultName)
  const [mode, setMode] = useState('idle') // 'idle' | 'form'
  const [asNew, setAsNew] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => { setName(defaultName) }, [defaultName])

  const submit = async () => {
    if (busy) return
    setBusy(true)
    await onSave(name, { asNew })
    setBusy(false)
    setAsNew(false)
    setMode('idle')
  }

  const ghostBtn = {
    display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700,
    color: 'var(--text-muted)', background: 'none', border: 'none',
    fontFamily: 'var(--font)', padding: '6px 4px',
  }
  const tinyLink = {
    fontSize: 11, fontWeight: 700, color: 'var(--text-hint)', background: 'none',
    border: 'none', fontFamily: 'var(--font)', padding: '2px 4px',
  }

  // Déjà rattaché à un plan enregistré → « Mettre à jour » discret + option
  // « enregistrer comme nouveau ».
  if (savedPlanId && mode === 'idle' && !asNew) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0, margin: '14px 0 2px' }}>
        <button onClick={submit} disabled={busy} style={{ ...ghostBtn, opacity: busy ? 0.6 : 1 }}>
          <Save size={13} /> {busy ? 'Enregistrement…' : `Mettre à jour « ${savedPlanName} »`}
        </button>
        <button onClick={() => { setAsNew(true); setMode('form') }} style={tinyLink}>
          enregistrer comme nouveau plan
        </button>
      </div>
    )
  }

  // Pas encore enregistré, replié.
  if (mode === 'idle') {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', margin: '14px 0 2px' }}>
        <button onClick={() => setMode('form')} style={ghostBtn}>
          <Save size={13} /> Enregistrer ce plan pour le réutiliser
        </button>
      </div>
    )
  }

  // Formulaire nom déplié.
  return (
    <div style={{ margin: '14px 0 2px' }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          className="input"
          value={name}
          onChange={e => setName(e.target.value)}
          placeholder="Nom du plan"
          autoFocus
          onKeyDown={e => { if (e.key === 'Enter' && name.trim()) submit() }}
          style={{ flex: 1, fontSize: 12.5, padding: '6px 8px' }}
        />
        <button
          onClick={submit}
          disabled={busy || !name.trim()}
          style={{ flexShrink: 0, fontSize: 12.5, fontWeight: 700, color: 'var(--green-dark)', background: 'var(--green-light)', border: 'none', borderRadius: 8, padding: '6px 12px', fontFamily: 'var(--font)', opacity: (busy || !name.trim()) ? 0.6 : 1 }}
        >
          {busy ? '…' : 'Enregistrer'}
        </button>
      </div>
      <button onClick={() => { setMode('idle'); setAsNew(false) }} style={{ ...tinyLink, marginTop: 4 }}>
        annuler
      </button>
    </div>
  )
}

// ── Vue configuration ─────────────────────────────────────────────────────
// Un seul écran : Quand ? → Que des recettes… (critères santé) → Quels repas ?
// → Autres réglages. Ces derniers tiennent en une ligne chacun, avec leur valeur
// du moment, et se déplient au tap.
// Le bouton « Générer » vit dans un pied de page fixe (MealPlannerModal).
const STRICTNESS_HINTS = {
  strict: 'Colle au plus près de tes calories et macros, quitte à écarter des recettes.',
  normal: 'Bon compromis entre tes objectifs et la variété.',
  loose: 'Tolère plus d’écart pour piocher dans davantage de recettes.',
}

function ConfigSection({ step, title, subtitle, children }) {
  return (
    <section style={{ marginBottom: 22 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 9 }}>
        <span style={{ width: 24, height: 24, borderRadius: 12, background: 'var(--green-light)', color: 'var(--green-dark)', fontSize: 12.5, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          {step}
        </span>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15.5, fontWeight: 800 }}>{title}</div>
          {subtitle && <div style={{ fontSize: 11.5, color: 'var(--text-hint)', marginTop: 1 }}>{subtitle}</div>}
        </div>
      </div>
      {children}
    </section>
  )
}

function FieldLabel({ children, style }) {
  return <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6, ...style }}>{children}</div>
}

function ToggleRow({ checked, onChange, label, hint }) {
  return (
    <label style={{ display: 'flex', alignItems: 'flex-start', gap: 9, cursor: 'pointer', padding: '6px 0' }}>
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} style={{ width: 18, height: 18, flexShrink: 0, marginTop: 1 }} />
      <span style={{ fontSize: 12.5, lineHeight: 1.4 }}>
        <span style={{ fontWeight: 600 }}>{label}</span>
        {hint && <span style={{ display: 'block', fontSize: 11, color: 'var(--text-hint)' }}>{hint}</span>}
      </span>
    </label>
  )
}

// Réglage secondaire : une ligne avec sa valeur du moment, dépliée au tap.
function SettingRow({ title, value, open, onToggle, first, children }) {
  return (
    <div style={{ borderTop: first ? 'none' : '1px solid var(--border)' }}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: 46, padding: '8px 0', background: 'none', border: 'none', fontFamily: 'var(--font)', textAlign: 'left' }}
      >
        <span style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', flexShrink: 0 }}>{title}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: 12.5, color: 'var(--text-muted)', textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</span>
        <ChevronDown size={16} style={{ flexShrink: 0, color: 'var(--text-hint)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && <div style={{ padding: '2px 0 14px' }}>{children}</div>}
    </div>
  )
}

function ModeCard({ active, icon, title, text, onClick }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      style={{
        flex: 1, minWidth: 0, textAlign: 'left', padding: '11px 11px', borderRadius: 14, fontFamily: 'var(--font)',
        border: `1.5px solid ${active ? 'var(--green)' : 'var(--border)'}`,
        background: active ? 'var(--green-light)' : 'var(--white)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 800, color: active ? 'var(--green-dark)' : 'var(--text)', marginBottom: 4 }}>
        {icon} {title}
      </div>
      <div style={{ fontSize: 11, lineHeight: 1.4, color: 'var(--text-muted)' }}>{text}</div>
    </button>
  )
}

// Semaine type : un thème par jour, en option.
function WeekThemesEditor({ weekThemes, onChange, countFor, hasPlat }) {
  const isDefault = weekThemes.days.every((k, i) => k === DEFAULT_WEEK[i])
  return (
    <>
      <ToggleRow
        checked={weekThemes.enabled}
        onChange={enabled => onChange({ ...weekThemes, enabled })}
        label="Suivre un thème par jour"
        hint="Le plan choisit au moins un plat du thème ce jour-là. Un jour végétarien vaut pour tous les repas."
      />
      {weekThemes.enabled && (
        <>
          {!hasPlat && (
            <div style={{ display: 'flex', gap: 5, fontSize: 11.5, color: 'var(--amber)', fontWeight: 600, margin: '4px 0' }}>
              <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} /> Aucun de tes repas ne contient de « Plat » : les thèmes n’auront pas d’effet.
            </div>
          )}
          {WEEKDAYS.map((day, i) => {
            const theme = themeOf(weekThemes.days[i])
            const n = theme.needs.length ? countFor(theme.key) : null
            return (
              <div key={day} style={{ padding: '4px 0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ width: 74, flexShrink: 0, fontSize: 12.5, fontWeight: 600 }}>{day}</span>
                  <select
                    className="input"
                    value={theme.key}
                    onChange={e => onChange({ ...weekThemes, days: weekThemes.days.map((k, j) => (j === i ? e.target.value : k)) })}
                    style={{ flex: 1, minWidth: 0, fontSize: 13 }}
                  >
                    {DAY_THEMES.map(t => <option key={t.key} value={t.key}>{t.emoji ? `${t.emoji} ` : ''}{t.label}</option>)}
                  </select>
                </label>
                {n != null && hasPlat && (
                  <div style={{ fontSize: 11, marginLeft: 82, marginTop: 2, color: n === 0 ? 'var(--amber)' : 'var(--text-hint)', fontWeight: n === 0 ? 600 : 500 }}>
                    {n === 0 ? 'Il manque une recette pour ce thème' : `${n} recette${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''}`}
                  </div>
                )}
              </div>
            )
          })}
          {!isDefault && (
            <button
              onClick={() => onChange({ ...weekThemes, days: DEFAULT_WEEK })}
              style={{ background: 'none', border: 'none', padding: '8px 0', fontSize: 12, fontWeight: 700, color: 'var(--green-dark)', fontFamily: 'var(--font)' }}
            >
              Remettre la semaine de départ
            </button>
          )}
        </>
      )}
    </>
  )
}

function ConfigView({ planner, savedPlans, onLoadPlan, onRenamePlan, onDeletePlan }) {
  const {
    config, baseMealConfig, excludedMeals, mealsOffInProfile, setConfig, setMealConfig, toggleMeal,
    setRecipeRule, clearRecipeRules, recettes, repasTypes,
    possibleByCategory, pinnedByCategory, unplacedPinnedIds, countForHealth, countForTheme, healthProfiles, fodmapFailed, mealCount,
  } = planner
  const excluded = new Set(excludedMeals)
  const randomMode = config.randomMode === true
  const [rulesOpen, setRulesOpen] = useState(false)
  const [openSetting, setOpenSetting] = useState(null) // 'mode' | 'themes' | 'season' | 'time' | 'rules' | null
  const settingProps = (key) => ({ open: openSetting === key, onToggle: () => setOpenSetting(o => o === key ? null : key) })
  const health = config.health || NO_HEALTH
  const weekThemes = normalizeWeekThemes(config.weekThemes)

  // Repas (inclus) qui utilisent chaque catégorie → « mêmes recettes que le
  // Dîner » sous une brique Plat du Déjeuner.
  const mealsByCategory = useMemo(() => {
    const out = {}
    for (const [meal, slots] of Object.entries(baseMealConfig)) {
      if (excluded.has(meal)) continue
      for (const sl of slots) {
        const list = out[sl.categorie] = out[sl.categorie] || []
        if (!list.includes(meal)) list.push(meal)
      }
    }
    return out
  }, [baseMealConfig, excludedMeals]) // eslint-disable-line react-hooks/exhaustive-deps
  const plannedCategories = useMemo(() => new Set(Object.keys(mealsByCategory)), [mealsByCategory])
  // Recettes restantes par catégorie prévue, face au nombre de recettes voulues.
  const remaining = [...plannedCategories].map(categorie => ({
    categorie,
    count: possibleByCategory[categorie]?.length || 0,
    wanted: Math.max(1, ...Object.entries(baseMealConfig)
      .filter(([meal]) => !excluded.has(meal))
      .flatMap(([, slots]) => slots.filter(sl => sl.categorie === categorie).map(sl => sl.nbDifferentes || 1))),
  }))
  const healthReasonOf = (entity) => {
    const categorie = (entity.categories || []).find(c => plannedCategories.has(c))
    const profile = healthProfiles.get(entity.id)
    const [failed] = checkHealth(profile, health, categorie, mealCount).failed
    return failed ? describeFailure(profile, failed, categorie) : null
  }

  // Change les slots d'un repas ET synchronise « recettes différentes » entre
  // tous les slots de même catégorie (un seul vivier, un seul pool).
  const changeMealSlots = (meal, nextSlots) => setMealConfig(mc => {
    const updated = { ...mc, [meal]: nextSlots }
    const byKey = {}
    for (const sl of nextSlots) byKey[slotGroupKey(sl)] = sl.nbDifferentes
    for (const [mn, slots] of Object.entries(updated)) {
      updated[mn] = slots.map(sl => byKey[slotGroupKey(sl)] != null ? { ...sl, nbDifferentes: byKey[slotGroupKey(sl)] } : sl)
    }
    return updated
  })

  const entityById = useMemo(() => new Map([...recettes, ...repasTypes].map(e => [e.id, e])), [recettes, repasTypes])
  const unplaced = new Set(unplacedPinnedIds)
  const pinnedIds = (config.pinnedIds || []).filter(id => entityById.has(id))
  const bannedIds = (config.bannedIds || []).filter(id => entityById.has(id))

  const ruleChip = (id, kind) => {
    const e = entityById.get(id)
    const isPin = kind === 'pinned'
    const warn = isPin && unplaced.has(id)
    return (
      <button
        key={`${kind}:${id}`}
        onClick={() => setRecipeRule(id, null)}
        aria-label={isPin ? `Ne plus imposer ${e.nom}` : `Autoriser de nouveau ${e.nom}`}
        title={warn ? 'Aucune brique de sa catégorie dans tes repas : elle ne sera pas utilisée' : undefined}
        style={{
          display: 'flex', alignItems: 'center', gap: 5, maxWidth: '100%',
          fontSize: 11.5, fontWeight: 600, fontFamily: 'var(--font)', border: 'none', borderRadius: 8, padding: '5px 8px',
          color: warn ? 'var(--amber)' : isPin ? 'var(--green-dark)' : 'var(--coral)',
          background: warn ? 'var(--amber-light)' : isPin ? 'var(--green-light)' : 'var(--coral-light)',
          textDecoration: isPin ? 'none' : 'line-through',
        }}
      >
        {isPin ? <Pin size={11} style={{ flexShrink: 0 }} /> : <Ban size={11} style={{ flexShrink: 0 }} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.nom}</span>
        <X size={11} style={{ flexShrink: 0 }} />
      </button>
    )
  }

  return (
    <>
      <SavedPlansSection
        plans={savedPlans}
        onLoad={onLoadPlan}
        onRename={onRenamePlan}
        onDelete={onDeletePlan}
      />

      {/* 1 ─ Quand ? */}
      <ConfigSection step={1} title="Quand ?" subtitle={rangeLabel(config.startDateStr, config.days)}>
        <div className="card" style={{ padding: '12px 14px' }}>
          <FieldLabel>Nombre de jours</FieldLabel>
          <div style={{ display: 'flex', gap: 5 }}>
            {[1, 2, 3, 4, 5, 6, 7].map(n => (
              <button key={n} onClick={() => setConfig({ days: n })} style={{ ...segBtn(config.days === n), flex: 1, padding: '8px 0' }}>{n}</button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 12, marginTop: 12, alignItems: 'flex-end' }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <FieldLabel>À partir du</FieldLabel>
              <input
                type="date"
                className="input"
                value={config.startDateStr}
                onChange={e => setConfig({ startDateStr: e.target.value })}
                style={{ fontSize: 13 }}
              />
            </div>
            <div style={{ flexShrink: 0 }}>
              <FieldLabel>Personnes</FieldLabel>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2, height: 42 }}>
                <button className="btn-icon" onClick={() => setConfig({ people: Math.max(1, config.people - 1) })} disabled={config.people <= 1} aria-label="Moins de personnes">−</button>
                <span style={{ fontSize: 15, fontWeight: 800, width: 22, textAlign: 'center' }}>{config.people}</span>
                <button className="btn-icon" onClick={() => setConfig({ people: Math.min(12, config.people + 1) })} aria-label="Plus de personnes">+</button>
              </div>
            </div>
          </div>
          {config.people > 1 && (
            <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 6 }}>
              Les quantités de la liste de courses seront multipliées par {config.people}. Les portions du plan restent les tiennes.
            </div>
          )}
        </div>
      </ConfigSection>

      {/* 2 ─ Critères santé */}
      <ConfigSection step={2} title="Que des recettes…" subtitle="Facultatif. Active un ou plusieurs critères, ils se cumulent.">
        <PlannerHealthSection
          health={health}
          onChange={h => setConfig({ health: h })}
          countFor={countForHealth}
          remaining={remaining}
          fodmapFailed={fodmapFailed}
          mealCount={mealCount}
        />
      </ConfigSection>

      {/* 3 ─ Quels repas ? */}
      <ConfigSection step={3} title="Quels repas ?" subtitle="Touche un repas pour changer ce qui le compose.">
        {Object.keys(baseMealConfig).length === 0 && (
          <div className="card" style={{ padding: 14, fontSize: 12.5, color: 'var(--text-hint)', textAlign: 'center' }}>
            Aucun repas activé. Active des repas depuis Profil.
          </div>
        )}
        {Object.entries(baseMealConfig).map(([meal, slots]) => (
          <MealSlotsEditor
            key={meal}
            meal={meal}
            slots={slots}
            included={!excluded.has(meal)}
            offInProfile={mealsOffInProfile.includes(meal)}
            onToggleIncluded={() => toggleMeal(meal)}
            onChange={next => changeMealSlots(meal, next)}
            possibleByCategory={possibleByCategory}
            pinnedByCategory={pinnedByCategory}
            mealsByCategory={mealsByCategory}
          />
        ))}
      </ConfigSection>

      {/* 4 ─ Autres réglages */}
      <ConfigSection step={4} title="Autres réglages">
        <div className="card" style={{ padding: '2px 14px' }}>
          <SettingRow
            first
            title="Choix des plats"
            value={randomMode ? 'Au hasard' : `Selon mes objectifs, ${MACRO_STRICTNESS_LABELS[config.macroStrictness || 'normal'].toLowerCase()}`}
            {...settingProps('mode')}
          >
            <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
              <ModeCard
                active={!randomMode}
                icon={<Target size={15} />}
                title="Selon mes objectifs"
                text="Le plan cherche à coller à tes calories et macros."
                onClick={() => setConfig({ randomMode: false })}
              />
              <ModeCard
                active={randomMode}
                icon={<Shuffle size={15} />}
                title="Au hasard"
                text="Tirage au sort parmi tes recettes, sans regarder les macros."
                onClick={() => setConfig({ randomMode: true })}
              />
            </div>
            {randomMode ? (
              <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.45, padding: '0 2px' }}>
                Tes filtres (critères santé, saison, temps de cuisine) et tes recettes imposées ou interdites restent respectés. Régénère autant que tu veux : le bouton « Retour » ramène le tirage d’avant.
              </div>
            ) : (
              <div>
                <FieldLabel style={{ marginTop: 12 }}>Précision</FieldLabel>
                <div style={{ display: 'flex', gap: 5 }}>
                  {MACRO_STRICTNESS_LEVELS.map(v => (
                    <button
                      key={v}
                      onClick={() => setConfig({ macroStrictness: v })}
                      style={{ ...segBtn((config.macroStrictness || 'normal') === v), flex: 1, padding: '8px 4px' }}
                    >
                      {MACRO_STRICTNESS_LABELS[v]}
                    </button>
                  ))}
                </div>
                <div style={{ fontSize: 11, color: 'var(--text-hint)', margin: '6px 0 6px' }}>
                  {STRICTNESS_HINTS[config.macroStrictness || 'normal']}
                </div>
                <ToggleRow
                  checked={config.allowDoublePortions !== false}
                  onChange={v => setConfig({ allowDoublePortions: v })}
                  label="Ajuster les portions"
                  hint="De la demi-part à la triple part, pour rapprocher chaque repas de tes calories."
                />
              </div>
            )}
          </SettingRow>

          <SettingRow
            title="Semaine type"
            value={weekThemes.enabled ? 'Activée' : 'Désactivée'}
            {...settingProps('themes')}
          >
            <WeekThemesEditor
              weekThemes={weekThemes}
              onChange={w => setConfig({ weekThemes: w })}
              countFor={countForTheme}
              hasPlat={plannedCategories.has('Plat')}
            />
          </SettingRow>

          <SettingRow
            title="Saison"
            value={!config.season ? 'Toutes' : `${config.season === MONTH_SEASON ? `Produits de ${MONTHS[monthOf(config.startDateStr) - 1]}` : config.season}, ${config.seasonMode === 'filter' ? 'uniquement' : 'en priorité'}`}
            {...settingProps('season')}
          >
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              <button onClick={() => setConfig({ season: null })} style={segBtn(!config.season)}>Toutes</button>
              {SEASONS.map(se => (
                <button key={se} onClick={() => setConfig({ season: se })} style={segBtn(config.season === se)}>
                  {getSeasonIcon(se)} {se}
                </button>
              ))}
              <button onClick={() => setConfig({ season: MONTH_SEASON })} style={segBtn(config.season === MONTH_SEASON)}>
                🌱 Produits du mois
              </button>
            </div>
            {config.season === MONTH_SEASON && (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.45, marginTop: 7 }}>
                Reconnaît tes recettes à leurs ingrédients : au moins un fruit ou légume frais de {MONTHS[monthOf(config.startDateStr) - 1]}, et aucun nettement hors saison. Pas besoin de leur donner une saison.
              </div>
            )}
            {config.season && (
              <div style={{ display: 'flex', gap: 5, marginTop: 7 }}>
                <button onClick={() => setConfig({ seasonMode: 'bonus' })} style={{ ...segBtn(config.seasonMode !== 'filter'), flex: 1, fontSize: 12 }}>
                  De saison en priorité
                </button>
                <button onClick={() => setConfig({ seasonMode: 'filter' })} style={{ ...segBtn(config.seasonMode === 'filter'), flex: 1, fontSize: 12 }}>
                  Uniquement de saison
                </button>
              </div>
            )}
          </SettingRow>

          <SettingRow title="Temps de cuisine" value={config.maxCookMinutes ? `${config.maxCookMinutes} min max` : 'Peu importe'} {...settingProps('time')}>
            <FieldLabel>Préparation + cuisson, au maximum</FieldLabel>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
              {[null, 15, 30, 45, 60].map(v => (
                <button
                  key={v ?? 'any'}
                  onClick={() => setConfig({ maxCookMinutes: v })}
                  style={segBtn((config.maxCookMinutes ?? null) === v)}
                >
                  {v == null ? 'Peu importe' : `${v} min`}
                </button>
              ))}
            </div>
          </SettingRow>

          <SettingRow
            title="Imposées et interdites"
            value={pinnedIds.length + bannedIds.length === 0 ? 'Aucune' : [
              pinnedIds.length && `${pinnedIds.length} imposée${pinnedIds.length > 1 ? 's' : ''}`,
              bannedIds.length && `${bannedIds.length} interdite${bannedIds.length > 1 ? 's' : ''}`,
            ].filter(Boolean).join(', ')}
            {...settingProps('rules')}
          >
            {pinnedIds.length === 0 && bannedIds.length === 0 ? (
              <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.45, marginBottom: 10 }}>
                Impose une recette que tu veux absolument dans ce plan, ou interdis celles dont tu ne veux plus.
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 8 }}>
                  {pinnedIds.map(id => ruleChip(id, 'pinned'))}
                  {bannedIds.map(id => ruleChip(id, 'banned'))}
                </div>
                {pinnedIds.some(id => unplaced.has(id)) && (
                  <div style={{ display: 'flex', gap: 5, fontSize: 11, color: 'var(--amber)', fontWeight: 600, marginBottom: 8 }}>
                    <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} />
                    En orange : aucun repas ne contient sa catégorie, elle ne sera pas utilisée.
                  </div>
                )}
              </>
            )}
            <button
              onClick={() => setRulesOpen(true)}
              style={{
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 7, width: '100%',
                padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'var(--gray-bg)', color: 'var(--text)',
                border: '1px solid var(--border)', fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
              }}
            >
              <Pin size={14} color="var(--green-dark)" /><Ban size={14} color="var(--coral)" /> Imposer ou interdire des recettes
            </button>
          </SettingRow>

          <div style={{ borderTop: '1px solid var(--border)', padding: '5px 0' }}>
            <ToggleRow
              checked={config.reuseIngredients === true}
              onChange={v => setConfig({ reuseIngredients: v })}
              label="Réutiliser les mêmes ingrédients"
              hint="Des plats différents qui ont des ingrédients en commun, pour acheter moins de produits. Tes autres réglages restent respectés."
            />
            <ToggleRow
              checked={config.includeRepasTypes !== false}
              onChange={v => setConfig({ includeRepasTypes: v })}
              label="Piocher aussi dans mes repas types"
            />
            {!randomMode && (
              <ToggleRow
                checked={config.fillMicros !== false}
                onChange={v => setConfig({ fillMicros: v })}
                label="Ajouter des aliments favoris"
                hint="Pour compléter les calories, les macros et les vitamines. Désactivé, le plan ne contient que tes recettes et repas types."
              />
            )}
          </div>
        </div>
      </ConfigSection>

      {rulesOpen && (
        <PlannerRecipeRulesSheet
          recettes={recettes}
          repasTypes={repasTypes}
          config={config}
          plannedCategories={plannedCategories}
          healthReasonOf={healthReasonOf}
          onSetRule={setRecipeRule}
          onClearAll={clearRecipeRules}
          onClose={() => setRulesOpen(false)}
        />
      )}
    </>
  )
}

const portionText = (n) => (n || 1).toLocaleString('fr-FR')

// Panneau d'édition d'une brique / d'un aliment « en + » dans l'aperçu.
function ItemEditor({ item, candidates, onSwap, onRemove, onBan, onSetPortions }) {
  const isAddon = item.kind === 'ajout'
  const portions = item.portions || 1
  return (
    <div style={{ background: 'var(--gray-bg)', borderRadius: 6, padding: '6px 8px', margin: '2px 0 6px' }}>
      {!isAddon && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, margin: '2px 0 6px' }}>
            <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-hint)', textTransform: 'uppercase', letterSpacing: 0.3 }}>
              Portions
            </span>
            <button className="btn-icon" style={{ width: 24, height: 24 }} onClick={() => onSetPortions(portions - 0.25)} disabled={portions <= 0.5} aria-label="Moins de portions">−</button>
            <span style={{ fontSize: 12.5, fontWeight: 700, minWidth: 28, textAlign: 'center' }}>{portionText(portions)}</span>
            <button className="btn-icon" style={{ width: 24, height: 24 }} onClick={() => onSetPortions(portions + 0.25)} disabled={portions >= MAX_MANUAL_PORTIONS} aria-label="Plus de portions">+</button>
          </div>
          <div style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-hint)', textTransform: 'uppercase', letterSpacing: 0.3, margin: '2px 0 4px' }}>
            Remplacer par
          </div>
          {candidates.length === 0 ? (
            <div style={{ fontSize: 11.5, color: 'var(--text-hint)', padding: '2px 0 6px' }}>
              Aucune autre recette disponible dans cette catégorie.
            </div>
          ) : (
            <div style={{ maxHeight: 148, overflowY: 'auto', margin: '0 -2px 4px' }}>
              {candidates.map(c => (
                <button
                  key={c.id}
                  onClick={() => onSwap(c.id)}
                  style={{ display: 'block', width: '100%', textAlign: 'left', fontSize: 12, padding: '6px 6px', borderRadius: 5, background: 'var(--white)', border: 'none', fontFamily: 'var(--font)', marginBottom: 2, color: 'var(--text)' }}
                >
                  {c.nom}{c.offTheme && <span style={{ color: 'var(--text-hint)', fontSize: 11 }}> · hors thème du jour</span>}{c.reused > 0 && <span style={{ color: 'var(--green-dark)', fontSize: 11 }}> · {c.reused} ingrédient{c.reused > 1 ? 's' : ''} déjà dans ton plan</span>}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <button
        onClick={onRemove}
        style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--coral)', background: 'none', border: 'none', fontFamily: 'var(--font)', padding: '4px 2px' }}
      >
        <Trash2 size={12} /> Retirer {isAddon ? 'cet aliment' : 'de ce repas'}
      </button>
      {!isAddon && (
        <button
          onClick={onBan}
          style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', background: 'none', border: 'none', fontFamily: 'var(--font)', padding: '4px 2px' }}
        >
          <Ban size={12} /> Ne plus jamais proposer {item.kind === 'repas_type' ? 'ce repas type' : 'cette recette'}
        </button>
      )}
    </div>
  )
}

// Sélecteur de liste de courses cible : choisir une liste existante OU en
// créer une nouvelle sans quitter le planificateur. Repli automatique sur la
// création quand aucune liste n'existe encore.
function ShoppingListPicker({ lists, valueId, onChange, onCreate, creating }) {
  const [mode, setMode] = useState(lists.length ? 'pick' : 'new')
  const [name, setName] = useState('')
  useEffect(() => { if (!lists.length) setMode('new') }, [lists.length])

  const submit = async () => {
    if (creating) return
    const created = await onCreate(name)
    if (created) { setName(''); setMode('pick') }
  }

  if (mode === 'new') {
    return (
      <div style={{ marginBottom: 6 }}>
        <div style={{ display: 'flex', gap: 6 }}>
          <input
            className="input"
            placeholder="Nom de la nouvelle liste"
            value={name}
            onChange={e => setName(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') submit() }}
            style={{ flex: 1, fontSize: 12.5, padding: '6px 8px' }}
            autoFocus
          />
          <button
            onClick={submit}
            disabled={creating}
            style={{ flexShrink: 0, fontSize: 12.5, fontWeight: 700, color: 'var(--green-dark)', background: 'var(--green-light)', border: 'none', borderRadius: 8, padding: '6px 12px', fontFamily: 'var(--font)', opacity: creating ? 0.6 : 1 }}
          >
            {creating ? 'Création…' : 'Créer'}
          </button>
        </div>
        {lists.length > 0 && (
          <button
            onClick={() => setMode('pick')}
            style={{ marginTop: 5, fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', background: 'none', border: 'none', fontFamily: 'var(--font)' }}
          >
            ← Choisir une liste existante
          </button>
        )}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
      <select
        className="input"
        value={valueId || ''}
        onChange={e => onChange(e.target.value)}
        style={{ flex: 1, fontSize: 12.5, padding: '6px 8px' }}
      >
        {lists.map(l => <option key={l.id} value={l.id}>{l.nom}</option>)}
      </select>
      <button
        onClick={() => setMode('new')}
        style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, fontWeight: 700, color: 'var(--green-dark)', background: 'var(--green-light)', border: 'none', borderRadius: 8, padding: '6px 10px', fontFamily: 'var(--font)' }}
      >
        <Plus size={13} /> Nouvelle
      </button>
    </div>
  )
}

// Ce que vaut une recette sur chaque critère santé actif (sous son nom).
function ItemHealth({ facts }) {
  if (!facts.length) return null
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '0 4px 4px' }}>
      {facts.map(f => f.kind === 'gl' ? <GlPill key={f.key} small level={f.level} text={f.text} />
        : f.kind === 'fodmap' ? <FodmapPill key={f.key} small level={f.level} text={`FODMAP : ${FODMAP_LEVEL_STYLE[f.level].label.toLowerCase()}`} />
        : f.kind === 'inflammation' ? <InflammationPill key={f.key} small level={f.level} text={f.text} />
        : <span key={f.key} style={{ fontSize: 10, fontWeight: 600, padding: '1px 6px', borderRadius: 999, background: 'var(--blue-light)', color: 'var(--blue-dark)', whiteSpace: 'nowrap' }}>{f.text}</span>)}
    </div>
  )
}

// ── Vue aperçu ────────────────────────────────────────────────────────────
// Option « réutiliser les mêmes ingrédients » : ce que les plats du plan ont en
// commun. Suit les changements faits à la main.
const SHARED_SHOWN = 8
function SharedIngredientsCard({ days, index }) {
  const [all, setAll] = useState(false)
  const { shared, total } = useMemo(() => sharedIngredients(days, index), [days, index])
  const shown = all ? shared : shared.slice(0, SHARED_SHOWN)
  return (
    <div className="card" style={{ padding: '12px 14px', marginBottom: 12 }}>
      <div style={{ fontSize: 13, fontWeight: 700 }}>Ingrédients réutilisés</div>
      <div style={{ fontSize: 11.5, color: 'var(--text-hint)', margin: '2px 0 8px', lineHeight: 1.4 }}>
        {shared.length
          ? `${shared.length} ingrédient${shared.length > 1 ? 's servent' : ' sert'} à plusieurs plats, sur ${total} à prévoir (sans compter l’huile, les épices et le reste du placard).`
          : 'Aucun ingrédient commun entre ces plats. Régénère, ou élargis tes filtres.'}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
        {shown.map(s => (
          <span key={s.key} style={{ fontSize: 11.5, fontWeight: 600, padding: '4px 10px', borderRadius: 999, background: 'var(--green-light)', color: 'var(--green-dark)' }}>
            {s.label} · {s.dishes.length} plats
          </span>
        ))}
        {shared.length > SHARED_SHOWN && (
          <button onClick={() => setAll(v => !v)} style={{ fontSize: 11.5, fontWeight: 700, padding: '4px 6px', background: 'none', border: 'none', color: 'var(--text-muted)', fontFamily: 'var(--font)' }}>
            {all ? 'Réduire' : `Voir les ${shared.length - SHARED_SHOWN} autres`}
          </button>
        )}
      </div>
    </div>
  )
}

function PreviewView({
  plan, startDateStr, recettesById, templatesById, people,
  onBack, onRegenerate, canUndo, onUndo, generating, onApply, applying, result, applied,
  lockedKeys, onToggleLock, onToggleLockDay,
  swapCandidates, onSwapItem, onRemoveItem, onBanItem, onSetItemPortions,
  onAddToBatch, batchState,
  savedPlanId, savedPlanName, defaultPlanName, onSavePlan, replacing,
  health, healthGuard, healthProfiles, foodProfileOf, ingredientIndex,
}) {
  const [allowConflicts, setAllowConflicts] = useState(false)
  const [editing, setEditing] = useState(null) // { di, meal, ii } | null
  const [macroOpen, setMacroOpen] = useState(() => new Set()) // 'week' | `d${di}` dépliés
  const toggleMacro = (k) => setMacroOpen(s => {
    const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n
  })
  useEffect(() => { setEditing(null) }, [plan])
  const batches = useMemo(
    () => batchSummary(plan, { recettesById, templatesById }),
    [plan, recettesById, templatesById],
  )
  // Charge glycémique et note anti-inflammatoire de chaque jour du plan (si
  // activées dans le Profil) : mêmes
  // lignes que celles qui iront au calendrier.
  const { settings } = useSettings()
  const glycemicOn = !!settings.glycemie?.enabled
  const inflammationOn = !!settings.inflammation?.enabled
  const dayFoods = useMemo(() => {
    if (!glycemicOn && !inflammationOn) return []
    return plan.days.map(day => planToPlannedRows({ days: [day] }, { startDateStr, recettesById, templatesById })
      .rows.flatMap(r => r.items))
  }, [glycemicOn, inflammationOn, plan, startDateStr, recettesById, templatesById])
  const allDayFoods = useMemo(() => dayFoods.flat(), [dayFoods])
  const { ctx: glycemicCtx, loading: loadingGlycemic } = useGlycemicContext(allDayFoods, glycemicOn)
  const dayGlTexts = useMemo(
    () => (glycemicOn && !loadingGlycemic ? dayFoods.map(f => glSumText(sumGl(f, glycemicCtx))) : []),
    [glycemicOn, loadingGlycemic, glycemicCtx, dayFoods],
  )
  const { ctx: inflammationCtx, loading: loadingInflammation } = useInflammationContext(allDayFoods, inflammationOn)
  const dayInflammationTexts = useMemo(
    () => (inflammationOn && !loadingInflammation ? dayFoods.map(f => inflammationSumText(sumInflammation(f, inflammationCtx))) : []),
    [inflammationOn, loadingInflammation, inflammationCtx, dayFoods],
  )

  // Regroupé par catégorie (plats / desserts / petits-déj…), dans l'ordre de
  // BATCH_CAT_ORDER — pour lire le récap d'un coup d'œil.
  const groupedBatches = useMemo(() => {
    const groups = new Map()
    for (const b of batches) {
      const k = b.categorie || 'Autres'
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(b)
    }
    return [...groups.entries()].sort(([a], [b]) => {
      const ia = BATCH_CAT_ORDER.indexOf(a)
      const ib = BATCH_CAT_ORDER.indexOf(b)
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib)
    })
  }, [batches])

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <button onClick={onBack} style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)', background: 'none', border: 'none', fontFamily: 'var(--font)' }}>
          <ChevronLeft size={15} /> Réglages
        </button>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {canUndo && (
            <button
              onClick={onUndo}
              disabled={generating}
              aria-label="Revenir au plan précédent"
              style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)', background: 'var(--gray-bg)', border: 'none', borderRadius: 8, padding: '7px 12px', fontFamily: 'var(--font)' }}
            >
              <Undo2 size={13} /> Retour
            </button>
          )}
          <button
            onClick={onRegenerate}
            disabled={generating}
            style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, fontWeight: 700, color: 'var(--green-dark)', background: 'var(--green-light)', border: 'none', borderRadius: 8, padding: '7px 12px', fontFamily: 'var(--font)' }}
          >
            <RefreshCw size={13} /> Régénérer
          </button>
        </div>
      </div>

      {healthGuard && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 5, marginBottom: 12 }}>
          {describeCriteria(health).map(c => (
            <span key={c} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11.5, fontWeight: 700, padding: '4px 10px', borderRadius: 999, background: 'var(--green-light)', color: 'var(--green-dark)' }}>
              <Check size={12} /> {c}
            </span>
          ))}
        </div>
      )}

      {plan.warnings?.length > 0 && (
        <div className="card" style={{ padding: '10px 12px', marginBottom: 12, background: 'var(--amber-light)', border: 'none' }}>
          {plan.warnings.map((w, i) => (
            <div key={i} style={{ display: 'flex', gap: 7, fontSize: 12, color: 'var(--amber)', fontWeight: 600, marginBottom: i < plan.warnings.length - 1 ? 4 : 0 }}>
              <AlertTriangle size={13} style={{ flexShrink: 0, marginTop: 1 }} /> {w}
            </div>
          ))}
        </div>
      )}

      {/* Niveau 3 : semaine — compact, détail P/G/L/fibres au tap */}
      {(() => {
        const n = plan.days.length
        const perDay = n ? plan.weekTotals.kcal / n : 0
        const perDayTarget = n ? plan.weekTarget.kcal / n : 0
        const open = macroOpen.has('week')
        return (
          <div className="card" style={{ padding: '12px 14px', marginBottom: 12, borderLeft: '3px solid var(--green)' }}>
            <button
              onClick={() => toggleMacro('week')}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8, background: 'none', border: 'none', fontFamily: 'var(--font)', padding: 0 }}
            >
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4 }}>
                Sur {n} jour{n > 1 ? 's' : ''}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <KcalPill kcal={perDay} target={perDayTarget} />
                <span style={{ fontSize: 10, color: 'var(--text-hint)', fontWeight: 600 }}>/j</span>
                <ChevronDown size={14} style={{ color: 'var(--text-hint)', transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
              </span>
            </button>
            {open && <div style={{ marginTop: 10 }}><MacroRow totals={plan.weekTotals} target={plan.weekTarget} /></div>}
          </div>
        )
      })()}

      {ingredientIndex && <SharedIngredientsCard days={plan.days} index={ingredientIndex} />}

      {/* Niveau 2 & 1 : jour puis repas */}
      {plan.days.map((day, di) => {
        const dayMealNames = day.meals.map(m => m.meal)
        const dayAllLocked = dayMealNames.length > 0 && dayMealNames.every(m => lockedKeys?.has(`${di}|${m}`))
        const dayMacrosOpen = macroOpen.has(`d${di}`)
        return (
        <div key={di} className="card" style={{ padding: '10px 12px', marginBottom: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <button
              onClick={() => toggleMacro(`d${di}`)}
              style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0, background: 'none', border: 'none', fontFamily: 'var(--font)', padding: 0, textAlign: 'left' }}
            >
              <span style={{ fontSize: 13, fontWeight: 700, textTransform: 'capitalize' }}>{dayChipLabel(startDateStr, di)}</span>
              <KcalPill kcal={day.totals.kcal} target={day.target.kcal} />
              {(dayGlTexts[di] || dayInflammationTexts[di]) && (
                <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-hint)' }}>{[dayGlTexts[di], dayInflammationTexts[di]].filter(Boolean).join(' · ')}</span>
              )}
              <ChevronDown size={13} style={{ color: 'var(--text-hint)', flexShrink: 0, transform: dayMacrosOpen ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }} />
            </button>
            <button
              onClick={() => onToggleLockDay(di, dayMealNames)}
              className="btn-icon"
              aria-label={dayAllLocked ? 'Déverrouiller la journée' : 'Verrouiller la journée'}
              style={{ width: 26, height: 26, flexShrink: 0, color: dayAllLocked ? 'var(--green-dark)' : 'var(--text-hint)' }}
            >
              {dayAllLocked ? <Lock size={13} /> : <LockOpen size={13} />}
            </button>
          </div>
          {day.theme && (
            <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)', marginTop: 2 }}>{themeOf(day.theme).emoji} {themeOf(day.theme).label}</div>
          )}
          {dayMacrosOpen && (
            <div style={{ margin: '8px 0 2px' }}>
              <MacroRow totals={day.totals} target={day.target} />
            </div>
          )}

          {day.meals.map((m, mi) => {
            const mealLocked = lockedKeys?.has(`${di}|${m.meal}`)
            const overLimits = healthGuard?.mealOverLimits(m.items) || []
            return (
            <div key={mi} style={{ borderTop: '1px solid var(--border)', paddingTop: 7, marginTop: 7, background: mealLocked ? 'var(--green-light)' : undefined, borderRadius: mealLocked ? 6 : 0, marginLeft: mealLocked ? -6 : 0, marginRight: mealLocked ? -6 : 0, padding: mealLocked ? '7px 6px 4px' : '7px 0 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4, gap: 8 }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, fontWeight: 700, color: 'var(--text-muted)' }}>
                  <button
                    onClick={() => onToggleLock(di, m.meal)}
                    aria-label={mealLocked ? `Déverrouiller ${m.meal}` : `Verrouiller ${m.meal}`}
                    style={{ display: 'flex', background: 'none', border: 'none', padding: 0, color: mealLocked ? 'var(--green-dark)' : 'var(--text-hint)' }}
                  >
                    {mealLocked ? <Lock size={12} /> : <LockOpen size={12} />}
                  </button>
                  {m.meal}
                </span>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: LEVEL_COLOR[deviationLevel(m.totals.kcal, m.target.kcal)] }}>
                  {healthGuard && healthGuard.mealGl(m.items) != null && (
                    <span style={{ color: 'var(--text-hint)', fontWeight: 600 }}>CG {healthGuard.mealGl(m.items)} · </span>
                  )}
                  {r0(m.totals.kcal)} / {r0(m.target.kcal)} kcal
                </span>
              </div>
              {m.items.map((it, ii) => {
                const isOpen = editing && editing.di === di && editing.meal === m.meal && editing.ii === ii
                return (
                <div key={ii}>
                  <button
                    onClick={() => setEditing(isOpen ? null : { di, meal: m.meal, ii })}
                    style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%',
                      fontSize: 12, padding: '3px 4px', borderRadius: 5, gap: 8,
                      background: isOpen ? 'var(--gray-bg)' : 'none', border: 'none', fontFamily: 'var(--font)',
                      color: it.kind === 'ajout' ? 'var(--green-dark)' : 'var(--text)', textAlign: 'left',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {it.kind === 'ajout' ? '+ ' : ''}{it.nom}
                      {it.kind === 'ajout' && <span style={{ color: 'var(--text-hint)' }}> · {r0(it.qty_g)} g</span>}
                      {it.micro && <span style={{ color: 'var(--text-hint)' }}> · {String(it.micro).toLowerCase()}</span>}
                      {it.kind === 'recette' && it.portionG && <span style={{ color: 'var(--text-hint)' }}> · {portionText(it.portions)} portion{(it.portions || 1) > 1 ? 's' : ''}</span>}
                      {it.kind === 'repas_type' && <span style={{ color: 'var(--text-hint)' }}> · {portionText(it.portions)} part{(it.portions || 1) > 1 ? 's' : ''}</span>}
                    </span>
                    <span style={{ color: 'var(--text-hint)', flexShrink: 0 }}>{r0(it.macros.kcal)} kcal</span>
                  </button>
                  {healthGuard && (
                    <ItemHealth
                      facts={it.kind === 'ajout'
                        ? describeItemHealth(foodProfileOf(it.food)?.per100, (it.qty_g || 0) / 100, { ...health, minerals: [] })
                        : describeItemHealth(healthProfiles.get(it.id), it.portions || 1, health)}
                    />
                  )}
                  {isOpen && (
                    <ItemEditor
                      item={it}
                      candidates={it.kind === 'ajout' ? [] : swapCandidates(di, m.meal, ii)}
                      onSwap={(cid) => { onSwapItem(di, m.meal, ii, cid); setEditing(null) }}
                      onRemove={() => { onRemoveItem(di, m.meal, ii); setEditing(null) }}
                      onBan={() => { onBanItem(di, m.meal, ii); setEditing(null) }}
                      onSetPortions={(n) => onSetItemPortions(di, m.meal, ii, n)}
                    />
                  )}
                </div>
              )})}
              {m.skipped?.length > 0 && (
                <div style={{ fontSize: 11, color: 'var(--text-hint)', padding: '3px 4px', lineHeight: 1.4 }}>
                  Sans {m.skipped.join(' ni ').toLowerCase()} : {themeOf(day.theme).allDay ? 'rien ne convenait à tes réglages ce jour-là.' : 'rien ne tenait sous tes critères avec le reste du repas.'}
                </div>
              )}
              {overLimits.length > 0 && (
                <div style={{ display: 'flex', gap: 5, fontSize: 11, color: 'var(--amber)', fontWeight: 600, padding: '3px 4px', lineHeight: 1.4 }}>
                  <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 1 }} />
                  Tout additionné, ce repas dépasse le repère : {overLimits.join(' et ')}.
                </div>
              )}
            </div>
          )})}
        </div>
      )})}

      {/* Batch cooking : quoi préparer, en quelle quantité */}
      {batches.length > 0 && (
        <div className="card" style={{ padding: '10px 12px', marginBottom: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}>
            <ChefHat size={14} color="var(--green-dark)" />
            <SectionLabel>À préparer</SectionLabel>
          </div>
          {groupedBatches.map(([cat, items]) => (
            <div key={cat} style={{ marginBottom: 2 }}>
              {groupedBatches.length > 1 && (
                <div style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-hint)', textTransform: 'uppercase', letterSpacing: 0.3, margin: '6px 0 1px' }}>
                  {BATCH_CAT_PLURAL[cat] || cat}
                </div>
              )}
              {items.map(b => (
                <div key={b.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '3px 0', gap: 8 }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.nom}</span>
                  <span style={{ color: 'var(--text-muted)', flexShrink: 0 }}>
                    {portionText(b.portionsNeeded)} portion{b.portionsNeeded > 1 ? 's' : ''}
                  </span>
                </div>
              ))}
            </div>
          ))}
          {people > 1 && (
            <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 5 }}>
              Quantités pour 1 personne. Pour {people}, multiplie par {people}.
            </div>
          )}
          {batches.length > 0 && (
            <button
              onClick={onAddToBatch}
              disabled={batchState === 'busy' || batchState === 'done'}
              style={{
                display: 'flex', alignItems: 'center', gap: 6, marginTop: 8,
                fontSize: 12, fontWeight: 700, fontFamily: 'var(--font)',
                background: 'none', border: 'none', color: 'var(--green-dark)',
                opacity: batchState === 'busy' ? 0.6 : 1,
              }}
            >
              <ChefHat size={13} />
              {batchState === 'busy' ? 'Envoi…'
                : batchState === 'done' ? '✓ Ajouté à Ma fournée'
                : 'Ajouter à Ma fournée'}
            </button>
          )}
        </div>
      )}

      {/* Appliquer au calendrier */}
      {result?.inserted > 0 ? (
        <div className="card" style={{ padding: '14px', marginTop: 4, background: 'var(--green-light)', border: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 700, color: 'var(--green-dark)', marginBottom: 6 }}>
            <Check size={15} /> {result.inserted} repas ajouté{result.inserted > 1 ? 's' : ''} au calendrier
          </div>
          {result.skippedConflict?.length > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {result.skippedConflict.length} créneau{result.skippedConflict.length > 1 ? 'x' : ''} déjà occupé{result.skippedConflict.length > 1 ? 's' : ''} — ignoré{result.skippedConflict.length > 1 ? 's' : ''}.
            </div>
          )}
          {result.skippedExcluded?.length > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
              {result.skippedExcluded.length} jour{result.skippedExcluded.length > 1 ? 's' : ''} exclu{result.skippedExcluded.length > 1 ? 's' : ''} — sauté{result.skippedExcluded.length > 1 ? 's' : ''}.
            </div>
          )}

          {/* Liste de courses */}
          <div style={{ marginTop: 10 }}>
            <ShoppingListPicker
              lists={applied.shoppingLists}
              valueId={applied.shoppingListId}
              onChange={applied.setShoppingListId}
              onCreate={applied.onCreateList}
              creating={applied.creatingList}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-muted)', margin: '2px 0 8px' }}>
              <input
                type="checkbox"
                checked={applied.clearListFirst}
                onChange={e => applied.setClearListFirst(e.target.checked)}
              />
              Vider cette liste avant d'ajouter (repartir à neuf)
            </label>
            <button
              className="btn-primary"
              onClick={applied.onGenerateShopping}
              disabled={applied.shoppingState === 'busy' || !applied.shoppingListId || applied.shoppingState === 'done'}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: (!applied.shoppingListId || applied.shoppingState === 'done') ? 0.6 : 1 }}
            >
              <ShoppingCart size={15} />
              {applied.shoppingState === 'busy' ? 'Ajout…'
                : applied.shoppingState === 'done' ? '✓ Ajouté à la liste'
                : applied.clearListFirst ? 'Régénérer la liste de courses' : 'Générer la liste de courses'}
            </button>
          </div>

          {/* Retirer tout le plan */}
          <button
            onClick={applied.onRemovePlan}
            disabled={applied.removing}
            style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12, fontWeight: 700, color: 'var(--coral)', background: 'none', border: 'none', fontFamily: 'var(--font)' }}
          >
            <Trash2 size={13} /> {applied.removing ? 'Retrait…' : 'Retirer tout le plan du calendrier'}
          </button>
        </div>
      ) : (
        <div className="card" style={{ padding: '12px 14px', marginTop: 4 }}>
          <SectionLabel>{replacing ? 'Remplacer le plan de la semaine' : 'Appliquer au calendrier'}</SectionLabel>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', margin: '2px 0 8px' }}>
            {rangeLabel(startDateStr, plan.days.length)}
            <button
              onClick={onBack}
              style={{ marginLeft: 8, fontSize: 11.5, fontWeight: 700, color: 'var(--green-dark)', background: 'none', border: 'none', fontFamily: 'var(--font)' }}
            >
              changer
            </button>
          </div>
          {!replacing && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 10 }}>
              <input type="checkbox" checked={allowConflicts} onChange={e => setAllowConflicts(e.target.checked)} />
              Ajouter même si un repas est déjà prévu sur le créneau
            </label>
          )}
          <button
            className="btn-primary"
            onClick={() => onApply({ startDateStr, conflictStrategy: allowConflicts ? 'add' : 'skip' })}
            disabled={applying}
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: applying ? 0.5 : 1 }}
          >
            <CalendarPlus size={16} /> {applying ? 'Ajout…' : replacing ? 'Remplacer le plan' : 'Appliquer au calendrier'}
          </button>
          <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 8 }}>
            {replacing
              ? "L'ancien plan de la semaine est retiré ; tes repas ajoutés à la main restent."
              : "Un repas prévu par créneau. Rien n'est écrasé."}
          </div>
        </div>
      )}

      <SavePlanCard
        savedPlanId={savedPlanId}
        savedPlanName={savedPlanName}
        defaultName={defaultPlanName}
        onSave={onSavePlan}
      />
    </>
  )
}

// ── Petits helpers de style ───────────────────────────────────────────────
function SectionLabel({ children }) {
  return (
    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.4, marginBottom: 7 }}>
      {children}
    </div>
  )
}
function segBtn(active) {
  return {
    padding: '7px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
    border: `1px solid ${active ? 'var(--green)' : 'var(--border)'}`,
    background: active ? 'var(--green-light)' : 'var(--white)',
    color: active ? 'var(--green-dark)' : 'var(--text-muted)',
  }
}

function KcalPill({ kcal, target }) {
  const level = deviationLevel(kcal, target)
  return (
    <span style={{ fontSize: 12.5, fontWeight: 700, color: LEVEL_COLOR[level], flexShrink: 0, whiteSpace: 'nowrap' }}>
      {r0(kcal)}
      {target > 0 && <span style={{ color: 'var(--text-hint)', fontWeight: 600 }}> / {r0(target)}</span>} kcal
    </span>
  )
}

export default function MealPlannerModal({ onClose, onApplied, defaultStartDate, initialLoadPlanId, replaceGroupId, replaceStartDate }) {
  useBackButton(onClose)
  const planner = useMealPlanner({ defaultStartDate })
  const toast = useToast()
  const confirm = useConfirm()
  const [step, setStep] = useState('config')
  const [applying, setApplying] = useState(false)
  const [applyResult, setApplyResult] = useState(null)
  const [shoppingState, setShoppingState] = useState('idle') // 'idle' | 'busy' | 'done'
  const [batchState, setBatchState] = useState('idle') // 'idle' | 'busy' | 'done'
  const [removing, setRemoving] = useState(false)
  const [creatingList, setCreatingList] = useState(false)
  // Plan enregistré actuellement chargé (table plans_repas), ou null.
  const [savedPlanId, setSavedPlanId] = useState(null)

  const { plans: savedPlans, savePlan, updatePlan, renamePlan, deletePlan } = useMealPlans()

  // Vrai quand on ré-applique un plan qu'on est en train de MODIFIER, sur la
  // même semaine : on remplace l'ancien (retrait de ses lignes avant écriture).
  const replacingWeekPlan = !!replaceGroupId && planner.config.startDateStr === replaceStartDate

  // Fournée de la semaine du 1er jour du plan (les recettes / repas types du
  // plan appliqué y sont versés).
  const { user } = useAuth()
  const batchWeek = mondayOf(planner.config.startDateStr)
  const { addSources: addBatchSources, refetch: refetchBatch } = useBatchCooking(batchWeek)
  // Retire un plan du calendrier, puis ce qu'il avait versé dans Ma fournée.
  const removePlanEverywhere = async (groupId) => {
    const batchIds = readAppliedPlans().find(p => p.groupId === groupId)?.batchIds
    const { error, rows } = await planner.removePlan(groupId)
    if (error) return { error }
    removeAppliedPlan(groupId)
    const { error: batchError } = await removePlanFromBatch({ userId: user.id, semaine: batchWeek, batchIds, rows })
    if (batchError) console.error('[planificateur] nettoyage de Ma fournée :', batchError)
    refetchBatch()
    return { error: null }
  }

  // Liste de courses cible (la plus récente par défaut).
  const { listes: shoppingLists, createListe } = useShoppingLists()
  const [shoppingListId, setShoppingListId] = useState(null)
  useEffect(() => {
    if (!shoppingListId && shoppingLists.length) setShoppingListId(shoppingLists[0].id)
  }, [shoppingLists, shoppingListId])
  const { addPlannedItems, clearAllItems } = useShoppingListItems(shoppingListId)
  // Vider la liste cible avant d'y verser le plan (utile quand on remplace un
  // plan : sinon les ingrédients de l'ancien plan restent). Coché par défaut
  // quand on est en train de remplacer.
  const [clearListFirst, setClearListFirst] = useState(false)
  useEffect(() => { setClearListFirst(replacingWeekPlan) }, [replacingWeekPlan])

  const recettesById = useMemo(
    () => Object.fromEntries(planner.recettes.map(r => [r.id, r])),
    [planner.recettes],
  )
  const templatesById = useMemo(
    () => Object.fromEntries(planner.repasTypes.map(t => [t.id, t])),
    [planner.repasTypes],
  )

  // Crée une liste de courses à la volée et la sélectionne comme cible.
  const handleCreateList = async (name) => {
    setCreatingList(true)
    const { data, error } = await createListe((name || '').trim() || 'Plan de repas')
    setCreatingList(false)
    if (error || !data) { toast('Erreur à la création de la liste'); return null }
    setShoppingListId(data.id)
    return data
  }

  const resetApply = () => { setApplyResult(null); setShoppingState('idle'); setBatchState('idle') }
  // « Générer » depuis les réglages = plan neuf → on le détache du plan
  // enregistré éventuellement chargé. « Régénérer » depuis l'aperçu garde le
  // rattachement (on continue d'éditer le même plan enregistré).
  const handleGenerate = () => { planner.generate(); setSavedPlanId(null); resetApply(); setStep('preview') }
  const handleRegenerate = () => { planner.regenerate(); resetApply() }
  // « Ne plus jamais proposer » depuis l'aperçu : interdit la recette pour les
  // générations suivantes et la remplace tout de suite par une autre de la
  // même catégorie (ou la retire s'il n'y en a pas).
  const handleBanItem = (di, meal, ii) => {
    const it = planner.plan?.days[di]?.meals.find(m => m.meal === meal)?.items[ii]
    if (!it) return
    const all = planner.swapCandidates(di, meal, ii)
    const onTheme = all.filter(c => !c.offTheme)
    const ranked = onTheme.length ? onTheme : all
    // Classées par ingrédients déjà dans le plan quand l'option est active.
    const alts = planner.ingredientIndex ? ranked.slice(0, 5) : ranked
    planner.setRecipeRule(it.id, 'banned')
    if (alts.length) planner.swapItem(di, meal, ii, alts[Math.floor(Math.random() * alts.length)].id)
    else planner.removeItem(di, meal, ii)
    toast(`« ${it.nom} » ne sera plus proposée`)
  }
  const handleUndo = () => { if (planner.undoGenerate()) { resetApply(); toast('Plan précédent rétabli') } }

  const defaultPlanName = `Plan du ${shortDate(planner.config.startDateStr)} · ${planner.config.days} j`

  const handleLoadPlan = useCallback((id) => {
    const saved = savedPlans.find(p => p.id === id)
    if (!saved) return
    const ok = planner.loadSavedPlan(saved)
    if (!ok) { toast('Ce plan enregistré est vide'); return }
    setSavedPlanId(id)
    resetApply()
    setStep('preview')
  }, [savedPlans, planner, toast])

  // « Modifier mon plan » (vue Menus) : ouvre directement le plan enregistré
  // du plan appliqué sur cette semaine. On n'auto-charge qu'une fois, quand la
  // liste des plans est arrivée.
  const autoLoadedRef = useRef(false)
  useEffect(() => {
    if (autoLoadedRef.current || !initialLoadPlanId || !savedPlans.length) return
    if (savedPlans.some(p => p.id === initialLoadPlanId)) {
      autoLoadedRef.current = true
      handleLoadPlan(initialLoadPlanId)
    }
  }, [initialLoadPlanId, savedPlans, handleLoadPlan])

  const handleSavePlan = async (name, { asNew } = {}) => {
    const payload = { nom: name, config: planner.config, plan: planner.plan }
    if (savedPlanId && !asNew) {
      const { error } = await updatePlan(savedPlanId, payload)
      if (error) { toast('Erreur à l’enregistrement'); return }
      toast('✓ Plan mis à jour')
    } else {
      const { data, error } = await savePlan(payload)
      if (error || !data) { toast('Erreur à l’enregistrement'); return }
      setSavedPlanId(data.id)
      toast('✓ Plan enregistré')
    }
  }

  const handleDeletePlan = async (id) => {
    if (!await confirm({ title: 'Supprimer ce plan enregistré ?', message: 'Les repas déjà placés dans ton calendrier restent en place.' })) return
    const { error } = await deletePlan(id)
    if (error) { toast('Erreur'); return }
    if (id === savedPlanId) setSavedPlanId(null)
    toast('Plan supprimé')
  }

  // Verse les recettes ET repas types du plan (récap « À préparer ») dans la
  // page « Ma fournée », avec le nombre de portions à préparer. Appelé
  // automatiquement à « Appliquer au calendrier » (silencieux) et via le
  // bouton du récap.
  const addPlanRecipesToBatch = async ({ silent = false } = {}) => {
    if (!planner.plan) return { added: 0 }
    const list = batchSummary(planner.plan, { recettesById, templatesById })
      .map(b => ({ id: b.id, nom: b.nom, portions: b.portionsNeeded, kind: b.kind }))
    if (!list.length) { if (!silent) toast('Rien à envoyer'); return { added: 0 } }
    setBatchState('busy')
    const { error, added, ids } = await addBatchSources(list)
    if (error) {
      setBatchState('idle')
      if (!silent) toast('Erreur à l’envoi vers Ma fournée')
      return { added: 0, error }
    }
    setBatchState('done')
    if (!silent) toast(added ? `✓ ${added} ajouté${added > 1 ? 's' : ''} à Ma fournée` : 'Déjà dans Ma fournée')
    return { added, ids }
  }

  const handleApply = async ({ startDateStr, conflictStrategy }) => {
    setApplying(true)
    const replacing = !!replaceGroupId && startDateStr === replaceStartDate
    // Le nouveau plan est enregistré AVANT de retirer l'ancien : si
    // l'enregistrement échoue, l'ancien est toujours là.
    const res = await planner.applyToCalendar({
      startDateStr, conflictStrategy, replaceGroupId: replacing ? replaceGroupId : null,
    })
    if (res.error) { setApplying(false); toast('Erreur à l\'enregistrement'); return }
    if (res.inserted === 0) { setApplying(false); toast('Rien à ajouter (créneaux occupés ou jours exclus)'); return }
    let oldPlanKept = false
    if (replacing) {
      const { error } = await removePlanEverywhere(replaceGroupId)
      oldPlanKept = !!error
    }
    setApplying(false)
    setApplyResult(res)
    setShoppingState('idle')

    // Enregistre le plan (s'il ne l'est pas déjà), sinon met à jour le
    // snapshot enregistré — pour que « Modifier mon plan » rouvre bien la
    // version qui est sur le calendrier. Lien groupId ↔ savedPlanId dans le stash.
    let planId = savedPlanId
    if (!planId) {
      const { data } = await savePlan({ nom: defaultPlanName, config: planner.config, plan: planner.plan })
      if (data) { planId = data.id; setSavedPlanId(data.id) }
    } else {
      updatePlan(planId, { config: planner.config, plan: planner.plan })
    }

    const applied = {
      groupId: res.groupId,
      startDateStr,
      days: planner.plan?.days.length || 0,
      savedPlanId: planId || null,
      appliedAt: Date.now(),
    }
    stashAppliedPlan(applied)
    // Verse aussi les recettes du plan dans « Ma fournée » (check-list de
    // batch cooking), silencieusement — un seul toast récapitulatif.
    const b = await addPlanRecipesToBatch({ silent: true })
    // Lignes de fournée créées par ce plan : seules celles-là partiront avec lui.
    if (b && !b.error) stashAppliedPlan({ ...applied, batchIds: b.ids || [] })
    if (oldPlanKept) toast('Nouveau plan ajouté, mais l’ancien n’a pas pu être retiré')
    else toast(
      `✓ ${res.inserted} repas ajoutés`
      + (b?.added ? ` · ${b.added} recette${b.added > 1 ? 's' : ''} dans Ma fournée` : ''),
    )
    onApplied?.()
  }

  const handleGenerateShopping = async () => {
    if (!applyResult?.rows?.length || !shoppingListId) return
    setShoppingState('busy')
    try {
      if (clearListFirst) {
        const { error: clearErr } = await clearAllItems()
        if (clearErr) {
          setShoppingState('idle')
          toast('Erreur en vidant la liste')
          return
        }
      }
      const { error } = await addPlannedItems(applyResult.rows, { multiplier: planner.config.people })
      if (error) {
        console.error('[planificateur] liste de courses :', error)
        setShoppingState('idle')
        toast(`Erreur liste de courses : ${error.message || error.code || 'inconnue'}`)
        return
      }
      setShoppingState('done')
      toast('✓ Ajouté à la liste de courses')
    } catch (e) {
      console.error('[planificateur] liste de courses (exception) :', e)
      setShoppingState('idle')
      toast(`Erreur liste de courses : ${e?.message || e}`)
    }
  }

  const handleRemovePlan = async () => {
    if (!applyResult?.groupId) return
    if (!await confirm({ title: 'Retirer tout le plan du calendrier ?', message: 'Ce que le plan a ajouté à Ma fournée sera retiré aussi.', confirmLabel: 'Retirer' })) return
    setRemoving(true)
    const { error } = await removePlanEverywhere(applyResult.groupId)
    setRemoving(false)
    if (error) { toast('Erreur au retrait'); return }
    resetApply()
    toast('Plan retiré du calendrier')
    onApplied?.()
  }

  return (
    <div className="page-modal" style={{ zIndex: 60 }}>
      <div className="page-modal-header">
        <div style={{ width: 32, flexShrink: 0 }} />
        <h2>Planifier ma semaine</h2>
        <button className="btn-icon" onClick={onClose}><X size={20} color="var(--text-muted)" /></button>
      </div>
      <div className="page-modal-body">
        {planner.dataLoading ? (
          <Loader />
        ) : step === 'config' ? (
          <ConfigView
            planner={planner}
            savedPlans={savedPlans}
            onLoadPlan={handleLoadPlan}
            onRenamePlan={renamePlan}
            onDeletePlan={handleDeletePlan}
          />
        ) : (
          <PreviewView
            plan={planner.plan}
            startDateStr={planner.config.startDateStr}
            recettesById={recettesById}
            templatesById={templatesById}
            people={planner.config.people}
            generating={planner.generating}
            lockedKeys={planner.lockedKeys}
            onToggleLock={planner.toggleLock}
            onToggleLockDay={planner.toggleLockDay}
            swapCandidates={planner.swapCandidates}
            onSwapItem={planner.swapItem}
            onRemoveItem={planner.removeItem}
            onBanItem={handleBanItem}
            onSetItemPortions={planner.setItemPortions}
            onAddToBatch={() => addPlanRecipesToBatch()}
            batchState={batchState}
            savedPlanId={savedPlanId}
            savedPlanName={savedPlans.find(p => p.id === savedPlanId)?.nom}
            defaultPlanName={defaultPlanName}
            onSavePlan={handleSavePlan}
            replacing={replacingWeekPlan}
            health={planner.config.health || NO_HEALTH}
            healthGuard={planner.healthGuard}
            healthProfiles={planner.healthProfiles}
            foodProfileOf={planner.foodProfileOf}
            ingredientIndex={planner.ingredientIndex}
            onBack={() => setStep('config')}
            onRegenerate={handleRegenerate}
            canUndo={planner.canUndo}
            onUndo={handleUndo}
            onApply={handleApply}
            applying={applying}
            result={applyResult}
            applied={{
              shoppingLists,
              shoppingListId,
              setShoppingListId,
              onCreateList: handleCreateList,
              creatingList,
              onGenerateShopping: handleGenerateShopping,
              shoppingState,
              clearListFirst,
              setClearListFirst,
              onRemovePlan: handleRemovePlan,
              removing,
            }}
          />
        )}
      </div>
      {!planner.dataLoading && step === 'config' && (() => {
        const nMeals = Object.keys(planner.mealConfig).length
        const random = planner.config.randomMode === true
        // Rien à piocher et rien d'imposé : le plan serait vide.
        const nothing = planner.possibleCount === 0 && !Object.keys(planner.pinnedByCategory).length
        const disabled = nMeals === 0 || nothing
        return (
          <div style={{ flexShrink: 0, padding: '10px 16px calc(12px + env(safe-area-inset-bottom))', borderTop: '0.5px solid var(--border)', background: 'var(--white)' }}>
            {planner.hasHealth && (
              <div style={{ fontSize: 11.5, color: 'var(--green-dark)', fontWeight: 700, textAlign: 'center', marginBottom: 2 }}>
                {describeCriteria(planner.config.health).join(' · ')}
              </div>
            )}
            <div style={{ fontSize: 11.5, color: 'var(--text-muted)', textAlign: 'center', marginBottom: 7 }}>
              {nMeals === 0 ? 'Coche au moins un repas.'
                : nothing ? 'Aucune recette ne passe tes critères : assouplis-en un.'
                : `${planner.config.days} jour${planner.config.days > 1 ? 's' : ''} · ${nMeals} repas par jour · ${planner.possibleCount} recette${planner.possibleCount > 1 ? 's' : ''} possible${planner.possibleCount > 1 ? 's' : ''}`}
            </div>
            <button
              className="btn-primary"
              onClick={handleGenerate}
              disabled={disabled}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: disabled ? 0.5 : 1 }}
            >
              {random ? <Shuffle size={16} /> : <Wand2 size={16} />} {random ? 'Tirer un plan au hasard' : 'Générer le plan'}
            </button>
          </div>
        )
      })()}
    </div>
  )
}
