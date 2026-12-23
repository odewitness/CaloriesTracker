import React, { Suspense, useState, useEffect, useRef } from 'react'
import { Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { ToastProvider } from './lib/toast'
import { ConfirmProvider } from './lib/confirm'
import { AuthProvider, useAuth } from './lib/AuthContext'
import { useProfile } from './hooks/useProfile'
import AuthPage from './pages/AuthPage'
import ResetPasswordPage from './pages/ResetPasswordPage'
import TodayPage from './pages/TodayPage'
import Loader from './components/Loader'
import ErrorBoundary from './components/ErrorBoundary'
import ConnectionBanner from './components/ConnectionBanner'
import Avatar from './components/Avatar'
import { lazyWithReload } from './lib/lazyWithReload'
import { useFriends } from './hooks/useFriends'
import { useSocialNotifications } from './hooks/useSocialNotifications'
import { TodayHeaderProvider, useTodayHeaderInfo, useTodayShortcuts } from './lib/TodayHeaderContext'
import { fmt, dateLabel } from './lib/dates'

// Seule la page du jour est dans le premier téléchargement ; les autres écrans
// arrivent ensuite, en arrière-plan (voir le préchargement dans AppShell).
const ManualPage = lazyWithReload(() => import('./pages/ManualPage'))
const ShoppingListPage = lazyWithReload(() => import('./pages/ShoppingListPage'))
const HistoryPage = lazyWithReload(() => import('./pages/HistoryPage'))
const ProfilePage = lazyWithReload(() => import('./pages/ProfilePage'))
const CalendarPage = lazyWithReload(() => import('./pages/CalendarPage'))
const WhatsNewPage = lazyWithReload(() => import('./pages/WhatsNewPage'))
const MeasurementsPage = lazyWithReload(() => import('./pages/MeasurementsPage'))
const SocialPage = lazyWithReload(() => import('./pages/SocialPage'))
const ExplorerPage = lazyWithReload(() => import('./pages/ExplorerPage'))
const CycleInfoPage = lazyWithReload(() => import('./pages/CycleInfoPage'))
const LAZY_PAGES = [ManualPage, ShoppingListPage, HistoryPage, ProfilePage, CalendarPage,
  WhatsNewPage, MeasurementsPage, SocialPage, ExplorerPage, CycleInfoPage]

const PRELOAD_DELAY_MS = 2500

const WHATSNEW_SEEN_KEY = 'whatsnew_last_seen'

// Pages affichées par-dessus un onglet. Ouvertes directement (notification, lien,
// actualisation), elles n'ont pas de route de fond : on met la page du jour.
const OVERLAY_PATHS = ['/profile', '/calendar', '/explorer', '/whatsnew', '/mensurations', '/cycle-infos', '/social']
const DEFAULT_BACKGROUND = { pathname: '/today', search: '', hash: '', state: null, key: 'overlay-background' }

const TABS = [
  { path: '/today',    label: "Aujourd'hui", icon: HomeIcon },
  { path: '/manual',   label: 'Mes aliments', icon: PencilIcon },
  { path: '/courses',  label: 'Courses',     icon: CartIcon },
  { path: '/history',  label: 'Historique',  icon: ChartIcon },
]

function HomeIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
      <polyline points="9 22 9 12 15 12 15 22"/>
    </svg>
  )
}

function PencilIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
    </svg>
  )
}

function CartIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="21" r="1"/>
      <circle cx="20" cy="21" r="1"/>
      <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
    </svg>
  )
}

function ChartIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10"/>
      <line x1="12" y1="20" x2="12" y2="4"/>
      <line x1="6"  y1="20" x2="6"  y2="14"/>
    </svg>
  )
}

// Icône de secours pour le bouton profil (utilisée quand on n'a pas encore
// de prénom/nom pour afficher des initiales).
function ProfileIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
      <circle cx="12" cy="7" r="4"/>
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18"/>
      <line x1="6" y1="6" x2="18" y2="18"/>
    </svg>
  )
}

function CalendarButtonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  )
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
    </svg>
  )
}

// Boussole : l'explorateur sert à s'orienter dans la base Ciqual pour trouver
// des aliments répondant à un besoin nutritionnel, pas à chercher un aliment
// précis (ça, c'est la loupe de l'ajout au journal).
function ExplorerButtonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10"/>
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>
    </svg>
  )
}

// Trois points : bascule de la barre de raccourcis du jour (exclure le jour,
// relevé poids, planifier un repas…). Uniquement visible sur la page du jour.
function QuickActionsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" stroke="none">
      <circle cx="5" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="19" cy="12" r="2" />
    </svg>
  )
}

function SocialButtonIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
      <circle cx="9" cy="7" r="4"/>
      <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
      <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
    </svg>
  )
}

// Date du jour affichée dans l'espace à gauche du bandeau, uniquement quand
// TodayPage est la page active (voir TodayHeaderContext) — reflète la date
// en cours de prévisualisation pendant un swipe. Cliquable pour revenir à
// aujourd'hui quand on n'y est pas déjà.
function HeaderDateBlock() {
  const { active, date, onNavigate } = useTodayHeaderInfo()
  if (!active || !date) return <div />

  const isToday = fmt(date) === fmt(new Date())
  return (
    <button
      onClick={() => !isToday && onNavigate(0)}  // 0 = retour aujourd'hui
      style={{ textAlign: 'left', minWidth: 0, overflow: 'hidden' }}
    >
      <div style={{ fontWeight: 700, fontSize: 15, color: isToday ? 'var(--text)' : 'var(--green)', textTransform: 'capitalize', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
        {dateLabel(date)}{!isToday && ' ↩'}
      </div>
      <div style={{ fontSize: 11, color: 'var(--text-hint)', whiteSpace: 'nowrap' }}>
        {date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}
      </div>
    </button>
  )
}

// Bouton rond en haut à droite : ouvre ProfilePage en plein écran par-dessus
// l'app, sans occuper d'onglet dans la bottom nav.
// hidden=true → le bandeau se rétracte (scroll vers le bas), voir handleScroll.
function ProfileButton({ onClick, onCalendarClick, onWhatsNewClick, onSocialClick, onExplorerClick, hasUnreadNews, hasFriendRequests, hidden }) {
  const { user } = useAuth()
  const { profile } = useProfile()
  const { active: onTodayPage } = useTodayHeaderInfo()
  const { open: shortcutsOpen, toggle: toggleShortcuts } = useTodayShortcuts()
  const initials = ((profile?.prenom?.[0] || '') + (profile?.nom?.[0] || '')).toUpperCase()
    || (user?.email?.[0] || '').toUpperCase()
  const nameForAvatar = `${profile?.prenom || ''} ${profile?.nom || ''}`.trim() || user?.email || ''

  return (
    <div className={`top-bar${hidden ? ' top-bar-hidden' : ''}`}>
      <HeaderDateBlock />
      <div className="top-bar-icons">
        {onTodayPage && (
          <button
            className={`profile-avatar-btn${shortcutsOpen ? ' profile-avatar-btn-on' : ''}`}
            onClick={toggleShortcuts}
            aria-label="Raccourcis du jour"
            aria-pressed={shortcutsOpen}
          >
            <QuickActionsIcon />
          </button>
        )}
        <button className="profile-avatar-btn" onClick={onExplorerClick} aria-label="Explorer les aliments">
          <ExplorerButtonIcon />
        </button>
        <button className="profile-avatar-btn" onClick={onCalendarClick} aria-label="Calendrier">
          <CalendarButtonIcon />
        </button>
        <button className="profile-avatar-btn" onClick={onSocialClick} aria-label="Amies" style={{ position: 'relative' }}>
          <SocialButtonIcon />
          {hasFriendRequests && <span className="notif-dot" />}
        </button>
        <button className="profile-avatar-btn" onClick={onWhatsNewClick} aria-label="Nouveautés" style={{ position: 'relative' }}>
          <BellIcon />
          {hasUnreadNews && <span className="notif-dot" />}
        </button>
        <button
          className="profile-avatar-btn"
          onClick={onClick}
          aria-label="Profil"
          style={profile?.avatar_updated_at ? { padding: 0, overflow: 'hidden' } : undefined}
        >
          {profile?.avatar_updated_at
            ? <Avatar userId={user?.id} name={nameForAvatar} size={36} version={profile.avatar_updated_at} />
            : (initials ? initials : <ProfileIcon />)}
        </button>
      </div>
    </div>
  )
}

function AppShell({ onReload }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { incomingRequests } = useFriends()
  const { hasUnseen: hasSocialActivity, items: socialItems, loading: socialLoading, markSeen: markSocialSeen } = useSocialNotifications()

  // Le profil et le calendrier s'ouvrent comme des routes "par-dessus" la
  // route de fond (pattern React Router du modal avec sa propre URL) : on
  // mémorise dans le state de navigation la route affichée EN DESSOUS, pour
  // continuer à la rendre pendant que la modale est ouverte. Si l'utilisateur
  // arrive directement sur une de ces pages (notification, lien,
  // rechargement), il n'y a pas de backgroundLocation → on affiche la page du
  // jour en dessous.
  const openedFromTab = !!location.state?.backgroundLocation
  const backgroundLocation = location.state?.backgroundLocation
    || (OVERLAY_PATHS.includes(location.pathname) ? DEFAULT_BACKGROUND : undefined)
  const activePath = (backgroundLocation || location).pathname

  // Header qui se cache au scroll vers le bas, réapparaît vers le haut (ou
  // en haut de page). onScrollCapture sur le conteneur des pages permet de
  // détecter le scroll même si c'est le .page-content d'une page enfant qui
  // scrolle réellement (le scroll ne "bubble" pas nativement en DOM, mais
  // React capture les events des descendants avec onScrollCapture).
  const [headerHidden, setHeaderHidden] = useState(false)
  const lastScrollTop = useRef(0)
  // Le header (.top-bar) est un enfant flex DANS LE FLUX : le rétracter agrandit
  // la zone qui scrolle (clientHeight ↑ → maxScroll ↓). Quand on est près du
  // bas, le navigateur ré-abaisse alors scrollTop de force pour rester dans les
  // bornes, ce qui émet des events scroll parasites au signe inversé → le
  // header re-apparaît → la zone rétrécit → nouvel ajustement → clignotement.
  // On neutralise ce cycle : après tout basculement, on ignore la DIRECTION du
  // scroll pendant la durée de la transition CSS (.22s).
  const suppressDirUntil = useRef(0)

  const setHeaderHiddenSafe = (v) => {
    if (headerHidden === v) return
    suppressDirUntil.current = Date.now() + 260
    setHeaderHidden(v)
  }

  // On repart d'un header visible et d'un scroll à 0 à chaque changement
  // d'onglet, pour éviter un état incohérent avec la position de scroll
  // de la nouvelle page.
  useEffect(() => {
    setHeaderHidden(false)
    lastScrollTop.current = 0
    suppressDirUntil.current = 0
  }, [activePath])

  const handleScroll = (e) => {
    const maxScroll = Math.max(0, e.target.scrollHeight - e.target.clientHeight)
    // scrollTop bridé à [0, maxScroll] : le rebond élastique (trackpad/iOS) le
    // fait sinon osciller au-delà de ces bornes, inversant le signe du delta.
    const top = Math.min(Math.max(e.target.scrollTop, 0), maxScroll)
    const delta = top - lastScrollTop.current
    lastScrollTop.current = top   // toujours à jour, même pendant la fenêtre de neutralisation

    if (top <= 4) { setHeaderHiddenSafe(false); return }   // tout en haut → toujours visible
    if (Date.now() < suppressDirUntil.current) return       // transition en cours → on ignore la direction
    if (maxScroll - top <= 12) return                       // collé au bas → zone de rebond, on ne bascule pas
    if (delta > 6) setHeaderHiddenSafe(true)                // scroll vers le bas → se cache
    else if (delta < -6) setHeaderHiddenSafe(false)         // scroll vers le haut → réapparaît
  }

  const goToTab = (path) => { if (activePath !== path) navigate(path) }
  const openOverlay = (path) => navigate(path, { state: { backgroundLocation: backgroundLocation || location } })
  const closeOverlay = () => (openedFromTab ? navigate(-1) : navigate('/today', { replace: true }))

  // Petit point rouge sur la cloche tant que la dernière entrée du
  // changelog n'a pas été vue (comparaison de dates via localStorage).
  // Le changelog est lourd : il est chargé à part, sans retarder l'ouverture.
  const [latestNewsKey, setLatestNewsKey] = useState(null)
  const [hasUnreadNews, setHasUnreadNews] = useState(false)
  useEffect(() => {
    let cancelled = false
    import('./lib/changelog').then(({ getLatestChangelogKey }) => {
      if (cancelled) return
      const key = getLatestChangelogKey()
      setLatestNewsKey(key)
      try { setHasUnreadNews(localStorage.getItem(WHATSNEW_SEEN_KEY) !== key) } catch { /* ignore */ }
    }).catch(() => { /* pas de pastille cette fois-ci */ })
    return () => { cancelled = true }
  }, [])

  // Télécharge les autres écrans une fois la page du jour affichée, pour que
  // les onglets s'ouvrent ensuite sans attente.
  useEffect(() => {
    const timer = setTimeout(() => LAZY_PAGES.forEach(page => page.preload()), PRELOAD_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  const openWhatsNew = () => {
    openOverlay('/whatsnew')
    if (latestNewsKey) {
      try { localStorage.setItem(WHATSNEW_SEEN_KEY, latestNewsKey) } catch { /* ignore */ }
    }
    setHasUnreadNews(false)
  }

  // L'activité sociale (réactions/commentaires/réponses reçus) n'est marquée
  // vue que lorsque l'utilisatrice ouvre spécifiquement l'onglet "Activité"
  // (voir markSeen passé à SocialPage) — pas juste à l'ouverture de la page,
  // pour que la pastille reste visible tant qu'elle n'a pas vraiment consulté
  // le détail. Les demandes d'amies, elles, restent indiquées tant qu'elles
  // n'ont pas été traitées (pas une histoire de "vu").
  const openSocial = () => {
    openOverlay('/social')
  }

  // Le calendrier s'ouvre PAR-DESSUS l'onglet actif sans le démonter (sa
  // route de fond reste rendue) — donc TodayPage garde son ancien useJournal
  // en mémoire même après un ajout/suppression/"marquer mangé" fait depuis
  // le calendrier. On force un remontage propre (nouvelles données) à la
  // fermeture, via un compteur utilisé comme key.
  const [journalVersion, setJournalVersion] = useState(0)
  const wasOnCalendar = useRef(false)
  useEffect(() => {
    const onCalendar = location.pathname === '/calendar'
    if (wasOnCalendar.current && !onCalendar) setJournalVersion(v => v + 1)
    wasOnCalendar.current = onCalendar
  }, [location.pathname])

  return (
    <TodayHeaderProvider>
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <ProfileButton
        onClick={() => openOverlay('/profile')}
        onCalendarClick={() => openOverlay('/calendar')}
        onExplorerClick={() => openOverlay('/explorer')}
        onWhatsNewClick={openWhatsNew}
        onSocialClick={openSocial}
        hasUnreadNews={hasUnreadNews}
        hasFriendRequests={incomingRequests.length > 0 || hasSocialActivity}
        hidden={headerHidden}
      />

      {/* overflow visible ici — c'est page-content qui scroll en interne */}
      <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto', overscrollBehavior: 'contain' }} onScrollCapture={handleScroll}>
        <ErrorBoundary label="cet écran" resetKey={activePath}>
          <Suspense fallback={<Loader />}>
          <Routes location={backgroundLocation || location}>
            <Route path="/today" element={<TodayPage key={journalVersion} />} />
            <Route path="/manual" element={<ManualPage />} />
            <Route path="/courses" element={<ShoppingListPage />} />
            <Route path="/history" element={<HistoryPage key={journalVersion} />} />
            <Route path="*" element={<Navigate to="/today" replace />} />
          </Routes>
          </Suspense>
        </ErrorBoundary>
      </div>

      <ConnectionBanner onRetry={onReload} />

      <nav className="bottom-nav">
        {TABS.map(t => {
          const Icon = t.icon
          const active = activePath === t.path
          return (
            <button key={t.path} className={`nav-item ${active ? 'active' : ''}`} onClick={() => goToTab(t.path)}>
              <Icon active={active} />
              <span>{t.label}</span>
            </button>
          )
        })}
      </nav>

      {backgroundLocation && (
        <ErrorBoundary label="cette fenêtre" overlay onClose={closeOverlay} resetKey={location.pathname}>
        <Suspense fallback={<div className="page-modal"><Loader /></div>}>
        <Routes>
          <Route path="/profile" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Profil</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <ProfilePage />
              </div>
            </div>
          } />
          <Route path="/calendar" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Calendrier</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <CalendarPage />
              </div>
            </div>
          } />
          <Route path="/explorer" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Explorer les aliments</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <ExplorerPage />
              </div>
            </div>
          } />
          <Route path="/whatsnew" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Nouveautés</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <WhatsNewPage />
              </div>
            </div>
          } />
          <Route path="/mensurations" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Poids & mensurations</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <MeasurementsPage />
              </div>
            </div>
          } />
          <Route path="/cycle-infos" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Cycle &amp; alimentation</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <CycleInfoPage />
              </div>
            </div>
          } />
          <Route path="/social" element={
            <div className="page-modal">
              <div className="page-modal-header">
                <h2>Amies</h2>
                <button className="btn-icon" onClick={closeOverlay} aria-label="Fermer">
                  <CloseIcon />
                </button>
              </div>
              <ConnectionBanner onRetry={onReload} />
              <div style={{ flex: 1, minHeight: 0, position: 'relative', overflowY: 'auto' }}>
                <SocialPage
                  hasUnseenActivity={hasSocialActivity}
                  activityItems={socialItems}
                  activityLoading={socialLoading}
                  markActivitySeen={markSocialSeen}
                />
              </div>
            </div>
          } />
        </Routes>
        </Suspense>
        </ErrorBoundary>
      )}
    </div>
    </TodayHeaderProvider>
  )
}

function Gate() {
  const { session, authLoading } = useAuth()
  // Changer la clé recrée les écrans, donc relance toutes les lectures.
  const [reloadCount, setReloadCount] = useState(0)

  if (authLoading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Loader />
      </div>
    )
  }

  return session ? <AppShell key={reloadCount} onReload={() => setReloadCount(n => n + 1)} /> : <AuthPage />
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <ConfirmProvider>
            <Routes>
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="*" element={<Gate />} />
            </Routes>
          </ConfirmProvider>
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  )
}