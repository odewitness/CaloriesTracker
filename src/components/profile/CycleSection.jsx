import React, { useMemo, useState } from 'react'
import { HeartPulse, Trash2, Info, BookOpen, ClipboardPaste, Copy } from 'lucide-react'
import { Row, ToggleSwitch, Stepper, SectionScreen, NavRow } from './primitives'
import CalendarMonthGrid, { buildMonthCells } from '../CalendarMonthGrid'
import { useCycle } from '../../hooks/useCycle'
import { fmt, todayStr } from '../../lib/dates'
import { useConfirm } from '../../lib/confirm'
import {
  cycleInfo, phasesForRange, PHASES, formatPredictionWindow, formatDateRange,
  cycleRegularity, amenorrheaNotice, parsePeriodDatesInput,
  PERIOD_FLOW, blockIntensite, estimatedIronLoss, addDays, daysBetween,
} from '../../lib/cycle'

// ─────────────────────────────────────────────────────────────────────────────
// Écran de détail « Cycle & alimentation ».
// Palier 1 : activer/désactiver, marquer à la main TOUS les jours de règles
// (dont plusieurs cycles passés), voir la phase courante, régler les longueurs.
// Aucun changement des cibles caloriques (ce sera le Palier 3).
// Voir docs/cycle-menstruel.md.
// ─────────────────────────────────────────────────────────────────────────────
export default function CycleSection({ cycle, onPatch, onOpenInfo, onBack }) {
  const confirm = useConfirm()
  const cfg = cycle || {}
  const { days, blocks, intensiteByDate, loading, toggleDay, removeDays, addManyDays, setDaysIntensite } = useCycle()
  const [monthAnchor, setMonthAnchor] = useState(new Date())
  const ironLoss = useMemo(() => estimatedIronLoss(days, intensiteByDate), [days, intensiteByDate])

  // Import / export texte (Palier 6)
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [importResult, setImportResult] = useState(null) // { added } | { error }
  const [copied, setCopied] = useState(false)
  const parsed = useMemo(() => parsePeriodDatesInput(importText), [importText])
  const parsedNew = useMemo(() => parsed.dates.filter(d => !days.includes(d)), [parsed.dates, days])

  const doImport = async () => {
    const { error, added } = await addManyDays(parsed.dates)
    setImportResult(error ? { error: true } : { added })
    if (!error) { setImportText(''); if (added > 0) setTimeout(() => setImportOpen(false), 1200) }
  }
  const copyDates = async () => {
    try {
      await navigator.clipboard.writeText([...days].sort().join('\n'))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch { /* clipboard indisponible — on ignore */ }
  }

  const today = todayStr()
  const info = useMemo(() => cycleInfo(today, days, cfg), [today, days, cfg])
  const regularity = useMemo(() => cycleRegularity(days), [days])
  const notice = useMemo(() => amenorrheaNotice(today, days, cfg), [today, days, cfg])

  const cycleByDate = useMemo(() => {
    if (cfg.afficher_sur_calendrier === false) return undefined
    const cells = buildMonthCells(monthAnchor)
    if (!cells.length) return {}
    return phasesForRange(fmt(cells[0].date), fmt(cells[cells.length - 1].date), days, cfg)
  }, [monthAnchor, days, cfg])

  const selectedDates = useMemo(() => new Set(days), [days])

  // Blocs de règles, du plus récent au plus ancien, avec l'écart (cycle) au
  // bloc précédent.
  const rows = useMemo(() => (
    blocks.map((b, i) => ({
      ...b,
      gap: i > 0 ? daysBetween(blocks[i - 1].start, b.start) : null,
    })).reverse()
  ), [blocks])

  const blockDays = (b) => {
    const list = []
    let cur = b.start
    while (cur <= b.end) { list.push(cur); cur = addDays(cur, 1) }
    return list
  }
  const removeBlock = async (b) => {
    const days = blockDays(b)
    if (!await confirm({ title: 'Supprimer ces règles ?', message: `${days.length} jour${days.length > 1 ? 's' : ''} noté${days.length > 1 ? 's' : ''}, avec l’intensité et les symptômes.` })) return
    removeDays(days)
  }
  const setBlockIntensite = (b, level) => {
    const current = blockIntensite(b, intensiteByDate)
    setDaysIntensite(blockDays(b), current === level ? null : level)
  }

  const enabled = !!cfg.enabled

  return (
    <SectionScreen title="Cycle & alimentation" onBack={onBack}>
      <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
        <Row icon={<HeartPulse size={18} />} label="Activer le suivi du cycle">
          <ToggleSwitch checked={enabled} onClick={() => onPatch({ enabled: !enabled })} />
        </Row>
      </div>

      {onOpenInfo && (
        <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
          <NavRow
            icon={<BookOpen size={18} />}
            label="Comprendre : cycle & alimentation"
            onClick={onOpenInfo}
          />
        </div>
      )}

      {!enabled && (
        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.6 }}>
          Tu marques toi-même tes jours de règles (l'app ne se synchronise avec
          aucune autre appli). CaloriesTracker en déduit la phase de ton cycle et
          te montre, sans rien t'imposer, quelques repères d'alimentation adaptés.
          Les effets connus sont réels mais modestes.
        </div>
      )}

      {enabled && (
        <>
          <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
            <Row label="Je suis sous contraception hormonale">
              <ToggleSwitch
                checked={!!cfg.sous_contraception}
                onClick={() => onPatch({ sous_contraception: !cfg.sous_contraception })}
              />
            </Row>
            {cfg.sous_contraception && (
              <div style={{ padding: '10px 16px', fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.5 }}>
                Le cycle naturel ne s'exprime pas : on garde seulement le suivi des
                jours de règles, sans calcul de phases.
              </div>
            )}
          </div>

          {/* Phase courante */}
          <PhaseSummary info={info} sousContraception={!!cfg.sous_contraception} regularity={regularity} />

          {notice && (
            <div className="card" style={{ padding: '12px 14px', marginBottom: 16, borderLeft: '3px solid var(--coral)' }}>
              <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--coral)', marginBottom: 3 }}>
                Pas de règles depuis {notice.days} jours
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', lineHeight: 1.55 }}>
                {notice.message}
              </div>
            </div>
          )}

          {/* Saisie / historique */}
          <div className="section-title" style={{ marginTop: 8 }}>Tes règles</div>
          <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.5, marginBottom: 8 }}>
            Touche chaque jour de règles pour le marquer (ou l'enlever). Marque
            plusieurs cycles passés — au moins 3 — pour des estimations fiables.
          </div>

          <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
            <button
              onClick={() => { setImportOpen(o => !o); setImportResult(null) }}
              className="chip"
              style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'var(--green-light)', color: 'var(--green-dark)', fontSize: 11.5 }}
            >
              <ClipboardPaste size={13} /> Coller une liste de dates
            </button>
            {days.length > 0 && (
              <button
                onClick={copyDates}
                className="chip"
                style={{ display: 'flex', alignItems: 'center', gap: 5, background: 'var(--gray-bg)', color: 'var(--text-muted)', fontSize: 11.5 }}
              >
                <Copy size={13} /> {copied ? 'Copié !' : 'Copier mes dates'}
              </button>
            )}
          </div>

          {importOpen && (
            <div className="card" style={{ padding: 12, marginBottom: 10 }}>
              <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.5, marginBottom: 6 }}>
                Une date par ligne (ou séparées par des virgules). Formats acceptés :
                <br /><code>2026-08-03</code>, <code>03/08/2026</code>, <code>3/8/26</code>,
                et les plages <code>03/08/2026 - 07/08/2026</code>.
              </div>
              <textarea
                value={importText}
                onChange={e => { setImportText(e.target.value); setImportResult(null) }}
                rows={5}
                placeholder={"2026-06-04\n2026-06-05\n2026-07-01 - 2026-07-05"}
                style={{ width: '100%', boxSizing: 'border-box', border: '1px solid var(--border)', borderRadius: 8, padding: 8, fontSize: 12, fontFamily: 'var(--font)', resize: 'vertical', background: 'var(--gray-bg)', outline: 'none' }}
              />
              <div style={{ fontSize: 11, color: 'var(--text-hint)', margin: '6px 0' }}>
                {importText.trim() === ''
                  ? 'Colle tes dates ci-dessus.'
                  : `${parsedNew.length} nouveau${parsedNew.length > 1 ? 'x' : ''} jour${parsedNew.length > 1 ? 's' : ''} à ajouter` +
                    (parsed.dates.length - parsedNew.length > 0 ? ` · ${parsed.dates.length - parsedNew.length} déjà présent${parsed.dates.length - parsedNew.length > 1 ? 's' : ''}` : '') +
                    (parsed.errors.length ? ` · ${parsed.errors.length} ligne${parsed.errors.length > 1 ? 's' : ''} non comprise${parsed.errors.length > 1 ? 's' : ''}` : '')}
              </div>
              {importResult?.added != null && (
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--green-dark)', marginBottom: 6 }}>
                  ✓ {importResult.added} jour{importResult.added > 1 ? 's' : ''} ajouté{importResult.added > 1 ? 's' : ''}
                </div>
              )}
              {importResult?.error && (
                <div style={{ fontSize: 11.5, color: 'var(--coral)', marginBottom: 6 }}>Erreur lors de l'ajout.</div>
              )}
              <button
                className="btn-primary"
                onClick={doImport}
                disabled={parsedNew.length === 0}
                style={{ opacity: parsedNew.length === 0 ? 0.5 : 1 }}
              >
                Ajouter {parsedNew.length > 0 ? `${parsedNew.length} jour${parsedNew.length > 1 ? 's' : ''}` : ''}
              </button>
            </div>
          )}

          <CalendarMonthGrid
            monthDate={monthAnchor}
            onChangeMonth={(dir) => setMonthAnchor(d => new Date(d.getFullYear(), d.getMonth() + dir, 1))}
            selectedDates={selectedDates}
            onToggleDate={(d) => toggleDay(d)}
            cycleByDate={cycleByDate}
          />

          {!loading && rows.length > 0 && (
            <div className="card" style={{ marginBottom: 8, overflow: 'hidden' }}>
              {rows.map((b) => {
                const intens = blockIntensite(b, intensiteByDate)
                return (
                  <div key={b.start} style={{ padding: '11px 16px', borderBottom: '0.5px solid var(--border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--coral)', flexShrink: 0 }} />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 500 }}>{formatDateRange(b.start, b.end)}</div>
                        <div style={{ fontSize: 11, color: 'var(--text-hint)' }}>
                          {b.length} jour{b.length > 1 ? 's' : ''}{b.gap != null ? ` · cycle de ${b.gap} j` : ''}
                        </div>
                      </div>
                      <button onClick={() => removeBlock(b)} aria-label="Supprimer" style={{ padding: 4, color: 'var(--text-hint)', background: 'none' }}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 6, marginTop: 8, marginLeft: 16 }}>
                      {PERIOD_FLOW.map(f => (
                        <button
                          key={f.key}
                          onClick={() => setBlockIntensite(b, f.key)}
                          className="chip"
                          style={{
                            flex: 1, textAlign: 'center', padding: '4px 6px', fontSize: 10.5,
                            background: intens === f.key ? 'var(--coral)' : 'var(--gray-bg)',
                            color: intens === f.key ? 'white' : 'var(--text-muted)',
                          }}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.5, marginBottom: 16 }}>
            Indique l'intensité de chaque épisode de règles (facultatif).
            {ironLoss != null && ` D'après tes règles récentes, environ ${ironLoss} mg de fer perdus par cycle — pense aux aliments riches en fer autour de tes règles.`}
          </div>

          {/* Ajustement des calories (Palier 3, opt-in) */}
          <div className="section-title">Calories</div>
          <div className="card" style={{ marginBottom: 8, overflow: 'hidden' }}>
            <Row label="Adapter mes calories à ma phase lutéale">
              <ToggleSwitch
                checked={!!cfg.appliquer_delta_energie}
                onClick={() => onPatch({ appliquer_delta_energie: !cfg.appliquer_delta_energie })}
              />
            </Row>
            {cfg.appliquer_delta_energie && (
              <Row label="Calories ajoutées en phase lutéale">
                <Stepper
                  value={cfg.delta_energie_luteale_kcal ?? 120}
                  display={`+${cfg.delta_energie_luteale_kcal ?? 120} kcal`}
                  min={50} max={250} wide
                  onDec={() => onPatch({ delta_energie_luteale_kcal: Math.max(50, (cfg.delta_energie_luteale_kcal ?? 120) - 10) })}
                  onInc={() => onPatch({ delta_energie_luteale_kcal: Math.min(250, (cfg.delta_energie_luteale_kcal ?? 120) + 10) })}
                />
              </Row>
            )}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.5, marginBottom: 16 }}>
            Uniquement pendant la phase lutéale, ton objectif de calories du jour
            est relevé de ce montant (les macros ne changent pas). Base
            scientifique modeste : la dépense au repos monte d'environ 30 à
            120 kcal par jour, selon des études hétérogènes. Désactivé, rien ne bouge.
          </div>

          {/* Réglages fins */}
          <div className="section-title">Réglages</div>
          <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
            <Row label="Longueur de cycle automatique">
              <ToggleSwitch
                checked={cfg.auto_longueur_cycle !== false}
                onClick={() => onPatch({ auto_longueur_cycle: !(cfg.auto_longueur_cycle !== false) })}
              />
            </Row>
            {cfg.auto_longueur_cycle === false && (
              <Row label="Longueur de cycle">
                <Stepper
                  value={cfg.longueur_cycle ?? 28}
                  display={`${cfg.longueur_cycle ?? 28} j`}
                  min={21} max={40}
                  onDec={() => onPatch({ longueur_cycle: Math.max(21, (cfg.longueur_cycle ?? 28) - 1) })}
                  onInc={() => onPatch({ longueur_cycle: Math.min(40, (cfg.longueur_cycle ?? 28) + 1) })}
                />
              </Row>
            )}
            <Row label="Durée de la phase lutéale">
              <Stepper
                value={cfg.longueur_luteale ?? 14}
                display={`${cfg.longueur_luteale ?? 14} j`}
                min={10} max={16}
                onDec={() => onPatch({ longueur_luteale: Math.max(10, (cfg.longueur_luteale ?? 14) - 1) })}
                onInc={() => onPatch({ longueur_luteale: Math.min(16, (cfg.longueur_luteale ?? 14) + 1) })}
              />
            </Row>
            <Row label="Durée des règles (si un jour n'est pas encore marqué)">
              <Stepper
                value={cfg.longueur_regles ?? 5}
                display={`${cfg.longueur_regles ?? 5} j`}
                min={2} max={8}
                onDec={() => onPatch({ longueur_regles: Math.max(2, (cfg.longueur_regles ?? 5) - 1) })}
                onInc={() => onPatch({ longueur_regles: Math.min(8, (cfg.longueur_regles ?? 5) + 1) })}
              />
            </Row>
          </div>

          <div className="card" style={{ marginBottom: 16, overflow: 'hidden' }}>
            <Row label="Pastille sur la page du jour">
              <ToggleSwitch
                checked={cfg.afficher_badge_jour !== false}
                onClick={() => onPatch({ afficher_badge_jour: !(cfg.afficher_badge_jour !== false) })}
              />
            </Row>
            <Row label="Colorer le calendrier">
              <ToggleSwitch
                checked={cfg.afficher_sur_calendrier !== false}
                onClick={() => onPatch({ afficher_sur_calendrier: !(cfg.afficher_sur_calendrier !== false) })}
              />
            </Row>
            <Row label="Conseils d'aliments selon la phase">
              <ToggleSwitch
                checked={cfg.afficher_conseils_micro !== false}
                onClick={() => onPatch({ afficher_conseils_micro: !(cfg.afficher_conseils_micro !== false) })}
              />
            </Row>
          </div>

          <div style={{ display: 'flex', gap: 8, fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.55, marginBottom: 24 }}>
            <Info size={26} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              Ces repères sont indicatifs, pas un avis médical, et ne servent ni de
              contraception ni de suivi de fertilité. Les dates sont des estimations
              (± quelques jours). L'idée est d'<strong>ajouter</strong> un peu en phase
              lutéale, jamais de te restreindre le reste du temps. Aucune
              supplémentation (fer, vitamine D, B6…) ne se décide sans bilan sanguin.
            </span>
          </div>
        </>
      )}
    </SectionScreen>
  )
}

function PhaseSummary({ info, sousContraception, regularity }) {
  const phase = PHASES[info.phase] || PHASES.inconnue
  let line2 = null
  if (info.phase === 'inconnue') {
    line2 = info.reason === 'no-data'
      ? 'Marque au moins un jour de règles ci-dessous.'
      : info.overdueBy > 0
        ? `Prochaines règles estimées dépassées de ${info.overdueBy} j.`
        : 'En attente de tes prochaines règles.'
  } else if (sousContraception) {
    line2 = 'Suivi des règles seul (contraception hormonale).'
  } else {
    const win = formatPredictionWindow(info.nextStartFrom, info.nextStartTo)
    const fiab = { bonne: 'estimation fiable', moyenne: 'estimation approximative', faible: 'estimation peu fiable' }[info.fiabilite]
    line2 = `Prochaines règles ~ ${win} · ${fiab}`
  }

  return (
    <div className="card" style={{ padding: '12px 16px', marginBottom: 16, borderLeft: `3px solid ${phase.color}` }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>
        {phase.emoji} {phase.label}
        {info.phase !== 'inconnue' && (
          <span style={{ color: 'var(--text-hint)', fontWeight: 500 }}> · jour {info.jourCycle}</span>
        )}
      </div>
      {line2 && <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 3 }}>{line2}</div>}
      {phase.tagline && info.phase !== 'inconnue' && (
        <div style={{ fontSize: 11.5, color: 'var(--text-hint)', marginTop: 6, lineHeight: 1.5 }}>{phase.tagline}</div>
      )}
      {regularity
        ? (
          <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 6, lineHeight: 1.5 }}>
            Cycles : {regularity.avg} j en moyenne
            {regularity.min !== regularity.max && `, de ${regularity.min} à ${regularity.max} j`}
            {' '}sur {regularity.count} cycle{regularity.count > 1 ? 's' : ''}
            {regularity.regular != null && (regularity.regular ? ' · plutôt réguliers' : ' · assez irréguliers')}
            {info.observedPeriodLen != null && ` · règles ${info.observedPeriodLen} j`}
          </div>
        )
        : info.observedPeriodLen != null && (
          <div style={{ fontSize: 11, color: 'var(--text-hint)', marginTop: 6 }}>
            Durée des règles observée : {info.observedPeriodLen} j
          </div>
        )}
    </div>
  )
}
