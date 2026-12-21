import { create } from 'zustand'
import { TEAM_LIBRARY } from '../data/teams'
import {
  clubSquad,
  createCareer,
  humanFixture,
  recordHumanResult,
  simulateHumanRound,
  simulateRestOfSeason,
  startNextSeason,
  type Career,
} from '../career/career'
import type { FixtureResult, GoalRecord } from '../tournament/tournament'
import type { PlayerProfile } from '../simulation/MatchState'
import { defaultSaves, type CareerSaveStore, type SaveMeta } from './careerSaves'
import { useUi, type MatchResult, type QuickMatchSetup } from './store'

export interface CareerUiState {
  /** The save slots (null: empty), loaded when the career screen opens. */
  slots: (SaveMeta | null)[] | null
  /** The open career and its slot, else null (the slot list shows). */
  career: Career | null
  slot: number | null
  /** The fixture being played on the match screen, else null. */
  playing: string | null
  /** The Quick Match choices to put back after a career match. */
  saved: Pick<QuickMatchSetup, 'homeIndex' | 'awayIndex' | 'spectate' | 'coach'> | null
  /** A save failed (IndexedDB unavailable or full). */
  saveError: boolean
  open(): void
  refreshSlots(): Promise<void>
  newCareer(slot: number, club: string, seed: number): Promise<void>
  loadSlot(slot: number): Promise<void>
  deleteSlot(slot: number): Promise<void>
  /** Back to the slot list (the career stays saved). */
  close(): void
  simulateMine(): void
  simulateSeason(): void
  nextSeason(): void
  playMine(): void
  recordMatch(result: MatchResult): void
  leaveMatch(): void
  /** The squads [user's club, opponent] of the match being played, for `MatchSetup.squads`. */
  matchSquads(): [PlayerProfile[], PlayerProfile[]] | null
}

let saves: CareerSaveStore = defaultSaves()
/** Tests: use another save store. */
export function setCareerSaves(s: CareerSaveStore): void {
  saves = s
}

const indexOf = (id: string) => TEAM_LIBRARY.findIndex((t) => t.id === id)

/** The user's match result as a fixture result (his club is the home side on the court). */
export function careerResultFromMatch(c: Career, fixtureId: string, m: MatchResult): FixtureResult | null {
  const f = c.fixtures.find((x) => x.id === fixtureId)
  if (!f) return null
  const humanHome = f.home === c.humanClub
  const opponent = humanHome ? f.away : f.home
  const goals: GoalRecord[] = m.goals
    .filter((g) => !g.ownGoal && g.scorer)
    .map((g) => ({ teamId: g.team === 0 ? c.humanClub : opponent, scorer: g.scorer!, assist: g.assist }))
  const [mine, theirs] = m.score
  return { home: humanHome ? mine : theirs, away: humanHome ? theirs : mine, goals, by: 'human' }
}

export const useCareer = create<CareerUiState>((set, get) => {
  const update = (career: Career) => {
    set({ career })
    const slot = get().slot
    if (slot === null) return
    saves.save(slot, career).then(
      () => set({ saveError: false }),
      () => set({ saveError: true }),
    )
  }
  const restoreQuick = () => {
    const saved = get().saved
    if (saved) useUi.getState().setQuickMatch(saved)
    set({ saved: null, playing: null })
  }
  return {
    slots: null,
    career: null,
    slot: null,
    playing: null,
    saved: null,
    saveError: false,
    open: () => {
      useUi.setState({ screen: 'career', paused: false, result: null, halftime: null })
      if (!get().career) void get().refreshSlots()
    },
    refreshSlots: async () => {
      try {
        set({ slots: await saves.list() })
      } catch {
        set({ slots: [null, null, null], saveError: true })
      }
    },
    newCareer: async (slot, club, seed) => {
      const career = createCareer({ humanClub: club, seed })
      set({ slot })
      update(career)
    },
    loadSlot: async (slot) => {
      const career = await saves.load(slot).catch(() => null)
      if (career) set({ career, slot })
    },
    deleteSlot: async (slot) => {
      await saves.remove(slot).catch(() => undefined)
      await get().refreshSlots()
    },
    close: () => {
      set({ career: null, slot: null })
      void get().refreshSlots()
    },
    simulateMine: () => {
      const c = get().career
      if (c) update(simulateHumanRound(c))
    },
    simulateSeason: () => {
      const c = get().career
      if (c) update(simulateRestOfSeason(c))
    },
    nextSeason: () => {
      const c = get().career
      if (c) update(startNextSeason(c))
    },
    playMine: () => {
      const c = get().career
      const f = c && humanFixture(c)
      if (!c || !f) return
      const opponent = f.home === c.humanClub ? f.away : f.home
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
      useUi.getState().setQuickMatch({
        homeIndex: indexOf(c.humanClub),
        awayIndex: indexOf(opponent),
        spectate: false,
        coach: false,
      })
      useUi.getState().startMatch()
    },
    recordMatch: (m) => {
      const c = get().career
      const id = get().playing
      const r = c && id ? careerResultFromMatch(c, id, m) : null
      restoreQuick()
      if (c && id && r) update(recordHumanResult(c, id, r))
      get().open()
    },
    leaveMatch: () => {
      restoreQuick()
      get().open()
    },
    matchSquads: () => {
      const c = get().career
      const id = get().playing
      const f = c && id ? c.fixtures.find((x) => x.id === id) : null
      if (!c || !f) return null
      const opponent = f.home === c.humanClub ? f.away : f.home
      return [clubSquad(c, c.humanClub), clubSquad(c, opponent)]
    },
  }
})
