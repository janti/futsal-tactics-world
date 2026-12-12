import { staminaLevel } from '../staminaLevel'
import { keyLabel, type InputAction } from '../../input/InputMapping'
import { useEffect, useState } from 'react'
import { formatClock } from '../formatClock'
import { useUi } from '../store'
import { PENALTY_KICK } from '../../simulation/SimulationConfig'

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
import { useT } from '../useT'
import type { TranslationKey } from '../../localization/i18n'

const RESTART_KEYS: Record<string, TranslationKey> = {
  kickoff: 'hud.kickoff',
  kickIn: 'hud.kickIn',
  corner: 'hud.corner',
  goalClearance: 'hud.goalClearance',
  freeKick: 'hud.freeKick',
  directFreeKick: 'hud.directFreeKick',
  penalty: 'hud.penalty',
  dfksaf: 'hud.dfksaf',
}

/** From this many accumulated fouls the next one is a DFKSAF: the counter is highlighted. */
const FOUL_WARNING = PENALTY_KICK.accumulatedBeforeDfksaf

/** Spectator mode: how fast the watched match can run. */
const WATCH_SPEEDS = [1, 2, 4]

export function Hud() {
  const hud = useUi((s) => s.hud)
  const flash = useUi((s) => s.flash)
  const showHelp = useUi((s) => s.showHelp)
  const requestQuickSub = useUi((s) => s.requestQuickSub)
  const requestTimeOut = useUi((s) => s.requestTimeOut)
  const spectating = useUi((s) => s.quickMatch.spectate && s.lab === null)
  const watchSpeed = useUi((s) => s.watchSpeed)
  const setWatchSpeed = useUi((s) => s.setWatchSpeed)
  const t = useT()
  const [, force] = useState(0)

  // Expire flash messages.
  useEffect(() => {
    if (!flash) return
    const id = window.setTimeout(
      () => {
        if (useUi.getState().flash === flash) useUi.getState().showFlash(null)
        force((n) => n + 1)
      },
      Math.max(0, flash.until - performance.now()),
    )
    return () => window.clearTimeout(id)
  }, [flash])

  return (
    <div className="hud" aria-live="polite">
      <div className="scoreboard" data-testid="scoreboard">
        <div className="sb-team">
          <span className="sb-chip" style={{ background: hud.homeColor }} />
          <span className="sb-name">{hud.homeShort}</span>
        </div>
        <div className="sb-score" data-testid="score">
          {hud.score[0]} – {hud.score[1]}
        </div>
        <div className="sb-team">
          <span className="sb-name">{hud.awayShort}</span>
          <span className="sb-chip" style={{ background: hud.awayColor }} />
        </div>
        <div className="sb-half" data-testid="half">
          {hud.half}.
        </div>
        <div className="sb-clock" data-testid="clock">
          {formatClock(Math.ceil(hud.clock))}
        </div>
      </div>
      <div className="sb-fouls" data-testid="fouls" title={t('hud.foulsHelp')}>
        {[0, 1].map((i) => (
          <span
            key={i}
            className={'sb-foul' + (hud.fouls[i]! >= FOUL_WARNING ? ' warn' : '')}
            style={{ borderLeft: `3px solid ${i === 0 ? hud.homeColor : hud.awayColor}` }}
          >
            {t('hud.fouls', { n: hud.fouls[i]! })}
            {/* (Optional: a HUD state kept from before this field, e.g. over a hot reload.) */}
            {hud.shortHanded?.[i] != null && (
              <span className="sb-short" data-testid={`short-${i}`} title={t('hud.shortHandedHelp')}>
                {' '}
                {t('hud.shortHanded', { time: formatClock(Math.ceil(hud.shortHanded[i])) })}
              </span>
            )}
          </span>
        ))}
      </div>

      {hud.timeOut && !hud.timeOut.active && (hud.timeOut.left > 0 || hud.timeOut.requested) && (
        <button
          type="button"
          className={'timeout-button' + (hud.timeOut.requested ? ' requested' : '')}
          data-testid="timeout-button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => requestTimeOut()}
        >
          <span className="qs-key">T · R3</span>{' '}
          {t(hud.timeOut.requested ? 'hud.timeOutRequested' : 'hud.timeOut')}
        </button>
      )}

      {hud.timeOut?.active && (
        <div className="restart-banner timeout-banner" data-testid="timeout-banner">
          {t(hud.timeOut.active.own ? 'hud.timeOutOwn' : 'hud.timeOutTheirs')}
          <span className="restart-countdown"> · {Math.ceil(hud.timeOut.active.remaining)} s</span>
          {hud.timeOut.active.own && (
            <button
              type="button"
              className="qs-button timeout-end"
              data-testid="timeout-end"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => requestTimeOut()}
            >
              <span className="qs-key">T · R3</span> {t('hud.timeOutEnd')}
            </button>
          )}
        </div>
      )}

      {hud.phase === 'restart' && hud.restartType && !hud.timeOut?.active && (
        <div className="restart-banner" data-testid="restart-banner">
          {t(RESTART_KEYS[hud.restartType]!)}
          {hud.restartCountdown !== null && (
            <span className="restart-countdown"> · {Math.ceil(hud.restartCountdown)} s</span>
          )}
        </div>
      )}

      {hud.keeperCountdown !== null && (
        <div className="restart-banner" data-testid="keeper-throw-banner">
          {t(hud.keeperHands ? 'hud.keeperThrow' : 'hud.keeperFeet')}
          <span className="restart-countdown"> · {Math.ceil(hud.keeperCountdown)} s</span>
        </div>
      )}

      {hud.fourSeconds && (
        <div className="four-seconds" data-testid="four-seconds">
          <span
            className="fs-chip"
            style={{ background: hud.fourSeconds.team === 0 ? hud.homeColor : hud.awayColor }}
          />
          <span className="fs-label">{t(`hud.fourSeconds.${hud.fourSeconds.kind}`)}</span>
          <span className="fs-dots">
            {[0, 1, 2, 3].map((i) => (
              <span
                key={i}
                className={
                  'fs-dot' + (hud.fourSeconds!.elapsed >= i + 1 ? ' on' : '') + (i === 3 ? ' last' : '')
                }
                style={{
                  ['--fill' as string]: `${Math.round(clamp01(hud.fourSeconds!.elapsed - i) * 100)}%`,
                }}
              />
            ))}
          </span>
          <span className="fs-time">{hud.fourSeconds.elapsed.toFixed(1)} s</span>
        </div>
      )}

      {hud.quickSubs && (
        <div className="quick-subs" data-testid="quick-subs">
          {hud.quickSubs.suggested.length > 0 && (
            <button
              type="button"
              className="qs-button"
              data-testid="quick-subs-suggested"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => requestQuickSub('suggested')}
            >
              <span className="qs-key">N · View</span>
              <span className="qs-title">{t('hud.quickSub')}</span>
              {hud.quickSubs.suggested.map((o) => (
                <span key={o.out.number} className="qs-pair">
                  <span className="qs-out">
                    #{o.out.number} {o.out.name} {Math.round(o.out.shift * 100)}/
                    {Math.round(o.out.stamina * 100)}%
                  </span>
                  {' → '}
                  <span className="qs-in">
                    #{o.in.number} {o.in.name} {Math.round(o.in.shift * 100)}/{Math.round(o.in.stamina * 100)}{' '}
                    %
                  </span>
                </span>
              ))}
            </button>
          )}
          {hud.quickSubs.line > 0 && (
            <button
              type="button"
              className="qs-button"
              data-testid="quick-subs-line"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => requestQuickSub('line')}
            >
              <span className="qs-key">M · LB</span>
              <span className="qs-title">{t('hud.lineChange', { n: hud.quickSubs.line })}</span>
            </button>
          )}
        </div>
      )}

      {flash?.card ? (
        <div className={'card-notice ' + flash.card} data-testid="card-notice">
          <span className="cn-card" />
          <span className="cn-text">{t(flash.key, flash.vars)}</span>
        </div>
      ) : (
        flash && <div className={flash.info ? 'toast' : 'flash'}>{t(flash.key, flash.vars)}</div>
      )}

      {hud.controlledName && (
        <div className="player-card" data-testid="controlled-player">
          <span className="pc-number">{hud.controlledNumber}</span>
          <div className="pc-text">
            <span className="pc-label">{t('hud.controlled')}</span>
            <span className="pc-name">{hud.controlledName}</span>
            {hud.controlledRole && (
              <span className="pc-role">{t(`role.${hud.controlledRole}` as TranslationKey)}</span>
            )}
          </div>
          {/* (Shot power: only while charging; it keeps its place so the card does not jump.) */}
          <div
            className="pc-power"
            aria-hidden
            style={{ visibility: hud.shotCharge > 0 ? 'visible' : 'hidden' }}
          >
            <div className="pc-power-fill" style={{ width: `${Math.round(hud.shotCharge * 100)}%` }} />
          </div>
          {hud.controlledShift != null && (
            <div className="pc-stamina shift" data-testid="shift-stamina" title={t('hud.shift')}>
              <div
                className={'pc-stamina-fill ' + staminaLevel(hud.controlledShift, 'shift')}
                style={{ width: `${Math.round(hud.controlledShift * 100)}%` }}
              />
            </div>
          )}
          {hud.controlledStamina != null && (
            <div className="pc-stamina" data-testid="stamina" title={t('hud.stamina')}>
              <div
                className={'pc-stamina-fill ' + staminaLevel(hud.controlledStamina, 'stamina')}
                style={{ width: `${Math.round(hud.controlledStamina * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {hud.opponentCarrier && (
        <div
          className="player-card opponent"
          data-testid="opponent-carrier"
          style={{ borderRightColor: hud.opponentCarrier.team === 0 ? hud.homeColor : hud.awayColor }}
        >
          <span className="pc-number">{hud.opponentCarrier.number}</span>
          <div className="pc-text">
            <span className="pc-label">{t('hud.opponentBall')}</span>
            <span className="pc-name">{hud.opponentCarrier.name}</span>
            <span className="pc-role">{t(`role.${hud.opponentCarrier.role}` as TranslationKey)}</span>
          </div>
        </div>
      )}

      {spectating && (
        <div className="watch-speed" data-testid="watch-speed">
          <span className="ws-label">{t('hud.spectating')}</span>
          <div className="segmented" role="group" aria-label={t('hud.watchSpeed')}>
            {WATCH_SPEEDS.map((v) => (
              <button
                key={v}
                data-testid={`watch-speed-${v}`}
                className={v === watchSpeed ? 'active' : ''}
                onClick={() => setWatchSpeed(v)}
              >
                {v}×
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="help-hint">{t('hud.helpHint')}</div>
      {showHelp && <ControlsPanel />}
    </div>
  )
}

export function ControlsPanel() {
  const t = useT()
  const b = useUi((s) => s.keyBindings)
  const k = (a: InputAction) => b[a].map(keyLabel).join(' / ')
  const first = (a: InputAction) => keyLabel(b[a][0] ?? '')
  const rows: [string, TranslationKey][] = [
    [`${first('up')}${first('left')}${first('down')}${first('right')}`, 'controls.move'],
    [k('pass'), 'controls.pass'],
    [k('shoot'), 'controls.shoot'],
    [k('through'), 'controls.through'],
    [`${first('pass')} / ${first('shoot')}`, 'controls.throw'],
    [k('switch'), 'controls.switch'],
    [k('sprint'), 'controls.sprint'],
    [k('sole'), 'controls.sole'],
    [`${k('run')} (RB)`, 'controls.run'],
    ['N / M (View / LB)', 'controls.quickSubs'],
    ['T (R3)', 'controls.timeOut'],
    ['F5 / 5', 'controls.camera'],
    ['Esc / P', 'controls.pause'],
    ['6', 'controls.cameraLab'],
    ['7', 'controls.aiDebug'],
  ]
  return (
    <div className="controls-panel">
      <h3>{t('controls.title')}</h3>
      <table>
        <tbody>
          {rows.map(([k, label]) => (
            <tr key={label}>
              <td className="key">{k}</td>
              <td>{t(label)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
