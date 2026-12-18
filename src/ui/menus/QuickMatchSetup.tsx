import { useEffect, useMemo, useState } from 'react'
import { ARENA_IDS } from '../../rendering/arenas'
import { TEAM_LIBRARY, teamDisplayName, type TeamCategory } from '../../data/teams'
import { hasLocalRosters } from '../../data/localRosters'
import { HALF_LENGTH_OPTIONS } from '../../simulation/MatchRules'
import { DIFFICULTIES } from '../../simulation/Difficulty'
import { createInitialState } from '../../simulation/MatchSimulation'
import type { PlayerProfile } from '../../simulation/MatchState'
import { MATCH_SEED_BASE, useUi } from '../store'
import { LineupEditor, type LineupPlayer } from './LineupEditor'
import { useT } from '../useT'
import { RotationSettingsPanel } from './RotationSettingsPanel'
import { TacticsSelect } from './TacticsSelect'
import { TacticalEditor } from './TacticalEditor'
import { DialogTabs } from './DialogTabs'

type SetupTab = 'match' | 'tactics' | 'editor' | 'rotations' | 'lineup'
/** The user's role in the match: play a player, coach from the bench (M8) or watch. */
const ROLES = ['play', 'coach', 'watch'] as const
type Role = (typeof ROLES)[number]
const ROLE_SETUP: Record<Role, { spectate: boolean; coach: boolean }> = {
  play: { spectate: false, coach: false },
  coach: { spectate: false, coach: true },
  watch: { spectate: true, coach: false },
}

const SETUP_TABS = [
  { id: 'match', label: 'tab.match' },
  { id: 'tactics', label: 'tab.tactics' },
  { id: 'editor', label: 'tab.editor' },
  { id: 'rotations', label: 'tab.rotations' },
  { id: 'lineup', label: 'tab.lineup' },
] as const satisfies readonly { id: SetupTab; label: string }[]
/** The tab shown when the screen opens again (kept for the session). */
let lastTab: SetupTab = 'match'

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, '0')}`
}

/** Quick Match setup: teams, half length and clock mode. Defaults are remembered; Enter starts. */
export function QuickMatchSetupScreen() {
  const t = useT()
  const q = useUi((s) => s.quickMatch)
  const setQuickMatch = useUi((s) => s.setQuickMatch)
  const role: Role = q.spectate ? 'watch' : q.coach ? 'coach' : 'play'
  const startMatch = useUi((s) => s.startMatch)
  const quit = useUi((s) => s.quitToTitle)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (e.code === 'Enter' && tag !== 'SELECT' && tag !== 'BUTTON') startMatch()
      if (e.code === 'Escape') quit()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [startMatch, quit])

  const lang = useUi((s) => s.lang)
  const pickTeam = (side: 'homeIndex' | 'awayIndex', index: number) => {
    const other = side === 'homeIndex' ? 'awayIndex' : 'homeIndex'
    const cat = TEAM_LIBRARY[index]!.category
    // The same team cannot play itself: swap if needed. Changing your team to another category (clubs,
    // men's or women's national teams) also moves the opponent into that category.
    if (q[other] === index) setQuickMatch({ [side]: index, [other]: q[side] })
    else if (side === 'homeIndex' && TEAM_LIBRARY[q[other]]!.category !== cat) {
      const opp = TEAM_LIBRARY.findIndex((t, i) => t.category === cat && i !== index)
      setQuickMatch({ [side]: index, [other]: opp >= 0 ? opp : q[other] })
    } else setQuickMatch({ [side]: index })
  }
  const groups: TeamCategory[] = ['club', 'men', 'women']
  // The next match's squad (same seed and teams as the match will have), to name the line-up slots.
  const matchKey = useUi((s) => s.matchKey)
  const squad = useMemo(() => {
    const st = createInitialState({
      seed: MATCH_SEED_BASE + matchKey + 1,
      home: TEAM_LIBRARY[q.homeIndex]!,
      away: TEAM_LIBRARY[q.awayIndex]!,
      humanTeam: 0,
    })
    const view = (p: PlayerProfile): LineupPlayer => ({
      profileId: p.id,
      number: p.shirtNumber,
      name: [p.firstName, p.lastName].filter(Boolean).join(' '),
      position: p.position,
    })
    return [
      ...st.players.filter((p) => p.team === 0 && p.role !== 'GK').map((p) => view(p.profile)),
      ...st.bench[0].filter((e) => e.profile.position !== 'GK').map((e) => view(e.profile)),
    ]
  }, [q.homeIndex, q.awayIndex, matchKey])

  const [tab, setTab] = useState<SetupTab>(lastTab)
  const pickTab = (id: SetupTab) => {
    lastTab = id
    setTab(id)
  }

  return (
    <div className="title-screen">
      <div className="dialog setup-card" data-testid="setup-screen" data-menu>
        <header className="dialog-header">
          <h1>{t('menu.quickMatch')}</h1>
        </header>
        <DialogTabs tabs={SETUP_TABS} value={tab} onChange={pickTab} testId="setup-tab" />

        <div className="dialog-body">
          {tab === 'match' && (
            <>
              <div className="setup-teams">
                {(['homeIndex', 'awayIndex'] as const).map((side) => {
                  const team = TEAM_LIBRARY[q[side]]!
                  return (
                    <label key={side} className="setup-team">
                      <span className="setup-label">
                        {t(side === 'homeIndex' ? 'setup.yourTeam' : 'setup.opponent')}
                      </span>
                      <span className="setup-kit" style={{ background: hex(team.primaryColor) }}>
                        <span style={{ background: hex(team.secondaryColor) }} />
                      </span>
                      <select
                        data-testid={side === 'homeIndex' ? 'setup-home' : 'setup-away'}
                        value={q[side]}
                        onChange={(e) => pickTeam(side, Number(e.target.value))}
                      >
                        {groups.map((g) => (
                          <optgroup key={g} label={t(`setup.category.${g}`)}>
                            {TEAM_LIBRARY.map((tm, i) =>
                              tm.category === g ? (
                                <option key={tm.id} value={i}>
                                  {tm.rank !== undefined ? `${tm.rank}. ` : ''}
                                  {teamDisplayName(tm, lang)}
                                </option>
                              ) : null,
                            )}
                          </optgroup>
                        ))}
                      </select>
                    </label>
                  )
                })}
                <span className="setup-vs" aria-hidden>
                  {t('setup.vs')}
                </span>
              </div>
              <div className="dialog-cols">
                <section className="dialog-card">
                  <h3>{t('setup.length')}</h3>
                  <div className="segmented" role="group" aria-label={t('setup.halfLength')}>
                    {HALF_LENGTH_OPTIONS.map((m) => (
                      <button
                        key={m}
                        data-testid={`half-${m}`}
                        className={m === q.halfMinutes ? 'active' : ''}
                        onClick={() => setQuickMatch({ halfMinutes: m })}
                      >
                        {t('setup.minutes', { n: m })}
                      </button>
                    ))}
                  </div>
                  <p className="card-help">{t('setup.halfLength')}</p>
                  <label className="setup-check">
                    <input
                      type="checkbox"
                      data-testid="setup-effective"
                      checked={q.effectiveClock}
                      onChange={(e) => setQuickMatch({ effectiveClock: e.target.checked })}
                    />
                    <span>{t('setup.effectiveClock')}</span>
                  </label>
                </section>
                <section className="dialog-card">
                  <h3>{t('setup.difficulty')}</h3>
                  <div className="segmented" role="group" aria-label={t('setup.difficulty')}>
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        data-testid={`difficulty-${d}`}
                        className={d === q.difficulty ? 'active' : ''}
                        onClick={() => setQuickMatch({ difficulty: d })}
                      >
                        {t(`setup.difficulty.${d}`)}
                      </button>
                    ))}
                  </div>
                  <p className="card-help">{t(`setup.difficulty.${q.difficulty}.help`)}</p>
                  <h3>{t('setup.role')}</h3>
                  <div className="segmented" role="group" aria-label={t('setup.role')}>
                    {ROLES.map((r) => (
                      <button
                        key={r}
                        data-testid={`setup-role-${r}`}
                        className={r === role ? 'active' : ''}
                        onClick={() => setQuickMatch(ROLE_SETUP[r])}
                      >
                        {t(`setup.role.${r}`)}
                      </button>
                    ))}
                  </div>
                  <p className="card-help">{t(`setup.role.${role}.help`)}</p>
                  {role === 'coach' && (
                    <label className="setup-check">
                      <input
                        type="checkbox"
                        data-testid="setup-coach-autosubs"
                        checked={q.coachAutoSubs}
                        onChange={(e) => setQuickMatch({ coachAutoSubs: e.target.checked })}
                      />
                      <span>{t('setup.coachAutoSubs')}</span>
                    </label>
                  )}
                </section>
              </div>
              <section className="dialog-card setup-arena">
                <h3>{t('setup.arena')}</h3>
                <div className="segmented" role="group" aria-label={t('setup.arena')}>
                  {ARENA_IDS.map((a) => (
                    <button
                      key={a}
                      data-testid={`arena-${a}`}
                      className={a === q.arena ? 'active' : ''}
                      onClick={() => setQuickMatch({ arena: a })}
                    >
                      {t(`setup.arena.${a}`)}
                    </button>
                  ))}
                </div>
                <p className="card-help">{t(`setup.arena.${q.arena}.help`)}</p>
              </section>
              <p className="card-help setup-next">{t('setup.nextTabs')}</p>
              {hasLocalRosters() && (
                <p className="setting-help setup-footnote" data-testid="local-rosters-note">
                  {t('setup.localRosters')}
                </p>
              )}
            </>
          )}

          {tab === 'tactics' && <TacticsSelect />}

          {tab === 'editor' && <TacticalEditor />}

          {tab === 'rotations' && (
            <RotationSettingsPanel
              testId="setup-rot"
              value={q.rotation}
              onChange={(rotation) => setQuickMatch({ rotation })}
              onFormation={(formation) => setQuickMatch({ formation })}
            />
          )}

          {tab === 'lineup' && (
            <LineupEditor
              testId="setup-lineup"
              players={squad}
              value={q.lineup}
              onChange={(lineup) => setQuickMatch({ lineup })}
            />
          )}
        </div>

        <footer className="dialog-actions">
          <button onClick={quit}>{t('setup.back')}</button>
          <button className="primary" data-testid="start-match" autoFocus onClick={startMatch}>
            {t('setup.start')}
          </button>
        </footer>
      </div>
    </div>
  )
}
