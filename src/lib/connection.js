import { useSyncExternalStore } from 'react'

// ─────────────────────────────────────────────────────────────────────────────
// État de la connexion à la base. Les hooks affichent une liste vide quand une
// lecture échoue : sans signal, une coupure ressemble à des données perdues.
// `createTrackedFetch` (branché dans lib/supabase.js) surveille toutes les
// lectures ; ConnectionBanner et EmptyState l'affichent.
// ─────────────────────────────────────────────────────────────────────────────

const RETRY_DELAY_MS = 800

let readFailed = false
const listeners = new Set()

export function setReadFailed(value) {
  if (readFailed === value) return
  readFailed = value
  listeners.forEach(notify => notify())
}
export const hasReadFailed = () => readFailed

function subscribe(notify) {
  listeners.add(notify)
  return () => listeners.delete(notify)
}
export const useReadFailed = () => useSyncExternalStore(subscribe, hasReadFailed)

// Heure du dernier enregistrement réussi ou tenté : sert à savoir si des
// données déjà affichées ont pu vieillir (voir DaySlot dans TodayPage).
let lastWriteAt = 0
export const getLastWriteAt = () => lastWriteAt

const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms))

// Enveloppe fetch : une lecture de table (GET) qui échoue est retentée une fois
// (coupure brève, réveil du téléphone), puis signalée. Les écritures ne sont
// jamais rejouées : elles pourraient être enregistrées deux fois.
export function createTrackedFetch(baseFetch, { retryDelayMs = RETRY_DELAY_MS } = {}) {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : (input?.url || String(input))
    const isRead = (init?.method || 'GET').toUpperCase() === 'GET' && url.includes('/rest/v1/')
    if (!isRead) {
      try {
        return await baseFetch(input, init)
      } finally {
        if (url.includes('/rest/v1/')) lastWriteAt = Date.now()
      }
    }

    const attempt = async () => {
      try {
        const response = await baseFetch(input, init)
        return { response, failed: response.status >= 500 }
      } catch (error) {
        if (error?.name === 'AbortError') throw error
        return { error, failed: true }
      }
    }

    let result = await attempt()
    if (result.failed) {
      await wait(retryDelayMs)
      result = await attempt()
    }
    if (result.failed) setReadFailed(true)
    if (result.error) throw result.error
    return result.response
  }
}
