import { useEffect } from 'react'
import { REPLAY_SPEEDS, REPLAY_VIEWS } from '../../app/Replay'
import { useUi } from '../store'
import { useT } from '../useT'

const TICKS = 60

/**
 * The replay's controls (M8b): play / pause, slow motion, the camera, a slider through the clip and
 * close. Keys: Space plays / pauses, arrows step, C changes the camera, Esc or Enter closes. A goal's
 * replay closes by itself at its end.
 */
export function ReplayOverlay() {
  const t = useT()
  const replay = useUi((s) => s.replay)
  const update = useUi((s) => s.updateReplay)
  const close = useUi((s) => s.closeReplay)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const r = useUi.getState().replay
      if (!r) return
      const step = (d: number) => update({ playing: false, seek: Math.min(r.end, Math.max(0, r.pos + d)) })
      if (e.code === 'Space') update({ playing: !r.playing })
      else if (e.code === 'ArrowLeft') step(e.shiftKey ? -TICKS : -6)
      else if (e.code === 'ArrowRight') step(e.shiftKey ? TICKS : 6)
      else if (e.code === 'KeyC')
        update({ view: REPLAY_VIEWS[(REPLAY_VIEWS.indexOf(r.view) + 1) % REPLAY_VIEWS.length]! })
      else if (e.code === 'Enter') close()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [update, close])

  if (!replay) return null
  const secs = (ticks: number) => (ticks / TICKS).toFixed(1)
  return (
    <div className="replay-overlay" data-testid="replay">
      <div className="replay-badge">{t('replay.title')}</div>
      <div className="replay-bar">
        <button
          data-testid="replay-play"
          className="primary"
          aria-label={t(replay.playing ? 'replay.pause' : 'replay.play')}
          onClick={() =>
            replay.pos >= replay.end && !replay.playing
              ? update({ seek: 0, playing: true })
              : update({ playing: !replay.playing })
          }
        >
          {replay.playing ? '❚❚' : '▶'}
        </button>
        <input
          type="range"
          className="replay-seek"
          min={0}
          max={Math.max(1, replay.end)}
          step={1}
          value={replay.pos}
          aria-label={t('replay.position')}
          data-testid="replay-seek"
          onChange={(e) => update({ playing: false, seek: Number(e.target.value) })}
        />
        <span className="replay-time">
          {secs(replay.pos)} / {secs(replay.end)} s
        </span>
        <div className="segmented" role="group" aria-label={t('replay.speed')}>
          {REPLAY_SPEEDS.map((v) => (
            <button
              key={v}
              data-testid={`replay-speed-${v}`}
              className={v === replay.speed ? 'active' : ''}
              onClick={() => update({ speed: v })}
            >
              {v === 1 ? '1×' : v === 0.5 ? '½×' : '¼×'}
            </button>
          ))}
        </div>
        <div className="segmented" role="group" aria-label={t('replay.view')}>
          {REPLAY_VIEWS.map((v) => (
            <button
              key={v}
              data-testid={`replay-view-${v}`}
              className={v === replay.view ? 'active' : ''}
              onClick={() => update({ view: v })}
            >
              {t(`replay.view.${v}`)}
            </button>
          ))}
        </div>
        <button data-testid="replay-close" onClick={close}>
          {t(replay.kind === 'goal' ? 'replay.skip' : 'replay.close')}
        </button>
      </div>
      <p className="replay-keys">{t('replay.keys')}</p>
    </div>
  )
}
