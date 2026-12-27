import React from 'react'
import { Leaf } from 'lucide-react'
import { mergeInflammationSettings, INFLAMMATION_LEVELS } from '../../lib/inflammation'
import { INFLAMMATION_GROUPS } from '../../lib/inflammationData'
import { InflammationPill, InflammationSources } from '../InflammationPanel'
import { ToggleSwitch, SectionScreen } from './primitives'

// Écran de détail « Score anti-inflammatoire » (docs/score-anti-inflammatoire.md) :
// active l'affichage partout dans l'app, et liste les groupes d'aliments avec
// leur étiquette. Information uniquement : pas de conseil médical.

const SCORE_OF_LEVEL = { anti2: 2, anti1: 1, neutral: 0, pro1: -1, pro2: -2 }

export default function InflammationSection({ inflammation, onPatch, onBack }) {
  const s = mergeInflammationSettings(inflammation)
  const groups = Object.values(INFLAMMATION_GROUPS)

  return (
    <SectionScreen title="Score anti-inflammatoire" onBack={onBack}>
      <div className="card" style={{ marginBottom: 12, overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'center', padding: '13px 16px', gap: 12 }}>
          <div style={{ color: 'var(--green)', flexShrink: 0 }}><Leaf size={18} /></div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: 14, fontWeight: 500 }}>Afficher le score anti-inflammatoire</div>
            <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.4 }}>
              aliments, recettes, repas, page du jour et historique
            </div>
          </div>
          <ToggleSwitch checked={s.enabled} onClick={() => onPatch({ enabled: !s.enabled })} />
        </div>
      </div>

      <div className="card" style={{ marginBottom: 12, padding: '14px 16px', fontSize: 13, color: 'var(--text-muted)', lineHeight: 1.6 }}>
        <p style={{ margin: '0 0 10px' }}>
          Chaque aliment a l’étiquette de son groupe, visible dans sa fiche. Il n’existe pas de liste officielle : l’app
          compare cinq sources, et plus elles sont d’accord, plus l’étiquette est tranchée.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          Un repas, une recette ou une journée a une note sur 10, la moyenne de ses aliments. Ta semaine
          a un score sur 100, calculé sur ce que tu manges assez (légumes, fruits, légumineuses, fruits à
          coque, céréales complètes, poisson gras, huile d’olive) et sur ce que tu limites.
        </p>
        <p style={{ margin: '0 0 10px' }}>
          C’est la semaine qui compte : les études portent sur toute l’alimentation, pas sur un aliment
          isolé. Un aliment « pro-inflammatoire » de temps en temps n’est pas un problème.
        </p>
        <p style={{ margin: 0 }}>
          Ce score ne mesure pas ton inflammation : c’est un repère, pas un conseil médical. En cas de
          maladie ou de régime particulier, vois avec ton médecin ou ton·ta diététicien·ne.
        </p>
      </div>

      <div className="card" style={{ marginBottom: 20, padding: '6px 16px 14px' }}>
        {INFLAMMATION_LEVELS.map(level => (
          <div key={level} style={{ padding: '10px 0', borderBottom: '0.5px solid var(--border)' }}>
            <InflammationPill level={level} />
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)', lineHeight: 1.55, marginTop: 6 }}>
              {groups.filter(g => g.score === SCORE_OF_LEVEL[level]).map(g => g.label).join(' · ')}
            </div>
          </div>
        ))}
        <div style={{ fontSize: 11, color: 'var(--text-hint)', lineHeight: 1.5, marginTop: 10 }}>
          L’alcool n’est pas noté. Le café, le thé et les épices ont une étiquette mais ne comptent pas
          dans les notes. <InflammationSources />
        </div>
      </div>
    </SectionScreen>
  )
}
