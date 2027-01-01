import React from 'react'
import { AlertTriangle, Check } from 'lucide-react'
import { GL_CRITERIA, DEFAULT_GL, glMealMax, FODMAP_CRITERIA, INFLAMMATION_CRITERIA, DEFAULT_INFLAMMATION, HEALTH_MINERALS, NO_HEALTH, richAmount, formatAmount } from '../lib/plannerHealth'
import { REGIMES } from '../lib/regimes'
import { getRecipeCategoryIcon } from '../lib/categoryIcons'

// ─────────────────────────────────────────────────────────────────────────────
// PlannerHealthSection — « Que des recettes… » : critères santé du planificateur
// (charge glycémique, FODMAP, inflammation, gluten, lactose, sucre, minéraux), cumulables. Chaque critère dit combien
// de recettes passent, et le bas de la carte ce qu'il reste par catégorie, pour
// voir l'effet avant de générer.
//
// Props : health ({ gl, fodmap, inflammation, minerals }), onChange(health), countFor(health),
// remaining ([{ categorie, count, wanted }]), fodmapFailed, mealCount (repas du plan)
// ─────────────────────────────────────────────────────────────────────────────

const plural = (n) => `${n} recette${n > 1 ? 's' : ''}`

function Switch({ on }) {
  return (
    <span aria-hidden="true" style={{ width: 40, height: 24, borderRadius: 12, flexShrink: 0, padding: 2, background: on ? 'var(--green)' : 'var(--border-md)', transition: 'background .15s' }}>
      <span style={{ display: 'block', width: 20, height: 20, borderRadius: 10, background: 'var(--white)', boxShadow: '0 1px 2px rgba(0,0,0,0.2)', transform: on ? 'translateX(16px)' : 'none', transition: 'transform .15s' }} />
    </span>
  )
}

function CriterionRow({ on, title, text, onToggle, first, children }) {
  return (
    <div style={{ borderTop: first ? 'none' : '1px solid var(--border)', padding: '11px 0' }}>
      <button
        role="switch"
        aria-checked={on}
        onClick={onToggle}
        style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left', background: 'none', border: 'none', padding: 0, fontFamily: 'var(--font)' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{title}</span>
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-muted)', marginTop: 1 }}>{text}</span>
        </span>
        <Switch on={on} />
      </button>
      {on && children && <div style={{ marginTop: 9 }}>{children}</div>}
    </div>
  )
}

const chipStyle = (active) => ({
  display: 'inline-flex', alignItems: 'center', gap: 4, minHeight: 34,
  padding: '6px 11px', borderRadius: 999, fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
  border: `1px solid ${active ? 'var(--green)' : 'var(--border-md)'}`,
  background: active ? 'var(--green-light)' : 'var(--white)',
  color: active ? 'var(--green-dark)' : 'var(--text-muted)',
})

function Choices({ options, value, onPick, countOf }) {
  const current = options.find(o => o.key === value)
  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {options.map(o => (
          <button key={o.key} aria-pressed={o.key === value} onClick={() => onPick(o.key)} style={chipStyle(o.key === value)}>
            {o.label} <span style={{ fontWeight: 500 }}>{countOf(o.key)}</span>
          </button>
        ))}
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 6, lineHeight: 1.45 }}>{current?.hint}</div>
    </>
  )
}

export default function PlannerHealthSection({ health, onChange, countFor, remaining, fodmapFailed, mealCount }) {
  const set = (patch) => onChange({ ...health, ...patch })
  const active = !!(health.gl || health.fodmap || health.inflammation || health.minerals.length || health.regimes?.length)
  const count = (patch) => countFor({ ...NO_HEALTH, ...patch })
  const glOptions = GL_CRITERIA.map(c => ({ ...c, hint: `${c.name} : ${glMealMax(c, mealCount)} au plus par repas, dessert compris. ${c.note}` }))
  const toggleMineral = (key) => set({
    minerals: health.minerals.includes(key) ? health.minerals.filter(k => k !== key) : [...health.minerals, key],
  })

  const regimes = health.regimes || []
  const toggleRegime = (key) => set({ regimes: regimes.includes(key) ? regimes.filter(k => k !== key) : [...regimes, key] })

  return (
    <div className="card" style={{ padding: '2px 14px 12px' }}>
      <CriterionRow
        first
        on={!!health.gl}
        title="Charge glycémique maîtrisée"
        text={plural(count({ gl: health.gl || DEFAULT_GL }))}
        onToggle={() => set({ gl: health.gl ? null : DEFAULT_GL })}
      >
        <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>Où veux-tu être en fin de journée ?</div>
        <Choices options={glOptions} value={health.gl} onPick={gl => set({ gl })} countOf={gl => count({ gl })} />
      </CriterionRow>

      <CriterionRow
        on={!!health.fodmap}
        title="Faibles en FODMAP"
        text={fodmapFailed ? 'Données non chargées' : plural(count({ fodmap: health.fodmap || 'likely' }))}
        onToggle={() => set({ fodmap: health.fodmap ? null : 'likely' })}
      >
        {fodmapFailed ? (
          <div style={{ fontSize: 11.5, color: 'var(--coral)', fontWeight: 600, lineHeight: 1.45 }}>
            Les données FODMAP n’ont pas pu être chargées. Vérifie ta connexion, puis ferme et rouvre cet écran.
          </div>
        ) : (
          <Choices options={FODMAP_CRITERIA} value={health.fodmap} onPick={fodmap => set({ fodmap })} countOf={fodmap => count({ fodmap })} />
        )}
      </CriterionRow>

      <CriterionRow
        on={!!health.inflammation}
        title="Anti-inflammatoires"
        text={plural(count({ inflammation: health.inflammation || DEFAULT_INFLAMMATION }))}
        onToggle={() => set({ inflammation: health.inflammation ? null : DEFAULT_INFLAMMATION })}
      >
        <Choices options={INFLAMMATION_CRITERIA} value={health.inflammation} onPick={inflammation => set({ inflammation })} countOf={inflammation => count({ inflammation })} />
      </CriterionRow>

      <div style={{ borderTop: '1px solid var(--border)', padding: '11px 0 12px' }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Sans…</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {REGIMES.map(r => {
            const on = regimes.includes(r.key)
            return (
              <button key={r.key} aria-pressed={on} onClick={() => toggleRegime(r.key)} style={chipStyle(on)}>
                {on && <Check size={13} />}{r.label} <span style={{ fontWeight: 500 }}>{count({ regimes: [r.key] })}</span>
              </button>
            )
          })}
        </div>
        {regimes.length > 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 7, lineHeight: 1.45 }}>
            Les recettes avec un ingrédient « à vérifier » sont écartées. Tu peux le corriger dans la fiche de la recette, onglet Nutriments.
          </div>
        )}
      </div>

      <div style={{ borderTop: '1px solid var(--border)', padding: '11px 0 12px' }}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>Riches en…</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {HEALTH_MINERALS.map(f => {
            const on = health.minerals.includes(f.key)
            return (
              <button key={f.key} aria-pressed={on} onClick={() => toggleMineral(f.key)} style={chipStyle(on)}>
                {on && <Check size={13} />}{f.label} <span style={{ fontWeight: 500 }}>{count({ minerals: [f.key] })}</span>
              </button>
            )
          })}
        </div>
        {health.minerals.length > 0 && (
          <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginTop: 7, lineHeight: 1.45 }}>
            Au moins, par portion :
            {health.minerals.map(key => {
              const f = HEALTH_MINERALS.find(m => m.key === key)
              const at = (cat) => `${formatAmount(richAmount(f, cat))} ${f.unit}`
              return (
                <div key={key}>
                  <strong>{f.label}</strong> : {at('Plat')} pour un plat, {at('Petit-déjeuner')} au petit-déjeuner, {at('Collation')} pour le reste.
                </div>
              )
            })}
          </div>
        )}
      </div>

      {active && remaining.length > 0 && (
        <div style={{ background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: '9px 11px' }}>
          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 5 }}>Recettes qui passent tous tes critères</div>
          {remaining.map(({ categorie, count: n, wanted }) => {
            const low = n < wanted
            return (
              <div key={categorie} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12, padding: '2px 0', color: n === 0 ? 'var(--coral)' : low ? 'var(--amber)' : 'var(--text-muted)', fontWeight: low ? 700 : 500 }}>
                <span>{getRecipeCategoryIcon(categorie)} {categorie}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 4, textAlign: 'right' }}>
                  {low && <AlertTriangle size={12} style={{ flexShrink: 0 }} />}
                  {n === 0 ? 'Aucune' : low ? `${n}, elles reviendront souvent` : n}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
