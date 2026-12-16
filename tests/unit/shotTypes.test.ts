import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { ShotKind } from '../../src/simulation/Commands'
import { COURT } from '../../src/simulation/SimulationConfig'

/**
 * The human's 1 shoots from 11 m out, straight on, everybody else out of the way. Traces the ball until it crosses the goal line or 1.5 s.
 */
function shoot(kind: ShotKind | undefined, seed: number, power = 0.6) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const gy = dir * COURT.halfLength
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.id !== 1) p.pos = { x: p.team === 1 ? 9 : -9, y: -gy / 2 }
  }
  const p = sim.player(1)
  p.pos = { x: 0, y: gy - dir * 11 }
  p.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2
  Object.assign(s.ball, {
    ownerId: 1,
    mode: 'controlled',
    pos: { x: 0, y: gy - dir * 10.6 },
    vel: { x: 0, y: 0 },
  })
  s.possessionTeam = 0
  s.controlledId = 1
  // Straight at goal: he picks the corner away from the keeper.
  const aim = { x: 0, y: dir }
  for (let i = 0; i < 40 && s.ball.lastKickerId !== 1; i++)
    sim.step([{ type: 'Shoot', dir: aim, power, ...(kind ? { kind } : {}) }])
  // Where its launch line crosses the goal line, sideways.
  const launchX = Math.abs((s.ball.vel.x / s.ball.vel.y) * (gy - s.ball.pos.y))
  let zMax = 0
  let xMaxOut = 0
  let atLine: { x: number; z: number } | null = null
  for (let i = 0; i < 90 && !atLine; i++) {
    sim.step()
    zMax = Math.max(zMax, s.ball.z)
    xMaxOut = Math.max(xMaxOut, Math.abs(s.ball.pos.x))
    if ((s.ball.pos.y - gy) * dir > -0.05) atLine = { x: s.ball.pos.x, z: s.ball.z }
  }
  return { zMax, xMaxOut, atLine, launchX }
}

describe('shot types (X1.8)', () => {
  it('a chip goes up high and comes down under the bar; a normal shot stays low', () => {
    for (const seed of [1, 2, 3]) {
      const chip = shoot('chip', seed)
      const low = shoot(undefined, seed)
      expect(chip.zMax).toBeGreaterThan(2.2)
      expect(low.zMax).toBeLessThan(1.6)
      expect(chip.atLine).not.toBeNull()
      expect(chip.atLine!.z).toBeLessThan(COURT.goalHeight)
    }
  })

  it('a finesse shot starts outside the post and curls back in on target', () => {
    let onTarget = 0
    let outside = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const f = shoot('finesse', seed)
      // Launched to pass outside the post (mostly: the aim error varies), it bends back in.
      if (f.launchX > COURT.goalHalfWidth) outside++
      if (f.atLine && Math.abs(f.atLine.x) < COURT.goalHalfWidth) onTarget++
    }
    expect(outside).toBeGreaterThanOrEqual(4)
    expect(onTarget).toBeGreaterThanOrEqual(4)
  })
})
