import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { TIRED } from '../../src/simulation/SimulationConfig'

/**
 * The human's man with the ball at the halfway line, running at their goal with the sprint held and his
 * shift meter just above red; `covered`: a defender of theirs goal-side of him.
 */
function run(covered: boolean) {
  const sim = new MatchSimulation({ seed: 4, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  const h = sim.player(2)
  s.controlledId = 2
  for (const o of s.players) {
    o.vel = { x: 0, y: 0 }
    if (o.team === 1 && o.role !== 'GK') o.pos = { x: (o.id % 2 ? 1 : -1) * 9, y: -dir * 8 }
  }
  if (covered) sim.player(6).pos = { x: 6, y: dir * 14 }
  h.pos = { x: 0, y: dir * 1 }
  h.vel = { x: 0, y: dir * 5 }
  h.shift = TIRED.shift.red + 0.02
  Object.assign(s.ball, {
    ownerId: 2,
    mode: 'controlled',
    pos: { x: 0, y: dir * 1.4 },
    vel: { x: 0, y: dir * 5 },
    z: 0,
    lastTouchTeam: 0,
    lastTouchId: 2,
  })
  s.possessionTeam = 0
  const speeds: number[] = []
  for (let i = 0; i < 150 && s.phase === 'play' && dir * h.pos.y < 14; i++) {
    for (const o of s.players) if (o.team === 1 && o.role !== 'GK' && o.id !== 6) o.vel = { x: 0, y: 0 }
    sim.step([{ type: 'Move', dir: { x: 0, y: dir }, sprint: true, sole: false }])
    speeds.push(Math.hypot(h.vel.x, h.vel.y))
  }
  return { top: Math.max(...speeds.slice(0, 40)), end: speeds[speeds.length - 1]!, shift: h.shift }
}

describe('breakaway (the user, 2026-12-16)', () => {
  it('through on goal with the sprint held, his pace does not die with the meter in the red', () => {
    const r = run(false)
    expect(r.shift).toBeLessThan(TIRED.shift.red)
    expect(r.end).toBeGreaterThan(r.top * 0.95)
  })

  // (Until 2026-12-21 the red meter took the sprint away here, < 0.9 of the top: the user wanted the pace kept.)
  it('with a defender goal-side the red meter does not take the pace either', () => {
    const r = run(true)
    expect(r.shift).toBeLessThan(TIRED.shift.red)
    expect(r.end).toBeGreaterThan(r.top * 0.95)
  })
})
