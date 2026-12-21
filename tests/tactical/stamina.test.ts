import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { maxSpeedFor, updatePlayerMovement } from '../../src/physics/PlayerPhysics'
import {
  SHIFT,
  STAMINA,
  TIRED,
  TIRED_PLAY,
  fatigue,
  tiredFactor,
} from '../../src/simulation/SimulationConfig'
import { OFFICIAL_HALF } from '../../src/simulation/MatchRules'

function inPlay(seed = 5) {
  const sim = new MatchSimulation({ seed, home: TEAM_LIBRARY[0]!, away: TEAM_LIBRARY[1]!, humanTeam: null })
  sim.step()
  sim.state.phase = 'play'
  sim.state.restart = null
  return sim
}

describe('stamina', () => {
  it('a sprint drains it, a run less, standing gives some back; better endurance drains slower', () => {
    const sim = inPlay()
    const s = sim.state
    const p = sim.player(4)
    const drain = (sprint: boolean, speed: number, endurance: number) => {
      p.stamina = 0.9
      p.profile.attributes = { ...p.profile.attributes, stamina: endurance }
      for (let i = 0; i < 60; i++) {
        s.phase = 'play'
        p.sprint = sprint
        p.vel = { x: speed, y: 0 }
        ;(sim as unknown as { updateStamina(): void }).updateStamina()
      }
      return 0.9 - p.stamina
    }
    const sprint = drain(true, 6, 50)
    const run = drain(false, 3.5, 50)
    const stand = drain(false, 0, 50)
    expect(sprint).toBeGreaterThan(run * 1.8)
    expect(run).toBeGreaterThan(0)
    expect(stand).toBeLessThan(0)
    expect(drain(true, 6, 90)).toBeLessThan(drain(true, 6, 10) * 0.7)
  })

  // (Was "tired players are slower", 10-20 %: changed by the user, 2026-12-21.)
  it('a tired player keeps his top speed, sprint too, but gets going slower and is less exact', () => {
    const p = inPlay().player(3)
    p.sprint = true
    p.stamina = 1
    p.shift = 1
    const start = () => {
      p.vel = { x: 0, y: 0 }
      p.facing = 0
      p.faceTarget = null
      p.moveIntent = { x: 1, y: 0 }
      for (let i = 0; i < 12; i++) updatePlayerMovement(p, false, 1 / 60, true)
      return p.vel.x
    }
    const top = [maxSpeedFor(p, false), maxSpeedFor(p, true, true)]
    const quick = start()
    p.stamina = 1 - STAMINA.reserve
    expect(start()).toBeCloseTo(quick)
    expect(tiredFactor(p, TIRED_PLAY.error)).toBe(1)
    // Both meters deep in the red: the same top speed, a slower start, looser touches and passes.
    p.stamina = STAMINA.min
    p.shift = SHIFT.min
    expect([maxSpeedFor(p, false), maxSpeedFor(p, true, true)]).toEqual(top)
    expect(start()).toBeLessThan(quick * 0.8)
    expect(tiredFactor(p, TIRED_PLAY.error)).toBeGreaterThan(1.5)
  })

  it('in a match it falls over a half, recovers on the bench and at half-time', () => {
    const sim = new MatchSimulation({
      seed: 2,
      home: TEAM_LIBRARY[0]!,
      away: TEAM_LIBRARY[1]!,
      humanTeam: null,
      rules: { halfLength: 150, halftimeBreak: 1, effectiveClock: false },
    })
    const s = sim.state
    s.bench[0][1]!.stamina = 0.5
    // (The fall of the same players over the half: no computer-coach substitutions here.)
    for (const c of s.coach) c.nextSub = Infinity
    for (let i = 0; i < 60 * 100; i++) sim.step()
    const outfield = s.players.filter((p) => p.role !== 'GK')
    const avg = outfield.reduce((a, p) => a + p.stamina, 0) / outfield.length
    expect(avg).toBeLessThan(0.95)
    expect(avg).toBeGreaterThan(0.6)
    expect(s.bench[0][1]!.stamina).toBeGreaterThan(0.95)
    const before = s.players.map((p) => p.stamina)
    for (let i = 0; i < 60 * 80 && s.half === 1; i++) sim.step()
    expect(s.half).toBe(2)
    // (At the break: + STAMINA.halftime, the last seconds of the half and the walk-off aside.)
    s.players.forEach((p, i) => expect(p.stamina).toBeGreaterThanOrEqual(Math.min(1, before[i]! + 0.15)))
  })

  it('shift stamina: red after about 4-5 official minutes of play at any half length, back on the bench and at half-time', () => {
    for (const halfLength of [120, 300]) {
      const sim = new MatchSimulation({
        // (5 -> 6 -> 7 -> 8 -> 5 while it timed the first four reds: see the drain measure below.)
        seed: 5,
        home: TEAM_LIBRARY[0]!,
        away: TEAM_LIBRARY[1]!,
        humanTeam: null,
        rules: { halfLength, halftimeBreak: 1, effectiveClock: true },
      })
      const s = sim.state
      s.bench[0][1]!.shift = 0.2
      // The drain in open play: shift lost per official second of play, as minutes from full to red.
      // (2026-12-09: it timed the first four reds. That swung from 4 to 12 minutes from match to match:
      // with many goals the stoppages let the shift recover and the coach changed the line on yellow
      // before anybody went red, so the reds came in the next shift. The drain itself is 4.4-5.0
      // minutes in every run, seeds 5-14 at both half lengths.)
      let drain = 0
      let time = 0
      for (let i = 0; i < 60 * halfLength * 2 && s.half === 1; i++) {
        const before = s.players.map((p) => p.shift)
        const live = s.phase === 'play'
        sim.step()
        if (!live || s.phase !== 'play') continue
        for (const p of s.players) {
          if (p.role === 'GK' || p.offCourt || p.leaving !== null || before[p.id]! <= SHIFT.min + 0.01)
            continue
          drain += Math.max(0, before[p.id]! - p.shift)
          time += (1 / 60) * (OFFICIAL_HALF / halfLength)
        }
      }
      const mean = (1 - TIRED.shift.red) / (drain / time) / 60
      // (The user, 2026-12-07: slower than the first 3-4 minutes; measured 4.6 and 4.9.)
      expect(mean).toBeGreaterThan(3.8)
      expect(mean).toBeLessThan(6)
      // Overall stamina goes much slower.
      expect(s.players.filter((p) => p.role !== 'GK').every((p) => p.stamina > 0.6)).toBe(true)
      expect(s.bench[0][1]!.shift).toBe(1)
      // Half-time: a full rest for the shift.
      for (let i = 0; i < 60 * 30 && s.half === 1; i++) sim.step()
      expect(s.players.every((p) => p.shift === 1)).toBe(true)
    }
  })

  it('a red shift tires a player like overall fatigue; the slower meter decides', () => {
    expect(fatigue(1, 1)).toBe(1)
    expect(fatigue(1, SHIFT.free)).toBe(1)
    expect(fatigue(1, TIRED.shift.red)).toBeLessThan(0.7)
    expect(fatigue(0.5, 0.9)).toBeCloseTo(0.5 / (1 - STAMINA.reserve))
  })

  it('no change in a Lab drill', () => {
    const sim = inPlay()
    sim.state.drill = true
    const p = sim.player(4)
    p.stamina = 0.8
    p.shift = 0.8
    p.sprint = true
    p.vel = { x: 6, y: 0 }
    for (let i = 0; i < 60; i++) sim.step()
    expect(p.stamina).toBe(0.8)
    expect(p.shift).toBe(0.8)
  })
})
