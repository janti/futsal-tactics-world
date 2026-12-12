import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { LAST_MAN_COVER } from '../../src/ai/team/defending'

/**
 * Team 1 attacks team 0's goal: the carrier on the left wing, a mate down the wing, a third man out at
 * the far touch line low and a fourth up the court. Team 0: a man goal-side of the carrier, the last
 * man, and a third defender either on the mate (3 v 3 near goal) or beaten up the court (3 v 2). The
 * attackers and the other defenders are held in place; returns where the last man ends up (x towards
 * the far man's side, metres).
 */
function lastManX(seed: number, side: 1 | -1, far: [number, number], beaten: boolean): number {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const t = -s.teams[0].attackDir // team 0's goal at y = t * 20
  const at = (x: number, depth: number) => ({ x: x * side, y: t * (20 - depth) })
  const D = s.players.filter((p) => p.team === 0 && p.role !== 'GK')
  const A = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  const aPos = [at(-6, 11), at(-6, 6), at(far[0], far[1]), at(1, 24)]
  const dPos = [at(-5.5, 9.8), at(3.5, 6), beaten ? at(-3, 26) : at(-5.4, 5.3), at(3, 27)]
  const last = D[1]!
  for (let i = 0; i < 150; i++) {
    A.forEach((p, k) => {
      p.pos = aPos[k]!
      p.vel = { x: 0, y: 0 }
      p.touchCooldown = 1
      p.aiHoldTimer = 0
    })
    D.forEach((p, k) => {
      if (p === last) return
      p.pos = dPos[k]!
      p.vel = { x: 0, y: 0 }
    })
    if (i === 0) last.pos = dPos[1]!
    s.ball.ownerId = A[0]!.id
    s.ball.mode = 'controlled'
    s.ball.inHands = false
    s.ball.z = 0
    s.ball.pos = { x: A[0]!.pos.x, y: A[0]!.pos.y + t * 0.4 }
    s.ball.vel = { x: 0, y: 0 }
    s.ball.lastTouchTeam = 1
    s.ball.lastTouchId = A[0]!.id
    s.possessionTeam = 1
    sim.step()
  }
  return last.pos.x * side
}

describe('the last man (the user, 2026-12-12)', () => {
  it('when outnumbered covers the middle, not a harmless man out at the far touch line', () => {
    for (const seed of [1, 2])
      for (const side of [1, -1] as const)
        for (const far of [
          [9, 3],
          [9, 5],
          [8, 6],
        ] as [number, number][])
          // 3 v 2 near goal (the third defender beaten up the court). Before: 5.6-6.1 m over, by the far man.
          expect(lastManX(seed, side, far, true)).toBeLessThanOrEqual(LAST_MAN_COVER.maxX + 0.3)
  })
})
