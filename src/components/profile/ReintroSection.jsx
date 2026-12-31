import React, { useState } from 'react'
import { AlertTriangle, Check, ChevronRight, RotateCcw, Trash2 } from 'lucide-react'
import {
  REINTRO_TESTS, SYMPTOM_LEVELS, mergeReintro, reintroTest, reintroFood, runningTest, reintroResults, testStatus,
  startTest, takeDose, rateDose, undoDose, finishTest, removeTest, nextTestDate, strictPhase, resultText, toleratedDoses,
} from '../../lib/fodmapReintro'
import { todayStr, dateLabel } from '../../lib/dates'
import { digestiveSymptomLabel, symptomIntensityLabel } from '../../lib/stool'
import { useSymptomesDigestifsRange } from '../../hooks/useSelles'
import { useConfirm } from '../../lib/confirm'
import { SectionScreen, ToggleSwitch } from './primitives'

// Écran « Réintroduction guidée » (Profil > FODMAP, docs/fodmap.md §11).
// Tout est enregistré dans settings.fodmap.reintro ; les règles sont dans
// src/lib/fodmapReintro.js.

const text = { fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.55 }
const card = { marginBottom: 12, padding: '14px 16px' }
const linkBtn = { background: 'none', border: 'none', fontFamily: 'var(--font)', fontSize: 12.5, fontWeight: 600, color: 'var(--green)', padding: '8px 0', textAlign: 'left' }
const day = (d) => dateLabel(new Date(`${d}T00:00:00`))
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1)

function Warning({ children }) {
  return (
    <div style={{ display: 'flex', gap: 7, fontSize: 12.5, color: 'var(--amber)', fontWeight: 600, lineHeight: 1.45, marginTop: 8 }}>
      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} /><span>{children}</span>
    </div>
  )
}

function Intro({ onAccept }) {
  return (
    <div className="card" style={card}>
      <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8 }}>Avant de commencer</div>
      <div style={text}>
        <p style={{ margin: '0 0 10px' }}>
          Tu testes une famille à la fois, trois jours de suite, en augmentant la dose. Le reste de tes repas reste
          pauvre en FODMAP. À la fin, tu sais ce que tu tolères et jusqu’à quelle quantité.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          Ce parcours suit une phase stricte de 2 à 6 semaines qui t’a soulagée. Si elle n’a rien changé, les FODMAP
          ne sont sans doute pas en cause : tu peux remanger normalement, sans faire ces tests.
        </p>
        <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text)' }}>Parles-en d’abord à un médecin ou à un·e diététicien·ne si :</p>
        <ul style={{ margin: '0 0 10px', paddingLeft: 18 }}>
          <li>on n’a pas encore recherché une maladie cœliaque (le test se fait en mangeant du blé) ;</li>
          <li>tu es enceinte, ou tu as ou as eu un trouble alimentaire ;</li>
          <li>tu as du sang dans les selles, de la fièvre, une perte de poids inexpliquée ou des douleurs la nuit.</li>
        </ul>
        <p style={{ margin: 0 }}>Ne teste jamais un aliment auquel tu es allergique.</p>
      </div>
      <button className="btn-primary" style={{ marginTop: 14 }} onClick={onAccept}>J’ai lu, je continue</button>
    </div>
  )
}

function StrictPhase({ reintro, today, onChange }) {
  const phase = strictPhase(reintro, today)
  return (
    <div className="card" style={card}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, fontSize: 13.5, fontWeight: 500 }}>Je mange pauvre en FODMAP depuis le</span>
        <input type="date" className="input" value={reintro.strictSince || ''} max={today} onChange={e => onChange(e.target.value || null)} style={{ width: 150, flexShrink: 0 }} />
      </label>
      {phase?.state === 'early' && <div style={{ ...text, marginTop: 8 }}>Moins de 2 semaines : attends d’aller mieux avant de tester, sinon le résultat sera difficile à lire.</div>}
      {phase?.state === 'ok' && <div style={{ ...text, marginTop: 8 }}>{phase.weeks} semaines : si tu vas mieux, c’est le bon moment pour commencer.</div>}
      {phase?.state === 'long' && !reintro.tests.length && <Warning>Plus de 6 semaines : la phase stricte n’est pas faite pour durer. Commence les tests, ou parles-en à un·e diététicien·ne.</Warning>}
    </div>
  )
}

function SymptomPicker({ value, onChange }) {
  return (
    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
      {SYMPTOM_LEVELS.map(l => {
        const on = value === l.value
        return (
          <button
            key={l.value}
            onClick={() => onChange(l.value)}
            aria-pressed={on}
            style={{
              flex: 1, padding: '9px 2px', borderRadius: 8, fontFamily: 'var(--font)', fontSize: 12.5, fontWeight: 600,
              border: `1px solid ${on ? 'var(--green)' : 'var(--border)'}`,
              background: on ? 'var(--green-light)' : 'var(--white)', color: on ? 'var(--green-dark)' : 'var(--text-muted)',
            }}
          >
            {l.label}
          </button>
        )
      })}
    </div>
  )
}

function RunningTest({ test, today, save }) {
  const confirm = useConfirm()
  const def = reintroTest(test.key)
  const food = reintroFood(test)
  const st = testStatus(test, today)
  const first = test.steps[0]?.date
  const { entries: noted } = useSymptomesDigestifsRange(first || null, today)
  const rated = test.steps.filter(s => s.symptom != null).length
  const ended = st.action === 'stop' || st.action === 'finish'
  const kept = toleratedDoses(test.steps)
  const finish = () => save(r => finishTest(r, test.id, today))

  return (
    <div className="card" style={{ ...card, border: '1.5px solid var(--green)' }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--green-dark)', textTransform: 'uppercase', letterSpacing: 0.3 }}>Test en cours</div>
      <div style={{ fontWeight: 700, fontSize: 16, marginTop: 2 }}>{def.label}</div>
      <div style={text}>{food.label}</div>

      {test.steps.map((s, i) => (
        <div key={s.date} style={{ borderTop: '0.5px solid var(--border)', paddingTop: 10, marginTop: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>Jour {i + 1} : {food.doses[i]}</span>
            <span style={{ color: 'var(--text-hint)', fontSize: 12 }}>{day(s.date)}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>Tes symptômes, jusqu’au lendemain :</div>
          <SymptomPicker value={s.symptom} onChange={v => save(r => rateDose(r, test.id, i, v))} />
        </div>
      ))}

      <div style={{ borderTop: '0.5px solid var(--border)', paddingTop: 12, marginTop: 12 }}>
        {st.action === 'eat' && (
          <>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Aujourd’hui, jour {st.dose + 1} : {food.doses[st.dose]}</div>
            <div style={{ ...text, marginTop: 4 }}>
              Garde tes autres repas pauvres en FODMAP. Tu peux répartir la dose sur la journée si elle dépasse ta portion habituelle.
            </div>
            {st.gap > 0 && (
              <div style={{ ...text, marginTop: 6 }}>
                Tu as sauté {st.gap} jour{st.gap > 1 ? 's' : ''}. {st.gap > 2 ? 'Mieux vaut supprimer ce test et le reprendre au début.' : 'Tu peux continuer si tu te sens bien.'}
              </div>
            )}
            <button className="btn-primary" style={{ marginTop: 12 }} onClick={() => save(r => takeDose(r, test.id, today))}>C’est mangé</button>
          </>
        )}
        {st.action === 'rate' && <div style={text}>Note tes symptômes ci-dessus. Ils peuvent arriver plusieurs heures après : tu peux attendre ce soir ou demain matin.</div>}
        {st.action === 'wait' && (
          <div style={text}>
            {test.steps.length >= 3
              ? 'C’était la dernière dose. Reviens demain : si des symptômes arrivent entre-temps, corrige ta note avant de terminer.'
              : `Demain, jour ${st.dose + 1} : ${food.doses[st.dose]}. Si des symptômes arrivent entre-temps, corrige ta note.`}
          </div>
        )}
        {st.action === 'stop' && (
          <>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Arrête le test ici</div>
            <div style={{ ...text, marginTop: 4 }}>
              {kept > 0 ? `Tu tolères ${food.doses[kept - 1]}, pas plus pour l’instant.` : 'Cet aliment te gêne dès la première dose. Tu pourras refaire le test plus tard.'} Attends d’aller bien avant le suivant.
            </div>
          </>
        )}
        {st.action === 'finish' && <div style={text}>Tes trois doses sont passées. Vérifie la note du dernier jour, puis termine le test.</div>}
        {ended && <button className="btn-primary" style={{ marginTop: 12 }} onClick={finish}>Terminer le test</button>}

        {noted.length > 0 && (
          <div style={{ ...text, fontSize: 12, marginTop: 10 }}>
            Déjà noté dans ton suivi du transit : {noted.map(n => `${lower(day(n.date))}, ${(n.symptomes || []).map(k => lower(digestiveSymptomLabel(k))).join(' et ') || 'symptôme'}${n.intensite ? ` (${lower(symptomIntensityLabel(n.intensite))})` : ''}`).join(' ; ')}.
          </div>
        )}

        <div style={{ display: 'flex', flexDirection: 'column', marginTop: 8 }}>
          {!ended && rated > 0 && rated === test.steps.length && test.steps.length < 3 && (
            <button style={linkBtn} onClick={finish}>C’est ma portion habituelle, je m’arrête là</button>
          )}
          {test.steps.length > 0 && (
            <button style={{ ...linkBtn, color: 'var(--text-muted)' }} onClick={() => save(r => undoDose(r, test.id))}>Annuler la dernière dose</button>
          )}
          <button
            style={{ ...linkBtn, color: 'var(--coral)' }}
            onClick={async () => { if (!test.steps.length || await confirm({ title: 'Abandonner ce test ?', message: 'Ses notes seront effacées.', confirmLabel: 'Abandonner' })) save(r => removeTest(r, test.id)) }}
          >
            Abandonner ce test
          </button>
        </div>
      </div>
    </div>
  )
}

function TestRow({ def, result, disabled, onStart, onRemove }) {
  const [open, setOpen] = useState(false)
  const [food, setFood] = useState(def.foods[0].key)
  const chosen = def.foods.find(f => f.key === food)
  return (
    <div style={{ borderBottom: '0.5px solid var(--border)' }}>
      <button
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '13px 16px', textAlign: 'left', background: 'none', fontFamily: 'var(--font)' }}
      >
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{def.label}</span>
          <span style={{ display: 'block', fontSize: 12, lineHeight: 1.4, color: result ? 'var(--text)' : 'var(--text-hint)' }}>
            {result ? `${resultText(result)} (${lower(reintroFood(result).label)})` : def.examples}
          </span>
        </span>
        {result?.tolerated >= 3 && <Check size={16} color="var(--green)" style={{ flexShrink: 0 }} />}
        <ChevronRight size={16} color="var(--text-hint)" style={{ flexShrink: 0, transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }} />
      </button>
      {open && (
        <div style={{ padding: '0 16px 14px' }}>
          {def.gluten && <Warning>Pas de ce test si tu as une maladie cœliaque, ou si on la recherche encore.</Warning>}
          {def.foods.length > 1 && (
            <select className="input" value={food} onChange={e => setFood(e.target.value)} aria-label="Aliment du test" style={{ width: '100%', marginTop: 8 }}>
              {def.foods.map(f => <option key={f.key} value={f.key}>{f.label}</option>)}
            </select>
          )}
          <div style={{ ...text, marginTop: 8 }}>
            {def.foods.length === 1 && `${chosen.label}. `}Jour 1 : {chosen.doses[0]}. Jour 2 : {chosen.doses[1]}. Jour 3 : {chosen.doses[2]}.
          </div>
          <button className="btn-primary" disabled={disabled} style={{ marginTop: 10, opacity: disabled ? 0.45 : 1 }} onClick={() => onStart(def.key, food)}>
            {result ? <><RotateCcw size={14} style={{ verticalAlign: -2, marginRight: 6 }} />Refaire ce test</> : 'Commencer ce test'}
          </button>
          {result && (
            <button style={{ ...linkBtn, color: 'var(--coral)', display: 'flex', alignItems: 'center', gap: 5 }} onClick={onRemove}>
              <Trash2 size={13} /> Effacer ce résultat
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default function ReintroSection({ fodmap, onPatch, onBack }) {
  const confirm = useConfirm()
  const reintro = mergeReintro(fodmap?.reintro)
  const today = todayStr()
  const save = (fn) => onPatch({ reintro: fn(reintro) })
  const running = runningTest(reintro)
  const results = reintroResults(reintro)
  const done = Object.keys(results).length
  const next = nextTestDate(reintro)
  const resting = !running && next && next > today
  const [skipRest, setSkipRest] = useState(false)

  // Commencer un test affiche aussi les FODMAP : les autres repas doivent en
  // rester pauvres, et la page du jour rappelle la dose.
  const start = (key, food) => onPatch({ enabled: true, reintro: startTest(reintro, { id: `t${Date.now()}`, key, food }) })

  if (!reintro.ack) {
    return (
      <SectionScreen title="Réintroduction guidée" onBack={onBack}>
        <Intro onAccept={() => save(r => ({ ...r, ack: true }))} />
      </SectionScreen>
    )
  }

  return (
    <SectionScreen title="Réintroduction guidée" onBack={onBack}>
      {running
        ? <RunningTest test={running} today={today} save={save} />
        : <StrictPhase reintro={reintro} today={today} onChange={strictSince => save(r => ({ ...r, strictSince }))} />}

      {resting && (
        <div className="card" style={card}>
          <div style={{ fontWeight: 600, fontSize: 14 }}>Pause jusqu’au prochain test : {lower(day(next))}</div>
          <div style={{ ...text, marginTop: 4 }}>
            Reviens à des repas pauvres en FODMAP, même pour la famille que tu viens de bien tolérer. Attends aussi que tes symptômes aient disparu.
          </div>
          {!skipRest && <button style={linkBtn} onClick={() => setSkipRest(true)}>Je vais bien, commencer plus tôt</button>}
        </div>
      )}

      <div className="section-title">Les familles à tester{done ? ` (${done} sur ${REINTRO_TESTS.length})` : ''}</div>
      <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
        {REINTRO_TESTS.map(def => (
          <TestRow
            key={def.key}
            def={def}
            result={results[def.key]}
            disabled={!!running || (resting && !skipRest)}
            onStart={start}
            onRemove={async () => { if (await confirm({ title: 'Effacer ce résultat ?', message: 'Tu pourras refaire le test.', confirmLabel: 'Effacer' })) save(r => ({ ...r, tests: r.tests.filter(t => t.key !== def.key || !t.end) })) }}
          />
        ))}
      </div>

      {done > 0 && (
        <div className="card" style={{ ...card, display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>Adapter l’app à mes résultats</div>
            <div style={{ fontSize: 11.5, color: 'var(--text-hint)', lineHeight: 1.45, marginTop: 2 }}>
              Les familles que tu tolères ne sont signalées qu’au-delà de la dose testée, dans tes aliments, tes recettes et le planificateur.
              {done < REINTRO_TESTS.length && ' Mieux vaut attendre d’avoir fini tes tests.'}
            </div>
          </div>
          <ToggleSwitch checked={reintro.useTolerance} onClick={() => save(r => ({ ...r, useTolerance: !r.useTolerance }))} />
        </div>
      )}

      <div className="card" style={{ ...card, ...text, marginBottom: 20 }}>
        <p style={{ margin: '0 0 10px' }}>
          Commence par le lactose, comme le conseille l’université Monash. Compte 8 à 12 semaines pour tout tester.
          Quelques gaz sont normaux : continue s’ils sont légers, arrête s’ils te gênent.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          L’ail, l’oignon et le blé se testent séparément : on peut tolérer l’un sans tolérer les autres. Ta tolérance
          peut aussi changer avec le temps, alors refais un test raté dans quelques mois.
        </p>
        <p style={{ margin: 0 }}>
          Sources : Monash (rythme et pauses), hôpitaux de Cambridge et de Liverpool (doses). C’est un guide, pas un
          avis médical. Un·e diététicien·ne peut l’adapter à ta situation.
        </p>
      </div>
    </SectionScreen>
  )
}
