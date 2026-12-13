import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { Command } from '../../src/simulation/Commands'

/**
 * A pass into the human pivot 14 m from the computer's goal, its fixo 1.5 m on his back; the pivot
 * meets the ball and turns at once (to either side). Returns how far off the fixo is when the pivot
 * has come round, and the ticks the fixo spends with his back to the ball within 4 m of him.
 */
function run(seed: number, turnDir: number): { gapAtTurn: number; backTicks: number } {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = p.team === 0 ? { x: -8, y: -dir * 5 } : { x: 8, y: -dir * 2 }
  }
  const piv = sim.player(4)
  piv.pos = { x: 0, y: dir * 6 }
  piv.facing = dir > 0 ? -Math.PI / 2 : Math.PI / 2
  const fixo = sim.player(6)
  fixo.pos = { x: 0, y: dir * 7.5 }
  fixo.facing = piv.facing
  sim.player(2).pos = { x: -4, y: 0 }
  s.ball.ownerId = null
  s.ball.mode = 'free'
  s.ball.inHands = false
  s.ball.z = 0
  s.ball.pos = { x: -3.6, y: dir * 0.8 }
  const to = { x: 3.6, y: dir * 4.6 }
  const L = Math.hypot(to.x, to.y)
  s.ball.vel = { x: (to.x / L) * 11, y: (to.y / L) * 11 }
  s.ball.lastTouchTeam = 0
  s.ball.lastTouchId = 2
  s.ball.intendedReceiverId = 4
  s.possessionTeam = 0
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(4)
  let got = -1
  let backTicks = 0
  for (let i = 0; i < 150; i++) {
    const cmd: Command =
      got < 0 || i < got + 2
        ? { type: 'Move', dir: { x: 0, y: 0 }, sprint: false, sole: false }
        : { type: 'Move', dir: { x: turnDir * 0.6, y: dir }, sprint: true, sole: false }
    sim.step([cmd])
    if (got < 0 && s.ball.ownerId === 4) got = i
    const gap = Math.hypot(fixo.pos.x - piv.pos.x, fixo.pos.y - piv.pos.y)
    let off = Math.abs(fixo.facing - Math.atan2(s.ball.pos.y - fixo.pos.y, s.ball.pos.x - fixo.pos.x))
    off %= 2 * Math.PI
    if (off > Math.PI) off = 2 * Math.PI - off
    if (off > (100 * Math.PI) / 180 && gap < 4) backTicks++
    if (got >= 0 && s.ball.ownerId !== 4) break
    if (got >= 0 && Math.cos(piv.facing - (Math.PI / 2) * dir) > 0.5) return { gapAtTurn: gap, backTicks }
  }
  return { gapAtTurn: 0, backTicks }
}

describe('a pass into their pivot (the user, 2026-12-12)', () => {
  // (Skipped: `ON_HIS_BACK` switched off 2026-12-13, the user. Back on with its `reach`.)
  it.skip('his marker follows him in on his back, close when he turns, never his back to the ball', () => {
    let gap = 0
    let turns = 0
    let back = 0
    let runs = 0
    for (let seed = 1; seed <= 8; seed++)
      for (const td of [1, -1]) {
        const r = run(seed, td)
        runs++
        back += r.backTicks
        if (r.gapAtTurn > 0) {
          gap += r.gapAtTurn
          turns++
        }
      }
    // Before: 2.4 m off when he had turned, ~22 ticks back to the ball (dropping off to his zone).
    expect(turns).toBeGreaterThan(8)
    expect(gap / turns).toBeLessThan(1.6)
    expect(back / runs).toBeLessThan(4)
  }, 120000)
})
