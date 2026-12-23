import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { COURT, TICK_RATE } from '../../src/simulation/SimulationConfig'
import { DEFAULT_TACTICS, type FlyingKeeperMode } from '../../src/simulation/Tactics'
import {
  FLYING_KEEPER,
  flyingAttack,
  flyingKeeperMode,
  flyingShapeSpot,
} from '../../src/ai/team/flyingKeeper'

function match(mode: FlyingKeeperMode, humanTeam: 0 | null = null, seed = 2) {
  return new MatchSimulation({
    seed,
    home: TEAM_LIBRARY[0]!,
    away: TEAM_LIBRARY[1]!,
    humanTeam,
    // (The 3-2: a computer team with no shape set picks one by the opponents' zone.)
    tactics: [{ ...DEFAULT_TACTICS, flyingKeeper: mode, powerPlayShape: '3-2' }, { ...DEFAULT_TACTICS }],
  })
}

describe('flying goalkeeper', () => {
  it('modes: off, always, and trailing only when behind in the last minutes', () => {
    const s = match('trailing', 0).state
    expect(flyingKeeperMode(s, 0)).toBe(false)
    s.half = 2
    s.score = [0, 1]
    s.clock = s.rules.halfLength * 0.5 // 10 official minutes left
    expect(flyingKeeperMode(s, 0)).toBe(false)
    s.clock = (s.rules.halfLength * (FLYING_KEEPER.trailingMinutes - 1)) / 20
    expect(flyingKeeperMode(s, 0)).toBe(true)
    s.score = [1, 1]
    expect(flyingKeeperMode(s, 0)).toBe(false)
    expect(flyingKeeperMode(match('always', 0).state, 0)).toBe(true)
    expect(flyingKeeperMode(match('off', 0).state, 0)).toBe(false)
    // A computer team with no setting goes for it when behind at the end.
    s.score = [1, 0]
    expect(flyingKeeperMode(s, 1)).toBe(true)
  })

  it('with the ball the keeper goes up to the bottom left of the 3-2 and the others fill the shape', () => {
    let seen = 0
    for (const seed of [2, 3, 4]) {
      const sim = match('always', null, seed)
      const s = sim.state
      const dir = s.teams[0].attackDir
      const gk = s.players.find((p) => p.team === 0 && p.role === 'GK')!
      let held = 0
      for (let i = 0; i < TICK_RATE * 120 && held < TICK_RATE * 6; i++) {
        sim.step()
        held = s.phase === 'play' && s.possessionTeam === 0 ? held + 1 : 0
      }
      if (held < TICK_RATE * 6) continue
      seen++
      const spot = flyingShapeSpot(s, gk)!
      expect(spot.y * dir).toBeGreaterThan(0) // in their half
      expect(spot.x * dir).toBeLessThan(-5) // on the attacker's left
      // Well up from his goal (-20).
      // (-10, was -6: he now carries a risky ball up himself before passing, so he can be a step behind.)
      expect(gk.pos.y * dir).toBeGreaterThan(-10)
      // Every outfield man without the ball has a different spot.
      const spots = s.players
        .filter((p) => p.team === 0 && p.role !== 'GK' && p.id !== s.ball.ownerId)
        .map((p) => flyingShapeSpot(s, p))
      expect(spots.every((x) => x !== null)).toBe(true)
      expect(new Set(spots.map((x) => `${x!.x},${x!.y}`)).size).toBe(spots.length)
    }
    expect(seen).toBeGreaterThan(0)
  }, 60000)

  it('the keeper on the ball in his area: two men come short for it, the ball is kept (the user, 2026-12-08)', () => {
    let kept = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const sim = match('always', null, seed)
      sim.step()
      const s = sim.state
      s.phase = 'play'
      s.restart = null
      const dir = s.teams[0].attackDir
      const gk = s.players.find((p) => p.team === 0 && p.role === 'GK')!
      gk.pos = { x: 0, y: dir * (2 - COURT.halfLength) }
      for (const p of s.players)
        if (p.role !== 'GK') p.pos = { x: (p.id % 5) * 3 - 6, y: p.team === 0 ? dir * 8 : dir * 2 }
      Object.assign(s.ball, {
        ownerId: gk.id,
        mode: 'controlled',
        inHands: true,
        pos: { ...gk.pos },
        vel: { x: 0, y: 0 },
        z: 0,
      })
      s.ball.lastTouchTeam = 0
      s.ball.lastTouchId = gk.id
      s.possessionTeam = 0
      for (let i = 0; i < TICK_RATE * 1.5; i++) sim.step()
      if (s.ball.ownerId === gk.id) {
        // Two outfield men in our half near the short spots by now (they started 8 m into their half).
        const short = FLYING_KEEPER.buildUp.map((b) => ({
          x: b.x * dir,
          y: dir * (b.from - COURT.halfLength),
        }))
        const near = short.filter((q) =>
          s.players.some(
            (p) => p.team === 0 && p.role !== 'GK' && Math.hypot(p.pos.x - q.x, p.pos.y - q.y) < 7,
          ),
        )
        expect(near.length).toBe(2)
      }
      for (
        let i = 0;
        i < TICK_RATE * 6 && s.ball.ownerId !== null && s.players[s.ball.ownerId]!.role === 'GK';
        i++
      )
        sim.step()
      for (let i = 0; i < TICK_RATE * 1.5; i++) sim.step()
      if (s.possessionTeam === 0) kept++
    }
    expect(kept).toBeGreaterThanOrEqual(5)
  })

  it('in the 5 v 4 the ball stays on the floor: no chips or lifted balls (the user, 2026-12-08)', () => {
    let passes = 0
    for (const seed of [2, 3, 4]) {
      const sim = match('always', null, seed)
      const s = sim.state
      let wasFree = false
      for (let i = 0; i < TICK_RATE * 120; i++) {
        sim.step()
        const b = s.ball
        // (Played in their half, where the 5 v 4 is: the keeper's throw out of his own area is not part of it.)
        const pass =
          b.mode === 'free' &&
          !b.isShot &&
          b.lastTouchTeam === 0 &&
          b.intendedReceiverId !== null &&
          s.players[b.lastTouchId!]!.pos.y * s.teams[0].attackDir > 0
        if (pass && flyingAttack(s, 0)) {
          if (!wasFree) passes++
          expect(b.z).toBeLessThan(0.6)
        }
        wasFree = pass
      }
    }
    expect(passes).toBeGreaterThan(20)
  }, 60000)

  it('their keeper up the court: the carrier shoots at the empty net from distance', () => {
    const sim = match('off', null, 5)
    const s = sim.state
    for (let i = 0; i < 600 && s.phase !== 'play'; i++) sim.step()
    const dir = s.teams[1].attackDir
    // Team 1 has the ball 22 m from team 0's goal; team 0's keeper is at halfway.
    for (const p of s.players) {
      p.vel = { x: 0, y: 0 }
      if (p.team === 0) p.pos = p.role === 'GK' ? { x: -6, y: 0 } : { x: (p.id - 2.5) * 3, y: -dir * 1 }
      else if (p.role !== 'GK') p.pos = { x: (p.id - 7.5) * 3, y: -dir * 3 }
    }
    const carrier = s.players.find((p) => p.team === 1 && p.role !== 'GK')!
    carrier.pos = { x: 0, y: dir * (COURT.halfLength - 22) }
    carrier.facing = dir > 0 ? Math.PI / 2 : -Math.PI / 2
    s.ball.ownerId = carrier.id
    s.ball.mode = 'controlled'
    s.ball.pos = { x: 0, y: carrier.pos.y + dir * 0.4 }
    s.ball.vel = { x: 0, y: 0 }
    s.possessionTeam = 1
    s.ball.lastTouchTeam = 1
    sim.drainEvents()
    let shot = false
    for (let i = 0; i < TICK_RATE * 2 && !shot; i++) {
      sim.step()
      shot = sim.drainEvents().some((e) => e.type === 'ShotTaken' && e.playerId === carrier.id)
    }
    expect(carrier.aiDecision).toBe('emptyNet')
    expect(shot).toBe(true)
  })
})
