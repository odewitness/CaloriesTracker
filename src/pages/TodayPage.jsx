import React, { useState, useMemo, useRef, useCallback, useEffect, useLayoutEffect } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import TodayOverviewCard from '../components/TodayOverviewCard'
import NutrientPanel from '../components/NutrientPanel'
import MealSection from '../components/MealSection'
import AddFoodModal from '../components/AddFoodModal'
import AddFromMealModal from '../components/AddFromMealModal'
import ImportFromDayModal from '../components/ImportFromDayModal'
import EditMealTemplatePage from '../components/EditMealTemplatePage'
import FoodDetailModal from '../components/FoodDetailModal'
import EditSupplementModal from '../components/EditSupplementModal'
import SupplementSection, { SUPPLEMENT_MEAL } from '../components/SupplementSection'
import WaterSection from '../components/WaterSection'
import AddWaterSheet from '../components/AddWaterSheet'
import SportSection from '../components/SportSection'
import SportEntrySheet from '../components/SportEntrySheet'
import StoolSection from '../components/StoolSection'
import SleepSection from '../components/SleepSection'
import SleepEntrySheet from '../components/SleepEntrySheet'
import FodmapDayCard from '../components/FodmapDayCard'
import SnackCard, { useSnackState } from '../components/SnackCard'
import InflammationDayCard from '../components/InflammationDayCard'
import { useInflammationContext } from '../hooks/useInflammation'
import { evaluateDayInflammation } from '../lib/inflammation'
import GlycemicDayCard from '../components/GlycemicDayCard'
import { evaluateDayGl } from '../lib/glycemic'
import { useGlycemicContext } from '../hooks/useGlycemic'
import StoolEntrySheet from '../components/StoolEntrySheet'
import StepsSheet from '../components/StepsSheet'
import SportEnergySheet from '../components/SportEnergySheet'
import ShareSportModal from '../components/ShareSportModal'
import RecipeDetailWrapper from '../components/RecipeDetailWrapper'
import MealTemplateDetailWrapper from '../components/MealTemplateDetailWrapper'
import ShareJournalModal from '../components/ShareJournalModal'
import TodayGapsSection from '../components/TodayGapsSection'
import DayShortcutsBar from '../components/DayShortcutsBar'
import ShareImageModal from '../components/ShareImageModal'
import GoalAdjustBanner from '../components/GoalAdjustBanner'
import CyclePhaseBadge from '../components/CyclePhaseBadge'
import PlanMealModal from '../components/PlanMealModal'
import { useJournal } from '../hooks/useJournal'
import { useExcludedDay } from '../hooks/useExcludedDays'
import { useCollationDay } from '../hooks/useCollationDay'
import { useSport } from '../hooks/useSport'
import { useSleep } from '../hooks/useSleep'
import { useSleepInsights } from '../hooks/useSleepInsights'
import { useSelles, useLieuxSelles, useSymptomesDigestifs } from '../hooks/useSelles'
import { useDayFodmap } from '../hooks/useFodmapProfile'
import { STOOL_TRACKER_USER_ID } from '../lib/featureFlags'
import { isWaterEntry, buildWaterEntry, pickDefaultBeverage } from '../lib/water'
import { saveMealTemplate } from '../hooks/useMealTemplates'
import { TodayDataProvider, useTodayData } from '../lib/TodayDataContext'
import { useAuth } from '../lib/AuthContext'
import { useToast } from '../lib/toast'
import { useConfirm } from '../lib/confirm'
import { getLastWriteAt } from '../lib/connection'
import { usePlannedMealsForDate, deletePlannedMeal, deletePlannedMealSeries, markAsEaten } from '../hooks/usePlannedMeals'
import { computeMealTargets, computeTotals, computeCalorieNeeds, MEALS_ORDER as MEALS } from '../lib/nutrients'
import { getNutrientGaps, getGapAmount } from '../lib/ciqualExplorer'
import { cycleAdjustedSettings, phaseForDate, microFocusForPhase } from '../lib/cycle'
import { sportAdjustedSettings, dayActivityKcal, dayEnergyBalance, weekStart, sportTypeLabel, formatDuree } from '../lib/sport'
import { normalizeTodaySectionsOrder } from '../lib/todaySections'
import { usualTimes, isShortVsHabit, bedtimeAdvice } from '../lib/sleep'
import { fmt, dateLabel } from '../lib/dates'
import { hapticTap, hapticRemove, hapticNav, hapticSuccess } from '../lib/haptics'
import { useSetTodayHeaderInfo, useTodayShortcuts, useRequestTodayDate } from '../lib/TodayHeaderContext'

function dateOffset(base, days) {
  const d = new Date(base)
  d.setDate(d.getDate() + days)
  return d
}

// 'YYYY-MM-DD' → Date locale (midi, pour éviter tout souci de fuseau).
function parseYmdLocal(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

// Repas par défaut selon l'heure — sert au raccourci d'app "Ajouter un
// aliment" (appui long sur l'icône), qui n'a pas de "+" d'origine à partir
// duquel déduire le repas visé.
function mealForCurrentHour() {
  const h = new Date().getHours()
  if (h < 10) return 'Petit-déjeuner'
  if (h < 15) return 'Déjeuner'
  if (h < 19) return 'Collation'
  return 'Dîner'
}

// ── Contenu d'un slot jour ─────────────────────────────────────────────────
// Clé = la date (voir TodayPage) : en changeant de jour, les slots voisins déjà
// chargés sont gardés tels quels, seul le nouveau jour au bout est créé.
const REVALIDATE_AFTER_MS = 60_000

const DaySlot = React.memo(function DaySlot({ date, active, onOpenModal, onOpenDetail, onOpenSource, onNavigate, focusParam, onFocusHandled }) {
  const toast = useToast()
  const confirm = useConfirm()
  const { user } = useAuth()
  const dateStr = fmt(date)
  const isToday = dateStr === fmt(new Date())
  const { entries, loading, addEntry, deleteEntry, updateEntry, refetch: refetchJournal } = useJournal(dateStr)
  const { excluded, toggle: toggleExcluded } = useExcludedDay(dateStr)
  const { override: collationOverride, setOverride: setCollationOverride } = useCollationDay(dateStr)
  const { activites: sportActivites, week: sportWeek, pasJour, setPas, add: addSport, update: updateSport, remove: removeSport, refetch: refetchSport } = useSport(dateStr)
  const isStoolTracker = user?.id === STOOL_TRACKER_USER_ID
  const { entries: stoolEntries, add: addStool, update: updateStool, remove: removeStool } = useSelles(dateStr)
  const { lieux: stoolLieux, ensureLieu: ensureStoolLieu } = useLieuxSelles()
  const { entries: symptomEntries, add: addSymptom, update: updateSymptom, remove: removeSymptom } = useSymptomesDigestifs(dateStr)
  const { repas: repasPlanifies, refetch: refetchPlanifies } = usePlannedMealsForDate(dateStr)
  // Nuit rattachée à la date du réveil : la carte du jour D montre la nuit
  // qui s'est terminée le matin de D (voir src/lib/sleep.js).
  const { night: sleepNight, nights: sleepNights, save: saveSleep, update: updateSleep, remove: removeSleep, refetch: refetchSleep } = useSleep(dateStr)
  const sleepUsual = useMemo(() => usualTimes(sleepNights, dateStr), [sleepNights, dateStr])
  const isFutureDay = dateStr > fmt(new Date())

  // Un jour voisin chargé d'avance peut dater : s'il y a eu un enregistrement
  // depuis (repas planifié pour demain, séance comptée dans la semaine…), on le
  // relit quand il devient le jour affiché, sans vider l'écran.
  const loadedAtRef = useRef(Date.now())
  const wasActiveRef = useRef(active)
  useEffect(() => {
    const becameActive = active && !wasActiveRef.current
    wasActiveRef.current = active
    if (!becameActive) return
    const loadedAt = loadedAtRef.current
    if (getLastWriteAt() < loadedAt && Date.now() - loadedAt < REVALIDATE_AFTER_MS) return
    loadedAtRef.current = Date.now()
    refetchJournal()
    refetchPlanifies()
    refetchSport()
    refetchSleep()
  }, [active, refetchJournal, refetchPlanifies, refetchSport, refetchSleep])

  // Données non datées, montées une seule fois pour les 3 slots (voir
  // TodayDataContext). Destructuration identique à l'ancien appel direct des
  // hooks — seul l'endroit de l'appel change.
  const { cycle, measurements, profile: profileQuery, favorites: favoritesQuery, settings: settingsQuery, ciqual, feed, waterStreak, goalAdjust } = useTodayData()
  const { days: cycleDays, intensiteByDate, symptomesByDate, toggleDay: toggleCycleDay, setDaysIntensite, setDaysSymptomes } = cycle
  const { entries: measurementEntries } = measurements
  const { profile } = profileQuery
  const { favorites } = favoritesQuery
  const { settings, update: updateSettings } = settingsQuery
  const { foods: ciqualFoods } = ciqual
  const { shareJournal, shareSport } = feed
  const [shareTarget, setShareTarget] = useState(null) // { meal: string|null, entries: [...] } | null
  const [shareSportTarget, setShareSportTarget] = useState(null) // { payload, title, subtitle } | null
  const [templateAddMeal, setTemplateAddMeal] = useState(null)    // nom du repas | null — ajout d'un repas type à ce repas
  const [templateCreateMeal, setTemplateCreateMeal] = useState(null) // nom du repas | null — création d'un repas type depuis ce repas
  const [copyFromDayMeal, setCopyFromDayMeal] = useState(null)    // nom du repas | null — copie depuis un autre jour vers ce repas
  const [waterSheetOpen, setWaterSheetOpen] = useState(false)
  const [sportSheet, setSportSheet] = useState(null) // { initial: activite|null } | null
  const [stoolSheet, setStoolSheet] = useState(null) // { initial: passage|null } | null
  const [pasSheet, setPasSheet] = useState(false)
  const [sleepSheet, setSleepSheet] = useState(null) // { prefill } | null
  const [energyInfoOpen, setEnergyInfoOpen] = useState(false)
  const [planMealOpen, setPlanMealOpen] = useState(false)
  const [shareImageOpen, setShareImageOpen] = useState(false)
  const { open: shortcutsOpen } = useTodayShortcuts()

  // ── Sommeil : conseils du jour (Paliers 5-6) ─────────────────────────────
  // Après une nuit courte (vs l'habitude du même type de jour), sur le slot
  // aujourd'hui : croisements chargés à la demande, MÊME calcul que l'onglet
  // Sommeil de l'Historique (useSleepInsights → computeSleepInsights).
  const sleepObjectif = Number(settings.sommeil?.objectif_min) || 480
  const sleepTipsOn = isToday && settings.sommeil?.conseils_jour !== false
  const shortNightToday = sleepTipsOn && isShortVsHabit(sleepNight, sleepUsual?.duree_min)
  const { insights: sleepInsights } = useSleepInsights(dateStr, { enabled: shortNightToday, settings, cycleDays })
  const sleepTip = shortNightToday
    ? {
        kcal: sleepInsights?.outcomes.find(o => o.key === 'kcal')?.byDuration || null,
        collation: sleepInsights?.outcomes.find(o => o.key === 'collation')?.byDuration || null,
      }
    : null
  const sleepBedtime = sleepTipsOn && new Date().getHours() >= 19
    ? bedtimeAdvice(sleepNights, dateStr, sleepObjectif)
    : null

  const waterEntries = useMemo(() => entries.filter(isWaterEntry), [entries])
  const waterCfg = settings.water
  const defaultBeverage = useMemo(
    () => pickDefaultBeverage(ciqualFoods, waterCfg?.default_food_ref_id),
    [ciqualFoods, waterCfg?.default_food_ref_id]
  )

  const handleWaterQuickAdd = async (ml) => {
    if (!defaultBeverage) { toast('Boissons en cours de chargement…'); return }
    const { error } = await addEntry(buildWaterEntry(defaultBeverage, ml))
    if (error) toast("Erreur lors de l'ajout")
    else hapticTap()
  }
  const handleWaterUndo = async () => {
    const last = waterEntries[waterEntries.length - 1]
    if (!last) return
    const { error } = await deleteEntry(last.id)
    if (error) toast('Erreur, rien n’a été supprimé')
  }
  // Franchissement de l'objectif d'eau du jour (transition détectée par
  // WaterSection, déclenché une seule fois). Réservé au slot "aujourd'hui".
  const handleWaterGoalReached = useCallback(() => {
    hapticSuccess()
    toast('💧 Objectif d’eau atteint, bravo !')
  }, [toast])
  const handleUpdateWater = (patch) => updateSettings({ water: { ...waterCfg, ...patch } })

  // Poids courant (dernier relevé de mensurations) — sert à l'estimation des
  // calories d'une séance. Approximatif : si aucun relevé, l'estimation reste
  // vide et éditable à la main.
  const latestWeight = useMemo(
    () => measurementEntries.find(e => e.poids_kg != null)?.poids_kg,
    [measurementEntries],
  )

  // Dépense d'entretien estimée (TDEE) — pour le bilan énergétique en lecture
  // seule du bloc Activité (Palier 6). null si le profil est incomplet.
  const maintenanceKcal = useMemo(() => {
    const n = computeCalorieNeeds({
      sexe: profile?.sexe, age: profile?.age, tailleCm: profile?.taille_cm,
      poidsKg: latestWeight ?? profile?.poids_kg, activityKey: profile?.niveau_activite,
    })
    return n?.tdee ?? null
  }, [profile, latestWeight])

  const handleSaveSport = async (payload) => {
    if (sportSheet?.initial) {
      const { error } = await updateSport(sportSheet.initial.id, payload)
      if (!error) toast('✓ Séance modifiée !'); else toast('Erreur')
    } else {
      const { error } = await addSport(payload)
      if (!error) toast('✓ Séance ajoutée !'); else toast("Erreur lors de l'ajout")
    }
    setSportSheet(null)
  }
  const handleDeleteSport = async (id) => {
    if (!await confirm({ title: 'Supprimer cette séance ?' })) return
    const { error } = await removeSport(id)
    toast(error ? 'Erreur, rien n’a été supprimé' : 'Supprimé')
    setSportSheet(null)
  }

  const handleSaveStool = async (payload) => {
    if (payload.lieu) await ensureStoolLieu(payload.lieu)
    if (stoolSheet?.initial) {
      const { error } = await updateStool(stoolSheet.initial.id, payload)
      if (!error) toast('✓ Passage modifié !'); else toast('Erreur')
    } else {
      const { error } = await addStool(payload)
      if (!error) toast('✓ Passage ajouté !'); else toast("Erreur lors de l'ajout")
    }
    setStoolSheet(null)
  }
  const handleDeleteStool = async (id) => {
    if (!await confirm({ title: 'Supprimer ce passage ?' })) return
    const { error } = await removeStool(id)
    toast(error ? 'Erreur, rien n’a été supprimé' : 'Supprimé')
    setStoolSheet(null)
  }
  // Symptômes sans passage (chantier FODMAP, Palier 4) — même feuille que les
  // passages, table `symptomes_digestifs`.
  const handleSaveSymptom = async (payload) => {
    if (stoolSheet?.initial) {
      const { error } = await updateSymptom(stoolSheet.initial.id, payload)
      if (!error) toast('✓ Symptôme modifié !'); else toast('Erreur')
    } else {
      const { error } = await addSymptom(payload)
      if (!error) toast('✓ Symptôme noté !'); else toast("Erreur lors de l'ajout")
    }
    setStoolSheet(null)
  }
  const handleDeleteSymptom = async (id) => {
    if (!await confirm({ title: 'Supprimer ce symptôme ?' })) return
    const { error } = await removeSymptom(id)
    toast(error ? 'Erreur, rien n’a été supprimé' : 'Supprimé')
    setStoolSheet(null)
  }
  // ── Sommeil ─────────────────────────────────────────────────────────────
  const handleQuickSleep = async () => {
    if (!sleepUsual) return
    const { error } = await saveSleep({
      heure_endormissement: sleepUsual.heure_endormissement,
      heure_reveil: sleepUsual.heure_reveil,
      duree_min: sleepUsual.duree_min,
      reveil_naturel: sleepUsual.reveil_naturel,
    })
    if (error) toast('Erreur')
    else { hapticTap(); toast('✓ Nuit notée !') }
  }
  const handleSetSleepQualite = async (qualite) => {
    const { error } = await updateSleep({ qualite })
    if (error) toast('Erreur')
    else hapticTap()
  }
  const handleSaveSleep = async (payload) => {
    const { error } = await saveSleep(payload)
    if (error) toast('Erreur')
    else toast(sleepNight ? '✓ Nuit modifiée !' : '✓ Nuit notée !')
    setSleepSheet(null)
  }
  const handleDeleteSleep = async () => {
    if (!await confirm({ title: 'Supprimer cette nuit ?' })) return
    const { error } = await removeSleep()
    toast(error ? 'Erreur, rien n’a été supprimé' : 'Supprimé')
    setSleepSheet(null)
  }

  const handleShareSeance = (a) => {
    setSportSheet(null)
    setShareSportTarget({
      title: 'Partager cette séance',
      subtitle: `${sportTypeLabel(a.type)} · ${formatDuree(a.duree_min)}${a.energie_kcal != null ? ` · ≈ ${Math.round(a.energie_kcal)} kcal` : ''}`,
      payload: {
        kind: 'seance', date: a.date, type: a.type,
        duree_min: a.duree_min, distance_km: a.distance_km ?? null,
        intensite: a.intensite ?? null, energie_kcal: a.energie_kcal ?? null,
      },
    })
  }
  const handleShareWeek = () => {
    setShareSportTarget({
      title: 'Partager ma semaine',
      subtitle: `${formatDuree(sportWeek?.minutes || 0)} · ${sportWeek?.seances || 0} séance${(sportWeek?.seances || 0) > 1 ? 's' : ''} cette semaine`,
      payload: {
        kind: 'semaine', semaine_debut: weekStart(dateStr),
        total_min: Math.round(sportWeek?.minutes || 0),
        nb_seances: sportWeek?.seances || 0,
        total_kcal: Math.round(sportWeek?.kcal || 0) || null,
      },
    })
  }
  const confirmShareSport = async (message) => {
    const { error } = await shareSport({ ...shareSportTarget.payload, message })
    if (!error) toast('✓ Partagé avec tes amies !')
    else toast('Erreur lors du partage')
    setShareSportTarget(null)
  }

  const nonMangesPlanifies = useMemo(() => repasPlanifies.filter(r => !r.mange), [repasPlanifies])

  const totals = useMemo(() => computeTotals(entries), [entries])
  // Charge en FODMAP par repas (chantier FODMAP, Palier 2) — calculée
  // seulement si l'utilisatrice a activé l'affichage (Profil > FODMAP).
  const fodmapEnabled = !!settings.fodmap?.enabled
  const { meals: fodmapMeals } = useDayFodmap(entries, MEALS, fodmapEnabled)
  // Charge glycémique par repas et du jour (chantier « Index et charge
  // glycémiques », Paliers 2 et 3) : IG de glycemicData.js, des fiches perso
  // ou du nom ; recettes comptées par leurs ingrédients (useGlycemicContext).
  const glycemicEnabled = !!settings.glycemie?.enabled
  const { ctx: glycemicCtx } = useGlycemicContext(entries, glycemicEnabled)
  // Repas prévus : contexte à part, pour ne pas retarder celui du journal.
  const plannedFoods = useMemo(() => nonMangesPlanifies.flatMap(r => r.items || []), [nonMangesPlanifies])
  const { ctx: plannedCtx, loading: loadingPlannedCtx } = useGlycemicContext(plannedFoods, glycemicEnabled)
  const glycemic = useMemo(
    () => (glycemicEnabled ? evaluateDayGl(entries, MEALS, glycemicCtx) : null),
    [glycemicEnabled, entries, glycemicCtx],
  )
  // Score anti-inflammatoire par repas et du jour (Profil > Score
  // anti-inflammatoire, docs/score-anti-inflammatoire.md).
  const inflammationEnabled = !!settings.inflammation?.enabled
  const { ctx: inflammationCtx } = useInflammationContext(entries, inflammationEnabled)
  const { ctx: plannedInflammationCtx, loading: loadingPlannedInflammation } = useInflammationContext(plannedFoods, inflammationEnabled)
  const inflammation = useMemo(
    () => (inflammationEnabled ? evaluateDayInflammation(entries, MEALS, inflammationCtx) : null),
    [inflammationEnabled, entries, inflammationCtx],
  )

  // Énergie d'activité du jour, DÉDOUBLONNÉE (Palier 10) : pas + séances, en
  // écartant les séances marquées « déjà dans mes pas » quand un total de pas
  // est saisi. Consommée par le bilan (Palier 6) et « manger selon l'effort ».
  const dayActivity = useMemo(
    () => dayActivityKcal(sportActivites, pasJour, {
      poidsKg: latestWeight,
      seuil: settings.sport?.pas_seuil_baseline,
    }),
    [sportActivites, pasJour, latestWeight, settings.sport?.pas_seuil_baseline],
  )
  const sportKcalToday = dayActivity.total

  // Objectifs du jour éventuellement ajustés — cycle (delta lutéal, opt-in) PUIS
  // sport (« manger selon l'effort », opt-in : base sédentaire + crédit des
  // séances du jour). Chaînés : le sport travaille sur l'objectif déjà ajusté
  // par le cycle. Chacun renvoie `settings` inchangé si son option est off.
  // N'affecte QUE la page du jour ; `settings` brut reste la source pour
  // water / réglages, et HistoryPage / calendrier gardent l'objectif à plat.
  const daySettings = useMemo(
    () => {
      const base = sportAdjustedSettings(
        cycleAdjustedSettings(settings, cycleDays, dateStr),
        { profile, weightKg: latestWeight, activityKcalToday: sportKcalToday },
      )
      // Surcharge « par jour » de la Collation (interrupteur de sa carte) : null
      // = on garde le défaut global settings.meal_enabled.Collation.
      if (collationOverride == null) return base
      return { ...base, meal_enabled: { ...base.meal_enabled, Collation: collationOverride } }
    },
    [settings, cycleDays, dateStr, profile, latestWeight, sportKcalToday, collationOverride],
  )
  const cycleKcalDelta = daySettings._cycleKcalDelta || 0
  const sportKcalAdjust = daySettings._sportKcalAdjust || 0

  // Ligne « bilan d'énergie » sous l'anneau de calories (déplacée depuis la
  // carte Activité pour l'alléger). Résumé d'une ligne ici ; détail chiffré +
  // garde-fous (§8 docs/suivi-sport.md) derrière un tap → SportEnergySheet.
  const sportEnergyMode = settings.sport?.enabled ? (settings.sport?.mode_energie || 'aucun') : 'aucun'
  const energyBilan = sportEnergyMode === 'bilan'
    ? dayEnergyBalance({ consumedKcal: totals.kcal, maintenanceKcal, sportKcal: dayActivity.total })
    : null
  const energyFooter = useMemo(() => {
    if (sportEnergyMode === 'aucun') return null
    const k = (n) => Math.round(n).toLocaleString('fr-FR')
    let label
    if (sportEnergyMode === 'manger_selon_effort') {
      if (daySettings._sportBaseGoal != null) {
        // base habituelle (sans sport ni cycle) + supplément sport + supplément
        // cycle = objectif du jour. `_sportBaseGoal` intègre déjà le delta cycle.
        const habitualBase = daySettings._sportBaseGoal - cycleKcalDelta
        const sportPart = daySettings._sportCredit || 0
        label = (
          <>
            <span style={{ color: 'var(--text-hint)' }}>{k(habitualBase)} base</span>
            {' + '}
            <span style={{ color: 'var(--green)' }}>{k(sportPart)} sport</span>
            {cycleKcalDelta !== 0 && (
              <>
                {cycleKcalDelta > 0 ? ' + ' : ' − '}
                <span style={{ color: 'var(--purple)' }}>{k(Math.abs(cycleKcalDelta))} cycle</span>
              </>
            )}
            {' = '}
            <strong>{k(daySettings.goal_kcal)} kcal</strong>
          </>
        )
      } else {
        label = <span style={{ color: 'var(--text-hint)' }}>Objectif habituel — complète Profil&nbsp;› Sport</span>
      }
    } else if (energyBilan) {
      const surplus = energyBilan.bilan > 0
      label = (
        <>Bilan du jour ≈{' '}
          <strong style={{ color: surplus ? 'var(--amber)' : 'var(--green)' }}>
            {surplus ? 'surplus' : 'déficit'} {Math.abs(energyBilan.bilan)} kcal
          </strong>
        </>
      )
    } else if (dayActivity.total > 0) {
      label = <>Dépense d'activité ≈ <strong>{k(dayActivity.total)} kcal</strong></>
    } else {
      label = <span style={{ color: 'var(--text-hint)' }}>Complète ton profil pour le bilan du jour</span>
    }
    return (
      <button
        onClick={() => setEnergyInfoOpen(true)}
        style={{
          display: 'flex', alignItems: 'center', gap: 8, width: '100%',
          textAlign: 'left', fontFamily: 'var(--font)', fontSize: 12, color: 'var(--text-muted)',
        }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>{label}</span>
        <ChevronRight size={14} color="var(--text-hint)" style={{ flexShrink: 0 }} />
      </button>
    )
  }, [sportEnergyMode, energyBilan, daySettings._sportBaseGoal, daySettings._sportCredit, daySettings.goal_kcal, cycleKcalDelta, dayActivity.total])

  const cyclePhase = useMemo(() => (
    settings.cycle?.enabled && cycleDays.length ? phaseForDate(dateStr, cycleDays, settings.cycle) : null
  ), [settings.cycle, cycleDays, dateStr])
  const microFocusKeys = useMemo(
    () => microFocusForPhase(cyclePhase, settings.cycle).map(f => f.key),
    [cyclePhase, settings.cycle],
  )

  const mealTargets = useMemo(() => computeMealTargets(daySettings), [daySettings])

  // Manques nutritionnels du jour (voir ciqualExplorer.js, même logique que
  // la bande "À combler aujourd'hui" de l'Explorer) — calculés pour tout
  // slot (pas seulement "aujourd'hui") car ils servent aussi au grammage
  // "comble le manque" du FoodPicker quand on ajoute un aliment à CE jour,
  // qu'il s'agisse d'hier, demain ou aujourd'hui.
  // Chaque manque porte son grammage absolu (voir getGapAmount) : la section
  // "À combler aujourd'hui" s'en sert pour afficher le % de manque couvert
  // par une suggestion, y compris quand la pastille choisie n'est pas dans
  // les 10 premières (feuille "…").
  const allGaps = useMemo(() => (
    getNutrientGaps(totals, daySettings, Infinity)
      .map(g => ({ ...g, missing: getGapAmount(totals, daySettings, g.field) }))
  ), [totals, daySettings])
  const gaps    = useMemo(() => allGaps.slice(0, 3), [allGaps])

  // Les 10 manques les plus urgents — sert au moteur de suggestion de
  // TodayGapsSection ET au Food Picker (voir FoodRow), qui cherchent tous
  // deux pour chaque aliment CELUI de ces 10 manques qu'il comble le plus
  // efficacement (pas forcément le n°1 : un aliment peut être médiocre sur le
  // manque le plus urgent mais excellent sur le 4e).
  const top10Gaps = useMemo(() => (
    allGaps.slice(0, 10).map(g => ({ field: g.field, missing: g.missing }))
  ), [allGaps])

  // Calories restantes du jour — sert à TodayGapsSection pour privilégier des
  // suggestions qui tiennent dans le budget plutôt que n'importe quel aliment
  // qui comble le manque au prix d'un dépassement.
  const remainingKcal = daySettings.goal_kcal != null ? daySettings.goal_kcal - totals.kcal : null

  const handleAdd = async (entry) => {
    const { error } = await addEntry(entry)
    if (!error) { hapticTap(); toast('✓ Ajouté !') }
    else toast("Erreur lors de l'ajout")
  }

  // Point d'entrée des raccourcis d'app (appui long sur l'icône) et des
  // notifications qui pointent vers une section précise de la page du jour
  // (ex. rappel d'eau → `/today?focus=water`). Seul le slot "aujourd'hui" y
  // répond ; consommé une seule fois via la ref (le param reste dans l'URL
  // jusqu'au remplacement fait par le composant parent).
  const focusHandledRef = useRef(false)
  useEffect(() => {
    if (!focusParam || !isToday || focusHandledRef.current) return
    focusHandledRef.current = true
    onFocusHandled?.()
    if (focusParam === 'water') {
      setTimeout(() => {
        document.getElementById('today-water-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 300)
    } else if (focusParam === 'add') {
      onOpenModal({ meal: mealForCurrentHour(), addEntry: handleAdd, top10Gaps })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusParam, isToday])

  const handleDelete = async (id) => {
    const entry = entries.find(e => e.id === id)
    const { error } = await deleteEntry(id)
    if (error) { toast('Erreur, rien n’a été supprimé'); return }
    hapticRemove()
    if (!entry) { toast('Supprimé'); return }
    // Réinsertion avec les mêmes valeurs (id/date/user_id/created_at régénérés).
    const { id: _id, date: _d, user_id: _u, created_at: _c, ...rest } = entry
    toast('Aliment supprimé', {
      duration: 5000,
      action: {
        label: 'Annuler',
        onClick: async () => {
          const { error } = await addEntry(rest)
          if (!error) { hapticTap(); toast('✓ Restauré') }
        },
      },
    })
  }

  const handleUpdate = async (id, patch) => {
    const { error } = await updateEntry(id, patch)
    if (!error) toast('✓ Modifié !')
    else toast('Erreur')
    return { error }
  }

  // Ajoute les aliments d'un repas type sélectionné (déjà mis à l'échelle par
  // AddFromMealModal) directement au journal de CE jour, pour le repas depuis
  // lequel le menu a été ouvert — pas de re-choix date/repas nécessaire.
  const handleAddFromTemplate = async (meal, items) => {
    let ok = 0
    for (const it of items) {
      const { _idx, ...rest } = it
      const { error } = await addEntry({ meal, ...rest })
      if (!error) ok++
    }
    if (ok > 0) toast(`✓ ${ok} aliment${ok > 1 ? 's' : ''} ajouté${ok > 1 ? 's' : ''} !`)
    else toast("Erreur lors de l'ajout")
  }

  // Crée un nouveau repas type à partir des aliments déjà enregistrés dans un
  // repas de ce jour — même logique de "nettoyage" des champs que
  // ImportFromDayModal (retire id/date/meal/user_id/created_at).
  const templateSeedItems = useMemo(() => {
    if (!templateCreateMeal) return []
    return entries
      .filter(e => e.meal === templateCreateMeal)
      .map(({ id, date: _d, meal: _m, user_id, created_at, ...rest }) => rest)
  }, [templateCreateMeal, entries])

  const handleSaveTemplateFromMeal = async ({ nom, description, items, nb_portions, categories, saisons }) => {
    const { error } = await saveMealTemplate({ userId: user.id, repasTypeId: null, nom, description, items, nbPortions: nb_portions, categories, saisons })
    if (!error) toast(`✓ Repas type « ${nom} » créé !`)
    else toast('Erreur')
    setTemplateCreateMeal(null)
  }

  const handleMarkPlannedEaten = async (repas) => {
    const { error } = await markAsEaten(repas, user.id)
    if (!error) { toast(`✓ ${repas.nom} ajouté au journal`); refetchJournal(); refetchPlanifies() }
    else toast('Erreur')
  }

  const handleDeletePlanned = async (id) => {
    const { error } = await deletePlannedMeal(id, user.id)
    if (!error) { toast('Supprimé'); refetchPlanifies() }
    else toast('Erreur')
  }

  const handleDeleteSeries = async (recurrenceGroupId) => {
    const { error } = await deletePlannedMealSeries(recurrenceGroupId, user.id)
    if (!error) { toast('Série supprimée'); refetchPlanifies() }
    else toast('Erreur')
  }

  const confirmShareJournal = async (message, includeDetail) => {
    const { error } = await shareJournal({ date: dateStr, meal: shareTarget.meal, entries: shareTarget.entries, includeDetail, message })
    if (!error) toast('✓ Partagé avec tes amies !')
    else toast('Erreur lors du partage')
    setShareTarget(null)
  }

  const sectionsOrder = normalizeTodaySectionsOrder(settings.ordre_sections_jour)
  const [{ hidden: snackHidden }] = useSnackState()

  // Blocs de contenu de la page du jour, rendus dans l'ordre choisi par
  // l'utilisatrice (Profil > Page du jour, persisté dans
  // settings.ordre_sections_jour). Une valeur peut être null si le bloc est
  // masqué ; l'espacement inter-blocs (16px) est porté par le wrapper du .map
  // plus bas, pas par chaque bloc, pour rester régulier quel que soit l'ordre.
  const sectionNodes = {
    // Même garde que CyclePhaseBadge (qui renvoie null dans ces cas) : on la
    // reproduit ici pour que le bloc soit filtré du .map et n'occupe pas un
    // wrapper vide (avec sa marge) quand la pastille ne s'affiche pas.
    phase: (settings.cycle?.enabled && settings.cycle?.afficher_badge_jour !== false && cycleDays.length > 0) ? (
      <CyclePhaseBadge
        dateStr={dateStr}
        days={cycleDays}
        cycleSettings={settings.cycle}
        kcalDelta={cycleKcalDelta}
        favorites={favorites}
        intensiteByDate={intensiteByDate}
        symptomesByDate={symptomesByDate}
        onToggleDay={toggleCycleDay}
        onSetIntensite={(d, level) => setDaysIntensite([d], level)}
        onSetSymptomes={(d, arr) => setDaysSymptomes([d], arr)}
      />
    ) : null,
    bilan: (
      <TodayOverviewCard
        consumed={totals.kcal}
        goal={daySettings.goal_kcal}
        prot={totals.prot}
        gluc={totals.gluc}
        lip={totals.lip}
        fib={totals.fib}
        goals={daySettings}
        onNavigate={onNavigate}
        energyFooter={energyFooter}
      />
    ),
    nutriments: (
      <NutrientPanel totals={totals} hasEntries={entries.length > 0} entries={entries} onUpdate={handleUpdate} highlightKeys={microFocusKeys} />
    ),
    // Uniquement sur le jour réellement affiché (le texte de la bande et les
    // favoris/récents qu'elle charge n'ont de sens que pour "aujourd'hui" au
    // sens propre, pas un slot voisin visité en swipant), et seulement si
    // l'utilisatrice ne l'a pas masquée depuis Profil > Page du jour.
    manques: (isToday && settings.afficher_manques_jour !== false) ? (
      <TodayGapsSection
        dateStr={dateStr}
        gaps={gaps}
        allGaps={allGaps}
        top10Gaps={top10Gaps}
        entries={entries}
        remainingKcal={remainingKcal}
        onAddEntry={handleAdd}
        fodmapEnabled={fodmapEnabled}
      />
    ) : null,
    creux: isToday && !snackHidden ? (
      <SnackCard
        dateStr={dateStr}
        favorites={favorites}
        fodmapEnabled={fodmapEnabled}
        onAddEntry={handleAdd}
        onAddWater={handleWaterQuickAdd}
      />
    ) : null,
    repas: (
      <div>
        <div className="section-title">Repas du jour</div>
        {MEALS
          // Repas désactivé : on le retire complètement de la page du jour,
          // SAUF s'il contient déjà des aliments enregistrés ou planifiés
          // (sinon ils deviendraient invisibles tout en comptant dans les
          // totaux) — dans ce cas MealSection affiche sa carte grisée
          // « Désactivé ». La Collation reste TOUJOURS affichée : son
          // interrupteur « ce jour » vit sur sa carte, il faut donc pouvoir la
          // réactiver même désactivée et vide.
          .filter(m => m === 'Collation'
            || mealTargets[m]?.enabled !== false
            || entries.some(e => e.meal === m)
            || nonMangesPlanifies.some(r => r.meal === m))
          .map(m => (
          <MealSection
            key={m}
            name={m}
            entries={entries.filter(e => e.meal === m)}
            target={mealTargets[m]}
            plannedItems={nonMangesPlanifies.filter(r => r.meal === m)}
            onToggleEnabled={m === 'Collation'
              ? () => setCollationOverride(mealTargets['Collation']?.enabled === false)
              : undefined}
            onAdd={(meal) => onOpenModal({ meal, addEntry: handleAdd, top10Gaps })}
            onDelete={handleDelete}
            onUpdate={handleUpdate}
            onOpenDetail={(entry) => onOpenDetail({ entry, onUpdate: handleUpdate })}
            onMarkPlannedEaten={handleMarkPlannedEaten}
            onDeletePlanned={handleDeletePlanned}
            onDeleteSeries={handleDeleteSeries}
            onOpenPlannedSource={onOpenSource}
            onShare={(meal) => setShareTarget({ meal, entries: entries.filter(e => e.meal === meal) })}
            onAddFromTemplate={setTemplateAddMeal}
            onCreateTemplate={setTemplateCreateMeal}
            onCopyFromDay={setCopyFromDayMeal}
            plannedGlycemicCtx={glycemicEnabled && !loadingPlannedCtx ? plannedCtx : null}
            plannedInflammationCtx={inflammationEnabled && !loadingPlannedInflammation ? plannedInflammationCtx : null}
          />
        ))}
      </div>
    ),
    complements: (
      <SupplementSection
        supplements={entries.filter(e => e.meal === SUPPLEMENT_MEAL)}
        plannedSupplements={nonMangesPlanifies.filter(r => r.meal === SUPPLEMENT_MEAL)}
        onOpenModal={onOpenModal}
        onAdd={handleAdd}
        onDelete={handleDelete}
        onMarkPlannedEaten={handleMarkPlannedEaten}
        onDeletePlanned={handleDeletePlanned}
        onOpenDetail={(entry) => onOpenDetail({ entry, onUpdate: handleUpdate })}
        onOpenPlannedSource={onOpenSource}
      />
    ),
    eau: settings.water?.card_visible !== false ? (
      <WaterSection
        entries={waterEntries}
        water={waterCfg}
        beverageName={defaultBeverage?.alim_nom}
        streakBeforeToday={isToday ? waterStreak.streakBeforeToday : null}
        onGoalReached={isToday ? handleWaterGoalReached : undefined}
        onQuickAdd={handleWaterQuickAdd}
        onUndo={handleWaterUndo}
        onOpenSheet={() => setWaterSheetOpen(true)}
      />
    ) : null,
    sport: (settings.sport?.enabled && settings.sport?.afficher_page_jour !== false) ? (
      <SportSection
        activites={sportActivites}
        week={sportWeek}
        sportCfg={settings.sport}
        pasJour={pasJour}
        onOpenSheet={() => setSportSheet({ initial: null })}
        onOpenEntry={(a) => setSportSheet({ initial: a })}
        onOpenPas={() => setPasSheet(true)}
        onShareWeek={handleShareWeek}
      />
    ) : null,
    sommeil: settings.sommeil?.card_visible !== false ? (
      <SleepSection
        dateStr={dateStr}
        night={sleepNight}
        nights={sleepNights}
        usual={sleepUsual}
        objectifMin={sleepObjectif}
        isFuture={isFutureDay}
        isToday={isToday}
        tip={sleepTip}
        bedtime={sleepBedtime}
        onQuickLog={handleQuickSleep}
        onSetQualite={handleSetSleepQualite}
        onOpenSheet={(prefill) => setSleepSheet({ prefill: prefill || null })}
      />
    ) : null,
    glycemie: glycemicEnabled ? (
      <GlycemicDayCard glycemic={glycemic} mealOrder={MEALS} objectif={settings.glycemie?.objectif_cg ?? null} />
    ) : null,
    inflammation: inflammationEnabled ? (
      <InflammationDayCard
        inflammation={inflammation}
        mealOrder={MEALS}
        dateStr={dateStr}
        excluded={excluded}
        fodmap={fodmapEnabled}
      />
    ) : null,
    fodmap: fodmapEnabled ? (
      <FodmapDayCard meals={fodmapMeals} mealOrder={MEALS} isToday={isToday} />
    ) : null,
    transit: isStoolTracker ? (
      <StoolSection
        entries={stoolEntries}
        symptoms={symptomEntries}
        onOpenSheet={() => setStoolSheet({ initial: null })}
        onOpenEntry={(s) => setStoolSheet({ initial: s })}
      />
    ) : null,
  }

  return (
    <div style={{
  width: '33.333%',
  flexShrink: 0,
  boxSizing: 'border-box',
  padding: '16px 16px 90px',
  height: '100%',                       // ← chaque slot = hauteur du viewport
  overflowY: 'auto',                    // ← scroll indépendant par slot
  overscrollBehavior: 'contain',        // ← empêche le rebond/chaînage de scroll en bas de page
  WebkitOverflowScrolling: 'touch',     // ← momentum scroll iOS
}}>
      <>
        {shortcutsOpen && (
          <DayShortcutsBar
            excluded={excluded}
            onToggleExcluded={toggleExcluded}
            onPlanMeal={() => setPlanMealOpen(true)}
            onShare={() => setShareTarget({ meal: null, entries })}
            onShareImage={() => setShareImageOpen(true)}
            canShare={entries.length > 0}
          />
        )}
        {isToday && goalAdjust?.suggestion && (
          <GoalAdjustBanner
            suggestion={goalAdjust.suggestion}
            onApply={() => { const g = goalAdjust.suggestion.newGoal; goalAdjust.apply(); toast(`✓ Objectif ajusté à ${g} kcal`) }}
            onDismiss={goalAdjust.dismiss}
          />
        )}
        {sectionsOrder
          .filter(k => sectionNodes[k] != null)
          .map((k, i) => (
            <div
              key={k}
              id={k === 'eau' && isToday ? 'today-water-section' : undefined}
              style={i === 0 ? undefined : { marginTop: 16 }}
            >
              {sectionNodes[k]}
            </div>
          ))}
      </>

      {waterSheetOpen && (
        <AddWaterSheet
          entries={waterEntries}
          water={waterCfg}
          onUpdateWater={handleUpdateWater}
          onAdd={handleAdd}
          onDelete={handleDelete}
          onClose={() => setWaterSheetOpen(false)}
        />
      )}

      {sportSheet && (
        <SportEntrySheet
          date={date}
          poidsKg={latestWeight}
          initial={sportSheet.initial}
          onSave={handleSaveSport}
          onDelete={handleDeleteSport}
          onShare={handleShareSeance}
          onClose={() => setSportSheet(null)}
        />
      )}

      {stoolSheet && (
        <StoolEntrySheet
          date={date}
          initial={stoolSheet.initial}
          lieux={stoolLieux}
          onSave={handleSaveStool}
          onDelete={handleDeleteStool}
          onSaveSymptom={handleSaveSymptom}
          onDeleteSymptom={handleDeleteSymptom}
          onClose={() => setStoolSheet(null)}
        />
      )}

      {sleepSheet && (
        <SleepEntrySheet
          dateStr={dateStr}
          initial={sleepNight}
          usual={sleepUsual}
          prefill={sleepSheet.prefill}
          onSave={handleSaveSleep}
          onDelete={handleDeleteSleep}
          onClose={() => setSleepSheet(null)}
        />
      )}

      {pasSheet && (
        <StepsSheet
          date={date}
          initial={pasJour}
          poidsKg={latestWeight}
          seuil={settings.sport?.pas_seuil_baseline ?? 4000}
          objectif={Number(settings.sport?.objectif_pas_jour) || 0}
          onSave={async (nb) => {
            const { error } = await setPas(nb)
            if (error) toast('Erreur')
            else toast(nb > 0 ? '✓ Pas enregistrés !' : 'Effacé')
          }}
          onClose={() => setPasSheet(false)}
        />
      )}

      {energyInfoOpen && (
        <SportEnergySheet
          mode={sportEnergyMode}
          consumedKcal={totals.kcal}
          bilan={energyBilan}
          activity={dayActivity}
          adjust={{
            delta: sportKcalAdjust,
            base: daySettings._sportBaseGoal,
            credit: daySettings._sportCredit,
            goal: daySettings.goal_kcal,
            applied: daySettings._sportBaseGoal != null,
          }}
          cycleKcalDelta={cycleKcalDelta}
          onClose={() => setEnergyInfoOpen(false)}
        />
      )}

      {shareSportTarget && (
        <ShareSportModal
          title={shareSportTarget.title}
          subtitle={shareSportTarget.subtitle}
          onConfirm={confirmShareSport}
          onClose={() => setShareSportTarget(null)}
        />
      )}

      {planMealOpen && createPortal(
        <PlanMealModal
          defaultDate={date}
          onClose={() => setPlanMealOpen(false)}
          onPlanned={refetchPlanifies}
        />,
        document.body
      )}

      {shareImageOpen && (
        <ShareImageModal
          date={date}
          totals={totals}
          goals={daySettings}
          entryCount={entries.filter(e => !isWaterEntry(e)).length}
          onClose={() => setShareImageOpen(false)}
        />
      )}

      {shareTarget && (
        <ShareJournalModal
          title={shareTarget.meal ? `Partager ce repas` : 'Partager cette journée'}
          subtitle={shareTarget.meal ? shareTarget.meal : dateLabel(date)}
          onConfirm={confirmShareJournal}
          onClose={() => setShareTarget(null)}
        />
      )}

      {templateAddMeal && (
        <AddFromMealModal
          onAdd={(repas, items) => handleAddFromTemplate(templateAddMeal, items)}
          onClose={() => setTemplateAddMeal(null)}
        />
      )}

      {templateCreateMeal && (
        <EditMealTemplatePage
          repas={{ items: templateSeedItems, nb_portions: 1 }}
          onSave={handleSaveTemplateFromMeal}
          onClose={() => setTemplateCreateMeal(null)}
        />
      )}

      {copyFromDayMeal && createPortal(
        <ImportFromDayModal
          title={`Copier dans « ${copyFromDayMeal} »`}
          onImport={async (items) => {
            await handleAddFromTemplate(copyFromDayMeal, items)
            setCopyFromDayMeal(null)
          }}
          onClose={() => setCopyFromDayMeal(null)}
        />,
        document.body
      )}
    </div>
  )
})

// ── Slider des jours ───────────────────────────────────────────────────────
const SLIDE_MS = 280
const SLIDE_TRANSITION = `transform ${SLIDE_MS}ms cubic-bezier(.25,.46,.45,.94)`
const SWIPE_THRESHOLD = 0.15     // part de la largeur à parcourir pour changer de jour
const DIRECTION_MIN_PX = 4       // déplacement avant de trancher vertical / horizontal
const NEIGHBORS_DELAY_MS = 1200

// 3 slots de la largeur de l'écran : au repos, celui du milieu est visible.
const slideTransform = (px) => `translateX(calc(-100% / 3 + ${px}px))`
const SLIDER_STYLE = {
  display: 'flex', width: '300%', height: '100%',
  transform: slideTransform(0), willChange: 'transform',
}

// Doigt vers la gauche → lendemain (1), vers la droite → veille (-1).
function swipeDirection(dx, width) {
  if (!width || Math.abs(dx) <= width * SWIPE_THRESHOLD) return 0
  return dx < 0 ? 1 : -1
}

// ── Page principale ────────────────────────────────────────────────────────
export default function TodayPage() {
  // `requestedDate` : posée par le calendrier (« Ouvrir cette journée ») ou
  // l'historique avant de naviguer ici. Lue à l'init pour éviter un flash
  // « aujourd'hui ». Elle n'est effacée que par l'instance qui l'a lue au
  // montage : le calendrier s'ouvre PAR-DESSUS la page du jour, qui reste
  // montée et reçoit donc la date la première, puis App la remonte (key
  // journalVersion) à la fermeture du calendrier. Si l'ancienne instance
  // l'effaçait, la nouvelle repartait sur aujourd'hui.
  const { requestedDate, setRequestedDate } = useRequestTodayDate()
  const [date, setDate] = useState(() => (requestedDate ? parseYmdLocal(requestedDate) : new Date()))
  useEffect(() => {
    if (requestedDate) setDate(parseYmdLocal(requestedDate))
  }, [requestedDate])
  useEffect(() => {
    if (requestedDate) setRequestedDate(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Deep-link depuis une notification ou un raccourci d'app (`/today?focus=water`
  // ou `/today?focus=add`) — lu une fois au montage, puis retiré de l'URL tout
  // de suite pour ne pas se redéclencher (ex. remontage via `journalVersion`).
  const location = useLocation()
  const navigateTo = useNavigate()
  const [focusParam, setFocusParam] = useState(() => new URLSearchParams(location.search).get('focus'))
  useEffect(() => {
    if (!focusParam) return
    navigateTo('/today', { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // modal = { meal, addEntry } | null
  const [modal, setModal] = useState(null)
  const [detailEntry, setDetailEntry] = useState(null)
  const [sourceDetail, setSourceDetail] = useState(null) // repas_planifies en cours de "voir sa page dédiée"

  // App laissée ouverte la nuit : au retour, si la page montrait « aujourd'hui »
  // et que le jour a changé, on passe au nouveau jour. Une autre date choisie
  // exprès n'est pas touchée, ni une fenêtre d'ajout ou de détail ouverte.
  const lastTodayRef = useRef(fmt(new Date()))
  const overlayOpen = !!(modal || detailEntry || sourceDetail)
  useEffect(() => {
    const syncDay = () => {
      if (document.visibilityState !== 'visible' || overlayOpen) return
      const today = fmt(new Date())
      const previous = lastTodayRef.current
      if (today === previous) return
      lastTodayRef.current = today
      setDate(d => (fmt(d) === previous ? new Date() : d))
    }
    // Pas d'appel direct ici : quelqu'un qui note son dîner à minuit passé reste
    // sur la même journée tant que l'app n'a pas été quittée.
    document.addEventListener('visibilitychange', syncDay)
    window.addEventListener('focus', syncDay)
    return () => {
      document.removeEventListener('visibilitychange', syncDay)
      window.removeEventListener('focus', syncDay)
    }
  }, [overlayOpen])

  const handleFocusHandled = useCallback(() => setFocusParam(null), [])

  // ── Swipe ───────────────────────────────────────────────────────────────
  // Le doigt déplace le slider directement dans le DOM, sans passer par un état
  // React : sinon les trois jours étaient recalculés à chaque pixel. Seul
  // `preview` (jour voisin annoncé dans l'en-tête) déclenche un rendu.
  const wrapperRef = useRef(null)
  const sliderRef = useRef(null)
  const drag = useRef(null)        // { x, y, dx, horizontal } pendant un geste
  const pendingNav = useRef(null)  // { timer, dir } pendant l'animation de bascule
  const [preview, setPreview] = useState(0) // -1 veille, 0 jour affiché, 1 lendemain

  const dateStr = fmt(date)
  const [datePrev, dateNext] = useMemo(
    () => [dateOffset(date, -1), dateOffset(date, 1)],
    [date],
  )

  const moveSlider = useCallback((px, animate = false) => {
    const el = sliderRef.current
    if (!el) return
    if (animate) el.getBoundingClientRect() // fixe la position de départ de l'animation
    el.style.transition = animate ? SLIDE_TRANSITION : 'none'
    el.style.transform = slideTransform(px)
  }, [])

  // Le nouveau jour est rendu au centre : on recentre dans le même affichage,
  // sans saut visible.
  useLayoutEffect(() => { moveSlider(0) }, [dateStr, moveSlider])

  const finishNav = useCallback(() => {
    const pending = pendingNav.current
    if (!pending) return
    clearTimeout(pending.timer)
    pendingNav.current = null
    // Tout de suite, pour que le slider soit recentré avant un geste enchaîné.
    flushSync(() => {
      setPreview(0)
      setDate(d => dateOffset(d, pending.dir))
    })
  }, [])
  useEffect(() => () => clearTimeout(pendingNav.current?.timer), [])

  // dir = -1 (jour précédent) | 1 (jour suivant) | 0 (retour à aujourd'hui)
  const navigate = useCallback((dir) => {
    if (dir === 0) {
      clearTimeout(pendingNav.current?.timer)
      pendingNav.current = null
      setPreview(0)
      moveSlider(0)
      setDate(new Date())
      return
    }
    finishNav()
    hapticNav()
    setPreview(dir)
    moveSlider(-dir * (wrapperRef.current?.clientWidth || 0), true)
    pendingNav.current = { dir, timer: setTimeout(finishNav, SLIDE_MS) }
  }, [finishNav, moveSlider])

  // Les jours voisins ne se chargent qu'une fois la page du jour affichée, ou
  // dès que le doigt se pose.
  const [neighborsReady, setNeighborsReady] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setNeighborsReady(true), NEIGHBORS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  const cancelDrag = useCallback(() => {
    if (drag.current?.horizontal) {
      moveSlider(0, true)
      setPreview(0)
    }
    drag.current = null
  }, [moveSlider])

  const onTouchStart = useCallback((e) => {
    setNeighborsReady(true)
    // Deux doigts, ou page zoomée : le geste sert à zoomer ou à se déplacer.
    if (e.touches.length > 1 || (window.visualViewport?.scale || 1) > 1.01) { cancelDrag(); return }
    // Si le geste démarre dans une bande qui défile horizontalement (ex. les
    // pastilles de nutriments de "À combler aujourd'hui"), on laisse ce
    // défilement natif se faire : sinon le swipe de jour le capte et on
    // change de jour au lieu de faire défiler les pastilles.
    const scroller = e.target?.closest?.('.chip-scroller')
    if (scroller && scroller.scrollWidth > scroller.clientWidth + 1) { drag.current = null; return }
    finishNav() // geste enchaîné avant la fin de l'animation précédente
    drag.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, dx: 0, horizontal: false }
  }, [cancelDrag, finishNav])

  // Attaché à la main : preventDefault() exige un écouteur { passive: false }.
  useEffect(() => {
    const el = wrapperRef.current
    if (!el) return
    const onTouchMove = (e) => {
      const g = drag.current
      if (!g) return
      if (e.touches.length > 1) { cancelDrag(); return }
      const dx = e.touches[0].clientX - g.x
      const dy = e.touches[0].clientY - g.y
      if (!g.horizontal) {
        if (Math.abs(dx) < DIRECTION_MIN_PX && Math.abs(dy) < DIRECTION_MIN_PX) return
        // Direction fixée au départ : un défilement vertical ne change pas de jour.
        if (Math.abs(dy) >= Math.abs(dx)) { drag.current = null; return }
        g.horizontal = true
      }
      if (e.cancelable) e.preventDefault()
      g.dx = dx
      moveSlider(dx)
      setPreview(swipeDirection(dx, el.clientWidth))
    }
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => el.removeEventListener('touchmove', onTouchMove)
  }, [cancelDrag, moveSlider])

  const onTouchEnd = useCallback(() => {
    const g = drag.current
    if (!g?.horizontal) { drag.current = null; return }
    const dir = swipeDirection(g.dx, wrapperRef.current?.clientWidth || 0)
    if (dir === 0) { cancelDrag(); return }
    drag.current = null
    navigate(dir)
  }, [cancelDrag, navigate])

  // Pendant un swipe, l'en-tête annonce déjà le jour voisin dès que le seuil de
  // bascule est dépassé.
  const previewDate = preview === 0 ? date : preview > 0 ? dateNext : datePrev

  const setHeaderInfo = useSetTodayHeaderInfo()
  useEffect(() => {
    setHeaderInfo({ active: true, date: previewDate, onNavigate: navigate })
  }, [previewDate, navigate, setHeaderInfo])
  // Ne retire l'info qu'au démontage réel (changement d'onglet) — pas à
  // chaque mise à jour de previewDate, sinon l'en-tête clignote à vide.
  useEffect(() => {
    return () => setHeaderInfo({ active: false, date: null, onNavigate: null })
  }, [setHeaderInfo])

  return (
    <TodayDataProvider>
      {/* Conteneur masquant les slots latéraux */}
      <div
        ref={wrapperRef}
        style={{ overflowX: 'hidden', position: 'relative', height: '100%' }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={cancelDrag}
      >
        {/* Slider 3 slots, déplacé par moveSlider */}
        <div ref={sliderRef} style={SLIDER_STYLE}>
          {[datePrev, date, dateNext].map((day, i) => {
            const key = fmt(day)
            const isCurrent = i === 1
            if (!isCurrent && !neighborsReady) return <div key={key} style={{ width: '33.333%', flexShrink: 0 }} />
            return (
              <DaySlot
                key={key}
                date={day}
                active={isCurrent}
                onOpenModal={setModal}
                onOpenDetail={setDetailEntry}
                onOpenSource={setSourceDetail}
                onNavigate={navigate}
                focusParam={isCurrent ? focusParam : null}
                onFocusHandled={handleFocusHandled}
              />
            )
          })}
        </div>
      </div>

      {modal && (
        <AddFoodModal
          initialMeal={modal.meal}
          top10Gaps={modal.top10Gaps}
          onAdd={modal.addEntry}
          onClose={() => setModal(null)}
        />
      )}

      {detailEntry && (
        detailEntry.entry.meal === SUPPLEMENT_MEAL ? (
          <EditSupplementModal
            key={detailEntry.entry.id}
            entry={detailEntry.entry}
            onUpdate={detailEntry.onUpdate}
            onClose={() => setDetailEntry(null)}
          />
        ) : (
          <FoodDetailModal
            key={detailEntry.entry.id}
            entry={detailEntry.entry}
            onUpdate={detailEntry.onUpdate}
            onClose={() => setDetailEntry(null)}
            onOpenRecipe={(recetteId) => setSourceDetail({ source_type: 'recette', source_id: recetteId })}
          />
        )
      )}

      {/* "Page dédiée" d'un repas/complément planifié : recette / repas type / aliment */}
      {sourceDetail?.source_type === 'recette' && (
        <RecipeDetailWrapper
          recetteId={sourceDetail.source_id}
          onClose={() => setSourceDetail(null)}
        />
      )}
      {sourceDetail?.source_type === 'repas_type' && (
        <MealTemplateDetailWrapper
          repasTypeId={sourceDetail.source_id}
          onClose={() => setSourceDetail(null)}
        />
      )}
      {sourceDetail?.source_type === 'libre' && (
        sourceDetail.meal === SUPPLEMENT_MEAL ? (
          <EditSupplementModal
            key={sourceDetail.id}
            entry={{ ...sourceDetail.items?.[0], meal: sourceDetail.meal }}
            onClose={() => setSourceDetail(null)}
          />
        ) : (
          <FoodDetailModal
            key={sourceDetail.id}
            entry={sourceDetail.items?.[0]}
            onClose={() => setSourceDetail(null)}
          />
        )
      )}
    </TodayDataProvider>
  )
}