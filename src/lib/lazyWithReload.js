import { lazy } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// lazyWithReload — React.lazy pour les écrans chargés à la demande.
//
// Après une mise en ligne, une app restée ouverte demande encore les anciens
// fichiers, qui n'existent plus : l'import échoue. On recharge alors l'app une
// fois pour récupérer la nouvelle version. Si l'échec se répète juste après (ou
// hors connexion), on laisse l'erreur remonter à l'ErrorBoundary plutôt que de
// recharger en boucle.
//
// Le composant renvoyé expose `preload()`, qui télécharge l'écran à l'avance
// et ignore les échecs.
// ─────────────────────────────────────────────────────────────────────────────

const RELOAD_KEY = 'chunk_reload_at'
const RELOAD_COOLDOWN_MS = 60_000

function reloadOnce() {
  if (navigator.onLine === false) return false
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY)) || 0
    if (Date.now() - last < RELOAD_COOLDOWN_MS) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    return false // sans mémoire de session, impossible d'éviter une boucle
  }
  window.location.reload()
  return true
}

export function lazyWithReload(load) {
  const Component = lazy(() => load().catch(error => {
    // Promesse laissée en attente : la page est en train de se recharger.
    if (reloadOnce()) return new Promise(() => {})
    throw error
  }))
  Component.preload = () => load().catch(() => {})
  return Component
}
