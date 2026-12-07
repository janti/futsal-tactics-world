import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { freeKickShot } from '../../src/ai/restarts'
import type { Vec2 } from '../../src/core/math/vec2'
import { COURT } from '../../src/simulation/SimulationConfig'
import type { MatchEvent } from '../../src/simulation/Events'
import { kickPositionLegal } from '../../src/simulation/RestartGeometry'

/**
 * Team 1's carrier (id 7, attacking -y) at `at` facing up the court; team 0's defender (id 2) right
 * behind him (`behind`) or in front, tackling at once. Everybody else far away.
 */
function tackle(seed: number, at: Vec2, behind: boolean, drill = false, fouls = 0, speed = 0) {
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
  // (Running at him: towards the carrier.)
  def.vel = { x: 0, y: behind ? -speed : speed }
  s.ball.ownerId = 7
  s.ball.mode = 'controlled'
  s.ball.pos = { x: at.x, y: at.y - 0.3 }
  s.ball.vel = { x: 0, y: 0 }
  s.ball.lastTouchTeam = 1
  s.ball.lastTouchId = 7
  s.possessionTeam = 1
  s.accumulatedFouls[0] = fouls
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
  const reached = events.some((e) => e.type === 'Tackle')
  return { sim, foul: events.find((e) => e.type === 'Foul'), failed, reached }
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

  it('a tackle at full sprint into a carrier shielding the ball is a foul nearly always', () => {
    const rate = (speed: number) => {
      let n = 0
      let f = 0
      for (let seed = 1; seed <= 120; seed++) {
        const r = tackle(seed, { x: 0, y: 0 }, true, false, 0, speed)
        if (!r.reached) continue
        n++
        if (r.foul) f++
      }
      return { n, rate: f / n }
    }
    const sprint = rate(6.5)
    const standing = rate(0)
    expect(sprint.n).toBeGreaterThan(60)
    expect(sprint.rate).toBeGreaterThan(0.75)
    expect(standing.rate).toBeLessThan(sprint.rate - 0.2)
  })

  it('tackling a shielding carrier again and again is a foul by the second or third time', () => {
    let runs = 0
    let fouled = 0
    for (let seed = 1; seed <= 60; seed++) {
      const { sim, foul } = tackle(seed, { x: 0, y: 0 }, true)
      if (foul) continue // (the first tackle was not called)
      runs++
      const s = sim.state
      const def = sim.player(2)
      const att = sim.player(7)
      let called = false
      for (let k = 0; k < 2 && !called; k++) {
        // (He has the ball again, shielding it from the man on his back.)
        s.ball.ownerId = 7
        s.ball.mode = 'controlled'
        s.ball.vel = { x: 0, y: 0 }
        att.touchCooldown = 0
        // He stays on the man's back; the next tackle as soon as allowed.
        def.pos = { x: att.pos.x + 0.15, y: att.pos.y + 0.35 }
        def.vel = { x: 0, y: 0 }
        def.tackleCooldown = 0
        def.touchCooldown = 0
        att.facing = -Math.PI / 2
        s.ball.pos = { x: att.pos.x, y: att.pos.y - 0.3 }
        sim.tackle(def)
        for (let i = 0; i < 6; i++) {
          sim.step()
          if (sim.drainEvents().some((e) => e.type === 'Foul')) called = true
        }
      }
      if (called) fouled++
    }
    expect(runs).toBeGreaterThan(15)
    expect(fouled / runs).toBeGreaterThan(0.75)
  })

  it('the fouled player goes down after a hard foul, stumbles after a lesser one, neither after a light one', () => {
    const seen = { fall: 0, stumble: 0, none: 0 }
    for (const [behind, speed] of [
      [true, 6.5],
      [true, 0],
      [false, 0],
    ] as const)
      for (let seed = 1; seed <= 150; seed++) {
        const { sim, foul } = tackle(seed, { x: 0, y: 0 }, behind, false, 0, speed)
        if (foul?.type !== 'Foul') continue
        const v = sim.player(foul.fouledId)
        const kind = v.action === 'fall' || v.action === 'stumble' ? v.action : 'none'
        seen[kind]++
        if (kind === 'fall') {
          // Down: he cannot move for a while, then he is up again.
          const at = { ...v.pos }
          for (let i = 0; i < 50; i++) sim.step()
          expect(Math.hypot(v.pos.x - at.x, v.pos.y - at.y)).toBeLessThan(0.6)
          for (let i = 0; i < 80; i++) sim.step()
          expect(v.action).not.toBe('fall')
        }
      }
    expect(seen.fall).toBeGreaterThan(5)
    expect(seen.stumble).toBeGreaterThan(5)
    expect(seen.none).toBeGreaterThan(5)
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

  it('not called in a Lab drill', () => {
    for (let seed = 1; seed <= 60; seed++)
      expect(tackle(seed, { x: 0, y: 0 }, true, true).foul).toBeUndefined()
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

  /** The first foul in tackles from behind at `at` (team 0, defending y = -20, fouls team 1). */
  function firstFoul(at: Vec2, fouls = 0) {
    for (let seed = 1; seed <= 300; seed++) {
      const r = tackle(seed, at, true, false, fouls)
      if (r.foul?.type === 'Foul') return { sim: r.sim, foul: r.foul }
    }
    throw new Error(`no foul at ${at.x}, ${at.y}`)
  }

  it("a foul in the offender's own penalty area is a penalty from the 6 m mark", () => {
    const { sim, foul } = firstFoul({ x: 1, y: -16 })
    const r = sim.state.restart!
    expect(foul.kick).toBe('penalty')
    expect(foul.count).toBe(1)
    expect(r.kick).toBe('penalty')
    expect(r.team).toBe(1)
    expect(r.spot).toEqual({ x: 0, y: -(COURT.halfLength - COURT.penaltyMark) })
  })

  it('fouls count per team; from the sixth a DFKSAF from the 10 m mark or, within 10 m, the foul spot', () => {
    const fifth = firstFoul({ x: 3, y: 2 }, 4)
    expect(fifth.foul.count).toBe(5)
    expect(fifth.sim.state.restart!.kick).toBeUndefined()
    // Far out: the 10 m mark.
    const sixth = firstFoul({ x: 3, y: 2 }, 5)
    expect(sixth.foul.count).toBe(6)
    expect(sixth.foul.kick).toBe('dfksaf')
    expect(sixth.sim.state.accumulatedFouls).toEqual([6, 0])
    expect(sixth.sim.state.restart!.spot).toEqual({ x: 0, y: -10 })
    // Within 10 m of the end line, central: the foul spot (the goal looks wider from there).
    const close = firstFoul({ x: 1, y: -12.5 }, 5)
    expect(close.foul.kick).toBe('dfksaf')
    expect(
      Math.hypot(close.sim.state.restart!.spot.x - 1, close.sim.state.restart!.spot.y + 12.5),
    ).toBeLessThan(1)
    // Within 10 m but wide: the 10 m mark.
    const wide = firstFoul({ x: 8.5, y: -16.5 }, 5)
    expect(wide.foul.kick).toBe('dfksaf')
    expect(wide.sim.state.restart!.spot).toEqual({ x: 0, y: -10 })
  })

  it('accumulated fouls are reset at half-time', () => {
    const { sim } = firstFoul({ x: 3, y: 2 }, 4)
    const s = sim.state
    s.phase = 'play'
    s.restart = null
    s.clock = 0.01
    for (let i = 0; i < 60 * 30 && s.half === 1; i++) sim.step()
    expect(s.half).toBe(2)
    expect(s.accumulatedFouls).toEqual([0, 0])
  })

  for (const kind of ['penalty', 'dfksaf'] as const)
    it(`${kind}: only the taker and the keeper near the ball, the computer shoots, the ball is live`, () => {
      const { sim } = firstFoul(
        kind === 'penalty' ? { x: 1, y: -16 } : { x: 3, y: 2 },
        kind === 'penalty' ? 0 : 5,
      )
      const s = sim.state
      const r = s.restart!
      expect(r.kick).toBe(kind)
      const keeper = s.players.find((p) => p.team === 0 && p.role === 'GK')!
      let resumed = false
      let shot = false
      for (let i = 0; i < 60 * 12 && !shot; i++) {
        sim.step()
        for (const e of sim.drainEvents()) {
          expect(e.type).not.toBe('RestartTimeout')
          if (e.type === 'PlayResumed') {
            resumed = true
            for (const p of s.players) {
              if (p.id === r.takerId || p.id === keeper.id) continue
              expect(kickPositionLegal(s, r, p.pos, 0.35), `player ${p.id} at ${p.pos.x}, ${p.pos.y}`).toBe(
                true,
              )
            }
            if (kind === 'penalty') expect(Math.abs(keeper.pos.y) - COURT.halfLength).toBeGreaterThan(-0.8)
            else expect(Math.hypot(keeper.pos.x - r.spot.x, keeper.pos.y - r.spot.y)).toBeGreaterThan(4.7)
          }
          if (e.type === 'ShotTaken' && e.team === 1) shot = true
        }
      }
      expect(resumed).toBe(true)
      expect(shot).toBe(true)
      expect(s.phase === 'play' || s.phase === 'goal' || s.phase === 'restart').toBe(true)
      expect(s.indirectKickBy).toBeNull()
    })

  it('a human taker has no four-second limit at a penalty and shoots with the normal controls', () => {
    const { sim } = firstFoul({ x: 1, y: -16 })
    const s = sim.state
    s.humanTeam = 1
    s.controlledId = s.restart!.takerId
    for (let i = 0; i < 60 * 10; i++) {
      sim.step()
      expect(sim.drainEvents().some((e) => e.type === 'RestartTimeout')).toBe(false)
    }
    expect(s.restart?.kick).toBe('penalty')
    expect(s.restart?.ready).toBe(true)
    let shot = false
    // (Within 2 s: he takes a short run-up first, a step or two back and into the ball.)
    const taker = s.players[s.restart!.takerId]!
    const spot = { ...s.restart!.spot }
    let furthest = 0
    let ticks = 0
    for (let i = 0; i < 120 && !shot; i++) {
      sim.step(i === 0 ? [{ type: 'Shoot', dir: { x: 0.2, y: -1 }, power: 0.9 }] : [])
      furthest = Math.max(furthest, Math.hypot(taker.pos.x - spot.x, taker.pos.y - spot.y))
      shot = sim.drainEvents().some((e) => e.type === 'ShotTaken' && e.team === 1)
      ticks = i
    }
    expect(shot).toBe(true)
    expect(furthest).toBeGreaterThan(1.2)
    expect(ticks).toBeGreaterThan(30)
    expect(s.phase).not.toBe('restart')
  })
})
