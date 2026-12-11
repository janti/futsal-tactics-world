import { useState } from 'react'
import { POSSESSION_PERIODS, type MatchAnalysis, type ShotRecord } from '../../app/matchAnalysis'
import type { MatchResult } from '../store'
import { useT } from '../useT'

const L = 40 // court length (m)
const W = 20 // court width (m)

/** The court across, left to right (penalty areas, halfway line, centre circle, goals). */
function Court({ children, label }: { children: React.ReactNode; label: string }) {
  const r = 6
  const area = (goalX: number, s: 1 | -1) =>
    `M${goalX},${-1.5 - r} A${r},${r} 0 0 ${s > 0 ? 1 : 0} ${goalX + s * r},-1.5 L${goalX + s * r},1.5 A${r},${r} 0 0 ${s > 0 ? 1 : 0} ${goalX},${1.5 + r}`
  return (
    <svg
      className="analysis-court"
      viewBox={`-1.4 ${-W / 2 - 0.6} ${L + 2.8} ${W + 1.2}`}
      role="img"
      aria-label={label}
    >
      <g className="court-lines">
        <rect x={0} y={-W / 2} width={L} height={W} />
        <line x1={L / 2} y1={-W / 2} x2={L / 2} y2={W / 2} />
        <circle cx={L / 2} cy={0} r={3} />
        <path d={area(0, 1)} />
        <path d={area(L, -1)} />
        <rect className="court-goal" x={-1} y={-1.5} width={1} height={3} />
        <rect className="court-goal" x={L} y={-1.5} width={1} height={3} />
      </g>
      {children}
    </svg>
  )
}

/** Where a team-relative spot is drawn: team 0 attacks to the right, team 1 to the left. */
function place(team: 0 | 1, d: number, x: number): { cx: number; cy: number } {
  return team === 0 ? { cx: L - d, cy: x } : { cx: d, cy: -x }
}

function ShotMap({ shots, colors }: { shots: ShotRecord[]; colors: [string, string] }) {
  const t = useT()
  return (
    <Court label={t('analysis.shots')}>
      {shots.map((s, i) => {
        const { cx, cy } = place(s.team, s.d, s.x)
        return (
          <circle
            key={i}
            className={`shot shot-${s.result}`}
            cx={cx}
            cy={cy}
            r={0.35 + s.xg * 1.8}
            fill={s.result === 'goal' ? colors[s.team] : 'none'}
            stroke={colors[s.team]}
          >
            <title>{`#${s.number} · xG ${s.xg.toFixed(2)} · ${t(`analysis.result.${s.result}`)}`}</title>
          </circle>
        )
      })}
    </Court>
  )
}

function PassNetwork({ net, color }: { net: MatchAnalysis['network'][0]; color: string }) {
  const t = useT()
  const at = new Map(net.nodes.map((n) => [n.profileId, place(0, n.d, n.x)]))
  const most = Math.max(1, ...net.links.map((l) => l.count))
  return (
    <Court label={t('analysis.network')}>
      {net.links
        .filter((l) => l.count >= 2 && at.has(l.from) && at.has(l.to))
        .map((l) => {
          const a = at.get(l.from)!
          const b = at.get(l.to)!
          return (
            <line
              key={`${l.from}-${l.to}`}
              className="pass-link"
              x1={a.cx}
              y1={a.cy}
              x2={b.cx}
              y2={b.cy}
              stroke={color}
              strokeWidth={0.12 + (l.count / most) * 0.7}
              strokeOpacity={0.35 + (l.count / most) * 0.5}
            >
              <title>{t('analysis.passCount', { n: l.count })}</title>
            </line>
          )
        })}
      {net.nodes.map((n) => {
        const { cx, cy } = at.get(n.profileId)!
        return (
          <g key={n.profileId} className="pass-node">
            <circle cx={cx} cy={cy} r={0.9 + Math.min(1, n.passes / 25) * 0.6} fill={color} />
            <text x={cx} y={cy + 0.42}>
              {n.number}
            </text>
            <title>{`${n.number} ${n.name} · ${t('analysis.passCount', { n: n.passes })}`}</title>
          </g>
        )
      })}
    </Court>
  )
}

function Possession({ periods, colors }: { periods: MatchAnalysis['possession']; colors: [string, string] }) {
  const t = useT()
  return (
    <div className="possession-periods" data-testid="analysis-possession">
      {periods.slice(0, POSSESSION_PERIODS).map((p, i) => {
        const from = (i % 4) * 5
        return (
          <div key={i} className={i === 4 ? 'possession-period second-half' : 'possession-period'}>
            <div
              className="possession-bar"
              title={p === null ? '' : `${Math.round(p * 100)} % – ${Math.round((1 - p) * 100)} %`}
            >
              {p !== null && (
                <>
                  <span style={{ width: `${p * 100}%`, background: colors[0] }} />
                  <span style={{ width: `${(1 - p) * 100}%`, background: colors[1] }} />
                  <b className="possession-label">{Math.round(p * 100)}</b>
                </>
              )}
            </div>
            <span className="possession-time">
              {t('analysis.period', { half: i < 4 ? 1 : 2, from, to: from + 5 })}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/**
 * The coach's view of the match (M8c): the shot map with expected goals, each team's pass network and
 * possession per 5-minute period.
 */
export function AnalysisView({ result }: { result: MatchResult }) {
  const t = useT()
  const [team, setTeam] = useState<0 | 1>(0)
  const a = result.analysis
  if (!a) return <p className="card-help">{t('analysis.none')}</p>
  const goals = (k: 0 | 1) => a.shots.filter((s) => s.team === k && s.result === 'goal').length
  return (
    <div className="analysis" data-testid="analysis">
      <div className="dialog-cols">
        <section className="dialog-card">
          <div className="analysis-title">
            <h3>{t('analysis.shots')}</h3>
            <span className="analysis-xg" data-testid="analysis-xg">
              <span className="sb-chip" style={{ background: result.colors[0] }} />
              {t('analysis.xgLine', { xg: a.xg[0].toFixed(1), goals: goals(0) })}
              <span className="analysis-sep">·</span>
              <span className="sb-chip" style={{ background: result.colors[1] }} />
              {t('analysis.xgLine', { xg: a.xg[1].toFixed(1), goals: goals(1) })}
            </span>
          </div>
          <ShotMap shots={a.shots} colors={result.colors} />
          <p className="analysis-legend">{t('analysis.shots.help')}</p>
        </section>
        <section className="dialog-card">
          <div className="analysis-title">
            <h3>{t('analysis.network')}</h3>
            <div className="segmented" role="group" aria-label={t('analysis.network')}>
              {([0, 1] as const).map((k) => (
                <button
                  key={k}
                  data-testid={`analysis-team-${k}`}
                  className={k === team ? 'active' : ''}
                  title={result.names[k]}
                  onClick={() => setTeam(k)}
                >
                  <span className="sb-chip" style={{ background: result.colors[k] }} />
                  {k === 0 ? t('analysis.home') : t('analysis.away')}
                </button>
              ))}
            </div>
          </div>
          <PassNetwork net={a.network[team]} color={result.colors[team]} />
          <p className="analysis-legend">{t('analysis.network.help')}</p>
        </section>
      </div>
      <section className="dialog-card analysis-possession">
        <h3>{t('analysis.possession')}</h3>
        <Possession periods={a.possession} colors={result.colors} />
      </section>
    </div>
  )
}
