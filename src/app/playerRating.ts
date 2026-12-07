import type { PlayerMatchStats } from '../simulation/MatchState'

/**
 * A match rating 1.0-10.0 (one decimal) from a player's statistics: 6.0 for an ordinary game, up for
 * goals, assists, a good +/-, accurate passing, shots on target, saves and won tackles, down for a bad
 * +/-, wasted passes and fouls. Null for a player who did not play.
 */
export function playerRating(st: PlayerMatchStats): number | null {
  if (st.seconds <= 0) return null
  let r = 6
  r += st.goals * 1.0 + st.assists * 0.6
  r += st.plusMinus * 0.3
  r += st.shotsOnTarget * 0.15
  r += st.saves * 0.3
  r += st.tacklesWon * 0.1
  r -= st.fouls * 0.15
  if (st.passes >= 3) r += (st.passesCompleted / st.passes - 0.75) * 2.5
  r += Math.min(st.passesCompleted, 30) * 0.02
  return Math.round(Math.min(10, Math.max(1, r)) * 10) / 10
}
