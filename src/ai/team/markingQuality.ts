import { clamp } from '../../core/math/scalar'
import type { MatchState, TeamId } from '../../simulation/MatchState'

/**
 * How much worse a team marks than its opponents (0 = as well or better). From the outfield players'
 * reading of the game (positioning, anticipation, concentration, interception) against the other
 * team's: evenly matched teams (clubs among themselves, nations a few places apart) are unchanged, while a clearly
 * weaker team stands further off its men, sags more and leaves space (the user, 2026-12-12).
 */
// (max 0: switched off 2026-12-13, the user: the defending was more realistic before 2026-12-12.)
export const MARKING_GAP = { deadZone: 8, scale: 40, max: 0, extraGap: 0.8, extraSag: 0.15 } as const

function readingOfTheGame(state: MatchState, team: TeamId): number {
  let sum = 0
  let n = 0
  for (const p of state.players) {
    if (p.team !== team || p.role === 'GK') continue
    const a = p.profile.attributes
    sum += (a.positioning + a.anticipation + a.concentration + a.interception) / 4
    n++
  }
  return n > 0 ? sum / n : 0
}

/** 0..`MARKING_GAP.max`: how loosely this team marks against its opponent. */
export function markingLooseness(state: MatchState, team: TeamId): number {
  const diff = readingOfTheGame(state, (1 - team) as TeamId) - readingOfTheGame(state, team)
  return clamp((diff - MARKING_GAP.deadZone) / MARKING_GAP.scale, 0, MARKING_GAP.max)
}
