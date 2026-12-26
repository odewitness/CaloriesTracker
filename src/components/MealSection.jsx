import React, { useState } from 'react'
import { Plus, ChevronDown, Share2, MoreVertical, BookOpen, BookmarkPlus, CalendarDays } from 'lucide-react'
import EditableFoodRow from './EditableFoodRow'
import PlannedMealCard from './PlannedMealCard'
import FodmapPill, { FODMAP_LEVEL_STYLE, FODMAP_NOTABLE } from './FodmapPill'
import { GlPill } from './GlycemicPanel'
import { formatGl } from '../lib/glycemic'
import { InflammationPill, INFLAMMATION_LEVEL_STYLE } from './InflammationPanel'
import { formatNote, INFLAMMATION_LEVEL_LABEL } from '../lib/inflammation'

// Libellés courts des familles FODMAP pour la ligne de résumé d'un repas.
const FODMAP_SHORT = { oligo: 'fructanes et GOS', fructose: 'fructose', polyols: 'polyols', lactose: 'lactose' }
const FODMAP_MEAL_LABEL = {
  low: 'faible', 'likely-low': 'probablement faible', unknown: 'données incomplètes',
  'likely-high': 'probablement élevé', moderate: 'modéré', high: 'élevé',
}

// Ligne « FODMAP du repas » sous l'en-tête (chantier FODMAP, Palier 2) :
// niveau cumulé des aliments du repas, familles en cause, et mention du cumul
// quand aucun aliment ne dépasse le seuil seul.
function FodmapMealLine({ fodmap }) {
  const s = FODMAP_LEVEL_STYLE[fodmap.overall] || FODMAP_LEVEL_STYLE.unknown
  const over = fodmap.rows.filter(r => FODMAP_NOTABLE.has(r.level)).map(r => FODMAP_SHORT[r.key])
  let text = `FODMAP ${FODMAP_MEAL_LABEL[fodmap.overall]}`
  if (over.length) text += ` · ${over.join(', ')}`
  return (
    <div style={{ padding: '0 14px 10px', display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 11, lineHeight: 1.4 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: s.dot, flexShrink: 0, marginTop: 4 }} />
      <span style={{ color: FODMAP_NOTABLE.has(fodmap.overall) ? s.color : 'var(--text-muted)', fontWeight: FODMAP_NOTABLE.has(fodmap.overall) ? 600 : 400 }}>
        {text}
        {fodmap.stacked && (
          <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}> — chaque aliment reste sous le seuil, c’est leur cumul qui le dépasse</span>
        )}
      </span>
    </div>
  )
}

// Ligne « CG du repas » sous l'en-tête (chantier « Index et charge
// glycémiques », Palier 2) : somme des CG des aliments. Pas de niveau
// coloré : il n'existe pas de repère officiel par repas, seulement par
// portion et par jour (carte de la page du jour).
function GlycemicMealLine({ glycemic }) {
  let text
  if (glycemic.knownCarbs === 0 && glycemic.lowerBound) text = 'Charge glycémique inconnue'
  else if (glycemic.knownCarbs === 0) text = 'Charge glycémique faible'
  else text = `Charge glycémique ${glycemic.lowerBound ? 'd’au moins ' : ''}${formatGl(glycemic.gl)}`
  return (
    <div style={{ padding: '0 14px 10px', display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 11, lineHeight: 1.4 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--blue)', flexShrink: 0, marginTop: 4 }} />
      <span style={{ color: 'var(--text-muted)' }}>
        {text}
        {glycemic.lowerBound && glycemic.knownCarbs > 0 && (
          <span> · {glycemic.unknownCount === 1 ? '1 aliment sans IG connu' : `${glycemic.unknownCount} aliments sans IG connu`}</span>
        )}
      </span>
    </div>
  )
}

// Ligne « Inflammation » sous l'en-tête : étiquette et note du repas (moyenne de
// ses aliments, docs/score-anti-inflammatoire.md).
function InflammationMealLine({ sum }) {
  const n = new Set(sum.unknown).size
  return (
    <div style={{ padding: '0 14px 10px', display: 'flex', alignItems: 'flex-start', gap: 7, fontSize: 11, lineHeight: 1.4 }}>
      <span style={{ width: 7, height: 7, borderRadius: '50%', background: INFLAMMATION_LEVEL_STYLE[sum.level].bar, flexShrink: 0, marginTop: 4 }} />
      <span style={{ color: 'var(--text-muted)' }}>
        {sum.avg == null ? 'Inflammation : aliments non classés' : `${INFLAMMATION_LEVEL_LABEL[sum.level]} · ${formatNote(sum.avg)}`}
        {sum.avg != null && n > 0 && ` · ${n} aliment${n > 1 ? 's' : ''} non classé${n > 1 ? 's' : ''}`}
      </span>
    </div>
  )
}

// Interrupteur on/off « ce repas, ce jour » — même look que celui de
// MealSplitSection (Profil › Répartition par repas). Rendu seulement quand
// TodayPage passe `onToggleEnabled` (aujourd'hui : la Collation uniquement).
function EnabledToggle({ enabled, onToggle, label }) {
  return (
    <button
      onClick={onToggle}
      aria-label={label}
      title={label}
      style={{
        width: 36, height: 20, borderRadius: 10, position: 'relative', flexShrink: 0,
        background: enabled ? 'var(--green)' : 'var(--border-md)',
        transition: 'background .2s',
      }}
    >
      <div style={{
        position: 'absolute', top: 2, left: enabled ? 18 : 2,
        width: 16, height: 16, borderRadius: '50%', background: 'white',
        transition: 'left .2s', boxShadow: '0 1px 3px rgba(0,0,0,.2)',
      }} />
    </button>
  )
}

// Pastilles à droite du nom d'un aliment : FODMAP modéré/élevé, CG élevée
// (≥ 20 pour la portion), étiquette anti ou pro-inflammatoire (rien si neutre).
function entryBadges(id, fodmap, glycemic, inflammation) {
  const fod = fodmap?.byId[id]?.overall
  const gl = glycemic?.byId[id]
  const inflam = inflammation?.byId[id]?.level
  const badges = [
    inflam && !['neutral', 'unknown'].includes(inflam) && <InflammationPill key="inflam" small level={inflam} />,
    gl?.level === 'high' && <GlPill key="gl" small level="high" text={`CG ${formatGl(gl.gl)}`} />,
    FODMAP_NOTABLE.has(fod) && <FodmapPill key="fodmap" small level={fod} text={`FODMAP ${FODMAP_MEAL_LABEL[fod]}`} />,
  ].filter(Boolean)
  if (!badges.length) return null
  if (badges.length === 1) return badges[0]
  // Trois pastilles côte à côte ne laisseraient plus de place au nom.
  return (
    <span style={{ display: 'inline-flex', flexDirection: badges.length > 2 ? 'column' : 'row', alignItems: 'flex-end', gap: badges.length > 2 ? 2 : 4, flexShrink: 0 }}>
      {badges}
    </span>
  )
}

// plannedItems — repas_planifies non mangés pour ce repas, affichés en
// cartes distinctes au-dessus des aliments déjà mangés (mêmes actions que
// dans le calendrier : marquer mangé, supprimer, supprimer la série).
// onShare(name) — optionnel ; si absent, pas de bouton "Partager" (masqué
// aussi si le repas est vide, rien à partager).
// onAddFromTemplate(name) — optionnel ; ouvre le choix d'un repas type à
// ajouter directement à ce repas (voir TodayPage).
// onCreateTemplate(name) — optionnel ; crée un nouveau repas type à partir
// des aliments déjà enregistrés dans ce repas (masqué si le repas est vide).
// onCopyFromDay(name) — optionnel ; ouvre le choix d'un jour + repas dont on
// copie les aliments directement dans ce repas de ce jour.
// fodmap — optionnel, résultat de evaluateMeal (src/lib/fodmap.js) pour ce
// repas, fourni seulement si l'affichage FODMAP est activé : ligne de résumé
// sous l'en-tête + pastille sur les aliments modérés ou élevés.
// glycemic — optionnel, résultat de sumGl (src/lib/glycemic.js) pour ce repas,
// fourni seulement si l'affichage de la charge glycémique est activé : ligne
// « Charge glycémique » sous l'en-tête + pastille sur les aliments à CG élevée.
// plannedGlycemicCtx — optionnel, contexte de useGlycemicContext couvrant les
// aliments de plannedItems : CG sur les cartes des repas prévus.
// inflammation, plannedInflammationCtx — idem pour le score anti-inflammatoire
// (sumInflammation du repas, contexte de useInflammationContext).
export default function MealSection({ name, entries, target, plannedItems = [], onAdd, onDelete, onUpdate, onOpenDetail, onMarkPlannedEaten, onDeletePlanned, onDeleteSeries, onOpenPlannedSource, onShare, onAddFromTemplate, onCreateTemplate, onCopyFromDay, onToggleEnabled, fodmap = null, glycemic = null, plannedGlycemicCtx = null, inflammation = null, plannedInflammationCtx = null }) {
  const enabled = target?.enabled !== false
  const toggleLabel = enabled ? `Désactiver ${name} ce jour` : `Réactiver ${name} ce jour`
  const storageKey = `meal-collapsed:${name}`
  const [collapsed, setCollapsed] = useState(() => {
    try { return JSON.parse(localStorage.getItem(storageKey)) ?? false }
    catch { return false }
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const showTemplateMenu = !!(onAddFromTemplate || onCreateTemplate || onCopyFromDay)

  const toggleCollapsed = () => {
    setCollapsed(c => {
      const next = !c
      try { localStorage.setItem(storageKey, JSON.stringify(next)) } catch {}
      return next
    })
  }

  const totalKcal = entries.reduce((s, e) => s + (e.energie_kcal || 0), 0)
  const totalProt = entries.reduce((s, e) => s + (e.proteines || 0), 0)
  const totalGluc = entries.reduce((s, e) => s + (e.glucides || 0), 0)
  const totalLip  = entries.reduce((s, e) => s + (e.lipides || 0), 0)

  // ── Repas désactivé : carte compacte grisée ───────────────────────────
  if (!enabled) {
    return (
      <div className="card" style={{ marginBottom: 10, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '11px 14px' }}>
          <div style={{ opacity: 0.45 }}>
            <div style={{ fontWeight: 700, fontSize: 14, color: 'var(--text-muted)' }}>{name}</div>
            <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 1 }}>
              Désactivé · {entries.length > 0 ? `${Math.round(totalKcal)} kcal enregistrées` : 'Aucun aliment'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {onToggleEnabled && (
              <EnabledToggle enabled={false} onToggle={onToggleEnabled} label={toggleLabel} />
            )}
            <button
              onClick={() => onAdd(name)}
              style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--gray-bg)', color: 'var(--text-hint)', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: onToggleEnabled ? 0.45 : 1 }}
            >
              <Plus size={18} />
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ── Repas actif ───────────────────────────────────────────────────────
  return (
    <div className="card" style={{ marginBottom: 10, overflow: menuOpen ? 'visible' : 'hidden' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px' }}>
        <button
          onClick={toggleCollapsed}
          style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, textAlign: 'left' }}
        >
          <ChevronDown
            size={16}
            color="var(--text-hint)"
            style={{ flexShrink: 0, transition: 'transform .2s', transform: collapsed ? 'rotate(-90deg)' : 'rotate(0deg)' }}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
              {Math.round(totalKcal)}{target ? ` / ${target.kcal}` : ''} kcal
              {collapsed && entries.length > 0 && (
                <span style={{ color: 'var(--text-hint)' }}> · {entries.length} aliment{entries.length > 1 ? 's' : ''}</span>
              )}
            </div>
            {target && (
              <>
                <div style={{ height: 3, background: 'var(--border)', borderRadius: 2, overflow: 'hidden', marginTop: 5 }}>
                  <div style={{
                    width: `${target.kcal > 0 ? Math.min(100, (totalKcal / target.kcal) * 100) : 0}%`,
                    height: '100%',
                    background: totalKcal > target.kcal ? 'var(--coral)' : 'var(--green)',
                    borderRadius: 2,
                    transition: 'width .3s',
                  }} />
                </div>
                <div style={{ fontSize: 10, color: 'var(--text-hint)', marginTop: 4 }}>
                  <span className="c-prot">P {Math.round(totalProt)}/{target.prot}g</span>
                  {' · '}
                  <span className="c-gluc">G {Math.round(totalGluc)}/{target.gluc}g</span>
                  {' · '}
                  <span className="c-lip">L {Math.round(totalLip)}/{target.lip}g</span>
                </div>
              </>
            )}
          </div>
        </button>
        {onShare && entries.length > 0 && (
          <button
            onClick={() => onShare(name)}
            style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--gray-bg)', color: 'var(--text-hint)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginRight: 6 }}
            aria-label={`Partager ${name}`}
            title={`Partager ${name}`}
          >
            <Share2 size={15} />
          </button>
        )}
        {showTemplateMenu && (
          <div style={{ position: 'relative', flexShrink: 0, marginRight: 6 }}>
            <button
              onClick={() => setMenuOpen(o => !o)}
              style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--gray-bg)', color: 'var(--text-hint)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              aria-label={`Repas types pour ${name}`}
              title="Repas types"
            >
              <MoreVertical size={16} />
            </button>
            {menuOpen && (
              <>
                <div style={{ position: 'fixed', inset: 0, zIndex: 9 }} onClick={() => setMenuOpen(false)} />
                <div className="card" style={{ position: 'absolute', top: 34, right: 0, zIndex: 10, padding: 4, minWidth: 230 }}>
                  {onAddFromTemplate && (
                    <button
                      onClick={() => { setMenuOpen(false); onAddFromTemplate(name) }}
                      style={{ width: '100%', textAlign: 'left', padding: '9px 10px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <BookOpen size={14} /> Ajouter un repas type
                    </button>
                  )}
                  {onCreateTemplate && entries.length > 0 && (
                    <button
                      onClick={() => { setMenuOpen(false); onCreateTemplate(name) }}
                      style={{ width: '100%', textAlign: 'left', padding: '9px 10px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <BookmarkPlus size={14} /> Créer un repas type
                    </button>
                  )}
                  {onCopyFromDay && (
                    <button
                      onClick={() => { setMenuOpen(false); onCopyFromDay(name) }}
                      style={{ width: '100%', textAlign: 'left', padding: '9px 10px', borderRadius: 8, fontSize: 13, fontWeight: 600, color: 'var(--text)', display: 'flex', alignItems: 'center', gap: 8 }}
                    >
                      <CalendarDays size={14} /> Copier depuis un autre jour
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {onToggleEnabled && (
          <div style={{ flexShrink: 0, marginRight: 8 }}>
            <EnabledToggle enabled onToggle={onToggleEnabled} label={toggleLabel} />
          </div>
        )}
        <button
          onClick={() => onAdd(name)}
          style={{ width: 30, height: 30, borderRadius: '50%', background: 'var(--green-light)', color: 'var(--green-dark)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}
        >
          <Plus size={18} />
        </button>
      </div>

      {glycemic && !glycemic.empty && entries.length > 0 && <GlycemicMealLine glycemic={glycemic} />}
      {inflammation && !inflammation.empty && entries.length > 0 && <InflammationMealLine sum={inflammation} />}
      {fodmap?.overall && entries.length > 0 && <FodmapMealLine fodmap={fodmap} />}

      {/* Planifiés, pas encore mangés — au-dessus, distincts, toujours visibles */}
      {plannedItems.length > 0 && (
        <div style={{ padding: '0 10px' }}>
          {plannedItems.map(r => (
            <PlannedMealCard
              key={r.id}
              repas={r}
              glycemicCtx={plannedGlycemicCtx}
              inflammationCtx={plannedInflammationCtx}
              onMarkEaten={onMarkPlannedEaten}
              onDelete={onDeletePlanned}
              onDeleteSeries={onDeleteSeries}
              onOpenSource={r.source_type ? onOpenPlannedSource : undefined}
            />
          ))}
        </div>
      )}

      {/* Items */}
      {!collapsed && entries.map(entry => (
        <div key={entry.id}>
          <div className="divider" />
          <EditableFoodRow
            entry={entry}
            onSave={patch => onUpdate(entry.id, patch)}
            onDelete={() => onDelete(entry.id)}
            onOpenDetail={() => onOpenDetail(entry)}
            badge={entryBadges(entry.id, fodmap, glycemic, inflammation)}
            bare
          />
        </div>
      ))}

      {!collapsed && entries.length === 0 && (
        <div style={{ padding: '10px 14px 12px', fontSize: 13, color: 'var(--text-hint)' }}>
          Aucun aliment — appuie sur + pour ajouter
        </div>
      )}
    </div>
  )
}