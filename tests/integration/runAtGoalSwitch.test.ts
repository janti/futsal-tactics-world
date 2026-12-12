import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'

type V = { x: number; y: number }
/** Their carrier running at goal; our controlled 4 level beside / just behind him; our 1 covering. */
function run(mode: 'nearest' | 'assisted', seed: number, chaser: V, cover: V, carrierX = 0) {
  const sim = new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam: 0,
    control: { defensiveSwitch: mode },
  })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  for (let i = 0; i < 120 && s.phase !== 'play'; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const gy = -s.teams[0].attackDir * COURT.halfLength
  const up = -Math.sign(gy)
  const at = (x: number, d: number) => ({ x, y: gy + up * d })
  const c = sim.player(7)
  c.pos = at(carrierX, 15)
  c.vel = { x: 0, y: -up * 5 }
  c.facing = Math.atan2(-up, 0)
  s.ball.ownerId = 7
  s.ball.mode = 'controlled'
  s.ball.pos = at(carrierX, 14.6)
  s.ball.lastTouchTeam = 1
  s.possessionTeam = 1
  const ch = sim.player(4)
  ch.pos = at(chaser.x, chaser.y)
  ch.vel = { x: 0, y: -up * 4 }
  const fixo = sim.player(1)
  fixo.pos = at(cover.x, cover.y)
  sim.player(2).pos = at(8, 20)
  sim.player(3).pos = at(-8, 20)
  for (const id of [6, 8, 9]) sim.player(id).pos = at(-6 + id, 24)
  s.controlledId = 4
  s.autoSwitchHold = 0
  s.autoSwitchCooldown = 0
  let when = -1
  let gap = -1
  for (let i = 0; i < 120; i++) {
    sim.step([{ type: 'Move', dir: { x: 0, y: -up }, sprint: true, sole: false }])
    if (s.controlledId === 1 && when < 0) {
      when = i / 60
      gap = Math.hypot(c.pos.x - fixo.pos.x, c.pos.y - fixo.pos.y)
    }
  }
  return { when, gap }
}

describe('switching when their carrier runs at our goal', () => {
  it('control goes at once to the man goal-side of him, not to one level with him (nearest and assisted)', () => {
    // (Before: 1.3-1.9 s late or never with our man level with or beside the carrier.)
    const cases: [V, V, number][] = [
      [{ x: 1.5, y: 15 }, { x: 0.5, y: 7 }, 0],
      [{ x: 0.8, y: 15.8 }, { x: 4, y: 6 }, 0],
      [{ x: -2, y: 15.2 }, { x: 2.5, y: 4 }, -3],
    ]
    for (const mode of ['nearest', 'assisted'] as const)
      for (const [ch, cv, cx] of cases)
        for (const seed of [1, 2]) {
          const r = run(mode, seed, ch, cv, cx)
          expect(r.when).toBeGreaterThanOrEqual(0)
          expect(r.when).toBeLessThan(0.1)
          expect(r.gap).toBeGreaterThan(5)
        }
  })

  it('a man shoulder to shoulder with the carrier keeps control while he is on the ball', () => {
    for (const mode of ['nearest', 'assisted'] as const) {
      const r = run(mode, 1, { x: 0.9, y: 14.8 }, { x: 0.5, y: 7 }, 0)
      expect(r.when).toBeGreaterThan(0.1)
    }
  })
})
