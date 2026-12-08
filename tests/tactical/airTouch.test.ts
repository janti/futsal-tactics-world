import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TICK_RATE } from '../../src/simulation/SimulationConfig'
import { WING_LIFT } from '../../src/ai/team/rotationPlanners'

/** The computer lifts the ball 12 m past the human's man standing `off` m beside its line, `at` m from the kick. */
function liftPast(seed: number, at: number, off: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  sim.step()
  const s = sim.state
  s.phase = 'play'
  s.restart = null
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = { x: p.team === 0 ? -8 : 8, y: (p.id % 5) * 3 - 15 }
  }
  const [passer, receiver] = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  const h = s.players.find((p) => p.team === 0 && p.role !== 'GK')!
  passer!.pos = { x: 0, y: 0 }
  receiver!.pos = { x: 0, y: 12 }
  h.pos = { x: off, y: at }
  s.controlledId = h.id
  Object.assign(s.ball, {
    ownerId: passer!.id,
    mode: 'controlled',
    pos: { x: 0, y: 0 },
    vel: { x: 0, y: 0 },
    z: 0,
  })
  s.ball.lastTouchTeam = 1
  s.ball.lastTouchId = passer!.id
  s.possessionTeam = 1
  sim.loft(passer!, receiver!, { x: 0, y: 12 }, WING_LIFT.apex)
  let maxZ = 0
  for (let i = 0; i < TICK_RATE * 2 && s.ball.lastTouchTeam === 1; i++) {
    sim.step([{ type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }])
    if (Math.abs(s.ball.pos.y - at) < 0.4) maxZ = Math.max(maxZ, s.ball.z)
  }
  return { cut: (s.ball.lastTouchTeam as number | null) === 0, maxZ }
}

describe('a lifted ball at body height (the user, 2026-12-08)', () => {
  it('the human cuts it out in the air beside him, chesting it down or heading it', () => {
    let cut = 0
    for (let seed = 1; seed <= 8; seed++) if (liftPast(seed, 2, 0.6).cut) cut++
    // (Before: only a ball straight into his body, 0.46 m, was touched; this one went over to the receiver.)
    expect(cut).toBe(8)
  })

  it('over his head it goes on', () => {
    let cut = 0
    for (let seed = 1; seed <= 8; seed++) {
      const r = liftPast(seed, 5.5, 0.6)
      expect(r.maxZ).toBeGreaterThan(2)
      if (r.cut) cut++
    }
    expect(cut).toBe(0)
  })
})
