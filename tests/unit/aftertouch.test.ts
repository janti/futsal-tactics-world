import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT } from '../../src/simulation/SimulationConfig'

/**
 * The human's 1 shoots straight at goal from 12 m out, then holds the stick `after` (y: towards goal,
 * x: to his right)
 * for half a second. Returns the ball's sideways offset from the shooting line and its height then.
 */
function shot(after: { x: number; y: number } | null, power = 0.7, lift = false) {
  const sim = new MatchSimulation({ seed: 5, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const gy = dir * COURT.halfLength
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    // Everybody out of the way, their keeper far to the side.
    if (p.id !== 1) p.pos = { x: p.team === 1 ? 9 : -9, y: p.role === 'GK' && p.team === 1 ? gy : -gy / 2 }
  }
  const p = sim.player(1)
  p.pos = { x: 0, y: gy - dir * 12 }
  p.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2
  Object.assign(s.ball, {
    ownerId: 1,
    mode: 'controlled',
    pos: { x: 0, y: gy - dir * 11.6 },
    vel: { x: 0, y: 0 },
  })
  s.possessionTeam = 0
  s.controlledId = 1
  const aim = { x: 0, y: dir }
  // (A run-up may come first: keep the shot pressed until the ball leaves.)
  for (let i = 0; i < 40 && s.ball.lastKickerId !== 1; i++)
    sim.step([{ type: 'Shoot', dir: aim, power: lift ? 1 : power }])
  expect(s.ball.isShot).toBe(true)
  const x0 = s.ball.pos.x
  let zMax = 0
  for (let i = 0; i < 24; i++) {
    sim.step(
      after
        ? [{ type: 'Move', dir: { x: after.x * dir, y: after.y * dir }, sprint: false, sole: false }]
        : [],
    )
    zMax = Math.max(zMax, s.ball.z)
  }
  return { side: (s.ball.pos.x - x0) * dir, z: s.ball.z, zMax }
}

describe('aftertouch on the human shot (X1.8)', () => {
  it('the stick across its flight curls it that way; along it or untouched it flies straight on', () => {
    const none = shot(null).side
    const right = shot({ x: 1, y: 0 }).side
    const left = shot({ x: -1, y: 0 }).side
    // (`side` is to the shooter's right.)
    expect(right - none).toBeGreaterThan(0.3)
    expect(none - left).toBeGreaterThan(0.3)
    expect(Math.abs(right - none)).toBeLessThan(2)
    // The stick still aimed along the shot does not bend it.
    expect(Math.abs(shot({ x: 0, y: 1 }).side - none)).toBeLessThan(0.05)
  })
  it('pulled back against a lifted shot, it is kept down', () => {
    const free = shot(null, 1, true)
    const back = shot({ x: 0, y: -1 }, 1, true)
    expect(free.zMax).toBeGreaterThan(0.3)
    expect(back.z).toBeLessThan(free.z - 0.2)
  })
})
