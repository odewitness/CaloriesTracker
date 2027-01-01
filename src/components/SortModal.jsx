import React, { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { useBackButton } from '../hooks/useBackButton'
import { SORT_FIELDS, GLYCEMIC_SORT_FIELD, GL_FILTER_LEVELS, FODMAP_SORT_FIELD, FODMAP_FILTER_LEVELS, INFLAMMATION_SORT_FIELD, INFLAMMATION_FILTER_LEVELS, SORT_BASES, PREP_TIME_RANGES, COOK_TIME_RANGES, REST_TIME_RANGES, describeSortField } from '../lib/recipeSort'
import { REGIMES, regimeOf } from '../lib/regimes'
import { RECIPE_CATEGORIES } from '../lib/recipeCategories'
import { SEASONS, getSeasonIcon } from '../lib/seasons'
import { getRecipeCategoryIcon } from '../lib/categoryIcons'
import { describeSource, sourceIcon } from '../lib/recipeSources'
import FieldPicker from './FieldPicker'
import SourceFilter from './SourceFilter'

// Les 3 groupes de durée (prépa/cuisson/repos) partagent un seul sélecteur :
// une dimension active à la fois, une seule rangée de puces affichée.
const DURATION_DIMENSIONS = [
  { key: 'prep', label: 'Prépa',   ranges: PREP_TIME_RANGES, setter: 'prepRanges' },
  { key: 'cook', label: 'Cuisson', ranges: COOK_TIME_RANGES, setter: 'cookRanges' },
  { key: 'rest', label: 'Repos',   ranges: REST_TIME_RANGES, setter: 'restRanges' },
]

// ─────────────────────────────────────────────────────────────────────────────
// SortModal — feuille « Trier & filtrer » à onglets (Filtrer / Trier), avec un
// résumé de chips supprimables sous le titre pour retirer un filtre ou un
// critère de tri sans rouvrir la section où il a été posé.
// glycemicEnabled — propose le tri et le filtre par charge glycémique (il faut
// alors passer les CG des recettes à sortRecettes / filterByGlLevels).
// fodmapEnabled — idem pour les FODMAP (sortRecettes / filterByFodmapLevels).
// inflammationEnabled — idem pour le score anti-inflammatoire.
// sources — listRecipeSources(recettes) : propose le filtre par source (livre,
// site) dès qu'au moins une recette en a une.
// ─────────────────────────────────────────────────────────────────────────────
export default function SortModal({ value, onChange, onClose, glycemicEnabled = false, fodmapEnabled = false, inflammationEnabled = false, sources = [] }) {
  const sortFields = [
    ...SORT_FIELDS,
    ...(glycemicEnabled ? [GLYCEMIC_SORT_FIELD] : []),
    ...(fodmapEnabled ? [FODMAP_SORT_FIELD] : []),
    ...(inflammationEnabled ? [INFLAMMATION_SORT_FIELD] : []),
  ]
  useBackButton(onClose)
  const [activeTab, setActiveTab] = useState('filtrer') // 'filtrer' | 'trier'
  const [activeDurationDim, setActiveDurationDim] = useState('prep') // 'prep' | 'cook' | 'rest'

  const [primaryField, setPrimaryField]     = useState(value.primary.field)
  const [primaryDir, setPrimaryDir]         = useState(value.primary.dir)
  const [secondaryField, setSecondaryField] = useState(value.secondary?.field || null)
  const [secondaryDir, setSecondaryDir]     = useState(value.secondary?.dir || 'desc')
  const [basis, setBasis]                   = useState(value.basis || 'per100g')
  const [categories, setCategories]         = useState(value.categories || [])
  const [seasons, setSeasons]               = useState(value.saisons || [])
  const [regimes, setRegimes]               = useState(value.regimes || [])
  const [selectedSources, setSelectedSources] = useState(value.sources || [])
  const [prepRanges, setPrepRanges]         = useState(value.prepRanges || [])
  const [cookRanges, setCookRanges]         = useState(value.cookRanges || [])
  const [restRanges, setRestRanges]         = useState(value.restRanges || [])

  const [glLevels, setGlLevels]             = useState(value.glLevels || [])
  const [fodmapLevels, setFodmapLevels]     = useState(value.fodmapLevels || [])
  const [inflammationLevels, setInflammationLevels] = useState(value.inflammationLevels || [])

  // Si le critère secondaire devient identique au principal, on l'efface
  useEffect(() => { if (secondaryField === primaryField) setSecondaryField(null) }, [primaryField]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleCategory = (cat) =>
    setCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat])

  const toggleSeason = (s) =>
    setSeasons(prev => prev.includes(s) ? prev.filter(x => x !== s) : [...prev, s])

  const toggleRange = (setter) => (key) =>
    setter(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])

  const rangeSetters = { prepRanges: setPrepRanges, cookRanges: setCookRanges, restRanges: setRestRanges }
  const rangeValues  = { prepRanges, cookRanges, restRanges }

  const toggleRegime = (key) =>
    setRegimes(prev => prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key])

  const filterCount = regimes.length + categories.length + seasons.length + selectedSources.length + prepRanges.length + cookRanges.length + restRanges.length + glLevels.length + fodmapLevels.length + inflammationLevels.length
  const sortIsCustom = primaryField !== 'nom' || primaryDir !== 'asc' || !!secondaryField || basis === 'portion'

  // Résumé des filtres + du tri actifs, chacun retirable d'un tap sans avoir
  // à rouvrir l'onglet/la section où il a été posé.
  const activeChips = [
    ...categories.map(cat => ({
      id: `cat:${cat}`, label: `${getRecipeCategoryIcon(cat)} ${cat}`, onRemove: () => toggleCategory(cat),
    })),
    ...seasons.map(s => ({
      id: `season:${s}`, label: `${getSeasonIcon(s)} ${s}`, onRemove: () => toggleSeason(s),
    })),
    ...selectedSources.map(key => ({
      id: `source:${key}`, label: `${sourceIcon(key)} ${describeSource(key, sources)}`, onRemove: () => toggleRange(setSelectedSources)(key),
    })),
    ...DURATION_DIMENSIONS.flatMap(dim =>
      rangeValues[dim.setter].map(key => ({
        id: `${dim.key}:${key}`,
        label: `${dim.label} ${dim.ranges.find(r => r.key === key)?.label || ''}`,
        onRemove: () => toggleRange(rangeSetters[dim.setter])(key),
      }))
    ),
    ...glLevels.map(key => ({
      id: `gl:${key}`,
      label: `Charge glycémique ${GL_FILTER_LEVELS.find(l => l.key === key)?.label.toLowerCase() || ''}`,
      onRemove: () => toggleRange(setGlLevels)(key),
    })),
    ...fodmapLevels.map(key => ({
      id: `fodmap:${key}`,
      label: `FODMAP ${FODMAP_FILTER_LEVELS.find(l => l.key === key)?.label.toLowerCase() || ''}`,
      onRemove: () => toggleRange(setFodmapLevels)(key),
    })),
    ...inflammationLevels.map(key => ({
      id: `inflammation:${key}`,
      label: `Inflammation : ${INFLAMMATION_FILTER_LEVELS.find(l => l.key === key)?.label.toLowerCase() || ''}`,
      onRemove: () => toggleRange(setInflammationLevels)(key),
    })),
    ...regimes.map(key => ({
      id: `regime:${key}`, label: regimeOf(key)?.label, onRemove: () => toggleRegime(key),
    })),
    ...(primaryField !== 'nom' || primaryDir !== 'asc' ? [{
      id: 'sort-primary',
      label: `Trier : ${describeSortField({ field: primaryField, dir: primaryDir }, basis)}`,
      onRemove: () => { setPrimaryField('nom'); setPrimaryDir('asc') },
    }] : []),
    ...(secondaryField ? [{
      id: 'sort-secondary',
      label: `Puis : ${describeSortField({ field: secondaryField, dir: secondaryDir }, basis)}`,
      onRemove: () => setSecondaryField(null),
    }] : []),
    ...(basis === 'portion' ? [{
      id: 'sort-basis',
      label: 'Par portion',
      onRemove: () => setBasis('per100g'),
    }] : []),
  ]

  const apply = () => {
    onChange({
      primary: { field: primaryField, dir: primaryDir },
      secondary: secondaryField ? { field: secondaryField, dir: secondaryDir } : null,
      basis,
      categories,
      saisons: seasons,
      regimes,
      sources: selectedSources,
      prepRanges,
      cookRanges,
      restRanges,
      glLevels,
      fodmapLevels,
      inflammationLevels,
    })
    onClose()
  }

  const reset = () => {
    setPrimaryField('nom'); setPrimaryDir('asc')
    setSecondaryField(null); setSecondaryDir('desc')
    setBasis('per100g')
    setCategories([]); setSeasons([]); setRegimes([]); setSelectedSources([])
    setPrepRanges([]); setCookRanges([]); setRestRanges([])
    setGlLevels([])
    setFodmapLevels([])
    setInflammationLevels([])
  }

  const activeDim = DURATION_DIMENSIONS.find(d => d.key === activeDurationDim)

  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-sheet" style={{ display: 'flex', flexDirection: 'column', padding: 0, maxHeight: '86dvh' }}>

        {/* En-tête fixe : poignée, titre + fermer, résumé des filtres/tri actifs, onglets */}
        <div style={{ flexShrink: 0, padding: '14px 20px 0' }}>
          <div className="modal-handle" />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
            <span style={{ fontSize: 17, fontWeight: 700 }}>Trier &amp; filtrer</span>
            <button className="btn-icon" onClick={onClose} style={{ color: 'var(--text-muted)' }} aria-label="Fermer">
              <X size={19} />
            </button>
          </div>

          {activeChips.length > 0 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {activeChips.map(chip => (
                <button
                  key={chip.id}
                  onClick={chip.onRemove}
                  className="chip"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5, paddingRight: 8, maxWidth: '100%' }}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{chip.label}</span>
                  <X size={12} style={{ flexShrink: 0 }} />
                </button>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: 6, background: 'var(--gray-bg)', borderRadius: 12, padding: 4, marginBottom: 16 }}>
            <button
              onClick={() => setActiveTab('filtrer')}
              style={{
                flex: 1, height: 36, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                fontSize: 13, fontWeight: activeTab === 'filtrer' ? 700 : 600, fontFamily: 'var(--font)',
                background: activeTab === 'filtrer' ? 'var(--white)' : 'transparent',
                color: activeTab === 'filtrer' ? 'var(--text)' : 'var(--text-muted)',
                boxShadow: activeTab === 'filtrer' ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                transition: 'all .15s',
              }}
            >
              Filtrer
              {filterCount > 0 && (
                <span style={{ background: 'var(--green)', color: '#fff', borderRadius: 9, minWidth: 18, height: 18, padding: '0 5px', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {filterCount}
                </span>
              )}
            </button>
            <button
              onClick={() => setActiveTab('trier')}
              style={{
                flex: 1, height: 36, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
                fontSize: 13, fontWeight: activeTab === 'trier' ? 700 : 600, fontFamily: 'var(--font)',
                background: activeTab === 'trier' ? 'var(--white)' : 'transparent',
                color: activeTab === 'trier' ? 'var(--text)' : 'var(--text-muted)',
                boxShadow: activeTab === 'trier' ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                transition: 'all .15s',
              }}
            >
              Trier
              {sortIsCustom && (
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)' }} />
              )}
            </button>
          </div>
        </div>

        {/* Contenu scrollable */}
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 20px 14px' }}>
          {activeTab === 'filtrer' ? (
            <>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                Catégories
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
                {RECIPE_CATEGORIES.map(cat => (
                  <button
                    key={cat}
                    onClick={() => toggleCategory(cat)}
                    className="chip"
                    style={categories.includes(cat) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                  >
                    {getRecipeCategoryIcon(cat)} {cat}
                  </button>
                ))}
              </div>

              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                Gluten, lactose et sucre
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
                {REGIMES.map(({ key, label, icon }) => (
                  <button
                    key={key}
                    onClick={() => toggleRegime(key)}
                    className="chip"
                    style={regimes.includes(key) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                  >
                    {icon} {label}
                  </button>
                ))}
              </div>

              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                Saisons
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
                {SEASONS.map(s => (
                  <button
                    key={s}
                    onClick={() => toggleSeason(s)}
                    className="chip"
                    style={seasons.includes(s) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                  >
                    {getSeasonIcon(s)} {s}
                  </button>
                ))}
              </div>

              {sources.some(s => s.type !== 'none') && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                    Source
                  </div>
                  <SourceFilter sources={sources} selected={selectedSources} onToggle={toggleRange(setSelectedSources)} />
                </>
              )}

              {glycemicEnabled && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                    Charge glycémique <span style={{ textTransform: 'none', fontWeight: 400, color: 'var(--text-hint)' }}>(par portion)</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: glLevels.includes('unknown') ? 8 : 20 }}>
                    {GL_FILTER_LEVELS.map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => toggleRange(setGlLevels)(key)}
                        className="chip"
                        style={glLevels.includes(key) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {glLevels.includes('unknown') && (
                    <div style={{ fontSize: 11, color: 'var(--text-hint)', marginBottom: 20 }}>
                      « Incomplète » : l’index glycémique d’au moins un ingrédient manque.
                    </div>
                  )}
                </>
              )}

              {fodmapEnabled && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                    FODMAP <span style={{ textTransform: 'none', fontWeight: 400, color: 'var(--text-hint)' }}>(par portion)</span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: fodmapLevels.includes('likely-low') ? 8 : 20 }}>
                    {FODMAP_FILTER_LEVELS.map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => toggleRange(setFodmapLevels)(key)}
                        className="chip"
                        style={fodmapLevels.includes(key) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {fodmapLevels.includes('likely-low') && (
                    <div style={{ fontSize: 11, color: 'var(--text-hint)', marginBottom: 20 }}>
                      « Probablement faible » : rien au-dessus des seuils dans les données connues, mais il en manque pour au moins un ingrédient.
                    </div>
                  )}
                </>
              )}

              {inflammationEnabled && (
                <>
                  <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                    Inflammation
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 20 }}>
                    {INFLAMMATION_FILTER_LEVELS.map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => toggleRange(setInflammationLevels)(key)}
                        className="chip"
                        style={inflammationLevels.includes(key) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 9 }}>
                Durée
              </div>
              <div style={{ display: 'flex', gap: 4, background: 'var(--gray-bg)', borderRadius: 11, padding: 3, marginBottom: 12 }}>
                {DURATION_DIMENSIONS.map(dim => (
                  <button
                    key={dim.key}
                    onClick={() => setActiveDurationDim(dim.key)}
                    style={{
                      flex: 1, height: 32, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                      fontSize: 12, fontWeight: activeDurationDim === dim.key ? 700 : 600, fontFamily: 'var(--font)',
                      background: activeDurationDim === dim.key ? 'var(--white)' : 'transparent',
                      color: activeDurationDim === dim.key ? 'var(--text)' : 'var(--text-muted)',
                      boxShadow: activeDurationDim === dim.key ? '0 1px 3px rgba(0,0,0,.12)' : 'none',
                      transition: 'all .15s',
                    }}
                  >
                    {dim.label}
                    {rangeValues[dim.setter].length > 0 && (
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--green)', flexShrink: 0 }} />
                    )}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                {activeDim.ranges.map(({ key, label }) => (
                  <button
                    key={key}
                    onClick={() => toggleRange(rangeSetters[activeDim.setter])(key)}
                    className="chip"
                    style={rangeValues[activeDim.setter].includes(key) ? undefined : { background: 'var(--gray-bg)', color: 'var(--text-muted)' }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 8 }}>
                Trier par
              </div>
              <FieldPicker
                fields={sortFields}
                selected={primaryField}
                dir={primaryDir}
                onSelectField={setPrimaryField}
                onToggleDir={() => setPrimaryDir(d => d === 'asc' ? 'desc' : 'asc')}
              />

              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', margin: '18px 0 8px' }}>
                Puis par <span style={{ textTransform: 'none', fontWeight: 400, color: 'var(--text-hint)' }}>(optionnel)</span>
              </div>
              <FieldPicker
                fields={sortFields.filter(f => f.key !== primaryField)}
                selected={secondaryField}
                dir={secondaryDir}
                onSelectField={setSecondaryField}
                onToggleDir={() => setSecondaryDir(d => d === 'asc' ? 'desc' : 'asc')}
                allowNone
              />

              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '.5px', margin: '18px 0 8px' }}>
                Base de calcul
              </div>
              <div style={{ display: 'flex', background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: 3 }}>
                {SORT_BASES.map(b => (
                  <button
                    key={b.key}
                    onClick={() => setBasis(b.key)}
                    style={{
                      flex: 1, padding: '8px 0', borderRadius: 7, fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
                      background: basis === b.key ? 'var(--white)' : 'transparent',
                      color: basis === b.key ? 'var(--text)' : 'var(--text-muted)',
                      boxShadow: basis === b.key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all .15s',
                    }}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
              {[primaryField, secondaryField].includes(GLYCEMIC_SORT_FIELD.key) && (
                <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 7 }}>
                  La charge glycémique est toujours comparée par portion.
                </div>
              )}
              {[primaryField, secondaryField].includes(FODMAP_SORT_FIELD.key) && (
                <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 7 }}>
                  Les FODMAP sont toujours comparés par portion. Les recettes au niveau inconnu passent à la fin.
                </div>
              )}
            </>
          )}
        </div>

        {/* Pied fixe */}
        <div style={{ flexShrink: 0, padding: '12px 20px calc(18px + env(safe-area-inset-bottom))', borderTop: '.5px solid var(--border)' }}>
          <button className="btn-primary" onClick={apply}>Appliquer</button>
          <button className="btn-ghost" style={{ width: '100%', textAlign: 'center', marginTop: 8 }} onClick={reset}>Réinitialiser</button>
        </div>
      </div>
    </div>
  )
}
