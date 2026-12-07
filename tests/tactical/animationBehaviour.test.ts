import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation, createInitialState } from '../../src/simulation/MatchSimulation'
import { updatePlayerMovement } from '../../src/physics/PlayerPhysics'
import { DT, TICK_RATE } from '../../src/simulation/SimulationConfig'
import { facingToThreeYaw } from '../../src/core/coords'

function outfield() {
  const s = createInitialState({ seed: 3, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
  const p = s.players[2]!
  p.pos = { x: 0, y: 0 }
  p.vel = { x: 0, y: 0 }
  p.facing = 0
  return p
}

describe('responsive movement', () => {
  it('the human-controlled player turns round faster than an AI player', () => {
    const turnTime = (human: boolean) => {
      const p = outfield()
      p.moveIntent = { x: -1, y: 0 } // reverse
      let t = 0
      while (Math.abs(Math.cos(p.facing) + 1) > 0.02 && t < 2) {
        updatePlayerMovement(p, false, DT, human)
        t += DT
      }
      return t
    }
    expect(turnTime(true)).toBeLessThan(turnTime(false) * 0.7)
    expect(turnTime(true)).toBeLessThan(0.25)
  })

  it('an AI player running hard away from what he watches turns and runs (no long backwards sprint)', () => {
    const p = outfield()
    p.faceTarget = { x: 10, y: 0 } // watching something behind his run
    p.moveIntent = { x: -1, y: 0 }
    for (let i = 0; i < TICK_RATE * 0.5; i++) updatePlayerMovement(p, false, DT)
    expect(Math.cos(p.facing)).toBeLessThan(-0.9) // facing the run
    // Jogging slowly he may keep watching it (a short shuffle).
    const q = outfield()
    q.faceTarget = { x: 10, y: 0 }
    q.moveIntent = { x: -0.4, y: 0 }
    for (let i = 0; i < TICK_RATE * 0.5; i++) updatePlayerMovement(q, false, DT)
    expect(Math.cos(q.facing)).toBeGreaterThan(0.9)
  })
})

describe('goalkeeper save style', () => {
  /** Opponent shot from 7 m towards `crossX` on team 0's goal line; returns the keeper's save style. */
  function save(seed: number, crossX: number, gkX = 0) {
    const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
    const s = sim.state
    for (let i = 0; i < 600 && !s.restart?.ready; i++) sim.step()
    sim.step([{ type: 'Pass', dir: { x: 0, y: 1 }, through: false }])
    for (let i = 0; i < 30; i++) sim.step()
    s.phase = 'play'
    s.restart = null
    const gk = sim.player(0)
    gk.pos = { x: gkX, y: -19.3 }
    gk.vel = { x: 0, y: 0 }
    gk.touchCooldown = 0
    gk.shotStartX = gkX // where he stood when the (injected) shot was struck
    for (const p of s.players) if (p.role !== 'GK') p.pos = { x: p.id % 2 ? 9 : -9, y: 5 }
    const b = s.ball
    Object.assign(b, { ownerId: null, mode: 'free', inHands: false, z: 0.2, vz: 0.4, isShot: true })
    b.pos = { x: gkX * 2, y: -12 }
    const v = { x: crossX - b.pos.x, y: -8 }
    const l = Math.hypot(v.x, v.y)
    b.vel = { x: (v.x / l) * 15, y: (v.y / l) * 15 }
    b.lastTouchTeam = 1
    b.lastTouchId = 8
    b.lastKickerId = 8
    b.kickPos = { ...b.pos }
    sim.drainEvents()
    for (let i = 0; i < 60; i++) {
      sim.step()
      // A save attempt (parried or caught: a caught ball turns into 'receive' at once).
      if (gk.action === 'save' || sim.drainEvents().some((e) => e.type === 'Save')) {
        // The dive side in the model frame (as the renderer reads it): towards the far post, and it
        // stays put while he holds the ball afterwards.
        const yaw = facingToThreeYaw(gk.facing)
        const lx = (crossX - gk.pos.x) * Math.cos(yaw)
        lastSide = { side: gk.saveSide, far: lx >= 0 ? 1 : -1 }
        const side = gk.saveSide
        for (let j = 0; j < 20; j++) sim.step()
        if (gk.saveSide !== side) lastSide.side = 0
        return gk.saveDive
      }
    }
    return null
  }
  let lastSide = { side: 0, far: 0 }

  it('from the middle he never dives: shots near him or into a corner are saved standing up', () => {
    const results = [1, 2, 3].flatMap((seed) => [save(seed, 0.4), save(seed, 1.3), save(seed, -1.3)])
    const attempts = results.filter((x) => x !== null)
    expect(attempts.length).toBeGreaterThan(2)
    expect(attempts.every((x) => x === false)).toBe(true)
  })

  it('caught at the near post, he dives for an accurate shot to the far post', () => {
    const dives = [1, 2, 3, 4].map((seed) => save(seed, -1.35, 1.1)).filter((x) => x !== null)
    expect(dives.length).toBeGreaterThan(0)
    expect(dives.some((x) => x === true)).toBe(true)
  })

  it('beaten by a shot across him: his hands go to the side where it goes in', () => {
    let beaten = 0
    const cases: [number, number, number, number][] = []
    for (const seed of [1, 2, 3, 4, 5, 6])
      for (const gkX of [-1.3, -0.5, 0, 0.6, 1.2])
        for (const crossX of [-1.4, -0.7, -0.2, 0.3, 0.9, 1.4])
          for (const fromX of [-7, -2, 3, 8]) cases.push([seed, gkX, fromX, crossX])
    for (const [seed, gkX, fromX, crossX] of cases) {
      const sim = new MatchSimulation({
        seed,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
      })
      const s = sim.state
      sim.step()
      s.phase = 'play'
      s.restart = null
      const gk = sim.player(0)
      gk.pos = { x: gkX, y: -19.3 }
      gk.vel = { x: 0, y: 0 }
      gk.touchCooldown = 0
      gk.shotStartX = gkX
      for (const p of s.players) if (p.role !== 'GK') p.pos = { x: p.id % 2 ? 9 : -9, y: 5 }
      const b = s.ball
      Object.assign(b, { ownerId: null, mode: 'free', inHands: false, z: 0.3, vz: 0.5, isShot: true })
      b.pos = { x: fromX, y: -10 }
      const v = { x: crossX - fromX, y: -10 }
      const l = Math.hypot(v.x, v.y)
      b.vel = { x: (v.x / l) * 17, y: (v.y / l) * 17 }
      b.lastTouchTeam = 1
      b.lastTouchId = 8
      b.lastKickerId = 8
      b.kickPos = { ...b.pos }
      sim.drainEvents()
      for (let i = 0; i < 60; i++) {
        sim.step()
        const saved = sim.drainEvents().some((e) => e.type === 'Save')
        if (saved || gk.action === 'receive') break
        if (gk.action !== 'save') continue
        // Where it goes in, in his frame as the renderer reads it (+1 = the model's left).
        const yaw = facingToThreeYaw(gk.facing)
        const lx = (crossX - gk.pos.x) * Math.cos(yaw) - (-20 - gk.pos.y) * Math.sin(yaw)
        if (Math.abs(lx) > 0.25) {
          beaten++
          expect(gk.saveSide).toBe(lx >= 0 ? 1 : -1)
        }
        break
      }
    }
    expect(beaten).toBeGreaterThan(2)
  })

  it('the dive goes towards the far post and keeps its side after the catch', () => {
    for (const seed of [1, 2, 3, 4]) {
      if (save(seed, -1.35, 1.1) !== true) continue
      expect(lastSide.side).toBe(lastSide.far)
    }
  })
})

describe('after a goal', () => {
  it('both teams are back in their own half quickly and the kick-off is ready within about 5 s', () => {
    let measured = 0
    // Seeds until two matches have had a goal to measure from (the human side stands idle here).
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      if (measured >= 2) break
      const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: 0 })
      const s = sim.state
      s.control.goalCelebration = false // (with it on: see goalCelebration.test.ts)
      let goalTick = -1
      for (let i = 0; i < TICK_RATE * 400 && goalTick < 0; i++) {
        const r = s.restart
        const kick = r?.ready && r.team === 0 && s.controlledId === r.takerId
        sim.step(kick ? [{ type: 'Pass', dir: { x: 0, y: 1 }, through: false }] : [])
        for (const e of sim.drainEvents()) if (e.type === 'GoalScored') goalTick = s.tick
      }
      if (goalTick < 0) continue
      while (!s.restart?.ready && s.tick - goalTick < TICK_RATE * 10) sim.step()
      // Celebration 3 s + kick-off delay 1.4 s is the minimum; players hurrying back add a little
      // (the alas line up deeper at the kick-off; the idle human player here is only walked back
      // automatically after a short grace period, from wherever he was when the goal went in).
      // (7.5: with the more direct AI the idle human can be caught at the far end; 2026-12-07.)
      expect((s.tick - goalTick) / TICK_RATE).toBeLessThan(7.5)
      measured++
    }
    expect(measured).toBeGreaterThan(0)
  }, 60000)
})
