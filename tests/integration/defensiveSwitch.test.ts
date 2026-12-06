import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'

/** Their carrier past our controlled player 4 (chasing him), our fixo 1 goal-side ahead of him. */
function run(mode: 'nearest' | 'assisted' | 'manual', seed: number) {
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
  c.pos = at(0, 13)
  c.vel = { x: 0, y: -up * 5 }
  c.facing = Math.atan2(-up, 0)
  s.ball.ownerId = 7
  s.ball.mode = 'controlled'
  s.ball.pos = at(0, 12.6)
  s.ball.lastTouchTeam = 1
  s.possessionTeam = 1
  const chaser = sim.player(4)
  chaser.pos = at(0.3, 14.5)
  chaser.vel = { x: 0, y: -up * 4 }
  const fixo = sim.player(1)
  fixo.pos = at(0.8, 6.5)
  sim.player(2).pos = at(8, 16)
  sim.player(3).pos = at(-8, 16)
  for (const id of [6, 8, 9]) sim.player(id).pos = at(-6 + id, 22)
  s.controlledId = 4
  s.autoSwitchHold = 0
  s.autoSwitchCooldown = 0
  let when = -1
  let gap = -1
  for (let i = 0; i < 90; i++) {
    sim.step([{ type: 'Move', dir: { x: 0, y: -up }, sprint: true, sole: false }])
    if (s.controlledId === 1 && when < 0) {
      when = i / 60
      gap = Math.hypot(c.pos.x - fixo.pos.x, c.pos.y - fixo.pos.y)
    }
  }
  return { when, gap }
}

describe('switching when our controlled defender is beaten', () => {
  it('control goes to the defender goal-side of the ball at once (nearest and assisted)', () => {
    for (const mode of ['nearest', 'assisted'] as const)
      for (const seed of [1, 2, 3]) {
        // (Before: never, or only when the carrier was 1.7-3 m from him.)
        const r = run(mode, seed)
        expect(r.when).toBeGreaterThanOrEqual(0)
        expect(r.when).toBeLessThan(0.3)
        expect(r.gap).toBeGreaterThan(4)
      }
  })

  it('manual mode still leaves it to the switch button', () => {
    expect(run('manual', 1).when).toBe(-1)
  })
})
