import { LINE_SLOTS, placeInLineup, type Lineup } from '../../ai/team/lineups'
import type { PlayerRole } from '../../simulation/MatchState'
import { useT } from '../useT'

export interface LineupPlayer {
  profileId: number
  number: number
  name: string
  position: PlayerRole
}

/**
 * The human team's lines and substitution pairs: a row per line, a column per pair. Picking a player
 * for a slot swaps him with the one there, so every outfield player stays in exactly one place.
 */
export function LineupEditor({
  players,
  value,
  onChange,
  testId,
}: {
  players: LineupPlayer[]
  value: Lineup
  onChange(l: Lineup): void
  testId: string
}) {
  const t = useT()
  const label = (p: LineupPlayer) => `${p.number} ${p.name} · ${t(`role.${p.position}`)}`
  return (
    <details className="lineup-panel" data-testid={testId}>
      <summary>{t('lineup.title')}</summary>
      <p className="setup-hint">{t('lineup.hint')}</p>
      <div className="setup-row">
        <span className="setup-label">{t('lineup.count')}</span>
        <div className="segmented" role="group" aria-label={t('lineup.count')}>
          {([2, 3] as const).map((n) => (
            <button
              key={n}
              data-testid={`${testId}-count-${n}`}
              className={value.count === n ? 'active' : ''}
              onClick={() => onChange({ ...value, count: n })}
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <table className="lineup-grid">
        <thead>
          <tr>
            <th />
            {Array.from({ length: LINE_SLOTS }, (_, i) => (
              <th key={i}>{t('lineup.pair', { n: i + 1 })}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {value.lines.map((line, li) => (
            <tr key={li} className={li >= value.count ? 'reserve' : ''}>
              <th>
                {t('lineup.line', { n: li + 1 })}
                {li >= value.count && <em> · {t('lineup.reserves')}</em>}
              </th>
              {line.map((id, si) => (
                <td key={si}>
                  <select
                    data-testid={`${testId}-${li}-${si}`}
                    value={id}
                    onChange={(e) => onChange(placeInLineup(value, li, si, Number(e.target.value)))}
                  >
                    {players.map((p) => (
                      <option key={p.profileId} value={p.profileId}>
                        {label(p)}
                      </option>
                    ))}
                  </select>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  )
}
