import { describe, expect, it } from 'vitest'
import { pickBallWinner, steer } from '../../src/ai/BasicAI'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** Faults seen in the user's fourth video of 2026-12-21 (a ball nobody took, players in a heap). */
function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players) {
    p.vel = { x: 0, y: 0 }
    if (p.role !== 'GK') p.pos = { x: p.team === 0 ? -9 : 9, y: -dir * (8 + (p.id % 5) * 2) }
  }
  const mine = s.players.filter((p) => p.team === 0 && p.role !== 'GK')
  const opp = s.players.filter((p) => p.team === 1 && p.role !== 'GK')
  ;(sim as unknown as { setControlled(id: number): void }).setControlled(mine[0]!.id)
  const loose = (x: number, y: number) =>
    Object.assign(s.ball, {
      ownerId: null,
      mode: 'free',
      inHands: false,
      isShot: false,
      intendedReceiverId: null,
      blockedTouchId: null,
      lastTouchTeam: 1,
      duel: null,
      contest: null,
      z: 0,
      vz: 0,
      pos: { x, y },
      vel: { x: 0, y: 0 },
    })
  return { sim, s, dir, mine, opp, loose }
}

describe('the fourth video', () => {
  it('a slow loose ball a short step off is taken, not left lying', () => {
    const { sim, s, mine, loose } = open(1)
    const h = mine[0]!
    h.pos = { x: 0, y: 0 }
    loose(0.75, 0)
    // (He is steered past it, not at it.)
    sim.step([{ type: 'Move', dir: { x: 0, y: 1 }, sprint: false, sole: false }])
    expect(s.ball.ownerId).toBe(h.id)
  })

  it('the human steering away from a loose ball: a teammate goes for it', () => {
    const { s, mine, loose } = open(1)
    mine[0]!.pos = { x: 0, y: 0 }
    mine[1]!.pos = { x: 4.5, y: 0 }
    loose(2, 0)
    mine[0]!.moveIntent = { x: 1, y: 0 }
    expect(pickBallWinner(s, 0)).toBeNull()
    mine[0]!.moveIntent = { x: -1, y: 0 }
    expect(pickBallWinner(s, 0)).toBe(mine[1]!.id)
  })

  it('two covering men whose ways cross bend round each other', () => {
    const { s, dir, mine, opp } = open(1)
    Object.assign(s.ball, { ownerId: mine[3]!.id, mode: 'controlled', pos: { ...mine[3]!.pos } })
    const [a, b] = opp as [(typeof opp)[0], (typeof opp)[0]]
    a.pos = { x: 0, y: dir * 8 }
    b.pos = { x: 1, y: dir * 8.1 }
    for (const p of [a, b]) p.aiState = 'cover'
    a.aiTarget = { x: 6, y: dir * 8 }
    b.aiTarget = { x: -5, y: dir * 8 }
    steer(s, a)
    steer(s, b)
    // (Straight at each other before: no sideways part.)
    expect(Math.abs(a.moveIntent.y)).toBeGreaterThan(0.2)
    expect(Math.abs(b.moveIntent.y)).toBeGreaterThan(0.2)
    expect(a.moveIntent.y * b.moveIntent.y).toBeLessThan(0)
  })
})
