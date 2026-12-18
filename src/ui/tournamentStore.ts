import { create } from 'zustand'
import { platform } from '../platform'
import { TEAM_LIBRARY } from '../data/teams'
import {
  createTournament,
  involvesHuman,
  nextFixture,
  sanitizeTournament,
  setResult,
  settleHumanDraw,
  simulateFixture,
  simulateRound,
  simulateUntilHuman,
  type FixtureResult,
  type GoalRecord,
  type Tournament,
} from '../tournament/tournament'
import type { CompetitionId } from '../tournament/formats'
import { useUi, type MatchResult, type QuickMatchSetup } from './store'

/** The tournament in progress (persisted), and the fixture the human is playing now. */
const TOURNAMENT_KEY = 'ftw.tournament'

export interface TournamentUiState {
  tournament: Tournament | null
  /** The fixture being played on the match screen, else null. */
  playing: string | null
  /** The Quick Match teams and spectator flag to put back after a tournament match. */
  saved: Pick<QuickMatchSetup, 'homeIndex' | 'awayIndex' | 'spectate' | 'coach'> | null
  /** Open the tournament screen (the saved tournament, or the setup). */
  open(): void
  start(opts: {
    competition: CompetitionId
    groups: string[][]
    humanTeam: string
    seed: number
    presetName?: string
  }): void
  abandon(): void
  /** The human's team is out: simulate the current round. */
  simulateRound(): void
  /** Simulate the human's own next match. */
  simulateMine(): void
  /** Play the human's next match on the match screen. */
  playMine(): void
  /** The human's match ended: record it and go back to the tournament. */
  recordMatch(result: MatchResult): void
  /** Leave the match without a result (it can be played again). */
  leaveMatch(): void
}

function load(): Tournament | null {
  try {
    return sanitizeTournament(JSON.parse(platform.storage.get(TOURNAMENT_KEY) ?? 'null'))
  } catch {
    return null
  }
}

function persist(t: Tournament | null): void {
  try {
    if (t) platform.storage.set(TOURNAMENT_KEY, JSON.stringify(t))
    else platform.storage.remove(TOURNAMENT_KEY)
  } catch {
    /* ignore */
  }
}

const indexOf = (id: string) => TEAM_LIBRARY.findIndex((t) => t.id === id)

/** A human match's result as a fixture result (the human's team is always the home side on the court). */
export function fixtureResultFromMatch(
  t: Tournament,
  fixtureId: string,
  m: MatchResult,
): FixtureResult | null {
  const f = t.fixtures.find((x) => x.id === fixtureId)
  if (!f) return null
  const humanHome = f.home === t.humanTeam
  const opponent = humanHome ? f.away : f.home
  const goals: GoalRecord[] = m.goals
    .filter((g) => !g.ownGoal && g.scorer)
    .map((g) => ({ teamId: g.team === 0 ? t.humanTeam : opponent, scorer: g.scorer!, assist: g.assist }))
  const [mine, theirs] = m.score
  const result: FixtureResult = {
    home: humanHome ? mine : theirs,
    away: humanHome ? theirs : mine,
    goals,
    by: 'human',
  }
  return settleHumanDraw(t, f, result)
}

export const useTournament = create<TournamentUiState>((set, get) => {
  const update = (t: Tournament | null) => {
    persist(t)
    set({ tournament: t })
  }
  const restoreQuick = () => {
    const saved = get().saved
    if (saved) useUi.getState().setQuickMatch(saved)
    set({ saved: null, playing: null })
  }
  return {
    tournament: load(),
    playing: null,
    saved: null,
    open: () => useUi.setState({ screen: 'tournament', paused: false, result: null, halftime: null }),
    start: (opts) => update(simulateUntilHuman(createTournament(opts))),
    abandon: () => update(null),
    simulateRound: () => {
      const t = get().tournament
      if (t) update(simulateRound(t))
    },
    simulateMine: () => {
      const t = get().tournament
      const f = t && nextFixture(t)
      if (!t || !f || !involvesHuman(t, f)) return
      update(simulateUntilHuman(setResult(t, f.id, simulateFixture(t, f))))
    },
    playMine: () => {
      const t = get().tournament
      const f = t && nextFixture(t)
      if (!t || !f || !involvesHuman(t, f)) return
      const opponent = f.home === t.humanTeam ? f.away : f.home
      const q = useUi.getState().quickMatch
      set({
        playing: f.id,
        saved: get().saved ?? {
          homeIndex: q.homeIndex,
          awayIndex: q.awayIndex,
          spectate: q.spectate,
          coach: q.coach,
        },
      })
      useUi
        .getState()
        .setQuickMatch({
          homeIndex: indexOf(t.humanTeam),
          awayIndex: indexOf(opponent),
          spectate: false,
          coach: false,
        })
      useUi.getState().startMatch()
    },
    recordMatch: (m) => {
      const t = get().tournament
      const id = get().playing
      const r = t && id ? fixtureResultFromMatch(t, id, m) : null
      if (t && id && r) update(simulateUntilHuman(setResult(t, id, r)))
      restoreQuick()
      get().open()
    },
    leaveMatch: () => {
      restoreQuick()
      get().open()
    },
  }
})
