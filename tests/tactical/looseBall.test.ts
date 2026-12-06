import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { offerSpot } from '../../src/ai/team/attacking'
import { passInterceptable } from '../../src/ai/passing'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { PlayerState, TeamId } from '../../src/simulation/MatchState'

/** Private parts of the simulation the tests drive directly. */
interface Inner {
  setControlled(id: number): void
  kick(p: PlayerState, v: { x: number; y: number }, vz: number, spin: number, action: string): void
}

/** Open play, everybody out of the way: team 0 attacks `dir`, the ball with player 1. */
function open(seed: number, humanTeam: TeamId | null = 0) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam })
  const s = sim.state
  for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
  s.phase = 'play'
  s.restart = null
  const dir = s.teams[0].attackDir
  for (const p of s.players)
    if (p.role !== 'GK') {
      p.pos = { x: p.team === 1 ? 9 : -9, y: -dir * (17 - p.id * 0.5) }
      p.vel = { x: 0, y: 0 }
    }
  const passer = sim.player(1)
  passer.pos = { x: 0, y: -dir }
  s.ball.ownerId = 1
  s.ball.mode = 'controlled'
  s.ball.pos = { x: 0, y: -dir * 0.6 }
  s.possessionTeam = 0
  return { sim, s, dir, passer, inner: sim as unknown as Inner }
}

describe('a pass not quite to the player', () => {
  it('a free teammate gets to it, whether it was meant for him or for nobody', () => {
    for (const receiver of [4, null])
      for (const off of [0.8, 1.5, 2.5])
        for (const pace of [6, 10, 13]) {
          let own = 0
          const n = 10
          for (let k = 0; k < n; k++) {
            const { sim, s, dir, passer, inner } = open(1 + k)
            sim.player(4).pos = { x: k % 2 ? off : -off, y: dir * 8 }
            inner.setControlled(1)
            inner.kick(passer, { x: 0, y: dir * pace }, 0, 0, 'pass')
            s.ball.intendedReceiverId = receiver
            if (receiver !== null) inner.setControlled(receiver)
            for (let i = 0; i < 240 && s.ball.ownerId === null && s.phase === 'play'; i++) sim.step()
            if (s.ball.ownerId !== null && sim.player(s.ball.ownerId).team === 0) own++
          }
          expect(own / n, `to ${receiver}, ${off} m off, ${pace} m/s`).toBeGreaterThanOrEqual(0.8)
        }
  }, 60000)
})

describe('loose ball between two opponents', () => {
  /** A ball lying still; player 2 and his opponent 7 at these distances on either side of it. */
  function contest(seed: number, ours: number, theirs: number) {
    const { sim, s, dir } = open(seed, null)
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: 0, y: dir * 5 }
    s.ball.vel = { x: 0, y: 0 }
    s.ball.z = 0
    s.ball.intendedReceiverId = null
    s.ball.lastKickerId = null
    s.ball.lastTouchTeam = 0
    s.ball.isShot = false
    sim.player(1).pos = { x: -9, y: -dir * 16 }
    sim.player(2).pos = { x: -ours, y: dir * 5 }
    sim.player(7).pos = { x: theirs, y: dir * 5 }
    let contested = false
    for (let i = 0; i < 120 && s.ball.ownerId === null; i++) {
      sim.step()
      if (s.ball.contest) contested = true
      // (The race may end in a foul on the winner: contested too, a free kick to him.)
      if (sim.drainEvents().some((e) => e.type === 'Foul'))
        return { contested: true, winner: s.restart!.team }
    }
    return { contested, winner: s.ball.ownerId === null ? null : sim.player(s.ball.ownerId).team }
  }

  it('together at it: contested, both sides win their share', () => {
    const won = [0, 0]
    let contested = 0
    for (let k = 0; k < 60; k++) {
      const r = contest(k + 1, 1.2, 1.2)
      if (r.contested) contested++
      if (r.winner !== null) won[r.winner]!++
    }
    expect(contested).toBeGreaterThan(50)
    expect(Math.min(...won)).toBeGreaterThanOrEqual(9) // (at least 15 %)
  })

  it('clearly first: he simply gets it', () => {
    for (let k = 0; k < 10; k++) {
      expect(contest(k + 1, 0.8, 4).winner).toBe(0)
      expect(contest(k + 1, 4, 0.8).winner).toBe(1)
    }
  })
})

describe('showing for the ball', () => {
  it('no safe ball on or to a side: the nearest man finds a spot where he can be played', () => {
    const { sim, s, dir, passer } = open(5, null)
    passer.pos = { x: 0, y: dir * 6 }
    s.ball.pos = { x: 0, y: dir * 6.4 }
    sim.player(3).pos = { x: -5, y: dir * 9 }
    sim.player(6).pos = { x: -3.2, y: dir * 8 } // in the way
    sim.player(2).pos = { x: 0, y: -dir * 2 }
    sim.player(4).pos = { x: 8, y: -dir * 1 }
    const spot = offerSpot(s, sim.player(3))
    expect(spot).not.toBeNull()
    expect((spot!.y - passer.pos.y) * dir).toBeGreaterThan(-1.2)
    expect(passInterceptable(s, 0, passer.pos, spot!)).toBe(false)
  })
})

describe('goals on record', () => {
  it('every goal of a match is listed with its team, time and a scorer; assists are by a teammate', () => {
    let goals = 0
    let assists = 0
    for (let seed = 1; seed <= 6; seed++) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
      })
      const s = sim.state
      for (let i = 0; i < 60 * 420; i++) sim.step()
      for (const team of [0, 1] as const)
        expect(s.goals.filter((g) => g.team === team).length).toBe(s.score[team])
      let last = -1
      for (const g of s.goals) {
        goals++
        expect(g.at).toBeGreaterThanOrEqual(last)
        last = g.at
        expect(g.scorerId).not.toBeNull()
        expect(sim.player(g.scorerId!).team === g.team).toBe(!g.ownGoal)
        if (g.assistId === null) continue
        assists++
        expect(g.assistId).not.toBe(g.scorerId)
        expect(sim.player(g.assistId).team).toBe(g.team)
      }
    }
    expect(goals).toBeGreaterThan(3)
    expect(assists).toBeGreaterThan(0)
  }, 60000)
})
