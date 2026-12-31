import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { Apple, ChevronRight, Droplet, Plus, Shuffle } from 'lucide-react'
import { useAuth } from '../lib/AuthContext'
import { useBackButton } from '../hooks/useBackButton'
import { useComplementFoodIds } from '../hooks/useComplementFoodIds'
import { COMPLEMENT_CATEGORY } from '../lib/foodCategories'
import { scaleFood } from '../lib/nutrients'
import { todayStr } from '../lib/dates'
import {
  WAIT_MIN, addHunger, pickSnacks, readSnack, recurringHunger, snackCandidates, subscribeSnack, writeSnack,
} from '../lib/snack'
import AddToJournalSheet from './AddToJournalSheet'

// ─────────────────────────────────────────────────────────────────────────────
// SnackCard — « J'ai un petit creux » (page du jour, aujourd'hui seulement).
// Une question (vraie faim ou envie soudaine), une attente facultative, puis
// trois collations tirées des favoris. Règles dans src/lib/snack.js.
//
// Props :
//   dateStr, favorites, fodmapEnabled
//   onAddEntry(entry) — ajoute au journal
//   onAddWater(ml)    — ajoute un verre d'eau
// ─────────────────────────────────────────────────────────────────────────────

export function useSnackState() {
  const { user } = useAuth()
  const state = useSyncExternalStore(subscribeSnack, () => readSnack(user?.id))
  return [state, (patch) => writeSnack(user?.id, patch)]
}

const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() }
const text = { fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }
const g1 = (x) => `${Math.round(x)} g`

function ChoiceButton({ title, hint, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', fontFamily: 'var(--font)', padding: '13px 14px', marginTop: 8, borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--white)' }}
    >
      <span style={{ flex: 1 }}>
        <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{title}</span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.4, marginTop: 1 }}>{hint}</span>
      </span>
      <ChevronRight size={16} color="var(--text-hint)" style={{ flexShrink: 0 }} />
    </button>
  )
}

function Ideas({ candidates, fodmapEnabled, recurring, onPick }) {
  const [nonce, setNonce] = useState(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const ideas = useMemo(() => pickSnacks(candidates), [candidates, nonce])
  return (
    <>
      {recurring && (
        <div style={{ background: 'var(--green-light)', color: 'var(--green-dark)', borderRadius: 'var(--radius-sm)', padding: '10px 12px', fontSize: 12.5, lineHeight: 1.5, marginBottom: 10 }}>
          Tu as souvent faim vers cette heure. Ton {recurring.meal} est peut-être trop léger : essaie d’y ajouter des protéines (œuf, poisson, volaille, yaourt) et des fibres (légumes, pain complet).
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ ...text, flex: 1 }}>
          {ideas.length ? `Dans tes favoris, avec des fibres ou des protéines, ${fodmapEnabled ? 'une charge glycémique faible et peu de FODMAP' : 'et une charge glycémique faible'} :` : 'Aucun de tes favoris ne convient pour l’instant.'}
        </div>
        {candidates.length > ideas.length && (
          <button className="btn-icon" aria-label="Proposer d’autres collations" onClick={() => setNonce(n => n + 1)} style={{ color: 'var(--text-muted)', flexShrink: 0 }}><Shuffle size={16} /></button>
        )}
      </div>
      {ideas.map(s => (
        <button
          key={s.food.alim_nom}
          onClick={() => onPick(s)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left', fontFamily: 'var(--font)', background: 'var(--gray-bg)', borderRadius: 'var(--radius-sm)', padding: '11px 12px', marginTop: 8 }}
        >
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ display: 'block', fontSize: 14, fontWeight: 600, color: 'var(--text)' }}>{s.food.alim_nom}</span>
            <span style={{ display: 'block', fontSize: 12, color: 'var(--text-muted)', marginTop: 1 }}>
              {[g1(s.grams), s.prot >= 5 && `${g1(s.prot)} de protéines`, s.fibres >= 2.5 && `${g1(s.fibres)} de fibres`].filter(Boolean).join(' · ')}
            </span>
          </span>
          <Plus size={16} color="var(--green-dark)" style={{ flexShrink: 0 }} />
        </button>
      ))}
      {ideas.length < 3 && (
        <div style={{ ...text, marginTop: 10 }}>
          D’autres idées simples : une carotte à croquer, un œuf dur, une petite poignée de noix. Ajoute aux favoris ce que tu aimes, je te le proposerai ici.
        </div>
      )}
      <div style={{ ...text, fontSize: 12, marginTop: 12 }}>Assieds-toi, prends ton temps, et mange à ta faim.</div>
    </>
  )
}

function SnackSheet({ step, setStep, waitUntil, onHungry, onWait, onStopWait, onEat, onAddWater, onClose, children }) {
  useBackButton(onClose)
  const waiting = waitUntil && waitUntil > Date.now()
  const [watered, setWatered] = useState(false)
  const title = { ask: 'J’ai un petit creux', urge: waitUntil && !waiting ? 'Alors, toujours envie ?' : 'Une envie soudaine', ideas: 'Des idées de collation' }[step]
  return (
    <div className="modal-backdrop" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="modal-sheet">
        <div className="modal-handle" />
        <div style={{ fontSize: 17, fontWeight: 700, marginBottom: 8 }}>{title}</div>

        {step === 'ask' && (
          <>
            <div style={text}>Comment la faim est-elle arrivée ?</div>
            <ChoiceButton title="Doucement" hint="La faim monte, un peu comme avant un repas" onClick={onHungry} />
            <ChoiceButton title="D’un coup" hint="Une envie soudaine, souvent d’un aliment précis" onClick={() => setStep('urge')} />
          </>
        )}

        {step === 'urge' && (
          <>
            <div style={text}>
              {waitUntil && !waiting
                ? 'Si l’envie est passée, tant mieux. Si elle est encore là, mange, tout simplement.'
                : 'Une envie soudaine passe souvent en 5 à 10 minutes. Tu peux boire un verre d’eau, marcher un peu ou appeler quelqu’un. Et si tu préfères manger maintenant, c’est très bien aussi.'}
            </div>
            {!waitUntil && (
              <button className="btn-primary" style={{ marginTop: 14 }} onClick={onWait}>J’attends {WAIT_MIN} minutes</button>
            )}
            {!watered && !(waitUntil && !waiting) && (
              <button
                onClick={() => { setWatered(true); onAddWater(250) }}
                style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 12, marginTop: 8, borderRadius: 'var(--radius-sm)', border: '1px solid var(--border)', background: 'var(--white)', fontFamily: 'var(--font)', fontSize: 14, fontWeight: 600, color: 'var(--blue)' }}
              >
                <Droplet size={15} /> Noter un verre d’eau
              </button>
            )}
            {watered && <div style={{ ...text, textAlign: 'center', marginTop: 10 }}>✓ Verre d’eau ajouté</div>}
            {waitUntil && <button className="btn-primary" style={{ marginTop: 14 }} onClick={onStopWait}>C’est passé</button>}
            <button className="btn-ghost" style={{ width: '100%', textAlign: 'center', marginTop: 6 }} onClick={onEat}>Voir des idées de collation</button>
            <div style={{ ...text, fontSize: 12, marginTop: 10 }}>
              Si tu manges souvent sans pouvoir t’arrêter, ou si ces envies te font souffrir, parles-en à un médecin. Ce n’est pas une question de volonté.
            </div>
          </>
        )}

        {step === 'ideas' && children}

        <button className="btn-ghost" style={{ width: '100%', textAlign: 'center', marginTop: 6 }} onClick={onClose}>Fermer</button>
      </div>
    </div>
  )
}

export default function SnackCard({ dateStr, favorites, fodmapEnabled, onAddEntry, onAddWater }) {
  const [state, patch] = useSnackState()
  const complementIds = useComplementFoodIds()
  const [step, setStep] = useState(null) // null | 'ask' | 'urge' | 'ideas'
  const [recurring, setRecurring] = useState(null)
  const [add, setAdd] = useState(null) // { food, qty, date, meal, saving } | null
  const [, tick] = useState(0)

  // Une attente oubliée depuis plus de 2 h n'a plus de sens.
  const waitUntil = state.waitUntil && Date.now() - state.waitUntil < 2 * 3600e3 ? state.waitUntil : null
  const left = waitUntil ? Math.ceil((waitUntil - Date.now()) / 60000) : 0
  useEffect(() => {
    if (!waitUntil || waitUntil <= Date.now()) return undefined
    const t = setInterval(() => tick(n => n + 1), 15000)
    return () => clearInterval(t)
  }, [waitUntil])

  const candidates = useMemo(() => (step !== 'ideas' ? [] : snackCandidates(
    favorites
      .filter(f => !(f.food_source === 'custom' && complementIds.has(f.food_ref_id)))
      .map(f => f.food_data)
      .filter(f => f && f.categorie !== COMPLEMENT_CATEGORY),
    { fodmap: fodmapEnabled },
  )), [step, favorites, complementIds, fodmapEnabled])

  const hungry = () => {
    const min = nowMinutes()
    const log = addHunger(state.log, todayStr(), min)
    patch({ log })
    setRecurring(recurringHunger(log, todayStr(), min))
    setStep('ideas')
  }
  const close = () => { setStep(null); setRecurring(null) }

  const confirmAdd = async () => {
    const q = parseFloat(add.qty)
    if (!(q > 0) || add.saving) return
    setAdd(a => ({ ...a, saving: true }))
    await onAddEntry({ meal: add.meal, ...scaleFood(add.food, q) })
    setAdd(null)
  }

  return (
    <>
      <button
        className="card"
        onClick={() => setStep(waitUntil ? 'urge' : 'ask')}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px', textAlign: 'left', fontFamily: 'var(--font)' }}
      >
        <Apple size={17} color="var(--green)" style={{ flexShrink: 0 }} />
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>
          {!waitUntil ? 'J’ai un petit creux' : left > 0 ? `Encore ${left} min d’attente` : 'Alors, toujours envie ?'}
        </span>
        <ChevronRight size={16} color="var(--text-hint)" style={{ flexShrink: 0 }} />
      </button>

      {/* Portals : la carte vit dans le slider de jours (voir CLAUDE.md). */}
      {step && createPortal(
        <SnackSheet
          step={step}
          setStep={setStep}
          waitUntil={waitUntil}
          onHungry={hungry}
          onWait={() => { patch({ waitUntil: Date.now() + WAIT_MIN * 60000 }); close() }}
          onStopWait={() => { patch({ waitUntil: null }); close() }}
          onEat={() => { patch({ waitUntil: null }); setStep('ideas') }}
          onAddWater={onAddWater}
          onClose={close}
        >
          <Ideas
            candidates={candidates}
            fodmapEnabled={fodmapEnabled}
            recurring={recurring}
            onPick={(s) => { close(); setAdd({ food: s.food, qty: String(s.grams), date: dateStr, meal: 'Collation', saving: false }) }}
          />
        </SnackSheet>,
        document.body,
      )}

      {add && createPortal(
        <AddToJournalSheet
          nom={add.food.alim_nom}
          qty={add.qty}
          onQtyChange={v => setAdd(a => ({ ...a, qty: v }))}
          journalDate={add.date}
          onDateChange={v => setAdd(a => ({ ...a, date: v }))}
          journalMeal={add.meal}
          onMealChange={v => setAdd(a => ({ ...a, meal: v }))}
          onConfirm={confirmAdd}
          onClose={() => setAdd(null)}
        />,
        document.body,
      )}
    </>
  )
}
