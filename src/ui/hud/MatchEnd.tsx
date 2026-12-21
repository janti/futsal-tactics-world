import { useState, type ReactNode } from 'react'
import type { TeamStats } from '../../simulation/MatchRules'
import type { TranslationKey } from '../../localization/i18n'
import { formatClock } from '../formatClock'
import { useUi, type MatchResult, type PlayerLine, type RotationSummary } from '../store'
import { useT } from '../useT'
import { AnalysisView } from './AnalysisView'
import { useTournament } from '../tournamentStore'
import { useCareer } from '../careerStore'

type Row = [TranslationKey, (s: TeamStats, o: TeamStats) => string]

function pct(a: number, b: number): string {
  return b > 0 ? `${Math.round((a / b) * 100)} %` : '–'
}

const ROWS: Row[] = [
  ['stats.shots', (s) => String(s.shots)],
  ['stats.shotsOnTarget', (s) => String(s.shotsOnTarget)],
  ['stats.possession', (s, o) => pct(s.possessionTicks, s.possessionTicks + o.possessionTicks)],
  ['stats.passes', (s) => `${s.passesCompleted} / ${s.passes}`],
  ['stats.saves', (s) => String(s.saves)],
  ['stats.corners', (s) => String(s.corners)],
  ['stats.kickIns', (s) => String(s.kickIns)],
  ['stats.fouls', (s) => String(s.fouls)],
  ['stats.yellowCards', (s) => String(s.yellowCards)],
  ['stats.redCards', (s) => String(s.redCards)],
]

/** Score, goals (scorer and assist) and team statistics: shared by half-time and full time. */
function ScoreLine({ result }: { result: MatchResult }) {
  return (
    <div className="end-score">
      <span className="end-team">
        <span className="sb-chip" style={{ background: result.colors[0] }} />
        {result.names[0]}
      </span>
      <span className="end-goals" data-testid="final-score">
        {result.score[0]} – {result.score[1]}
      </span>
      <span className="end-team">
        {result.names[1]}
        <span className="sb-chip" style={{ background: result.colors[1] }} />
      </span>
    </div>
  )
}

/** Match statistics on the left; goals (and at full time the rotations) on the right. */
function MatchSummary({ result, extra }: { result: MatchResult; extra?: ReactNode }) {
  const t = useT()
  const [a, b] = result.stats
  return (
    <div className="dialog-cols">
      <section className="dialog-card">
        <h3>{t('end.stats')}</h3>
        <table className="end-stats">
          <thead>
            <tr>
              <th className="num">
                <span className="sb-chip" style={{ background: result.colors[0] }} />
              </th>
              <th />
              <th className="num">
                <span className="sb-chip" style={{ background: result.colors[1] }} />
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([key, f]) => (
              <tr key={key}>
                <td className="num">{f(a, b)}</td>
                <td className="label">{t(key)}</td>
                <td className="num">{f(b, a)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="dialog-section">
        <div className="dialog-card">
          <h3>{t('end.goals')}</h3>
          {result.goals.length === 0 && <p className="card-help">{t('end.noGoals')}</p>}
          {result.goals.length > 0 && (
            <ul className="goal-list" data-testid="goal-list" aria-label={t('end.goals')}>
              {result.goals.map((g, i) => (
                // Scorer first, then the assist, for both teams (the away goals sit on the right with
                // the minute at the outer edge).
                <li key={i} className={g.team === 0 ? 'home' : 'away'}>
                  {g.team === 0 && <span className="goal-time">{g.minute}</span>}
                  <span className="goal-scorer">
                    {g.scorer ?? '–'}
                    {g.ownGoal && ` (${t('end.ownGoal')})`}
                  </span>
                  {g.assist && <span className="goal-assist">({g.assist})</span>}
                  {g.team !== 0 && <span className="goal-time">{g.minute}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        {extra}
      </section>
    </div>
  )
}

const ROTATION_ROWS: [TranslationKey, (r: RotationSummary) => string][] = [
  ['rotStats.completed', (r) => `${r.completed} / ${r.started}`],
  ['rotStats.shots', (r) => String(r.shots)],
  ['rotStats.goals', (r) => String(r.goals)],
]

/** Rotations of both teams: totals, and each team's most used moves (completed / started). */
function RotationSummaryView({ rotations }: { rotations: MatchResult['rotations'] }) {
  const t = useT()
  const [a, b] = rotations
  if (a.started + b.started === 0) return null
  return (
    <section className="dialog-card" data-testid="rotation-stats">
      <h3>{t('rotStats.title')}</h3>
      <table className="end-stats">
        <tbody>
          {ROTATION_ROWS.map(([key, f]) => (
            <tr key={key}>
              <td className="num">{f(a)}</td>
              <td className="label">{t(key)}</td>
              <td className="num">{f(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="col-heads">{t('rotStats.top')}</p>
      <div className="rotation-top">
        {rotations.map((r, i) => (
          <ul key={i}>
            {r.top.length === 0 && <li>–</li>}
            {r.top.map((m) => (
              <li key={m.kind}>
                <span>{t(`debug.rotation.${m.kind}` as TranslationKey)}</span>
                <span className="num">
                  {m.completed} / {m.started}
                </span>
              </li>
            ))}
          </ul>
        ))}
      </div>
    </section>
  )
}

/** A rating's colour band: high (7.5+), low (below 5.5). */
function ratingClass(r: number | null): string {
  return r === null ? '' : r >= 7.5 ? 'high' : r < 5.5 ? 'low' : ''
}

/**
 * Player statistics (the second tab of the half-time and full-time screens): each team's players best rated first, with time, goals, passes, pass accuracy, shots, +/- and the rating.
 */
function PlayerStatsView({ result }: { result: MatchResult }) {
  const t = useT()
  const sorted = (team: 0 | 1): PlayerLine[] =>
    result.players
      .filter((p) => p.team === team)
      .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.time - a.time)
  return (
    <div className="player-stats" data-testid="player-stats">
      <div className="dialog-cols">
        {([0, 1] as const).map((team) => (
          <div key={team} className="pstats-team">
            <h4 className="end-heading">
              <span className="sb-chip" style={{ background: result.colors[team] }} />
              {result.names[team]}
            </h4>
            <table className="pstats-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th className="name">{t('pstats.player')}</th>
                  <th title={t('pstats.timeHelp')}>{t('pstats.time')}</th>
                  <th title={t('pstats.goalsHelp')}>{t('pstats.goals')}</th>
                  <th title={t('pstats.passesHelp')}>{t('pstats.passes')}</th>
                  <th>%</th>
                  <th title={t('pstats.shotsHelp')}>{t('pstats.shots')}</th>
                  <th>+/-</th>
                  <th title={t('pstats.ratingHelp')}>{t('pstats.rating')}</th>
                </tr>
              </thead>
              <tbody>
                {sorted(team).map((p) => (
                  <tr key={p.number + p.name}>
                    <td className="num">{p.number}</td>
                    <td className="name">
                      {p.name} <span className="pstats-role">{t(`role.${p.role}`)}</span>
                    </td>
                    <td className="num">{formatClock(p.time)}</td>
                    <td className="num">
                      {p.goals}
                      {p.assists > 0 && <span className="pstats-assists"> +{p.assists}</span>}
                    </td>
                    <td className="num">
                      {p.passesCompleted}/{p.passes}
                    </td>
                    <td className="num">{pct(p.passesCompleted, p.passes)}</td>
                    <td className="num">{p.shots}</td>
                    <td className="num">{p.plusMinus > 0 ? `+${p.plusMinus}` : p.plusMinus}</td>
                    <td className={'num rating ' + ratingClass(p.rating)}>
                      {p.rating === null ? '–' : p.rating.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
      <p className="card-help pstats-legend">{t('pstats.legend')}</p>
    </div>
  )
}

/**
 * The half-time and full-time dialog: the score on top, the summary and the player statistics as tabs
 * (the players tab is a button so the gamepad reaches it), the actions at the bottom.
 */
function EndDialog(props: {
  title: TranslationKey
  result: MatchResult
  testId: string
  extra?: ReactNode
  children: ReactNode
}) {
  const t = useT()
  type View = 'summary' | 'analysis' | 'players'
  const [view, setView] = useState<View>('summary')
  const result = props.result
  const tabs = [
    { id: 'summary', label: t('end.summary'), testId: 'summary-toggle' },
    ...(result.analysis ? [{ id: 'analysis', label: t('analysis.title'), testId: 'analysis-toggle' }] : []),
    ...(result.players.length > 0
      ? [{ id: 'players', label: t('pstats.title'), testId: 'player-stats-toggle' }]
      : []),
  ] as { id: View; label: string; testId: string }[]
  return (
    <div className="pause-overlay" data-testid={props.testId} data-menu>
      <div className="dialog end-card">
        <header className="dialog-header">
          <h2>{t(props.title)}</h2>
        </header>
        <ScoreLine result={result} />
        {tabs.length > 1 && (
          <div className="dialog-tabs" role="tablist">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                aria-selected={view === tab.id}
                data-testid={tab.testId}
                className={view === tab.id ? 'active' : ''}
                onClick={() => setView(tab.id)}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
        <div className="dialog-body">
          {view === 'players' ? (
            <PlayerStatsView result={result} />
          ) : view === 'analysis' ? (
            <AnalysisView result={result} />
          ) : (
            <MatchSummary result={result} extra={props.extra} />
          )}
        </div>
        <footer className="dialog-actions">{props.children}</footer>
      </div>
    </div>
  )
}

/** Half-time screen: the match goes on when the player is ready. */
export function HalfTime() {
  const t = useT()
  const halftime = useUi((s) => s.halftime)
  const setHalftime = useUi((s) => s.setHalftime)
  if (!halftime) return null
  return (
    <EndDialog title="end.halfTime" result={halftime} testId="half-time">
      <span />
      <button className="primary" autoFocus data-testid="second-half" onClick={() => setHalftime(null)}>
        {t('end.secondHalf')}
      </button>
    </EndDialog>
  )
}

/** Focus without scrolling: in a small window the screen opens at the score, not at the buttons. */
function focusInPlace(el: HTMLButtonElement | null): void {
  el?.focus({ preventScroll: true })
}

/** Full-time screen: result, match statistics and rotations. */
export function MatchEnd() {
  const t = useT()
  const result = useUi((s) => s.result)
  const restartMatch = useUi((s) => s.restartMatch)
  const openSetup = useUi((s) => s.openSetup)
  const quit = useUi((s) => s.quitToTitle)
  const inTournament = useTournament((s) => s.playing !== null)
  const recordMatch = useTournament((s) => s.recordMatch)
  const inCareer = useCareer((s) => s.playing !== null)
  const recordCareerMatch = useCareer((s) => s.recordMatch)
  if (!result) return null
  return (
    <EndDialog
      title="end.title"
      result={result}
      testId="match-end"
      extra={<RotationSummaryView rotations={result.rotations} />}
    >
      {inCareer ? (
        <>
          <span />
          <button
            className="primary"
            ref={focusInPlace}
            data-testid="career-continue"
            onClick={() => recordCareerMatch(result)}
          >
            {t('career.continueCareer')}
          </button>
        </>
      ) : inTournament ? (
        <>
          <span />
          <button
            className="primary"
            ref={focusInPlace}
            data-testid="tournament-continue"
            onClick={() => recordMatch(result)}
          >
            {t('tournament.continue')}
          </button>
        </>
      ) : (
        <>
          <div className="dialog-actions-group">
            <button onClick={quit}>{t('menu.quit')}</button>
            <button onClick={openSetup}>{t('end.newMatch')}</button>
          </div>
          <button className="primary" ref={focusInPlace} data-testid="rematch" onClick={restartMatch}>
            {t('end.rematch')}
          </button>
        </>
      )}
    </EndDialog>
  )
}
