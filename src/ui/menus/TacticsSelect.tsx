import {
  FLYING_KEEPER_MODES,
  FORMATIONS,
  PRESSING_HEIGHTS,
  SET_PIECE_ROUTINES,
  type FlyingKeeperMode,
  type SetPieceKind,
} from '../../simulation/Tactics'
import type { TranslationKey } from '../../localization/i18n'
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
  const setPieces = useUi((s) => s.quickMatch.setPieces)
  const flyingKeeper = useUi((s) => s.quickMatch.flyingKeeper)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const kinds: SetPieceKind[] = ['corner', 'kickIn', 'freeKick']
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

      {kinds.map((k) => (
        <label key={k} className="setup-row">
          <span className="setup-label">{t(`setup.setPiece.${k}`)}</span>
          <select
            data-testid={`setpiece-${k}`}
            value={setPieces[k]}
            onChange={(e) => setQuickMatch({ setPieces: { ...setPieces, [k]: e.target.value } })}
          >
            {['auto', ...SET_PIECE_ROUTINES[k]].map((id) => (
              <option key={id} value={id}>
                {t(`setup.routine.${id}` as TranslationKey)}
              </option>
            ))}
          </select>
        </label>
      ))}

      <label className="setup-row" title={t('setup.flyingKeeper.help')}>
        <span className="setup-label">{t('setup.flyingKeeper')}</span>
        <select
          data-testid="flying-keeper"
          value={flyingKeeper}
          onChange={(e) => setQuickMatch({ flyingKeeper: e.target.value as FlyingKeeperMode })}
        >
          {FLYING_KEEPER_MODES.map((m) => (
            <option key={m} value={m}>
              {t(`setup.flyingKeeper.${m}`)}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}
