import React from 'react'
import { Activity } from 'lucide-react'
import { mergeGlycemicSettings } from '../../lib/glycemic'
import { ToggleSwitch, SectionScreen } from './primitives'

// Écran de détail « Glycémie » (chantier « Index et charge glycémiques »,
// Palier 1 — docs/index-glycemique.md) : active l'affichage de la charge
// glycémique dans les fiches aliments. L'objectif de CG journalière arrive
// au Palier 2 (settings.glycemie.objectif_cg).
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
              dans les fiches des aliments
            </div>
          </div>
          <ToggleSwitch checked={g.enabled} onClick={() => onPatch({ enabled: !g.enabled })} />
        </div>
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
