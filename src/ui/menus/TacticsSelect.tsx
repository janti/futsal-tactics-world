import { FORMATIONS, PRESSING_HEIGHTS } from '../../simulation/Tactics'
import { useUi } from '../store'
import { useT } from '../useT'

/**
 * The human team's formation and pressing height (Quick Match setup and the pause menu). Remembered; a
 * running match gets the change as a `SetTactics` command (GameSession).
 */
export function TacticsSelect() {
  const t = useT()
  const formation = useUi((s) => s.quickMatch.formation)
  const pressing = useUi((s) => s.quickMatch.pressing)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  return (
    <>
      <div className="setup-row">
        <span className="setup-label">{t('setup.formation')}</span>
        <div className="segmented" role="group" aria-label={t('setup.formation')}>
          {FORMATIONS.map((f) => (
            <button
              key={f}
              data-testid={`formation-${f}`}
              className={f === formation ? 'active' : ''}
              title={t(`setup.formation.${f}`)}
              onClick={() => setQuickMatch({ formation: f })}
            >
              {f}
            </button>
          ))}
        </div>
      </div>
      <p className="setup-hint">{t(`setup.formation.${formation}`)}</p>

      <div className="setup-row">
        <span className="setup-label">{t('setup.pressing')}</span>
        <div className="segmented" role="group" aria-label={t('setup.pressing')}>
          {PRESSING_HEIGHTS.map((h) => (
            <button
              key={h}
              data-testid={`pressing-${h}`}
              className={h === pressing ? 'active' : ''}
              onClick={() => setQuickMatch({ pressing: h })}
            >
              {t(`setup.pressing.${h}`)}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}
