import React, { useState, useMemo, useCallback } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Plus, Pill, CalendarClock, X, UtensilsCrossed } from 'lucide-react'
import CalendarMonthGrid from '../components/CalendarMonthGrid'
import CalendarWeekStrip from '../components/CalendarWeekStrip'
import DayRecapPanel from '../components/DayRecapPanel'
import PlanMealModal from '../components/PlanMealModal'
import PlannedSeriesModal from '../components/PlannedSeriesModal'
import WeekMenuBoard from '../components/WeekMenuBoard'
import { useJournalRange } from '../hooks/useJournalRange'
import { usePlannedMealsRange } from '../hooks/usePlannedMeals'
import { useExcludedDaysRange } from '../hooks/useExcludedDays'
import { useSettings } from '../hooks/useSettings'
import { useRequestTodayDate } from '../lib/TodayHeaderContext'
import { useCycle } from '../hooks/useCycle'
import { useSportRange } from '../hooks/useSport'
import { useSleepRange } from '../hooks/useSleep'
import { isShortNight } from '../lib/sleep'
import { computeTotals, getDayStatus, DAY_STATUS_TOLERANCE } from '../lib/nutrients'
import { phasesForRange } from '../lib/cycle'
import { isWaterEntry } from '../lib/water'
import { fmt } from '../lib/dates'

function startOfMonth(d) { return new Date(d.getFullYear(), d.getMonth(), 1) }
function endOfMonth(d) { return new Date(d.getFullYear(), d.getMonth() + 1, 0) }
function startOfWeek(d) {
  const r = new Date(d)
  const weekday = (r.getDay() + 6) % 7
  r.setDate(r.getDate() - weekday)
  return r
}
function endOfWeek(d) {
  const s = startOfWeek(d)
  const e = new Date(s)
  e.setDate(e.getDate() + 6)
  return e
}

// ─────────────────────────────────────────────────────────────────────────────
// CalendarPage — vue Mois/Semaine + récap du jour sélectionné en dessous.
// ─────────────────────────────────────────────────────────────────────────────
export default function CalendarPage() {
  const [view, setView] = useState('calendar') // 'calendar' | 'planner'
  const [zoom, setZoom] = useState('month')    // 'month' | 'week' (dans l'onglet Calendrier)
  const [anchorDate, setAnchorDate] = useState(new Date()) // mois ou semaine affiché
  const [selectedDate, setSelectedDate] = useState(new Date())
  const [planModal, setPlanModal] = useState(null) // 'repas' | 'complement' | null
  const [showSeries, setShowSeries] = useState(false)
  const [showPlanChoice, setShowPlanChoice] = useState(false)
  const { settings } = useSettings()
  const navigate = useNavigate()
  const { setRequestedDate } = useRequestTodayDate()

  // « Ouvrir cette journée » : mémorise la date puis bascule sur la page du
  // jour. Naviguer vers /today sans backgroundLocation démonte l'overlay
  // calendrier ; TodayPage lit `requestedDate` à son (re)montage.
  const openDayInToday = useCallback(() => {
    setRequestedDate(fmt(selectedDate))
    navigate('/today')
  }, [navigate, selectedDate, setRequestedDate])

  // Plage chargée = mois affiché élargi de quelques jours de padding (les
  // cases hors-mois visibles dans la grille), suffisant aussi pour la vue
  // semaine qui est toujours incluse dans cette plage.
  const rangeStart = useMemo(() => {
    const s = zoom === 'month' ? startOfMonth(anchorDate) : startOfWeek(anchorDate)
    const padded = new Date(s); padded.setDate(padded.getDate() - 7)
    return padded
  }, [anchorDate, zoom])
  const rangeEnd = useMemo(() => {
    const e = zoom === 'month' ? endOfMonth(anchorDate) : endOfWeek(anchorDate)
    const padded = new Date(e); padded.setDate(padded.getDate() + 7)
    return padded
  }, [anchorDate, zoom])

  const { byDate: journalByDate, refetch: refetchJournal } = useJournalRange(rangeStart, rangeEnd)
  const { byDate: planifiesByDate, refetch: refetchPlanifies } = usePlannedMealsRange(rangeStart, rangeEnd)
  const { excludedDates, refetch: refetchExcluded } = useExcludedDaysRange(rangeStart, rangeEnd)
  const { days: cycleDays } = useCycle()
  const { byDate: sportByDateRaw } = useSportRange(rangeStart, rangeEnd)
  const { nights: sleepNights } = useSleepRange(fmt(rangeStart), fmt(rangeEnd))

  const cycleByDate = useMemo(() => {
    const cfg = settings.cycle
    if (!cfg?.enabled || cfg.afficher_sur_calendrier === false || cycleDays.length === 0) return undefined
    return phasesForRange(fmt(rangeStart), fmt(rangeEnd), cycleDays, cfg)
  }, [settings.cycle, cycleDays, rangeStart, rangeEnd])

  const sportByDate = useMemo(() => {
    const cfg = settings.sport
    if (!cfg?.enabled || cfg.afficher_calendrier === false) return undefined
    return sportByDateRaw
  }, [settings.sport, sportByDateRaw])

  // Nuits courtes (≥ 1 h sous l'objectif), au jour du réveil — option
  // Profil › Sommeil › « Nuits courtes sur le calendrier ».
  const shortNightDates = useMemo(() => {
    const cfg = settings.sommeil
    if (!cfg?.afficher_calendrier) return undefined
    const obj = Number(cfg.objectif_min) || 480
    return new Set(sleepNights.filter(n => isShortNight(n, obj)).map(n => n.date))
  }, [settings.sommeil, sleepNights])

  // Un jour ne se colore (vert / corail) que s'il contient de vrais aliments :
  // l'eau seule (ou rien) reste neutre, sinon une journée où seule l'eau est
  // notée ressortait en corail « pas assez ».
  const dayStatusByDate = useMemo(() => {
    const today = fmt(new Date())
    const kcalFloor = (Number(settings.goal_kcal) || 0) * (1 - DAY_STATUS_TOLERANCE)
    const result = {}
    for (const dateStr of Object.keys(journalByDate)) {
      const foodEntries = journalByDate[dateStr].filter(e => !isWaterEntry(e))
      if (foodEntries.length === 0) continue
      const totals = computeTotals(foodEntries)
      // Journée en cours, encore sous l'objectif : pas finie, donc pas « ratée ».
      if (dateStr === today && totals.kcal < kcalFloor) continue
      result[dateStr] = getDayStatus(totals, settings, true)
    }
    return result
  }, [journalByDate, settings])

  const hasPlannedByDate = useMemo(() => {
    const todayStr = fmt(new Date())
    const result = {}
    for (const dateStr of Object.keys(planifiesByDate)) {
      if (planifiesByDate[dateStr].some(r => !r.mange)) {
        result[dateStr] = dateStr < todayStr ? 'missed' : 'planned'
      }
    }
    return result
  }, [planifiesByDate])

  const refetchAll = useCallback(() => { refetchJournal(); refetchPlanifies(); refetchExcluded() }, [refetchJournal, refetchPlanifies, refetchExcluded])

  const changeMonth = (dir) => {
    setAnchorDate(d => new Date(d.getFullYear(), d.getMonth() + dir, 1))
  }
  const changeWeek = (dir) => {
    setAnchorDate(d => { const n = new Date(d); n.setDate(n.getDate() + dir * 7); return n })
  }
  const goToday = useCallback(() => {
    const now = new Date()
    setAnchorDate(now)
    setSelectedDate(now)
  }, [])

  // Le bouton « ↩ Aujourd'hui » n'apparaît que quand le mois / la semaine
  // affiché n'est pas celui du jour.
  const isCurrentPeriod = useMemo(() => {
    const now = new Date()
    if (zoom === 'month') {
      return anchorDate.getFullYear() === now.getFullYear() && anchorDate.getMonth() === now.getMonth()
    }
    return fmt(startOfWeek(anchorDate)) === fmt(startOfWeek(now))
  }, [anchorDate, zoom])

  return (
    <div className="page-content">
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginBottom: 12 }}>
        {view === 'planner' ? 'Compose tes menus de la semaine' : 'Ta régularité et tes repas prévus'}
      </div>
      <div style={{ display: 'flex', background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: 3, gap: 2, marginBottom: view === 'calendar' ? 10 : 18 }}>
        {[
          { key: 'calendar', label: 'Calendrier', icon: <CalendarDays size={14} /> },
          { key: 'planner', label: 'Menus', icon: <UtensilsCrossed size={14} /> },
        ].map(t => (
          <button
            key={t.key}
            onClick={() => setView(t.key)}
            style={{
              flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              padding: '8px 6px', borderRadius: 8, fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
              background: view === t.key ? 'var(--white)' : 'transparent',
              color: view === t.key ? 'var(--text)' : 'var(--text-muted)',
              boxShadow: view === t.key ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
              transition: 'all .15s',
            }}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {view === 'calendar' && (
        <div style={{ display: 'flex', gap: 4, marginBottom: 12 }}>
          {[
            { key: 'month', label: 'Mois' },
            { key: 'week', label: 'Semaine' },
          ].map(z => (
            <button
              key={z.key}
              onClick={() => setZoom(z.key)}
              style={{
                padding: '5px 12px', borderRadius: 999, fontSize: 12, fontWeight: 700, fontFamily: 'var(--font)',
                border: `1px solid ${zoom === z.key ? 'var(--green)' : 'var(--border)'}`,
                background: zoom === z.key ? 'var(--green-light)' : 'transparent',
                color: zoom === z.key ? 'var(--green-dark)' : 'var(--text-muted)',
              }}
            >
              {z.label}
            </button>
          ))}
        </div>
      )}

      {view === 'planner' ? (
        <WeekMenuBoard
          anchorDate={anchorDate}
          plannedByDate={planifiesByDate}
          settings={settings}
          onChangeWeek={changeWeek}
          onGoToday={isCurrentPeriod ? undefined : goToday}
          onRefetch={refetchAll}
        />
      ) : zoom === 'month' ? (
        <CalendarMonthGrid
          monthDate={anchorDate}
          onChangeMonth={changeMonth}
          onGoToday={isCurrentPeriod ? undefined : goToday}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          dayStatusByDate={dayStatusByDate}
          hasPlannedByDate={hasPlannedByDate}
          excludedDates={excludedDates}
          cycleByDate={cycleByDate}
          sportByDate={sportByDate}
          shortNightDates={shortNightDates}
          legend
        />
      ) : (
        <CalendarWeekStrip
          weekDate={anchorDate}
          onChangeWeek={changeWeek}
          onGoToday={isCurrentPeriod ? undefined : goToday}
          selectedDate={selectedDate}
          onSelectDate={setSelectedDate}
          dayStatusByDate={dayStatusByDate}
          hasPlannedByDate={hasPlannedByDate}
          excludedDates={excludedDates}
          cycleByDate={cycleByDate}
          sportByDate={sportByDate}
          shortNightDates={shortNightDates}
          legend
        />
      )}

      {/* Planifier + récap du jour : masqués en vue « Menus » (le plateau a
          son propre "+" par case et n'a pas de jour sélectionné). */}
      {view === 'calendar' && (
      <>
      {/* Planifier : action secondaire, démotée sous le calendrier (consulter
          d'abord). « Planifier… » déplie le choix repas / complément. */}
      <div style={{ margin: '6px 0 18px' }}>
        {showPlanChoice ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              onClick={() => { setPlanModal('repas'); setShowPlanChoice(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                background: 'var(--green-light)', color: 'var(--green-dark)',
                border: 'none', borderRadius: 999, padding: '7px 12px',
                fontSize: 12, fontWeight: 700, fontFamily: 'var(--font)',
              }}
            >
              <Plus size={13} /> Un repas
            </button>
            <button
              onClick={() => { setPlanModal('complement'); setShowPlanChoice(false) }}
              style={{
                display: 'flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
                background: 'var(--purple-light)', color: 'var(--purple)',
                border: 'none', borderRadius: 999, padding: '7px 12px',
                fontSize: 12, fontWeight: 700, fontFamily: 'var(--font)',
              }}
            >
              <Pill size={13} /> Un complément
            </button>
            <button
              onClick={() => setShowPlanChoice(false)}
              aria-label="Annuler"
              className="btn-icon"
              style={{ color: 'var(--text-hint)', flexShrink: 0, marginLeft: 'auto' }}
            >
              <X size={16} />
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <button
              onClick={() => setShowPlanChoice(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: 'var(--gray-bg)', color: 'var(--text-muted)',
                border: 'none', borderRadius: 10, padding: '9px 14px',
                fontSize: 12.5, fontWeight: 700, fontFamily: 'var(--font)',
              }}
            >
              <Plus size={14} /> Planifier…
            </button>
            <button
              onClick={() => setShowSeries(true)}
              style={{
                display: 'flex', alignItems: 'center', gap: 6,
                background: 'none', border: 'none', color: 'var(--text-hint)',
                fontSize: 12, fontWeight: 700, fontFamily: 'var(--font)', flexShrink: 0,
              }}
            >
              <CalendarClock size={15} /> Mes programmations
            </button>
          </div>
        )}
      </div>

      <DayRecapPanel
        date={selectedDate}
        onPlannedChange={refetchAll}
        onExcludedChange={refetchExcluded}
        onOpenDay={openDayInToday}
      />
      </>
      )}

      {planModal && (
        <PlanMealModal
          kind={planModal}
          defaultDate={selectedDate}
          onClose={() => setPlanModal(null)}
          onPlanned={refetchAll}
        />
      )}

      {showSeries && (
        <PlannedSeriesModal
          onClose={() => setShowSeries(false)}
          onChange={refetchAll}
        />
      )}
    </div>
  )
}
