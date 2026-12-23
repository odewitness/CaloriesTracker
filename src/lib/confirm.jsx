import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

// ─────────────────────────────────────────────────────────────────────────────
// useConfirm — demande une confirmation avant un geste irréversible.
//
//   const confirm = useConfirm()
//   if (!await confirm({ title: 'Supprimer « Courses » ?', message: '…' })) return
//
// Options : title, message (optionnel), confirmLabel ('Supprimer' par défaut).
// Renvoie true si la personne confirme, false si elle annule.
// ─────────────────────────────────────────────────────────────────────────────

const ConfirmContext = createContext(null)

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null) // { title, message, confirmLabel, resolve }

  const confirm = useCallback((options) => new Promise(resolve => {
    setRequest(previous => {
      previous?.resolve(false)
      return { ...options, resolve }
    })
  }), [])

  const answer = useCallback((value) => {
    request?.resolve(value)
    setRequest(null)
  }, [request])

  // Retour arrière ou Échap = annuler. On écoute seulement, sans ajouter
  // d'entrée d'historique (contrairement à useBackButton) : la fenêtre du
  // dessous gère déjà le retour.
  useEffect(() => {
    if (!request) return
    const cancel = () => answer(false)
    const onKey = (e) => { if (e.key === 'Escape') cancel() }
    window.addEventListener('popstate', cancel)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', cancel)
      window.removeEventListener('keydown', onKey)
    }
  }, [request, answer])

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && createPortal(
        <div className="modal-backdrop" style={{ zIndex: 400 }} onClick={() => answer(false)}>
          <div className="modal-sheet" role="alertdialog" aria-modal="true" aria-label={request.title} onClick={e => e.stopPropagation()}>
            <div className="modal-handle" />
            <h2 style={{ fontSize: 17, fontWeight: 700, marginBottom: 6, overflowWrap: 'anywhere' }}>{request.title}</h2>
            {request.message && (
              <div style={{ fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.5 }}>{request.message}</div>
            )}
            <button className="btn-primary" style={{ background: 'var(--coral)', marginTop: 16 }} onClick={() => answer(true)}>
              {request.confirmLabel || 'Supprimer'}
            </button>
            <button className="btn-ghost" style={{ width: '100%', textAlign: 'center', marginTop: 6 }} onClick={() => answer(false)}>
              Annuler
            </button>
          </div>
        </div>,
        document.body,
      )}
    </ConfirmContext.Provider>
  )
}

export const useConfirm = () => useContext(ConfirmContext)
