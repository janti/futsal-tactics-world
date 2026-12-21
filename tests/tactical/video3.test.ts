import { describe, expect, it } from 'vitest'
import { pickHelper, steer } from '../../src/ai/BasicAI'
import { passIntoMan } from '../../src/ai/passing'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'

/** Faults seen in the user's third video of 2026-12-21. */
interface Inner {
  setControlled(id: number): void
  beginRestart(type: string, team: number, spot: { x: number; y: number }): void
  kickoffPositionsLegal(): boolean
}

function open(seed: number) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  for (const p of s.players) p.vel = { x: 0, y: 0 }
  const outfield = (team: number) => s.players.filter((p) => p.team === team && p.role !== 'GK')
  return {
    sim,
    s,
    dir: s.teams[0].attackDir,
    mine: outfield(0),
    opp: outfield(1),
    inner: sim as unknown as Inner,
  }
}

describe('the third video', () => {
  it('back from the celebration nobody goes all round the centre circle through the other half', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { sim, dir, mine, opp, inner } = open(seed)
      inner.beginRestart('kickoff', 0, { x: 0, y: 0 })
      const side = seed % 2 ? 1 : -1
      mine.forEach((p, i) => (p.pos = { x: i * 2 - 3, y: -dir * 6 }))
      opp.forEach((p, i) => (p.pos = { x: -side * (3 + i * 0.6), y: -dir * (2.4 + (i % 3)) }))
      let i = 0
      for (; i < 600 && !inner.kickoffPositionsLegal(); i++) sim.step()
      // (1.2 -> 1.8, 2026-12-21: straight through the circle, as the user wants, they must also come out of
      // it on their own side: 1.4-1.6 s, along its edge 0.9.)
      expect(i / 60).toBeLessThan(1.8)
    }
  })

  it('after a goal the scorers run straight through the centre circle to their places', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { sim, s, dir, mine, opp, inner } = open(seed)
      inner.beginRestart('kickoff', 0, { x: 0, y: 0 })
      // (Team 1 celebrated in the corner by team 0's goal.)
      const side = seed % 2 ? 1 : -1
      mine.forEach((p, i) => (p.pos = { x: i * 2 - 3, y: -dir * 6 }))
      opp.forEach((p, i) => (p.pos = { x: side * (6 + (i % 2)), y: -dir * (13 + i * 0.8) }))
      if (seed > 3) s.controlledId = null
      const from = opp.map((p) => ({ ...p.pos }))
      const way = opp.map(() => 0)
      let through = 0
      for (let i = 0; i < 900 && s.phase === 'restart' && !s.restart?.ready; i++) {
        const was = opp.map((p) => ({ ...p.pos }))
        sim.step()
        opp.forEach((p, k) => (way[k]! += Math.hypot(p.pos.x - was[k]!.x, p.pos.y - was[k]!.y)))
        if (opp.some((p) => Math.hypot(p.pos.x, p.pos.y) < 2.5)) through++
      }
      opp.forEach((p, k) => {
        const straight = Math.hypot(p.pos.x - from[k]!.x, p.pos.y - from[k]!.y)
        expect(way[k]! / straight).toBeLessThan(1.08)
      })
      expect(through).toBeGreaterThan(0)
      expect(opp.every((p) => Math.hypot(p.pos.x, p.pos.y) > 3)).toBe(true)
    }
  })

  it('a covering man leaves the carrier to the teammate who has him in hand', () => {
    const { s, dir, mine, opp } = open(1)
    const h = mine[3]!
    for (const p of [...mine, ...opp]) p.pos = { x: 9, y: -dir * 15 }
    h.pos = { x: 0, y: dir * 6 }
    Object.assign(s.ball, { ownerId: h.id, mode: 'controlled', inHands: false, pos: { x: 0, y: dir * 6.4 } })
    s.possessionTeam = 0
    const [first, second] = opp as [(typeof opp)[0], (typeof opp)[0]]
    first.pos = { x: 0, y: dir * 7.5 }
    first.aiState = 'press'
    second.pos = { x: 2, y: dir * 7 }
    second.aiState = 'cover'
    mine[0]!.pos = { x: 6, y: dir * 8 }
    second.aiMarkId = mine[0]!.id
    second.aiTarget = { x: 0.8, y: dir * 7 }
    steer(s, second)
    // (Out towards his own man and goal-side; before the rule in at the carrier, -0.8.)
    expect(second.moveIntent.x).toBeGreaterThan(0.1)
    expect(second.moveIntent.y * dir).toBeGreaterThan(0.3)
    // The first man beaten: the second goes on in.
    first.pos = { x: 0, y: dir * 4 }
    steer(s, second)
    expect(second.moveIntent.x).toBeLessThan(0)
    expect(pickHelper(s, 1, first.id)).not.toBeNull()
  })

  it('a pass straight at an opponent is seen as one', () => {
    const { s, mine, opp } = open(1)
    for (const p of [...mine, ...opp]) p.pos = { x: 9, y: 15 }
    mine[0]!.pos = { x: 0.6, y: 3 }
    expect(passIntoMan(s, 1, { x: 0, y: 0 }, { x: 0, y: 8 })).toBe(true)
    mine[0]!.pos = { x: 1.5, y: 3 }
    expect(passIntoMan(s, 1, { x: 0, y: 0 }, { x: 0, y: 8 })).toBe(false)
  })
})
