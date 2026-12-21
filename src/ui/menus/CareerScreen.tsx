import { useState } from 'react'
import { teamDisplayName, type TeamDefinition } from '../../data/teams'
import type { TranslationKey } from '../../localization/i18n'
import {
  CAREER_LEAGUE,
  LEAGUE_ROUNDS,
  clubSquad,
  currentRound,
  humanFixture,
  isSeasonOver,
  leagueScorers,
  leagueStandings,
  playerOverall,
  seasonLabel,
  type Career,
} from '../../career/career'
import { teamById, type Fixture } from '../../tournament/tournament'
import { CAREER_SLOTS } from '../careerSaves'
import { useCareer } from '../careerStore'
import { useUi } from '../store'
import { useT } from '../useT'
import { DialogTabs } from './DialogTabs'
import { TacticsSelect } from './TacticsSelect'

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`
}

function useClubName(): (id: string) => string {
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

/** Career mode (M9a): the save slots, a new career's club, and the season overview. */
export function CareerScreen() {
  const career = useCareer((s) => s.career)
  return career ? <CareerHub career={career} /> : <CareerSlots />
}

function CareerSlots() {
  const t = useT()
  const name = useClubName()
  const quit = useUi((s) => s.quitToTitle)
  const { slots, loadSlot, deleteSlot, saveError } = useCareer()
  const [newSlot, setNewSlot] = useState<number | null>(null)
  if (newSlot !== null) return <NewCareer slot={newSlot} onCancel={() => setNewSlot(null)} />
  return (
    <div className="title-screen">
      <div className="dialog setup-card tournament-card" data-testid="career-slots" data-menu>
        <header className="dialog-header">
          <div>
            <h1>{t('career.title')}</h1>
            <p className="subtitle">{t('career.subtitle')}</p>
          </div>
        </header>
        <div className="dialog-body">
          {saveError && <p className="card-help">{t('career.saveError')}</p>}
          {Array.from({ length: CAREER_SLOTS }, (_, i) => {
            const meta = slots?.[i] ?? null
            return (
              <section key={i} className="dialog-card" data-testid={`career-slot-${i}`}>
                <h3>
                  {t('career.slot', { n: i + 1 })}{' '}
                  {meta && (
                    <span className="card-sub">
                      <Kit team={teamById(meta.club)} /> {name(meta.club)} · {seasonLabel(meta.season)} ·{' '}
                      {meta.round === null
                        ? t('career.seasonOver')
                        : t('career.round', { n: meta.round, total: LEAGUE_ROUNDS })}
                    </span>
                  )}
                </h3>
                <div className="dialog-actions-group">
                  {meta ? (
                    <>
                      <button
                        className="primary"
                        data-testid={`career-continue-${i}`}
                        onClick={() => void loadSlot(i)}
                      >
                        {t('career.continue')}
                      </button>
                      <button
                        data-testid={`career-delete-${i}`}
                        onClick={() => {
                          if (window.confirm(t('career.deleteConfirm'))) void deleteSlot(i)
                        }}
                      >
                        {t('career.delete')}
                      </button>
                    </>
                  ) : (
                    <button data-testid={`career-new-${i}`} disabled={!slots} onClick={() => setNewSlot(i)}>
                      {t('career.new')}
                    </button>
                  )}
                </div>
              </section>
            )
          })}
        </div>
        <footer className="dialog-actions">
          <button onClick={quit}>{t('menu.quit')}</button>
        </footer>
      </div>
    </div>
  )
}

function NewCareer({ slot, onCancel }: { slot: number; onCancel: () => void }) {
  const t = useT()
  const name = useClubName()
  const newCareer = useCareer((s) => s.newCareer)
  const [club, setClub] = useState(CAREER_LEAGUE[0]!)
  const clubs = [...CAREER_LEAGUE].sort((a, b) => (teamById(b)?.quality ?? 0) - (teamById(a)?.quality ?? 0))
  return (
    <div className="title-screen">
      <div className="dialog setup-card tournament-card" data-testid="career-new" data-menu>
        <header className="dialog-header">
          <div>
            <h1>{t('career.new')}</h1>
            <p className="subtitle">{t('career.pickClub')}</p>
          </div>
        </header>
        <div className="dialog-body">
          <section className="dialog-card">
            <ul className="career-clubs">
              {clubs.map((id) => (
                <li key={id}>
                  <label>
                    <input
                      type="radio"
                      name="career-club"
                      data-testid={`career-club-${id}`}
                      checked={club === id}
                      onChange={() => setClub(id)}
                    />{' '}
                    <Kit team={teamById(id)} /> {name(id)}{' '}
                    <span className="card-sub">
                      {t('career.strength', { q: teamById(id)?.quality ?? 0 })}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        </div>
        <footer className="dialog-actions">
          <button onClick={onCancel}>{t('career.back')}</button>
          <button
            className="primary"
            autoFocus
            data-testid="career-start"
            // A new career's seed (UI only: the career is deterministic from it).
            onClick={() => void newCareer(slot, club, Math.floor(Math.random() * 0x7fffffff))}
          >
            {t('career.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}

type HubTab = 'table' | 'fixtures' | 'scorers' | 'squad' | 'tactics'
const HUB_TABS = [
  { id: 'table', label: 'career.tab.table' },
  { id: 'fixtures', label: 'career.tab.fixtures' },
  { id: 'scorers', label: 'tournament.tab.scorers' },
  { id: 'squad', label: 'career.tab.squad' },
  { id: 'tactics', label: 'tab.tactics' },
] as const satisfies readonly { id: HubTab; label: TranslationKey }[]

function FixtureLine({ f, human }: { f: Fixture; human: string }) {
  const name = useClubName()
  const r = f.result
  return (
    <li className={f.home === human || f.away === human ? 'mine' : ''}>
      <span className="tf-team home">
        {name(f.home)} <Kit team={teamById(f.home)} />
      </span>
      <span className="tf-score">{r ? `${r.home}–${r.away}` : '–'}</span>
      <span className="tf-team">
        <Kit team={teamById(f.away)} /> {name(f.away)}
      </span>
    </li>
  )
}

function CareerHub({ career: c }: { career: Career }) {
  const t = useT()
  const name = useClubName()
  const quit = useUi((s) => s.quitToTitle)
  const { playMine, simulateMine, simulateSeason, nextSeason, close, saveError } = useCareer()
  const [tab, setTab] = useState<HubTab>('table')
  const round = currentRound(c)
  const next = humanFixture(c)
  const over = isSeasonOver(c)
  const table = leagueStandings(c)
  const place = table.findIndex((r) => r.teamId === c.humanClub) + 1
  const last = [...c.fixtures]
    .reverse()
    .find((f) => f.result && (f.home === c.humanClub || f.away === c.humanClub))
  return (
    <div className="title-screen">
      <div className="dialog setup-card tournament-card" data-testid="career-hub" data-menu>
        <header className="dialog-header">
          <div>
            <h1>
              <Kit team={teamById(c.humanClub)} /> {name(c.humanClub)}
            </h1>
            <p className="subtitle">
              {t('career.league')} {seasonLabel(c.season)} ·{' '}
              {round === null
                ? t('career.seasonOver')
                : t('career.round', { n: round, total: LEAGUE_ROUNDS })}{' '}
              · {t('career.place', { n: place })}
            </p>
          </div>
        </header>
        <section className="dialog-card tournament-next">
          {next && (
            <>
              <h3>
                {t('career.next')}{' '}
                <span className="card-sub">
                  {t(next.home === c.humanClub ? 'career.homeMatch' : 'career.awayMatch')}
                </span>
              </h3>
              <ul className="tournament-fixtures big">
                <FixtureLine f={next} human={c.humanClub} />
              </ul>
            </>
          )}
          {over && (
            <p data-testid="career-season-over">
              {t('career.champion')}: <strong>{name(table[0]!.teamId)}</strong> ·{' '}
              {t('career.finalPlace', { n: place })}
            </p>
          )}
          {last && (
            <p className="card-help" data-testid="career-last">
              {t('tournament.lastMatch')}: {name(last.home)} {last.result!.home}–{last.result!.away}{' '}
              {name(last.away)}
            </p>
          )}
          {saveError && <p className="card-help">{t('career.saveError')}</p>}
        </section>
        <DialogTabs<HubTab> tabs={HUB_TABS} value={tab} onChange={(id) => setTab(id)} testId="career-tab" />
        <div className="dialog-body">
          {tab === 'table' && <TableView career={c} />}
          {tab === 'fixtures' && <FixturesView career={c} />}
          {tab === 'scorers' && <ScorersView career={c} />}
          {tab === 'squad' && <SquadView career={c} />}
          {tab === 'tactics' && <TacticsSelect />}
        </div>
        <footer className="dialog-actions">
          <div className="dialog-actions-group">
            <button onClick={quit}>{t('menu.quit')}</button>
            <button data-testid="career-close" onClick={close}>
              {t('career.saves')}
            </button>
          </div>
          {next && (
            <div className="dialog-actions-group">
              <button data-testid="career-sim-season" onClick={simulateSeason}>
                {t('career.simulateSeason')}
              </button>
              <button data-testid="career-simulate" onClick={simulateMine}>
                {t('tournament.simulate')}
              </button>
              <button className="primary" autoFocus data-testid="career-play" onClick={playMine}>
                {t('tournament.play')}
              </button>
            </div>
          )}
          {over && (
            <button className="primary" autoFocus data-testid="career-next-season" onClick={nextSeason}>
              {t('career.nextSeason')}
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}

function TableView({ career: c }: { career: Career }) {
  const t = useT()
  const name = useClubName()
  return (
    <section className="dialog-card" data-testid="career-table">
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
          {leagueStandings(c).map((r, i) => (
            <tr key={r.teamId} className={r.teamId === c.humanClub ? 'mine' : ''}>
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
              <td className="num">{r.gf - r.ga}</td>
              <td className="num">
                <strong>{r.points}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {c.history.length > 0 && (
        <p className="card-help">
          {t('career.history')}:{' '}
          {c.history
            .map(
              (h) =>
                `${seasonLabel(h.season)} ${t('career.placeShort', { n: h.place })} (${name(h.champion)})`,
            )
            .join(' · ')}
        </p>
      )}
    </section>
  )
}

function FixturesView({ career: c }: { career: Career }) {
  const t = useT()
  const round = currentRound(c)
  // The last played round's results, and the user's own season.
  const lastPlayed = round === null ? LEAGUE_ROUNDS : round - 1
  const results = c.fixtures.filter((f) => f.order === lastPlayed)
  const mine = c.fixtures.filter((f) => f.home === c.humanClub || f.away === c.humanClub)
  return (
    <div className="tournament-tables">
      {lastPlayed > 0 && (
        <section className="dialog-card" data-testid="career-round-results">
          <h3>{t('career.roundResults', { n: lastPlayed })}</h3>
          <ul className="tournament-fixtures">
            {results.map((f) => (
              <FixtureLine key={f.id} f={f} human={c.humanClub} />
            ))}
          </ul>
        </section>
      )}
      <section className="dialog-card">
        <h3>{t('career.mySchedule')}</h3>
        <ul className="tournament-fixtures">
          {mine.map((f) => (
            <FixtureLine key={f.id} f={f} human={c.humanClub} />
          ))}
        </ul>
      </section>
    </div>
  )
}

function ScorersView({ career: c }: { career: Career }) {
  const t = useT()
  const name = useClubName()
  const rows = leagueScorers(c).slice(0, 20)
  if (rows.length === 0) return <p className="card-help">{t('tournament.noGoals')}</p>
  return (
    <section className="dialog-card" data-testid="career-scorers">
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
            <tr key={`${r.teamId}|${r.name}`} className={r.teamId === c.humanClub ? 'mine' : ''}>
              <td className="num">{i + 1}</td>
              <td className="label">{r.name}</td>
              <td className="label">
                <Kit team={teamById(r.teamId)} /> {name(r.teamId)}
              </td>
              <td className="num">{r.goals}</td>
              <td className="num">{r.assists}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function SquadView({ career: c }: { career: Career }) {
  const t = useT()
  return (
    <section className="dialog-card" data-testid="career-squad">
      <table className="end-stats tournament-table">
        <thead>
          <tr>
            <th className="num">#</th>
            <th className="label">{t('tournament.col.player')}</th>
            <th className="label">{t('career.col.position')}</th>
            <th className="num">{t('career.col.age')}</th>
            <th className="num">{t('career.col.overall')}</th>
          </tr>
        </thead>
        <tbody>
          {clubSquad(c, c.humanClub).map((p, i) => (
            <tr key={p.id} className={i < 5 ? 'mine' : ''}>
              <td className="num">{p.shirtNumber}</td>
              <td className="label">
                {p.firstName} {p.lastName}
              </td>
              <td className="label">{t(`role.${p.position}` as TranslationKey)}</td>
              <td className="num">{p.age}</td>
              <td className="num">{playerOverall(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="card-help">{t('career.squadNote')}</p>
    </section>
  )
}
