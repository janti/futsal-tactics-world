import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** Open play with the keeper defending y = -20 and everybody else at the halfway line. */
function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  for (const o of s.players) {
    o.vel = { x: 0, y: 0 }
    if (o.role !== 'GK') o.pos = { x: (o.id - 5) * 2.5, y: 2 }
  }
  const gk = s.players.find((p) => p.role === 'GK' && s.teams[p.team].attackDir === 1)!
  gk.pos = { x: 0, y: -19.3 }
  const theirs = s.players.filter((p) => p.team !== gk.team && p.role !== 'GK')
  const ours = s.players.filter((p) => p.team === gk.team && p.role !== 'GK')
  return { sim, s, gk, theirs, ours }
}

describe('the keeper on a loose ball and a ball across (the user, 2026-12-16)', () => {
  it('a ball the attacker lets run away into the area is the keeper’s', () => {
    let won = 0
    for (let seed = 1; seed <= 6; seed++) {
      const { sim, s, gk, theirs } = open(seed)
      const c = theirs[0]!
      // (A heavy touch: the ball 2.5 m ahead of him and rolling much faster than he runs.)
      c.pos = { x: 1, y: -9 }
      c.vel = { x: 0, y: -2.5 }
      Object.assign(s.ball, {
        ownerId: c.id,
        mode: 'controlled',
        inHands: false,
        pos: { x: 1, y: -11.5 },
        vel: { x: 0, y: -6 },
        z: 0,
        lastTouchId: c.id,
        lastTouchTeam: c.team,
      })
      s.possessionTeam = c.team
      for (let i = 0; i < 150 && s.ball.ownerId !== gk.id; i++) sim.step()
      if (s.ball.ownerId === gk.id) won++
    }
    expect(won).toBeGreaterThanOrEqual(5)
  })

  it('a ball across to a marked man in front of goal: the keeper goes across with it at once', () => {
    let moved = 0
    for (let seed = 1; seed <= 6; seed++) {
      const { sim, s, gk, theirs, ours } = open(seed)
      const [from, to] = [theirs[0]!, theirs[1]!]
      from.pos = { x: -7, y: -16 }
      to.pos = { x: 3, y: -14 }
      ours[0]!.pos = { x: 3.6, y: -14.8 }
      gk.pos = { x: -1.2, y: -19.2 }
      from.touchCooldown = 0.6
      Object.assign(s.ball, {
        ownerId: null,
        mode: 'free',
        inHands: false,
        pos: { x: -5.8, y: -15.8 },
        vel: { x: 9.5, y: 1.9 },
        z: 0,
        lastTouchId: from.id,
        lastTouchTeam: from.team,
        lastKickerId: from.id,
        intendedReceiverId: to.id,
        isShot: false,
        kickTime: s.time,
      })
      s.possessionTeam = from.team
      const x0 = gk.pos.x
      for (let i = 0; i < 30; i++) sim.step()
      if (gk.pos.x - x0 > 0.8) moved++
    }
    expect(moved).toBeGreaterThanOrEqual(5)
  })
})
