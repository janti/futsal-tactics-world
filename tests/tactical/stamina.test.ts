import { describe, expect, it } from 'vitest'
import { TEAM_LIBRARY } from '../../src/data/teams'
import { MatchSimulation } from '../../src/simulation/MatchSimulation'
import { maxSpeedFor } from '../../src/physics/PlayerPhysics'
import { STAMINA } from '../../src/simulation/SimulationConfig'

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

  it('tired players are slower; the first part of it costs nothing', () => {
    const p = inPlay().player(3)
    p.sprint = true
    p.stamina = 1
    const fresh = maxSpeedFor(p, false)
    p.stamina = 1 - STAMINA.reserve
    expect(maxSpeedFor(p, false)).toBe(fresh)
    p.stamina = STAMINA.min
    const tired = maxSpeedFor(p, false)
    expect(tired).toBeLessThan(fresh * 0.9)
    expect(tired).toBeGreaterThan(fresh * 0.8)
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

  it('no change in a Lab drill', () => {
    const sim = inPlay()
    sim.state.drill = true
    const p = sim.player(4)
    p.stamina = 0.8
    p.sprint = true
    p.vel = { x: 6, y: 0 }
    for (let i = 0; i < 60; i++) sim.step()
    expect(p.stamina).toBe(0.8)
  })
})
