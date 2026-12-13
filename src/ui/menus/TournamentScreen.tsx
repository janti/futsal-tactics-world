import { useMemo, useState } from 'react'
import { teamDisplayName, type TeamDefinition } from '../../data/teams'
import { HALF_LENGTH_OPTIONS } from '../../simulation/MatchRules'
import { DIFFICULTIES } from '../../simulation/Difficulty'
import type { TranslationKey } from '../../localization/i18n'
import {
  COMPETITION_IDS,
  FORMATS,
  MAX_GROUP_SIZE,
  eligibleTeams,
  type CompetitionId,
} from '../../tournament/formats'
import { localPresets } from '../../tournament/localTournaments'
import {
  KNOCKOUT_ORDER,
  bestPlayer,
  drawGroups,
  fillRandom,
  groupTable,
  humanEliminated,
  involvesHuman,
  isFinished,
  nextFixture,
  podium,
  teamById,
  topScorers,
  validateGroups,
  type Fixture,
  type Tournament,
} from '../../tournament/tournament'
import { useUi } from '../store'
import { useTournament } from '../tournamentStore'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'
import { TacticsSelect } from './TacticsSelect'

const letter = (g: number) => String.fromCharCode(65 + g)

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`
}

function useTeamName(): (id: string) => string {
  const lang = useUi((s) => s.lang)
  return (id) => {
    const t = teamById(id)
    return t ? teamDisplayName(t, lang) : id
  }
}

function Kit({ team }: { team: TeamDefinition | undefined }) {
  if (!team) return null
  return <span className="sb-chip" style={{ background: hex(team.primaryColor) }} />
}

/** Tournaments (Euro and World Cup): the setup, the tournament overview and the award ceremony. */
export function TournamentScreen() {
  const tournament = useTournament((s) => s.tournament)
  const [newOne, setNewOne] = useState(false)
  if (!tournament || newOne)
    return (
      <TournamentSetup
        onCancel={tournament ? () => setNewOne(false) : null}
        onStarted={() => setNewOne(false)}
      />
    )
  return <TournamentHub tournament={tournament} onNew={() => setNewOne(true)} />
}

// ------------------------------------------------------------------ setup

function TournamentSetup({ onCancel, onStarted }: { onCancel: (() => void) | null; onStarted: () => void }) {
  const t = useT()
  const name = useTeamName()
  const quit = useUi((s) => s.quitToTitle)
  const q = useUi((s) => s.quickMatch)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const start = useTournament((s) => s.start)
  const [competition, setCompetition] = useState<CompetitionId>('euro-men')
  const format = FORMATS[competition]
  const eligible = useMemo(() => eligibleTeams(format), [format])
  const eligibleIds = useMemo(() => eligible.map((e) => e.id), [eligible])
  const [human, setHuman] = useState(() => eligibleIds.find((id) => id.startsWith('FIN')) ?? eligibleIds[0]!)
  const [seed, setSeed] = useState(() => Date.now() >>> 0)
  const [presetName, setPresetName] = useState<string | undefined>(undefined)
  const [groups, setGroups] = useState<string[][]>(() => drawGroups(format, eligibleIds, human, seed))
  const presets = localPresets(competition)

  const pickCompetition = (c: CompetitionId) => {
    const f = FORMATS[c]
    const ids = eligibleTeams(f).map((e) => e.id)
    // The same nation in the new category where it plays, else the best ranked.
    const nation = teamById(human)?.nation
    const h = ids.find((id) => teamById(id)?.nation === nation) ?? ids[0]!
    setCompetition(c)
    setHuman(h)
    setPresetName(undefined)
    setGroups(drawGroups(f, ids, h, seed))
  }
  const redraw = (mode: 'top' | 'random') => {
    const s = (seed + 0x9e3779b9) >>> 0
    setSeed(s)
    setPresetName(undefined)
    setGroups(drawGroups(format, eligibleIds, human, s, mode))
  }
  const pickHuman = (id: string) => {
    setHuman(id)
    // Your team must take part: it replaces the weakest team of the draw when it was not in.
    if (!groups.flat().includes(id)) {
      const all = groups.flat()
      const out = [...all].sort((a, b) => (teamById(b)?.rank ?? 99) - (teamById(a)?.rank ?? 99))[0]
      setGroups(
        out
          ? groups.map((g) => g.map((x) => (x === out ? id : x)))
          : groups.map((g, i) => (i === 0 ? [...g, id] : g)),
      )
    }
  }
  const pickPreset = (id: string) => {
    const p = presets.find((x) => x.id === id)
    if (!p) {
      redraw('top')
      return
    }
    setPresetName(p.name)
    setGroups(p.groups.map((g) => [...g]))
    if (!p.groups.flat().includes(human) && p.groups.flat().length > 0) setHuman(p.groups.flat()[0]!)
  }
  const move = (id: string, to: number) =>
    setGroups(
      groups.map((g, i) => (i === to ? [...g.filter((x) => x !== id), id] : g.filter((x) => x !== id))),
    )
  const remove = (id: string) => setGroups(groups.map((g) => g.filter((x) => x !== id)))
  const add = (g: number, id: string) => setGroups(groups.map((x, i) => (i === g ? [...x, id] : x)))
  const used = new Set(groups.flat())
  const problem = validateGroups(format, groups, human)

  return (
    <div className="title-screen">
      <div className="dialog setup-card tournament-card" data-testid="tournament-setup" data-menu>
        <header className="dialog-header">
          <h1>{t('tournament.new')}</h1>
        </header>
        <div className="dialog-body">
          <div className="dialog-cols">
            <section className="dialog-card">
              <h3>{t('tournament.competition')}</h3>
              <div
                className="segmented tournament-comps"
                role="group"
                aria-label={t('tournament.competition')}
              >
                {COMPETITION_IDS.map((c) => (
                  <button
                    key={c}
                    data-testid={`comp-${c}`}
                    className={c === competition ? 'active' : ''}
                    onClick={() => pickCompetition(c)}
                  >
                    {t(`tournament.comp.${c}` as TranslationKey)}
                  </button>
                ))}
              </div>
              <p className="card-help">
                {t('tournament.format', { groups: format.groups, advance: format.advancePerGroup })}
                {format.bestThirds > 0 && ` ${t('tournament.formatThirds', { n: format.bestThirds })}`}
              </p>
              <label className="setting-row">
                <span>{t('tournament.yourTeam')}</span>
                <select
                  data-testid="tournament-team"
                  value={human}
                  onChange={(e) => pickHuman(e.target.value)}
                >
                  {eligible.map((tm) => (
                    <option key={tm.id} value={tm.id}>
                      {tm.rank !== undefined ? `${tm.rank}. ` : ''}
                      {name(tm.id)}
                    </option>
                  ))}
                </select>
              </label>
            </section>
            <section className="dialog-card">
              <h3>{t('setup.length')}</h3>
              <div className="segmented" role="group" aria-label={t('setup.halfLength')}>
                {HALF_LENGTH_OPTIONS.map((m) => (
                  <button
                    key={m}
                    className={m === q.halfMinutes ? 'active' : ''}
                    onClick={() => setQuickMatch({ halfMinutes: m })}
                  >
                    {t('setup.minutes', { n: m })}
                  </button>
                ))}
              </div>
              <h3>{t('setup.difficulty')}</h3>
              <div className="segmented" role="group" aria-label={t('setup.difficulty')}>
                {DIFFICULTIES.map((d) => (
                  <button
                    key={d}
                    className={d === q.difficulty ? 'active' : ''}
                    onClick={() => setQuickMatch({ difficulty: d })}
                  >
                    {t(`setup.difficulty.${d}`)}
                  </button>
                ))}
              </div>
            </section>
          </div>

          <section className="dialog-card">
            <h3>{t('tournament.draw')}</h3>
            <div className="tournament-draw-actions">
              {presets.length > 0 && (
                <select
                  data-testid="tournament-preset"
                  value={presets.find((p) => p.name === presetName)?.id ?? ''}
                  onChange={(e) => pickPreset(e.target.value)}
                >
                  <option value="">{t('tournament.preset.random')}</option>
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              )}
              <button data-testid="draw-top" onClick={() => redraw('top')}>
                {t('tournament.drawTop')}
              </button>
              <button data-testid="draw-random" onClick={() => redraw('random')}>
                {t('tournament.drawRandom')}
              </button>
              <button
                data-testid="fill-random"
                onClick={() => {
                  const s = (seed + 1) >>> 0
                  setSeed(s)
                  setGroups(fillRandom(format, groups, eligibleIds, s))
                }}
              >
                {t('tournament.fillRandom')}
              </button>
            </div>
            <div className="tournament-groups">
              {groups.map((g, gi) => (
                <div key={gi} className="tournament-group" data-testid={`setup-group-${gi}`}>
                  <h4>{t('tournament.group', { g: letter(gi) })}</h4>
                  <ul>
                    {g.map((id) => (
                      <li key={id} className={id === human ? 'mine' : ''}>
                        <Kit team={teamById(id)} />
                        <span className="tg-name">{name(id)}</span>
                        <select
                          aria-label={t('tournament.moveTo')}
                          value={gi}
                          onChange={(e) => move(id, Number(e.target.value))}
                        >
                          {groups.map((_, i) => (
                            <option key={i} value={i}>
                              {letter(i)}
                            </option>
                          ))}
                        </select>
                        <button
                          className="tg-remove"
                          aria-label={t('tournament.remove')}
                          title={t('tournament.remove')}
                          disabled={id === human}
                          onClick={() => remove(id)}
                        >
                          ×
                        </button>
                      </li>
                    ))}
                  </ul>
                  {g.length < MAX_GROUP_SIZE && (
                    <select
                      aria-label={t('tournament.addTeam')}
                      value=""
                      onChange={(e) => e.target.value && add(gi, e.target.value)}
                    >
                      <option value="">{t('tournament.addTeam')}</option>
                      {eligible
                        .filter((tm) => !used.has(tm.id))
                        .map((tm) => (
                          <option key={tm.id} value={tm.id}>
                            {name(tm.id)}
                          </option>
                        ))}
                    </select>
                  )}
                </div>
              ))}
            </div>
            {problem && (
              <p className="setting-help tournament-problem" data-testid="tournament-problem">
                {t(`tournament.problem.${problem}` as TranslationKey)}
              </p>
            )}
            {presets.length > 0 && <p className="setting-help">{t('tournament.localNote')}</p>}
          </section>
        </div>
        <footer className="dialog-actions">
          <button onClick={onCancel ?? quit}>{t('setup.back')}</button>
          <button
            className="primary"
            data-testid="tournament-start"
            disabled={problem !== null}
            onClick={() => {
              start({ competition, groups, humanTeam: human, seed, ...(presetName ? { presetName } : {}) })
              onStarted()
            }}
          >
            {t('tournament.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ overview

type HubTab = 'groups' | 'knockout' | 'scorers' | 'tactics'
const HUB_TABS = [
  { id: 'groups', label: 'tournament.tab.groups' },
  { id: 'knockout', label: 'tournament.tab.knockout' },
  { id: 'scorers', label: 'tournament.tab.scorers' },
  { id: 'tactics', label: 'tab.tactics' },
] as const satisfies readonly { id: HubTab; label: TranslationKey }[]

function ScoreText({ f }: { f: Fixture }) {
  const t = useT()
  const r = f.result
  if (!r) return <span className="tf-score">–</span>
  return (
    <span className="tf-score">
      {r.home}–{r.away}
      {r.penalties && <small> {t('tournament.pens', { a: r.penalties[0], b: r.penalties[1] })}</small>}
      {!r.penalties && r.extraTime && <small> {t('tournament.aet')}</small>}
    </span>
  )
}

function FixtureLine({ f, human }: { f: Fixture; human: string }) {
  const name = useTeamName()
  const mine = f.home === human || f.away === human
  return (
    <li className={mine ? 'mine' : ''}>
      <span className="tf-team home">
        {name(f.home)} <Kit team={teamById(f.home)} />
      </span>
      <ScoreText f={f} />
      <span className="tf-team">
        <Kit team={teamById(f.away)} /> {name(f.away)}
      </span>
    </li>
  )
}

function TournamentHub({ tournament: tm, onNew }: { tournament: Tournament; onNew: () => void }) {
  const t = useT()
  const name = useTeamName()
  const quit = useUi((s) => s.quitToTitle)
  const { playMine, simulateMine, simulateRound, abandon } = useTournament()
  const finished = isFinished(tm)
  // Once the final is played the ceremony shows, until the player goes back to the tables.
  const [tablesOpen, setTablesOpen] = useState(false)
  const [tab, setTab] = useState<HubTab>(tm.fixtures.some((f) => f.stage !== 'group') ? 'knockout' : 'groups')
  const next = nextFixture(tm)
  const mine = next && involvesHuman(tm, next)
  const out = humanEliminated(tm)
  const last = [...tm.fixtures].reverse().find((f) => f.result && involvesHuman(tm, f))
  if (finished && !tablesOpen)
    return <Ceremony tournament={tm} onBack={() => setTablesOpen(true)} onNew={onNew} />

  const stageLabel = (f: Fixture) =>
    f.stage === 'group'
      ? `${t('tournament.group', { g: letter(f.group!) })} · ${t('tournament.matchday', { n: f.order + 1 })}`
      : t(`tournament.round.${f.stage}` as TranslationKey)

  return (
    <div className="title-screen">
      <div className="dialog setup-card tournament-card" data-testid="tournament-hub" data-menu>
        <header className="dialog-header">
          <div>
            <h1>{t(`tournament.comp.${tm.competition}` as TranslationKey)}</h1>
            <p className="subtitle">
              {t('tournament.yourTeam')}: {name(tm.humanTeam)}
              {tm.presetName ? ` · ${tm.presetName}` : ''}
            </p>
          </div>
        </header>
        <section className="dialog-card tournament-next">
          {next && mine && (
            <>
              <h3>
                {t('tournament.next')} <span className="card-sub">{stageLabel(next)}</span>
              </h3>
              <ul className="tournament-fixtures big">
                <FixtureLine f={next} human={tm.humanTeam} />
              </ul>
              {next.stage !== 'group' && <p className="card-help">{t('tournament.knockoutDrawNote')}</p>}
            </>
          )}
          {next && !mine && out && <p data-testid="tournament-out">{t('tournament.out')}</p>}
          {finished && (
            <p>
              {t('tournament.champion')}: <strong>{name(podium(tm)!.champion)}</strong>
            </p>
          )}
          {last && (
            <p className="card-help" data-testid="tournament-last">
              {t('tournament.lastMatch')}: {name(last.home)} {last.result!.home}–{last.result!.away}{' '}
              {name(last.away)}
              {last.result!.penalties &&
                ` (${t('tournament.pens', { a: last.result!.penalties[0], b: last.result!.penalties[1] })})`}
            </p>
          )}
        </section>
        <DialogTabs<HubTab>
          tabs={HUB_TABS}
          value={tab}
          onChange={(id) => setTab(id)}
          testId="tournament-tab"
        />
        <div className="dialog-body">
          {tab === 'groups' && <GroupsView tournament={tm} />}
          {tab === 'knockout' && <KnockoutView tournament={tm} />}
          {tab === 'scorers' && <ScorersView tournament={tm} />}
          {tab === 'tactics' && <TacticsSelect />}
        </div>
        <footer className="dialog-actions">
          <div className="dialog-actions-group">
            <button onClick={quit}>{t('menu.quit')}</button>
            <button
              data-testid="tournament-abandon"
              onClick={() => {
                if (finished || window.confirm(t('tournament.abandonConfirm'))) {
                  abandon()
                  onNew()
                }
              }}
            >
              {t(finished ? 'tournament.newTournament' : 'tournament.abandon')}
            </button>
          </div>
          {mine && (
            <div className="dialog-actions-group">
              <button data-testid="tournament-simulate" onClick={simulateMine}>
                {t('tournament.simulate')}
              </button>
              <button className="primary" autoFocus data-testid="tournament-play" onClick={playMine}>
                {t('tournament.play')}
              </button>
            </div>
          )}
          {next && !mine && (
            <button className="primary" autoFocus data-testid="tournament-sim-round" onClick={simulateRound}>
              {t('tournament.simulateRound')}
            </button>
          )}
          {finished && (
            <button
              className="primary"
              autoFocus
              data-testid="tournament-ceremony"
              onClick={() => setTablesOpen(false)}
            >
              {t('tournament.ceremony')}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

function GroupsView({ tournament: tm }: { tournament: Tournament }) {
  const t = useT()
  const name = useTeamName()
  const format = FORMATS[tm.competition]
  return (
    <>
      <div className="tournament-tables">
        {tm.groups.map((_, g) => (
          <section key={g} className="dialog-card" data-testid={`group-table-${g}`}>
            <h3>{t('tournament.group', { g: letter(g) })}</h3>
            <table className="end-stats tournament-table">
              <thead>
                <tr>
                  <th />
                  <th className="label">{t('tournament.col.team')}</th>
                  <th className="num">{t('tournament.col.p')}</th>
                  <th className="num">{t('tournament.col.w')}</th>
                  <th className="num">{t('tournament.col.d')}</th>
                  <th className="num">{t('tournament.col.l')}</th>
                  <th className="num">{t('tournament.col.goals')}</th>
                  <th className="num">{t('tournament.col.gd')}</th>
                  <th className="num">{t('tournament.col.pts')}</th>
                </tr>
              </thead>
              <tbody>
                {groupTable(tm, g).map((r, i) => (
                  <tr
                    key={r.teamId}
                    className={[
                      r.teamId === tm.humanTeam ? 'mine' : '',
                      i < format.advancePerGroup ? 'through' : '',
                    ].join(' ')}
                  >
                    <td className="num">{i + 1}</td>
                    <td className="label">
                      <Kit team={teamById(r.teamId)} /> {name(r.teamId)}
                    </td>
                    <td className="num">{r.played}</td>
                    <td className="num">{r.won}</td>
                    <td className="num">{r.drawn}</td>
                    <td className="num">{r.lost}</td>
                    <td className="num">
                      {r.gf}–{r.ga}
                    </td>
                    <td className="num">{r.gf - r.ga > 0 ? `+${r.gf - r.ga}` : r.gf - r.ga}</td>
                    <td className="num">
                      <strong>{r.points}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="tournament-fixtures">
              {tm.fixtures
                .filter((f) => f.stage === 'group' && f.group === g)
                .map((f) => (
                  <FixtureLine key={f.id} f={f} human={tm.humanTeam} />
                ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="card-help">{t('tournament.tiebreakNote')}</p>
    </>
  )
}

function KnockoutView({ tournament: tm }: { tournament: Tournament }) {
  const t = useT()
  const rounds = KNOCKOUT_ORDER.filter((r) => tm.fixtures.some((f) => f.stage === r))
  if (rounds.length === 0) return <p className="card-help">{t('tournament.knockoutLater')}</p>
  return (
    <div className="tournament-bracket" data-testid="bracket">
      {rounds.map((r) => (
        <section key={r} className="dialog-card">
          <h3>{t(`tournament.round.${r}` as TranslationKey)}</h3>
          <ul className="tournament-fixtures">
            {tm.fixtures
              .filter((f) => f.stage === r)
              .map((f) => (
                <FixtureLine key={f.id} f={f} human={tm.humanTeam} />
              ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

function ScorersView({ tournament: tm }: { tournament: Tournament }) {
  const t = useT()
  const name = useTeamName()
  const rows = topScorers(tm).slice(0, 20)
  if (rows.length === 0) return <p className="card-help">{t('tournament.noGoals')}</p>
  return (
    <section className="dialog-card" data-testid="top-scorers">
      <table className="end-stats tournament-table">
        <thead>
          <tr>
            <th />
            <th className="label">{t('tournament.col.player')}</th>
            <th className="label">{t('tournament.col.team')}</th>
            <th className="num">{t('tournament.col.scored')}</th>
            <th className="num">{t('tournament.col.assists')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={`${r.teamId}|${r.name}`} className={r.teamId === tm.humanTeam ? 'mine' : ''}>
              <td className="num">{i + 1}</td>
              <td className="label">{r.name}</td>
              <td className="label">
                <Kit team={teamById(r.teamId)} /> {name(r.teamId)}
              </td>
              <td className="num">
                <strong>{r.goals}</strong>
              </td>
              <td className="num">{r.assists}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

// ------------------------------------------------------------------ ceremony

function Ceremony(props: { tournament: Tournament; onBack: () => void; onNew: () => void }) {
  const t = useT()
  const name = useTeamName()
  const quit = useUi((s) => s.quitToTitle)
  const abandon = useTournament((s) => s.abandon)
  const tm = props.tournament
  const p = podium(tm)!
  const scorer = topScorers(tm)[0]
  const best = bestPlayer(tm)
  const place = (key: TranslationKey, ids: string[], cls: string) => (
    <div className={`podium-place ${cls}`}>
      <span className="podium-label">{t(key)}</span>
      {ids.map((id) => (
        <span key={id} className={id === tm.humanTeam ? 'podium-team mine' : 'podium-team'}>
          <Kit team={teamById(id)} /> {name(id)}
        </span>
      ))}
    </div>
  )
  return (
    <div className="title-screen">
      <div
        className="dialog setup-card tournament-card ceremony"
        data-testid="tournament-ceremony-screen"
        data-menu
      >
        <header className="dialog-header">
          <div>
            <h1>{t('tournament.ceremony')}</h1>
            <p className="subtitle">{t(`tournament.comp.${tm.competition}` as TranslationKey)}</p>
          </div>
        </header>
        <div className="dialog-body">
          <div className="podium" data-testid="podium">
            {place('tournament.runnerUp', [p.runnerUp], 'second')}
            {place('tournament.champion', [p.champion], 'first')}
            {place('tournament.third', p.third, 'third')}
          </div>
          {p.champion === tm.humanTeam && <p className="ceremony-cheer">{t('tournament.youWon')}</p>}
          <div className="dialog-cols">
            {scorer && (
              <section className="dialog-card" data-testid="award-top-scorer">
                <h3>{t('tournament.topScorer')}</h3>
                <p>
                  <strong>{scorer.name}</strong> ({name(scorer.teamId)})
                </p>
                <p className="card-help">{t('tournament.goalsN', { n: scorer.goals })}</p>
              </section>
            )}
            {best && (
              <section className="dialog-card" data-testid="award-best-player">
                <h3>{t('tournament.bestPlayer')}</h3>
                <p>
                  <strong>{best.name}</strong> ({name(best.teamId)})
                </p>
                <p className="card-help">
                  {t('tournament.goalsAssists', { g: best.goals, a: best.assists })}
                </p>
              </section>
            )}
          </div>
        </div>
        <footer className="dialog-actions">
          <div className="dialog-actions-group">
            <button onClick={quit}>{t('menu.quit')}</button>
            <button data-testid="ceremony-tables" onClick={props.onBack}>
              {t('tournament.viewTables')}
            </button>
          </div>
          <button
            className="primary"
            autoFocus
            data-testid="ceremony-new"
            onClick={() => {
              abandon()
              props.onNew()
            }}
          >
            {t('tournament.newTournament')}
          </button>
        </footer>
      </div>
    </div>
  )
}
