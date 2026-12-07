import { useState } from 'react'
import { useUi } from '../store'
import { useT } from '../useT'

/**
 * Flying substitutions for the human team (pause menu, 7.5): pick a court player, then a substitute.
 * The player walks off to the substitution zone when play resumes and the substitute comes on there.
 */
export function SubstitutionsPanel() {
  const t = useT()
  const squad = useUi((s) => s.squad)
  const request = useUi((s) => s.requestSubstitution)
  const [out, setOut] = useState<number | null>(null)
  if (!squad) return null
  return (
    <details className="subs-panel" data-testid="subs-panel">
      <summary>{t('subs.title')}</summary>
      <p className="setup-hint">{t('subs.hint')}</p>
      <div className="subs-columns">
        <div>
          <div className="setup-label">{t('subs.onCourt')}</div>
          {squad.court.map((p) => (
            <button
              key={p.id}
              data-testid={`sub-out-${p.id}`}
              className={'subs-player' + (out === p.id ? ' active' : '')}
              disabled={p.status !== 'on'}
              onClick={() => setOut(out === p.id ? null : p.id)}
            >
              <span className="subs-num">{p.number}</span> {p.name} · {t(`role.${p.role}`)}
              {p.status !== 'on' && <em> · {t(p.status === 'leaving' ? 'subs.leaving' : 'subs.ordered')}</em>}
              <Stamina value={p.stamina} />
            </button>
          ))}
        </div>
        <div>
          <div className="setup-label">{t('subs.bench')}</div>
          {squad.bench.map((b) => (
            <button
              key={b.profileId}
              data-testid={`sub-in-${b.profileId}`}
              className="subs-player"
              disabled={out === null || b.ordered}
              onClick={() => {
                if (out === null) return
                request(out, b.profileId)
                setOut(null)
              }}
            >
              <span className="subs-num">{b.number}</span> {b.name} · {t(`role.${b.position}`)}
              {b.ordered && <em> · {t('subs.ordered')}</em>}
              <Stamina value={b.stamina} />
            </button>
          ))}
        </div>
      </div>
    </details>
  )
}

/** Stamina as a percentage, highlighted when tired (7.6). */
function Stamina({ value }: { value: number }) {
  const t = useT()
  return (
    <span className={'subs-stamina' + (value < 0.6 ? ' low' : '')} title={t('hud.stamina')}>
      {Math.round(value * 100)} %
    </span>
  )
}
