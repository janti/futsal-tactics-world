import { staminaLevel } from '../staminaLevel'
import { useState } from 'react'
import { useUi } from '../store'
import { useT } from '../useT'
import { LineupEditor } from './LineupEditor'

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
    <>
      <div className="subs-panel" data-testid="subs-panel">
        <p className="setup-hint">{t('subs.hint')}</p>
        <div className="subs-columns">
          <div>
            <div className="subs-head">
              <span className="col-heads">{t('subs.step.out')}</span>
              <span className="col-heads">{t('subs.staminaHead')}</span>
            </div>
            {squad.court.map((p) => (
              <button
                key={p.id}
                data-testid={`sub-out-${p.id}`}
                className={'subs-player' + (out === p.id ? ' active' : '')}
                disabled={p.status !== 'on'}
                onClick={() => setOut(out === p.id ? null : p.id)}
              >
                <span className="subs-num">{p.number}</span> {p.name} · {t(`role.${p.role}`)}
                {p.status !== 'on' && (
                  <em> · {t(p.status === 'leaving' ? 'subs.leaving' : 'subs.ordered')}</em>
                )}
                <Stamina value={p.stamina} shift={p.shift} />
              </button>
            ))}
          </div>
          <div>
            <div className={out === null ? 'subs-head waiting' : 'subs-head'}>
              <span className="col-heads">{t('subs.step.in')}</span>
              <span className="col-heads">{t('subs.staminaHead')}</span>
            </div>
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
                <Stamina value={b.stamina} shift={b.shift} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

/** The lines and substitution pairs during a match (pause menu). */
export function PauseLineupEditor() {
  const t = useT()
  const squad = useUi((s) => s.squad)
  const lineup = useUi((s) => s.quickMatch.lineup)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  if (!squad) return null
  // The line-up editor needs every outfield player (hidden after a sending-off; the saved line-up stays).
  const players = [
    ...squad.court.map((p) => ({ profileId: p.profileId, number: p.number, name: p.name, position: p.role })),
    ...squad.bench,
  ]
  const known = new Set(players.map((p) => p.profileId))
  if (!lineup.lines.every((l) => l.every((id) => known.has(id)))) {
    return <p className="setup-hint">{t('lineup.locked')}</p>
  }
  return (
    <LineupEditor
      testId="pause-lineup"
      players={players}
      value={lineup}
      onChange={(l) => setQuickMatch({ lineup: l })}
    />
  )
}

/** Shift and overall stamina as percentages, coloured yellow / red when tiring. */
function Stamina({ value, shift }: { value: number; shift: number }) {
  const t = useT()
  return (
    <span className="subs-stamina">
      <span className={staminaLevel(shift, 'shift')} title={t('hud.shift')}>
        {Math.round(shift * 100)}
      </span>
      {' / '}
      <span className={staminaLevel(value, 'stamina')} title={t('hud.stamina')}>
        {Math.round(value * 100)} %
      </span>
    </span>
  )
}
