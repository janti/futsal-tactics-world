import type { SeededRandom } from '../../core/random/SeededRandom'
import { dist, len } from '../../core/math/vec2'
import type { MatchState, PlayerState } from '../../simulation/MatchState'
import { FOUL, HUMAN_PRESS, POKE, pokeReach } from '../../simulation/SimulationConfig'
import { humanPress } from './offBall'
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
  if (owner.team === p.team || dist(p.pos, b.pos) > pokeReach(state, owner)) return
  // (A man sprinting across with it is stabbed at even at speed: a foul often enough.)
  const human = humanPress(state, owner)
  if (len(p.vel) > POKE.maxSpeed && human !== 'sprint') return
  // (More often at a human doing nothing with it, surfing on the sole, or turning his back in his
  // attacking half; at a man surfing, the repeat window does not hold him back.)
  if (
    human !== 'surf' &&
    human !== 'sprint' &&
    p.tackleStreakTimer > 0 &&
    p.tackleStreakOn === owner.id &&
    FOUL.repeatWindow > 0
  )
    return
  const chance =
    human === 'still'
      ? HUMAN_PRESS.stillPoke
      : human === 'surf' || human === 'sprint'
        ? HUMAN_PRESS.surfPoke
        : human === 'back'
          ? HUMAN_PRESS.backPoke
          : POKE.decide
  if (!rng.chance(chance)) return
  p.tackleStreakOn = owner.id
  p.tackleStreakTimer = FOUL.repeatWindow
  actions.poke(p)
}
