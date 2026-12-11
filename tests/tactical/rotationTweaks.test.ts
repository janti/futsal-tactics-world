import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { SCENARIOS, applyScenario, demoPriorities } from '../../src/lab/scenarios'
import { sanitizeTweaks, type RotationTweak } from '../../src/ai/team/rotationLibrary'

/** The pohjakasi in the Lab (demonstration): where the fixo's run ends and when it starts. */
function baseEightRun(seed: number, tweak?: RotationTweak) {
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: null,
    rules: { halfLength: 99 * 60 },
    tactics: [
      {
        formation: '3-1',
        priorities: demoPriorities('baseEight'),
        ...(tweak ? { tweaks: { baseEight: tweak } } : {}),
      },
      {},
    ],
  })
  sim.state.drill = true
  sim.step()
  applyScenario(sim.state, SCENARIOS.baseEight, 0)
  for (let i = 0; i < 60 * 8; i++) {
    sim.step()
    const r = sim.state.rotation[0]
    if (r?.kind === 'baseEight') {
      const run = r.moves.find((m) => m.job === 'run')!
      return { target: { ...run.target }, wait: (run.startAt ?? sim.state.time) - sim.state.time }
    }
  }
  return null
}

describe('tweaks of the library rotations (Tactical Lab)', () => {
  it('are kept within the limits; one that changes nothing is dropped', () => {
    const t = sanitizeTweaks({ baseEight: { depth: 9, width: -1, delay: 0.5 }, butterfly: { depth: 0 } })
    expect(t.baseEight).toEqual({ depth: 4, width: -1, delay: 0.5 })
    expect(t.butterfly).toBeUndefined()
  })

  it('the pohjakasi run ends further up and narrower, and starts later', () => {
    let checked = 0
    for (const seed of [1, 2, 3, 4]) {
      const plain = baseEightRun(seed)
      const tweaked = baseEightRun(seed, { depth: 3, width: -2, delay: 1 })
      if (!plain || !tweaked) continue
      checked++
      const dir = 1
      expect((tweaked.target.y - plain.target.y) * dir).toBeGreaterThan(1.5)
      expect(Math.abs(tweaked.target.x)).toBeLessThan(Math.abs(plain.target.x) - 1)
      expect(tweaked.wait).toBeGreaterThan(plain.wait + 0.8)
    }
    expect(checked).toBeGreaterThanOrEqual(3)
  })
})
