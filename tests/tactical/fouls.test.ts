import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { freeKickShot } from '../../src/ai/restarts'
import type { Vec2 } from '../../src/core/math/vec2'
import { COURT } from '../../src/simulation/SimulationConfig'
import type { MatchEvent } from '../../src/simulation/Events'

/**
 * Team 1's carrier (id 7, attacking -y) at `at` facing up the court; team 0's defender (id 2) right
 * behind him (`behind`) or in front, tackling at once. Everybody else far away.
 */
function tackle(seed: number, at: Vec2, behind: boolean, drill = false) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  const s = sim.state
  sim.step()
  s.phase = 'play'
  s.restart = null
  s.drill = drill
  for (const o of s.players) {
    o.vel = { x: 0, y: 0 }
    if (o.role !== 'GK') o.pos = { x: (o.id - 5) * 1.8, y: o.team === 1 ? 15 : -15 }
  }
  const att = sim.player(7)
  att.pos = { ...at }
  att.facing = -Math.PI / 2
  const def = sim.player(2)
  def.pos = behind ? { x: at.x + 0.5, y: at.y + 0.25 } : { x: at.x, y: at.y - 0.85 }
  def.facing = behind ? -Math.PI / 2 : Math.PI / 2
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
  const failed = events.some((e) => e.type === 'Tackle' && !e.success)
  return { sim, foul: events.find((e) => e.type === 'Foul'), failed }
}

describe('fouls', () => {
  it('a failed tackle from behind the carrier is a foul more often than one from the front', () => {
    const n = { behind: 0, front: 0 }
    const f = { behind: 0, front: 0 }
    for (let seed = 1; seed <= 300; seed++)
      for (const side of ['behind', 'front'] as const) {
        const r = tackle(seed, { x: 0, y: 0 }, side === 'behind')
        if (!r.failed) continue
        n[side]++
        if (r.foul) f[side]++
      }
    // (Seeds 1-300: about 39 % of failed tackles from behind are fouls, 17 % from the front.)
    expect(f.behind).toBeGreaterThan(8)
    expect(f.behind / n.behind).toBeGreaterThan((f.front / n.front) * 1.3)
  })

  it('a foul: a direct free kick to the fouled team where it happened, counted for the offender', () => {
    for (let seed = 1; seed <= 120; seed++) {
      const { sim, foul } = tackle(seed, { x: 3, y: 2 }, true)
      if (!foul || foul.type !== 'Foul') continue
      const s = sim.state
      expect(foul.offenderId).toBe(2)
      expect(foul.fouledId).toBe(7)
      expect(s.stats[0].fouls).toBe(1)
      expect(s.restart?.type).toBe('freeKick')
      expect(s.restart?.direct).toBe(true)
      expect(s.restart?.team).toBe(1)
      expect(Math.hypot(s.restart!.spot.x - 3, s.restart!.spot.y - 2)).toBeLessThan(1)
      return
    }
    throw new Error('no foul in 120 tackles from behind')
  })

  it('the free kick after a human taker lets the four seconds run out: nobody is pushed off the court', () => {
    // A free kick next to a touchline (the human aims across the court, standing behind the ball
    // outside the line) and one next to the goal line.
    for (const at of [
      { x: 9.7, y: 2 },
      { x: -6, y: 19.5 },
    ]) {
      let timedOut = false
      for (let seed = 1; seed <= 200 && !timedOut; seed++) {
        const { sim, foul } = tackle(seed, at, true)
        if (!foul) continue
        const s = sim.state
        s.humanTeam = 1
        let worst = 0
        for (let i = 0; i < 60 * 9 && s.restart; i++) {
          const r = s.restart
          if (r.team === 1) {
            if (r.takerId !== null) s.controlledId = r.takerId
            r.aimDir = Math.abs(at.x) > 8 ? { x: -Math.sign(at.x), y: 0 } : { x: 0, y: -Math.sign(at.y) }
          }
          sim.step()
          if (sim.drainEvents().some((e) => e.type === 'RestartTimeout')) timedOut = true
          // (From 1.5 s on: the fouler may first slide on over the line with the tackle.)
          if (timedOut && i > 90)
            for (const p of s.players)
              if (p.id !== s.restart?.takerId)
                worst = Math.max(
                  worst,
                  Math.abs(p.pos.x) - COURT.halfWidth,
                  Math.abs(p.pos.y) - COURT.halfLength,
                )
        }
        if (timedOut) expect(worst, `free kick at ${at.x}, ${at.y}`).toBeLessThan(0.3)
      }
      expect(timedOut).toBe(true)
    }
  })

  it("not called in the offender's own penalty area (penalties come later), nor in a Lab drill", () => {
    for (let seed = 1; seed <= 60; seed++) {
      // Team 0 defends the goal at y = -20.
      expect(tackle(seed, { x: 0, y: -16 }, true).foul).toBeUndefined()
      expect(tackle(seed, { x: 0, y: 0 }, true, true).foul).toBeUndefined()
    }
  })

  it('a goal may be scored straight from a direct free kick; the computer shoots from close in', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const { sim, foul } = tackle(seed, { x: 1, y: -9 }, false)
      // (A foul by team 1's opponents on the carrier 9 m from the goal team 1 attacks.)
      if (!foul) continue
      const s = sim.state
      expect(freeKickShot(s, sim.player(s.restart!.takerId), s.restart!.spot)).not.toBeNull()
      let shot = false
      let goal = false
      for (let i = 0; i < 60 * 8 && s.phase !== 'goal'; i++) {
        sim.step()
        for (const e of sim.drainEvents()) {
          if (e.type === 'ShotTaken' && e.team === 1) shot = true
          if (e.type === 'GoalScored') goal = e.team === 1
        }
        if (shot && s.ball.ownerId !== null) break
      }
      expect(shot).toBe(true)
      expect(s.indirectKickBy).toBeNull() // a goal from it counts
      if (goal) expect(s.score[1]).toBe(1)
      return
    }
    throw new Error('no foul near goal')
  })
})
