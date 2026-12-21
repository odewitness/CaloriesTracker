import React, { useEffect, useState } from 'react'
import { Activity, Target } from 'lucide-react'
import { mergeGlycemicSettings, parseObjective } from '../../lib/glycemic'
import { ToggleSwitch, SectionScreen } from './primitives'

// Écran de détail « Glycémie » (chantier « Index et charge glycémiques »,
// Palier 1 — docs/index-glycemique.md) : active l'affichage de la charge
// glycémique (fiches aliments, repas, carte de la page du jour) et objectif
// de CG journalière facultatif (Palier 2, settings.glycemie.objectif_cg) :
// vide par défaut, l'app ne propose pas de valeur (garde-fous §8).

// Champ de l'objectif : vide = aucun objectif. Enregistré à la sortie du champ.
function ObjectiveField({ value, onSave }) {
  const [text, setText] = useState(value != null ? String(value) : '')
  useEffect(() => { setText(value != null ? String(value) : '') }, [value])
  const commit = () => {
    const next = parseObjective(text)
    if (next !== (value ?? null)) onSave(next)
    setText(next != null ? String(next) : '')
  }
  return (
    <div style={{ display: 'flex', alignItems: 'center', padding: '13px 16px', gap: 12, borderTop: '0.5px solid var(--border)' }}>
      <div style={{ color: 'var(--green)', flexShrink: 0 }}><Target size={18} /></div>
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 14, fontWeight: 500 }}>Objectif de charge par jour</div>
        <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.4 }}>
          facultatif · repères : faible sous 80, élevée au-delà de 120
        </div>
      </div>
      <input
        type="number"
        inputMode="numeric"
        value={text}
        placeholder="—"
        onChange={e => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
        aria-label="Objectif de charge glycémique par jour"
        style={{ width: 72, textAlign: 'center', border: '1px solid var(--border)', borderRadius: 8, padding: '7px 6px', fontSize: 15, fontWeight: 700, fontFamily: 'var(--font)', background: 'var(--gray-bg)', outline: 'none' }}
      />
    </div>
  )
}
// Information uniquement : pas de conseil médical (garde-fous §8).
export default function GlycemicSection({ glycemie, onPatch, onBack }) {
  const g = mergeGlycemicSettings(glycemie)

  return (
    <SectionScreen title="Glycémie" onBack={onBack}>
      <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '13px 16px', gap: 12 }}>
          <div style={{ color: 'var(--green)', flexShrink: 0 }}><Activity size={18} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>Afficher la charge glycémique</div>
            <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.4 }}>
              aliments, repas et page du jour
            </div>
          </div>
          <ToggleSwitch checked={g.enabled} onClick={() => onPatch({ enabled: !g.enabled })} />
        </div>
        {g.enabled && (
          <ObjectiveField value={g.objectif_cg} onSave={(objectif_cg) => onPatch({ objectif_cg })} />
        )}
      </div>

      <div className="card" style={{ marginBottom: 20, padding: '14px 16px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
        <p style={{ margin: '0 0 10px' }}>
          L’index glycémique (IG) dit à quelle vitesse les glucides d’un aliment font monter le sucre dans
          le sang, par rapport au glucose (100). Il ne dépend pas de la quantité.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          La charge glycémique (CG) tient compte de ce que tu manges vraiment : IG × glucides de la
          portion ÷ 100. C’est elle que la fiche met en avant. Repères pour une portion : faible jusqu’à
          10, modérée de 11 à 19, élevée à partir de 20.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          La fiche donne la CG de la quantité saisie, et celle de ta portion habituelle (celle que tu
          notes le plus souvent dans ton journal).
        </p>
        <p style={{ margin: '0 0 10px' }}>
          Les CG des aliments d’un repas s’additionnent : chaque repas affiche la sienne, les aliments à
          CG élevée portent une pastille, et une carte « Charge glycémique » résume ta journée (tu peux
          la déplacer depuis Profil &gt; Page du jour). Si tu fixes un objectif, la carte montre une
          jauge qui passe à l’orange en approchant et au rouge au-delà. Repères pour une journée :
          faible sous 80, modérée de 80 à 120, élevée au-delà.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          Les IG viennent des tables internationales de référence (Université de Sydney, 2021). Certains
          sont mesurés sur un aliment proche ou estimés, et la fiche le précise. La cuisson, la maturité,
          le reste du repas et la personne changent beaucoup la réponse réelle.
        </p>
        <p style={{ margin: 0 }}>
          Un IG élevé n’est pas « mauvais » : autour du sport, c’est même utile. Ce sont des repères, pas
          un conseil médical. En cas de diabète ou de traitement, ce sont ton médecin ou ton·ta
          diététicien·ne qui fixent les objectifs.
        </p>
      </div>
    </SectionScreen>
  )
}
