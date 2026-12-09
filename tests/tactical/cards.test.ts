import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import type { Vec2 } from '../../src/core/math/vec2'
import { CARDS, COURT } from '../../src/simulation/SimulationConfig'
import type { MatchEvent } from '../../src/simulation/Events'
import { onCourt } from '../../src/simulation/MatchState'
import { OFFICIAL_HALF } from '../../src/simulation/MatchRules'

/**
 * Team 1's carrier (id 7, attacking -y, towards team 0's goal at y = -20) at `at`; team 0's defender
 * (id 2) tackling him from right behind. Team 0's other outfield players up the court (not
 * goal-side of the carrier) when `alone`, else between him and the goal. Returns the first foul.
 */
function foulAt(at: Vec2, alone: boolean, yellows = 0) {
  for (let seed = 1; seed <= 300; seed++) {
    const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
    const s = sim.state
    sim.step()
    s.phase = 'play'
    s.restart = null
    for (const o of s.players) {
      o.vel = { x: 0, y: 0 }
      if (o.role === 'GK') continue
      o.pos = { x: (o.id - 5) * 1.8, y: o.team === 1 ? 15 : alone ? 12 : -17 }
    }
    const att = sim.player(7)
    att.pos = { ...at }
    att.facing = -Math.PI / 2
    const def = sim.player(2)
    def.pos = { x: at.x + 0.15, y: at.y + 0.35 }
    def.facing = -Math.PI / 2
    def.yellowCards = yellows
    s.ball.ownerId = 7
    s.ball.mode = 'controlled'
    s.ball.pos = { x: at.x, y: at.y - 0.3 }
    s.ball.vel = { x: 0, y: 0 }
    s.ball.lastTouchTeam = 1
    s.ball.lastTouchId = 7
    s.possessionTeam = 1
    sim.drainEvents()
    def.tackleCooldown = 0
    def.touchCooldown = 0
    sim.tackle(def)
    const events: MatchEvent[] = []
    for (let i = 0; i < 6; i++) {
      sim.step()
      events.push(...sim.drainEvents())
    }
    const foul = events.find((e) => e.type === 'Foul')
    if (foul?.type === 'Foul') return { sim, foul }
  }
  throw new Error(`no foul at ${at.x}, ${at.y}`)
}

describe('cards', () => {
  it('the last man denying an obvious goal-scoring opportunity is sent off; his team plays a man short', () => {
    const { sim, foul } = foulAt({ x: 1, y: -10 }, true)
    const s = sim.state
    expect(foul.card).toBe('red')
    expect(foul.kick).toBeUndefined() // (outside the area: a direct free kick)
    const p = sim.player(2)
    expect(p.sentOff).toBe(true)
    expect(Math.abs(p.pos.x)).toBeGreaterThan(COURT.halfWidth + 1)
    expect(onCourt(s, 0)).toBe(4)
    // Two official minutes, scaled to the half length played (the user, 2026-12-07).
    const remaining = (CARDS.reductionSeconds * s.rules.halfLength) / OFFICIAL_HALF
    expect(remaining).toBeLessThan(CARDS.reductionSeconds)
    expect(s.shortHanded).toEqual([{ team: 0, playerId: 2, remaining }])
    expect(s.stats[0].redCards).toBe(1)
  })

  it('the same foul with a team-mate goal-side is no sending-off; in the area it is a penalty and a caution', () => {
    expect(foulAt({ x: 1, y: -10 }, false).foul.card).not.toBe('red')
    const area = foulAt({ x: 0.5, y: -16 }, true).foul
    expect(area.kick).toBe('penalty')
    expect(area.card).toBe('yellow')
  })

  it('a second caution is a sending-off', () => {
    // (Far from goal: a caution for the reckless challenge from right behind.)
    const first = foulAt({ x: 3, y: 4 }, false)
    expect(first.foul.card).toBe('yellow')
    expect(first.sim.player(2).yellowCards).toBe(1)
    const second = foulAt({ x: 3, y: 4 }, false, 1)
    expect(second.foul.card).toBe('red')
    expect(second.foul.secondYellow).toBe(true)
    expect(second.sim.player(2).sentOff).toBe(true)
  })

  it('a sent-off player takes no part in play; after two minutes of playing time the team is complete again', () => {
    const { sim } = foulAt({ x: 1, y: -10 }, true)
    const s = sim.state
    const p = sim.player(2)
    const parked = { ...p.pos }
    const original = p.profile
    let returned = false
    let conceded = false // (a goal against the short team completes it earlier)
    const start = s.playingTime
    for (let i = 0; i < 60 * 60 * 4 && !returned; i++) {
      sim.step()
      for (const e of sim.drainEvents()) {
        if (e.type === 'GoalScored' && e.team === 1) conceded = true
        if (e.type === 'PlayerReturned' && e.playerId === 2) returned = true
      }
      if (returned) break
      expect(p.pos).toEqual(parked)
      expect(s.ball.ownerId).not.toBe(2)
      expect(s.ball.intendedReceiverId).not.toBe(2)
      for (const q of s.players) expect(q.aiMarkId, `${q.id} ${q.team} ${s.phase} ${i}`).not.toBe(2)
      if (s.phase === 'play') {
        const h = s.shortHanded[0]
        if (h) expect(h.remaining).toBeGreaterThan(0)
      }
    }
    expect(returned).toBe(true)
    expect(p.sentOff).toBe(false)
    expect(p.yellowCards).toBe(0)
    // A substitute from the bench came on; the sent-off player is out of the match.
    expect(p.profile).not.toBe(original)
    expect(s.dismissed).toContain(original)
    expect(s.bench[0]).toHaveLength(8)
    // (Only this sending-off: another one may come later in the run.)
    expect(s.shortHanded.filter((h) => h.playerId === 2)).toEqual([])
    expect(onCourt(s, 0)).toBe(5 - s.shortHanded.filter((h) => h.team === 0).length)
    // (Two official minutes scaled to the half length, 7.7h; the old 120 s only held after a goal.)
    if (!conceded)
      expect(s.playingTime - start).toBeGreaterThanOrEqual(
        (CARDS.reductionSeconds * s.rules.halfLength) / OFFICIAL_HALF - 0.05,
      )
  })

  it('a goal against the team playing short completes it at once', () => {
    const { sim } = foulAt({ x: 1, y: -10 }, true)
    const s = sim.state
    s.restart = null
    s.phase = 'play'
    // A ball rolling into team 0's goal off team 1 (their keeper out of the way).
    const keeper = s.players.find((q) => q.team === 0 && q.role === 'GK')!
    keeper.pos = { x: 6, y: -14 }
    s.ball.ownerId = null
    s.ball.mode = 'free'
    s.ball.pos = { x: 0, y: -COURT.halfLength + 0.3 }
    s.ball.vel = { x: 0, y: -8 }
    s.ball.lastTouchTeam = 1
    s.ball.lastTouchId = 7
    let goal = false
    let returned = false
    for (let i = 0; i < 30 && !goal; i++) {
      sim.step()
      for (const e of sim.drainEvents()) {
        if (e.type === 'GoalScored') goal = e.team === 1
        if (e.type === 'PlayerReturned') returned = true
      }
    }
    expect(goal).toBe(true)
    expect(returned).toBe(true)
    expect(sim.player(2).sentOff).toBe(false)
  })
})
