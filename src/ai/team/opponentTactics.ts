/**
 * The computer opponent's tactics in a match: the same movement library as the Tactical Lab's. Each half
 * it plays one of the presets (3-1, 4-0 and 2-2 all occur), so over a few matches every rotation and
 * combination is met. Deterministic from `pick` (the session draws one per match).
 */
import { SeededRandom } from '../../core/random/SeededRandom'
import type { PressingHeight, TeamTactics } from '../../simulation/Tactics'
import { PRESETS, presetSettings, type PresetId } from './rotationLibrary'

const ORDER: readonly PresetId[] = ['classic31', 'fluid40', 'direct', 'positional', 'combination', 'compact']

/** Mostly a mid block; now and then low or high. */
const PRESSING_MIX: readonly PressingHeight[] = ['mid', 'mid', 'mid', 'high', 'low']

export function opponentTactics(pick: number, half: 1 | 2): Partial<TeamTactics> {
  const rng = new SeededRandom(pick * 2 + half)
  const first = pick % ORDER.length
  // The second half brings another one: from 3-1 to 4-0, for example.
  const id = ORDER[(first + (half === 2 ? 1 : 0)) % ORDER.length]!
  return {
    formation: PRESETS[id].formation,
    pressing: PRESSING_MIX[Math.floor(rng.range(0, PRESSING_MIX.length))]!,
    rotations: true,
    ...presetSettings(id),
  }
}
