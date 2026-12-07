import type { SeededRandom } from '../../core/random/SeededRandom'
import { dist, len } from '../../core/math/vec2'
import type { MatchState, PlayerState } from '../../simulation/MatchState'
import { FOUL, POKE } from '../../simulation/SimulationConfig'
import type { AIActions } from '../common'

/**
 * A computer defender at the ball stabs it away (`POKE`) now and then, so a shielding carrier cannot
 * surf round the court. Not running flat out (that is how fouls happen) and not again on the same
 * carrier inside the foul's repeat window.
 */
export function maybePoke(
  state: MatchState,
  p: PlayerState,
  actions: AIActions,
  rng: SeededRandom,
  decide: boolean,
): void {
  const b = state.ball
  if (!decide || !actions.poke || state.phase !== 'play' || p.role === 'GK' || state.drill) return
  if (b.ownerId === null || b.inHands || p.tackleCooldown > 0) return
  const owner = state.players[b.ownerId]!
  if (owner.team === p.team || dist(p.pos, b.pos) > POKE.reach || len(p.vel) > POKE.maxSpeed) return
  if (p.tackleStreakTimer > 0 && p.tackleStreakOn === owner.id && FOUL.repeatWindow > 0) return
  if (!rng.chance(POKE.decide)) return
  p.tackleStreakOn = owner.id
  p.tackleStreakTimer = FOUL.repeatWindow
  actions.poke(p)
}
