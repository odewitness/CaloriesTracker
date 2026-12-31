// ─────────────────────────────────────────────────────────────────────────────
// cycle.js — calcul de la phase du cycle menstruel à partir des JOURS DE RÈGLES
// saisis à la main (table `regles`, une ligne = un jour ; voir
// src/hooks/useCycle.js et docs/cycle-menstruel.md).
//
// Les jours contigus sont regroupés en « blocs » de règles. Le 1er jour de
// chaque bloc sert de repère de cycle (écart d'un bloc au suivant = longueur
// de cycle observée). La durée des règles est donc RÉELLE par cycle, pas une
// valeur fixe.
//
// Tout est en fonctions pures + chaînes 'YYYY-MM-DD' (mêmes dates que Supabase).
// Rappel scientifique (voir docs/cycle-menstruel.md) : les effets nutritionnels
// par phase sont réels mais MODESTES et les études hétérogènes. L'app informe
// et propose, elle n'impose pas. On prédit en comptant à rebours depuis les
// prochaines règles estimées, car la phase lutéale (~14 j) est bien plus stable
// que la phase folliculaire.
// ─────────────────────────────────────────────────────────────────────────────

import { fmt } from './dates'

// Bloc `settings.cycle` — même principe que `settings.water` : fusionné côté
// client avec ces défauts (mergeCycleSettings), robuste si la colonne est
// absente ou partielle.
export const CYCLE_DEFAULTS = {
  enabled: false,             // toute la fonctionnalité est opt-in
  sous_contraception: false,  // true => neutralise la logique de phases
  longueur_cycle: 28,         // utilisé si auto_longueur_cycle = false ou pas assez d'historique
  auto_longueur_cycle: true,  // longueur = médiane observée dès qu'on a assez de cycles
  longueur_luteale: 14,
  longueur_regles: 5,         // tolérance pour les jours pas encore marqués du cycle EN COURS
  afficher_sur_calendrier: true,
  afficher_badge_jour: true,
  afficher_conseils_micro: true,
  // Palier 3 (pas encore branché) :
  appliquer_delta_energie: false,
  delta_energie_luteale_kcal: 120,
}

export function mergeCycleSettings(raw) {
  return { ...CYCLE_DEFAULTS, ...(raw || {}) }
}

// ── Helpers dates ('YYYY-MM-DD', fuseau local, midi pour éviter tout souci DST)
function parseYMD(s) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}
export function addDays(s, n) {
  const d = parseYMD(s)
  d.setDate(d.getDate() + n)
  return fmt(d)
}
export function daysBetween(a, b) {
  // b - a, en jours entiers
  return Math.round((parseYMD(b) - parseYMD(a)) / 86400000)
}

// ── Jours de règles → blocs ────────────────────────────────────────────────
export function periodDaySet(days) {
  return new Set((days || []).filter(Boolean))
}

// Jours de règles contigus regroupés : [{ start, end, length }], triés.
export function periodBlocks(days) {
  const s = [...new Set((days || []).filter(Boolean))].sort()
  const blocks = []
  for (const d of s) {
    const last = blocks[blocks.length - 1]
    if (last && daysBetween(last.end, d) === 1) {
      last.end = d
      last.length++
    } else {
      blocks.push({ start: d, end: d, length: 1 })
    }
  }
  return blocks
}

// 1er jour de chaque bloc — repère de cycle.
export function periodStarts(days) {
  return periodBlocks(days).map(b => b.start)
}

// ── Statistiques sur l'historique ──────────────────────────────────────────
// Écarts (jours) entre 1ers jours de règles successifs.
export function cycleLengths(days) {
  const s = periodStarts(days)
  const out = []
  for (let i = 1; i < s.length; i++) out.push(daysBetween(s[i - 1], s[i]))
  return out
}

// On ignore les écarts < 15 j ou > 60 j : bloc oublié / cycle non enregistré,
// pas une vraie longueur de cycle.
function plausibleLengths(days, window) {
  const lens = cycleLengths(days).filter(n => n >= 15 && n <= 60)
  return window ? lens.slice(-window) : lens
}

// Médiane des longueurs de cycle plausibles récentes, ou null si aucune.
export function observedCycleLength(days, window = 6) {
  const lens = plausibleLengths(days, window)
  if (!lens.length) return null
  const sorted = [...lens].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2)
}

// Écart-type des longueurs récentes (régularité), ou null si < 2 cycles.
export function cycleLengthStdDev(days, window = 6) {
  const lens = plausibleLengths(days, window)
  if (lens.length < 2) return null
  const mean = lens.reduce((a, b) => a + b, 0) / lens.length
  const variance = lens.reduce((a, b) => a + (b - mean) ** 2, 0) / lens.length
  return Math.sqrt(variance)
}

// ── Palier 5 : régularité observée + alerte aménorrhée ─────────────────────
// Résumé de la régularité des cycles pour l'affichage (moyenne, amplitude,
// écart-type, "réguliers" si SD ≤ 4 j).
export function cycleRegularity(days, window = 6) {
  const lens = cycleLengths(days).filter(n => n >= 15 && n <= 60)
  if (!lens.length) return null
  const recent = lens.slice(-window)
  const sd = cycleLengthStdDev(days, window)
  return {
    count: lens.length,
    avg: observedCycleLength(days, window),
    min: Math.min(...recent),
    max: Math.max(...recent),
    sd,
    regular: sd != null ? sd <= 4 : null,
  }
}

// Garde-fou aménorrhée / déficit énergétique (voir docs §8 pt 7). Renvoie un
// objet { days, level, message } si aucune règle n'a été notée depuis ≥ 45 j
// à la date donnée (hors contraception), sinon null. Ne remplace pas un avis
// médical — invite juste à en parler.
export function amenorrheaNotice(dateStr, days, cfg) {
  const s = mergeCycleSettings(cfg)
  if (!s.enabled || s.sous_contraception) return null
  const starts = periodStarts(days)
  if (!starts.length) return null
  const last = starts[starts.length - 1]
  if (last > dateStr) return null
  const gap = daysBetween(last, dateStr)
  if (gap < 45) return null
  return {
    days: gap,
    level: gap >= 90 ? 'fort' : 'doux',
    message: `Aucune règle notée depuis ${gap} jours. Si ce n'est pas un simple oubli de saisie, ça peut valoir le coup d'en parler à un·e professionnel·le de santé : une absence prolongée de règles est parfois liée à un apport en énergie trop bas.`,
  }
}

// Durée médiane des règles observée (nb de jours par bloc), ou null.
export function observedPeriodLength(days) {
  const b = periodBlocks(days)
  if (!b.length) return null
  const lens = [...b.map(x => x.length)].sort((a, b) => a - b)
  const mid = Math.floor(lens.length / 2)
  return lens.length % 2 ? lens[mid] : Math.round((lens[mid - 1] + lens[mid]) / 2)
}

// ── Phases ─────────────────────────────────────────────────────────────────
export const PHASE_ORDER = ['menstruelle', 'folliculaire', 'ovulatoire', 'luteale', 'inconnue']

export const PHASES = {
  menstruelle: {
    key: 'menstruelle',
    label: 'Règles',
    emoji: '🩸',
    color: 'var(--coral)',
    tagline: 'Pertes de fer — pense aux aliments riches en fer + vitamine C.',
  },
  folliculaire: {
    key: 'folliculaire',
    label: 'Phase folliculaire',
    emoji: '🌱',
    color: 'var(--green)',
    tagline: 'Bonne tolérance aux glucides, énergie en hausse. Rien de particulier à changer.',
  },
  ovulatoire: {
    key: 'ovulatoire',
    label: 'Ovulation',
    emoji: '✨',
    color: 'var(--blue)',
    tagline: 'Peu de données spécifiques : alimentation habituelle.',
  },
  luteale: {
    key: 'luteale',
    label: 'Phase lutéale',
    emoji: '🌙',
    color: 'var(--purple)',
    tagline: 'Appétit un peu plus élevé, fringales de sucre possibles. Protéines vers le haut, glucides plutôt complexes, calcium et magnésium.',
  },
  inconnue: {
    key: 'inconnue',
    label: 'Phase à confirmer',
    emoji: '❔',
    color: 'var(--text-hint)',
    tagline: 'En attente de tes prochaines règles pour resituer le cycle.',
  },
}

// Conseils par phase, formulés avec prudence (voir garde-fous du doc). Servira
// à la page d'info du Palier 2 ; exposé ici pour rester au même endroit.
export const PHASE_GUIDANCE = {
  menstruelle: {
    focus: ['Fer (+ vitamine C pour l\'absorption)'],
    notes: 'Les règles font perdre ~15–30 mg de fer. Privilégie les aliments qui en contiennent, associés à une source de vitamine C. Une supplémentation ne se décide qu\'avec un bilan sanguin (ferritine).',
  },
  folliculaire: {
    focus: [],
    notes: 'La sensibilité à l\'insuline est à son meilleur : c\'est le moment le plus confortable pour les glucides. Alimentation habituelle.',
  },
  ovulatoire: {
    focus: [],
    notes: 'Phase courte et peu étudiée côté nutrition. Rien à ajuster.',
  },
  luteale: {
    focus: ['Calcium', 'Magnésium', 'Protéines (haut de ta fourchette)'],
    notes: 'Léger surcroît d\'appétit et de dépense au repos (environ 30 à 120 kcal par jour, données modestes). Fringales de sucre fréquentes en fin de phase : des glucides plutôt complexes, répartis, aident plus que du sucre rapide. Un peu plus de fibres (transit ralenti) et modérer le sel (rétention d\'eau) peuvent aider au confort. Le poids peut monter de 0,5 à 2 kg : c\'est de l\'eau, pas de la graisse.',
  },
  inconnue: {
    focus: [],
    notes: '',
  },
}

// Conseils sport par phase (Palier 8), même prudence que PHASE_GUIDANCE :
// informatif, jamais prescriptif, ampleur/portée variables selon les
// personnes. Affiché dans la pastille de phase de la page du jour.
export const PHASE_SPORT_GUIDANCE = {
  menstruelle: {
    notes: 'Le sport reste possible, et peut même soulager certaines douleurs. Marche, étirements, yoga ou une séance plus légère selon l\'énergie du jour — baisse l\'intensité sans culpabiliser si la fatigue ou les douleurs sont là.',
  },
  folliculaire: {
    notes: 'La phase change très peu la force, l\'endurance ou la récupération. Si tu te sens en forme, profites-en pour une séance plus exigeante ; sinon, garde ton rythme habituel : c\'est la régularité qui compte.',
  },
  ovulatoire: {
    notes: 'Souvent une sensation de forme, mais aussi une période où les ligaments seraient un peu plus laxes : un échauffement soigné avant les mouvements explosifs ou les sports avec changements de direction peut aider.',
  },
  luteale: {
    notes: 'L\'endurance et le cardio modéré restent confortables. La récupération peut être un peu plus longue et la fatigue plus présente en fin de phase — ajuste l\'intensité selon comment tu te sens, rien d\'obligatoire à changer.',
  },
  inconnue: { notes: '' },
}

// ── Palier 8 : symptômes par jour de règles ─────────────────────────────────
// Liste prédéfinie + entrées libres (texte saisi à la main), stockées ensemble
// dans `regles.symptomes` (text[]). Une entrée libre qui ne correspond à aucune
// clé prédéfinie s'affiche telle quelle. Données privées (RLS "own", comme le
// reste de la table `regles`) — visibles seulement par l'utilisatrice.
export const PERIOD_SYMPTOMS = [
  { key: 'crampes', label: 'Crampes / douleurs' },
  { key: 'maux_tete', label: 'Maux de tête' },
  { key: 'fatigue', label: 'Fatigue' },
  { key: 'ballonnements', label: 'Ballonnements' },
  { key: 'seins_sensibles', label: 'Seins sensibles' },
  { key: 'irritabilite', label: 'Irritabilité / sautes d\'humeur' },
  { key: 'sommeil', label: 'Sommeil perturbé' },
  { key: 'nausees', label: 'Nausées' },
  { key: 'dos', label: 'Douleurs de dos' },
  { key: 'acne', label: 'Acné' },
]
// Signes de règles très abondantes, proposés à part mais stockés eux aussi dans
// `regles.symptomes` (aucune colonne en plus). Voir heavyPeriodNotice.
export const HEAVY_FLOW_SIGNS = [
  { key: 'protection_1h', label: 'Protection à changer toutes les 1 à 2 h' },
  { key: 'gros_caillots', label: 'Caillots de plus de 2,5 cm' },
  { key: 'double_protection', label: 'Double protection ou fuites la nuit' },
]
export const PERIOD_SYMPTOM_LABEL = Object.fromEntries([...PERIOD_SYMPTOMS, ...HEAVY_FLOW_SIGNS].map(s => [s.key, s.label]))
export function symptomLabel(key) {
  return PERIOD_SYMPTOM_LABEL[key] || key
}

// ── Calcul principal ───────────────────────────────────────────────────────
// dateStr : jour pour lequel on veut la phase ('YYYY-MM-DD').
// days    : tous les jours de règles connus.
// cfg     : bloc settings.cycle (sera fusionné avec les défauts).
export function cycleInfo(dateStr, days, cfg) {
  const settings = mergeCycleSettings(cfg)
  const blocks = periodBlocks(days)
  if (!blocks.length) return { phase: 'inconnue', reason: 'no-data', settings }

  const dayset = periodDaySet(days)

  // Bloc courant = dernier bloc dont le 1er jour est <= dateStr.
  let bi = -1
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].start <= dateStr) bi = i
    else break
  }
  if (bi === -1) return { phase: 'inconnue', reason: 'future-only', settings }

  const block = blocks[bi]
  const nextBlock = blocks[bi + 1] || null
  const isCurrentCycle = !nextBlock
  const lastStart = block.start
  const jourCycle = daysBetween(lastStart, dateStr) + 1 // J1 = 1er jour des règles

  // Longueur de cycle :
  //  - bloc suivant connu → vraie longueur de CE cycle ;
  //  - sinon médiane observée (si auto + assez d'historique), sinon réglage.
  const observed = settings.auto_longueur_cycle ? observedCycleLength(days) : null
  const predictedLen = observed || settings.longueur_cycle
  const cycleLen = nextBlock ? daysBetween(lastStart, nextBlock.start) : predictedLen

  const lutealLen = settings.longueur_luteale
  const nextStart = nextBlock ? nextBlock.start : addDays(lastStart, predictedLen)
  const lutealStart = addDays(nextStart, -lutealLen)
  const ovulation = addDays(lutealStart, -1)
  const overdueBy = nextBlock ? 0 : daysBetween(nextStart, dateStr) // > 0 => en retard

  // Fin des règles : on fait confiance aux jours enregistrés du bloc. Pour le
  // cycle EN COURS uniquement, on tolère des jours pas encore marqués jusqu'à
  // `longueur_regles` (sinon un jour non saisi basculerait à tort en
  // folliculaire).
  const fallbackEnd = addDays(lastStart, Math.max(1, settings.longueur_regles) - 1)
  const menstrualEnd = isCurrentCycle && fallbackEnd > block.end ? fallbackEnd : block.end

  let phase
  if (settings.sous_contraception) {
    phase = dateStr <= menstrualEnd ? 'menstruelle' : 'inconnue'
  } else if (overdueBy > 7) {
    phase = 'inconnue'
  } else if (dateStr <= menstrualEnd || dayset.has(dateStr)) {
    phase = 'menstruelle'
  } else if (dateStr < addDays(ovulation, -1)) {
    phase = 'folliculaire'
  } else if (dateStr <= addDays(ovulation, 1)) {
    phase = 'ovulatoire'
  } else {
    phase = 'luteale'
  }

  const nCycles = plausibleLengths(days).length
  const sd = cycleLengthStdDev(days)
  let fiabilite = 'faible'
  if (nCycles >= 3 && sd != null && sd <= 4 && overdueBy <= 3) fiabilite = 'bonne'
  else if (nCycles >= 2 && overdueBy <= 5) fiabilite = 'moyenne'

  const margin = sd == null ? 3 : Math.min(5, Math.max(1, Math.ceil(sd)))

  return {
    settings,
    phase,
    jourCycle,
    cycleLen,
    observedCycleLen: observed,
    observedPeriodLen: observedPeriodLength(days),
    predictedLen,
    lastStart,
    periodEnd: block.end,
    menstrualEnd,
    nextStart,
    nextStartFrom: addDays(nextStart, -margin),
    nextStartTo: addDays(nextStart, margin),
    lutealStart,
    ovulation,
    overdueBy,
    fiabilite,
    margin,
    nCycles,
    sousContraception: settings.sous_contraception,
  }
}

// Phase seule pour une date (utilisé pour teinter le calendrier).
export function phaseForDate(dateStr, days, cfg) {
  return cycleInfo(dateStr, days, cfg).phase
}

// Élargit une fenêtre d'observation de poids (jours) à au moins un cycle
// complet quand le suivi du cycle est actif (chantier « Objectif de poids »,
// voir docs/objectif-poids.md §3) — sinon renvoie `baseWindowDays` tel quel.
// Seule source de vérité pour ce calcul : useGoalAdjustment et GoalWeightCard
// l'appellent tous les deux avant de lire useWeightProjection, pour que les
// deux régressent sur exactement la même fenêtre de relevés et affichent le
// même rythme observé.
export function cycleAwareWindowDays(baseWindowDays, days, cfg, today) {
  const s = mergeCycleSettings(cfg)
  if (!s.enabled || s.sous_contraception) return baseWindowDays
  const info = cycleInfo(today, days, cfg)
  const cycleLen = info?.predictedLen || null
  return cycleLen ? Math.max(baseWindowDays, cycleLen + 3) : baseWindowDays
}

// { 'YYYY-MM-DD': { phase, isPeriod } } pour toutes les dates d'une plage
// inclusive — pratique pour une grille de calendrier.
export function phasesForRange(startStr, endStr, days, cfg) {
  const dayset = periodDaySet(days)
  const out = {}
  let cur = startStr
  let guard = 0
  while (cur <= endStr && guard < 400) {
    out[cur] = { phase: phaseForDate(cur, days, cfg), isPeriod: dayset.has(cur) }
    cur = addDays(cur, 1)
    guard++
  }
  return out
}

// ── Palier 4 : nutriments à mettre en avant selon la phase ─────────────────
// Formulations douces, orientées aliments — jamais de dose de complément.
export const PHASE_MICRO_FOCUS = {
  menstruelle: [
    { key: 'fer',   label: 'Fer',         hint: 'Les règles en font perdre. À associer à une source de vitamine C.' },
    { key: 'vit_c', label: 'Vitamine C',  hint: "Aide à absorber le fer d'origine végétale." },
  ],
  luteale: [
    { key: 'calcium',   label: 'Calcium',   hint: "C'est le mieux étayé pour l'inconfort d'avant-règles." },
    { key: 'magnesium', label: 'Magnésium', hint: 'Peut aider sur la tension nerveuse et la rétention d\'eau.' },
  ],
}

export function microFocusForPhase(phase, cfg) {
  const s = mergeCycleSettings(cfg)
  if (!s.enabled || s.afficher_conseils_micro === false) return []
  return PHASE_MICRO_FOCUS[phase] || []
}

// ── Palier 7 : intensité du flux ─────────────────────────────────────────
// Pertes en fer approximatives par cycle selon l'intensité (ordre de grandeur ;
// littérature : ~15–30 mg en moyenne, > 40 mg si abondant — voir docs §2).
export const PERIOD_FLOW = [
  { key: 'leger',    label: 'Léger',    ironMg: 10 },
  { key: 'moyen',    label: 'Moyen',    ironMg: 20 },
  { key: 'abondant', label: 'Abondant', ironMg: 35 },
]
export const PERIOD_FLOW_LABEL = Object.fromEntries(PERIOD_FLOW.map(f => [f.key, f.label]))

// Intensité d'un bloc de règles = 1re valeur non nulle parmi ses jours.
export function blockIntensite(block, intensiteByDate) {
  if (!block || !intensiteByDate) return null
  let cur = block.start
  while (cur <= block.end) {
    if (intensiteByDate[cur]) return intensiteByDate[cur]
    cur = addDays(cur, 1)
  }
  return null
}

// Perte de fer moyenne par cycle estimée d'après les intensités renseignées
// sur les derniers blocs. null si aucune intensité connue.
export function estimatedIronLoss(days, intensiteByDate, window = 4) {
  const blocks = periodBlocks(days)
  if (!blocks.length) return null
  const vals = blocks.slice(-window)
    .map(b => PERIOD_FLOW.find(f => f.key === blockIntensite(b, intensiteByDate))?.ironMg)
    .filter(v => v != null)
  if (!vals.length) return null
  return Math.round(vals.reduce((s, v) => s + v, 0) / vals.length)
}

// ── Règles abondantes : quand en parler à un médecin ───────────────────────
// Repères du NHS : plus de 7 jours, protection à changer toutes les 1 à 2 h,
// caillots de plus de 2,5 cm, double protection. S'y ajoute un flux noté
// « abondant » sur au moins 2 des 3 derniers cycles. Valable aussi sous
// contraception. Affiché pendant les règles et les 3 jours qui suivent.
// Renvoie { reasons: string[], message } ou null ; ne pose pas de diagnostic.
export const HEAVY_PERIOD_MAX_DAYS = 7
export function heavyPeriodNotice(dateStr, days, { intensiteByDate = {}, symptomesByDate = {} } = {}, cfg) {
  if (!mergeCycleSettings(cfg).enabled) return null
  const blocks = periodBlocks((days || []).filter(d => d && d <= dateStr))
  const block = blocks[blocks.length - 1]
  if (!block || daysBetween(block.end, dateStr) > 3) return null

  const reasons = []
  if (block.length > HEAVY_PERIOD_MAX_DAYS) reasons.push(`tes règles durent depuis ${block.length} jours`)
  const signs = new Set()
  for (let d = block.start; d <= block.end; d = addDays(d, 1)) for (const s of symptomesByDate[d] || []) signs.add(s)
  if (signs.has('protection_1h')) reasons.push('tu dois changer de protection toutes les 1 à 2 heures')
  if (signs.has('gros_caillots')) reasons.push('tu as noté de gros caillots')
  if (signs.has('double_protection')) reasons.push('une seule protection ne suffit pas')
  const heavy = blocks.slice(-3).filter(b => {
    for (let d = b.start; d <= b.end; d = addDays(d, 1)) if (intensiteByDate[d] === 'abondant') return true
    return false
  }).length
  if (heavy >= 2) reasons.push(`ton flux a été abondant sur ${heavy} de tes 3 derniers cycles`)
  if (!reasons.length) return null

  if (daysBetween(block.end, dateStr) > 0 && block.length > HEAVY_PERIOD_MAX_DAYS) reasons[0] = `tes règles ont duré ${block.length} jours`
  const list = reasons.length === 1 ? reasons[0] : `${reasons.slice(0, -1).join(', ')} et ${reasons[reasons.length - 1]}`
  return {
    reasons,
    message: `${list.charAt(0).toUpperCase()}${list.slice(1)}. Parles-en à un médecin ou à une sage-femme : des règles abondantes se soignent et peuvent vider tes réserves de fer, ce qui se vérifie par une prise de sang (ferritine).`,
    urgent: signs.has('protection_1h'),
  }
}

// Pour la phase courante : les nutriments à privilégier, chacun avec les
// aliments des FAVORIS de l'utilisatrice qui en contiennent le plus (pour 100 g).
// `favorites` = lignes de la table `favoris` (voir useFavorites). Renvoie []
// si rien à montrer — l'appelant s'en sert aussi pour décider s'il y a du
// contenu à déplier. `opts.ironLoss` (mg) nuance le conseil « fer » (Palier 7).
export function cycleNutrientRows(phase, favorites, cfg, opts = {}) {
  const perNutrient = opts.perNutrient || 6
  const focus = microFocusForPhase(phase, cfg)
  if (!focus.length) return []
  return focus
    .map(f => ({
      ...f,
      hint: (f.key === 'fer' && opts.ironLoss != null)
        ? `Environ ${opts.ironLoss} mg de fer perdus sur ce cycle. ${f.hint}`
        : f.hint,
      foods: (favorites || [])
        .map(fav => ({
          id: fav.id,
          name: fav.food_data?.alim_nom || fav.food_name || '',
          val: Number(fav.food_data?.[f.key]) || 0,
        }))
        .filter(x => x.val > 0 && x.name)
        .sort((a, b) => b.val - a.val)
        .slice(0, perNutrient),
    }))
    .filter(r => r.foods.length > 0)
}

// ── Palier 3 : ajustement énergétique lutéal (opt-in) ──────────────────────
// Delta (kcal) à ajouter à l'objectif du jour pour une phase donnée, selon les
// réglages. 0 si non applicable. Données modestes : environ 30 à 120 kcal/j de dépense en plus en phase lutéale
// (voir docs/cycle-menstruel.md §2).
export function energyDeltaForPhase(phase, cfg) {
  const s = mergeCycleSettings(cfg)
  if (!s.enabled || s.sous_contraception || !s.appliquer_delta_energie) return 0
  if (phase !== 'luteale') return 0
  const d = Number(s.delta_energie_luteale_kcal)
  return Number.isFinite(d) ? Math.round(d) : 0
}

// Renvoie `settings` avec `goal_kcal` ajusté du delta de phase pour `dateStr`.
// Objet inchangé (même référence) si aucun ajustement. Quand un ajustement
// s'applique, `_cycleKcalDelta` et `_cyclePhase` sont ajoutés pour l'affichage.
// Ne touche QUE goal_kcal : les macros ne sont pas recalculées (le nudge macros
// reste indicatif, voir la page d'info).
export function cycleAdjustedSettings(settings, days, dateStr) {
  const cfg = settings?.cycle
  const phase = (cfg?.enabled && Array.isArray(days) && days.length)
    ? phaseForDate(dateStr, days, cfg)
    : 'inconnue'
  const delta = energyDeltaForPhase(phase, cfg)
  if (!delta) return settings
  return {
    ...settings,
    goal_kcal: Math.max(0, Math.round((settings.goal_kcal || 0) + delta)),
    _cycleKcalDelta: delta,
    _cyclePhase: phase,
  }
}

// ── Palier 6 : import manuel de dates de règles ───────────────────────────
// Parse un texte collé (une app tierce ne pouvant pas exporter directement,
// l'utilisatrice colle une liste). Accepte, séparés par retours à la ligne,
// virgules ou points-virgules : des dates isolées (YYYY-MM-DD, JJ/MM/AAAA,
// JJ/MM/AA, avec / . ou -) et des plages ("03/08/2026 - 07/08/2026",
// "… au …", "… to …") étendues jour par jour (max 40 j).
function _mkDate(y, mo, d) {
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null
  const dt = new Date(y, mo - 1, d, 12, 0, 0, 0)
  if (dt.getMonth() !== mo - 1 || dt.getDate() !== d) return null // ex. 31/02
  return fmt(dt)
}
function _parseOneDate(raw) {
  const s = (raw || '').trim()
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  if (m) return _mkDate(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2,4})$/)
  if (m) {
    let y = +m[3]
    if (y < 100) y += 2000
    return _mkDate(y, +m[2], +m[1])
  }
  return null
}
export function parsePeriodDatesInput(text) {
  const tokens = String(text || '').split(/[\n,;]+/).map(t => t.trim()).filter(Boolean)
  const dates = new Set()
  const errors = []
  for (const tok of tokens) {
    const parts = tok.split(/\s+(?:to|au|jusqu'au|jusqu’au|–|—|-|→)\s+/i)
    if (parts.length === 2) {
      const a = _parseOneDate(parts[0])
      const b = _parseOneDate(parts[1])
      if (a && b && a <= b && daysBetween(a, b) <= 40) {
        let cur = a
        while (cur <= b) { dates.add(cur); cur = addDays(cur, 1) }
        continue
      }
      errors.push(tok)
      continue
    }
    const d = _parseOneDate(tok)
    if (d) dates.add(d)
    else errors.push(tok)
  }
  return { dates: [...dates].sort(), errors }
}

// "3–7 sept." à partir de deux 'YYYY-MM-DD'.
export function formatPredictionWindow(fromStr, toStr) {
  const from = parseYMD(fromStr)
  const to = parseYMD(toStr)
  const dayFrom = from.getDate()
  const sameMonth = from.getMonth() === to.getMonth()
  const monthTo = to.toLocaleDateString('fr-FR', { month: 'short' })
  if (sameMonth) return `${dayFrom}–${to.getDate()} ${monthTo}`
  const monthFrom = from.toLocaleDateString('fr-FR', { month: 'short' })
  return `${dayFrom} ${monthFrom} – ${to.getDate()} ${monthTo}`
}

// "3–7 août 2026" / "28 juil. – 2 août 2026" pour un bloc de règles.
export function formatDateRange(fromStr, toStr) {
  const from = parseYMD(fromStr)
  const to = parseYMD(toStr)
  const year = to.getFullYear()
  if (fromStr === toStr) {
    return `${from.getDate()} ${to.toLocaleDateString('fr-FR', { month: 'long' })} ${year}`
  }
  const sameMonth = from.getMonth() === to.getMonth()
  const monthTo = to.toLocaleDateString('fr-FR', { month: 'long' })
  if (sameMonth) return `${from.getDate()}–${to.getDate()} ${monthTo} ${year}`
  const monthFrom = from.toLocaleDateString('fr-FR', { month: 'short' })
  return `${from.getDate()} ${monthFrom} – ${to.getDate()} ${to.toLocaleDateString('fr-FR', { month: 'short' })} ${year}`
}
